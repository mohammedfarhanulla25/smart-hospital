import type {
  Alert,
  AuditEvent,
  Bay,
  EventType,
  Gender,
  HeapTrace,
  ArrivalMode,
  Lane,
  Patient,
  PatientInput,
  PatientStatus,
  Settings,
  SimState,
  TimelineEvent,
  Vitals,
} from "@/lib/types";
import { createPatient } from "@/lib/patient";
import { NORMAL_VITALS } from "@/lib/random";
import { effectiveLevel } from "@/lib/aging";
import { ESI, slaMs } from "@/lib/esi";
import { fmtDuration } from "@/lib/format";

export type SeedMode = "seed" | "empty";

export interface InitialState {
  clock: number;
  startedAt: number;
  seq: number;
  nextId: number;
  baySeq: number;
  patients: Record<string, Patient>;
  bays: Bay[];
  arrivalIds: string[];
  waitingIds: string[];
  triageCurrentId: string | null;
  triageEndsAt: number;
  dischargedIds: string[];
  cancelledIds: string[];
  events: AuditEvent[];
  alerts: Alert[];
  queueHistory: { t: number; n: number }[];
  lastTrace: HeapTrace | null;
  sim: SimState;
}

export const DOCTORS = [
  "Dr. Chen",
  "Dr. Okafor",
  "Dr. Rossi",
  "Dr. Patel",
  "Dr. Haddad",
  "Dr. Novak",
  "Dr. Silva",
  "Dr. Kim",
];

export function laneForIndex(i: number, specialLanes: boolean): Lane {
  if (!specialLanes) return "general";
  if (i === 1) return "pediatric";
  if (i === 2) return "cardiac";
  return "general";
}

export function makeBay(index: number, seq: number, now: number, specialLanes: boolean): Bay {
  return {
    id: `B${seq}`,
    name: `Bay ${seq}`,
    doctor: DOCTORS[(seq - 1) % DOCTORS.length],
    lane: laneForIndex(index, specialLanes),
    busyMs: 0,
    treatments: 0,
    createdAt: now,
  };
}

interface Course {
  arrivedAgo: number;
  status: PatientStatus;
  waited?: number;
  treatment?: number;
  progress?: number;
  bay?: number;
}

const M = 60_000;
const S = 1000;

const v = (p: Partial<Vitals>): Vitals => ({ ...NORMAL_VITALS, ...p });

function entry(
  name: string,
  age: number,
  gender: Gender,
  symptoms: string[],
  vitals: Partial<Vitals>,
  arrivalMode: ArrivalMode,
  course: Course,
): { input: PatientInput; course: Course } {
  return { input: { name, age, gender, symptoms, vitals: v(vitals), arrivalMode }, course };
}

/** Realistic opening scenario: a quiet period, a multi-vehicle collision, then this morning's flow. */
const SCENARIO = [
  entry("Ruth Adler", 88, "female", ["difficulty breathing"], { heartRate: 124, spo2: 91, respiratoryRate: 28, pain: 2 }, "ambulance", { arrivedAgo: 80, status: "discharged", waited: 0.3, treatment: 22 }),
  // ── multi-vehicle collision: nine low-acuity victims within five minutes ──
  entry("Alice Moore", 33, "female", ["back pain"], { heartRate: 88, pain: 4 }, "ambulance", { arrivedAgo: 75, status: "discharged", waited: 0.2, treatment: 10 }),
  entry("Ben Carter", 27, "male", ["sprained ankle"], { heartRate: 86, pain: 4 }, "ambulance", { arrivedAgo: 74.6, status: "discharged", waited: 0.2, treatment: 9.5 }),
  entry("Chloe Nguyen", 41, "female", ["laceration"], { heartRate: 92, pain: 5 }, "ambulance", { arrivedAgo: 74.2, status: "discharged", waited: 0.2, treatment: 10.5 }),
  entry("David Rossi", 52, "male", ["back pain"], { heartRate: 88, pain: 4, systolic: 134 }, "ambulance", { arrivedAgo: 73.8, status: "discharged", waited: 0.2, treatment: 9 }),
  entry("Emma Silva", 36, "female", ["sprained ankle"], { heartRate: 86, pain: 4 }, "ambulance", { arrivedAgo: 73.4, status: "discharged", waited: 9, treatment: 10 }),
  entry("Felix Dubois", 48, "male", ["laceration"], { heartRate: 94, pain: 6 }, "ambulance", { arrivedAgo: 73, status: "discharged", waited: 10, treatment: 9.5 }),
  entry("Gina Lopez", 23, "female", ["back pain"], { heartRate: 90, pain: 5 }, "ambulance", { arrivedAgo: 72.6, status: "discharged", waited: 9.5, treatment: 11 }),
  entry("Hugo Martins", 60, "male", ["sprained ankle"], { heartRate: 88, pain: 3 }, "ambulance", { arrivedAgo: 72.2, status: "discharged", waited: 8.5, treatment: 10 }),
  entry("Grace Miller", 31, "female", ["minor laceration"], { heartRate: 88, pain: 3 }, "walk-in", { arrivedAgo: 72, status: "discharged", waited: 44, treatment: 15 }),
  entry("Ivy Chen", 30, "female", ["laceration"], { heartRate: 90, pain: 5 }, "ambulance", { arrivedAgo: 71.8, status: "discharged", waited: 16.5, treatment: 9 }),
  // ── a Level 2 that arrived after the pile-up and jumped nine patients ──
  entry("Victor Tan", 66, "male", ["chest pain"], { heartRate: 116, spo2: 95, systolic: 150, diastolic: 92, pain: 6, respiratoryRate: 20 }, "ambulance", { arrivedAgo: 67, status: "discharged", waited: 1.6, treatment: 20 }),
  entry("Noah Kim", 19, "male", ["sprained ankle"], { heartRate: 86, pain: 4 }, "walk-in", { arrivedAgo: 68, status: "discharged", waited: 46, treatment: 12 }),
  entry("Lena Costa", 44, "female", ["medication refill"], { heartRate: 78, pain: 0 }, "walk-in", { arrivedAgo: 69, status: "discharged", waited: 55, treatment: 8 }),
  entry("Sam Patel", 8, "male", ["fever"], { heartRate: 104, temperature: 39.3, pain: 5 }, "walk-in", { arrivedAgo: 62, status: "discharged", waited: 38, treatment: 14 }),
  // ── currently in treatment ──
  entry("Priya Nair", 34, "female", ["abdominal pain"], { heartRate: 98, temperature: 38.2, pain: 6 }, "walk-in", { arrivedAgo: 6, status: "in-treatment", treatment: 6, progress: 0.6, bay: 3 }),
  entry("Marcus Webb", 58, "male", ["chest pain"], { heartRate: 118, spo2: 94, systolic: 158, diastolic: 95, pain: 7, respiratoryRate: 20 }, "ambulance", { arrivedAgo: 4.5, status: "in-treatment", treatment: 6, progress: 0.45, bay: 0 }),
  entry("Ethan Brooks", 72, "male", ["difficulty breathing"], { heartRate: 112, spo2: 92, respiratoryRate: 26, pain: 2 }, "ambulance", { arrivedAgo: 3.5, status: "in-treatment", treatment: 6, progress: 0.3, bay: 2 }),
  entry("Sofia Reyes", 9, "female", ["fever", "vomiting"], { heartRate: 108, temperature: 39.4, pain: 4 }, "walk-in", { arrivedAgo: 4, status: "in-treatment", treatment: 5, progress: 0.72, bay: 1 }),
  // ── waiting in the priority queue ──
  entry("Daniel Kim", 45, "male", ["severe abdominal pain"], { heartRate: 106, systolic: 134, diastolic: 84, pain: 9 }, "walk-in", { arrivedAgo: 7, status: "waiting" }),
  entry("Amara Osei", 29, "female", ["migraine"], { heartRate: 90, pain: 7 }, "walk-in", { arrivedAgo: 12, status: "waiting" }),
  entry("Jonas Weber", 63, "male", ["laceration"], { heartRate: 92, pain: 5 }, "ambulance", { arrivedAgo: 18, status: "waiting" }),
  entry("Leah Fischer", 41, "female", ["sprained ankle"], { heartRate: 86, pain: 4 }, "walk-in", { arrivedAgo: 22, status: "waiting" }),
  entry("Tomás Silva", 80, "male", ["back pain"], { heartRate: 84, pain: 3 }, "walk-in", { arrivedAgo: 26, status: "waiting" }),
  entry("Hana Kobayashi", 24, "female", ["medication refill"], { heartRate: 78, pain: 0 }, "walk-in", { arrivedAgo: 30, status: "waiting" }),
  // ── at triage and in the FIFO arrival line ──
  entry("Omar Haddad", 52, "male", ["dizziness"], { heartRate: 96, systolic: 110, pain: 1 }, "walk-in", { arrivedAgo: 0.6, status: "triage" }),
  entry("Ingrid Larsen", 37, "female", ["rash"], { heartRate: 82, pain: 1 }, "walk-in", { arrivedAgo: 0.3, status: "arriving" }),
];

const LABEL_TYPE: Record<string, EventType> = {
  Arrived: "arrival",
  "Joined arrival queue": "arrival",
  "Triage started": "triage",
  Triaged: "triage",
  "Treatment started": "dequeue",
  Discharged: "discharge",
  "SLA breached": "breach",
  Aged: "aging",
};

export function createInitialState(settings: Settings, mode: SeedMode): InitialState {
  const now = Date.now();
  const sessionStart = now - 90 * M;
  const patients: Record<string, Patient> = {};
  const bays: Bay[] = [];
  let seq = 0;
  let nextId = 1001;
  let baySeq = 1;
  let k = 0;

  for (let i = 0; i < Math.max(1, settings.bays); i++) bays.push(makeBay(i, baySeq++, sessionStart, settings.specialLanes));

  const dischargedIds: string[] = [];
  const waitingIds: string[] = [];
  const arrivalIds: string[] = [];
  let triageCurrentId: string | null = null;
  let triageEndsAt = 0;
  const agingMs = Math.max(1, settings.agingThresholdMin) * M;

  for (const { input, course } of mode === "seed" ? SCENARIO : []) {
    const base = createPatient(input, { id: `P-${nextId++}`, seq: seq++, now, source: "seed", specialLanes: settings.specialLanes });
    const arrivedAt = now - course.arrivedAgo * M;
    const timeline: TimelineEvent[] = [{ t: arrivedAt, label: "Arrived", detail: `${input.arrivalMode} · ${input.symptoms.join(", ")}` }];
    let p: Patient = { ...base, arrivedAt };

    if (course.status === "arriving") {
      arrivalIds.push(p.id);
      timeline.push({ t: arrivedAt + 2000, label: "Joined arrival queue", detail: "FIFO — waiting for the triage desk (O(1) enqueue)" });
      p = { ...p, status: "arriving" };
    } else if (course.status === "triage") {
      triageCurrentId = p.id;
      triageEndsAt = now + 12 * S;
      timeline.push({ t: arrivedAt + 2000, label: "Joined arrival queue", detail: "FIFO — waiting for the triage desk" });
      timeline.push({ t: now - 4 * S, label: "Triage started", detail: "Dequeued from the FIFO arrival queue (O(1)) — ESI assessment in progress" });
      p = { ...p, status: "triage" };
    } else {
      const triagedAt = arrivedAt + 25 * S;
      timeline.push({ t: triagedAt, label: "Triaged", detail: `ESI Level ${p.triageLevel} · ${ESI[p.triageLevel].name} — inserted into the min-heap (O(log n))` });
      if (course.status === "waiting") {
        const eff = effectiveLevel(p, now, agingMs);
        if (eff !== p.triageLevel) {
          timeline.push({ t: arrivedAt + agingMs * (p.triageLevel - eff), label: "Aged", detail: `Anti-starvation: effective priority L${p.triageLevel} → L${eff}` });
        }
        p = { ...p, status: "waiting", triagedAt, effectiveLevel: eff, agedTimes: p.triageLevel - eff };
        waitingIds.push(p.id);
      } else {
        const duration = (course.treatment ?? Math.round(p.expectedTreatmentMs / M)) * M;
        const waited =
          course.status === "in-treatment" ? course.arrivedAgo * M - (course.progress ?? 0.5) * duration : (course.waited ?? 3) * M;
        const startedAt = arrivedAt + waited;
        const limit = slaMs(p.triageLevel);
        const breached = waited > limit;
        if (breached) {
          timeline.push({ t: arrivedAt + limit, label: "SLA breached", detail: `Wait passed the ${ESI[p.triageLevel].slaMin}-minute target for Level ${p.triageLevel}` });
        }
        timeline.push({ t: startedAt, label: "Treatment started", detail: `Waited ${fmtDuration(waited)} · dequeued from the heap (O(log n))` });
        if (course.status === "in-treatment") {
          const bay = bays[(course.bay ?? 0) % bays.length];
          const st = now - (course.progress ?? 0.5) * duration;
          if (bay) {
            bay.patientId = p.id;
            bay.startedAt = st;
            bay.endsAt = st + duration;
            bay.treatments += 1;
            bay.busyMs += now - st;
          }
          p = { ...p, status: "in-treatment", triagedAt, treatmentStartedAt: st, bayId: bay?.id, slaBreached: breached };
        } else {
          const endedAt = startedAt + duration;
          const bay = bays[k++ % bays.length];
          if (bay) {
            bay.busyMs += duration;
            bay.treatments += 1;
          }
          timeline.push({ t: endedAt, label: "Discharged", detail: `Treatment took ${fmtDuration(duration)} — bay released` });
          p = { ...p, status: "discharged", triagedAt, treatmentStartedAt: startedAt, treatmentEndedAt: endedAt, dischargedAt: endedAt, slaBreached: breached };
          dischargedIds.push(p.id);
        }
      }
    }
    patients[p.id] = { ...p, timeline: timeline.sort((a, b) => a.t - b.t) };
  }

  const events: AuditEvent[] = [];
  for (const p of Object.values(patients)) {
    for (const e of p.timeline) {
      const type = LABEL_TYPE[e.label];
      if (!type) continue;
      events.push({ id: `E${nextId++}`, t: e.t, type, message: `${p.name}: ${e.label}${e.detail ? ` — ${e.detail}` : ""}`, patientId: p.id, level: p.triageLevel });
    }
  }
  events.sort((a, b) => b.t - a.t);
  events.unshift({ id: `E${nextId++}`, t: now, type: "system", message: mode === "seed" ? "System ready — sample shift loaded (27 patients, 4 bays)" : "System ready — empty department" });
  events.splice(300);

  dischargedIds.sort((a, b) => (patients[b]?.dischargedAt ?? 0) - (patients[a]?.dischargedAt ?? 0));

  const history: { t: number; n: number }[] = [];
  let n = 3;
  for (let i = 240; i >= 1; i--) {
    history.push({ t: now - i * 15 * S, n });
    n = Math.max(1, Math.min(12, n + (Math.random() < 0.5 ? 0 : Math.random() < 0.5 ? -1 : 1)));
  }
  if (history.length) history[history.length - 1].n = waitingIds.length;

  return {
    clock: now,
    startedAt: sessionStart,
    seq,
    nextId,
    baySeq,
    patients,
    bays,
    arrivalIds,
    waitingIds,
    triageCurrentId,
    triageEndsAt,
    dischargedIds,
    cancelledIds: [],
    events,
    alerts: [],
    queueHistory: history,
    lastTrace: null,
    sim: { running: false, rate: "normal", nextArrivalAt: now + 5000, surgeRemaining: 0, doctorShortage: false, generated: 0 },
  };
}
