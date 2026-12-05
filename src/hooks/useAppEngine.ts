import { useEffect } from "react";
import { useHospitalStore } from "@/store/useHospitalStore";
import { unlockAudio } from "@/lib/sound";

/** Drives the simulation clock: every 250 ms of real time become 250 × speed ms of simulation time. */
export function useSimulationEngine(): void {
  const tick = useHospitalStore((s) => s.tick);
  useEffect(() => {
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      tick(now - last);
      last = now;
    }, 250);
    return () => window.clearInterval(id);
  }, [tick]);
}

/** Applies theme / reduced-motion attributes, unlocks audio on the first gesture, registers the service worker. */
export function useAppEffects(): void {
  const theme = useHospitalStore((s) => s.settings.theme);
  const reduced = useHospitalStore((s) => s.settings.reducedMotion);
  const hydrated = useHospitalStore((s) => s.hydrated);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "light" ? "#eef3fa" : "#060b16");
  }, [theme]);

  useEffect(() => {
    const media = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    document.documentElement.dataset.reducedMotion = String(reduced || media);
  }, [reduced]);

  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  useEffect(() => {
    if (!hydrated) {
      // Safety net: if persistence never resolves, show the (already seeded) initial state.
      const t = window.setTimeout(() => useHospitalStore.setState({ hydrated: true }), 400);
      return () => window.clearTimeout(t);
    }
  }, [hydrated]);

  useEffect(() => {
    if ("serviceWorker" in navigator && location.protocol === "https:") {
      navigator.serviceWorker.register("./sw.js").catch(() => undefined);
    }
  }, []);
}
