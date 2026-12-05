import { Moon, Pause, Play, Sparkles, Sun } from "lucide-react";
import type { SimRate } from "@/lib/types";
import { useHospitalStore } from "@/store/useHospitalStore";
import { fmtClock } from "@/lib/format";
import { Button, IconButton, Segmented } from "@/components/ui/primitives";
import { NotificationCenter } from "@/components/alerts/Toasts";
import { cn } from "@/utils/cn";
import { Logo } from "./AppShell";
import { NAV } from "./nav";

export function TopBar() {
  const page = useHospitalStore((s) => s.page);
  const clock = useHospitalStore((s) => s.clock);
  const speed = useHospitalStore((s) => s.settings.speed);
  const setSpeed = useHospitalStore((s) => s.setSpeed);
  const running = useHospitalStore((s) => s.sim.running);
  const startSimulation = useHospitalStore((s) => s.startSimulation);
  const stopSimulation = useHospitalStore((s) => s.stopSimulation);
  const theme = useHospitalStore((s) => s.settings.theme);
  const updateSettings = useHospitalStore((s) => s.updateSettings);
  const setDemo = useHospitalStore((s) => s.setDemo);
  const title = NAV.find((n) => n.id === page);

  return (
    <header className="glass-strong sticky top-0 z-40 rounded-none border-b border-line">
      <div className="flex h-16 items-center gap-3 px-4 md:px-6">
        <div className="lg:hidden">
          <Logo compact />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-semibold text-fg md:text-lg">{title?.label ?? "PulseQ"}</h1>
          <p className="hidden truncate text-[11px] text-fg-muted sm:block">{title?.blurb}</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="hidden h-9 items-center gap-2 rounded-xl border border-line bg-surface-2 px-3 sm:flex" title="Simulation clock (advances at the selected speed)">
            <span className="relative flex h-2 w-2">
              <span className={cn("absolute inline-flex h-full w-full rounded-full", running ? "anim-blink bg-accent-2" : "bg-fg-muted")} />
            </span>
            <span className="font-mono text-xs tabular-nums text-fg">{fmtClock(clock)}</span>
            <span className="text-[10px] text-fg-muted">SIM</span>
          </div>
          <Segmented
            size="sm"
            value={speed}
            onChange={(v) => setSpeed(v as 1 | 5 | 20)}
            options={[
              { value: 1, label: "1×", title: "Real time" },
              { value: 5, label: "5×", title: "5× faster — demo default" },
              { value: 20, label: "20×", title: "20× faster — stress test" },
            ]}
          />
          <Button size="sm" variant={running ? "secondary" : "primary"} icon={running ? <Pause size={14} /> : <Play size={14} />} onClick={() => (running ? stopSimulation() : startSimulation())} className="hidden sm:inline-flex">
            {running ? "Pause sim" : "Simulate"}
          </Button>
          <IconButton label="Run the 2-minute demo" onClick={() => setDemo({ active: true, stepIndex: 0, stepStartedAt: Date.now() })} className="lg:hidden">
            <Sparkles size={16} />
          </IconButton>
          <NotificationCenter />
          <IconButton label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"} onClick={() => updateSettings({ theme: theme === "dark" ? "light" : "dark" })}>
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </IconButton>
        </div>
      </div>
    </header>
  );
}

export type { SimRate };
