import { Suspense, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useReducedMotion } from "@/components/ui/motion";
import { cn } from "@/utils/cn";
import { useHospitalStore } from "@/store/useHospitalStore";

const ACCENT = "#22d3ee";
const CRITICAL = "#fb3b5c";

function Particles({ count, critical, reduced, light }: { count: number; critical: boolean; reduced: boolean; light: boolean }) {
  const ref = useRef<THREE.Points>(null);
  const { positions, baseX, speeds, offsets } = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const baseX = new Float32Array(count);
    const speeds = new Float32Array(count);
    const offsets = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      baseX[i] = (Math.random() - 0.5) * 46;
      positions[i * 3] = baseX[i];
      positions[i * 3 + 1] = (Math.random() - 0.5) * 26;
      positions[i * 3 + 2] = -8 + Math.random() * 14;
      speeds[i] = 0.12 + Math.random() * 0.4;
      offsets[i] = Math.random() * Math.PI * 2;
    }
    return { positions, baseX, speeds, offsets };
  }, [count]);
  const color = useRef(new THREE.Color(light ? "#0e7490" : ACCENT));
  const target = useMemo(() => new THREE.Color(critical ? (light ? "#be123c" : CRITICAL) : light ? "#0e7490" : ACCENT), [critical, light]);

  useFrame((state, delta) => {
    if (reduced || !ref.current) return;
    const dt = Math.min(delta, 0.05);
    const pos = ref.current.geometry.attributes.position as THREE.BufferAttribute;
    const t = state.clock.elapsedTime;
    const boost = critical ? 2.2 : 1;
    for (let i = 0; i < count; i++) {
      let y = pos.getY(i) + speeds[i] * dt * boost;
      if (y > 13) y = -13;
      pos.setY(i, y);
      pos.setX(i, baseX[i] + Math.sin(t * 0.25 + offsets[i]) * 0.7);
    }
    pos.needsUpdate = true;
    const mat = ref.current.material as THREE.PointsMaterial;
    color.current.lerp(target, 0.015);
    mat.color.copy(color.current);
    mat.opacity = critical ? 0.9 : light ? 0.45 : 0.7;
  });

  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial size={0.16} color={light ? "#0e7490" : ACCENT} transparent opacity={light ? 0.45 : 0.7} sizeAttenuation depthWrite={false} blending={light ? THREE.NormalBlending : THREE.AdditiveBlending} />
    </points>
  );
}

const ECG_PATH = (() => {
  let d = "";
  for (let i = 0; i < 7; i++) {
    const x = i * 200;
    d += `M${x},40 L${x + 60},40 L${x + 72},36 L${x + 84},44 L${x + 96},40 L${x + 106},10 L${x + 118},70 L${x + 130},40 L${x + 200},40 `;
  }
  return d;
})();

export function Backdrop({ critical }: { critical: boolean }) {
  const reduced = useReducedMotion();
  const theme = useHospitalStore((s) => s.settings.theme);
  const count = useMemo(() => (typeof window !== "undefined" && window.innerWidth < 768 ? 350 : 900), []);
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden>
      <div className="absolute inset-0" style={{ background: "var(--bg)" }} />
      <div
        className="anim-aurora absolute -left-1/4 -top-1/3 h-[80vh] w-[90vw] rounded-full opacity-60 blur-3xl"
        style={{ background: `radial-gradient(closest-side, ${critical ? "rgba(251,59,92,0.22)" : "color-mix(in oklab, var(--accent) 20%, transparent)"}, transparent)`, transition: "background 1.2s ease" }}
      />
      <div
        className="anim-aurora absolute -right-1/4 bottom-0 h-[70vh] w-[80vw] rounded-full opacity-50 blur-3xl"
        style={{ background: `radial-gradient(closest-side, ${critical ? "rgba(251,146,60,0.16)" : "color-mix(in oklab, var(--accent-2) 16%, transparent)"}, transparent)`, animationDelay: "-12s", transition: "background 1.2s ease" }}
      />
      <Canvas dpr={[1, 1.5]} camera={{ position: [0, 0, 14], fov: 60 }} gl={{ antialias: false, alpha: true, powerPreference: "high-performance" }} frameloop={reduced ? "demand" : "always"} style={{ position: "absolute", inset: 0 }}>
        <Suspense fallback={null}>
          <Particles count={count} critical={critical} reduced={reduced} light={theme === "light"} />
        </Suspense>
      </Canvas>
      <svg className={cn("absolute bottom-0 left-0 h-20 w-full", theme === "light" ? "opacity-30" : "opacity-40")} viewBox="0 0 1400 80" preserveAspectRatio="none">
        <path d={ECG_PATH} fill="none" stroke={critical ? CRITICAL : ACCENT} strokeWidth="2" className="anim-ecg" style={{ filter: `drop-shadow(0 0 6px ${critical ? CRITICAL : ACCENT})`, transition: "stroke 1s ease" }} />
      </svg>
      <div className="absolute inset-0" style={{ background: "radial-gradient(ellipse at 50% 30%, transparent 40%, color-mix(in oklab, var(--bg) 85%, transparent) 100%)" }} />
      <div className={cn("grain absolute inset-0", theme === "light" ? "opacity-[0.07] mix-blend-multiply" : "opacity-[0.06] mix-blend-overlay")} />
      <div className="absolute inset-0 transition-opacity duration-1000" style={{ opacity: critical ? 1 : 0, background: "radial-gradient(ellipse at 50% -10%, rgba(251,59,92,0.22), transparent 55%)" }} />
    </div>
  );
}

