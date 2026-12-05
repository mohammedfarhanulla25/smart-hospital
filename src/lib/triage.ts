import type { ArrivalMode, Lane, TriageLevel, Vitals } from "./types";

export interface TriageRule {
  level: TriageLevel;
  text: string;
}

export interface TriageResult {
  level: TriageLevel;
  rules: TriageRule[];
  deciding: TriageRule[];
}

export const SYMPTOM_GROUPS: { label: string; items: string[] }[] = [
  {
    label: "High-risk",
    items: [
      "chest pain",
      "difficulty breathing",
      "stroke symptoms",
      "severe bleeding",
      "head injury",
      "overdose",
      "suicidal ideation",
      "severe abdominal pain",
      "unresponsive",
      "not breathing",
      "seizure",
      "severe burn",
      "major trauma",
    ],
  },
  {
    label: "Moderate",
    items: [
      "abdominal pain",
      "vomiting",
      "dehydration",
      "fever",
      "migraine",
      "laceration",
      "kidney stone pain",
      "asthma exacerbation",
      "dizziness",
      "urinary pain",
      "allergic reaction",
      "fracture",
    ],
  },
  {
    label: "Minor",
    items: [
      "sprained ankle",
      "rash",
      "back pain",
      "ear pain",
      "minor laceration",
      "cold symptoms",
      "sore throat",
      "medication refill",
      "follow-up",
      "vaccination",
      "paperwork",
    ],
  },
];

export const ALL_SYMPTOMS: string[] = SYMPTOM_GROUPS.flatMap((g) => g.items);

const HIGH_RISK = [
  "chest pain",
  "difficulty breathing",
  "shortness of breath",
  "stroke",
  "facial droop",
  "slurred speech",
  "severe bleeding",
  "head injury",
  "overdose",
  "poisoning",
  "suicidal",
  "severe burn",
  "major trauma",
  "severe abdominal pain",
  "worst headache",
  "stiff neck",
  "seizure",
  "amputation",
  "gunshot",
  "stab",
  "unresponsive",
  "not breathing",
  "pregnant",
];
const TWO_RESOURCE = [
  "abdominal pain",
  "vomiting",
  "dehydration",
  "kidney stone",
  "migraine",
  "laceration",
  "fracture",
  "fever",
  "asthma",
  "urinary",
  "diarrhea",
  "dizziness",
  "allergic reaction",
  "concussion",
];
const ONE_RESOURCE = [
  "sprain",
  "rash",
  "back pain",
  "ear pain",
  "minor laceration",
  "cold",
  "cough",
  "sore throat",
  "splinter",
  "bruise",
  "eye irritation",
  "sinus",
];
const NO_RESOURCE = ["medication refill", "refill", "follow-up", "paperwork", "vaccination", "prescription"];

function findSym(symptoms: string[], keys: string[], exclude: string[] = []): string | undefined {
  return symptoms.find((s) => {
    const l = s.toLowerCase();
    return keys.some((k) => l.includes(k)) && !exclude.some((k) => l.includes(k));
  });
}

/**
 * Explainable ESI-style triage. Every rule that fires is recorded with a reason;
 * the final level is the most severe rule that fired.
 */
export function suggestTriage(input: { age: number; symptoms: string[]; vitals: Vitals }): TriageResult {
  const { age, symptoms, vitals: v } = input;
  const rules: TriageRule[] = [];
  const add = (level: TriageLevel, text: string) => rules.push({ level, text });

  // ---- Level 1 · Resuscitation ----
  if (v.consciousness === "unresponsive") add(1, "Patient is unresponsive → immediate resuscitation");
  const arrest = findSym(symptoms, ["not breathing", "cardiac arrest", "unresponsive"]);
  if (arrest) add(1, `"${arrest}" is an immediate threat to airway, breathing or circulation`);
  if (v.spo2 > 0 && v.spo2 < 90) add(1, `SpO₂ ${v.spo2}% is below 90% → severe hypoxia`);
  if (v.systolic > 0 && v.systolic < 80) add(1, `Systolic BP ${v.systolic} mmHg < 80 → shock`);
  if (v.heartRate > 0 && (v.heartRate > 150 || v.heartRate < 30)) add(1, `Heart rate ${v.heartRate} bpm → hemodynamically unstable`);
  const trauma = findSym(symptoms, ["major trauma", "severe bleeding", "amputation", "gunshot", "stab"]);
  if (trauma) add(1, `"${trauma}" → major trauma / uncontrolled haemorrhage`);

  // ---- Level 2 · Emergent ----
  if (v.consciousness === "confused") add(2, "Altered mental status (confused) → high risk");
  if (v.spo2 >= 90 && v.spo2 <= 93) add(2, `SpO₂ ${v.spo2}% (90–93%) → significant hypoxia`);
  if (v.heartRate >= 120 && v.heartRate <= 150) add(2, `Heart rate ${v.heartRate} bpm ≥ 120 → tachycardia`);
  if (v.heartRate >= 30 && v.heartRate < 40) add(2, `Heart rate ${v.heartRate} bpm → severe bradycardia`);
  if (v.systolic >= 80 && v.systolic < 90) add(2, `Systolic BP ${v.systolic} mmHg → hypotensive`);
  if (v.systolic > 200) add(2, `Systolic BP ${v.systolic} mmHg → hypertensive emergency range`);
  if (v.temperature >= 40 || (v.temperature > 0 && v.temperature < 35)) add(2, `Temperature ${v.temperature}°C → severe fever or hypothermia`);
  if (v.respiratoryRate >= 30 || (v.respiratoryRate > 0 && v.respiratoryRate < 8)) add(2, `Respiratory rate ${v.respiratoryRate}/min → respiratory distress`);
  if (age >= 0 && age < 1) add(2, "Infant under 1 year → high risk even for mild presentations");
  const high = findSym(symptoms, HIGH_RISK);
  if (high) add(2, `"${high}" is a high-risk symptom → should not wait`);
  if (v.pain >= 9) add(2, `Pain ${v.pain}/10 → excruciating; urgent work-up for dangerous causes`);

  // ---- Level 3 · Urgent ----
  if (v.heartRate >= 100 && v.heartRate < 120) add(3, `Heart rate ${v.heartRate} bpm → mild tachycardia`);
  if (v.temperature >= 38.5 && v.temperature < 40) add(3, `Temperature ${v.temperature}°C → fever`);
  if (v.spo2 >= 94 && v.spo2 <= 95) add(3, `SpO₂ ${v.spo2}% → borderline oxygenation`);
  if (v.pain >= 5 && v.pain <= 8) add(3, `Pain ${v.pain}/10 → moderate–severe; needs two or more resources`);
  const two = findSym(symptoms, TWO_RESOURCE, ["minor laceration", "severe abdominal pain"]);
  if (two) add(3, `"${two}" usually needs two resources (labs, imaging, IV)`);

  // ---- Level 4 · Less urgent ----
  if (v.pain >= 1 && v.pain <= 4) add(4, `Pain ${v.pain}/10 → mild`);
  const one = findSym(symptoms, ONE_RESOURCE);
  if (one) add(4, `"${one}" needs one resource`);

  // ---- Level 5 · Non-urgent ----
  if (v.pain === 0) add(5, "Pain 0/10");
  const none = findSym(symptoms, NO_RESOURCE);
  if (none) add(5, `"${none}" needs no clinical resources`);

  if (rules.length === 0) add(4, "Stable vitals with no red flags → one resource assumed");

  const level = rules.reduce<TriageLevel>((m, r) => (r.level < m ? r.level : m), 5);
  const sorted = [...rules].sort((a, b) => a.level - b.level);
  return { level, rules: sorted, deciding: sorted.filter((r) => r.level === level) };
}

/** Special lanes: pediatric (<14), cardiac (chest pain) and trauma (mechanical injury by ambulance). */
export function detectLane(age: number, symptoms: string[], mode: ArrivalMode, specialLanes: boolean): Lane {
  if (!specialLanes) return "general";
  if (age > 0 && age < 14) return "pediatric";
  if (findSym(symptoms, ["chest pain", "cardiac", "palpitation", "heart"])) return "cardiac";
  if (
    (mode === "ambulance" || mode === "helicopter") &&
    findSym(symptoms, ["trauma", "bleeding", "fracture", "injury", "laceration", "burn", "gunshot", "stab", "amputation", "head"])
  ) {
    return "trauma";
  }
  return "general";
}
