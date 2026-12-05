import type { ArrivalMode, Gender, PatientInput, TriageLevel, Vitals } from "./types";
import { pick } from "./format";

export const NORMAL_VITALS: Vitals = {
  heartRate: 80,
  systolic: 120,
  diastolic: 78,
  spo2: 98,
  temperature: 37,
  respiratoryRate: 16,
  pain: 0,
  consciousness: "alert",
};

export const FIRST_NAMES = [
  "Ava", "Liam", "Noah", "Maya", "Ethan", "Zoe", "Lucas", "Mia", "Omar", "Priya",
  "Chen", "Sofia", "Mateo", "Hana", "Yusuf", "Layla", "Elena", "Kwame", "Aisha", "Diego",
  "Nora", "Finn", "Isla", "Ravi", "Lena", "Tariq", "Mei", "Jonas", "Amara", "Leo",
  "Ingrid", "Hassan", "Rosa", "Kai", "Amira", "Daniel", "Farah", "Marcus", "Yuki", "Samuel",
];

export const LAST_NAMES = [
  "Nguyen", "Patel", "Okafor", "Garcia", "Kim", "Haddad", "Rossi", "Silva", "Novak", "Osei",
  "Tanaka", "Müller", "Costa", "Ali", "Johansson", "Brown", "Kowalski", "Rahman", "Moreau", "Diallo",
  "Chen", "Ivanova", "Santos", "Abara", "Fischer", "Ortega", "Singh", "Park", "Levin", "Dubois",
];

interface Template {
  symptoms: string[];
  vitals: Partial<Vitals>;
  modes?: ArrivalMode[];
}

const TEMPLATES: Record<TriageLevel, Template[]> = {
  1: [
    { symptoms: ["unresponsive", "not breathing"], vitals: { heartRate: 34, spo2: 74, systolic: 64, diastolic: 40, respiratoryRate: 6, consciousness: "unresponsive" }, modes: ["ambulance", "helicopter"] },
    { symptoms: ["major trauma", "severe bleeding"], vitals: { heartRate: 142, spo2: 86, systolic: 78, diastolic: 50, respiratoryRate: 28, pain: 9 }, modes: ["ambulance", "helicopter"] },
    { symptoms: ["severe respiratory distress"], vitals: { heartRate: 126, spo2: 84, respiratoryRate: 36, pain: 3, systolic: 152, diastolic: 92 }, modes: ["ambulance"] },
  ],
  2: [
    { symptoms: ["chest pain"], vitals: { heartRate: 118, spo2: 94, systolic: 158, diastolic: 95, pain: 7, respiratoryRate: 20 }, modes: ["ambulance", "walk-in"] },
    { symptoms: ["difficulty breathing"], vitals: { heartRate: 112, spo2: 92, respiratoryRate: 26, pain: 2 }, modes: ["ambulance", "walk-in"] },
    { symptoms: ["stroke symptoms"], vitals: { heartRate: 92, spo2: 97, systolic: 192, diastolic: 110, pain: 1 }, modes: ["ambulance"] },
    { symptoms: ["severe abdominal pain"], vitals: { heartRate: 106, spo2: 98, systolic: 134, diastolic: 84, pain: 9 }, modes: ["walk-in", "ambulance"] },
    { symptoms: ["head injury"], vitals: { heartRate: 100, spo2: 96, pain: 6, consciousness: "confused" }, modes: ["ambulance"] },
    { symptoms: ["overdose"], vitals: { heartRate: 58, spo2: 90, respiratoryRate: 10, pain: 1, consciousness: "confused" }, modes: ["ambulance"] },
    { symptoms: ["severe burn"], vitals: { heartRate: 110, spo2: 96, pain: 8 }, modes: ["ambulance"] },
  ],
  3: [
    { symptoms: ["abdominal pain"], vitals: { heartRate: 98, temperature: 38.2, pain: 6 } },
    { symptoms: ["vomiting", "dehydration"], vitals: { heartRate: 104, pain: 3, temperature: 37.6 } },
    { symptoms: ["kidney stone pain"], vitals: { heartRate: 94, systolic: 142, pain: 7 } },
    { symptoms: ["migraine"], vitals: { heartRate: 90, pain: 7 } },
    { symptoms: ["laceration"], vitals: { heartRate: 92, pain: 5, systolic: 128 } },
    { symptoms: ["fever"], vitals: { heartRate: 102, temperature: 39.2, pain: 2 } },
    { symptoms: ["asthma exacerbation"], vitals: { heartRate: 100, spo2: 95, respiratoryRate: 22 } },
    { symptoms: ["dizziness"], vitals: { heartRate: 96, systolic: 110, pain: 1 } },
  ],
  4: [
    { symptoms: ["sprained ankle"], vitals: { heartRate: 86, pain: 4 } },
    { symptoms: ["rash"], vitals: { heartRate: 82, pain: 1 } },
    { symptoms: ["back pain"], vitals: { heartRate: 88, pain: 4, systolic: 134 } },
    { symptoms: ["ear pain"], vitals: { heartRate: 88, pain: 3, temperature: 37.4 } },
    { symptoms: ["minor laceration"], vitals: { heartRate: 90, pain: 3 } },
    { symptoms: ["cold symptoms"], vitals: { heartRate: 84, pain: 1, temperature: 37.2 } },
  ],
  5: [
    { symptoms: ["medication refill"], vitals: { heartRate: 78 } },
    { symptoms: ["follow-up"], vitals: { heartRate: 76 } },
    { symptoms: ["paperwork"], vitals: { heartRate: 74 } },
    { symptoms: ["vaccination"], vitals: { heartRate: 80 } },
  ],
};

const PEDIATRIC: Partial<Record<TriageLevel, Template[]>> = {
  3: [{ symptoms: ["fever", "vomiting"], vitals: { heartRate: 108, temperature: 39.4, pain: 4 } }],
  4: [
    { symptoms: ["ear pain"], vitals: { heartRate: 96, pain: 3, temperature: 37.3 } },
    { symptoms: ["rash"], vitals: { heartRate: 92, pain: 1 } },
  ],
  5: [{ symptoms: ["vaccination"], vitals: { heartRate: 90 } }],
};

const LEVEL_WEIGHTS: [TriageLevel, number][] = [
  [1, 3],
  [2, 12],
  [3, 35],
  [4, 35],
  [5, 15],
];

export function weightedLevel(): TriageLevel {
  const total = LEVEL_WEIGHTS.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  for (const [level, w] of LEVEL_WEIGHTS) {
    r -= w;
    if (r <= 0) return level;
  }
  return 3;
}

export function randomAge(): number {
  const r = Math.random();
  if (r < 0.12) return 1 + Math.floor(Math.random() * 13);
  if (r < 0.42) return 14 + Math.floor(Math.random() * 26);
  if (r < 0.72) return 40 + Math.floor(Math.random() * 25);
  return 65 + Math.floor(Math.random() * 28);
}

export function randomName(): string {
  return `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`;
}

function jitter(v: Vitals): Vitals {
  const j = (x: number, pct: number) => Math.round(x * (1 + (Math.random() * 2 - 1) * pct));
  return {
    ...v,
    heartRate: j(v.heartRate, 0.04),
    systolic: j(v.systolic, 0.05),
    diastolic: j(v.diastolic, 0.05),
    spo2: Math.min(100, Math.max(50, v.spo2 + (Math.random() < 0.5 ? 0 : Math.random() < 0.5 ? -1 : 1))),
    temperature: Math.round((v.temperature + (Math.random() * 2 - 1) * 0.3) * 10) / 10,
    respiratoryRate: j(v.respiratoryRate, 0.1),
  };
}

/** Random patient consistent with the triage rules (so the suggested level matches the template). */
export function generateRandomInput(forceLevel?: TriageLevel): PatientInput {
  const level = forceLevel ?? weightedLevel();
  const age = randomAge();
  const pool = age < 14 && PEDIATRIC[level] ? (PEDIATRIC[level] as Template[]) : TEMPLATES[level];
  const t = pick(pool);
  const vitals = jitter({ ...NORMAL_VITALS, ...t.vitals });
  const mode: ArrivalMode = t.modes
    ? pick(t.modes)
    : level === 2 && Math.random() < 0.5
      ? "ambulance"
      : "walk-in";
  const gender = pick<Gender>(["male", "female", "female", "male", "other"]);
  return { name: randomName(), age, gender, symptoms: [...t.symptoms], vitals, arrivalMode: mode };
}

/** Exponentially distributed inter-arrival time (Poisson process). */
export function exponentialInterval(meanMs: number): number {
  return -Math.log(1 - Math.random()) * meanMs;
}
