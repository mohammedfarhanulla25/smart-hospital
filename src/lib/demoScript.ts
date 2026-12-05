import { useHospitalStore } from "@/store/useHospitalStore";
import { NORMAL_VITALS } from "@/lib/random";

export interface DemoStep {
  title: string;
  text: string;
  /** seconds the step stays on screen before auto-advancing */
  duration: number;
  run: () => void;
}

const st = () => useHospitalStore.getState();

/** A ~2-minute scripted story: normal flow → heap → 3D floor → surge → critical arrival → proof. */
export const DEMO_STEPS: DemoStep[] = [
  {
    title: "Welcome to PulseQ",
    text: "Patients are treated by urgency, not arrival. This 2-minute story shows a binary min-heap running a whole emergency department. Starting from a clean slate with normal arrivals…",
    duration: 9,
    run: () => {
      const s = st();
      s.resetAll("empty");
      s.updateSettings({ speed: 5 });
      s.setSimRate("normal");
      s.startSimulation("normal");
      s.setPage("dashboard");
      s.addRandomPatient(2, true);
      s.addRandomPatient(3, true);
      s.addRandomPatient(4, true);
      s.addRandomPatient(3, true);
    },
  },
  {
    title: "Normal flow",
    text: "Patients arrive (Poisson process), join the FIFO arrival queue, get an ESI level at the triage desk, then enter the min-heap. Watch the queue board reorder by priority — the cards with the hottest glow go to the top.",
    duration: 16,
    run: () => st().setPage("dashboard"),
  },
  {
    title: "Inside the heap",
    text: "Every insertion bubbles up in O(log n) and every discharge extracts the root with a heapify-down. The visualizer replays the last operation step by step — the 'explain to judges' view.",
    duration: 15,
    run: () => st().setPage("heap"),
  },
  {
    title: "The 3D floor",
    text: "Orbs walk entrance → triage desk → waiting area → bay → exit, coloured by ESI level. Click any orb for the full timeline. Drag to orbit, scroll to zoom.",
    duration: 15,
    run: () => st().setPage("floor"),
  },
  {
    title: "Mass-casualty surge",
    text: "A multi-vehicle collision sends 12 patients in two minutes. Level 1–2 victims jump ahead of earlier Level 4–5 arrivals — that is the whole point of a priority queue.",
    duration: 16,
    run: () => {
      st().setPage("dashboard");
      st().triggerSurge(12);
    },
  },
  {
    title: "A Level 1 jumps the queue",
    text: "An unresponsive patient just arrived by helicopter. Watch the bubble-up carry them straight to the root of the heap in O(log n).",
    duration: 15,
    run: () => {
      st().addPatient(
        {
          name: "Nadia Petrova",
          age: 67,
          gender: "female",
          symptoms: ["unresponsive", "not breathing"],
          vitals: { ...NORMAL_VITALS, heartRate: 36, spo2: 71, systolic: 62, diastolic: 40, respiratoryRate: 6, consciousness: "unresponsive" },
          arrivalMode: "helicopter",
        },
        { source: "demo", fastTrack: true },
      );
      st().setPage("heap");
    },
  },
  {
    title: "Proof: priority queue vs FIFO",
    text: "Analytics replays the whole shift under plain FIFO. Same patients, same bays — critical patients wait a fraction of the time, at a small cost for non-urgent ones.",
    duration: 18,
    run: () => st().setPage("analytics"),
  },
  {
    title: "Demo complete",
    text: "Explore freely. Ask the assistant 'Who is next?' or 'Why was X served before Y?', run your own surge, or print the triage report.",
    duration: 9,
    run: () => st().setPage("dashboard"),
  },
];

export const DEMO_TOTAL = DEMO_STEPS.reduce((s, x) => s + x.duration, 0);
