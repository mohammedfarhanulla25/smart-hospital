import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Ambulance, Baby, Check, Dices, HeartPulse, Info, RotateCcw, Siren, UserPlus, X } from "lucide-react";
import type { ArrivalMode, Consciousness, Gender, PatientInput, TriageLevel, Vitals } from "@/lib/types";
import { ALL_SYMPTOMS, SYMPTOM_GROUPS, suggestTriage } from "@/lib/triage";
import { ESI } from "@/lib/esi";
import { NORMAL_VITALS, generateRandomInput, randomName } from "@/lib/random";
import { useHospitalStore } from "@/store/useHospitalStore";
import { Button, Chip, ComplexityBadge, Input, Panel, SectionLabel, Segmented, Slider } from "@/components/ui/primitives";
import { cn } from "@/utils/cn";

const EMPTY: PatientInput = { name: "", age: 40, gender: "female", symptoms: [], vitals: { ...NORMAL_VITALS }, arrivalMode: "walk-in" };

function NumField({ label, value, onChange, min, max, step = 1, unit, warn, className }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; step?: number; unit?: string; warn?: boolean; className?: string }) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1 flex items-center justify-between text-[10px] font-medium uppercase tracking-wider text-fg-muted">
        {label}
        {unit && <span className="normal-case tracking-normal">{unit}</span>}
      </span>
      <Input
        type="number"
        inputMode="decimal"
        value={Number.isFinite(value) ? value : ""}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          const v = parseFloat(e.target.value);
          if (!Number.isNaN(v)) onChange(Math.min(max, Math.max(min, v)));
        }}
        className={cn("h-9 font-mono text-sm tabular-nums", warn && "border-l3/50 text-l3")}
      />
    </label>
  );
}

export function IntakeForm() {
  const addPatient = useHospitalStore((s) => s.addPatient);
  const [form, setForm] = useState<PatientInput>(EMPTY);
  const [override, setOverride] = useState<TriageLevel | undefined>();
  const [done, setDone] = useState<string | null>(null);
  const [more, setMore] = useState(false);

  const set = <K extends keyof PatientInput>(k: K, v: PatientInput[K]) => setForm((f) => ({ ...f, [k]: v }));
  const setVital = (k: keyof Vitals, v: number | Consciousness) => setForm((f) => ({ ...f, vitals: { ...f.vitals, [k]: v } }));
  const toggleSymptom = (s: string) => setForm((f) => ({ ...f, symptoms: f.symptoms.includes(s) ? f.symptoms.filter((x) => x !== s) : [...f.symptoms, s] }));

  const suggestion = useMemo(() => suggestTriage({ age: form.age, symptoms: form.symptoms, vitals: form.vitals }), [form.age, form.symptoms, form.vitals]);
  const level = override ?? suggestion.level;
  const meta = ESI[level];
  const acuity = (6 - level) * 20;
  const reasons = [...suggestion.deciding, ...suggestion.rules.filter((r) => r.level !== suggestion.level)].slice(0, 5);

  const submit = () => {
    const p = addPatient({ ...form, name: form.name.trim() || randomName(), levelOverride: override }, { source: "manual" });
    if (p) {
      setDone(`${p.id} · ${p.name} → ${meta.name}`);
      window.setTimeout(() => setDone(null), 2600);
    }
    setForm({ ...EMPTY, symptoms: [], vitals: { ...NORMAL_VITALS } });
    setOverride(undefined);
  };

  const fillRandom = () => {
    const r = generateRandomInput();
    setForm({ name: r.name, age: r.age, gender: r.gender, symptoms: r.symptoms, vitals: r.vitals, arrivalMode: r.arrivalMode });
    setOverride(undefined);
  };

  const shown = more ? ALL_SYMPTOMS : SYMPTOM_GROUPS.flatMap((g) => g.items).slice(0, 18);

  return (
    <Panel
      title={
        <span className="flex items-center gap-2">
          <UserPlus size={15} className="text-accent" /> Patient intake
        </span>
      }
      subtitle="Vitals and symptoms drive an explainable ESI suggestion"
      actions={
        <>
          <Button size="sm" variant="ghost" icon={<Dices size={14} />} onClick={fillRandom} title="Fill with a random patient">
            Random
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={<RotateCcw size={14} />}
            onClick={() => {
              setForm({ ...EMPTY, symptoms: [], vitals: { ...NORMAL_VITALS } });
              setOverride(undefined);
            }}
          >
            Clear
          </Button>
        </>
      }
      glow
    >
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <label className="col-span-2 block">
            <span className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-fg-muted">Name</span>
            <Input value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Jordan Blake (blank = random)" />
          </label>
          <NumField label="Age" value={form.age} min={0} max={110} onChange={(v) => set("age", v)} unit="years" />
          <div>
            <span className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-fg-muted">Gender</span>
            <Segmented size="sm" value={form.gender} onChange={(v) => set("gender", v as Gender)} options={[{ value: "female", label: "F" }, { value: "male", label: "M" }, { value: "other", label: "Other" }]} className="w-full" />
          </div>
        </div>
        <div>
          <span className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-fg-muted">Arrival mode</span>
          <div className="flex flex-wrap gap-1.5">
            {(["walk-in", "ambulance", "helicopter", "police"] as ArrivalMode[]).map((m) => (
              <Chip key={m} active={form.arrivalMode === m} onClick={() => set("arrivalMode", m)}>
                {m === "ambulance" ? <Ambulance size={12} /> : m === "helicopter" ? <Siren size={12} /> : m === "walk-in" ? <Baby size={12} /> : null}
                {m}
              </Chip>
            ))}
          </div>
        </div>
        <div>
          <SectionLabel>Symptoms</SectionLabel>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <AnimatePresence initial={false}>
              {shown.map((s) => (
                <motion.span key={s} layout initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}>
                  <Chip active={form.symptoms.includes(s)} onClick={() => toggleSymptom(s)} color="var(--accent)">
                    {form.symptoms.includes(s) && <Check size={11} />}
                    {s}
                  </Chip>
                </motion.span>
              ))}
            </AnimatePresence>
            {!more && (
              <button type="button" onClick={() => setMore(true)} className="h-7 rounded-full px-2 text-[11px] text-fg-muted hover:text-accent">
                +{ALL_SYMPTOMS.length - shown.length} more
              </button>
            )}
          </div>
        </div>
        <div>
          <SectionLabel>Vitals</SectionLabel>
          <div className="mt-1.5 grid grid-cols-3 gap-2">
            <NumField label="HR" value={form.vitals.heartRate} min={0} max={250} onChange={(v) => setVital("heartRate", v)} unit="bpm" warn={form.vitals.heartRate > 120 || form.vitals.heartRate < 40} />
            <NumField label="Sys" value={form.vitals.systolic} min={0} max={260} onChange={(v) => setVital("systolic", v)} unit="mmHg" warn={form.vitals.systolic < 90 || form.vitals.systolic > 160} />
            <NumField label="Dia" value={form.vitals.diastolic} min={0} max={200} onChange={(v) => setVital("diastolic", v)} unit="mmHg" warn={form.vitals.diastolic > 100} />
            <NumField label="SpO₂" value={form.vitals.spo2} min={40} max={100} onChange={(v) => setVital("spo2", v)} unit="%" warn={form.vitals.spo2 < 95} />
            <NumField label="Temp" value={form.vitals.temperature} min={30} max={43} step={0.1} onChange={(v) => setVital("temperature", v)} unit="°C" warn={form.vitals.temperature >= 38.5} />
            <NumField label="RR" value={form.vitals.respiratoryRate} min={0} max={80} onChange={(v) => setVital("respiratoryRate", v)} unit="/min" warn={form.vitals.respiratoryRate >= 24} />
          </div>
          <Slider className="mt-3" min={0} max={10} value={form.vitals.pain} onChange={(v) => setVital("pain", v)} label="Pain" format={(v) => `${v}/10`} />
          <Segmented size="sm" className="mt-2 w-full" value={form.vitals.consciousness} onChange={(v) => setVital("consciousness", v as Consciousness)} options={[{ value: "alert", label: "Alert" }, { value: "confused", label: "Confused" }, { value: "unresponsive", label: "Unresponsive" }]} />
        </div>

        <div className="rounded-xl border p-3 transition-colors" style={{ borderColor: `${meta.color}66`, background: `color-mix(in oklab, ${meta.color} 10%, transparent)` }}>
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl font-display text-xl font-bold text-white" style={{ background: meta.color, boxShadow: `0 0 20px -4px ${meta.color}` }}>
              L{level}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] uppercase tracking-wider text-fg-muted">{override ? "Manual override" : "Suggested triage"}</p>
              <p className="text-base font-semibold leading-tight text-fg">
                Level {level} · {meta.name}
              </p>
              <p className="truncate text-[11px] text-fg-muted">{meta.description}</p>
            </div>
            <div className="text-right">
              <p className="text-[10px] uppercase text-fg-muted">Acuity</p>
              <p className="font-mono text-lg font-semibold tabular-nums text-fg">{acuity}</p>
            </div>
          </div>
          <ul className="mt-2.5 space-y-1">
            {reasons.map((r, i) => (
              <li key={i} className={cn("flex items-start gap-1.5 text-[11px] leading-snug", r.level === suggestion.level ? "text-fg" : "text-fg-muted")}>
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: ESI[r.level].color }} />
                <span>
                  <span className="font-mono">L{r.level}</span> · {r.text}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-2.5 flex items-center gap-1.5">
            <span className="mr-1 text-[10px] uppercase tracking-wider text-fg-muted">Override</span>
            {([1, 2, 3, 4, 5] as TriageLevel[]).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setOverride(override === l ? undefined : l)}
                className={cn("h-7 w-9 rounded-lg border text-[11px] font-semibold transition-all hover:scale-105", override === l ? "scale-105 ring-2 ring-fg/40" : "")}
                style={{ borderColor: `${ESI[l].color}80`, background: override === l ? ESI[l].color : `color-mix(in oklab, ${ESI[l].color} 14%, transparent)`, color: override === l ? "#fff" : ESI[l].color }}
              >
                L{l}
              </button>
            ))}
          </div>
          <p className="mt-2 flex items-start gap-1 text-[10px] leading-snug text-fg-muted">
            <Info size={11} className="mt-0.5 shrink-0" /> Decision support only — the triage nurse confirms the level. Target wait {meta.slaMin} min.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button className="flex-1" size="lg" icon={<HeartPulse size={16} />} onClick={submit}>
            Register & enqueue
          </Button>
          <ComplexityBadge label="O(log n)" />
        </div>
        <AnimatePresence>
          {done && (
            <motion.p initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex items-center justify-center gap-1 text-[11px] font-medium text-accent-2">
              <Check size={12} /> Registered {done} — joined the arrival queue
            </motion.p>
          )}
        </AnimatePresence>
        <p className="flex items-center justify-between text-[10px] text-fg-muted">
          <span>Joins the FIFO arrival queue → triage desk → min-heap</span>
          <button type="button" onClick={() => setForm((f) => ({ ...f, name: randomName() }))} className="text-accent hover:underline">
            random name
          </button>
        </p>
        <span className="sr-only">
          <X />
        </span>
      </div>
    </Panel>
  );
}
