# PulseQ — Smart Hospital Emergency Queue Management

> Every second, in the right order.

PulseQ is a demo-ready emergency-department queue system built on **two hand-written data structures**: a FIFO arrival queue and a **binary min-heap** priority queue. Patients are triaged with the 5-level **Emergency Severity Index (ESI)** and treated by *urgency*, never by arrival time, with **anti-starvation aging** so nobody waits forever. Everything runs client-side (React + Vite + TypeScript), persists to `localStorage`, and is designed to be explained live to judges.

## Screenshots

| | |
|---|---|
| ![Landing](docs/shots/landing.png) | ![Dashboard](docs/shots/dashboard.png) |
| ![3D floor](docs/shots/floor.png) | ![Heap visualizer](docs/shots/heap.png) |
| ![Analytics](docs/shots/analytics.png) | ![Assistant](docs/shots/chat.png) |

_(Add screenshots to `docs/shots/` after `npm run dev`.)_

## Problem statement

An emergency department receives patients continuously. Treating them in arrival order (FIFO) is fair but unsafe: a Level 1 cardiac arrest that arrives after ten sprained ankles would wait behind all of them. PulseQ orders care by **medical urgency** while keeping the pipeline transparent:

```
                 ┌──────────────┐     ┌───────────┐     ┌──────────────────────┐     ┌──────────────┐     ┌─────────────┐
  arrival ─────▶ │ Arrival queue│ ──▶ │  Triage   │ ──▶ │  Priority queue      │ ──▶ │ Treatment    │ ──▶ │ Discharged  │
  (walk-in /     │ FIFO, O(1)   │     │ ESI rules │     │  binary min-heap     │     │ bays (N)     │     │ list +      │
   ambulance)    │ enqueue/     │     │ explainable│    │  insert  O(log n)    │     │ auto-assign  │     │ metrics     │
                 │ dequeue      │     │ + override│     │  extract O(log n)    │     │ heap root    │     │             │
                 └──────────────┘     └───────────┘     │  peek    O(1)        │     └──────────────┘     └─────────────┘
                                                        │  decrease-key O(log n)│
                                                        │  aging · SLA monitor  │
                                                        └──────────────────────┘
```

## Data structures

| Structure | Where | Complexity |
|---|---|---|
| `Queue<T>` (`src/lib/queue.ts`) — array + head pointer | Arrival line before the triage desk | enqueue O(1) amortized · dequeue O(1) · peek O(1) · remove O(n) |
| `MinHeap<T>` (`src/lib/heap.ts`) — level-order array, children `2i+1 / 2i+2`, parent `(i−1)/2`, position map `id → index` | Waiting list, ordering for bays | insert O(log n) · extract-min O(log n) · peek O(1) · updateKey (decrease-key) O(log n) · remove O(log n) · build O(n) |

**Ordering key** — `(effective ESI level, arrival time, registration number)`: severity first, FIFO inside the same level.

**Aging** — every *aging threshold* (Settings, default 20 simulated minutes) spent waiting lowers the effective level by one (L5 → L4 → …, never above L1). The ticker recomputes effective levels and performs a heap **decrease-key**; the alert centre logs it as *"Anti-starvation aging"*.

**Trace** — every heap operation can record its compare/swap steps. The **Heap Visualizer** replays them (bubble-up, heapify-down, decrease-key) with step-by-step mode, speed slider and highlighted pseudo-code.

**ESI triage** (`src/lib/triage.ts`) — rule-based from vitals and symptoms. Every fired rule is stored on the patient (`[L2] "chest pain" is a high-risk symptom`), staff can override.

### Complexity badges in the UI

Every operation button shows its cost: *Register & enqueue · O(log n)*, *Serve next · O(log n)*, *Peek · O(1)*, *Escalate (decrease-key) · O(log n)*, *Remove · O(log n)*.

## Features

- **Landing page** — 3D particle field, rotating DNA helix (React Three Fiber), glowing ECG line, one-click dashboard launch and demo.
- **Live dashboard** — intake form with explainable ESI suggestion and manual override, animated queue board (spring reorders, severity glow, Level 1 pulse/shake), live wait countdowns and wait-time prediction, treatment bays with progress rings, FIFO arrival line and triage desk.
- **3D hospital floor** — isometric ER; patients are glowing orbs that walk entrance → triage → waiting → bay → exit. Click for details; orbit/zoom camera with fly-to.
- **Heap visualizer** — tree + array view, step-by-step replay, speed slider, pseudo-code highlighting, operations on the live queue.
- **Simulation** — Poisson arrivals at 1× / 5× / 20× speed, calm/normal/busy load, **mass-casualty surge**, **doctor shortage**.
- **Analytics** — wait per ESI level (priority queue vs FIFO replay), queue length over time, throughput, bay utilisation, longest wait, SLA breaches, live *PQ vs FIFO race*, printable/PDF triage report, copyable summary, CSV export.
- **Alerts** — toasts and a notification centre for Level 1 arrivals, SLA breaches, aging, freed bays.
- **Patient drawer** — vitals, triage explanation, editable notes, full timeline, escalate / re-triage / complete / remove.
- **Audit log** — filter by type, level, text and time range; CSV export.
- **Settings** — dark/light theme, sound, TTS, aging threshold, bays, speed, reduced motion, special lanes, auto-assign, data reset/export, complexity table.
- **AI assistant** — floating chat on every page. Gemini (`VITE_GEMINI_API_KEY`) with the live queue as context; graceful **rule-based fallback** when offline. Answers *"Who is next?"*, *"Why was X served before Y?"*, executes *"Add a patient with chest pain, 62 years old, HR 130"* (parsed → confirm), *"Escalate X"*, *"Start simulation"*, *"Show analytics"*, explains the heap. Quick-reply chips, typing animation, **voice input** and optional text-to-speech.
- **Demo mode** — a scripted ~2-minute story with coach marks: normal flow → heap → 3D floor → surge → a Level 1 jumps the queue → analytics proof.
- PWA manifest, service worker (when served over HTTPS), sound design (soft beeps, Level 1 alarm), sample shift seeded on first load.

## Architecture

```
src/
  lib/        pure logic: heap.ts, queue.ts, aging.ts, triage.ts, patient.ts, random.ts,
              analytics.ts (FIFO replay, metrics, wait prediction), sound.ts, csv.ts,
              chat/nlp.ts (rule-based intents + context), chat/gemini.ts, demoScript.ts
  store/      useHospitalStore.ts (zustand + persist, pipeline actions, simulation tick),
              seed.ts (sample shift), selectors.ts
  hooks/      useAppEngine.ts (250 ms ticker, theme, audio unlock, SW)
  components/ ui/ layout/ background/ landing/ dashboard/ floor/ heap/ analytics/ audit/
              settings/ patient/ alerts/ chat/ demo/
  lib/__tests__/  unit tests (Vitest)
```

The heap and queue are module singletons (they hold object references). After every mutation their ids are mirrored into the persisted store (`waitingIds`, `arrivalIds`) and rebuilt in O(n) on rehydration. A 250 ms ticker advances the simulation clock by `real delta × speed`, runs triage, treatments, aging, SLA checks, auto-assignment and random arrivals.

## Setup

```bash
cp .env.example .env          # optional: paste VITE_GEMINI_API_KEY (the chatbot works without it)
npm install
npm run dev                   # http://localhost:5173
npm test                      # heap, queue, aging/tie-breaking, triage, analytics
npm run build                 # single-file build in dist/index.html
```

## 2-minute demo script

1. **0:00 — Landing.** "PulseQ treats patients by urgency, not arrival. Launch the dashboard."
2. **0:10 — Dashboard.** Four seeded patients are in bays, six are waiting. Point at the queue board: the Level 2 chest pain sits above earlier Level 4–5 arrivals; Tomás (L4, 26 min) has *aged* to L3.
3. **0:30 — Intake.** Type *chest pain*, HR 130, SpO₂ 91 → the rules explain Level 2 live. Register; watch the card join the arrival line, pass triage and bubble up.
4. **0:50 — Heap.** Open the Heap Visualizer: *Insert random patient* → bubble-up step by step; *Extract-min* → heapify-down. Show the pseudo-code highlight and the O(log n) badges.
5. **1:10 — Floor.** 3D view: orbs walk entrance → triage → waiting → bay. Click one for the timeline.
6. **1:25 — Surge.** Press *Surge* — 12 patients pour in; Level 1–2 cards jump the queue with "↑ N vs FIFO" badges.
7. **1:45 — Analytics.** Critical patients seen Nx faster than the FIFO replay; print the report.
8. **1:55 — Assistant.** Ask *"Who is next?"* and *"Why was Victor Tan served before Ivy Chen?"*.

…or just press **Run 2-min demo**.
