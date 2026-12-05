import { useMemo } from "react";
import { BedDouble, Flame, Gauge, Pause, Play, Siren, ShieldAlert, Timer, Users } from "lucide-react";
import { useHospitalStore } from "@/store/useHospitalStore";
import { hasCriticalPressure, metricsOf, waitingSorted } from "@/store/selectors";
import { SIM_RATES, type SimRate } from "@/lib/types";
import { fmtDuration } from "@/lib/format";
import { Panel, Button, Segmented, Skeleton, Toggle, ComplexityBadge } from "@/components/ui/primitives";
import { AnimatedNumber, TiltCard } from "@/components/ui/motion";
import { IntakeForm } from "./IntakeForm";
import { QueueBoard } from "./QueueBoard";
import { BaysPanel, TriageDesk, DischargedList } from "./BaysPanel";
import { cn } from "@/utils/cn";

function StatCard({ label, value, format, sub, icon, tone, loading }: { label: string; value: number; format?: (n: number) => string; sub: string; icon: React.ReactNode; tone?: string; loading?: boolean }) {
  return (
    <TiltCard className="glass rounded-2xl p-4" max={4}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-wider text-fg-muted">{label}</p>
          {loading ? (
            <Skeleton className="mt-1.5 h-8 w-20" />
          ) : (
            <p className={cn("mt-1 font-display text-3xl font-bold leading-none", tone ? "text-[var(--tone)]" : "text-fg")} style={tone ? ({ ["--tone" as string]: tone } as React.CSSProperties) : undefined}>
              <AnimatedNumber value={value} format={format} />
            </p>
          )}
          <p className="mt-1.5 truncate text-xs text-fg-muted">{sub}</p>
        </div>
        <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl", tone ? "bg-[color-mix(in_oklab,var(--tone)_18%,transparent)] text-[var(--tone)]" : "bg-accent/15 text-accent")} style={tone ? ({ ["--tone" as string]: tone } as React.CSSProperties) : undefined}>
          {icon}
        </span>
      </div>
    </TiltCard>
  );
}

function SimulationBar() {
  const running = useHospitalStore((s) => s.sim.running);
  const rate = useHospitalStore((s) => s.sim.rate);
  const shortage = useHospitalStore((s) => s.sim.doctorShortage);
  const surge = useHospitalStore((s) => s.sim.surgeRemaining);
  const generated = useHospitalStore((s) => s.sim.generated);
  const start = useHospitalStore((s) => s.startSimulation);
  const stop = useHospitalStore((s) => s.stopSimulation);
  const setRate = useHospitalStore((s) => s.setSimRate);
  const surgeFn = useHospitalStore((s) => s.triggerSurge);
  const toggleShortage = useHospitalStore((s) => s.toggleShortage);
  return (
    <Panel className="rounded-2xl">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <Button size="sm" variant={running ? "secondary" : "primary"} icon={running ? <Pause size={14} /> : <Play size={14} />} onClick={() => (running ? stop() : start())}>
            {running ? "Pause arrivals" : "Start simulation"}
          </Button>
          <Segmented
            size="sm"
            value={rate}
            onChange={(v) => setRate(v as SimRate)}
            options={(Object.keys(SIM_RATES) as SimRate[]).map((k) => ({ value: k, label: SIM_RATES[k].label, title: `${SIM_RATES[k].hint} · ~${SIM_RATES[k].perHour}/h` }))}
          />
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="danger" icon={<Siren size={14} />} onClick={() => surgeFn(12)} disabled={surge > 0} title="Mass-casualty event: 12 patients in 2 minutes">
            Surge {surge > 0 && <span className="font-mono text-[10px]">({surge})</span>}
          </Button>
          <div className="flex h-8 items-center gap-2 rounded-lg border border-line bg-surface-2 px-2.5 text-xs">
            <Toggle checked={shortage} onChange={() => toggleShortage()} label={<span className="flex items-center gap-1 text-xs text-fg">Doctor shortage</span>} />
          </div>
        </div>
        <p className="ml-auto hidden items-center gap-2 text-[11px] text-fg-muted md:flex">
          <span className={cn("h-2 w-2 rounded-full", running ? "anim-blink bg-accent-2" : "bg-fg-muted")} />
          {running ? `Poisson arrivals · ${SIM_RATES[rate].label.toLowerCase()} load (~${SIM_RATES[rate].perHour}/h)` : "Arrivals paused — the clock still runs"} · {generated} generated
        </p>
      </div>
    </Panel>
  );
}

export function DashboardPage() {
  const hydrated = useHospitalStore((s) => s.hydrated);
  const patients = useHospitalStore((s) => s.patients);
  const waitingIds = useHospitalStore((s) => s.waitingIds);
  const bays = useHospitalStore((s) => s.bays);
  const clock = useHospitalStore((s) => s.clock);
  const startedAt = useHospitalStore((s) => s.startedAt);
  const queueHistory = useHospitalStore((s) => s.queueHistory);
  const specialLanes = useHospitalStore((s) => s.settings.specialLanes);
  const critical = useHospitalStore(hasCriticalPressure);

  const view = useMemo(() => ({ patients, waitingIds, bays, clock, startedAt, queueHistory }), [patients, waitingIds, bays, clock, startedAt, queueHistory]);
  const metrics = useMemo(() => metricsOf(view), [view]);
  const waiting = useMemo(() => waitingSorted(view), [view]);
  const free = bays.filter((b) => !b.patientId && !b.closing).length;
  const crit = waiting.filter((p) => p.triageLevel <= 2).length;

  if (!hydrated) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[112px] rounded-2xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[360px_minmax(0,1fr)_380px]">
          <Skeleton className="h-[640px] rounded-2xl" />
          <Skeleton className="h-[640px] rounded-2xl" />
          <Skeleton className="h-[640px] rounded-2xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard label="Waiting" value={waiting.length} sub={`${crit} critical · next: ${waiting[0]?.name.split(" ")[0] ?? "—"}`} icon={<Users size={18} />} tone={critical ? "var(--l1)" : undefined} />
        <StatCard label="Bays free" value={free} format={(n) => `${Math.round(n)}/${bays.length}`} sub={`Utilization ${Math.round(metrics.avgUtilization * 100)}% · ${bays.length} staffed`} icon={<BedDouble size={18} />} />
        <StatCard label="Avg time to treatment" value={metrics.avgWait} format={(n) => fmtDuration(n)} sub={`Longest ${metrics.longestWait ? `${fmtDuration(metrics.longestWait.ms)} · ${metrics.longestWait.name}` : "—"}`} icon={<Timer size={18} />} />
        <StatCard label="SLA breaches" value={metrics.breaches} sub={metrics.improvement > 0 ? `Critical patients ${metrics.improvement.toFixed(1)}× faster than FIFO` : "No breaches yet"} icon={<ShieldAlert size={18} />} tone={metrics.breaches > 0 ? "var(--l2)" : undefined} />
      </div>

      <SimulationBar />

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[360px_minmax(0,1fr)_380px]">
        <IntakeForm />
        <QueueBoard />
        <div className="space-y-4">
          <BaysPanel />
          <TriageDesk />
          <DischargedList />
        </div>
      </div>
      <p className="hidden items-center gap-2 text-[11px] text-fg-muted md:flex">
        <Gauge size={12} /> Pipeline: <ComplexityBadge label="FIFO enqueue O(1)" /> → triage → <ComplexityBadge label="heap insert O(log n)" /> → <ComplexityBadge label="extract-min O(log n)" /> when a bay frees up
        {specialLanes && <span className="ml-2 inline-flex items-center gap-1"><Flame size={12} /> special lanes on</span>}
      </p>
    </div>
  );
}
