import { useState } from "react";
import { BedDouble, CheckCheck, ChevronDown, Stethoscope, UserCheck } from "lucide-react";
import type { Bay, Patient } from "@/lib/types";
import { ESI, LANE_META } from "@/lib/esi";
import { useHospitalStore } from "@/store/useHospitalStore";
import { fmtDuration, fmtTime, initials } from "@/lib/format";
import { waitedMs } from "@/lib/aging";
import { Button, ComplexityBadge, LevelBadge, Panel } from "@/components/ui/primitives";
import { ProgressRing, AnimatedNumber } from "@/components/ui/motion";
import { cn } from "@/utils/cn";

export function BaysPanel() {
  const bays = useHospitalStore((s) => s.bays);
  const patients = useHospitalStore((s) => s.patients);
  const clock = useHospitalStore((s) => s.clock);
  const dischargeNow = useHospitalStore((s) => s.dischargeNow);
  const selectPatient = useHospitalStore((s) => s.selectPatient);
  const auto = useHospitalStore((s) => s.settings.autoAssign);
  const free = bays.filter((b) => !b.patientId && !b.closing).length;

  return (
    <Panel
      title={
        <span className="flex items-center gap-2">
          <BedDouble size={15} className="text-accent-2" /> Treatment bays
          <span className="rounded-md bg-fg/10 px-1.5 py-0.5 font-mono text-[10px] text-fg-muted">
            {free}/{bays.length} free
          </span>
        </span>
      }
      subtitle={
        <span className="flex items-center gap-1.5">
          {auto ? "Auto-assigns heap root" : "Manual assignment"} <ComplexityBadge label="O(log n)" />
        </span>
      }
    >
      <div className="grid grid-cols-2 gap-2">
        {bays.map((bay) => (
          <BayCard key={bay.id} bay={bay} patient={bay.patientId ? patients[bay.patientId] : undefined} clock={clock} onComplete={() => dischargeNow(bay.patientId ?? "")} onOpen={bay.patientId ? () => selectPatient(bay.patientId ?? null) : undefined} />
        ))}
      </div>
    </Panel>
  );
}

function BayCard({ bay, patient, clock, onComplete, onOpen }: { bay: Bay; patient?: Patient; clock: number; onComplete: () => void; onOpen?: () => void }) {
  const total = bay.startedAt && bay.endsAt ? bay.endsAt - bay.startedAt : 1;
  const remaining = Math.max(0, (bay.endsAt ?? clock) - clock);
  const progress = patient ? 1 - remaining / Math.max(1, total) : 0;
  const color = patient ? ESI[patient.triageLevel].color : "var(--accent)";
  return (
    <div
      className={cn("relative flex items-center gap-3 rounded-xl border p-2.5 transition-colors", patient ? "border-line bg-surface-2" : "border-accent/30 bg-accent/5")}
      onClick={onOpen}
      role={onOpen ? "button" : undefined}
      tabIndex={onOpen ? 0 : undefined}
      onKeyDown={(e) => onOpen && e.key === "Enter" && onOpen()}
    >
      <ProgressRing value={patient ? progress : 1} size={54} stroke={5} color={color} track={patient ? "var(--line)" : "transparent"}>
        {patient ? (
          <span className="font-mono text-[10px] font-semibold tabular-nums text-fg">{Math.round(progress * 100)}%</span>
        ) : (
          <BedDouble size={18} className="text-accent" />
        )}
      </ProgressRing>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <p className="truncate text-xs font-semibold text-fg">{bay.name}</p>
          {bay.lane !== "general" && <span className="rounded px-1 text-[9px] font-medium" style={{ color: LANE_META[bay.lane].color, background: `color-mix(in oklab, ${LANE_META[bay.lane].color} 14%, transparent)` }}>{LANE_META[bay.lane].label}</span>}
          {bay.closing && <span className="rounded bg-l2/15 px-1 text-[9px] font-semibold text-l2">closing</span>}
        </div>
        <p className="truncate text-[11px] text-fg-muted">{bay.doctor}</p>
        {patient ? (
          <>
            <div className="mt-1 flex items-center gap-1.5">
              <LevelBadge level={patient.triageLevel} size="sm" />
              <span className="truncate text-[11px] text-fg">{patient.name}</span>
            </div>
            <div className="mt-1 flex items-center justify-between">
              <span className="font-mono text-[10px] tabular-nums text-fg-muted">{fmtDuration(remaining)} left</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onComplete();
                }}
                className="rounded-md border border-line px-1.5 py-0.5 text-[10px] text-fg-muted transition-colors hover:border-accent-2/50 hover:text-accent-2"
              >
                Complete
              </button>
            </div>
          </>
        ) : (
          <p className={cn("mt-1 text-[11px]", bay.closing ? "text-l2" : "text-accent")}>{bay.closing ? "Closing · takes no new patients" : "Free · waiting for the heap root"}</p>
        )}
      </div>
    </div>
  );
}

export function TriageDesk() {
  const arrivalIds = useHospitalStore((s) => s.arrivalIds);
  const patients = useHospitalStore((s) => s.patients);
  const currentId = useHospitalStore((s) => s.triageCurrentId);
  const endsAt = useHospitalStore((s) => s.triageEndsAt);
  const clock = useHospitalStore((s) => s.clock);
  const selectPatient = useHospitalStore((s) => s.selectPatient);
  const current = currentId ? patients[currentId] : undefined;
  const remaining = current ? Math.max(0, endsAt - clock) : 0;
  const progress = current ? 1 - remaining / 20_000 : 0;

  return (
    <Panel
      title={
        <span className="flex items-center gap-2">
          <Stethoscope size={15} className="text-l3" /> Arrival queue → triage
        </span>
      }
      subtitle={
        <span className="flex items-center gap-1.5">
          FIFO <ComplexityBadge label="enqueue O(1)" /> <ComplexityBadge label="dequeue O(1)" /> → heap <ComplexityBadge label="insert O(log n)" />
        </span>
      }
    >
      <div className="rounded-xl border border-l3/30 bg-l3/5 p-2.5">
        {current ? (
          <div onClick={() => selectPatient(current.id)} className="cursor-pointer">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg text-[10px] font-bold text-white" style={{ background: ESI[current.triageLevel].color }}>
                {initials(current.name)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-fg">{current.name}</p>
                <p className="truncate text-[10px] text-fg-muted">at the triage desk · {current.symptoms.slice(0, 2).join(", ")}</p>
              </div>
              <span className="font-mono text-[10px] tabular-nums text-l3">{Math.ceil(remaining / 1000)}s</span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-fg/10">
              <div className="h-full rounded-full bg-l3 transition-[width] duration-200" style={{ width: `${Math.min(100, progress * 100)}%` }} />
            </div>
          </div>
        ) : (
          <p className="flex items-center gap-2 text-xs text-fg-muted">
            <UserCheck size={14} /> Triage desk idle
          </p>
        )}
      </div>
      <p className="mt-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-fg-muted">Arrival line (FIFO)</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {arrivalIds.length === 0 && <span className="text-xs text-fg-muted">Nobody in line</span>}
        {arrivalIds.map((id, i) => {
          const p = patients[id];
          if (!p) return null;
          return (
            <button key={id} type="button" onClick={() => selectPatient(id)} className={cn("flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] transition-colors hover:border-accent/40", i === 0 ? "border-accent/40 bg-accent/10 text-fg" : "border-line bg-surface-2 text-fg-muted")}>
              {i === 0 && <span className="rounded bg-accent px-1 font-mono text-[9px] font-bold text-[#04121c]">HEAD</span>}
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: ESI[p.triageLevel].color }} />
              {p.name.split(" ")[0]}
            </button>
          );
        })}
      </div>
    </Panel>
  );
}

export function DischargedList() {
  const ids = useHospitalStore((s) => s.dischargedIds);
  const patients = useHospitalStore((s) => s.patients);
  const selectPatient = useHospitalStore((s) => s.selectPatient);
  const [open, setOpen] = useState(false);
  const list = ids.map((id) => patients[id]).filter((p): p is Patient => !!p).slice(0, open ? 30 : 6);
  return (
    <Panel
      title={
        <span className="flex items-center gap-2">
          <CheckCheck size={15} className="text-l4" /> Discharged
          <span className="rounded-md bg-fg/10 px-1.5 py-0.5 font-mono text-[10px] text-fg-muted">
            <AnimatedNumber value={ids.length} />
          </span>
        </span>
      }
      actions={
        ids.length > 6 && (
          <Button size="sm" variant="ghost" onClick={() => setOpen((o) => !o)}>
            {open ? "Less" : "All"} <ChevronDown size={12} className={cn("transition-transform", open && "rotate-180")} />
          </Button>
        )
      }
      bodyClassName="px-2"
    >
      {list.length === 0 ? (
        <p className="px-2 pb-2 text-xs text-fg-muted">No discharges yet.</p>
      ) : (
        <ul className="divide-y divide-[var(--line)]">
          {list.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => selectPatient(p.id)} className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-xs transition-colors hover:bg-fg/5">
                <LevelBadge level={p.triageLevel} size="sm" />
                <span className="min-w-0 flex-1 truncate text-fg">{p.name}</span>
                <span className="font-mono text-[10px] tabular-nums text-fg-muted">waited {fmtDuration(waitedMs(p, p.dischargedAt ?? 0))}</span>
                <span className="font-mono text-[10px] text-fg-muted">{fmtTime(p.dischargedAt ?? 0)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
