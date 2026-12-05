import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUp, ChevronLeft, Code2, FastForward, Pause, Play, StepForward, Trash2, Zap } from "lucide-react";
import { HEAP_CODE, type CodeBlock, type HeapStep } from "@/lib/heap";
import type { HeapTrace, TriageLevel } from "@/lib/types";
import { ESI } from "@/lib/esi";
import { useHospitalStore } from "@/store/useHospitalStore";
import { fmtClock, initials } from "@/lib/format";
import { Button, ComplexityBadge, Panel, SectionLabel, Slider, Toggle } from "@/components/ui/primitives";
import { HeapTree } from "./HeapTree";
import { cn } from "@/utils/cn";

const OP_LABEL: Record<string, string> = {
  start: "Start",
  compare: "Compare",
  swap: "Swap",
  stop: "Stop",
  done: "Done",
};

export function HeapPage() {
  const trace = useHospitalStore((s) => s.lastTrace);
  const patients = useHospitalStore((s) => s.patients);
  const waitingIds = useHospitalStore((s) => s.waitingIds);
  const clock = useHospitalStore((s) => s.clock);
  const addRandomPatient = useHospitalStore((s) => s.addRandomPatient);
  const serveNext = useHospitalStore((s) => s.serveNext);
  const escalate = useHospitalStore((s) => s.escalate);
  const selectPatient = useHospitalStore((s) => s.selectPatient);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [stepMode, setStepMode] = useState(false);

  const steps = trace?.steps ?? null;
  const traceKey = trace ? `${trace.at}-${trace.op}-${trace.patientId ?? ""}` : "none";

  useEffect(() => {
    setStep(0);
    setPlaying(!stepMode);
  }, [traceKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!playing || !steps || stepMode) return;
    if (step >= steps.length - 1) {
      setPlaying(false);
      return;
    }
    const id = window.setTimeout(() => setStep((s) => s + 1), 1300 / speed);
    return () => window.clearTimeout(id);
  }, [playing, steps, step, speed, stepMode]);

  const current: HeapStep | null = steps ? steps[Math.min(step, steps.length - 1)] : null;
  const order = current ? current.order : waitingIds;
  const n = order.length;
  const height = n ? Math.floor(Math.log2(n)) + 1 : 0;
  const root = patients[order[0]];
  const code: CodeBlock = current && current.code !== "root" ? current.code : "bubbleUp";
  const lines = HEAP_CODE[code];

  const arrayView = useMemo(() => order.map((id, i) => ({ id, i, p: patients[id] })), [order, patients]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-4">
        <Panel
          title={
            <span className="flex items-center gap-2">
              <Code2 size={15} className="text-accent" /> Binary min-heap · level-order array
              <span className="rounded-md bg-fg/10 px-1.5 py-0.5 font-mono text-[10px] text-fg-muted">n = {n}</span>
              <span className="rounded-md bg-fg/10 px-1.5 py-0.5 font-mono text-[10px] text-fg-muted">height {height}</span>
            </span>
          }
          subtitle={
            <span className="flex flex-wrap items-center gap-1.5">
              Root = most urgent: <span className="font-medium text-fg">{root ? `${root.name} (L${root.effectiveLevel})` : "—"}</span> <ComplexityBadge label="peek O(1)" />
            </span>
          }
          actions={
            <div className="flex items-center gap-2 text-[11px] text-fg-muted">
              <span className={cn("h-2 w-2 rounded-full", trace ? "anim-blink bg-accent" : "bg-fg-muted")} />
              {trace ? `Replaying ${trace.op}${trace.patientId && patients[trace.patientId] ? ` · ${patients[trace.patientId].name}` : ""} · ${fmtClock(trace.at)}` : "Live heap — run an operation"}
            </div>
          }
          glow
        >
          <HeapTree order={order} patients={patients} highlight={current ? { i: current.i, j: current.j, kind: current.kind } : null} onPick={(id) => selectPatient(id)} className="h-[400px]" />

          <div className="mt-4 rounded-xl border border-line bg-surface-2 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className={cn("rounded-md px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider", current?.kind === "swap" ? "bg-accent/20 text-accent" : current?.kind === "done" ? "bg-l4/20 text-l4" : "bg-fg/10 text-fg")}>{current ? OP_LABEL[current.kind] ?? current.kind : "idle"}</span>
              <p className="min-w-0 flex-1 text-xs text-fg">{current?.message ?? "The tree below mirrors the heap array. Insert or extract to animate bubble-up / heapify-down."}</p>
              {steps && (
                <span className="font-mono text-[11px] tabular-nums text-fg-muted">
                  step {step + 1}/{steps.length}
                </span>
              )}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button size="sm" variant="secondary" icon={<ChevronLeft size={14} />} disabled={!steps || step === 0} onClick={() => { setPlaying(false); setStep((s) => Math.max(0, s - 1)); }}>
                Prev
              </Button>
              <Button size="sm" variant={playing && !stepMode ? "secondary" : "primary"} icon={playing && !stepMode ? <Pause size={14} /> : <Play size={14} />} disabled={!steps} onClick={() => { if (step >= (steps?.length ?? 0) - 1) setStep(0); setStepMode(false); setPlaying((p) => !p); }}>
                {playing && !stepMode ? "Pause" : "Play"}
              </Button>
              <Button size="sm" variant="secondary" icon={<StepForward size={14} />} disabled={!steps || step >= steps.length - 1} onClick={() => { setPlaying(false); setStep((s) => s + 1); }}>
                Next
              </Button>
              <Button size="sm" variant="ghost" icon={<FastForward size={14} />} disabled={!steps} onClick={() => { setPlaying(false); setStep((steps?.length ?? 1) - 1); }}>
                End
              </Button>
              <div className="w-36">
                <Slider min={0.5} max={4} step={0.5} value={speed} onChange={setSpeed} label="Speed" format={(v) => `${v}×`} />
              </div>
              <div className="ml-auto flex items-center gap-2">
                <Toggle checked={stepMode} onChange={(v) => { setStepMode(v); setPlaying(false); }} label={<span className="text-xs text-fg">Step-by-step</span>} />
              </div>
            </div>
            {steps && (
              <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-fg/10">
                <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${((step + 1) / steps.length) * 100}%` }} />
              </div>
            )}
          </div>

          <div className="mt-4">
            <SectionLabel>Internal array (index → patient · effective level)</SectionLabel>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <AnimatePresence initial={false}>
                {arrayView.map(({ id, i, p }) => {
                  const level = p?.effectiveLevel ?? p?.triageLevel ?? 3;
                  const hot = current?.i === i || current?.j === i;
                  return (
                    <motion.div key={id} layout initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }} className={cn("flex flex-col items-center", hot && "z-10")}>
                      <span className="font-mono text-[9px] text-fg-muted">{i}</span>
                      <span className={cn("flex h-9 w-12 items-center justify-center rounded-lg border text-[11px] font-semibold", hot ? "border-accent bg-accent/20 text-fg" : "border-line bg-surface-2 text-fg")} style={{ borderLeft: `3px solid ${ESI[level].color}` }} title={p?.name}>
                        {p ? initials(p.name) : "?"}
                      </span>
                      <span className="font-mono text-[9px]" style={{ color: ESI[level].color }}>
                        L{level}
                      </span>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
              {n === 0 && <span className="text-xs text-fg-muted">empty array</span>}
            </div>
          </div>
        </Panel>
      </div>

      <div className="space-y-4">
        <Panel title="Operations (live queue)" subtitle="Each button runs the real operation on the live heap and records its steps">
          <div className="grid grid-cols-1 gap-2">
            <Button variant="primary" icon={<Zap size={14} />} onClick={() => addRandomPatient(undefined, true)} className="justify-between">
              <span>Insert random patient</span> <ComplexityBadge label="O(log n)" className="ml-2 border-[#04121c]/30 bg-[#04121c]/10 text-[#04121c]" />
            </Button>
            <Button variant="secondary" icon={<ArrowUp size={14} className="rotate-180" />} onClick={() => serveNext()} className="justify-between">
              <span>Extract-min → treat in a bay</span> <ComplexityBadge label="O(log n)" className="ml-2" />
            </Button>
            <Button
              variant="secondary"
              icon={<ArrowUp size={14} />}
              disabled={!root || root.triageLevel === 1}
              onClick={() => root && escalate(root.id, "demo")}
              className="justify-between"
            >
              <span>Escalate root (decrease-key)</span> <ComplexityBadge label="O(log n)" className="ml-2" />
            </Button>
            <Button variant="ghost" icon={<Trash2 size={14} />} disabled={!root} onClick={() => root && selectPatient(root.id)} className="justify-between">
              <span>Inspect the root (peek)</span> <ComplexityBadge label="O(1)" className="ml-2" />
            </Button>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-1.5 text-[11px] text-fg-muted">
            <div className="rounded-lg border border-line bg-surface-2 px-2 py-1.5">parent(i) = (i − 1) / 2</div>
            <div className="rounded-lg border border-line bg-surface-2 px-2 py-1.5">children = 2i + 1, 2i + 2</div>
            <div className="rounded-lg border border-line bg-surface-2 px-2 py-1.5">build-heap = O(n)</div>
            <div className="rounded-lg border border-line bg-surface-2 px-2 py-1.5">max swaps = height − 1</div>
          </div>
        </Panel>

        <Panel title="Pseudo-code" subtitle={code === "bubbleUp" ? "Used by insert and decrease-key" : "Used by extract-min and remove"}>
          <pre className="overflow-x-auto rounded-xl border border-line bg-[#04121c] p-3 font-mono text-[11px] leading-5 text-[#cfe6ff]">
            {lines.map((l, i) => (
              <div key={i} className={cn("flex gap-2 rounded px-1 transition-colors", current && current.line === i && "bg-accent/25 text-white")}>
                <span className="w-4 select-none text-right opacity-50">{i}</span>
                <span>{l}</span>
              </div>
            ))}
          </pre>
          <p className="mt-2 text-[11px] text-fg-muted">
            {code === "bubbleUp" ? "A new or re-keyed patient is swapped with its parent while it is more urgent (lower ESI level, then earlier arrival)." : "After the root leaves, the last leaf takes its place and is swapped with its most urgent child until both children are less urgent."}
          </p>
        </Panel>

        <Panel title="Ordering key">
          <ol className="space-y-1.5 text-xs text-fg-muted">
            <li>
              <span className="font-mono text-accent">1.</span> Effective ESI level (1 beats 5)
            </li>
            <li>
              <span className="font-mono text-accent">2.</span> Arrival time — FIFO inside the same level
            </li>
            <li>
              <span className="font-mono text-accent">3.</span> Registration sequence (final tie-break)
            </li>
          </ol>
          <p className="mt-2 text-[11px] text-fg-muted">Aging lowers the effective level every threshold period via decrease-key, so nobody starves. Clock {fmtClock(clock)}.</p>
        </Panel>
      </div>
    </div>
  );
}

export type { HeapTrace, TriageLevel };
