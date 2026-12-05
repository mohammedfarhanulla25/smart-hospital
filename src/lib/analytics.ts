import type { Bay, Patient, TriageLevel } from "./types";
import { LEVELS } from "./esi";

export interface LevelCompare {
  level: TriageLevel;
  /** average wait in minutes under the real priority queue */
  pq: number;
  /** average wait in minutes if the same patients had been seen FIFO */
  fifo: number;
  count: number;
}

export interface BayUtil {
  id: string;
  name: string;
  doctor: string;
  pct: number;
  treatments: number;
}

export interface Metrics {
  treated: number;
  discharged: number;
  elapsedMin: number;
  throughputPerHour: number;
  levelCompare: LevelCompare[];
  criticalPq: number;
  criticalFifo: number;
  improvement: number;
  avgWait: number;
  longestWait: { id: string; name: string; ms: number } | null;
  breaches: number;
  utilization: BayUtil[];
  avgUtilization: number;
  peakQueue: number;
  avgQueue: number;
}

const MIN = 60_000;

function avg(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

/**
 * Counter-factual replay: serve exactly the same patients (same arrival times, same
 * treatment durations, same number of bays) in pure first-come-first-served order.
 * Returns the FIFO waiting time per patient id.
 */
export function simulateFifo(patients: Patient[], bayCount: number): Map<string, number> {
  const c = Math.max(1, bayCount);
  const free = new Array<number>(c).fill(Number.NEGATIVE_INFINITY);
  const sorted = [...patients].sort((a, b) => a.arrivedAt - b.arrivedAt || a.seq - b.seq);
  const waits = new Map<string, number>();
  for (const p of sorted) {
    let idx = 0;
    for (let i = 1; i < c; i++) if (free[i] < free[idx]) idx = i;
    const start = Math.max(p.arrivedAt, free[idx]);
    const duration =
      p.treatmentStartedAt !== undefined && p.treatmentEndedAt !== undefined
        ? Math.max(MIN, p.treatmentEndedAt - p.treatmentStartedAt)
        : p.expectedTreatmentMs;
    waits.set(p.id, Math.max(0, start - p.arrivedAt));
    free[idx] = start + duration;
  }
  return waits;
}

export function computeMetrics(args: {
  patients: Record<string, Patient>;
  bays: Bay[];
  clock: number;
  startedAt: number;
  queueHistory: { t: number; n: number }[];
}): Metrics {
  const all = Object.values(args.patients);
  const treated = all.filter((p) => p.treatmentStartedAt !== undefined);
  const discharged = all.filter((p) => p.status === "discharged");
  const fifo = simulateFifo(treated, args.bays.length);
  const pqWait = (p: Patient) => Math.max(0, (p.treatmentStartedAt ?? 0) - p.arrivedAt);

  const levelCompare: LevelCompare[] = LEVELS.map((level) => {
    const g = treated.filter((p) => p.triageLevel === level);
    if (!g.length) return { level, pq: 0, fifo: 0, count: 0 };
    return {
      level,
      pq: avg(g.map(pqWait)) / MIN,
      fifo: avg(g.map((p) => fifo.get(p.id) ?? 0)) / MIN,
      count: g.length,
    };
  });

  const critical = treated.filter((p) => p.triageLevel <= 2);
  const criticalPqMs = avg(critical.map(pqWait));
  const criticalFifoMs = avg(critical.map((p) => fifo.get(p.id) ?? 0));
  // 15 s floor avoids dividing by ~0 when critical patients were seen instantly.
  const improvement = critical.length ? criticalFifoMs / Math.max(criticalPqMs, 15_000) : 0;

  const elapsedMin = Math.max(0, (args.clock - args.startedAt) / MIN);
  const utilization: BayUtil[] = args.bays.map((b) => ({
    id: b.id,
    name: b.name,
    doctor: b.doctor,
    pct: Math.min(1, b.busyMs / Math.max(1, args.clock - b.createdAt)),
    treatments: b.treatments,
  }));

  let longest: Patient | null = null;
  for (const p of treated) if (!longest || pqWait(p) > pqWait(longest)) longest = p;

  return {
    treated: treated.length,
    discharged: discharged.length,
    elapsedMin,
    throughputPerHour: elapsedMin > 2 ? (discharged.length / elapsedMin) * 60 : 0,
    levelCompare,
    criticalPq: criticalPqMs / MIN,
    criticalFifo: criticalFifoMs / MIN,
    improvement,
    avgWait: avg(treated.map(pqWait)),
    longestWait: longest ? { id: longest.id, name: longest.name, ms: pqWait(longest) } : null,
    breaches: all.filter((p) => p.slaBreached).length,
    utilization,
    avgUtilization: avg(utilization.map((u) => u.pct)),
    peakQueue: args.queueHistory.reduce((m, x) => Math.max(m, x.n), 0),
    avgQueue: avg(args.queueHistory.map((x) => x.n)),
  };
}

/**
 * Wait-time prediction (work-conserving estimate): replay the patients ahead of this one
 * onto the current bay availability, then take the earliest free slot. Assumes no new
 * higher-priority arrivals — the app labels it as an estimate.
 */
export function predictWait(patient: Patient, ahead: Patient[], bays: Bay[], now: number): number {
  if (bays.length === 0) return patient.expectedTreatmentMs;
  const free = bays.map((b) => (b.patientId && b.endsAt ? Math.max(0, b.endsAt - now) : 0));
  for (const q of ahead) {
    let idx = 0;
    for (let i = 1; i < free.length; i++) if (free[i] < free[idx]) idx = i;
    free[idx] = free[idx] + q.expectedTreatmentMs;
  }
  return Math.max(0, Math.min(...free));
}
