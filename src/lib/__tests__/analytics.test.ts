import { describe, expect, it } from "vitest";
import { simulateFifo, predictWait } from "../analytics";
import type { Bay, Patient } from "../types";
import { createPatient } from "../patient";
import { NORMAL_VITALS } from "../random";

const MIN = 60_000;
const p = (id: string, seq: number, arrivedAt: number, durationMin: number): Patient => {
  const base = createPatient(
    { name: id, age: 40, gender: "other", symptoms: ["back pain"], vitals: { ...NORMAL_VITALS, pain: 2 }, arrivalMode: "walk-in" },
    { id, seq, now: arrivedAt, source: "seed", specialLanes: false },
  );
  return { ...base, arrivedAt, expectedTreatmentMs: durationMin * MIN };
};
const bay = (id: string, over: Partial<Bay> = {}): Bay => ({ id, name: id, doctor: "Dr", lane: "general", busyMs: 0, treatments: 0, createdAt: 0, ...over });

describe("FIFO replay & wait prediction", () => {
  it("serves strictly by arrival with a fixed number of bays", () => {
    const pts = [p("a", 0, 0, 10), p("b", 1, 0, 10), p("c", 2, 0, 10), p("d", 3, 5 * MIN, 10)];
    const waits = simulateFifo(pts, 2);
    expect(waits.get("a")).toBe(0);
    expect(waits.get("b")).toBe(0);
    expect(waits.get("c")).toBe(10 * MIN); // third patient waits for a bay
    expect(waits.get("d")).toBe(5 * MIN); // arrives at 5 min, served at 10 min → 5 min wait
  });

  it("more bays shorten the FIFO wait", () => {
    const pts = [p("a", 0, 0, 10), p("b", 1, 0, 10), p("c", 2, 0, 10)];
    expect(simulateFifo(pts, 3).get("c")).toBe(0);
    expect(simulateFifo(pts, 1).get("c")).toBe(20 * MIN);
  });

  it("predicts the wait from the backlog ahead and bay availability", () => {
    const me = p("me", 5, 0, 5);
    const ahead = [p("x", 1, 0, 4), p("y", 2, 0, 6)];
    const twoFree = [bay("B1"), bay("B2")];
    expect(predictWait(me, ahead, twoFree, 0)).toBe(4 * MIN); // x and y take the two bays, me waits 4 min
    const oneBusy = [bay("B1", { patientId: "q", endsAt: 3 * MIN }), bay("B2")];
    expect(predictWait(me, ahead, oneBusy, 0)).toBe(4 * MIN); // x takes the free bay (0→4), y the busy one (3→9) → me starts at 4
  });
});
