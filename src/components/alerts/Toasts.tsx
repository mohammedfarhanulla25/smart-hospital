import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, BedDouble, Bell, Info, Siren, ShieldCheck, X, CheckCheck } from "lucide-react";
import type { Alert, AlertKind } from "@/lib/types";
import { useHospitalStore } from "@/store/useHospitalStore";
import { fmtClock } from "@/lib/format";
import { cn } from "@/utils/cn";

export const ALERT_KIND: Record<AlertKind, { color: string; icon: typeof Info }> = {
  critical: { color: "var(--l1)", icon: Siren },
  breach: { color: "var(--l2)", icon: AlertTriangle },
  starvation: { color: "var(--accent-2)", icon: ShieldCheck },
  "bay-free": { color: "var(--accent)", icon: BedDouble },
  info: { color: "var(--l5)", icon: Info },
};

function Toast({ alert, onClose, onOpen }: { alert: Alert; onClose: () => void; onOpen?: () => void }) {
  const k = ALERT_KIND[alert.kind];
  const Icon = k.icon;
  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: 48, scale: 0.95 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 48, scale: 0.95 }}
      transition={{ type: "spring", stiffness: 380, damping: 28 }}
      className={cn("glass-strong pointer-events-auto relative overflow-hidden rounded-xl p-3 pr-9", alert.kind === "critical" && "anim-pulse-glow")}
      style={{ borderLeft: `3px solid ${k.color}` }}
      role="status"
    >
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg" style={{ background: `color-mix(in oklab, ${k.color} 18%, transparent)`, color: k.color }}>
          <Icon size={15} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-[13px] font-semibold text-fg">{alert.title}</p>
            <span className="ml-auto shrink-0 font-mono text-[10px] text-fg-muted">{fmtClock(alert.t)}</span>
          </div>
          <p className="mt-0.5 text-xs leading-snug text-fg-muted">{alert.message}</p>
          {onOpen && (
            <button type="button" onClick={onOpen} className="mt-1.5 text-[11px] font-medium text-accent hover:underline">
              Open patient →
            </button>
          )}
        </div>
      </div>
      <button type="button" onClick={onClose} aria-label="Dismiss" className="absolute right-2 top-2 rounded-md p-1 text-fg-muted hover:bg-fg/10 hover:text-fg">
        <X size={14} />
      </button>
    </motion.div>
  );
}

export function Toasts() {
  const alerts = useHospitalStore((s) => s.alerts);
  const selectPatient = useHospitalStore((s) => s.selectPatient);
  const [visible, setVisible] = useState<Alert[]>([]);
  const seen = useRef<Set<string>>(new Set(alerts.map((a) => a.id)));
  const timers = useRef<number[]>([]);

  useEffect(() => {
    if (alerts.length === 0) {
      seen.current.clear();
      setVisible([]);
      return;
    }
    const fresh = alerts.filter((a) => !seen.current.has(a.id)).slice(0, 4);
    if (!fresh.length) return;
    fresh.forEach((a) => seen.current.add(a.id));
    setVisible((v) => [...fresh.slice().reverse(), ...v].slice(0, 4));
    fresh.forEach((a) => {
      const id = window.setTimeout(() => setVisible((v) => v.filter((x) => x.id !== a.id)), a.kind === "critical" ? 8000 : 5500);
      timers.current.push(id);
    });
  }, [alerts]);

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  return (
    <div className="pointer-events-none fixed right-4 top-[72px] z-[70] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2 md:top-[76px]">
      <AnimatePresence initial={false}>
        {visible.map((a) => (
          <Toast key={a.id} alert={a} onClose={() => setVisible((v) => v.filter((x) => x.id !== a.id))} onOpen={a.patientId ? () => selectPatient(a.patientId ?? null) : undefined} />
        ))}
      </AnimatePresence>
    </div>
  );
}

export function NotificationCenter() {
  const alerts = useHospitalStore((s) => s.alerts);
  const lastRead = useHospitalStore((s) => s.lastAlertReadAt);
  const markRead = useHospitalStore((s) => s.markAlertsRead);
  const selectPatient = useHospitalStore((s) => s.selectPatient);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const unread = alerts.filter((a) => a.t > lastRead).length;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-label={`Notifications (${unread} unread)`}
        onClick={() => {
          setOpen((o) => !o);
          if (!open) markRead();
        }}
        className={cn("relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface text-fg-muted transition-all hover:border-accent/40 hover:text-fg active:scale-95", unread > 0 && "text-accent")}
      >
        <Bell size={16} />
        {unread > 0 && <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-l1 px-1 font-mono text-[9px] font-bold text-white">{unread > 99 ? "99+" : unread}</span>}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.18 }}
            className="glass-strong absolute right-0 top-11 z-[80] w-[min(380px,calc(100vw-2rem))] overflow-hidden rounded-2xl"
          >
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <p className="text-sm font-semibold">Notifications</p>
              <button type="button" onClick={markRead} className="inline-flex items-center gap-1 text-[11px] text-fg-muted hover:text-accent">
                <CheckCheck size={13} /> Mark all read
              </button>
            </div>
            <ul className="max-h-[60vh] divide-y divide-[var(--line)] overflow-y-auto">
              {alerts.length === 0 && <li className="px-4 py-8 text-center text-xs text-fg-muted">No alerts yet. Critical arrivals, SLA breaches, aging and freed bays show up here.</li>}
              {alerts.slice(0, 40).map((a) => {
                const k = ALERT_KIND[a.kind];
                const Icon = k.icon;
                return (
                  <li key={a.id}>
                    <button
                      type="button"
                      onClick={() => {
                        if (a.patientId) selectPatient(a.patientId);
                        setOpen(false);
                      }}
                      className={cn("flex w-full items-start gap-3 px-4 py-2.5 text-left transition-colors hover:bg-fg/5", a.t > lastRead && "bg-accent/5")}
                    >
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg" style={{ background: `color-mix(in oklab, ${k.color} 18%, transparent)`, color: k.color }}>
                        <Icon size={14} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-[13px] font-semibold text-fg">{a.title}</span>
                          <span className="ml-auto shrink-0 font-mono text-[10px] text-fg-muted">{fmtClock(a.t)}</span>
                        </span>
                        <span className="block text-xs leading-snug text-fg-muted">{a.message}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
