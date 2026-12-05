import { useEffect, useRef, useState, type ReactNode, type PointerEvent } from "react";
import { animate, motion, useMotionValue, useSpring } from "framer-motion";
import { cn } from "@/utils/cn";
import { clamp } from "@/lib/format";
import { useHospitalStore } from "@/store/useHospitalStore";

/** True when the user asked for reduced motion (setting or OS preference). */
export function useReducedMotion(): boolean {
  const setting = useHospitalStore((s) => s.settings.reducedMotion);
  const [media, setMedia] = useState(() => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    const on = () => setMedia(mq.matches);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  return Boolean(setting || media);
}

export function AnimatedNumber({ value, format = (n: number) => Math.round(n).toString(), className, duration = 0.8 }: { value: number; format?: (n: number) => string; className?: string; duration?: number }) {
  const [display, setDisplay] = useState(() => format(value));
  const prev = useRef(value);
  useEffect(() => {
    const from = prev.current;
    prev.current = value;
    if (from === value) return;
    const controls = animate(from, value, {
      duration,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => setDisplay(format(v)),
    });
    return () => controls.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return <span className={cn("tabular-nums", className)}>{display}</span>;
}

export function TiltCard({ children, className, max = 5, disabled }: { children: ReactNode; className?: string; max?: number; disabled?: boolean }) {
  const rx = useMotionValue(0);
  const ry = useMotionValue(0);
  const srx = useSpring(rx, { stiffness: 260, damping: 22 });
  const sry = useSpring(ry, { stiffness: 260, damping: 22 });
  const ref = useRef<HTMLDivElement>(null);

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (disabled || e.pointerType !== "mouse" || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    rx.set(-py * max * 2);
    ry.set(px * max * 2);
  };
  const reset = () => {
    rx.set(0);
    ry.set(0);
  };
  return (
    <motion.div
      ref={ref}
      onPointerMove={onMove}
      onPointerLeave={reset}
      style={{ rotateX: srx, rotateY: sry, transformPerspective: 1000, transformStyle: "preserve-3d" }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function ProgressRing({ value, size = 64, stroke = 6, color = "var(--accent)", children, className, track = "var(--line)" }: { value: number; size?: number; stroke?: number; color?: string; children?: ReactNode; className?: string; track?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = clamp(value, 0, 1);
  return (
    <div className={cn("relative inline-flex shrink-0 items-center justify-center", className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          animate={{ strokeDashoffset: c * (1 - v) }}
          transition={{ type: "spring", stiffness: 50, damping: 18 }}
          style={{ filter: `drop-shadow(0 0 5px ${color})` }}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">{children}</div>
    </div>
  );
}

/** Slim horizontal progress bar used on queue cards (SLA budget). */
export function Bar({ value, color = "var(--accent)", className }: { value: number; color?: string; className?: string }) {
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-fg/10", className)}>
      <motion.div className="h-full rounded-full" style={{ background: color, boxShadow: `0 0 8px ${color}` }} animate={{ width: `${clamp(value, 0, 1) * 100}%` }} transition={{ type: "spring", stiffness: 80, damping: 20 }} />
    </div>
  );
}
