import type { AlertKind } from "./types";

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  try {
    if (typeof window === "undefined") return null;
    if (!ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, duration: number, type: OscillatorType = "sine", gain = 0.06, delay = 0): void {
  const ac = audio();
  if (!ac || ac.state !== "running") return;
  try {
    const t0 = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(g).connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.03);
  } catch {
    /* audio is best-effort */
  }
}

/** Call from a user gesture so the browser allows audio. */
export function unlockAudio(): void {
  audio();
}

export function playPop(): void {
  tone(740, 0.09, "sine", 0.05);
  tone(988, 0.1, "sine", 0.035, 0.06);
}

export function playChime(): void {
  tone(659, 0.14, "sine", 0.05);
  tone(988, 0.22, "sine", 0.045, 0.1);
}

export function playWarning(): void {
  tone(523, 0.14, "triangle", 0.06);
  tone(523, 0.14, "triangle", 0.06, 0.22);
}

export function playAlarm(): void {
  for (let k = 0; k < 3; k++) {
    tone(880, 0.12, "square", 0.035, k * 0.32);
    tone(1174, 0.12, "square", 0.035, k * 0.32 + 0.16);
  }
}

export function playAlertSound(kind: AlertKind): void {
  switch (kind) {
    case "critical":
      playAlarm();
      break;
    case "breach":
      playWarning();
      break;
    case "starvation":
      playChime();
      break;
    case "bay-free":
      tone(523, 0.1, "sine", 0.035);
      tone(784, 0.12, "sine", 0.03, 0.08);
      break;
    default:
      playPop();
  }
}
