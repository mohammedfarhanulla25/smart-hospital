import type { LucideIcon } from "lucide-react";
import { BarChart3, Building2, LayoutDashboard, ListTree, ScrollText, Settings } from "lucide-react";
import type { Page } from "@/lib/types";

export const NAV: { id: Page; label: string; icon: LucideIcon; blurb: string }[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, blurb: "Intake · priority queue · bays" },
  { id: "floor", label: "3D Floor", icon: Building2, blurb: "Patients walking entrance → triage → bay" },
  { id: "heap", label: "Heap", icon: ListTree, blurb: "Step-by-step binary min-heap" },
  { id: "analytics", label: "Analytics", icon: BarChart3, blurb: "Waits, throughput, PQ vs FIFO" },
  { id: "audit", label: "Audit Log", icon: ScrollText, blurb: "Every event, filterable and exportable" },
  { id: "settings", label: "Settings", icon: Settings, blurb: "Theme, bays, aging, sound, motion" },
];
