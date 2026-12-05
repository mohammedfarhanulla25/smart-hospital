import { beforeEach, describe, expect, it } from "vitest";
import { useHospitalStore, waitingHeap, arrivalQueue, rebuildStructures } from "@/store/useHospitalStore";
import { metricsOf } from "@/store/selectors";
import { NORMAL_VITALS } from "@/lib/random";
import type { PatientInput } from "@/lib/types";

const st = () => useHospitalStore.getState();
const M = 60_000;
const input = (over: Partial<PatientInput> = {}): PatientInput => ({
  name: "Test Patient",
  age: 40,
  gender: "other",
  symptoms: ["back pain"],
  vitals: { ...NORMAL_VITALS, pain: 2 },
  arrivalMode: "walk-in",
  ...over,
});
const L4 = (name: string) => input({ name, symptoms: ["sprained ankle"], vitals: { ...NORMAL_VITALS, pain: 3 } });
const L3 = (name: string) => input({ name, symptoms: ["abdominal pain"], vitals: { ...NORMAL_VITALS, pain: 6 } });
const L2 = (name: string) => input({ name, symptoms: ["chest pain"], vitals: { ...NORMAL_VITALS, heartRate: 125, pain: 6 } });
const L5 = (name: string) => input({ name, symptoms: ["medication refill"], vitals: { ...NORMAL_VITALS, pain: 0 } });

function tick(ms: number, step = 1000) {
  const n = Math.ceil(ms / step);
  for (let i = 0; i < n; i++) st().tick(step);
}

beforeEach(() => {
  st().updateSettings({ speed: 1, sound: false, bays: 2, autoAssign: true, agingThresholdMin: 20, specialLanes: false });
  st().resetAll("empty");
  useHospitalStore.setState({ hydrated: true });
});

describe("PulseQ pipeline (store integration)", () => {
  it("moves a patient arrival queue → triage → heap → bay → discharged", () => {
    const p = st().addPatient(input())!;
    expect(p.status).toBe("arriving");
    expect(st().arrivalIds).toEqual([]);
    expect(st().triageCurrentId).toBe(p.id); // desk was idle → dequeued immediately
    tick(25_000);
    expect(st().patients[p.id].status).toBe("in-treatment");
    expect(st().bays.filter((b) => b.patientId === p.id).length).toBe(1);
    tick(8 * M);
    expect(st().patients[p.id].status).toBe("discharged");
    expect(st().dischargedIds).toContain(p.id);
    expect(st().bays.every((b) => !b.patientId)).toBe(true);
    const types = st().patients[p.id].timeline.map((e) => e.label);
    expect(types).toEqual(["Arrived", "Triage started", "Triaged", "Treatment started", "Discharged"]);
  });

  it("serves by urgency, not arrival; FIFO breaks ties inside a level", () => {
    st().updateSettings({ autoAssign: false });
    const a = st().addPatient(L4("Anna"), { fastTrack: true })!;
    const b = st().addPatient(L2("Ben"), { fastTrack: true })!;
    const c = st().addPatient(L2("Cleo"), { fastTrack: true })!;
    expect([a.triageLevel, b.triageLevel, c.triageLevel]).toEqual([4, 2, 2]);
    expect(waitingHeap.peek()?.id).toBe(b.id);
    st().serveNext(); // both bays are free → both roots are assigned in one pass
    expect(st().patients[b.id].status).toBe("in-treatment");
    expect(st().patients[c.id].status).toBe("in-treatment");
    expect(st().patients[a.id].status).toBe("waiting");
    expect(st().lastTrace?.op).toMatch(/extract-min/);
    st().serveNext(); // no bay free → earliest bay is fast-forwarded, then Anna is treated
    expect(waitingHeap.size).toBe(0);
    expect(st().patients[a.id].status).toBe("in-treatment");
  });

  it("escalates with decrease-key and cancels with heap remove", () => {
    st().updateSettings({ autoAssign: false });
    const a = st().addPatient(L4("Anna"), { fastTrack: true })!;
    tick(1000);
    const b = st().addPatient(L3("Ben"), { fastTrack: true })!;
    tick(1000);
    const c = st().addPatient(L5("Cleo"), { fastTrack: true })!;
    expect(waitingHeap.peek()?.id).toBe(b.id);
    st().escalate(a.id);
    expect(st().patients[a.id].triageLevel).toBe(3);
    expect(waitingHeap.peek()?.id).toBe(a.id); // same level → FIFO tie-break: Anna arrived first
    st().escalate(a.id);
    expect(waitingHeap.peek()?.id).toBe(a.id); // now L2 → root
    expect(st().lastTrace?.op).toMatch(/decrease-key/);
    st().cancelPatient(b.id);
    expect(waitingHeap.has(b.id)).toBe(false);
    expect(st().waitingIds).not.toContain(b.id);
    expect(st().patients[b.id].status).toBe("cancelled");
    expect(waitingHeap.sorted().map((p) => p.id)).toEqual([a.id, c.id]);
  });

  it("aging raises the effective level and SLA breaches raise alerts", () => {
    st().updateSettings({ autoAssign: false, agingThresholdMin: 5 });
    const p = st().addPatient(L5("Cleo"), { fastTrack: true })!;
    tick(6 * M);
    expect(st().patients[p.id].effectiveLevel).toBe(4);
    expect(st().alerts.some((a) => a.kind === "starvation")).toBe(true);
    tick(120 * M);
    expect(st().patients[p.id].effectiveLevel).toBe(1);
    expect(st().patients[p.id].slaBreached).toBe(true);
    expect(st().alerts.some((a) => a.kind === "breach")).toBe(true);
    expect(st().events.some((e) => e.type === "aging")).toBe(true);
  });

  it("survives a 3-hour stress run: busy load + surge + doctor shortage", () => {
    st().startSimulation("normal");
    tick(10 * M);
    st().triggerSurge(12);
    tick(5 * M);
    st().toggleShortage();
    expect(st().bays.length).toBeLessThanOrEqual(2); // busy bays close as soon as they free up
    tick(60 * M);
    expect(st().bays.length).toBe(1);
    st().toggleShortage();
    expect(st().bays.length).toBe(2);
    tick(100 * M);
    const s = st();
    let waiting = 0;
    for (const id of s.waitingIds) {
      expect(s.patients[id]?.status).toBe("waiting");
      waiting++;
    }
    expect(waitingHeap.size).toBe(waiting);
    expect(arrivalQueue.size).toBe(s.arrivalIds.length);
    for (const b of s.bays) if (b.patientId) expect(s.patients[b.patientId]?.status).toBe("in-treatment");
    const m = metricsOf(s);
    expect(m.treated).toBeGreaterThan(30);
    expect(m.levelCompare.length).toBe(5);
    expect(Number.isFinite(m.improvement)).toBe(true);
    expect(s.events.length).toBeLessThanOrEqual(600);
    expect(s.queueHistory.length).toBeLessThanOrEqual(240);
  }, 60_000);

  it("rebuilds the heap and queue from persisted ids in the same order", () => {
    st().updateSettings({ autoAssign: false });
    const a = st().addPatient(L4("Anna"), { fastTrack: true })!;
    st().addPatient(L2("Ben"), { fastTrack: true })!;
    st().addPatient(L3("Cleo"), { fastTrack: true })!;
    const dan = st().addPatient(L5("Dan"))!; // desk idle → straight to triage
    const eric = st().addPatient(L5("Eric"))!; // waits in the FIFO line
    expect(st().triageCurrentId).toBe(dan.id);
    expect(st().arrivalIds).toEqual([eric.id]);
    const before = waitingHeap.toArray().map((p) => p.id);
    const peekBefore = waitingHeap.peek()?.id;
    waitingHeap.clear();
    arrivalQueue.clear();
    rebuildStructures({ waitingIds: before, arrivalIds: st().arrivalIds, patients: JSON.parse(JSON.stringify(st().patients)) });
    expect(waitingHeap.size).toBe(3);
    expect(waitingHeap.peek()?.id).toBe(peekBefore);
    expect(waitingHeap.toArray().map((p) => p.id)).toEqual(before);
    expect(arrivalQueue.size).toBe(1);
    expect(arrivalQueue.peek()?.id).toBe(eric.id);
    expect(a.id).toMatch(/^P-\d+$/);
  });
});
