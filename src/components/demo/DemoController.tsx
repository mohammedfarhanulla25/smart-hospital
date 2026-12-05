import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronRight, Sparkles, X } from "lucide-react";
import { useHospitalStore } from "@/store/useHospitalStore";
import { DEMO_STEPS, DEMO_TOTAL } from "@/lib/demoScript";
import { Button } from "@/components/ui/primitives";

export function DemoController() {
  const demo = useHospitalStore((s) => s.demo);
  const setDemo = useHospitalStore((s) => s.setDemo);
  const ran = useRef(-1);
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!demo.active) {
      ran.current = -1;
      return;
    }
    if (ran.current !== demo.stepIndex) {
      ran.current = demo.stepIndex;
      DEMO_STEPS[demo.stepIndex]?.run();
    }
  }, [demo.active, demo.stepIndex]);

  useEffect(() => {
    if (!demo.active) return;
    const id = window.setInterval(() => {
      const d = useHospitalStore.getState().demo;
      if (!d.active) return;
      const step = DEMO_STEPS[d.stepIndex];
      if (!step) return;
      setTick((t) => t + 1);
      if (Date.now() - d.stepStartedAt >= step.duration * 1000) advance();
    }, 200);
    return () => window.clearInterval(id);
  }, [demo.active]);

  const advance = () => {
    const d = useHospitalStore.getState().demo;
    const next = d.stepIndex + 1;
    if (next >= DEMO_STEPS.length) setDemo({ active: false, stepIndex: 0, stepStartedAt: 0 });
    else setDemo({ active: true, stepIndex: next, stepStartedAt: Date.now() });
  };

  if (!demo.active) return null;
  const step = DEMO_STEPS[demo.stepIndex];
  if (!step) return null;
  const progress = Math.min(1, Math.max(0, (Date.now() - demo.stepStartedAt) / (step.duration * 1000)));

  return (
    <AnimatePresence>
      <motion.div
        role="dialog"
        aria-label="Guided demo"
        initial={{ opacity: 0, y: 30, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 30, scale: 0.96 }}
        transition={{ type: "spring", stiffness: 320, damping: 30 }}
        className="glass-strong fixed bottom-24 left-1/2 z-[74] w-[min(640px,calc(100vw-2rem))] -translate-x-1/2 rounded-2xl lg:bottom-6"
      >
        <div className="flex items-center gap-3 border-b border-line px-4 py-2.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent/15 text-accent">
            <Sparkles size={14} />
          </span>
          <p className="text-xs text-fg-muted">
            Demo mode · step <span className="font-mono text-fg">{demo.stepIndex + 1}</span>/{DEMO_STEPS.length} · ~{Math.round(DEMO_TOTAL / 60)} min total
          </p>
          <div className="ml-auto flex items-center gap-1">
            <button type="button" onClick={() => setDemo({ active: false, stepIndex: 0, stepStartedAt: 0 })} aria-label="End demo" className="rounded-lg p-1.5 text-fg-muted hover:bg-fg/10 hover:text-fg">
              <X size={15} />
            </button>
          </div>
        </div>
        <div className="px-4 pb-3 pt-3">
          <AnimatePresence mode="wait">
            <motion.div key={demo.stepIndex} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.25 }}>
              <h3 className="font-display text-lg font-semibold text-fg">{step.title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-fg-muted">{step.text}</p>
            </motion.div>
          </AnimatePresence>
          <div className="mt-3 flex items-center gap-2">
            <div className="h-1 flex-1 overflow-hidden rounded-full bg-fg/10">
              <div className="h-full rounded-full bg-accent transition-[width] duration-200" style={{ width: `${progress * 100}%` }} />
            </div>
            <div className="flex gap-1">
              {DEMO_STEPS.map((_, i) => (
                <span key={i} className={`h-1.5 w-1.5 rounded-full ${i === demo.stepIndex ? "bg-accent" : i < demo.stepIndex ? "bg-accent/50" : "bg-fg/15"}`} />
              ))}
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between">
            <Button size="sm" variant="ghost" onClick={() => setDemo({ active: false, stepIndex: 0, stepStartedAt: 0 })}>
              Skip demo
            </Button>
            <Button size="sm" variant={demo.stepIndex === DEMO_STEPS.length - 1 ? "secondary" : "primary"} onClick={advance}>
              {demo.stepIndex === DEMO_STEPS.length - 1 ? "Finish" : "Next"} <ChevronRight size={14} />
            </Button>
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
