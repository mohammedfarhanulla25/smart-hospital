import type { HeapStep } from "./heap";

export type TriageLevel = 1 | 2 | 3 | 4 | 5;
export type Lane = "general" | "pediatric" | "trauma" | "cardiac";
export type Gender = "male" | "female" | "other";
export type ArrivalMode = "walk-in" | "ambulance" | "helicopter" | "police";
export type Consciousness = "alert" | "confused" | "unresponsive";
export type PatientStatus =
  | "arriving"
  | "triage"
  | "waiting"
  | "in-treatment"
  | "discharged"
  | "cancelled";
export type PatientSource = "manual" | "simulation" | "seed" | "chat" | "demo";

export interface Vitals {
  heartRate: number;
  systolic: number;
  diastolic: number;
  spo2: number;
  temperature: number;
  respiratoryRate: number;
  pain: number;
  consciousness: Consciousness;
}

export interface TimelineEvent {
  t: number;
  label: string;
  detail?: string;
}

export interface Patient {
  id: string;
  seq: number;
  name: string;
  age: number;
  gender: Gender;
  symptoms: string[];
  vitals: Vitals;
  arrivalMode: ArrivalMode;
  arrivedAt: number;
  triagedAt?: number;
  treatmentStartedAt?: number;
  treatmentEndedAt?: number;
  dischargedAt?: number;
  cancelledAt?: number;
  triageLevel: TriageLevel;
  /** Priority actually used by the heap (after anti-starvation aging). */
  effectiveLevel: TriageLevel;
  manualOverride: boolean;
  triageExplanation: string[];
  lane: Lane;
  status: PatientStatus;
  bayId?: string;
  notes: string;
  timeline: TimelineEvent[];
  expectedTreatmentMs: number;
  slaBreached: boolean;
  agedTimes: number;
  source: PatientSource;
}

export interface PatientInput {
  name: string;
  age: number;
  gender: Gender;
  symptoms: string[];
  vitals: Vitals;
  arrivalMode: ArrivalMode;
  notes?: string;
  levelOverride?: TriageLevel;
}

export interface Bay {
  id: string;
  name: string;
  doctor: string;
  lane: Lane;
  patientId?: string;
  /** Doctor shortage / capacity cut: the bay finishes its current patient, then closes. */
  closing?: boolean;
  startedAt?: number;
  endsAt?: number;
  busyMs: number;
  treatments: number;
  createdAt: number;
}

export type EventType =
  | "arrival"
  | "triage"
  | "enqueue"
  | "dequeue"
  | "escalate"
  | "retriage"
  | "aging"
  | "breach"
  | "discharge"
  | "cancel"
  | "system"
  | "sim";

export interface AuditEvent {
  id: string;
  t: number;
  type: EventType;
  message: string;
  patientId?: string;
  level?: TriageLevel;
}

export type AlertKind = "critical" | "breach" | "starvation" | "bay-free" | "info";

export interface Alert {
  id: string;
  t: number;
  kind: AlertKind;
  title: string;
  message: string;
  patientId?: string;
}

export type Page =
  | "landing"
  | "dashboard"
  | "floor"
  | "heap"
  | "analytics"
  | "audit"
  | "settings";

export type SimRate = "calm" | "normal" | "busy";

export const SIM_RATES: Record<
  SimRate,
  { label: string; meanMs: number; perHour: number; hint: string }
> = {
  calm: { label: "Calm", meanMs: 120_000, perHour: 30, hint: "Light evening shift" },
  normal: { label: "Normal", meanMs: 80_000, perHour: 45, hint: "Typical peak load" },
  busy: { label: "Busy", meanMs: 55_000, perHour: 65, hint: "Demand exceeds capacity" },
};

export interface Settings {
  theme: "dark" | "light";
  sound: boolean;
  agingThresholdMin: number;
  bays: number;
  speed: 1 | 5 | 20;
  reducedMotion: boolean;
  specialLanes: boolean;
  autoAssign: boolean;
  tts: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: "dark",
  sound: true,
  agingThresholdMin: 20,
  bays: 4,
  speed: 5,
  reducedMotion: false,
  specialLanes: true,
  autoAssign: true,
  tts: false,
};

export interface HeapTrace {
  op: string;
  at: number;
  steps: HeapStep[];
  patientId?: string;
}

export interface SimState {
  running: boolean;
  rate: SimRate;
  nextArrivalAt: number;
  surgeRemaining: number;
  doctorShortage: boolean;
  generated: number;
}

export interface DemoState {
  active: boolean;
  stepIndex: number;
  stepStartedAt: number;
}
