import { ESI } from "./esi";
import { detectLane, suggestTriage } from "./triage";
import type { Patient, PatientInput, PatientSource, TriageLevel } from "./types";

export interface CreateMeta {
  id: string;
  seq: number;
  now: number;
  source: PatientSource;
  specialLanes: boolean;
}

/** Build a Patient from intake input: runs the triage rules, detects the lane, estimates treatment time. */
export function createPatient(input: PatientInput, meta: CreateMeta): Patient {
  const result = suggestTriage(input);
  const level = (input.levelOverride ?? result.level) as TriageLevel;
  const triageExplanation = result.rules.map((r) => `[L${r.level}] ${r.text}`);
  if (input.levelOverride !== undefined && input.levelOverride !== result.level) {
    triageExplanation.unshift(`Manual override: staff selected Level ${input.levelOverride}; rules suggested Level ${result.level}`);
  }
  const expected = Math.round(ESI[level].treatmentMin * 60_000 * (0.8 + Math.random() * 0.4));
  return {
    id: meta.id,
    seq: meta.seq,
    name: input.name.trim() || "Unidentified patient",
    age: input.age,
    gender: input.gender,
    symptoms: [...input.symptoms],
    vitals: { ...input.vitals },
    arrivalMode: input.arrivalMode,
    arrivedAt: meta.now,
    triageLevel: level,
    effectiveLevel: level,
    manualOverride: input.levelOverride !== undefined,
    triageExplanation,
    lane: detectLane(input.age, input.symptoms, input.arrivalMode, meta.specialLanes),
    status: "arriving",
    notes: input.notes ?? "",
    timeline: [
      {
        t: meta.now,
        label: "Arrived",
        detail: `${input.arrivalMode} · ${input.symptoms.join(", ") || "no symptoms recorded"}`,
      },
    ],
    expectedTreatmentMs: expected,
    slaBreached: false,
    agedTimes: 0,
    source: meta.source,
  };
}
