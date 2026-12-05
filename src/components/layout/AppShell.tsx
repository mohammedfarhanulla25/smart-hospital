import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Activity, ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { NAV } from "./nav";
import type { Page } from "@/lib/types";
import { useHospitalStore } from "@/store/useHospitalStore";
import { hasCriticalPressure } from "@/store/selectors";
import { cn } from "@/utils/cn";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { AnimatedNumber } from "@/components/ui/motion";
import { TopBar } from "./TopBar";
import { DashboardPage } from "@/components/dashboard/DashboardPage";
import { FloorPage } from "@/components/floor/FloorPage";
import { HeapPage } from "@/components/heap/HeapPage";
import { AnalyticsPage } from "@/components/analytics/AnalyticsPage";
import { AuditLogPage } from "@/components/audit/AuditLogPage";
import { SettingsPage } from "@/components/settings/SettingsPage";

export function Logo({ compact, size = "md" }: { compact?: boolean; size?: "md" | "lg" }) {
  return (
    <div className="flex items-center gap-3">
      <div className={cn("relative flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-accent to-accent-2 text-[#04121c] shadow-[0_0_24px_-6px_var(--accent)]", size === "lg" ? "h-12 w-12" : "h-9 w-9")}>
        <Activity size={size === "lg" ? 26 : 18} strokeWidth={2.6} />
      </div>
      {!compact && (
        <div className="leading-tight">
          <p className={cn("font-display font-bold tracking-tight text-fg", size === "lg" ? "text-2xl" : "text-lg")}>
            Pulse<span className="text-accent">Q</span>
          </p>
          {size === "lg" && <p className="text-xs text-fg-muted">Emergency queue OS</p>}
        </div>
      )}
    </div>
  );
}

function SystemStatus({ critical }: { critical: boolean }) {
  const waiting = useHospitalStore((s) => s.waitingIds.length);
  const criticalCount = useHospitalStore((s) => s.waitingIds.filter((id) => s.patients[id]?.status === "waiting" && s.patients[id].triageLevel <= 2).length);
  const bays = useHospitalStore((s) => s.bays);
  const free = bays.filter((b) => !b.patientId).length;
  return (
    <div className={cn("rounded-xl border p-3 text-xs transition-colors", critical ? "border-l1/40 bg-l1/10" : "border-line bg-surface-2")}>
      <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-fg-muted">
        <span className={cn("h-2 w-2 rounded-full", critical ? "bg-l1 anim-blink" : "bg-accent-2")} />
        {critical ? "Critical pressure" : "System nominal"}
      </p>
      <div className="mt-2 grid grid-cols-3 gap-2 text-center">
        <div>
          <p className="font-mono text-base font-semibold text-fg">
            <AnimatedNumber value={waiting} />
          </p>
          <p className="text-[10px] text-fg-muted">waiting</p>
        </div>
        <div>
          <p className={cn("font-mono text-base font-semibold", criticalCount ? "text-l1" : "text-fg")}>
            <AnimatedNumber value={criticalCount} />
          </p>
          <p className="text-[10px] text-fg-muted">critical</p>
        </div>
        <div>
          <p className="font-mono text-base font-semibold text-fg">
            <AnimatedNumber value={free} />/<span className="text-fg-muted">{bays.length}</span>
          </p>
          <p className="text-[10px] text-fg-muted">bays free</p>
        </div>
      </div>
    </div>
  );
}

function BottomNav({ page }: { page: Page }) {
  const setPage = useHospitalStore((s) => s.setPage);
  return (
    <nav className="glass-strong fixed inset-x-0 bottom-0 z-40 flex rounded-none border-t border-line pb-[env(safe-area-inset-bottom)] lg:hidden">
      {NAV.map((item) => {
        const active = page === item.id;
        return (
          <button key={item.id} type="button" onClick={() => setPage(item.id)} className={cn("flex flex-1 flex-col items-center gap-0.5 py-2 text-[9px] font-medium transition-colors", active ? "text-accent" : "text-fg-muted")}>
            <item.icon size={18} />
            {item.label.split(" ")[0]}
          </button>
        );
      })}
    </nav>
  );
}

function renderPage(page: Page) {
  switch (page) {
    case "dashboard":
      return <DashboardPage />;
    case "floor":
      return <FloorPage />;
    case "heap":
      return <HeapPage />;
    case "analytics":
      return <AnalyticsPage />;
    case "audit":
      return <AuditLogPage />;
    case "settings":
      return <SettingsPage />;
    default:
      return <DashboardPage />;
  }
}

export function AppShell() {
  const page = useHospitalStore((s) => s.page);
  const setPage = useHospitalStore((s) => s.setPage);
  const setDemo = useHospitalStore((s) => s.setDemo);
  const critical = useHospitalStore(hasCriticalPressure);
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className="flex min-h-screen">
      <aside className={cn("glass-strong sticky top-0 z-30 hidden h-screen shrink-0 flex-col rounded-none border-r border-line transition-[width] duration-300 lg:flex", collapsed ? "w-[76px]" : "w-[250px]")}>
        <div className="flex h-16 items-center border-b border-line px-4">
          <Logo compact={collapsed} />
        </div>
        <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Primary">
          {NAV.map((item) => {
            const active = page === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setPage(item.id)}
                title={item.label}
                aria-current={active ? "page" : undefined}
                className={cn("relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-all duration-150", active ? "bg-accent/15 text-fg" : "text-fg-muted hover:bg-fg/5 hover:text-fg", collapsed && "justify-center px-0")}
              >
                {active && <motion.span layoutId="nav-active" className="absolute left-0 top-1/2 h-6 w-1 -translate-y-1/2 rounded-r-full bg-accent shadow-[0_0_10px_var(--accent)]" />}
                <item.icon size={18} className={cn(active && "text-accent")} />
                {!collapsed && <span className="font-medium">{item.label}</span>}
              </button>
            );
          })}
        </nav>
        <div className="space-y-3 px-3 pb-4">
          {!collapsed && <SystemStatus critical={critical} />}
          <button
            type="button"
            onClick={() => setDemo({ active: true, stepIndex: 0, stepStartedAt: Date.now() })}
            title="Run the scripted 2-minute demo"
            className={cn("flex w-full items-center gap-2 rounded-xl border border-accent/40 bg-accent/10 px-3 py-2.5 text-sm font-semibold text-accent transition-all hover:bg-accent/20 active:scale-[0.98]", collapsed && "justify-center px-0")}
          >
            <Sparkles size={16} />
            {!collapsed && "Run 2-min demo"}
          </button>
          <button type="button" onClick={() => setCollapsed((c) => !c)} className="flex w-full items-center justify-center gap-1 py-1 text-[11px] text-fg-muted hover:text-fg" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
            {collapsed ? <ChevronRight size={14} /> : (
              <>
                <ChevronLeft size={14} /> Collapse
              </>
            )}
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 pb-28 pt-4 md:px-6 lg:pb-6">
          <AnimatePresence mode="wait">
            <motion.div key={page} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.22, ease: "easeOut" }}>
              <ErrorBoundary compact label="This page">
                {renderPage(page)}
              </ErrorBoundary>
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
      <BottomNav page={page} />
    </div>
  );
}
