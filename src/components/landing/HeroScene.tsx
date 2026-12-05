import { Suspense, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Float } from "@react-three/drei";
import * as THREE from "three";

/** Rotating DNA double helix — 2 × 34 strand beads + 3 rungs per step, one instanced mesh. */
function Helix({ count = 34, reduced }: { count?: number; reduced: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const group = useRef<THREE.Group>(null);
  const total = count * 5;
  const data = useMemo(() => {
    const arr: { x: number; y: number; z: number; strand: 0 | 1 | 2 }[] = [];
    for (let i = 0; i < count; i++) {
      const a = i * 0.42;
      const y = (i - count / 2) * 0.42;
      const ax = Math.cos(a) * 2.1;
      const az = Math.sin(a) * 2.1;
      const bx = Math.cos(a + Math.PI) * 2.1;
      const bz = Math.sin(a + Math.PI) * 2.1;
      arr.push({ x: ax, y, z: az, strand: 0 }, { x: bx, y, z: bz, strand: 1 });
      for (let k = 1; k <= 3; k++) {
        const t = k / 4;
        arr.push({ x: ax + (bx - ax) * t, y, z: az + (bz - az) * t, strand: 2 });
      }
    }
    return arr;
  }, [count]);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const c = useMemo(() => new THREE.Color(), []);

  useFrame((state) => {
    if (!ref.current) return;
    if (!reduced && group.current) group.current.rotation.y = state.clock.elapsedTime * 0.35;
    data.forEach((d, i) => {
      dummy.position.set(d.x, d.y, d.z);
      const pulse = reduced ? 1 : 1 + 0.08 * Math.sin(state.clock.elapsedTime * 2 + d.y * 0.8);
      dummy.scale.setScalar(d.strand === 2 ? 0.22 * pulse : 0.34 * pulse);
      dummy.updateMatrix();
      ref.current!.setMatrixAt(i, dummy.matrix);
      c.set(d.strand === 0 ? "#22d3ee" : d.strand === 1 ? "#2dd4bf" : "#9fd8ff");
      ref.current!.setColorAt(i, c);
    });
    ref.current.instanceMatrix.needsUpdate = true;
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
  });

  return (
    <group ref={group} rotation={[0.35, 0, 0.25]}>
      <instancedMesh ref={ref} args={[undefined, undefined, total]}>
        <sphereGeometry args={[1, 18, 18]} />
        <meshStandardMaterial roughness={0.25} metalness={0.2} emissive="#0a2a3a" emissiveIntensity={0.6} />
      </instancedMesh>
    </group>
  );
}

function Room() {
  return (
    <>
      <ambientLight intensity={0.8} />
      <directionalLight position={[4, 6, 6]} intensity={1.6} />
      <pointLight position={[-4, 2, -3]} color="#22d3ee" intensity={12} distance={14} />
      <pointLight position={[4, -3, 3]} color="#2dd4bf" intensity={8} distance={14} />
    </>
  );
}

export function HeroScene({ reduced }: { reduced: boolean }) {
  return (
    <Canvas dpr={[1, 1.5]} camera={{ position: [0, 0.5, 11], fov: 42 }} gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }} frameloop={reduced ? "demand" : "always"}>
      <Suspense fallback={null}>
        <Room />
        <Float speed={reduced ? 0 : 1.4} rotationIntensity={0.25} floatIntensity={0.8}>
          <Helix reduced={reduced} />
        </Float>
      </Suspense>
    </Canvas>
  );
}
