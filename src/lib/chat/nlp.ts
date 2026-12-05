import type { Bay, Gender, Patient, PatientInput, Vitals, ArrivalMode } from "../types";
import { ALL_SYMPTOMS, suggestTriage } from "../triage";
import { NORMAL_VITALS, randomName } from "../random";
import { comparePatients, waitedMs } from "../aging";
import { ESI } from "../esi";
import { fmtDuration, fmtTime } from "../format";
import { computeMetrics } from "../analytics";

export interface ChatStateView {
  clock: number;
  startedAt: number;
  patients: Record<string, Patient>;
  waitingIds: string[];
  arrivalIds: string[];
  triageCurrentId: string | null;
  bays: Bay[];
  events: { t: number; type: string; message: string }[];
  alerts: { t: number; kind: string; title: string; message: string }[];
  settings: { specialLanes: boolean; agingThresholdMin: number; bays: number; speed: number; sound: boolean; theme: string };
  sim: { running: boolean; doctorShortage: boolean; rate: string };
}

export type ChatPage = "dashboard" | "floor" | "heap" | "analytics" | "audit" | "settings" | "landing";

export type ChatIntent =
  | { type: "answer"; text: string; chips?: string[] }
  | { type: "action"; action: "navigate"; page: ChatPage; text: string }
  | { type: "action"; action: "startSim" | "stopSim" | "surge" | "serveNext" | "shortage" | "demo" | "theme" | "sound"; text: string }
  | { type: "confirm"; kind: "escalate"; patientId: string; text: string }
  | { type: "confirm"; kind: "addPatient"; input: PatientInput; text: string }
  | { type: "confirm"; kind: "reset"; text: string };

export const DEFAULT_CHIPS = [
  "Who is next?",
  "How many critical patients are waiting?",
  "Explain how the heap works",
  "Add a patient with chest pain, 62 years old, HR 130",
  "Start simulation",
  "Show analytics",
];

// ───────────────────────────── helpers ─────────────────────────────

function waitingSorted(s: ChatStateView): Patient[] {
  return s.waitingIds.map((id) => s.patients[id]).filter((p): p is Patient => !!p && p.status === "waiting").sort(comparePatients);
}

function activePatients(s: ChatStateView): Patient[] {
  return Object.values(s.patients).filter((p) => p.status !== "cancelled");
}

export function findPatient(text: string, s: ChatStateView): Patient | undefined {
  const t = text.toLowerCase();
  const idMatch = t.match(/\bp-\d{3,}\b/);
  if (idMatch) return activePatients(s).find((p) => p.id.toLowerCase() === idMatch[0]);
  const all = activePatients(s);
  const rank = (p: Patient) => (p.status === "waiting" ? 0 : p.status === "in-treatment" ? 1 : p.status === "triage" || p.status === "arriving" ? 2 : 3);
  const pool = [...all].sort((a, b) => rank(a) - rank(b) || b.arrivedAt - a.arrivedAt);
  for (const p of pool) {
    const full = p.name.toLowerCase();
    if (new RegExp(`\\b${full.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(t)) return p;
  }
  for (const p of pool) {
    const first = p.name.split(" ")[0].toLowerCase();
    if (first.length > 2 && new RegExp(`\\b${first}\\b`).test(t)) return p;
  }
  return undefined;
}

function num(re: RegExp, text: string): number | undefined {
  const m = text.match(re);
  return m ? parseFloat(m[1]) : undefined;
}

const SYNONYMS: Record<string, string> = {
  "trouble breathing": "difficulty breathing",
  "can't breathe": "difficulty breathing",
  "cant breathe": "difficulty breathing",
  "short of breath": "difficulty breathing",
  "sob": "difficulty breathing",
  "heart pain": "chest pain",
  "chest pressure": "chest pain",
  "chest tightness": "chest pain",
  "broken bone": "fracture",
  "broke": "fracture",
  "cut": "laceration",
  "feverish": "fever",
  "unconscious": "unresponsive",
  "passed out": "unresponsive",
  "stabbing": "severe abdominal pain",
};

export interface ParsedClinical {
  age?: number;
  hr?: number;
  spo2?: number;
  sys?: number;
  dia?: number;
  temp?: number;
  pain?: number;
  rr?: number;
  gender?: Gender;
  mode?: ArrivalMode;
  name?: string;
  symptoms: string[];
}

export function parseClinical(text: string): ParsedClinical {
  const t = text.toLowerCase();
  const symptoms = new Set<string>();
  for (const sym of ALL_SYMPTOMS) if (t.includes(sym)) symptoms.add(sym);
  for (const [k, v] of Object.entries(SYNONYMS)) if (t.includes(k)) symptoms.add(v);
  if (/\bchest\b.*\bpain\b/.test(t)) symptoms.add("chest pain");

  const age =
    num(/(\d{1,3})\s*(?:years? old|y\.?o\.?|yo\b|-year-old|yrs?\b|years\b)/, t) ??
    num(/\bage\s*(?:of|is|:)?\s*(\d{1,3})/, t) ??
    num(/\b(\d{1,3})\s*and\b/, t);
  const hr = num(/(?:hr|heart rate|pulse|bpm)\s*(?:of|is|:)?\s*(\d{2,3})/, t) ?? num(/(\d{2,3})\s*bpm/, t);
  const spo2 = num(/(?:spo2|sats?|oxygen|saturation)\s*(?:of|is|:)?\s*(\d{2,3})/, t);
  const bp = t.match(/(?:bp|b\.p\.|blood pressure)\s*(?:of|is|:)?\s*(\d{2,3})\s*\/\s*(\d{2,3})/);
  const temp = num(/(?:temp|temperature|fever of|fever)\s*(?:of|is|:)?\s*(\d{2}(?:\.\d)?)/, t);
  const pain = num(/\bpain\s*(?:of|is|:)?\s*(\d{1,2})\s*\/?\s*(?:10)?/, t) ?? num(/(\d{1,2})\s*\/\s*10\b/, t);
  const rr = num(/(?:rr|respiratory rate|breaths? per minute)\s*(?:of|is|:)?\s*(\d{1,2})/, t);
  const gender: Gender | undefined = /\b(male|man|boy|he|his)\b/.test(t)
    ? "male"
    : /\b(female|woman|girl|she|her)\b/.test(t)
      ? "female"
      : /\b(non-?binary|other)\b/.test(t)
        ? "other"
        : undefined;
  const mode: ArrivalMode | undefined = /ambulance/.test(t)
    ? "ambulance"
    : /helicopter|airlift/.test(t)
      ? "helicopter"
      : /police|custody/.test(t)
        ? "police"
        : undefined;
  const nameMatch = text.match(/\b(?:named|called|patient|for|register|intake|add)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/);
  return {
    age: age !== undefined && age >= 0 && age <= 110 ? Math.round(age) : undefined,
    hr,
    spo2,
    sys: bp ? parseFloat(bp[1]) : undefined,
    dia: bp ? parseFloat(bp[2]) : undefined,
    temp,
    pain: pain !== undefined && pain <= 10 ? pain : undefined,
    rr,
    gender,
    mode,
    name: nameMatch ? nameMatch[1] : undefined,
    symptoms: [...symptoms],
  };
}

function buildInput(c: ParsedClinical): PatientInput {
  const vitals: Vitals = {
    ...NORMAL_VITALS,
    heartRate: c.hr ?? NORMAL_VITALS.heartRate,
    spo2: c.spo2 ?? NORMAL_VITALS.spo2,
    systolic: c.sys ?? NORMAL_VITALS.systolic,
    diastolic: c.dia ?? NORMAL_VITALS.diastolic,
    temperature: c.temp ?? NORMAL_VITALS.temperature,
    respiratoryRate: c.rr ?? NORMAL_VITALS.respiratoryRate,
    pain: c.pain ?? (c.symptoms.length ? 5 : 0),
  };
  const gender: Gender = c.gender ?? (Math.random() < 0.5 ? "female" : "male");
  return {
    name: c.name ?? randomName(),
    age: c.age ?? 20 + Math.floor(Math.random() * 60),
    gender,
    symptoms: c.symptoms.length ? c.symptoms : ["abdominal pain"],
    vitals,
    arrivalMode: c.mode ?? "walk-in",
  };
}

function statusPhrase(p: Patient, s: ChatStateView): string {
  switch (p.status) {
    case "arriving":
      return "in the arrival line (FIFO queue, position " + (s.arrivalIds.indexOf(p.id) + 1) + ")";
    case "triage":
      return "at the triage desk right now";
    case "waiting":
      return "waiting in the priority queue";
    case "in-treatment": {
      const bay = s.bays.find((b) => b.patientId === p.id);
      return `in treatment${bay ? ` in ${bay.name} with ${bay.doctor}` : ""}`;
    }
    case "discharged":
      return "discharged";
    default:
      return "removed";
  }
}

function levelTag(p: Patient): string {
  const aged = p.effectiveLevel !== p.triageLevel ? ` (effective L${p.effectiveLevel} after aging)` : "";
  return `L${p.triageLevel}${aged}`;
}

// ───────────────────────────── answers ─────────────────────────────

function whoNext(s: ChatStateView): string {
  const q = waitingSorted(s);
  if (!q.length) return "The priority queue is **empty** — every waiting patient has a bay. New arrivals go straight to the top of the heap.";
  const [next, ...rest] = q;
  const lines = rest.slice(0, 4).map((p, i) => `${i + 2}. ${p.name} · ${levelTag(p)} · waited ${fmtDuration(waitedMs(p, s.clock))}`);
  return `**${next.name}** is next — ESI Level ${next.triageLevel} (${ESI[next.triageLevel].name}), waited ${fmtDuration(waitedMs(next, s.clock))}. They sit at the **root of the min-heap** (peek is O(1)).${lines.length ? `\n\nBehind them:\n1. ${next.name}\n${lines.join("\n")}` : ""}`;
}

function criticalCount(s: ChatStateView): string {
  const q = waitingSorted(s);
  const crit = q.filter((p) => p.triageLevel <= 2);
  const l1 = crit.filter((p) => p.triageLevel === 1).length;
  const l2 = crit.filter((p) => p.triageLevel === 2).length;
  const inTx = Object.values(s.patients).filter((p) => p.status === "in-treatment" && p.triageLevel <= 2);
  let text = `**${crit.length}** critical patient${crit.length === 1 ? "" : "s"} waiting (Level 1: ${l1}, Level 2: ${l2}).`;
  if (crit.length) text += `\n${crit.map((p) => `• ${p.name} — ${levelTag(p)}, waited ${fmtDuration(waitedMs(p, s.clock))}`).join("\n")}`;
  if (inTx.length) text += `\n\nAlready in treatment: ${inTx.map((p) => p.name).join(", ")}.`;
  return text;
}

function waitingCount(s: ChatStateView): string {
  const q = waitingSorted(s);
  const byLevel = [1, 2, 3, 4, 5].map((l) => `L${l}: ${q.filter((p) => p.triageLevel === l).length}`).join(" · ");
  return `**${q.length}** patient${q.length === 1 ? "" : "s"} in the priority queue (${byLevel}), ${s.arrivalIds.length} in the arrival line${s.triageCurrentId ? `, ${s.patients[s.triageCurrentId]?.name ?? "someone"} at triage` : ""}.`;
}

function patientWait(p: Patient, s: ChatStateView): string {
  const waited = waitedMs(p, s.clock);
  if (p.status === "waiting") {
    const sorted = waitingSorted(s);
    const pos = sorted.findIndex((x) => x.id === p.id) + 1;
    const ahead = sorted.slice(0, Math.max(0, pos - 1));
    const free = s.bays.filter((b) => !b.patientId).length;
    const bayFree = s.bays.filter((b) => b.patientId && b.endsAt).map((b) => Math.max(0, (b.endsAt ?? 0) - s.clock));
    let eta = free ? 0 : bayFree.length ? Math.min(...bayFree) : p.expectedTreatmentMs;
    for (const a of ahead) eta += a.expectedTreatmentMs / Math.max(1, s.bays.length);
    return `**${p.name}** (${levelTag(p)}) has waited **${fmtDuration(waited)}** and is #${pos} in the priority queue. Estimated time to treatment: **~${fmtDuration(eta)}** (work-conserving estimate, assumes no new Level 1–2 arrivals).`;
  }
  if (p.status === "in-treatment") {
    const bay = s.bays.find((b) => b.patientId === p.id);
    const left = bay?.endsAt ? Math.max(0, bay.endsAt - s.clock) : 0;
    return `**${p.name}** is ${statusPhrase(p, s)}, started at ${fmtTime(p.treatmentStartedAt ?? p.arrivedAt)} after waiting ${fmtDuration(waited)}. About ${fmtDuration(left)} left.`;
  }
  if (p.status === "discharged") return `**${p.name}** was discharged. They waited ${fmtDuration(waited)} before treatment started at ${fmtTime(p.treatmentStartedAt ?? p.arrivedAt)}.`;
  return `**${p.name}** is ${statusPhrase(p, s)} — ${levelTag(p)}, arrived ${fmtTime(p.arrivedAt)} (${fmtDuration(waited)} ago).`;
}

function explainOrder(a: Patient, b: Patient, s: ChatStateView): string {
  const parts: string[] = [];
  parts.push(`**${a.name}** (L${a.triageLevel}, arrived ${fmtTime(a.arrivedAt)}) was ranked ahead of **${b.name}** (L${b.triageLevel}, arrived ${fmtTime(b.arrivedAt)}).`);
  parts.push("The min-heap orders by **(1) effective ESI level → (2) arrival time → (3) registration number**.");
  if (a.effectiveLevel !== b.effectiveLevel) {
    parts.push(
      a.effectiveLevel < b.effectiveLevel
        ? `${a.name} is more urgent (L${a.effectiveLevel} < L${b.effectiveLevel}), so arrival order never comes into play.`
        : `${b.name} has the better effective level, so ${b.name} would be served first.`,
    );
    if (a.agedTimes || b.agedTimes) parts.push(`Aging is active: ${a.agedTimes ? `${a.name} aged ${a.agedTimes}× to L${a.effectiveLevel}` : `${a.name} has not aged`}; ${b.agedTimes ? `${b.name} aged ${b.agedTimes}× to L${b.effectiveLevel}` : `${b.name} has not aged`}.`);
  } else {
    parts.push(`Same effective level, so the **FIFO tie-break** applies: ${a.arrivedAt <= b.arrivedAt ? `${a.name} arrived earlier` : `${b.name} arrived earlier`}.`);
  }
  const aStatus = a.status === "in-treatment" || a.status === "discharged" ? `was treated after ${fmtDuration(waitedMs(a, s.clock))}` : `has waited ${fmtDuration(waitedMs(a, s.clock))}`;
  const bStatus = b.status === "in-treatment" || b.status === "discharged" ? `was treated after ${fmtDuration(waitedMs(b, s.clock))}` : `is still waiting (${fmtDuration(waitedMs(b, s.clock))})`;
  parts.push(`${a.name} ${aStatus}; ${b.name} ${bStatus}. Under plain FIFO ${b.arrivedAt < a.arrivedAt ? `${b.name} would have gone first` : `${a.name} would still go first`}.`);
  return parts.join("\n\n");
}

export const HEAP_EXPLANATION = `**How the priority queue works**
Waiting patients live in a **binary min-heap** stored in an array. The root (index 0) is always the most urgent patient; the children of index *i* are *2i+1* and *2i+2*, its parent is *(i−1)/2*.

• **Insert** (triage → heap): append at the next free leaf, then **bubble-up** — swap with the parent while you are more urgent. *O(log n)*
• **Extract-min** (a bay frees up): take the root, move the last leaf to the root, then **heapify-down** — swap with the more urgent child. *O(log n)*
• **Peek** ("who is next?"): read the root. *O(1)*
• **Decrease-key** (escalate / aging): a hash map gives the patient's index in O(1); update the key and bubble up. *O(log n)*
• **Remove** (cancel / leave): swap with the last leaf, pop, restore. *O(log n)*

Ordering key: **(effective ESI level, arrival time, registration #)** — severity first, FIFO inside the same level. Aging lowers the effective level every N minutes so nobody starves. Open the **Heap Visualizer** to watch each swap.`;

export const QUEUE_EXPLANATION = `**Two queues, two jobs**
1. **Arrival queue (FIFO)** — a plain queue with a head pointer. Everyone is triaged strictly in arrival order: enqueue O(1), dequeue O(1). Fairness is all that matters at the desk.
2. **Priority queue (min-heap)** — after triage, patients wait by *urgency*, not arrival. Bays always take the root.

The FIFO tie-break inside the heap means Level 3 patients are still seen in arrival order among themselves. The Analytics page replays every shift under FIFO to show how much sooner critical patients are treated.`;

export const AGING_EXPLANATION = `**Anti-starvation aging**
Low-acuity patients could wait forever if urgent cases keep arriving. Every *aging threshold* (currently set in Settings, default 20 min) a patient spends waiting, their **effective level improves by one** (L5 → L4 → L3 …), never beyond Level 1. The ticker recomputes the effective level each tick and performs a heap **decrease-key** — O(log n) — which is exactly what you see as "Starvation prevented" alerts.`;

export const ESI_EXPLANATION = `**Emergency Severity Index (ESI)**
• **L1 Resuscitation** — immediate life-save (unresponsive, SpO₂ < 90, shock)
• **L2 Emergent** — high-risk, shouldn't wait (chest pain, difficulty breathing, tachycardia ≥ 120)
• **L3 Urgent** — stable but needs ≥ 2 resources (abdominal pain, fever, fracture)
• **L4 Less urgent** — one resource (sprain, minor laceration, rash)
• **L5 Non-urgent** — no resources (refills, paperwork)

Describe a patient (symptoms, age, HR, SpO₂…) and I'll show which rules fire. Decision support only — not medical advice.`;

function baysStatus(s: ChatStateView): string {
  const free = s.bays.filter((b) => !b.patientId);
  const busy = s.bays.filter((b) => b.patientId);
  const lines = busy.map((b) => {
    const p = b.patientId ? s.patients[b.patientId] : undefined;
    const left = b.endsAt ? Math.max(0, b.endsAt - s.clock) : 0;
    return `• ${b.name} (${b.doctor}${b.lane !== "general" ? `, ${b.lane}` : ""}) — ${p ? `${p.name} L${p.triageLevel}, ${fmtDuration(left)} left` : "free"}`;
  });
  return `**${free.length} of ${s.bays.length} bays free**${s.sim.doctorShortage ? " (doctor shortage: two bays closed)" : ""}.${lines.length ? `\n${lines.join("\n")}` : ""}${free.length ? `\n\nFree: ${free.map((b) => `${b.name} (${b.doctor})`).join(", ")} — the heap root is assigned automatically.` : "\n\nWhen a bay frees up, the heap root (O(log n) extract-min) is assigned automatically."}`;
}

function slaStatus(s: ChatStateView): string {
  const breached = Object.values(s.patients).filter((p) => p.slaBreached && p.status !== "cancelled");
  const waiting = waitingSorted(s);
  const atRisk = waiting.filter((p) => !p.slaBreached && waitedMs(p, s.clock) > 0.75 * ESI[p.triageLevel].slaMin * 60_000);
  return `**${breached.length}** SLA breach${breached.length === 1 ? "" : "es"} so far (targets: L1 1 min · L2 10 · L3 30 · L4 60 · L5 120).${breached.length ? `\n${breached.slice(0, 5).map((p) => `• ${p.name} L${p.triageLevel} — ${p.status === "waiting" ? "waiting" : "waited"} ${fmtDuration(waitedMs(p, s.clock))}`).join("\n")}` : ""}${atRisk.length ? `\n\nAt risk right now: ${atRisk.map((p) => `${p.name} (L${p.triageLevel}, ${fmtDuration(waitedMs(p, s.clock))})`).join(", ")}.` : ""}`;
}

function metricsSummary(s: ChatStateView): string {
  const m = computeMetrics({ patients: s.patients, bays: s.bays, clock: s.clock, startedAt: s.startedAt, queueHistory: [] });
  const imp = m.improvement > 0 ? m.improvement.toFixed(1) : "–";
  return `**Shift so far** (${Math.round(m.elapsedMin)} min)
• Treated ${m.treated}, discharged ${m.discharged} · throughput ${m.throughputPerHour ? m.throughputPerHour.toFixed(0) : "–"}/h
• Average wait ${fmtDuration(m.avgWait)} · longest ${m.longestWait ? `${fmtDuration(m.longestWait.ms)} (${m.longestWait.name})` : "–"}
• Critical (L1–2) time to treatment: **${fmtDuration(m.criticalPq * 60_000)}** with the priority queue vs **${fmtDuration(m.criticalFifo * 60_000)}** under FIFO — **${imp}× faster**
• ${m.breaches} SLA breaches · bay utilization ${Math.round(m.avgUtilization * 100)}%`;
}

function helpText(): string {
  return `I'm the PulseQ assistant. I can **answer** questions about the live queue and **do things** for you:
• "Who is next?" · "How many critical patients?" · "How long is the wait for Daniel Kim?"
• "Why was Marcus Webb served before Grace Miller?" — I explain the priority logic
• "Add a patient with chest pain, 62 years old, HR 130, SpO2 91" — I parse it and ask you to confirm
• "Escalate Daniel Kim" · "Serve next" · "Start simulation" · "Trigger a surge" · "Doctor shortage"
• "Show analytics / floor / heap / audit / settings" · "Start the demo"
• "Explain the heap / the queue / aging" — the judge-friendly version
• "What triage level for a 70-year-old with difficulty breathing and SpO2 90?"`;
}

function triageFromText(text: string): string | null {
  const c = parseClinical(text);
  if (!c.symptoms.length && c.hr === undefined && c.spo2 === undefined && c.pain === undefined && c.temp === undefined && c.sys === undefined) return null;
  const input = buildInput(c);
  const r = suggestTriage(input);
  const reasons = r.rules.slice(0, 5).map((x) => `• [L${x.level}] ${x.text}`);
  return `**Suggested: ESI Level ${r.level} — ${ESI[r.level].name}** for a ${input.age}-year-old with ${input.symptoms.join(", ") || "no symptoms recorded"}${c.hr !== undefined ? `, HR ${c.hr}` : ""}${c.spo2 !== undefined ? `, SpO₂ ${c.spo2}%` : ""}${c.pain !== undefined ? `, pain ${c.pain}/10` : ""}.\nRules that fired:\n${reasons.join("\n")}\n\n_⚠️ Decision support for training and demos — not medical advice. A nurse makes the final call._`;
}

// ───────────────────────────── intent parser ─────────────────────────────

export function parseIntent(raw: string, s: ChatStateView): ChatIntent | null {
  const text = raw.trim();
  const t = text.toLowerCase();
  if (!t) return null;
  const question = /\b(who|what|which|how|why|when|where|is|are|was|were|do|does|did|can|could|explain|tell)\b/.test(t);

  // ---- actions ----
  if (/\b(start|run|begin|launch|resume)\b.*\b(simulation|simulate|arrivals|sim)\b/.test(t)) {
    return { type: "action", action: "startSim", text: "Simulation started — random (Poisson) arrivals are flowing through triage into the heap." };
  }
  if (/\b(stop|pause|halt|end)\b.*\b(simulation|simulate|arrivals|sim)\b/.test(t)) {
    return { type: "action", action: "stopSim", text: "Simulation paused — no more random arrivals." };
  }
  if (/\b(surge|mass[- ]casualt|disaster|pile[- ]up|multi[- ]vehicle|mci)\b/.test(t) && !question) {
    return { type: "action", action: "surge", text: "Mass-casualty surge triggered — 12 patients arrive over the next two minutes. Watch Level 1–2 bubble to the top." };
  }
  if (/\b(shortage|fewer doctors|less doctors|understaffed|staff shortage|doctor shortage)\b/.test(t)) {
    return { type: "action", action: "shortage", text: "Toggling the doctor shortage — two bays close and the queue should start building." };
  }
  if ((/\b(serve|treat|call|take|bring)\b.*\b(next|first)\b|\bdequeue\b|\bnext patient\b/.test(t)) && !question) {
    return { type: "action", action: "serveNext", text: "Serving the heap root now." };
  }
  if (/\b(escalate|bump up|raise|prioriti[sz]e|increase priority|make urgent)\b/.test(t)) {
    const p = findPatient(text, s);
    if (p) return { type: "confirm", kind: "escalate", patientId: p.id, text: `Escalate **${p.name}** from Level ${p.triageLevel} to Level ${Math.max(1, p.triageLevel - 1)}?` };
    const q = waitingSorted(s);
    return { type: "answer", text: q.length ? `Which patient should I escalate? Currently waiting: ${q.map((x) => x.name).join(", ")}.` : "Nobody is waiting right now." };
  }
  if (/\b(reset|restart|wipe|clear everything|start over)\b/.test(t)) {
    return { type: "confirm", kind: "reset", text: "Reset the whole department? This clears every patient and reloads the sample shift." };
  }
  if ((/\b(start|run|launch|play|show|begin)\b.*\b(demo|tour|story|walkthrough)\b|\bdemo mode\b|\btour\b/.test(t)) && !question) {
    return { type: "action", action: "demo", text: "Starting the 2-minute guided demo. Sit back — I'll narrate each step." };
  }
  if (/\b(dark|light)\b.*\b(theme|mode)\b|\bswitch (the )?theme\b|\btoggle (the )?theme\b/.test(t)) {
    return { type: "action", action: "theme", text: "Switched the theme." };
  }
  if (/\b(sound|audio|mute|unmute|silence|beep)\b/.test(t) && /\b(toggle|turn|switch|on|off|mute|unmute|silence)\b/.test(t)) {
    return { type: "action", action: "sound", text: "Toggled the sound." };
  }
  const addMatch =
    /\b(add|register|intake|check in|check-in|enqueue|admit|create|new)\b/.test(t) &&
    (/\b(patient|years? old|y\/o|pain|hr\b|spo2|chest|male|female|named|with|breathing|fever|bleeding|unresponsive)\b/.test(t) || /^(add|register|intake|new)\b/.test(t));
  if (addMatch && !question) {
    const input = buildInput(parseClinical(text));
    const r = suggestTriage(input);
    return { type: "confirm", kind: "addPatient", input, text: `I parsed this into an intake form. Rules suggest **Level ${r.level} — ${ESI[r.level].name}**. Confirm to register and enqueue (O(log n)).` };
  }

  // ---- navigation ----
  const nav = (re: RegExp, page: ChatPage, label: string): ChatIntent | null => (re.test(t) ? { type: "action", action: "navigate", page, text: `Opening ${label}.` } : null);
  const navIntent =
    nav(/\b(analytics|stats|statistics|charts?|metrics|comparison)\b/, "analytics", "Analytics") ??
    nav(/\b(floor|3d|hospital|building|scene|isometric)\b/, "floor", "the 3D floor") ??
    nav(/\b(heap|visuali[sz]er|binary tree|tree view)\b/, "heap", "the Heap Visualizer") ??
    nav(/\b(audit|event log|log|history)\b/, "audit", "the Audit Log") ??
    nav(/\b(settings|config|preferences)\b/, "settings", "Settings") ??
    nav(/\b(dashboard|board|live queue|queue board)\b/, "dashboard", "Dashboard") ??
    nav(/\b(home|landing|welcome page)\b/, "landing", "the landing page");
  if (navIntent && (/\b(show|open|go|goto|navigate|take me|switch|view|display|visit)\b/.test(t) || !question)) return navIntent;

  // ---- questions ----
  const patient = findPatient(text, s);
  if (/\b(why|how come)\b.*\b(before|ahead of|skipped|jumped|over|first|served|seen|waited|chosen|picked)\b/.test(t)) {
    const names = [...text.matchAll(/\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?\b/g)].map((m) => m[0]);
    const found = names.map((n) => activePatients(s).find((p) => p.name === n || p.name.startsWith(n + " "))).filter((p): p is Patient => !!p);
    let a = patient;
    let b = found.find((p) => p.id !== a?.id);
    if (a && !b) {
      const pa: Patient = a;
      const q = waitingSorted(s);
      const idx = q.findIndex((p) => p.id === pa.id);
      b = idx >= 0 && idx < q.length - 1 ? q[q.length - 1] : Object.values(s.patients).find((p) => p.id !== pa.id && p.arrivedAt < pa.arrivedAt && p.status !== "cancelled");
    }
    if (!a && found.length >= 2) {
      a = found[0];
      b = found[1];
    }
    if (a && b) return { type: "answer", text: explainOrder(a, b, s) };
  }
  if (/\bhow many\b|\bcount\b|\bnumber of\b/.test(t) && /\b(critical|level 1|level 2|resuscitation|emergent|red|orange|high[- ]acuity|urgent)\b/.test(t) && !/\blevel 3\b|\burgent only\b/.test(t)) {
    return { type: "answer", text: criticalCount(s), chips: ["Who is next?", "How many patients are waiting?", "Show analytics"] };
  }
  if (/\bhow many\b|\bcount\b|\bnumber of\b/.test(t) && /\b(waiting|in (the )?queue|queued|patients|pending|line)\b/.test(t)) {
    return { type: "answer", text: waitingCount(s), chips: ["Who is next?", "How many critical patients are waiting?", "Show bays"] };
  }
  if (/\bwho\b.*\b(next|first|on top|at the root|up)\b|\bwhat.?s next\b|\bwhat is next\b|\bnext patient\b|\bwho.?s up\b/.test(t)) {
    return { type: "answer", text: whoNext(s), chips: ["How many critical patients are waiting?", "Serve next", "Open the heap"] };
  }
  if (/\bhow (long|much)|\b eta\b|\bwait|waiting|\bwhen\b/.test(t) && patient) {
    return { type: "answer", text: patientWait(patient, s), chips: [`Escalate ${patient.name.split(" ")[0]}`, "Who is next?"] };
  }
  if (/\b(heap|priority queue|min-heap|min heap|binary tree|bubble|sift|heapify|log n|decrease-key)\b/.test(t)) {
    return { type: "answer", text: HEAP_EXPLANATION, chips: ["Explain the queues", "Explain aging", "Open the heap"] };
  }
  if (/\b(aging|ageing|starvation|starve|starves)\b/.test(t)) {
    return { type: "answer", text: AGING_EXPLANATION, chips: ["Explain the heap", "Explain the queues", "Open settings"] };
  }
  if (/\b(queue|fifo|first.come|arrival order|priority)\b/.test(t) && /\b(explain|how|what|why|difference|vs|versus|work|better|compare)\b/.test(t)) {
    return { type: "answer", text: QUEUE_EXPLANATION, chips: ["Explain the heap", "Show analytics"] };
  }
  if (/\b(triage|esi|acuity|how (sick|urgent)|which level|what level|classify|should be seen)\b/.test(t) || /\b(level|urgent|resuscitation|emergent)\b/.test(t) && /\b(what|which|suggest|should|would)\b/.test(t)) {
    return { type: "answer", text: triageFromText(text) ?? ESI_EXPLANATION, chips: ["Add a patient with chest pain, 62 years old, HR 130", "Explain the heap"] };
  }
  if (/\b(bays?|beds?|doctors?|free|available|capacity|utili[sz]ation|staff)\b/.test(t)) {
    return { type: "answer", text: baysStatus(s), chips: ["How many patients are waiting?", "Doctor shortage", "Show analytics"] };
  }
  if (/\b(sla|breach|breached|target|late|overdue)\b/.test(t)) {
    return { type: "answer", text: slaStatus(s), chips: ["How many critical patients are waiting?", "Show analytics"] };
  }
  if (/\b(average|avg|throughput|metric|stats|statistics|performance|kpi|compare|comparison|fifo|better|results?)\b/.test(t)) {
    return { type: "answer", text: metricsSummary(s), chips: ["Show analytics", "Explain the queues"] };
  }
  if (/\b(help|what can you do|capabilities|commands|options)\b/.test(t)) {
    return { type: "answer", text: helpText() };
  }
  if (/\b(who|what).*(pulseq|this app|the system|pulseq)\b|\babout\b.*\bpulseq\b/.test(t)) {
    return { type: "answer", text: "**PulseQ** is an emergency-department queue system built on two hand-written structures: a FIFO arrival queue and a binary min-heap priority queue. Patients are triaged with the 5-level Emergency Severity Index, treated by urgency (not arrival), protected from starvation by aging, and the whole pipeline is observable live — dashboard, 3D floor, heap visualizer, analytics and an audit log." };
  }
  if (patient) return { type: "answer", text: patientWait(patient, s) };
  return null;
}

/** Used when Gemini is unavailable and no rule matched. */
export function fallbackAnswer(_text: string, s: ChatStateView): string {
  const q = waitingSorted(s);
  const free = s.bays.filter((b) => !b.patientId).length;
  return `I could not match that to a command, so here is the live picture: **${q.length}** waiting (${q.filter((p) => p.triageLevel <= 2).length} critical), **${free}** of ${s.bays.length} bays free${q.length ? `, next up **${q[0].name}** (L${q[0].triageLevel})` : ""}. Try "Who is next?", "Explain the heap", "Add a patient with chest pain, 62, HR 130" or "Show analytics".`;
}

export function buildContext(s: ChatStateView): string {
  const q = waitingSorted(s);
  const lines: string[] = [];
  lines.push(`[TIME] ${fmtTime(s.clock)} (simulation clock, ${s.settings.speed}x speed)`);
  lines.push(`[BAYS] ${s.bays.length} total, ${s.bays.filter((b) => !b.patientId).length} free`);
  for (const b of s.bays) {
    const p = b.patientId ? s.patients[b.patientId] : undefined;
    lines.push(`- ${b.name} (${b.doctor}, ${b.lane}): ${p ? `${p.name} L${p.triageLevel}, ${fmtDuration(Math.max(0, (b.endsAt ?? 0) - s.clock))} left` : "FREE"}`);
  }
  lines.push(`[ARRIVAL FIFO] ${s.arrivalIds.length} in line: ${s.arrivalIds.map((id) => s.patients[id]?.name).filter(Boolean).join(", ") || "—"}`);
  lines.push(`[TRIAGE DESK] ${s.triageCurrentId ? s.patients[s.triageCurrentId]?.name ?? "—" : "idle"}`);
  lines.push(`[PRIORITY QUEUE] ${q.length} waiting, in order:`);
  q.slice(0, 20).forEach((p, i) => lines.push(`${i + 1}. ${p.name} (${p.id}) L${p.triageLevel}${p.effectiveLevel !== p.triageLevel ? `→L${p.effectiveLevel}` : ""}, ${p.age}y/${p.gender}, waited ${fmtDuration(waitedMs(p, s.clock))}, ETA ${fmtDuration(predictEta(p, q, s))}, symptoms: ${p.symptoms.join(", ")}`));
  const recent = [...s.events].sort((a, b) => b.t - a.t).slice(0, 6);
  lines.push(`[RECENT EVENTS] ${recent.map((e) => e.message).join(" | ") || "—"}`);
  lines.push(`[SETTINGS] aging threshold ${s.settings.agingThresholdMin} min, special lanes ${s.settings.specialLanes ? "on" : "off"}, auto-assign ${s.sim.running ? "on" : "on"}, simulation ${s.sim.running ? "running" : "stopped"}${s.sim.doctorShortage ? ", doctor shortage" : ""}`);
  return lines.join("\n");
}

function predictEta(p: Patient, sorted: Patient[], s: ChatStateView): number {
  const idx = sorted.findIndex((x) => x.id === p.id);
  const free = s.bays.filter((b) => !b.patientId).length;
  if (idx === 0 && free) return 0;
  let eta = s.bays.filter((b) => b.patientId && b.endsAt).length ? Math.min(...s.bays.filter((b) => b.patientId && b.endsAt).map((b) => Math.max(0, (b.endsAt ?? 0) - s.clock))) : 0;
  for (const a of sorted.slice(0, idx)) eta += a.expectedTreatmentMs / Math.max(1, s.bays.length);
  return eta;
}

export const SYSTEM_PROMPT = `You are PulseQ Assistant, the AI co-pilot of PulseQ — a hospital emergency-department queue management system (demo). You receive the LIVE system state as context in the last user message. Answer concisely (under 120 words), friendly and precise, using light markdown (**bold**, short bullet lists). Never invent patients, numbers or events that are not in the context. For triage/symptom questions, give the ESI level the rules would suggest and ALWAYS add that it is decision support, not medical advice. For data-structure questions, explain the binary min-heap (array layout, parent (i−1)/2, children 2i+1/2i+2, bubble-up and heapify-down O(log n), peek O(1), decrease-key via an index map), the FIFO arrival queue, the ordering key (effective ESI level → arrival time → registration number) and anti-starvation aging. You cannot perform actions yourself; if asked to do something, tell the user which button or command to use.`;
