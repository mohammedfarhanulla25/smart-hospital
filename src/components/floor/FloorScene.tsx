import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Grid, Html, Line, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { Bay, Patient } from "@/lib/types";
import { ESI } from "@/lib/esi";
import { fmtDuration, initials } from "@/lib/format";

const MAX = 96;
const ENTRANCE = { x: -13.6, z: 6.5 };
const TRIAGE_SPOT = { x: -6.3, z: 1.6 };
const EXIT = { x: 14.2, z: 6.5 };
const SEATS: { x: number; z: number }[] = (() => {
  const s: { x: number; z: number }[] = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) s.push({ x: -4 + c * 2, z: 3.5 + r * 2 });
  for (let i = 0; i < 9; i++) s.push({ x: -4 + i, z: 9.8 });
  return s;
})();
const lineSpot = (k: number) => ({ x: -13.4, z: 4.4 - k * 1.25 });
const bayX = (i: number, n: number) => (n <= 1 ? 0 : -9 + (i * 18) / (n - 1));

interface Vis {
  x: number;
  z: number;
  path: { x: number; z: number }[];
  gone: boolean;
  lastStatus: string | null;
}
interface Snapshot {
  arrivalIds: string[];
  waitingIds: string[];
  triageId: string | null;
  bays: Bay[];
  patients: Record<string, Patient>;
  clock: number;
  leaving: string[];
}

function Scene({ snap, selectedId, onSelect }: { snap: Snapshot; selectedId: string | null; onSelect: (id: string | null) => void }) {
  const core = useRef<THREE.InstancedMesh>(null);
  const glow = useRef<THREE.InstancedMesh>(null);
  const controls = useRef<any>(null);
  const label = useRef<THREE.Group>(null);
  const vis = useRef<Map<string, Vis>>(new Map());
  const seats = useRef<Map<number, string>>(new Map());
  const order = useRef<string[]>([]);
  const snapRef = useRef(snap);
  snapRef.current = snap;
  const [hover, setHover] = useState<string | null>(null);
  const fly = useRef<{ target: THREE.Vector3; t: number } | null>(null);
  const { camera } = useThree();
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);
  const tmp = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    document.body.style.cursor = hover ? "pointer" : "";
    return () => {
      document.body.style.cursor = "";
    };
  }, [hover]);

  useEffect(() => {
    if (!selectedId) return;
    const v = vis.current.get(selectedId);
    if (v) fly.current = { target: new THREE.Vector3(v.x, 0.4, v.z), t: 0 };
  }, [selectedId]);

  useFrame((state, delta) => {
    const s = snapRef.current;
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const ids = new Set<string>();
    for (const id of s.arrivalIds) ids.add(id);
    for (const id of s.waitingIds) ids.add(id);
    if (s.triageId) ids.add(s.triageId);
    for (const b of s.bays) if (b.patientId) ids.add(b.patientId);
    for (const id of s.leaving) ids.add(id);
    const waitingSet = new Set(s.waitingIds);
    for (const [seat, pid] of seats.current) if (!waitingSet.has(pid)) seats.current.delete(seat);

    const rendered: string[] = [];
    let k = 0;
    for (const id of ids) {
      const p = s.patients[id];
      if (!p) continue;
      let v = vis.current.get(id);
      if (!v) {
        v = { x: ENTRANCE.x, z: ENTRANCE.z, path: [], gone: false, lastStatus: null };
        vis.current.set(id, v);
      }
      if (v.lastStatus !== p.status) {
        v.lastStatus = p.status;
        v.gone = false;
        v.path = [];
        if (p.status === "arriving") v.path = [lineSpot(Math.max(0, s.arrivalIds.indexOf(id)))];
        else if (p.status === "triage") v.path = [TRIAGE_SPOT];
        else if (p.status === "waiting") {
          let seat = 0;
          while (seat < SEATS.length - 1 && seats.current.has(seat)) seat++;
          seats.current.set(seat, id);
          v.path = [SEATS[seat]];
        } else if (p.status === "in-treatment") {
          const bi = s.bays.findIndex((b) => b.patientId === id);
          const bx = bayX(bi < 0 ? 0 : bi, s.bays.length);
          v.path = [
            { x: bx, z: -2.2 },
            { x: bx, z: -5.4 },
          ];
        } else {
          v.path = [
            { x: 10, z: -2 },
            { x: 12, z: 3 },
            EXIT,
          ];
        }
      }
      if (p.status === "arriving") {
        const spot = lineSpot(Math.max(0, s.arrivalIds.indexOf(id)));
        const last = v.path[v.path.length - 1];
        if (!last || last.x !== spot.x || last.z !== spot.z) v.path = [spot];
      }
      const target = v.path[0];
      if (target) {
        const dx = target.x - v.x;
        const dz = target.z - v.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.08) {
          v.x = target.x;
          v.z = target.z;
          v.path.shift();
        } else {
          const step = Math.min(dist, 3.6 * dt);
          v.x += (dx / dist) * step;
          v.z += (dz / dist) * step;
        }
      }
      if ((p.status === "discharged" || p.status === "cancelled") && v.path.length === 0) v.gone = true;
      if (v.gone || !core.current || !glow.current) continue;
      rendered.push(id);
      const lvl = p.status === "waiting" ? p.effectiveLevel : p.triageLevel;
      color.set(ESI[lvl].color);
      let sc = 1;
      if (p.triageLevel === 1) sc = 1 + 0.18 * Math.sin(t * 7);
      if (id === selectedId || id === hover) sc *= 1.18;
      dummy.position.set(v.x, 0.5, v.z);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      core.current.setMatrixAt(k, dummy.matrix);
      core.current.setColorAt(k, color);
      dummy.scale.setScalar(sc * 1.9);
      dummy.updateMatrix();
      glow.current.setMatrixAt(k, dummy.matrix);
      glow.current.setColorAt(k, color);
      k++;
    }
    if (core.current && glow.current) {
      for (let i = k; i < MAX; i++) {
        dummy.position.set(0, -20, 0);
        dummy.scale.setScalar(0.0001);
        dummy.updateMatrix();
        core.current.setMatrixAt(i, dummy.matrix);
        glow.current.setMatrixAt(i, dummy.matrix);
      }
      core.current.instanceMatrix.needsUpdate = true;
      glow.current.instanceMatrix.needsUpdate = true;
      if (core.current.instanceColor) core.current.instanceColor.needsUpdate = true;
      if (glow.current.instanceColor) glow.current.instanceColor.needsUpdate = true;
    }
    order.current = rendered;
    const lid = hover ?? selectedId;
    const lv = lid ? vis.current.get(lid) : undefined;
    if (label.current) {
      if (lv && !lv.gone) {
        label.current.visible = true;
        label.current.position.set(lv.x, 1.25, lv.z);
      } else label.current.visible = false;
    }
    const f = fly.current;
    if (f && controls.current) {
      f.t += dt;
      controls.current.target.lerp(f.target, 0.07);
      tmp.set(f.target.x + 5, f.target.y + 8, f.target.z + 6.5);
      camera.position.lerp(tmp, 0.07);
      if (f.t > 2.2) fly.current = null;
    }
  });

  const labelPatient = (hover ?? selectedId) ? snap.patients[(hover ?? selectedId) as string] : undefined;
  const pathPoints: [number, number, number][] = [
    [ENTRANCE.x, 0.03, ENTRANCE.z],
    [-11, 0.03, 3],
    [TRIAGE_SPOT.x, 0.03, TRIAGE_SPOT.z + 0.8],
    [-3, 0.03, 1.5],
    [0, 0.03, -2.5],
    [0, 0.03, -5],
    [8, 0.03, -2.5],
    [12, 0.03, 3],
    [EXIT.x, 0.03, EXIT.z],
  ];

  return (
    <group>
      <ambientLight intensity={0.75} />
      <hemisphereLight args={["#8fd7ff", "#0b1529", 0.5]} />
      <directionalLight position={[8, 18, 8]} intensity={1.3} />
      <pointLight position={[-8, 3, 0]} color="#22d3ee" intensity={6} distance={9} />
      <pointLight position={[0, 4, -7]} color="#2dd4bf" intensity={5} distance={14} />

      <mesh rotation-x={-Math.PI / 2} position={[0, 0, 0]}>
        <planeGeometry args={[32, 24]} />
        <meshStandardMaterial color="#0b1529" roughness={0.95} />
      </mesh>
      <Grid args={[32, 24]} cellSize={1} cellThickness={0.5} cellColor="#1a2b4a" sectionSize={4} sectionThickness={1} sectionColor="#24406b" fadeDistance={70} position={[0, 0.01, 0]} infiniteGrid={false} />

      {/* low walls */}
      <mesh position={[0, 0.6, -12]}>
        <boxGeometry args={[32, 1.2, 0.3]} />
        <meshStandardMaterial color="#13213d" roughness={0.6} transparent opacity={0.85} />
      </mesh>
      <mesh position={[-16, 0.6, -3]}>
        <boxGeometry args={[0.3, 1.2, 18]} />
        <meshStandardMaterial color="#13213d" roughness={0.6} transparent opacity={0.85} />
      </mesh>
      <mesh position={[16, 0.6, -3]}>
        <boxGeometry args={[0.3, 1.2, 18]} />
        <meshStandardMaterial color="#13213d" roughness={0.6} transparent opacity={0.85} />
      </mesh>
      {/* entrance / exit door frames */}
      {(
        [
          [-15.8, ENTRANCE.z, "#22d3ee"],
          [15.8, EXIT.z, "#34d399"],
        ] as [number, number, string][]
      ).map(([x, z, c], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position={[0, 1.1, -1.1]}>
            <boxGeometry args={[0.25, 2.2, 0.25]} />
            <meshStandardMaterial color={c} emissive={c} emissiveIntensity={1.2} />
          </mesh>
          <mesh position={[0, 1.1, 1.1]}>
            <boxGeometry args={[0.25, 2.2, 0.25]} />
            <meshStandardMaterial color={c} emissive={c} emissiveIntensity={1.2} />
          </mesh>
          <mesh position={[0, 2.2, 0]}>
            <boxGeometry args={[0.25, 0.2, 2.45]} />
            <meshStandardMaterial color={c} emissive={c} emissiveIntensity={1.2} />
          </mesh>
        </group>
      ))}

      {/* triage desk */}
      <group position={[-8, 0, 0]}>
        <mesh position={[0, 0.45, 0]}>
          <boxGeometry args={[2.6, 0.9, 1.1]} />
          <meshStandardMaterial color="#16305a" roughness={0.5} />
        </mesh>
        <mesh position={[0.6, 1.05, -0.1]}>
          <boxGeometry args={[0.7, 0.45, 0.05]} />
          <meshStandardMaterial color="#0a1324" emissive="#22d3ee" emissiveIntensity={0.5} />
        </mesh>
        <Html position={[0, 2.1, 0]} center zIndexRange={[10, 0]}>
          <div className="pointer-events-none whitespace-nowrap rounded-md border border-l3/40 bg-[#060b16]/80 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-widest text-l3">Triage</div>
        </Html>
      </group>

      {/* waiting chairs */}
      {SEATS.slice(0, 15).map((s, i) => (
        <mesh key={i} position={[s.x, 0.22, s.z]}>
          <boxGeometry args={[0.7, 0.44, 0.7]} />
          <meshStandardMaterial color="#1b2b4a" roughness={0.7} />
        </mesh>
      ))}
      {SEATS.slice(15).map((s, i) => (
        <mesh key={`st${i}`} rotation-x={-Math.PI / 2} position={[s.x, 0.02, s.z]}>
          <ringGeometry args={[0.3, 0.38, 24]} />
          <meshBasicMaterial color="#24406b" />
        </mesh>
      ))}
      <Html position={[0, 2.2, 7]} center zIndexRange={[10, 0]}>
        <div className="pointer-events-none whitespace-nowrap rounded-md border border-line bg-[#060b16]/70 px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest text-[#8fa3c2]">Waiting area</div>
      </Html>

      {/* bays */}
      {snap.bays.map((bay, i) => {
        const x = bayX(i, snap.bays.length);
        const p = bay.patientId ? snap.patients[bay.patientId] : undefined;
        const c = p ? ESI[p.triageLevel].color : "#22d3ee";
        return (
          <group key={bay.id} position={[x, 0, -7.6]}>
            <mesh position={[0, 0.3, 0]}>
              <boxGeometry args={[2.1, 0.5, 1]} />
              <meshStandardMaterial color="#d9e6ff" roughness={0.6} />
            </mesh>
            <mesh position={[-0.8, 0.62, 0]}>
              <boxGeometry args={[0.4, 0.18, 0.7]} />
              <meshStandardMaterial color="#9fb3d6" />
            </mesh>
            <mesh position={[-1.35, 0.9, 0]}>
              <boxGeometry args={[0.06, 1.8, 2.4]} />
              <meshStandardMaterial color="#1a2a4a" transparent opacity={0.7} />
            </mesh>
            <mesh position={[1.35, 0.9, 0]}>
              <boxGeometry args={[0.06, 1.8, 2.4]} />
              <meshStandardMaterial color="#1a2a4a" transparent opacity={0.7} />
            </mesh>
            <mesh position={[0, 2.3, 0]}>
              <sphereGeometry args={[0.09, 12, 12]} />
              <meshStandardMaterial color={c} emissive={c} emissiveIntensity={1.5} />
            </mesh>
            <pointLight position={[0, 2.2, 0]} color={c} intensity={2.2} distance={5} />
            <Html position={[0, 2.9, 0]} center zIndexRange={[10, 0]}>
              <div className="pointer-events-none whitespace-nowrap rounded-md border bg-[#060b16]/80 px-2 py-0.5 text-center" style={{ borderColor: `${c}66` }}>
                <p className="font-mono text-[10px] font-semibold" style={{ color: c }}>
                  {bay.name}
                </p>
                <p className="text-[9px] text-[#cfe0ff]">{p ? `${p.name} · L${p.triageLevel}` : `Free · ${bay.doctor}`}</p>
              </div>
            </Html>
          </group>
        );
      })}

      <Line points={pathPoints} color="#22d3ee" lineWidth={1.2} transparent opacity={0.4} dashed dashSize={0.6} gapSize={0.4} />

      <instancedMesh
        ref={core}
        args={[undefined, undefined, MAX]}
        onPointerMove={(e) => {
          e.stopPropagation();
          const id = e.instanceId != null ? order.current[e.instanceId] : null;
          setHover((h) => (h === id ? h : id));
        }}
        onPointerOut={() => setHover(null)}
        onClick={(e) => {
          e.stopPropagation();
          const id = e.instanceId != null ? order.current[e.instanceId] : null;
          onSelect(id);
        }}
      >
        <sphereGeometry args={[0.38, 20, 20]} />
        <meshStandardMaterial roughness={0.3} metalness={0.15} />
      </instancedMesh>
      <instancedMesh ref={glow} args={[undefined, undefined, MAX]}>
        <sphereGeometry args={[0.38, 14, 14]} />
        <meshBasicMaterial transparent opacity={0.18} depthWrite={false} blending={THREE.AdditiveBlending} />
      </instancedMesh>

      <group ref={label} visible={false}>
        {labelPatient && (
          <Html center zIndexRange={[20, 10]} style={{ pointerEvents: "none" }}>
            <div className="whitespace-nowrap rounded-lg border bg-[#060b16]/90 px-2.5 py-1.5 text-left shadow-lg" style={{ borderColor: ESI[labelPatient.triageLevel].color }}>
              <p className="text-[11px] font-semibold text-white">
                {labelPatient.name} <span className="font-mono" style={{ color: ESI[labelPatient.triageLevel].color }}>L{labelPatient.triageLevel}</span>
              </p>
              <p className="text-[9px] text-[#8fa3c2]">
                {labelPatient.status.replace("-", " ")} · {labelPatient.symptoms[0] ?? ""} · waited {fmtDuration(Math.max(0, snap.clock - labelPatient.arrivedAt))}
              </p>
            </div>
          </Html>
        )}
      </group>

      <OrbitControls ref={controls} makeDefault enableDamping dampingFactor={0.08} minDistance={8} maxDistance={48} maxPolarAngle={1.32} target={[0, 0, -0.5]} />
    </group>
  );
}

export function FloorScene({ patients, bays, arrivalIds, waitingIds, triageId, clock, dischargedIds, cancelledIds, selectedId, onSelect }: { patients: Record<string, Patient>; bays: Bay[]; arrivalIds: string[]; waitingIds: string[]; triageId: string | null; clock: number; dischargedIds: string[]; cancelledIds: string[]; selectedId: string | null; onSelect: (id: string | null) => void }) {
  const snap = useMemo<Snapshot>(
    () => ({ arrivalIds, waitingIds, triageId, bays, patients, clock, leaving: [...dischargedIds.slice(0, 10), ...cancelledIds.slice(0, 6)] }),
    [arrivalIds, waitingIds, triageId, bays, patients, clock, dischargedIds, cancelledIds],
  );
  return (
    <Canvas dpr={[1, 1.5]} camera={{ position: [3, 21, 17], fov: 38 }} gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }} className="!absolute inset-0">
      <Scene snap={snap} selectedId={selectedId} onSelect={onSelect} />
    </Canvas>
  );
}

export { SEATS, bayX, ENTRANCE, EXIT, TRIAGE_SPOT, lineSpot, initials };
