import { motion } from "framer-motion";
import { ArrowRight, Binary, Building2, HeartPulse, Sparkles, Bot, BarChart3 } from "lucide-react";
import { useHospitalStore } from "@/store/useHospitalStore";
import { Logo } from "@/components/layout/AppShell";
import { HeroScene } from "./HeroScene";
import { useReducedMotion } from "@/components/ui/motion";
import { Button, ComplexityBadge } from "@/components/ui/primitives";

const ECG_D = (() => {
  let d = "";
  for (let i = 0; i < 8; i++) {
    const x = i * 200;
    d += `M${x},60 L${x + 70},60 L${x + 84},54 L${x + 98},66 L${x + 112},60 L${x + 124},16 L${x + 140},104 L${x + 156},60 L${x + 200},60 `;
  }
  return d;
})();

const FEATURES = [
  { icon: Binary, title: "Min-heap priority queue", text: "Hand-written binary heap with decrease-key, O(log n) insert/extract and O(1) peek — bubble-up and heapify-down replayed step by step.", badge: "O(log n)" },
  { icon: HeartPulse, title: "Explainable ESI triage", text: "Five-level Emergency Severity Index scored from vitals and symptoms. Every fired rule is shown; staff can override." , badge: "ESI 1–5" },
  { icon: Building2, title: "Live 3D floor", text: "Patients walk entrance → triage → waiting → bay → exit as glowing orbs; click any of them for the full timeline.", badge: "R3F" },
  { icon: BarChart3, title: "PQ vs FIFO proof", text: "An event-driven FIFO replay of the same shift shows how much sooner critical patients are treated.", badge: "live" },
  { icon: Bot, title: "AI assistant", text: "Ask who's next, why X was served before Y, or add a patient by natural language. Gemini when online, rules when not.", badge: "Gemini" },
  { icon: Sparkles, title: "2-minute demo story", text: "A scripted run: normal flow → heap → floor → surge → a Level 1 jumps the queue → analytics.", badge: "guided" },
];

export function LandingPage() {
  const setPage = useHospitalStore((s) => s.setPage);
  const setDemo = useHospitalStore((s) => s.setDemo);
  const reduced = useReducedMotion();

  return (
    <div className="relative min-h-screen">
      <div className="mx-auto grid min-h-screen w-full max-w-[1400px] grid-cols-1 items-center gap-8 px-6 py-12 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:px-10">
        <div>
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }} className="flex items-center gap-3">
            <Logo size="lg" />
          </motion.div>
          <motion.h1 initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.1 }} className="mt-8 font-display text-5xl font-bold leading-[1.02] tracking-tight text-fg md:text-6xl xl:text-7xl">
            Every second,
            <br />
            <span className="text-glow text-accent">in the right order.</span>
          </motion.h1>
          <motion.p initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.2 }} className="mt-6 max-w-xl text-base leading-relaxed text-fg-muted md:text-lg">
            PulseQ runs an emergency department on two hand-built structures — a FIFO arrival queue and a binary min-heap priority queue. Patients are triaged with the Emergency Severity Index and treated by urgency, never by arrival time, with aging so nobody starves.
          </motion.p>
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.3 }} className="mt-8 flex flex-wrap items-center gap-3">
            <Button size="lg" icon={<ArrowRight size={18} />} onClick={() => setPage("dashboard")} className="h-13 px-7 text-base">
              Launch dashboard
            </Button>
            <Button size="lg" variant="outline" icon={<Sparkles size={16} />} onClick={() => { setDemo({ active: true, stepIndex: 0, stepStartedAt: Date.now() }); setPage("dashboard"); }}>
              Run the 2-minute demo
            </Button>
          </motion.div>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }} className="mt-8 flex flex-wrap items-center gap-2 text-xs text-fg-muted">
            <ComplexityBadge label="insert O(log n)" />
            <ComplexityBadge label="extract-min O(log n)" />
            <ComplexityBadge label="peek O(1)" />
            <ComplexityBadge label="decrease-key O(log n)" />
            <span className="ml-1">· anti-starvation aging · 5 ESI levels · SLA monitoring</span>
          </motion.div>
        </div>

        <motion.div initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.8, delay: 0.15 }} className="relative h-[420px] lg:h-[640px]">
          <div className="absolute inset-0 rounded-[32px] border border-line/60" style={{ background: "radial-gradient(ellipse at 50% 40%, color-mix(in oklab, var(--accent) 12%, transparent), transparent 65%)" }} />
          <HeroScene reduced={reduced} />
          <svg className="absolute inset-x-0 bottom-6 h-24 w-full opacity-70" viewBox="0 0 1600 120" preserveAspectRatio="none" aria-hidden>
            <path d={ECG_D} fill="none" stroke="var(--accent)" strokeWidth="2.5" className="anim-ecg" style={{ filter: "drop-shadow(0 0 8px var(--accent))" }} />
          </svg>
          <div className="absolute left-5 top-5 rounded-xl border border-line bg-[var(--surface)] px-3 py-2 text-xs backdrop-blur">
            <p className="font-mono text-[10px] uppercase tracking-widest text-fg-muted">Live ordering key</p>
            <p className="mt-0.5 font-mono text-fg">
              <span className="text-accent">(level, arrival, #)</span>
            </p>
          </div>
        </motion.div>
      </div>

      <motion.section initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.3 }} transition={{ duration: 0.5 }} className="mx-auto w-full max-w-[1400px] px-6 pb-16 lg:px-10">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f, i) => (
            <motion.div key={f.title} initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.4, delay: i * 0.06 }} className="glass rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/15 text-accent">
                  <f.icon size={18} />
                </span>
                <ComplexityBadge label={f.badge} />
              </div>
              <h3 className="mt-4 text-base font-semibold text-fg">{f.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-fg-muted">{f.text}</p>
            </motion.div>
          ))}
        </div>
      </motion.section>

      <footer className="border-t border-line py-6 text-center text-xs text-fg-muted">
        PulseQ · client-side only, state persisted in your browser · decision support for training and demos, not a clinical system
      </footer>
    </div>
  );
}
