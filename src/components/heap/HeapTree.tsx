import { useMemo } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { Patient } from "@/lib/types";
import { ESI } from "@/lib/esi";
import { initials } from "@/lib/format";
import { cn } from "@/utils/cn";

export interface TreeHighlight {
  i: number;
  j: number;
  kind: string;
}

function layout(index: number, depth: number) {
  const d = Math.floor(Math.log2(index + 1));
  const k = index + 1 - 2 ** d;
  return { x: ((k + 0.5) / 2 ** d) * 100, y: ((d + 0.5) / depth) * 100, d };
}

export function HeapTree({ order, patients, highlight, onPick, className }: { order: string[]; patients: Record<string, Patient>; highlight: TreeHighlight | null; onPick?: (id: string) => void; className?: string }) {
  const n = order.length;
  const depth = Math.max(3, n ? Math.floor(Math.log2(n)) + 1 : 3);
  const size = depth >= 5 ? 36 : depth === 4 ? 48 : 60;
  const positions = useMemo(() => order.map((_, i) => layout(i, depth)), [order, depth]);

  return (
    <div className={cn("relative w-full", className)} style={{ height: depth >= 5 ? 460 : 400 }}>
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        {order.map((_, i) => {
          if (i === 0) return null;
          const p = (i - 1) >> 1;
          const a = positions[p];
          const b = positions[i];
          const hot = highlight && ((highlight.i === i && highlight.j === p) || (highlight.j === i && highlight.i === p));
          return (
            <motion.line
              key={`e${i}`}
              initial={false}
              animate={{ x1: a.x, y1: a.y, x2: b.x, y2: b.y }}
              transition={{ type: "spring", stiffness: 300, damping: 28 }}
              stroke={hot ? "var(--accent)" : "var(--line)"}
              strokeWidth={hot ? 3 : 1.5}
              vectorEffect="non-scaling-stroke"
              style={{ opacity: hot ? 1 : 0.9 }}
            />
          );
        })}
      </svg>
      <AnimatePresence>
        {order.map((id, i) => {
          const p = patients[id];
          const pos = positions[i];
          const level = p?.effectiveLevel ?? p?.triageLevel ?? 3;
          const color = ESI[level].color;
          const isI = highlight?.i === i;
          const isJ = highlight?.j === i;
          const name = p?.name ?? id;
          return (
            <motion.button
              key={id}
              type="button"
              title={p ? `${name} · L${level} · index ${i}` : id}
              onClick={() => onPick?.(id)}
              initial={{ opacity: 0, scale: 0.4 }}
              animate={{ left: `${pos.x}%`, top: `${pos.y}%`, opacity: 1, scale: isI ? 1.15 : 1 }}
              exit={{ opacity: 0, scale: 0.3 }}
              transition={{ type: "spring", stiffness: 300, damping: 26 }}
              className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-full border-2 font-mono text-[11px] font-bold text-white"
              style={{
                width: size,
                height: size,
                background: `radial-gradient(circle at 35% 30%, color-mix(in oklab, ${color} 70%, white 30%), ${color})`,
                borderColor: isI ? "var(--accent)" : isJ ? "var(--fg)" : color,
                boxShadow: isI ? `0 0 0 4px color-mix(in oklab, var(--accent) 35%, transparent), 0 0 22px var(--accent)` : isJ ? `0 0 0 4px color-mix(in oklab, var(--fg) 30%, transparent)` : `0 0 16px -4px ${color}`,
                zIndex: isI ? 3 : isJ ? 2 : 1,
              }}
            >
              {p ? initials(name) : "?"}
              <span className="absolute -bottom-4 text-[9px] font-medium text-fg-muted">i={i}</span>
            </motion.button>
          );
        })}
      </AnimatePresence>
      {n === 0 && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="absolute inset-0 flex items-center justify-center">
          <p className="glass rounded-xl px-4 py-3 text-sm text-fg-muted">The heap is empty — insert a patient to see bubble-up.</p>
        </motion.div>
      )}
    </div>
  );
}
