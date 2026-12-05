import type { Patient } from "@/lib/types";
import { comparePatients } from "@/lib/aging";
import { computeMetrics, predictWait, type Metrics } from "@/lib/analytics";
import type { HospitalState } from "./useHospitalStore";

type S = Pick<HospitalState, "patients" | "waitingIds" | "bays" | "clock" | "startedAt" | "queueHistory">;

/** Waiting patients in true priority order (heap → sorted view). */
export function waitingSorted(s: S): Patient[] {
  return s.waitingIds
    .map((id) => s.patients[id])
    .filter((p): p is Patient => !!p && p.status === "waiting")
    .sort(comparePatients);
}

/** The same patients in plain first-come-first-served order. */
export function fifoOrder(s: S): Patient[] {
  return s.waitingIds
    .map((id) => s.patients[id])
    .filter((p): p is Patient => !!p && p.status === "waiting")
    .sort((a, b) => a.arrivedAt - b.arrivedAt || a.seq - b.seq);
}

export function metricsOf(s: S): Metrics {
  return computeMetrics({ patients: s.patients, bays: s.bays, clock: s.clock, startedAt: s.startedAt, queueHistory: s.queueHistory });
}

/** Estimated time until treatment for a waiting patient (see analytics.predictWait). */
export function etaFor(s: S, patient: Patient, sorted: Patient[] = waitingSorted(s)): number {
  const idx = sorted.findIndex((p) => p.id === patient.id);
  const ahead = idx > 0 ? sorted.slice(0, idx) : [];
  return predictWait(patient, ahead, s.bays, s.clock);
}

/** True while a Level 1–2 patient is still unserved — drives the red-tinted background. */
export function hasCriticalPressure(s: S): boolean {
  for (const id of s.waitingIds) {
    const p = s.patients[id];
    if (p && p.status === "waiting" && p.effectiveLevel <= 2) return true;
  }
  return false;
}

export function countByLevel(list: Patient[]): Record<string, number> {
  const out: Record<string, number> = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
  for (const p of list) out[String(p.triageLevel)] = (out[String(p.triageLevel)] ?? 0) + 1;
  return out;
}
