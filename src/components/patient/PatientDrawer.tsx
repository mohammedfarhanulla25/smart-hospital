import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Activity, ArrowUp, BedDouble, Clock, FileText, HeartPulse, MapPin, Stethoscope, UserX, X } from "lucide-react";
import type { Patient, TriageLevel } from "@/lib/types";
import { ESI, LANE_META } from "@/lib/esi";
import { useHospitalStore } from "@/store/useHospitalStore";
import { fmtDuration, fmtTime, initials } from "@/lib/format";
import { waitedMs } from "@/lib/aging";
import { Button, ComplexityBadge, LevelBadge, SectionLabel } from "@/components/ui/primitives";
import { cn } from "@/utils/cn";

const TIMELINE_COLOR: Record<string, string> = {
  Arrived: "var(--fg-muted)",
  "Joined arrival queue": "var(--fg-muted)",
  "Triage started": "var(--l3)",
  Triaged: "var(--l3)",
  "Treatment started": "var(--accent-2)",
  Escalated: "var(--l2)",
  "Re-triaged": "var(--l2)",
  Aged: "var(--accent-2)",
  "SLA breached": "var(--l2)",
  Discharged: "var(--l4)",
  Cancelled: "var(--fg-muted)",
};

function Vital({ label, value, unit, abnormal, critical }: { label: string; value: string; unit?: string; abnormal?: boolean; critical?: boolean }) {
  return (
    <div className={cn("rounded-xl border px-3 py-2", critical ? "border-l1/50 bg-l1/10" : abnormal ? "border-l3/40 bg-l3/10" : "border-line bg-surface-2")}>
      <p className="text-[10px] uppercase tracking-wider text-fg-muted">{label}</p>
      <p className={cn("font-mono text-sm font-semibold tabular-nums", critical ? "text-l1" : abnormal ? "text-l3" : "text-fg")}>
        {value}
        {unit && <span className="ml-0.5 text-[10px] font-normal text-fg-muted">{unit}</span>}
      </p>
    </div>
  );
}

function vitalsFlags(v: Patient["vitals"]) {
  return {
    hr: v.heartRate < 40 || v.heartRate > 120,
    hrCrit: v.heartRate > 150 || (v.heartRate > 0 && v.heartRate < 30),
    spo2: v.spo2 < 95,
    spo2Crit: v.spo2 < 90,
    sys: v.systolic < 90 || v.systolic > 160,
    sysCrit: v.systolic < 80,
    temp: v.temperature >= 38.5 || v.temperature < 35,
    pain: v.pain >= 7,
    unresponsive: v.consciousness !== "alert",
  };
}

export function PatientDrawer() {
  const open = useHospitalStore((s) => s.drawerOpen);
  const id = useHospitalStore((s) => s.selectedPatientId);
  const patient = useHospitalStore((s) => (id ? s.patients[id] : undefined));
  const clock = useHospitalStore((s) => s.clock);
  const bays = useHospitalStore((s) => s.bays);
  const setDrawer = useHospitalStore((s) => s.setDrawer);
  const escalate = useHospitalStore((s) => s.escalate);
  const retriage = useHospitalStore((s) => s.retriage);
  const cancelPatient = useHospitalStore((s) => s.cancelPatient);
  const dischargeNow = useHospitalStore((s) => s.dischargeNow);
  const updateNotes = useHospitalStore((s) => s.updateNotes);
  const [notes, setNotes] = useState("");
  const [retriageOpen, setRetriageOpen] = useState(false);

  useEffect(() => {
    setNotes(patient?.notes ?? "");
    setRetriageOpen(false);
  }, [patient?.id, patient?.notes]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrawer(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setDrawer]);

  const p = patient;
  const bay = p?.bayId ? bays.find((b) => b.id === p.bayId) : undefined;
  const meta = p ? ESI[p.triageLevel] : ESI[3];
  const flags = p ? vitalsFlags(p.vitals) : null;
  const canEscalate = p && (p.status === "waiting" || p.status === "arriving" || p.status === "triage");

  return (
    <AnimatePresence>
      {open && p && (
        <>
          <motion.div key="overlay" className="fixed inset-0 z-[64] bg-black/30 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setDrawer(false)} />
          <motion.aside
            key="drawer"
            role="dialog"
            aria-modal="true"
            aria-label={`${p.name} details`}
            className="glass-strong fixed right-0 top-0 z-[65] flex h-full w-[min(460px,100vw)] flex-col rounded-none border-l"
            initial={{ x: 60, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 60, opacity: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 32 }}
          >
            <header className="flex items-start gap-3 border-b border-line px-5 pb-4 pt-5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl font-display text-base font-bold text-white" style={{ background: meta.color, boxShadow: `0 0 24px -4px ${meta.color}` }}>
                {initials(p.name)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h2 className="truncate text-lg font-semibold text-fg">{p.name}</h2>
                </div>
                <p className="mt-0.5 text-xs text-fg-muted">
                  {p.id} · {p.age} y · {p.gender} · <span style={{ color: LANE_META[p.lane].color }}>{LANE_META[p.lane].label}</span> lane · {p.arrivalMode}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <LevelBadge level={p.triageLevel} effective={p.effectiveLevel !== p.triageLevel} />
                  {p.effectiveLevel !== p.triageLevel && <LevelBadge level={p.effectiveLevel} size="sm" />}
                  <StatusPill status={p.status} />
                  {p.manualOverride && <span className="rounded-full border border-l2/40 bg-l2/10 px-2 py-0.5 text-[10px] font-medium text-l2">override</span>}
                </div>
              </div>
              <button type="button" onClick={() => setDrawer(false)} aria-label="Close" className="rounded-lg p-1.5 text-fg-muted hover:bg-fg/10 hover:text-fg">
                <X size={18} />
              </button>
            </header>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-line bg-surface-2 px-3 py-2">
                  <p className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-fg-muted">
                    <Clock size={10} /> {p.status === "waiting" || p.status === "arriving" || p.status === "triage" ? "Waiting" : "Waited"}
                  </p>
                  <p className="font-mono text-sm font-semibold tabular-nums text-fg">{fmtDuration(waitedMs(p, clock))}</p>
                </div>
                <div className="rounded-xl border border-line bg-surface-2 px-3 py-2">
                  <p className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-fg-muted">
                    <MapPin size={10} /> Location
                  </p>
                  <p className="truncate text-sm font-semibold text-fg">{p.status === "in-treatment" && bay ? bay.name : p.status === "waiting" ? "Waiting area" : p.status === "triage" ? "Triage desk" : p.status === "arriving" ? "Arrival line" : p.status}</p>
                </div>
                <div className="rounded-xl border border-line bg-surface-2 px-3 py-2">
                  <p className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-fg-muted">
                    <Activity size={10} /> Arrived
                  </p>
                  <p className="font-mono text-sm font-semibold tabular-nums text-fg">{fmtTime(p.arrivedAt)}</p>
                </div>
              </div>

              {bay && p.status === "in-treatment" && (
                <div className="flex items-center gap-3 rounded-xl border border-accent-2/30 bg-accent-2/10 px-3 py-2 text-xs">
                  <BedDouble size={14} className="text-accent-2" />
                  <span className="text-fg">
                    {bay.name} · {bay.doctor}
                  </span>
                  <span className="ml-auto font-mono text-fg-muted">{fmtDuration(Math.max(0, (bay.endsAt ?? clock) - clock))} left</span>
                </div>
              )}

              <div>
                <SectionLabel>Symptoms</SectionLabel>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {p.symptoms.length ? p.symptoms.map((s) => <span key={s} className="rounded-full border border-line bg-surface-2 px-2.5 py-1 text-xs text-fg">{s}</span>) : <span className="text-xs text-fg-muted">None recorded</span>}
                </div>
              </div>

              {flags && (
                <div>
                  <SectionLabel>Vitals</SectionLabel>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    <Vital label="HR" value={String(p.vitals.heartRate)} unit="bpm" abnormal={flags.hr} critical={flags.hrCrit} />
                    <Vital label="BP" value={`${p.vitals.systolic}/${p.vitals.diastolic}`} unit="mmHg" abnormal={flags.sys} critical={flags.sysCrit} />
                    <Vital label="SpO₂" value={String(p.vitals.spo2)} unit="%" abnormal={flags.spo2} critical={flags.spo2Crit} />
                    <Vital label="Temp" value={p.vitals.temperature.toFixed(1)} unit="°C" abnormal={flags.temp} />
                    <Vital label="RR" value={String(p.vitals.respiratoryRate)} unit="/min" abnormal={p.vitals.respiratoryRate >= 24 || p.vitals.respiratoryRate < 10} />
                    <Vital label="Pain" value={`${p.vitals.pain}/10`} abnormal={flags.pain} />
                  </div>
                  {flags.unresponsive && <p className="mt-2 text-xs font-medium text-l1">Consciousness: {p.vitals.consciousness}</p>}
                </div>
              )}

              <div>
                <SectionLabel className="flex items-center gap-1.5">
                  <HeartPulse size={11} /> Why this triage level
                </SectionLabel>
                <ul className="mt-2 space-y-1.5">
                  {p.triageExplanation.map((r, i) => (
                    <li key={i} className={cn("rounded-lg border px-2.5 py-1.5 text-xs", r.startsWith("[L1]") ? "border-l1/40 bg-l1/10 text-fg" : r.startsWith("[L2]") ? "border-l2/40 bg-l2/10 text-fg" : "border-line bg-surface-2 text-fg-muted")}>
                      {r}
                    </li>
                  ))}
                  <li className="px-1 text-[11px] text-fg-muted">Expected treatment ≈ {Math.round(p.expectedTreatmentMs / 60000)} min · SLA target {meta.slaMin} min{p.slaBreached ? " · breached" : ""}</li>
                </ul>
              </div>

              <div>
                <SectionLabel className="flex items-center gap-1.5">
                  <FileText size={11} /> Notes
                </SectionLabel>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  onBlur={() => updateNotes(p.id, notes)}
                  rows={3}
                  placeholder="Bed request, allergies, next of kin…"
                  className="mt-2 w-full resize-none rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-fg placeholder:text-fg-muted/60 focus:border-accent/60 focus:outline-none"
                />
              </div>

              <div>
                <SectionLabel>Timeline</SectionLabel>
                <ol className="mt-3 space-y-3 border-l border-line pl-4">
                  {p.timeline.map((e, i) => (
                    <li key={i} className="relative text-xs">
                      <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full" style={{ background: TIMELINE_COLOR[e.label] ?? "var(--fg-muted)", boxShadow: `0 0 8px ${TIMELINE_COLOR[e.label] ?? "transparent"}` }} />
                      <p className="font-medium text-fg">
                        {e.label} <span className="ml-1 font-mono text-[10px] text-fg-muted">{fmtTime(e.t)}</span>
                      </p>
                      {e.detail && <p className="text-fg-muted">{e.detail}</p>}
                    </li>
                  ))}
                </ol>
              </div>
            </div>

            <footer className="border-t border-line px-5 py-3">
              {retriageOpen ? (
                <div className="flex items-center gap-1.5">
                  <span className="mr-1 text-xs text-fg-muted">Set level</span>
                  {([1, 2, 3, 4, 5] as TriageLevel[]).map((l) => (
                    <button
                      key={l}
                      type="button"
                      onClick={() => {
                        retriage(p.id, l);
                        setRetriageOpen(false);
                      }}
                      className="h-8 w-9 rounded-lg border text-xs font-semibold transition-all hover:scale-105"
                      style={{ borderColor: `${ESI[l].color}80`, background: `color-mix(in oklab, ${ESI[l].color} 18%, transparent)`, color: ESI[l].color }}
                    >
                      L{l}
                    </button>
                  ))}
                  <Button variant="ghost" size="sm" onClick={() => setRetriageOpen(false)}>
                    Cancel
                  </Button>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {canEscalate && (
                    <Button
                      size="sm"
                      variant="danger"
                      icon={<ArrowUp size={14} />}
                      onClick={() => escalate(p.id, "charge nurse")}
                      disabled={p.triageLevel === 1}
                      title="Raise priority by one level (heap decrease-key)"
                    >
                      Escalate <ComplexityBadge label="O(log n)" className="ml-1 border-l1/30 bg-l1/10 text-l1" />
                    </Button>
                  )}
                  {canEscalate && (
                    <Button size="sm" variant="secondary" icon={<Stethoscope size={14} />} onClick={() => setRetriageOpen(true)} title="Change the ESI level">
                      Re-triage
                    </Button>
                  )}
                  {p.status === "in-treatment" && (
                    <Button size="sm" variant="secondary" onClick={() => dischargeNow(p.id)}>
                      Complete now
                    </Button>
                  )}
                  {p.status !== "discharged" && p.status !== "cancelled" && (
                    <Button size="sm" variant="ghost" icon={<UserX size={14} />} onClick={() => cancelPatient(p.id)} title="Remove from the queue">
                      Remove
                    </Button>
                  )}
                </div>
              )}
            </footer>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

export function StatusPill({ status }: { status: Patient["status"] }) {
  const map: Record<Patient["status"], string> = {
    arriving: "border-line text-fg-muted",
    triage: "border-l3/40 text-l3",
    waiting: "border-l5/40 text-l5",
    "in-treatment": "border-accent-2/50 text-accent-2",
    discharged: "border-l4/40 text-l4",
    cancelled: "border-line text-fg-muted line-through",
  };
  const label = status === "in-treatment" ? "in treatment" : status;
  return <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-medium capitalize", map[status])}>{label}</span>;
}
