import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BarChart3, Clock, Copy, Gauge, Printer, ShieldAlert, TrendingDown, Trophy, Users } from "lucide-react";
import type { Patient } from "@/lib/types";
import { ESI, LEVELS } from "@/lib/esi";
import { useHospitalStore } from "@/store/useHospitalStore";
import { fifoOrder, metricsOf, waitingSorted } from "@/store/selectors";
import { fmtClock, fmtDuration, fmtTime } from "@/lib/format";
import { copyText, downloadCsv, printReport } from "@/lib/csv";
import { Button, ComplexityBadge, EmptyState, Panel, SectionLabel } from "@/components/ui/primitives";
import { AnimatedNumber } from "@/components/ui/motion";
import { cn } from "@/utils/cn";

const AXIS = { stroke: "var(--fg-muted)", fontSize: 11, tickLine: false, axisLine: false } as const;

function Tip({ active, payload, label, unit }: { active?: boolean; payload?: { name?: string; value?: number; color?: string; dataKey?: string }[]; label?: string | number; unit?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="glass-strong rounded-lg px-2.5 py-1.5 text-[11px]">
      <p className="font-medium text-fg">{label}</p>
      {payload.map((p, i) => (
        <p key={i} className="font-mono text-fg-muted">
          <span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: p.color }} />
          {p.name}: <span className="text-fg">{typeof label === "string" && String(label).includes(":") ? p.value : p.value?.toFixed(1)}{unit}</span>
        </p>
      ))}
    </div>
  );
}

function Kpi({ icon, label, value, sub, tone }: { icon: React.ReactNode; label: string; value: React.ReactNode; sub: string; tone?: string }) {
  return (
    <div className="glass rounded-2xl p-4">
      <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-fg-muted">
        <span className={tone ?? "text-accent"}>{icon}</span>
        {label}
      </p>
      <p className={cn("mt-1.5 font-display text-2xl font-bold leading-none", tone ? "text-[var(--tone)]" : "text-fg")} style={tone ? ({ ["--tone" as string]: tone } as React.CSSProperties) : undefined}>
        {value}
      </p>
      <p className="mt-1.5 text-xs text-fg-muted">{sub}</p>
    </div>
  );
}

function RaceCompare({ pq, fifo }: { pq: Patient[]; fifo: Patient[] }) {
  const [show, setShow] = useState(12);
  const fifoRank = new Map(fifo.map((p, i) => [p.id, i + 1]));
  const pqRank = new Map(pq.map((p, i) => [p.id, i + 1]));
  const Row = ({ p, rank, jumped }: { p: Patient; rank: number; jumped: number }) => (
    <motion.div layout initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className={cn("flex items-center gap-2 rounded-lg border px-2 py-1 text-xs", p.triageLevel <= 2 ? "border-l1/30 bg-l1/10" : "border-line bg-surface-2")}>
      <span className="w-5 font-mono text-[10px] text-fg-muted">#{rank}</span>
      <span className="h-2 w-2 rounded-full" style={{ background: ESI[p.triageLevel].color, boxShadow: `0 0 8px ${ESI[p.triageLevel].color}` }} />
      <span className="min-w-0 flex-1 truncate text-fg">{p.name}</span>
      {jumped > 0 && <span className="rounded bg-l1/20 px-1 font-mono text-[10px] font-semibold text-l1">↑{jumped}</span>}
      <span className="font-mono text-[10px] text-fg-muted">{fmtDuration(Math.max(0, fifo[0] ? 0 : 0)) || ""}</span>
    </motion.div>
  );
  return (
    <Panel
      title={
        <span className="flex items-center gap-2">
          <Trophy size={15} className="text-accent" /> Priority queue vs plain FIFO
        </span>
      }
      subtitle="Same waiting patients, two orderings — the live race"
      actions={
        pq.length > show ? (
          <Button size="sm" variant="ghost" onClick={() => setShow((s) => (s === 12 ? 60 : 12))}>
            {show === 12 ? "Show all" : "Show fewer"}
          </Button>
        ) : undefined
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <div>
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-accent">
            <ComplexityBadge label="min-heap" /> by urgency
          </p>
          <div className="space-y-1">
            {pq.slice(0, show).map((p) => (
              <Row key={p.id} p={p} rank={pqRank.get(p.id) ?? 0} jumped={Math.max(0, (fifoRank.get(p.id) ?? 0) - (pqRank.get(p.id) ?? 0))} />
            ))}
            {pq.length === 0 && <p className="text-xs text-fg-muted">Queue empty</p>}
          </div>
        </div>
        <div>
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-fg-muted">
            <ComplexityBadge label="FIFO" className="border-fg-muted/30 bg-fg-muted/10 text-fg-muted" /> by arrival
          </p>
          <div className="space-y-1">
            {fifo.slice(0, show).map((p) => (
              <Row key={p.id} p={p} rank={fifoRank.get(p.id) ?? 0} jumped={0} />
            ))}
            {fifo.length === 0 && <p className="text-xs text-fg-muted">Queue empty</p>}
          </div>
        </div>
      </div>
    </Panel>
  );
}

export function AnalyticsPage() {
  const patients = useHospitalStore((s) => s.patients);
  const waitingIds = useHospitalStore((s) => s.waitingIds);
  const bays = useHospitalStore((s) => s.bays);
  const clock = useHospitalStore((s) => s.clock);
  const startedAt = useHospitalStore((s) => s.startedAt);
  const queueHistory = useHospitalStore((s) => s.queueHistory);
  const [copied, setCopied] = useState(false);

  const view = useMemo(() => ({ patients, waitingIds, bays, clock, startedAt, queueHistory }), [patients, waitingIds, bays, clock, startedAt, queueHistory]);
  const m = useMemo(() => metricsOf(view), [view]);
  const pq = useMemo(() => waitingSorted(view), [view]);
  const fifo = useMemo(() => fifoOrder(view), [view]);
  const history = useMemo(() => queueHistory.map((h) => ({ t: fmtTime(h.t), n: h.n })), [queueHistory]);
  const levelKey = m.levelCompare.map((l) => `${l.level}:${l.pq.toFixed(1)}:${l.fifo.toFixed(1)}:${l.count}`).join("|");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const levelData = useMemo(() => m.levelCompare.map((l) => ({ level: `L${l.level}`, name: ESI[l.level].name, pq: +l.pq.toFixed(1), fifo: +l.fifo.toFixed(1), n: l.count })), [levelKey]);
  const hasData = m.treated > 0;

  const report = () =>
    printReport(
      "PulseQ — Triage & Queue Report",
      fmtClock(clock),
      [
        { label: "Treated", value: String(m.treated) },
        { label: "Discharged", value: String(m.discharged) },
        { label: "Avg time to treatment", value: fmtDuration(m.avgWait) },
        { label: "Critical PQ vs FIFO", value: `${fmtDuration(m.criticalPq * 60000)} vs ${fmtDuration(m.criticalFifo * 60000)}` },
        { label: "SLA breaches", value: String(m.breaches) },
        { label: "Bay utilisation", value: `${Math.round(m.avgUtilization * 100)}%` },
      ],
      [
        { title: "Average wait per ESI level (minutes)", headers: ["Level", "Name", "Patients", "Priority queue", "FIFO replay"], rows: m.levelCompare.map((l) => [`L${l.level}`, ESI[l.level].name, l.count, l.pq.toFixed(1), l.fifo.toFixed(1)]) },
        {
          title: "Currently waiting",
          headers: ["#", "Patient", "Level", "Arrived", "Waited", "Symptoms"],
          rows: pq.map((p, i) => [i + 1, `${p.name} (${p.id})`, `L${p.triageLevel}`, fmtTime(p.arrivedAt), fmtDuration(Math.max(0, clock - p.arrivedAt)), p.symptoms.join(", ")]),
        },
        {
          title: "In treatment",
          headers: ["Bay", "Doctor", "Patient", "Level", "Waited", "Ends"],
          rows: bays.filter((b) => b.patientId).map((b) => { const p = patients[b.patientId as string]; return [b.name, b.doctor, p?.name ?? "", p ? `L${p.triageLevel}` : "", p ? fmtDuration((p.treatmentStartedAt ?? 0) - p.arrivedAt) : "", b.endsAt ? fmtTime(b.endsAt) : ""]; }),
        },
        { title: "Bay utilisation", headers: ["Bay", "Doctor", "Utilisation", "Treatments"], rows: m.utilization.map((u) => [u.name, u.doctor, `${Math.round(u.pct * 100)}%`, u.treatments]) },
      ],
    );

  const summary = () => {
    const lines = [
      `PulseQ shift summary @ ${fmtClock(clock)}`,
      `Treated ${m.treated} · discharged ${m.discharged} · throughput ${m.throughputPerHour ? `${m.throughputPerHour.toFixed(0)}/h` : "—"}`,
      `Avg time to treatment ${fmtDuration(m.avgWait)} · longest ${m.longestWait ? `${fmtDuration(m.longestWait.ms)} (${m.longestWait.name})` : "—"}`,
      `Critical (L1–2): ${fmtDuration(m.criticalPq * 60000)} with the priority queue vs ${fmtDuration(m.criticalFifo * 60000)} under FIFO${m.improvement ? ` — ${m.improvement.toFixed(1)}× faster` : ""}`,
      `SLA breaches ${m.breaches} · bay utilisation ${Math.round(m.avgUtilization * 100)}% · waiting now ${pq.length}`,
    ];
    void copyText(lines.join("\n")).then((ok) => {
      if (ok) {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      }
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold text-fg">Shift analytics</h2>
          <p className="text-xs text-fg-muted">
            Live from the audit trail · {Math.round(m.elapsedMin)} simulated minutes · {m.treated} treated · FIFO replay uses the same bays, arrivals and treatment times
          </p>
        </div>
        <Button size="sm" variant="secondary" icon={copied ? <Copy size={14} className="text-l4" /> : <Copy size={14} />} onClick={summary}>
          {copied ? "Copied" : "Copy summary"}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          icon={<BarChart3 size={14} />}
          onClick={() =>
            downloadCsv(`pulseq-patients-${new Date(clock).toISOString().slice(0, 10)}.csv`, [
              ["id", "name", "level", "arrived", "waited_min", "status"],
              ...Object.values(patients).map((p) => [p.id, p.name, p.triageLevel, fmtTime(p.arrivedAt), p.treatmentStartedAt ? ((p.treatmentStartedAt - p.arrivedAt) / 60000).toFixed(1) : "", p.status]),
            ])
          }
        >
          CSV
        </Button>
        <Button size="sm" icon={<Printer size={14} />} onClick={report}>
          Print / PDF report
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <Kpi icon={<TrendingDown size={14} />} label="Critical · PQ" value={<AnimatedNumber value={m.criticalPq * 60_000} format={fmtDuration} />} sub="Avg wait, L1–2, priority queue" tone="var(--accent)" />
        <Kpi icon={<Clock size={14} />} label="Critical · FIFO" value={<AnimatedNumber value={m.criticalFifo * 60_000} format={fmtDuration} />} sub={`Same patients, first-come-first-served${m.improvement ? ` · ${m.improvement.toFixed(1)}× slower` : ""}`} tone="var(--l2)" />
        <Kpi icon={<Clock size={14} />} label="Avg time to treatment" value={<AnimatedNumber value={m.avgWait} format={fmtDuration} />} sub={`Longest ${m.longestWait ? `${fmtDuration(m.longestWait.ms)} · ${m.longestWait.name}` : "—"}`} />
        <Kpi icon={<Users size={14} />} label="Throughput" value={<AnimatedNumber value={m.throughputPerHour} format={(n) => `${Math.round(n)}/h`} />} sub={`${m.discharged} discharged · ${m.treated} treated`} />
        <Kpi icon={<ShieldAlert size={14} />} label="SLA breaches" value={<AnimatedNumber value={m.breaches} />} sub="L1 1′ · L2 10′ · L3 30′ · L4 60′ · L5 120′" tone={m.breaches ? "var(--l2)" : undefined} />
        <Kpi icon={<Gauge size={14} />} label="Bay utilisation" value={<AnimatedNumber value={m.avgUtilization} format={(n) => `${Math.round(n * 100)}%`} />} sub={`Peak queue ${m.peakQueue} · avg ${m.avgQueue.toFixed(1)}`} tone="var(--accent-2)" />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Panel title="Average wait per ESI level" subtitle="Real priority queue vs FIFO replay — lower is better; the gap on L1–L2 is the value of the heap">
          <div className="h-[260px]">
            {hasData ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={levelData} barGap={4} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid stroke="var(--line)" vertical={false} />
                  <XAxis dataKey="level" {...AXIS} />
                  <YAxis {...AXIS} unit="m" />
                  <Tooltip content={<Tip unit=" min" />} cursor={{ fill: "var(--fg)", opacity: 0.04 }} />
                  <Bar dataKey="pq" name="Priority queue" fill="#22d3ee" radius={[6, 6, 0, 0]} isAnimationActive animationDuration={600}>
                    {levelData.map((_, i) => (
                      <Cell key={i} fill={ESI[LEVELS[i]].color} />
                    ))}
                  </Bar>
                  <Bar dataKey="fifo" name="FIFO replay" fill="#5b6d8a" radius={[6, 6, 0, 0]} isAnimationActive animationDuration={600} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyState title="No treated patients yet" text="Metrics appear once patients move through the pipeline." />
            )}
          </div>
          <ul className="mt-2 grid grid-cols-5 gap-1 text-center text-[10px] text-fg-muted">
            {m.levelCompare.map((l) => (
              <li key={l.level}>
                <span className="font-mono font-semibold" style={{ color: ESI[l.level].color }}>
                  L{l.level}
                </span>{" "}
                n={l.count}
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="Queue length over time" subtitle="Waiting patients, sampled every 15 simulated seconds (last simulated hour)">
          <div className="h-[300px]">
            {history.length > 1 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={history} margin={{ top: 8, right: 8, left: -22, bottom: 0 }}>
                  <defs>
                    <linearGradient id="qfill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#22d3ee" stopOpacity={0.5} />
                      <stop offset="100%" stopColor="#22d3ee" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="var(--line)" vertical={false} />
                  <XAxis dataKey="t" {...AXIS} minTickGap={40} />
                  <YAxis {...AXIS} allowDecimals={false} />
                  <Tooltip content={<Tip />} />
                  <Area type="monotone" dataKey="n" name="Waiting" stroke="#22d3ee" strokeWidth={2} fill="url(#qfill)" isAnimationActive animationDuration={300} />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <EmptyState title="Collecting samples" />
            )}
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <RaceCompare pq={pq} fifo={fifo} />
        <Panel title="Bay utilisation" subtitle="Busy time ÷ staffed time">
          <ul className="space-y-3">
            {m.utilization.map((u) => (
              <li key={u.id}>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-fg">
                    {u.name} <span className="text-fg-muted">· {u.doctor}</span>
                  </span>
                  <span className="font-mono tabular-nums text-fg-muted">
                    {Math.round(u.pct * 100)}% · {u.treatments} tx
                  </span>
                </div>
                <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-fg/10">
                  <motion.div className="h-full rounded-full" style={{ background: u.pct > 0.85 ? "var(--l2)" : "var(--accent-2)" }} animate={{ width: `${Math.min(100, u.pct * 100)}%` }} transition={{ type: "spring", stiffness: 80, damping: 20 }} />
                </div>
              </li>
            ))}
          </ul>
          <SectionLabel className="mt-4">Method</SectionLabel>
          <p className="mt-1 text-[11px] leading-snug text-fg-muted">The FIFO replay is an event-driven simulation: identical arrival times, treatment durations and bay count — only the ordering changes. It is recomputed live from the audit trail, so the comparison is always apples to apples.</p>
        </Panel>
      </div>
    </div>
  );
}
