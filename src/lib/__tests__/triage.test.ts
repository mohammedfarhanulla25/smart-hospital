import { describe, expect, it } from "vitest";
import { suggestTriage, detectLane } from "../triage";
import { createPatient } from "../patient";
import { NORMAL_VITALS } from "../random";

const v = (o: Partial<typeof NORMAL_VITALS> = {}) => ({ ...NORMAL_VITALS, ...o });

describe("ESI triage rules", () => {
  it("Level 1 for severe hypoxia, unresponsive or shock", () => {
    expect(suggestTriage({ age: 60, symptoms: ["difficulty breathing"], vitals: v({ spo2: 88 }) }).level).toBe(1);
    expect(suggestTriage({ age: 30, symptoms: ["unresponsive"], vitals: v({ consciousness: "unresponsive" }) }).level).toBe(1);
    expect(suggestTriage({ age: 70, symptoms: ["dizziness"], vitals: v({ systolic: 74 }) }).level).toBe(1);
  });

  it("Level 2 for chest pain with tachycardia", () => {
    const r = suggestTriage({ age: 62, symptoms: ["chest pain"], vitals: v({ heartRate: 130, spo2: 91 }) });
    expect(r.level).toBe(2);
    expect(r.deciding.length).toBeGreaterThan(0);
    expect(r.rules.some((x) => /chest pain/i.test(x.text))).toBe(true);
  });

  it("Level 3 for moderate pain needing two resources", () => {
    expect(suggestTriage({ age: 34, symptoms: ["abdominal pain"], vitals: v({ pain: 6, temperature: 38.2 }) }).level).toBe(3);
    expect(suggestTriage({ age: 8, symptoms: ["fever"], vitals: v({ pain: 4, temperature: 39.3 }) }).level).toBe(3);
  });

  it("Level 4 for a sprained ankle with mild pain, Level 5 for a refill", () => {
    expect(suggestTriage({ age: 41, symptoms: ["sprained ankle"], vitals: v({ pain: 4 }) }).level).toBe(4);
    expect(suggestTriage({ age: 24, symptoms: ["medication refill"], vitals: v({ pain: 0 }) }).level).toBe(5);
  });

  it("keeps 'minor laceration' out of the two-resource bucket", () => {
    expect(suggestTriage({ age: 31, symptoms: ["minor laceration"], vitals: v({ pain: 3 }) }).level).toBe(4);
    expect(suggestTriage({ age: 31, symptoms: ["laceration"], vitals: v({ pain: 5 }) }).level).toBe(3);
  });

  it("manual override wins but keeps the explanation", () => {
    const p = createPatient(
      { name: "Override", age: 50, gender: "male", symptoms: ["back pain"], vitals: v({ pain: 2 }), arrivalMode: "walk-in", levelOverride: 2 },
      { id: "P-9", seq: 1, now: 0, source: "manual", specialLanes: true },
    );
    expect(p.triageLevel).toBe(2);
    expect(p.manualOverride).toBe(true);
    expect(p.triageExplanation[0]).toMatch(/Manual override/);
    expect(p.triageExplanation.some((x) => /\[L4\]/.test(x))).toBe(true);
  });

  it("detects special lanes", () => {
    expect(detectLane(7, ["fever"], "walk-in", true)).toBe("pediatric");
    expect(detectLane(60, ["chest pain"], "ambulance", true)).toBe("cardiac");
    expect(detectLane(40, ["laceration"], "ambulance", true)).toBe("trauma");
    expect(detectLane(40, ["laceration"], "walk-in", true)).toBe("general");
    expect(detectLane(7, ["fever"], "walk-in", false)).toBe("general");
  });
});
