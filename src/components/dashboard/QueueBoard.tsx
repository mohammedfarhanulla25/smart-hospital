import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUp, Eye, Hourglass, Stethoscope, UserX, Users, Zap } from "lucide-react";
import type { Lane, Patient, TriageLevel } from "@/lib/types";
import { ESI, LANE_META } from "@/lib/esi";
import { useHospitalStore } from "@/store/useHospitalStore";
import { etaFor, fifoOrder, waitingSorted } from "@/store/selectors";
import { slaProgress, waitedMs } from "@/lib/aging";
import { fmtDuration, initials } from "@/lib/format";
import { Chip, ComplexityBadge, EmptyState, LevelBadge, Panel, Segmented } from "@/components/ui/primitives";
import { Bar } from "@/components/ui/motion";
import { cn } from "@/utils/cn";

type Filter = "all" | TriageLevel | Lane;

function PatientCard({ p, rank, eta, jumped, sort, onPick, reduced }: { p: Patient; rank: number; eta: number; jumped: number; sort: "priority" | "fifo"; onPick: (id: string) => void; reduced: boolean }) {
  const escalate = useHospitalStore((s) => s.escalate);
  const cancelPatient = useHospitalStore((s) => s.cancelPatient);
  const retriage = useHospitalStore((s) => s.retriage);
  const selectPatient = useHospitalStore((s) => s.selectPatient);
  const [picker, setPicker] = useState(false);
  const clock = useHospitalStore((s) => s.clock);
  const meta = ESI[p.triageLevel];
  const waited = waitedMs(p, clock);
  const sla = slaProgress(p, clock);
  const alert = !reduced && p.triageLevel === 1;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -14, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, x: 60, scale: 0.92, transition: { duration: 0.18 } }}
      transition={{ type: "spring", stiffness: 420, damping: 34 }}
      className={cn("glass relative rounded-xl border-l-4 p-3 transition-shadow", alert && "anim-pulse-glow anim-shake")}
      style={{ borderLeftColor: meta.color, boxShadow: `inset 3px 0 0 ${meta.color}, 0 0 ${p.triageLevel <= 2 ? 28 : 0}px -10px ${meta.color}` }}
      onClick={() => selectPatient(p.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && selectPatient(p.id)}
    >
      <div className="flex items-start gap-2.5">
        <div className="flex w-7 shrink-0 flex-col items-center">
          <span className="font-mono text-[10px] text-fg-muted">#{rank}</span>
          <span className="mt-1 flex h-8 w-8 items-center justify-center rounded-lg text-[11px] font-bold text-white" style={{ background: meta.color, boxShadow: `0 0 14px -3px ${meta.color}` }}>
            {initials(p.name)}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="truncate text-sm font-semibold text-fg">{p.name}</p>
            <LevelBadge level={p.triageLevel} size="sm" />
            {p.effectiveLevel !== p.triageLevel && <span className="rounded-md bg-accent-2/15 px-1.5 py-0.5 font-mono text-[10px] text-accent-2" title="Anti-starvation aging raised the effective priority">aged → L{p.effectiveLevel}</span>}
            {p.lane !== "general" && <span className="rounded-md px-1.5 py-0.5 text-[10px] font-medium" style={{ color: LANE_META[p.lane].color, background: `color-mix(in oklab, ${LANE_META[p.lane].color} 14%, transparent)` }}>{LANE_META[p.lane].label}</span>}
            {p.slaBreached && <span className="rounded-md bg-l2/15 px-1.5 py-0.5 text-[10px] font-semibold text-l2">SLA breached</span>}
            {jumped >= 2 && sort === "priority" && (
              <span className="rounded-md bg-l1/15 px-1.5 py-0.5 text-[10px] font-semibold text-l1" title={`Jumped ${jumped} places compared with plain FIFO`}>
                ↑ {jumped} vs FIFO
              </span>
            )}
          </div>
          <p className="mt-0.5 truncate text-xs text-fg-muted">
            {p.age} y · {p.gender} · {p.symptoms.slice(0, 3).join(", ")}
            {p.arrivalMode !== "walk-in" && ` · ${p.arrivalMode}`}
          </p>
          <div className="mt-2 flex items-center gap-3 text-[11px]">
            <span className="font-mono tabular-nums text-fg" title="Time waited so far">
              <Hourglass size={10} className="mr-1 inline text-fg-muted" />
              {fmtDuration(waited)}
            </span>
            <span className="font-mono tabular-nums text-fg-muted" title="Estimated time to treatment">
              ETA ~{fmtDuration(eta)}
            </span>
            <span className="ml-auto text-fg-muted" title={`SLA target ${meta.slaMin} min`}>
              SLA {Math.round(sla * 100)}%
            </span>
          </div>
          <Bar className="mt-1.5" value={sla} color={sla > 1 ? "var(--l2)" : sla > 0.75 ? "var(--l2)" : meta.color} />
        </div>
        <div className="flex shrink-0 flex-col gap-1" onClick={(e) => e.stopPropagation()}>
          <button type="button" title="Escalate one level (decrease-key O(log n))" disabled={p.triageLevel === 1} onClick={() => escalate(p.id, "charge nurse")} className="flex h-7 w-7 items-center justify-center rounded-lg border border-line text-fg-muted transition-all hover:border-l2/50 hover:text-l2 disabled:opacity-30 active:scale-90">
            <ArrowUp size={13} />
          </button>
          <button type="button" title="Re-triage (change priority)" onClick={() => setPicker((v) => !v)} className="flex h-7 w-7 items-center justify-center rounded-lg border border-line text-fg-muted transition-all hover:border-accent/50 hover:text-accent active:scale-90">
            <Stethoscope size={13} />
          </button>
          <button type="button" title="Remove / cancel (heap remove O(log n))" onClick={() => cancelPatient(p.id)} className="flex h-7 w-7 items-center justify-center rounded-lg border border-line text-fg-muted transition-all hover:border-l1/50 hover:text-l1 active:scale-90">
            <UserX size={13} />
          </button>
          <button type="button" title="Details" onClick={() => onPick(p.id)} className="flex h-7 w-7 items-center justify-center rounded-lg border border-line text-fg-muted transition-all hover:border-accent/50 hover:text-accent active:scale-90">
            <Eye size={13} />
          </button>
        </div>
      </div>
      <AnimatePresence>
        {picker && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-surface-2 p-2">
              <span className="mr-1 text-[11px] text-fg-muted">Set ESI level</span>
              {([1, 2, 3, 4, 5] as TriageLevel[]).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => {
                    retriage(p.id, l);
                    setPicker(false);
                  }}
                  className={cn("h-7 w-8 rounded-md border text-[11px] font-semibold transition-transform hover:scale-105", p.triageLevel === l && "ring-2 ring-fg/40")}
                  style={{ borderColor: `${ESI[l].color}80`, background: `color-mix(in oklab, ${ESI[l].color} 14%, transparent)`, color: ESI[l].color }}
                >
                  L{l}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

export function QueueBoard() {
  const patients = useHospitalStore((s) => s.patients);
  const waitingIds = useHospitalStore((s) => s.waitingIds);
  const bays = useHospitalStore((s) => s.bays);
  const clock = useHospitalStore((s) => s.clock);
  const startedAt = useHospitalStore((s) => s.startedAt);
  const queueHistory = useHospitalStore((s) => s.queueHistory);
  const specialLanes = useHospitalStore((s) => s.settings.specialLanes);
  const selectPatient = useHospitalStore((s) => s.selectPatient);
  const reduced = useHospitalStore((s) => s.settings.reducedMotion);
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<"priority" | "fifo">("priority");

  const view = useMemo(() => ({ patients, waitingIds, bays, clock, startedAt, queueHistory }), [patients, waitingIds, bays, clock, startedAt, queueHistory]);
  const priority = useMemo(() => waitingSorted(view), [view]);
  const fifo = useMemo(() => fifoOrder(view), [view]);
  const list = sort === "priority" ? priority : fifo;
  const fifoRank = useMemo(() => new Map(fifo.map((p, i) => [p.id, i + 1])), [fifo]);
  const priorityRank = useMemo(() => new Map(priority.map((p, i) => [p.id, i + 1])), [priority]);

  const filtered = list.filter((p) => filter === "all" || (typeof filter === "number" ? p.triageLevel === filter : p.lane === filter));
  const counts = [1, 2, 3, 4, 5].map((l) => ({ level: l as TriageLevel, n: priority.filter((p) => p.triageLevel === l).length }));
  const next = priority[0];
  const shown = filtered.slice(0, 40);

  return (
    <Panel
      title={
        <span className="flex items-center gap-2">
          <Users size={15} className="text-accent" /> Priority queue
          <span className="rounded-md bg-fg/10 px-1.5 py-0.5 font-mono text-[10px] text-fg-muted">{priority.length}</span>
        </span>
      }
      subtitle={
        <span className="flex flex-wrap items-center gap-1.5">
          Peek <ComplexityBadge label="O(1)" />:
          <span className="font-medium text-fg">{next ? `${next.name} · L${next.triageLevel}` : "queue empty"}</span>
        </span>
      }
      actions={<Segmented size="sm" value={sort} onChange={setSort} options={[{ value: "priority", label: "Priority" }, { value: "fifo", label: "FIFO" }]} />}
      bodyClassName="px-3"
    >
      <div className="flex flex-wrap items-center gap-1.5 pb-3">
        <Chip active={filter === "all"} onClick={() => setFilter("all")}>
          All
        </Chip>
        {counts.map((c) => (
          <Chip key={c.level} active={filter === c.level} onClick={() => setFilter(c.level)} color={ESI[c.level].color} title={`${ESI[c.level].name} (${c.n})`}>
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: ESI[c.level].color }} />
            L{c.level} <span className="font-mono opacity-80">{c.n}</span>
          </Chip>
        ))}
        {specialLanes &&
          (["pediatric", "cardiac", "trauma"] as Lane[]).map((lane) => (
            <Chip key={lane} active={filter === lane} onClick={() => setFilter(lane)} color={LANE_META[lane].color}>
              {LANE_META[lane].label}
            </Chip>
          ))}
      </div>
      <div className="relative">
        <AnimatePresence initial={false}>
          {shown.length === 0 && (
            <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <EmptyState icon={<Zap size={20} />} title="Nobody is waiting" text={filter === "all" ? "Every patient has a bay. Register someone or start the simulation." : "No patients match this filter."} />
            </motion.div>
          )}
          {shown.map((p) => (
            <motion.div key={p.id} layout initial={{ opacity: 0, y: -14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.92, transition: { duration: 0.18 } }} transition={{ type: "spring", stiffness: 420, damping: 34 }} className="mb-2">
              <PatientCard
                p={p}
                rank={sort === "priority" ? (priorityRank.get(p.id) ?? 0) : (fifoRank.get(p.id) ?? 0)}
                eta={etaFor(view, p, priority)}
                jumped={Math.max(0, (fifoRank.get(p.id) ?? 0) - (priorityRank.get(p.id) ?? 0))}
                sort={sort}
                onPick={selectPatient}
                reduced={reduced}
              />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      {filtered.length > shown.length && <p className="pb-2 text-center text-[11px] text-fg-muted">+{filtered.length - shown.length} more waiting</p>}
    </Panel>
  );
}
