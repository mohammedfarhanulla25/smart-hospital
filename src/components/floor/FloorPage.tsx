import { DoorOpen, Armchair, Stethoscope, BedDouble, Footprints, MousePointer2, Move3d, Eye } from "lucide-react";
import type { Patient } from "@/lib/types";
import { ESI, LANE_META } from "@/lib/esi";
import { useHospitalStore } from "@/store/useHospitalStore";
import { fmtDuration } from "@/lib/format";
import { LevelBadge, Panel, SectionLabel, Button } from "@/components/ui/primitives";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { FloorScene } from "./FloorScene";
import { cn } from "@/utils/cn";

export function FloorPage() {
  const patients = useHospitalStore((s) => s.patients);
  const bays = useHospitalStore((s) => s.bays);
  const arrivalIds = useHospitalStore((s) => s.arrivalIds);
  const waitingIds = useHospitalStore((s) => s.waitingIds);
  const triageId = useHospitalStore((s) => s.triageCurrentId);
  const clock = useHospitalStore((s) => s.clock);
  const dischargedIds = useHospitalStore((s) => s.dischargedIds);
  const cancelledIds = useHospitalStore((s) => s.cancelledIds);
  const selectedId = useHospitalStore((s) => s.selectedPatientId);
  const selectPatient = useHospitalStore((s) => s.selectPatient);
  const specialLanes = useHospitalStore((s) => s.settings.specialLanes);
  const inTx = bays.filter((b) => b.patientId).length;
  const selected = selectedId ? patients[selectedId] : undefined;

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="glass relative h-[62vh] min-h-[460px] overflow-hidden rounded-2xl xl:h-[calc(100vh-150px)]">
        <ErrorBoundary compact label="The 3D floor">
          <FloorScene patients={patients} bays={bays} arrivalIds={arrivalIds} waitingIds={waitingIds} triageId={triageId} clock={clock} dischargedIds={dischargedIds} cancelledIds={cancelledIds} selectedId={selectedId} onSelect={selectPatient} />
        </ErrorBoundary>
        <div className="pointer-events-none absolute left-3 top-3 flex flex-col gap-1.5">
          <div className="glass-strong pointer-events-auto flex items-center gap-2 rounded-xl px-3 py-2 text-[11px] text-fg-muted">
            <Move3d size={13} /> Drag to orbit · Scroll to zoom
            <MousePointer2 size={13} className="ml-2" /> Click an orb for details
          </div>
        </div>
        <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap gap-1.5">
          {([1, 2, 3, 4, 5] as const).map((l) => (
            <span key={l} className="glass-strong flex items-center gap-1.5 rounded-lg px-2 py-1 text-[10px] font-medium text-fg">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: ESI[l].color, boxShadow: `0 0 8px ${ESI[l].color}` }} />
              L{l} {ESI[l].name}
            </span>
          ))}
        </div>
      </div>

      <div className="space-y-4">
        {selected ? (
          <Panel title="Selected patient" actions={<Button size="sm" variant="ghost" icon={<Eye size={13} />} onClick={() => selectPatient(selected.id)}>Details</Button>} glow>
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl text-sm font-bold text-white" style={{ background: ESI[selected.triageLevel].color }}>
                {selected.name.split(" ").map((w) => w[0]).join("").slice(0, 2)}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-fg">{selected.name}</p>
                <p className="text-xs text-fg-muted">
                  {selected.age} y · {selected.symptoms.slice(0, 2).join(", ")}
                </p>
              </div>
              <LevelBadge level={selected.triageLevel} size="sm" className="ml-auto" />
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg border border-line bg-surface-2 px-2.5 py-1.5">
                <p className="text-[10px] uppercase text-fg-muted">Stage</p>
                <p className="font-medium capitalize text-fg">{selected.status.replace("-", " ")}</p>
              </div>
              <div className="rounded-lg border border-line bg-surface-2 px-2.5 py-1.5">
                <p className="text-[10px] uppercase text-fg-muted">Waited</p>
                <p className="font-mono font-medium text-fg">{fmtDuration(Math.max(0, (selected.treatmentStartedAt ?? clock) - selected.arrivedAt))}</p>
              </div>
            </div>
            <p className="mt-2 text-[11px] text-fg-muted">{selected.triageExplanation[0]}</p>
          </Panel>
        ) : (
          <Panel title="Pipeline" subtitle="Where every patient is right now">
            <ol className="space-y-2 text-xs">
              <Stage icon={<DoorOpen size={14} />} label="Entrance → arrival line (FIFO)" n={arrivalIds.length} />
              <Stage icon={<Stethoscope size={14} />} label="Triage desk" n={triageId ? 1 : 0} />
              <Stage icon={<Armchair size={14} />} label="Waiting area (min-heap)" n={waitingIds.length} />
              <Stage icon={<BedDouble size={14} />} label="Treatment bays" n={inTx} sub={`${bays.length - inTx} free`} />
              <Stage icon={<Footprints size={14} />} label="Discharged" n={dischargedIds.length} />
            </ol>
          </Panel>
        )}

        <Panel title="Bays on the floor" subtitle={specialLanes ? "Lanes: pediatric / cardiac bays prefer matching patients" : "Special lanes disabled"}>
          <ul className="space-y-1.5">
            {bays.map((b) => {
              const p: Patient | undefined = b.patientId ? patients[b.patientId] : undefined;
              return (
                <li key={b.id}>
                  <button type="button" onClick={() => selectPatient(p?.id ?? null)} className={cn("flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors hover:border-accent/40", p ? "border-line bg-surface-2" : "border-accent/30 bg-accent/5")}>
                    <span className="h-2 w-2 rounded-full" style={{ background: p ? ESI[p.triageLevel].color : "var(--accent)", boxShadow: `0 0 8px ${p ? ESI[p.triageLevel].color : "var(--accent)"}` }} />
                    <span className="w-14 font-semibold text-fg">{b.name}</span>
                    {b.lane !== "general" && <span className="rounded px-1 text-[9px]" style={{ color: LANE_META[b.lane].color, background: `color-mix(in oklab, ${LANE_META[b.lane].color} 14%, transparent)` }}>{LANE_META[b.lane].label}</span>}
                    <span className="min-w-0 flex-1 truncate text-fg-muted">{p ? `${p.name} · L${p.triageLevel}` : `Free · ${b.doctor}`}</span>
                    {p && b.endsAt && <span className="font-mono text-[10px] tabular-nums text-fg-muted">{fmtDuration(Math.max(0, b.endsAt - clock))}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
          <SectionLabel className="mt-3">Legend</SectionLabel>
          <p className="mt-1 text-[11px] text-fg-muted">Orbs glow in their ESI colour; a pulsing orb is Level 1. Waiting orbs shift colour when aging raises their effective priority.</p>
        </Panel>
      </div>
    </div>
  );
}

function Stage({ icon, label, n, sub }: { icon: React.ReactNode; label: string; n: number; sub?: string }) {
  return (
    <li className="flex items-center gap-2.5 rounded-lg border border-line bg-surface-2 px-2.5 py-2">
      <span className="text-accent">{icon}</span>
      <span className="flex-1 text-fg">{label}</span>
      {sub && <span className="text-[10px] text-fg-muted">{sub}</span>}
      <span className="font-mono text-sm font-semibold tabular-nums text-fg">{n}</span>
    </li>
  );
}
