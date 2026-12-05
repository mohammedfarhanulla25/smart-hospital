import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";
import { cn } from "@/utils/cn";
import { ESI } from "@/lib/esi";
import type { TriageLevel } from "@/lib/types";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "outline";
type Size = "sm" | "md" | "lg";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-accent text-[#04121c] font-semibold shadow-[0_0_24px_-6px_var(--accent)] hover:brightness-110",
  secondary: "bg-surface-2 text-fg border border-line hover:border-accent/50",
  ghost: "text-fg-muted hover:text-fg hover:bg-fg/5",
  danger: "bg-l1/15 text-l1 border border-l1/30 hover:bg-l1/25",
  outline: "border border-accent/50 text-accent hover:bg-accent/10",
};
const SIZES: Record<Size, string> = {
  sm: "h-8 px-3 text-xs gap-1.5 rounded-lg",
  md: "h-10 px-4 text-sm gap-2 rounded-xl",
  lg: "h-12 px-6 text-base gap-2 rounded-2xl",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: ReactNode;
}

export function Button({ variant = "primary", size = "md", icon, className, children, type = "button", ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex items-center justify-center whitespace-nowrap font-medium transition-all duration-150 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40 select-none",
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}

export function IconButton({
  label,
  className,
  children,
  active,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface text-fg-muted transition-all duration-150 hover:border-accent/40 hover:text-fg active:scale-95",
        active && "border-accent/50 bg-accent/10 text-accent",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function LevelBadge({ level, size = "md", className, effective }: { level: TriageLevel; size?: "sm" | "md" | "lg"; className?: string; effective?: boolean }) {
  const meta = ESI[level];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-mono font-semibold tracking-wide",
        size === "sm" ? "px-1.5 py-0.5 text-[10px]" : size === "lg" ? "px-3 py-1 text-sm" : "px-2 py-0.5 text-[11px]",
        className,
      )}
      style={{
        color: meta.color,
        background: `color-mix(in oklab, ${meta.color} 16%, transparent)`,
        boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${meta.color} 40%, transparent)`,
      }}
      title={`${effective ? "Effective" : "ESI"} Level ${level} · ${meta.name}`}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: meta.color }} />
      {meta.short} {meta.name}
    </span>
  );
}

export function ComplexityBadge({ label = "O(log n)", className, title }: { label?: string; className?: string; title?: string }) {
  return (
    <span className={cn("inline-flex items-center rounded-md border border-accent/30 bg-accent/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-accent", className)} title={title ?? "Time complexity of this operation"}>
      {label}
    </span>
  );
}

export function Panel({
  title,
  subtitle,
  actions,
  children,
  className,
  bodyClassName,
  glow,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  className?: string;
  bodyClassName?: string;
  glow?: boolean;
}) {
  return (
    <section
      className={cn("glass flex min-w-0 flex-col rounded-2xl", className)}
      style={glow ? { boxShadow: "0 0 0 1px color-mix(in oklab, var(--accent) 25%, transparent), 0 0 40px -12px var(--accent)" } : undefined}
    >
      {(title || actions) && (
        <header className="flex items-start justify-between gap-3 px-4 pb-2 pt-4">
          <div className="min-w-0">
            {title && <h3 className="truncate text-sm font-semibold text-fg">{title}</h3>}
            {subtitle && <p className="mt-0.5 text-xs text-fg-muted">{subtitle}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cn("min-h-0 flex-1 px-4 pb-4", bodyClassName)}>{children}</div>
    </section>
  );
}

export function Toggle({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; hint?: ReactNode; disabled?: boolean }) {
  return (
    <label className={cn("flex cursor-pointer items-center justify-between gap-4", disabled && "cursor-not-allowed opacity-50")}>
      {(label || hint) && (
        <span className="min-w-0">
          {label && <span className="block text-sm font-medium text-fg">{label}</span>}
          {hint && <span className="block text-xs text-fg-muted">{hint}</span>}
        </span>
      )}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative h-6 w-11 shrink-0 rounded-full border transition-colors duration-200",
          checked ? "border-accent/60 bg-accent/80" : "border-line bg-fg/10",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 h-[18px] w-[18px] rounded-full bg-fg shadow transition-all duration-200",
            checked ? "left-[22px]" : "left-0.5",
          )}
          style={checked ? { background: "var(--bg)", boxShadow: "0 0 10px var(--accent)" } : undefined}
        />
      </button>
    </label>
  );
}

export function Segmented<T extends string | number>({ options, value, onChange, size = "md", className }: { options: { value: T; label: ReactNode; title?: string }[]; value: T; onChange: (v: T) => void; size?: "sm" | "md"; className?: string }) {
  return (
    <div className={cn("inline-flex items-center gap-0.5 rounded-xl border border-line bg-surface-2 p-0.5", className)} role="tablist">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="tab"
            aria-selected={active}
            title={o.title}
            onClick={() => onChange(o.value)}
            className={cn(
              "rounded-[10px] font-medium transition-all duration-150",
              size === "sm" ? "px-2 py-1 text-[11px]" : "px-3 py-1.5 text-xs",
              active ? "bg-accent text-[#04121c] shadow-[0_0_14px_-4px_var(--accent)]" : "text-fg-muted hover:text-fg",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Slider({ min, max, step = 1, value, onChange, label, format, className }: { min: number; max: number; step?: number; value: number; onChange: (v: number) => void; label?: ReactNode; format?: (v: number) => string; className?: string }) {
  const fill = ((value - min) / (max - min)) * 100;
  return (
    <div className={cn("space-y-1.5", className)}>
      {label && (
        <div className="flex items-center justify-between text-xs">
          <span className="text-fg-muted">{label}</span>
          <span className="font-mono text-fg tabular-nums">{format ? format(value) : value}</span>
        </div>
      )}
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full"
        style={{ ["--fill" as string]: `${fill}%` }}
        aria-label={typeof label === "string" ? label : undefined}
      />
    </div>
  );
}

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-10 w-full rounded-xl border border-line bg-surface-2 px-3 text-sm text-fg placeholder:text-fg-muted/60 transition-colors focus:border-accent/60 focus:outline-none",
        className,
      )}
      {...rest}
    />
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("anim-shimmer rounded-lg bg-fg/5", className)} aria-hidden />;
}

export function EmptyState({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center">
      {icon && <div className="mb-1 flex h-12 w-12 items-center justify-center rounded-2xl border border-line bg-surface-2 text-accent">{icon}</div>}
      <p className="text-sm font-semibold text-fg">{title}</p>
      {text && <p className="max-w-xs text-xs text-fg-muted">{text}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded-md border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-fg-muted">{children}</kbd>;
}

export function Chip({ active, onClick, children, color, className, title }: { active?: boolean; onClick?: () => void; children: ReactNode; color?: string; className?: string; title?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={cn(
        "inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-[11px] font-medium transition-all duration-150 active:scale-95",
        active ? "border-accent/60 bg-accent/15 text-fg" : "border-line bg-surface-2 text-fg-muted hover:border-accent/30 hover:text-fg",
        className,
      )}
      style={active && color ? { borderColor: `${color}99`, background: `color-mix(in oklab, ${color} 18%, transparent)`, color } : undefined}
    >
      {children}
    </button>
  );
}

export function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("text-[10px] font-semibold uppercase tracking-[0.14em] text-fg-muted", className)}>{children}</p>;
}
