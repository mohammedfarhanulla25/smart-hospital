import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import type {
  Alert,
  AlertKind,
  AuditEvent,
  Bay,
  DemoState,
  EventType,
  HeapTrace,
  Page,
  Patient,
  PatientInput,
  PatientSource,
  Settings,
  SimRate,
  SimState,
  TriageLevel,
} from "@/lib/types";
import { DEFAULT_SETTINGS, SIM_RATES } from "@/lib/types";
import { MinHeap, type HeapStep } from "@/lib/heap";
import { Queue } from "@/lib/queue";
import { comparePatients, effectiveLevel } from "@/lib/aging";
import { ESI, slaMs } from "@/lib/esi";
import { createPatient } from "@/lib/patient";
import { exponentialInterval, generateRandomInput } from "@/lib/random";
import { detectLane } from "@/lib/triage";
import { fmtDuration } from "@/lib/format";
import { playAlertSound, playPop, playWarning } from "@/lib/sound";
import { createInitialState, laneForIndex, makeBay, type InitialState, type SeedMode } from "./seed";

/**
 * PulseQ core — the pipeline is:
 *   Arrival Queue (FIFO)  →  Triage desk  →  Priority Queue (binary min-heap)  →  Treatment Bays  →  Discharged
 *
 * The two hand-written structures live as module singletons (they hold object references and
 * must not be serialised). After every mutation their ids are mirrored into the zustand state
 * (`arrivalIds`, `waitingIds`), which is what gets persisted; on rehydration the structures are
 * rebuilt from those mirrors in O(n).
 */
export const waitingHeap = new MinHeap<Patient>(comparePatients);
waitingHeap.label = (p) => `${p.name} (L${p.effectiveLevel})`;
export const arrivalQueue = new Queue<Patient>();

const TRIAGE_MS = 20_000; // simulation milliseconds spent at the triage desk
const MAX_EVENTS = 600;
const MAX_ALERTS = 200;
const MAX_HISTORY = 240;
const SAMPLE_MS = 15_000;

export interface HospitalState extends InitialState {
  settings: Settings;
  page: Page;
  selectedPatientId: string | null;
  drawerOpen: boolean;
  hydrated: boolean;
  lastAlertReadAt: number;
  demo: DemoState;

  setPage: (page: Page) => void;
  setSpeed: (speed: 1 | 5 | 20) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  addPatient: (input: PatientInput, opts?: { source?: PatientSource; fastTrack?: boolean }) => Patient | undefined;
  addRandomPatient: (forceLevel?: TriageLevel, fastTrack?: boolean) => Patient | undefined;
  serveNext: () => void;
  escalate: (id: string, by?: string) => void;
  retriage: (id: string, level: TriageLevel, by?: string) => void;
  cancelPatient: (id: string, reason?: string) => void;
  dischargeNow: (id: string) => void;
  updateNotes: (id: string, notes: string) => void;
  selectPatient: (id: string | null) => void;
  setDrawer: (open: boolean) => void;
  startSimulation: (rate?: SimRate) => void;
  stopSimulation: () => void;
  setSimRate: (rate: SimRate) => void;
  triggerSurge: (count?: number) => void;
  toggleShortage: () => void;
  tick: (realDeltaMs: number) => void;
  markAlertsRead: () => void;
  clearTrace: () => void;
  resetAll: (mode: SeedMode) => void;
  setDemo: (demo: DemoState) => void;
}

interface Ctx {
  clock: number;
  patients: Record<string, Patient>;
  bays: Bay[];
  events: AuditEvent[];
  alerts: Alert[];
  dischargedIds: string[];
  cancelledIds: string[];
  triageCurrentId: string | null;
  triageEndsAt: number;
  nextId: number;
  seq: number;
  baySeq: number;
  trace: HeapTrace | null;
  settings: Settings;
  log: (type: EventType, message: string, patientId?: string, level?: TriageLevel) => void;
  alert: (kind: AlertKind, title: string, message: string, patientId?: string) => void;
  upd: (id: string, patch: Partial<Patient>, traceOp?: string) => Patient | undefined;
}

export function rebuildStructures(s: Pick<HospitalState, "waitingIds" | "arrivalIds" | "patients">): void {
  waitingHeap.build(
    s.waitingIds.map((id) => s.patients[id]).filter((p): p is Patient => !!p && p.status === "waiting"),
  );
  arrivalQueue.fromArray(s.arrivalIds.map((id) => s.patients[id]).filter((p): p is Patient => !!p && p.status === "arriving"));
}

function ensureStructures(s: HospitalState): void {
  let waiting = 0;
  for (const id of s.waitingIds) {
    const p = s.patients[id];
    if (p && p.status === "waiting") waiting++;
  }
  if (waitingHeap.size !== waiting) rebuildStructures(s);
}

/** Run a heap operation while recording its steps for the visualizer. */
function traced<T>(ctx: Ctx, op: string, patientId: string | undefined, fn: () => T): T {
  const steps: HeapStep[] = [];
  waitingHeap.trace = steps;
  try {
    return fn();
  } finally {
    waitingHeap.trace = null;
    if (steps.length > 0) ctx.trace = { op, at: ctx.clock, steps: steps.slice(0, 150), patientId };
  }
}

function begin(s: HospitalState, now: number = s.clock): Ctx {
  const ctx: Ctx = {
    clock: now,
    patients: { ...s.patients },
    bays: s.bays.map((b) => ({ ...b })),
    events: [],
    alerts: [],
    dischargedIds: s.dischargedIds,
    cancelledIds: s.cancelledIds,
    triageCurrentId: s.triageCurrentId,
    triageEndsAt: s.triageEndsAt,
    nextId: s.nextId,
    seq: s.seq,
    baySeq: s.baySeq,
    trace: null,
    settings: s.settings,
    log: (type, message, patientId, level) => {
      ctx.events.push({ id: `E${ctx.nextId++}`, t: ctx.clock, type, message, patientId, level });
    },
    alert: (kind, title, message, patientId) => {
      ctx.alerts.push({ id: `A${ctx.nextId++}`, t: ctx.clock, kind, title, message, patientId });
      if (ctx.settings.sound) playAlertSound(kind);
    },
    upd: (id, patch, traceOp) => {
      const p = ctx.patients[id];
      if (!p) return undefined;
      const np: Patient = { ...p, ...patch };
      ctx.patients[id] = np;
      if (np.status === "waiting" && waitingHeap.has(id)) {
        if (traceOp) traced(ctx, traceOp, id, () => waitingHeap.updateKey(np));
        else waitingHeap.updateKey(np);
      }
      return np;
    },
  };
  return ctx;
}

function commit(ctx: Ctx, extra: Partial<HospitalState> = {}): void {
  const s = useHospitalStore.getState();
  useHospitalStore.setState({
    clock: ctx.clock,
    patients: ctx.patients,
    bays: ctx.bays,
    events: ctx.events.length ? [...ctx.events.slice().reverse(), ...s.events].slice(0, MAX_EVENTS) : s.events,
    alerts: ctx.alerts.length ? [...ctx.alerts.slice().reverse(), ...s.alerts].slice(0, MAX_ALERTS) : s.alerts,
    waitingIds: waitingHeap.toArray().map((p) => p.id),
    arrivalIds: arrivalQueue.toArray().map((p) => p.id),
    triageCurrentId: ctx.triageCurrentId,
    triageEndsAt: ctx.triageEndsAt,
    dischargedIds: ctx.dischargedIds.slice(0, 300),
    cancelledIds: ctx.cancelledIds.slice(0, 300),
    nextId: ctx.nextId,
    seq: ctx.seq,
    baySeq: ctx.baySeq,
    lastTrace: ctx.trace ?? s.lastTrace,
    ...extra,
  });
}

function bayTarget(settings: Settings, sim: SimState): number {
  return Math.max(1, settings.bays - (sim.doctorShortage ? 2 : 0));
}

/** Reconcile the bay list with the staffing target. Bays that must close finish their current patient first. */
function syncBays(ctx: Ctx, target: number): void {
  const current = ctx.bays;
  const staffed = () => current.filter((b) => !b.closing).length;
  if (staffed() < target) {
    for (let i = current.length - 1; i >= 0 && staffed() < target; i--) if (current[i].closing) current[i].closing = false;
    while (staffed() < target) current.push(makeBay(current.length, ctx.baySeq++, ctx.clock, ctx.settings.specialLanes));
    return;
  }
  if (staffed() > target) {
    let excess = staffed() - target;
    for (let i = current.length - 1; i >= 0 && excess > 0; i--) {
      const b = current[i];
      if (!b.closing && !b.patientId) {
        current.splice(i, 1);
        excess--;
      }
    }
    for (let i = current.length - 1; i >= 0 && excess > 0; i--) {
      if (!current[i].closing) {
        current[i].closing = true;
        excess--;
      }
    }
  }
}

// ───────────────────────── pipeline steps ─────────────────────────

function registerPatient(ctx: Ctx, input: PatientInput, source: PatientSource, fastTrack: boolean): Patient {
  const id = `P-${ctx.nextId++}`;
  const base = createPatient(input, { id, seq: ctx.seq++, now: ctx.clock, source, specialLanes: ctx.settings.specialLanes });
  let p: Patient = base;
  if (fastTrack) {
    p = {
      ...base,
      status: "waiting",
      triagedAt: ctx.clock,
      timeline: [...base.timeline, { t: ctx.clock, label: "Triaged", detail: `ESI Level ${base.triageLevel} · ${ESI[base.triageLevel].name} — inserted into the min-heap (O(log n))` }],
    };
    ctx.patients[id] = p;
    traced(ctx, "insert · bubble-up", id, () => waitingHeap.insert(p));
    ctx.log("enqueue", `${p.name} inserted into the min-heap as L${p.triageLevel} (bubble-up, O(log n))`, id, p.triageLevel);
  } else {
    ctx.patients[id] = base;
    arrivalQueue.enqueue(base);
    ctx.log("arrival", `${base.name} arrived by ${base.arrivalMode} — joined the FIFO arrival queue (O(1) enqueue)`, id, base.triageLevel);
    if (ctx.settings.autoAssign || true) startTriageIfFree(ctx);
  }
  if (p.triageLevel === 1) {
    ctx.alert("critical", "Level 1 · Resuscitation", `${p.name} — ${p.symptoms.join(", ")}. Bubbles to the root of the heap.`, id);
  } else if (ctx.settings.sound) {
    playPop();
  }
  return p;
}

function startTriageIfFree(ctx: Ctx): void {
  if (ctx.triageCurrentId || arrivalQueue.isEmpty) return;
  const next = arrivalQueue.dequeue();
  if (!next) return;
  ctx.triageCurrentId = next.id;
  ctx.triageEndsAt = ctx.clock + TRIAGE_MS;
  const cur = ctx.patients[next.id];
  ctx.upd(next.id, {
    status: "triage",
    timeline: [...(cur?.timeline ?? []), { t: ctx.clock, label: "Triage started", detail: "Dequeued from the FIFO arrival queue (O(1)) — ESI assessment in progress" }],
  });
  ctx.log("triage", `${cur?.name ?? next.name} dequeued from the FIFO arrival queue (O(1)) → triage desk`, next.id, cur?.triageLevel);
}

function finishTriage(ctx: Ctx): void {
  const id = ctx.triageCurrentId;
  if (!id) return;
  ctx.triageCurrentId = null;
  const p = ctx.patients[id];
  if (!p || p.status !== "triage") return;
  const np: Patient = {
    ...p,
    status: "waiting",
    triagedAt: ctx.clock,
    effectiveLevel: effectiveLevel(p, ctx.clock, ctx.settings.agingThresholdMin * 60_000),
    timeline: [...p.timeline, { t: ctx.clock, label: "Triaged", detail: `ESI Level ${p.triageLevel} · ${ESI[p.triageLevel].name} — inserted into the min-heap (O(log n))` }],
  };
  ctx.patients[id] = np;
  traced(ctx, "insert · bubble-up", id, () => waitingHeap.insert(np));
  ctx.log("enqueue", `${np.name} triaged L${np.triageLevel} → inserted into the min-heap (bubble-up, O(log n))`, id, np.triageLevel);
  if (ctx.settings.autoAssign) assignWaiting(ctx, ctx.clock);
}

function assignBay(ctx: Ctx, bay: Bay, p: Patient, now: number): void {
  bay.patientId = p.id;
  bay.startedAt = now;
  bay.endsAt = now + p.expectedTreatmentMs;
  bay.treatments += 1;
  const wait = now - p.arrivedAt;
  ctx.upd(p.id, {
    status: "in-treatment",
    bayId: bay.id,
    treatmentStartedAt: now,
    timeline: [...p.timeline, { t: now, label: "Treatment started", detail: `${bay.name} · ${bay.doctor} · waited ${fmtDuration(wait)}` }],
  });
  ctx.log("dequeue", `${p.name} (L${p.effectiveLevel}) dequeued from the heap root → ${bay.name}. Waited ${fmtDuration(wait)} (O(log n))`, p.id, p.triageLevel);
}

/** Whenever a bay is free, the heap root (highest-priority patient) is extracted and assigned. O(log n) each. */
function assignWaiting(ctx: Ctx, now: number): void {
  let assigned = true;
  while (assigned) {
    assigned = false;
    for (const bay of ctx.bays) {
      if (bay.patientId || bay.closing || waitingHeap.isEmpty) continue;
      const top = traced(ctx, "extract-min · heapify-down", undefined, () => waitingHeap.extractMin());
      if (!top) break;
      const p = ctx.patients[top.id] ?? top;
      let target = bay;
      if (ctx.settings.specialLanes && p.lane !== "general") {
        const preferred = ctx.bays.find((b) => !b.patientId && !b.closing && b.lane === p.lane);
        if (preferred) target = preferred;
      }
      assignBay(ctx, target, p, now);
      assigned = true;
    }
  }
}

function dischargePatient(ctx: Ctx, bay: Bay, now: number): void {
  const id = bay.patientId;
  if (!id) return;
  const p = ctx.patients[id];
  bay.patientId = undefined;
  bay.startedAt = undefined;
  bay.endsAt = undefined;
  if (!p) return;
  ctx.upd(id, {
    status: "discharged",
    dischargedAt: now,
    treatmentEndedAt: now,
    timeline: [...p.timeline, { t: now, label: "Discharged", detail: `Treatment took ${fmtDuration(now - (p.treatmentStartedAt ?? now))} — ${bay.name} released` }],
  });
  ctx.dischargedIds = [id, ...ctx.dischargedIds.filter((x) => x !== id)];
  if (bay.closing) {
    ctx.log("discharge", `${p.name} discharged — ${bay.name} is closing (doctor shortage)`, id, p.triageLevel);
    ctx.alert("info", `${bay.name} closed`, `Doctor shortage: ${bay.doctor} was sent home. ${ctx.bays.filter((b) => !b.closing).length} bay(s) still staffed.`);
    return;
  }
  ctx.log("discharge", `${p.name} discharged — ${bay.name} is free`, id, p.triageLevel);
  ctx.alert(
    "bay-free",
    `${bay.name} is free`,
    ctx.settings.autoAssign ? `${bay.doctor} is available — the heap root is assigned automatically` : `${bay.doctor} is available — press Serve next`,
  );
}

/** Shift every persisted timestamp forward (used after the tab was closed for a while). */
function shiftTimes(value: unknown, delta: number, depth = 0): void {
  if (depth > 6 || value === null || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const v of value) shiftTimes(v, delta, depth + 1);
    return;
  }
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if ((k === "t" || k === "at" || k.endsWith("At")) && typeof v === "number") {
      (value as Record<string, unknown>)[k] = v + delta;
    } else {
      shiftTimes(v, delta, depth + 1);
    }
  }
}

const memory = new Map<string, string>();
const memoryStorage: StateStorage = {
  getItem: (k) => memory.get(k) ?? null,
  setItem: (k, v) => void memory.set(k, v),
  removeItem: (k) => void memory.delete(k),
};

function safeStorage(): StateStorage {
  try {
    const probe = "__pulseq_probe__";
    localStorage.setItem(probe, "1");
    localStorage.removeItem(probe);
    return localStorage;
  } catch {
    return memoryStorage;
  }
}

const SEED = createInitialState(DEFAULT_SETTINGS, "seed");
rebuildStructures(SEED);

export const useHospitalStore = create<HospitalState>()(
  persist(
    (set, get) => ({
      ...SEED,
      settings: DEFAULT_SETTINGS,
      page: "landing",
      selectedPatientId: null,
      drawerOpen: false,
      hydrated: false,
      lastAlertReadAt: 0,
      demo: { active: false, stepIndex: 0, stepStartedAt: 0 },

      setPage: (page) => set({ page }),
      setSpeed: (speed) => set({ settings: { ...get().settings, speed } }),

      updateSettings: (patch) => {
        const s = get();
        const settings: Settings = { ...s.settings, ...patch };
        if (patch.bays === undefined && patch.specialLanes === undefined) {
          set({ settings });
          return;
        }
        const ctx = begin(s);
        ctx.settings = settings;
        if (patch.specialLanes !== undefined) {
          ctx.bays.forEach((b, i) => {
            b.lane = laneForIndex(i, settings.specialLanes);
          });
          for (const [id, p] of Object.entries(ctx.patients)) {
            if (p.status === "waiting" || p.status === "arriving" || p.status === "triage") {
              ctx.patients[id] = { ...p, lane: detectLane(p.age, p.symptoms, p.arrivalMode, settings.specialLanes) };
            }
          }
          waitingHeap.build(
            waitingHeap.toArray().map((p) => ctx.patients[p.id] ?? p),
          );
        }
        syncBays(ctx, bayTarget(settings, s.sim));
        if (settings.autoAssign) assignWaiting(ctx, ctx.clock);
        ctx.log("system", `Settings updated — ${Object.entries(patch).map(([k, val]) => `${k}: ${String(val)}`).join(", ")}`);
        commit(ctx, { settings });
      },

      addPatient: (input, opts) => {
        const ctx = begin(get());
        const p = registerPatient(ctx, input, opts?.source ?? "manual", !!opts?.fastTrack);
        commit(ctx);
        return p;
      },

      addRandomPatient: (forceLevel, fastTrack) => {
        const ctx = begin(get());
        const p = registerPatient(ctx, generateRandomInput(forceLevel), "simulation", !!fastTrack);
        commit(ctx);
        return p;
      },

      serveNext: () => {
        const s = get();
        const ctx = begin(s);
        if (waitingHeap.isEmpty) {
          ctx.alert("info", "Queue is empty", "There is no waiting patient to serve.");
        } else {
          if (!ctx.bays.some((b) => !b.patientId)) {
            const next = [...ctx.bays].sort((a, b) => (a.endsAt ?? 0) - (b.endsAt ?? 0))[0];
            if (next) {
              dischargePatient(ctx, next, ctx.clock);
              ctx.alerts.pop();
              ctx.log("system", `No bay was free — ${next.name} fast-forwarded to discharge for the demonstration`);
            }
          }
          assignWaiting(ctx, ctx.clock);
        }
        commit(ctx);
      },

      escalate: (id, by = "charge nurse") => {
        const s = get();
        const p = s.patients[id];
        if (!p) return;
        const ctx = begin(s);
        if (p.status !== "waiting" && p.status !== "arriving" && p.status !== "triage") {
          ctx.alert("info", "Cannot escalate", `${p.name} is already ${p.status.replace("-", " ")}.`);
          commit(ctx);
          return;
        }
        const newLevel = Math.max(1, p.triageLevel - 1) as TriageLevel;
        if (newLevel === p.triageLevel) {
          ctx.alert("info", "Already Level 1", `${p.name} already has the highest priority.`);
          commit(ctx);
          return;
        }
        const staged: Patient = { ...p, triageLevel: newLevel };
        const np = ctx.upd(
          id,
          {
            triageLevel: newLevel,
            manualOverride: true,
            effectiveLevel: effectiveLevel(staged, ctx.clock, ctx.settings.agingThresholdMin * 60_000),
            expectedTreatmentMs: Math.round(ESI[newLevel].treatmentMin * 60_000),
            triageExplanation: [...p.triageExplanation, `Escalated by ${by}: Level ${p.triageLevel} → Level ${newLevel}`],
            timeline: [...p.timeline, { t: ctx.clock, label: "Escalated", detail: `${by} raised priority L${p.triageLevel} → L${newLevel}${p.status === "waiting" ? " · heap decrease-key (O(log n))" : ""}` }],
          },
          p.status === "waiting" ? "decrease-key · escalate" : undefined,
        );
        ctx.log("escalate", `${p.name} escalated L${p.triageLevel} → L${newLevel}${p.status === "waiting" ? " (decrease-key, O(log n))" : " (still before the heap)"}`, id, newLevel);
        if (newLevel === 1) ctx.alert("critical", "Escalated to Level 1", `${p.name} is now Resuscitation priority${np?.status === "waiting" ? " and moves toward the heap root" : ""}.`, id);
        else ctx.alert("info", `Escalated to Level ${newLevel}`, `${p.name} — ${ESI[newLevel].name}`, id);
        commit(ctx);
      },

      retriage: (id, level, by = "charge nurse") => {
        const s = get();
        const p = s.patients[id];
        if (!p || p.triageLevel === level) return;
        const ctx = begin(s);
        const staged: Patient = { ...p, triageLevel: level };
        ctx.upd(
          id,
          {
            triageLevel: level,
            manualOverride: true,
            effectiveLevel: effectiveLevel(staged, ctx.clock, ctx.settings.agingThresholdMin * 60_000),
            expectedTreatmentMs: Math.round(ESI[level].treatmentMin * 60_000),
            triageExplanation: [...p.triageExplanation, `Re-triaged by ${by}: Level ${p.triageLevel} → Level ${level}`],
            timeline: [...p.timeline, { t: ctx.clock, label: "Re-triaged", detail: `${by} set ESI Level ${level}${p.status === "waiting" ? " · heap key updated (O(log n))" : ""}` }],
          },
          p.status === "waiting" ? "change-priority · re-triage" : undefined,
        );
        ctx.log("retriage", `${p.name} re-triaged L${p.triageLevel} → L${level}${p.status === "waiting" ? " (heap update-key, O(log n))" : ""}`, id, level);
        ctx.alert(level === 1 ? "critical" : "info", `Re-triaged to Level ${level}`, `${p.name} — ${ESI[level].name}`, id);
        commit(ctx);
      },

      cancelPatient: (id, reason = "left before treatment") => {
        const s = get();
        const p = s.patients[id];
        if (!p || p.status === "discharged" || p.status === "cancelled") return;
        const ctx = begin(s);
        const stage =
          p.status === "waiting" ? "priority queue" : p.status === "arriving" ? "arrival queue" : p.status === "triage" ? "triage desk" : "treatment bay";
        if (p.status === "waiting") traced(ctx, "remove · cancel", id, () => waitingHeap.remove(id));
        else if (p.status === "arriving") arrivalQueue.remove(id);
        else if (p.status === "triage") {
          ctx.triageCurrentId = null;
          ctx.triageEndsAt = 0;
        } else {
          const bay = ctx.bays.find((b) => b.patientId === id);
          if (bay) {
            bay.patientId = undefined;
            bay.startedAt = undefined;
            bay.endsAt = undefined;
          }
        }
        ctx.upd(id, { status: "cancelled", cancelledAt: ctx.clock, timeline: [...p.timeline, { t: ctx.clock, label: "Cancelled", detail: reason }] });
        ctx.cancelledIds = [id, ...ctx.cancelledIds];
        ctx.log("cancel", `${p.name} removed from the ${stage}${p.status === "waiting" ? " (swap with last leaf + restore, O(log n))" : ""} — ${reason}`, id, p.triageLevel);
        ctx.alert("info", "Patient removed", `${p.name} — ${reason}`);
        if (p.status === "in-treatment" && ctx.settings.autoAssign) assignWaiting(ctx, ctx.clock);
        if (p.status === "triage") startTriageIfFree(ctx);
        commit(ctx);
      },

      dischargeNow: (id) => {
        const s = get();
        const bay = s.bays.find((b) => b.patientId === id);
        if (!bay) return;
        const ctx = begin(s);
        dischargePatient(ctx, bay, ctx.clock);
        if (ctx.settings.autoAssign) assignWaiting(ctx, ctx.clock);
        commit(ctx);
      },

      updateNotes: (id, notes) => {
        const s = get();
        const p = s.patients[id];
        if (!p) return;
        set({ patients: { ...s.patients, [id]: { ...p, notes } } });
      },

      selectPatient: (id) => set({ selectedPatientId: id, drawerOpen: id !== null }),
      setDrawer: (open) => set({ drawerOpen: open }),

      startSimulation: (rate) => {
        const s = get();
        const ctx = begin(s);
        const sim: SimState = { ...s.sim, running: true, rate: rate ?? s.sim.rate, nextArrivalAt: Math.min(s.sim.nextArrivalAt, s.clock + 4000) };
        const r = SIM_RATES[sim.rate];
        ctx.log("sim", `Simulation started — ${r.label} load (~${r.perHour} patients/hour, Poisson arrivals)`);
        ctx.alert("info", "Simulation running", `${r.label} load · ~${r.perHour} patients per simulated hour`);
        commit(ctx, { sim });
      },

      stopSimulation: () => {
        const s = get();
        const ctx = begin(s);
        ctx.log("sim", "Simulation paused — random arrivals stopped");
        commit(ctx, { sim: { ...s.sim, running: false } });
      },

      setSimRate: (rate) => {
        const s = get();
        const ctx = begin(s);
        ctx.log("sim", `Arrival rate set to ${SIM_RATES[rate].label} (~${SIM_RATES[rate].perHour}/hour)`);
        commit(ctx, { sim: { ...s.sim, rate } });
      },

      triggerSurge: (count = 12) => {
        const s = get();
        const ctx = begin(s);
        const sim: SimState = { ...s.sim, surgeRemaining: s.sim.surgeRemaining + count, nextArrivalAt: s.clock + 1500 };
        ctx.log("sim", `Mass-casualty event — ${count} patients incoming over the next two minutes`);
        ctx.alert("info", "Mass-casualty surge", `${count} patients incoming — watch Level 1–2 bubble to the top of the heap.`);
        if (ctx.settings.sound) playWarning();
        commit(ctx, { sim });
      },

      toggleShortage: () => {
        const s = get();
        const ctx = begin(s);
        const sim: SimState = { ...s.sim, doctorShortage: !s.sim.doctorShortage };
        syncBays(ctx, bayTarget(ctx.settings, sim));
        if (sim.doctorShortage) {
          ctx.log("system", `Doctor shortage — two bays closed (${ctx.bays.length} of ${ctx.settings.bays} remain)`);
          ctx.alert("breach", "Doctor shortage", `Two bays closed — ${ctx.bays.length} of ${ctx.settings.bays} still staffed. Expect the queue to grow.`);
          if (ctx.settings.sound) playWarning();
        } else {
          ctx.log("system", "Staffing restored — all bays reopen");
          ctx.alert("info", "Staffing restored", `${ctx.bays.length} bays staffed again`);
          if (ctx.settings.autoAssign) assignWaiting(ctx, ctx.clock);
        }
        commit(ctx, { sim });
      },

      tick: (realDeltaMs) => {
        const s = get();
        if (!s.hydrated) return;
        const dt = Math.min(Math.max(realDeltaMs, 0), 1000) * s.settings.speed;
        if (dt <= 0) return;
        ensureStructures(s);
        const now = s.clock + dt;
        const ctx = begin(s, now);
        const agingMs = s.settings.agingThresholdMin * 60_000;

        // 1) treatment progress → discharges
        for (const bay of ctx.bays) {
          if (!bay.patientId) continue;
          bay.busyMs += dt;
          if (bay.endsAt !== undefined && now >= bay.endsAt) dischargePatient(ctx, bay, now);
        }
        if (ctx.settings.autoAssign) assignWaiting(ctx, now);

        // 2) triage desk (FIFO → triage → heap)
        if (ctx.triageCurrentId && now >= ctx.triageEndsAt) finishTriage(ctx);
        startTriageIfFree(ctx);

        // 3) anti-starvation aging + SLA monitoring
        for (const p of waitingHeap.toArray()) {
          const eff = effectiveLevel(p, now, agingMs);
          if (eff !== p.effectiveLevel) {
            ctx.upd(
              p.id,
              {
                effectiveLevel: eff,
                agedTimes: p.agedTimes + 1,
                timeline: [...p.timeline, { t: now, label: "Aged", detail: `Anti-starvation: effective priority L${p.effectiveLevel} → L${eff}` }],
              },
              "decrease-key · anti-starvation",
            );
            ctx.log("aging", `Starvation prevented — ${p.name} aged from L${p.effectiveLevel} to L${eff} after waiting ${fmtDuration(now - p.arrivedAt)} (decrease-key, O(log n))`, p.id, eff);
            ctx.alert("starvation", "Anti-starvation aging", `${p.name} waited ${fmtDuration(now - p.arrivedAt)} — priority raised to L${eff}`, p.id);
          }
          const cur = ctx.patients[p.id];
          if (cur && !cur.slaBreached && now - cur.arrivedAt > slaMs(cur.triageLevel)) {
            ctx.upd(p.id, {
              slaBreached: true,
              timeline: [...cur.timeline, { t: now, label: "SLA breached", detail: `Wait passed the ${ESI[cur.triageLevel].slaMin}-minute target for Level ${cur.triageLevel}` }],
            });
            ctx.log("breach", `SLA breach — ${cur.name} (L${cur.triageLevel}) has waited ${fmtDuration(now - cur.arrivedAt)}, target ${ESI[cur.triageLevel].slaMin} min`, p.id, cur.triageLevel);
            ctx.alert("breach", `SLA breach · Level ${cur.triageLevel}`, `${cur.name} waited ${fmtDuration(now - cur.arrivedAt)} — target ${ESI[cur.triageLevel].slaMin} min`, p.id);
          }
        }

        // 4) random arrivals (Poisson) + surge bursts
        const sim: SimState = { ...s.sim };
        if (sim.surgeRemaining > 0 && now >= sim.nextArrivalAt) {
          registerPatient(ctx, generateRandomInput(Math.random() < 0.25 ? 2 : Math.random() < 0.5 ? 3 : 4), "simulation", false);
          sim.generated += 1;
          sim.surgeRemaining -= 1;
          sim.nextArrivalAt = now + 5000 + Math.random() * 7000;
        } else if (sim.running && now >= sim.nextArrivalAt) {
          registerPatient(ctx, generateRandomInput(), "simulation", false);
          sim.generated += 1;
          sim.nextArrivalAt = now + exponentialInterval(SIM_RATES[sim.rate].meanMs);
        }

        // 5) closing bays that finished their patient are removed; staffing is reconciled
        ctx.bays = ctx.bays.filter((b) => !(b.closing && !b.patientId));
        syncBays(ctx, bayTarget(ctx.settings, sim));

        // 6) queue-length sampling
        let history = s.queueHistory;
        const lastT = history.length ? history[history.length - 1].t : Number.NEGATIVE_INFINITY;
        if (now - lastT >= SAMPLE_MS) history = [...history, { t: now, n: waitingHeap.size }].slice(-MAX_HISTORY);

        commit(ctx, { sim, queueHistory: history });
      },

      markAlertsRead: () => set({ lastAlertReadAt: get().clock }),
      clearTrace: () => set({ lastTrace: null }),

      resetAll: (mode) => {
        const s = get();
        const fresh = createInitialState(s.settings, mode);
        rebuildStructures(fresh);
        set({ ...fresh, selectedPatientId: null, drawerOpen: false });
      },

      setDemo: (demo) => set({ demo }),
    }),
    {
      name: "pulseq.hospital.v1",
      version: 1,
      storage: createJSONStorage(safeStorage),
      partialize: (s) =>
        ({
          clock: s.clock,
          startedAt: s.startedAt,
          seq: s.seq,
          nextId: s.nextId,
          baySeq: s.baySeq,
          settings: s.settings,
          patients: s.patients,
          bays: s.bays,
          arrivalIds: s.arrivalIds,
          waitingIds: s.waitingIds,
          triageCurrentId: s.triageCurrentId,
          triageEndsAt: s.triageEndsAt,
          dischargedIds: s.dischargedIds,
          cancelledIds: s.cancelledIds,
          events: s.events,
          alerts: s.alerts,
          lastAlertReadAt: s.lastAlertReadAt,
          queueHistory: s.queueHistory,
          lastTrace: s.lastTrace,
          sim: s.sim,
          page: s.page,
        }) as unknown as HospitalState,
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<HospitalState>;
        const merged = {
          ...current,
          ...p,
          settings: { ...current.settings, ...p.settings },
          sim: { ...current.sim, ...p.sim },
        } as HospitalState;
        // Time only passes while the app is open: if the tab was closed for a while, slide every
        // timestamp forward so waits, treatments and the audit log stay continuous.
        const drift = Date.now() - (p.clock ?? Date.now());
        if (p.clock !== undefined && drift > 60_000) {
          shiftTimes(merged, drift);
          merged.clock = p.clock + drift;
        }
        return merged;
      },
      onRehydrateStorage: () => (state) => {
        if (state) rebuildStructures(state);
        useHospitalStore.setState({ hydrated: true });
      },
    },
  ),
);
