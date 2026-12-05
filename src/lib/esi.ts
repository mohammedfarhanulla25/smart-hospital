import type { Lane, TriageLevel } from "./types";

export interface EsiLevelMeta {
  level: TriageLevel;
  name: string;
  short: string;
  color: string;
  slaMin: number;
  treatmentMin: number;
  description: string;
}

/** Emergency Severity Index – level metadata, SLA targets and mean treatment time. */
export const ESI: Record<TriageLevel, EsiLevelMeta> = {
  1: {
    level: 1,
    name: "Resuscitation",
    short: "L1",
    color: "#fb3b5c",
    slaMin: 1,
    treatmentMin: 3,
    description: "Immediate life-saving intervention required",
  },
  2: {
    level: 2,
    name: "Emergent",
    short: "L2",
    color: "#fb923c",
    slaMin: 10,
    treatmentMin: 4,
    description: "High-risk presentation — should not wait",
  },
  3: {
    level: 3,
    name: "Urgent",
    short: "L3",
    color: "#facc15",
    slaMin: 30,
    treatmentMin: 5,
    description: "Stable, but needs two or more resources",
  },
  4: {
    level: 4,
    name: "Less Urgent",
    short: "L4",
    color: "#34d399",
    slaMin: 60,
    treatmentMin: 4,
    description: "Needs one resource; can wait safely",
  },
  5: {
    level: 5,
    name: "Non-Urgent",
    short: "L5",
    color: "#60a5fa",
    slaMin: 120,
    treatmentMin: 3,
    description: "No clinical resources needed",
  },
};

export const LEVELS: TriageLevel[] = [1, 2, 3, 4, 5];

export const LANE_META: Record<Lane, { label: string; color: string }> = {
  general: { label: "General", color: "#8fa3c2" },
  pediatric: { label: "Pediatric", color: "#f472b6" },
  trauma: { label: "Trauma", color: "#fbbf24" },
  cardiac: { label: "Cardiac", color: "#fb3b5c" },
};

export const ACCENT = "#22d3ee";
export const ACCENT_2 = "#2dd4bf";

export function slaMs(level: TriageLevel): number {
  return ESI[level].slaMin * 60_000;
}
