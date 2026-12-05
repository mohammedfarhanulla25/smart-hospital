import { useMemo, useState } from "react";
import { Download, Filter, Search, User } from "lucide-react";
import type { EventType, TriageLevel } from "@/lib/types";
import { ESI } from "@/lib/esi";
import { useHospitalStore } from "@/store/useHospitalStore";
import { fmtClock } from "@/lib/format";
import { downloadCsv } from "@/lib/csv";
import { Button, Chip, EmptyState, Input, Panel, ComplexityBadge } from "@/components/ui/primitives";
import { cn } from "@/utils/cn";

const TYPES: { id: EventType; label: string; color: string }[] = [
  { id: "arrival", label: "Arrival", color: "var(--fg-muted)" },
  { id: "triage", label: "Triage", color: "var(--l3)" },
  { id: "enqueue", label: "Enqueue", color: "var(--accent)" },
  { id: "dequeue", label: "Dequeue", color: "var(--accent-2)" },
  { id: "escalate", label: "Escalate", color: "var(--l2)" },
  { id: "retriage", label: "Re-triage", color: "var(--l2)" },
  { id: "aging", label: "Aging", color: "var(--accent-2)" },
  { id: "breach", label: "SLA breach", color: "var(--l1)" },
  { id: "discharge", label: "Discharge", color: "var(--l4)" },
  { id: "cancel", label: "Cancel", color: "var(--fg-muted)" },
  { id: "system", label: "System", color: "var(--l5)" },
  { id: "sim", label: "Simulation", color: "var(--l5)" },
];
const RANGES = [
  { id: 0, label: "All time" },
  { id: 15, label: "15 min" },
  { id: 60, label: "1 h" },
];

export function AuditLogPage() {
  const events = useHospitalStore((s) => s.events);
  const patients = useHospitalStore((s) => s.patients);
  const clock = useHospitalStore((s) => s.clock);
  const selectPatient = useHospitalStore((s) => s.selectPatient);
  const [q, setQ] = useState("");
  const [types, setTypes] = useState<Set<EventType>>(new Set());
  const [level, setLevel] = useState<TriageLevel | 0>(0);
  const [range, setRange] = useState(0);
  const [limit, setLimit] = useState(60);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const since = range ? clock - range * 60_000 : -Infinity;
    return events.filter((e) => (types.size === 0 || types.has(e.type)) && (!level || e.level === level) && e.t >= since && (!needle || e.message.toLowerCase().includes(needle) || (e.patientId ?? "").toLowerCase().includes(needle)));
  }, [events, q, types, level, range, clock]);

  const exportCsv = () =>
    downloadCsv(`pulseq-audit-${new Date(clock).toISOString().slice(0, 16)}.csv`, [
      ["time", "type", "level", "patient", "message"],
      ...filtered.map((e) => [fmtClock(e.t), e.type, e.level ?? "", e.patientId ?? "", e.message]),
    ]);

  return (
    <Panel
      title={
        <span className="flex items-center gap-2">
          <Filter size={15} className="text-accent" /> Audit log
          <span className="rounded-md bg-fg/10 px-1.5 py-0.5 font-mono text-[10px] text-fg-muted">{filtered.length}</span>
        </span>
      }
      subtitle="Every pipeline event, newest first · O(1) append per event"
      actions={
        <Button size="sm" variant="secondary" icon={<Download size={14} />} onClick={exportCsv} disabled={!filtered.length}>
          Export CSV
        </Button>
      }
      bodyClassName="px-2"
    >
      <div className="space-y-2 px-2 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-muted" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search messages, names, patient ids…" className="pl-9" />
          </div>
          <div className="flex gap-1">
            {RANGES.map((r) => (
              <Chip key={r.id} active={range === r.id} onClick={() => setRange(r.id)}>
                {r.label}
              </Chip>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {TYPES.map((t) => (
            <Chip
              key={t.id}
              active={types.has(t.id)}
              color={t.color}
              onClick={() =>
                setTypes((prev) => {
                  const next = new Set(prev);
                  if (next.has(t.id)) next.delete(t.id);
                  else next.add(t.id);
                  return next;
                })
              }
            >
              {t.label}
            </Chip>
          ))}
          <span className="mx-1 h-4 w-px bg-[var(--line)]" />
          {[1, 2, 3, 4, 5].map((l) => (
            <Chip key={l} active={level === l} color={ESI[l as TriageLevel].color} onClick={() => setLevel(level === l ? 0 : (l as TriageLevel))}>
              L{l}
            </Chip>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-line">
        {filtered.length === 0 ? (
          <EmptyState title="No events match" text="Adjust the filters or search term." />
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="bg-surface-2 text-[10px] uppercase tracking-wider text-fg-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Time</th>
                <th className="px-3 py-2 font-medium">Type</th>
                <th className="px-3 py-2 font-medium">Lvl</th>
                <th className="px-3 py-2 font-medium">Event</th>
                <th className="px-3 py-2 font-medium">Patient</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {filtered.slice(0, limit).map((e) => {
                const t = TYPES.find((x) => x.id === e.type);
                const p = e.patientId ? patients[e.patientId] : undefined;
                return (
                  <tr key={e.id} className="transition-colors hover:bg-fg/5">
                    <td className="whitespace-nowrap px-3 py-2 font-mono tabular-nums text-fg-muted">{fmtClock(e.t)}</td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <span className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold" style={{ color: t?.color, background: `color-mix(in oklab, ${t?.color} 16%, transparent)` }}>
                        {t?.label ?? e.type}
                      </span>
                    </td>
                    <td className={cn("px-3 py-2 font-mono text-[11px]", e.level ? "text-fg" : "text-fg-muted/50")}>{e.level ? `L${e.level}` : "—"}</td>
                    <td className="px-3 py-2 text-fg">{e.message}</td>
                    <td className="px-3 py-2">
                      {p ? (
                        <button type="button" onClick={() => selectPatient(p.id)} className="inline-flex items-center gap-1 text-accent hover:underline">
                          <User size={11} /> {p.name}
                        </button>
                      ) : (
                        <span className="text-fg-muted/50">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      <div className="flex items-center justify-between px-2 pt-3 text-[11px] text-fg-muted">
        <span>
          Showing {Math.min(limit, filtered.length)} of {filtered.length} · complexity <ComplexityBadge label="O(1) append" />
        </span>
        {filtered.length > limit && (
          <Button size="sm" variant="ghost" onClick={() => setLimit((l) => l + 100)}>
            Load 100 more
          </Button>
        )}
      </div>
    </Panel>
  );
}
