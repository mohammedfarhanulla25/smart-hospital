import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RotateCcw, Trash2 } from "lucide-react";
import { useHospitalStore } from "@/store/useHospitalStore";

interface Props {
  children: ReactNode;
  label?: string;
  compact?: boolean;
}
interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("[PulseQ]", error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    const retry = () => this.setState({ error: null });
    const reset = () => {
      try {
        localStorage.removeItem("pulseq.hospital.v1");
      } catch {
        /* ignore */
      }
      window.location.reload();
    };
    if (this.props.compact) {
      return (
        <div className="glass flex h-full min-h-[200px] flex-col items-center justify-center gap-3 rounded-2xl p-6 text-center">
          <AlertTriangle className="text-l2" />
          <p className="text-sm text-fg">{this.props.label ?? "This panel"} could not be rendered.</p>
          <button type="button" onClick={retry} className="rounded-lg border border-accent/50 px-3 py-1.5 text-xs text-accent hover:bg-accent/10">
            Try again
          </button>
        </div>
      );
    }
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-6 text-[var(--fg)]">
        <div className="glass w-full max-w-md rounded-2xl p-6 text-center">
          <AlertTriangle className="mx-auto text-l2" size={32} />
          <h1 className="mt-3 text-lg font-semibold">Something went wrong</h1>
          <p className="mt-1 text-sm text-[var(--fg-muted)]">{this.state.error.message}</p>
          <div className="mt-5 flex justify-center gap-2">
            <button type="button" onClick={retry} className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[#04121c]">
              <RotateCcw size={14} /> Try again
            </button>
            <button type="button" onClick={reset} className="inline-flex items-center gap-2 rounded-xl border border-[var(--line)] px-4 py-2 text-sm">
              <Trash2 size={14} /> Reset saved data
            </button>
          </div>
        </div>
      </div>
    );
  }
}

/** Re-throws render errors of the 3D scenes so the boundary can show a compact fallback. */
export function useSceneError(error: unknown) {
  void useHospitalStore;
  if (error) throw error;
}
