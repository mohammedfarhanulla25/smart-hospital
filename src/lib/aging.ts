import type { Patient, TriageLevel } from "./types";
import { slaMs } from "./esi";

/**
 * Anti-starvation aging.
 * Every `agingThresholdMs` a patient has waited, their effective level improves by one
 * (5 → 4 → 3 …), never beyond Level 1. The heap comparator uses the effective level,
 * so a long-waiting Level 5 patient eventually outranks freshly arrived Level 4s.
 */
export function effectiveLevel(
  p: Pick<Patient, "triageLevel" | "arrivedAt">,
  now: number,
  agingThresholdMs: number,
): TriageLevel {
  if (agingThresholdMs <= 0) return p.triageLevel;
  const waited = Math.max(0, now - p.arrivedAt);
  const drops = Math.floor(waited / agingThresholdMs);
  return Math.max(1, Math.min(5, p.triageLevel - drops)) as TriageLevel;
}

/**
 * Heap comparator: severity first (lower number = more urgent),
 * then arrival time (FIFO within a level), then registration sequence as the final tie-break.
 */
export function comparePatients(a: Patient, b: Patient): number {
  if (a.effectiveLevel !== b.effectiveLevel) return a.effectiveLevel - b.effectiveLevel;
  if (a.arrivedAt !== b.arrivedAt) return a.arrivedAt - b.arrivedAt;
  return a.seq - b.seq;
}

export function waitedMs(p: Patient, now: number): number {
  const end = p.treatmentStartedAt ?? p.dischargedAt ?? p.cancelledAt ?? now;
  return Math.max(0, end - p.arrivedAt);
}

export function slaProgress(p: Patient, now: number): number {
  const limit = slaMs(p.triageLevel);
  if (limit <= 0) return 1;
  return Math.min(1, waitedMs(p, now) / limit);
}

export function isCritical(level: TriageLevel): boolean {
  return level <= 2;
}
