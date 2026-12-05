import { describe, expect, it } from "vitest";
import { comparePatients, effectiveLevel, slaProgress, waitedMs } from "../aging";
import type { Patient } from "../types";
import { createPatient } from "../patient";
import { NORMAL_VITALS } from "../random";

const MIN = 60_000;
const patient = (over: Partial<Patient>): Patient =>
  createPatient(
    { name: "Test", age: 40, gender: "other", symptoms: ["back pain"], vitals: { ...NORMAL_VITALS, pain: 2 }, arrivalMode: "walk-in" },
    { id: over.id ?? "P-1", seq: over.seq ?? 0, now: 1000, source: "seed", specialLanes: false },
  ) && ({ ...createPatient({ name: "Test", age: 40, gender: "other", symptoms: ["back pain"], vitals: { ...NORMAL_VITALS, pain: 2 }, arrivalMode: "walk-in" }, { id: over.id ?? "P-1", seq: over.seq ?? 0, now: 1000, source: "seed", specialLanes: false }), ...over });

describe("aging / priority comparator", () => {
  it("effective level drops by one per threshold and clamps at Level 1", () => {
    const p = { triageLevel: 5 as const, arrivedAt: 0 };
    expect(effectiveLevel(p, 0, 20 * MIN)).toBe(5);
    expect(effectiveLevel(p, 19 * MIN, 20 * MIN)).toBe(5);
    expect(effectiveLevel(p, 20 * MIN, 20 * MIN)).toBe(4);
    expect(effectiveLevel(p, 60 * MIN, 20 * MIN)).toBe(2);
    expect(effectiveLevel(p, 500 * MIN, 20 * MIN)).toBe(1);
    expect(effectiveLevel({ triageLevel: 2 as const, arrivedAt: 0 }, 90 * MIN, 20 * MIN)).toBe(1);
    expect(effectiveLevel(p, 500 * MIN, 0)).toBe(5);
  });

  it("orders by level first, then arrival time, then sequence (FIFO tie-break)", () => {
    const a = patient({ id: "a", seq: 3, arrivedAt: 300, triageLevel: 2, effectiveLevel: 2 });
    const b = patient({ id: "b", seq: 1, arrivedAt: 100, triageLevel: 4, effectiveLevel: 4 });
    const c = patient({ id: "c", seq: 2, arrivedAt: 200, triageLevel: 2, effectiveLevel: 2 });
    expect(comparePatients(a, b)).toBeLessThan(0); // severity beats arrival
    expect(comparePatients(c, a)).toBeLessThan(0); // same level → earlier arrival wins
    const d = patient({ id: "d", seq: 1, arrivedAt: 200, triageLevel: 2, effectiveLevel: 2 });
    const e = patient({ id: "e", seq: 5, arrivedAt: 200, triageLevel: 2, effectiveLevel: 2 });
    expect(comparePatients(d, e)).toBeLessThan(0); // same arrival → lower sequence wins
  });

  it("an aged patient outranks a fresher patient of the same original level", () => {
    const aged = patient({ id: "old", seq: 1, arrivedAt: 0, triageLevel: 5, effectiveLevel: 4 });
    const fresh = patient({ id: "new", seq: 9, arrivedAt: 1000, triageLevel: 4, effectiveLevel: 4 });
    expect(comparePatients(aged, fresh)).toBeLessThan(0); // aged L5 → L4 arrived earlier → first
    const freshEarlier = patient({ id: "x", seq: 2, arrivedAt: 500, triageLevel: 4, effectiveLevel: 4 });
    expect(comparePatients(aged, freshEarlier)).toBeLessThan(0);
  });

  it("computes waited time and SLA progress", () => {
    const p = patient({ id: "w", arrivedAt: 0, treatmentStartedAt: 5 * MIN });
    expect(waitedMs(p, 99 * MIN)).toBe(5 * MIN);
    expect(slaProgress(p, 5 * MIN)).toBeCloseTo(5 / 60, 5);
  });
});
