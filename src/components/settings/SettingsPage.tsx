import { useState } from "react";
import { Download, Moon, RotateCcw, Sun, Trash2, Volume2, Baby, Cpu } from "lucide-react";
import { useHospitalStore } from "@/store/useHospitalStore";
import { SIM_RATES, type SimRate } from "@/lib/types";
import { Button, ComplexityBadge, LevelBadge, Panel, Segmented, Slider, Toggle } from "@/components/ui/primitives";
import { cn } from "@/utils/cn";

const COMPLEXITY: [string, string, string][] = [
  ["FIFO enqueue (arrival)", "O(1) amortized", "push at tail"],
  ["FIFO dequeue (to triage)", "O(1)", "advance head pointer"],
  ["Heap insert (after triage)", "O(log n)", "bubble-up"],
  ["Heap extract-min (bay frees)", "O(log n)", "heapify-down"],
  ["Heap peek (who's next)", "O(1)", "read the root"],
  ["Decrease-key (escalate / aging)", "O(log n)", "index map + bubble-up"],
  ["Remove (cancel / leave)", "O(log n)", "swap with last leaf + restore"],
  ["Build-heap (rehydrate)", "O(n)", "Floyd's method"],
];

export function SettingsPage() {
  const settings = useHospitalStore((s) => s.settings);
  const update = useHospitalStore((s) => s.updateSettings);
  const resetAll = useHospitalStore((s) => s.resetAll);
  const setRate = useHospitalStore((s) => s.setSimRate);
  const rate = useHospitalStore((s) => s.sim.rate);
  const [confirm, setConfirm] = useState<"seed" | "empty" | null>(null);

  const exportJson = () => {
    const s = useHospitalStore.getState();
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), settings: s.settings, patients: s.patients, events: s.events, bays: s.bays }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "pulseq-state.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <div className="space-y-4">
        <Panel title="Appearance" subtitle="Theme and motion">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <span className="text-sm text-fg">Theme</span>
              <Segmented value={settings.theme} onChange={(v) => update({ theme: v })} options={[{ value: "dark", label: <span className="flex items-center gap-1"><Moon size={12} /> Dark</span> }, { value: "light", label: <span className="flex items-center gap-1"><Sun size={12} /> Light</span> }]} />
            </div>
            <Toggle checked={settings.reducedMotion} onChange={(v) => update({ reducedMotion: v })} label="Reduced motion" hint="Turns off 3D particle drift, card shake, pulses and spring transitions" />
          </div>
        </Panel>

        <Panel title="Department" subtitle="Capacity, aging and assignment">
          <div className="space-y-4">
            <Slider min={1} max={8} value={settings.bays} onChange={(v) => update({ bays: v })} label={<span className="flex items-center gap-1.5 text-fg">Treatment bays <ComplexityBadge label="doctors = bays" /></span>} format={(v) => `${v} bays`} />
            <Slider min={5} max={60} step={5} value={settings.agingThresholdMin} onChange={(v) => update({ agingThresholdMin: v })} label={<span className="flex items-center gap-1.5 text-fg">Anti-starvation aging threshold</span>} format={(v) => `every ${v} min`} />
            <p className="-mt-2 text-[11px] text-fg-muted">Each threshold a patient waits lowers the effective level by one (L5 → L4 …), via a heap decrease-key.</p>
            <Toggle checked={settings.autoAssign} onChange={(v) => update({ autoAssign: v })} label="Auto-assign when a bay frees" hint="Extract the heap root automatically; off = press Serve next" />
            <Toggle checked={settings.specialLanes} onChange={(v) => update({ specialLanes: v })} label={<span className="flex items-center gap-1.5"><Baby size={14} className="text-pink-400" /> Special lanes</span>} hint="Pediatric (<14), cardiac and trauma tagging with matching bays" />
            <div className="flex items-center justify-between gap-4">
              <span className="text-sm text-fg">Arrival load (simulation)</span>
              <Segmented value={rate} onChange={(v) => setRate(v as SimRate)} options={(Object.keys(SIM_RATES) as SimRate[]).map((k) => ({ value: k, label: `${SIM_RATES[k].label} · ~${SIM_RATES[k].perHour}/h` }))} />
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-sm text-fg">Simulation speed</span>
              <Segmented value={settings.speed} onChange={(v) => update({ speed: v as 1 | 5 | 20 })} options={[{ value: 1, label: "1× real time" }, { value: 5, label: "5×" }, { value: 20, label: "20×" }]} />
            </div>
          </div>
        </Panel>

        <Panel title="Sound & voice" subtitle="Audio feedback and assistant speech">
          <div className="space-y-4">
            <Toggle checked={settings.sound} onChange={(v) => update({ sound: v })} label={<span className="flex items-center gap-1.5"><Volume2 size={14} /> Sound effects</span>} hint="Soft beeps for arrivals, chime on discharge, alarm for Level 1 and SLA breaches" />
            <Toggle checked={settings.tts} onChange={(v) => update({ tts: v })} label="Assistant speaks replies" hint="Uses the browser's text-to-speech (Web Speech API)" />
          </div>
        </Panel>
      </div>

      <div className="space-y-4">
        <Panel title={<span className="flex items-center gap-2"><Cpu size={15} className="text-accent" /> Complexity table</span>} subtitle="What each operation costs — the heart of PulseQ">
          <table className="w-full text-left text-xs">
            <thead className="text-[10px] uppercase tracking-wider text-fg-muted">
              <tr>
                <th className="pb-2 font-medium">Operation</th>
                <th className="pb-2 font-medium">Cost</th>
                <th className="pb-2 font-medium">Mechanism</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {COMPLEXITY.map(([op, cost, how]) => (
                <tr key={op}>
                  <td className="py-2 text-fg">{op}</td>
                  <td className="py-2">
                    <ComplexityBadge label={cost} />
                  </td>
                  <td className="py-2 text-fg-muted">{how}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] text-fg-muted">
            ESI levels: {[1, 2, 3, 4, 5].map((l) => (
              <LevelBadge key={l} level={l as 1 | 2 | 3 | 4 | 5} size="sm" />
            ))}
          </div>
        </Panel>

        <Panel title="Data" subtitle="Everything is stored in this browser (localStorage)">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button variant="secondary" icon={<Download size={14} />} onClick={exportJson}>
              Export state (JSON)
            </Button>
            <Button variant="secondary" icon={<RotateCcw size={14} />} onClick={() => setConfirm("seed")}>
              Reload sample shift
            </Button>
            <Button variant="danger" icon={<Trash2 size={14} />} onClick={() => setConfirm("empty")}>
              Clear all patients
            </Button>
          </div>
          {confirm && (
            <div className={cn("mt-3 rounded-xl border border-l2/40 bg-l2/10 p-3 text-xs")}>
              <p className="text-fg">{confirm === "seed" ? "Reload the sample shift? Current patients and events will be replaced." : "Remove every patient, event and alert? The department starts empty."}</p>
              <div className="mt-2 flex gap-2">
                <Button size="sm" variant="danger" onClick={() => { resetAll(confirm); setConfirm(null); }}>
                  Yes, {confirm === "seed" ? "reload" : "clear"}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>
                  Keep
                </Button>
              </div>
            </div>
          )}
          <p className="mt-3 text-[11px] leading-snug text-fg-muted">Time only passes while the tab is open: when you come back after a break, every timestamp is shifted so waits and treatments stay continuous.</p>
        </Panel>
      </div>
    </div>
  );
}
