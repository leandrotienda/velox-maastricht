"use client";

import { useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Html, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { ScanListing } from "@/lib/scan-types";
import { HOTSPOTS, HOTSPOT_MAX_KM, type Hotspot } from "@/lib/hotspots";
import { verdictFor, type RadarMode, type ScanStatus } from "./radar";

const R = 5; // radius of the table in scene units
const C = {
  bone: "#ebe8dc",
  dim: "#8d8b7e",
  rule: "#2b2b24",
  panel: "#12120f",
  signal: "#ffd60a",
  alarm: "#ff4b33",
};
const toneHex = { alarm: C.alarm, signal: C.signal, dim: C.dim } as const;
const topThefts = Math.max(...HOTSPOTS.map((h) => h.thefts));

/** km + compass bearing -> scene position. North points away from the camera (-z). */
function place(km: number, bearingDeg: number, maxKm: number): [number, number] {
  const r = (Math.min(km, maxKm) / maxKm) * R;
  const a = (bearingDeg * Math.PI) / 180;
  return [r * Math.sin(a), -r * Math.cos(a)];
}

// Small deterministic PRNG so the dust field is stable and render stays pure.
function mulberry32(seed: number) {
  let t = seed;
  return () => {
    t += 0x6d2b79f5;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- ground: disc, rings, spokes ---------- */

function Ground({ mode }: { mode: RadarMode }) {
  const rings = mode === "matches" ? [5, 10, 20, 30] : [0.5, 1, 2, 3];
  const max = mode === "matches" ? 30 : HOTSPOT_MAX_KM;

  const spokes = useMemo(() => {
    const pts: number[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      pts.push(0, 0.002, 0, Math.sin(a) * R, 0.002, -Math.cos(a) * R);
    }
    return new Float32Array(pts);
  }, []);

  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.02}>
        <circleGeometry args={[R + 0.25, 128]} />
        <meshStandardMaterial color={C.panel} roughness={1} metalness={0} />
      </mesh>
      {rings.map((km) => {
        const r = (km / max) * R;
        const outer = km === max;
        return (
          <group key={`${mode}-${km}`}>
            <mesh rotation-x={-Math.PI / 2} position-y={0.004}>
              <ringGeometry args={[r - (outer ? 0.02 : 0.008), r + (outer ? 0.02 : 0.008), 160]} />
              <meshBasicMaterial color={outer ? C.bone : C.dim} transparent opacity={outer ? 0.7 : 0.35} />
            </mesh>
            {km >= rings[rings.length - 2] && (
              <Html position={[Math.sin(0.62) * r, 0.02, -Math.cos(0.62) * r]} center style={{ pointerEvents: "none" }}>
                <span className="whitespace-nowrap font-mono text-xs text-dim">{km} km</span>
              </Html>
            )}
          </group>
        );
      })}
      <lineSegments>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[spokes, 3]} />
        </bufferGeometry>
        <lineBasicMaterial color={C.rule} transparent opacity={0.9} />
      </lineSegments>
      <Html position={[0, 0.02, -R - 0.4]} center style={{ pointerEvents: "none" }}>
        <span className="font-mono text-sm font-bold text-bone">N</span>
      </Html>
    </group>
  );
}

/* ---------- animated sweep with angular fade ---------- */

const SWEEP_UNIFORMS = { uColor: { value: new THREE.Color(C.bone) }, uOpacity: { value: 0.4 } };
const SWEEP_VERTEX = `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SWEEP_FRAGMENT = `varying vec2 vP; uniform vec3 uColor; uniform float uOpacity;
  void main(){
    float ang = atan(vP.y, vP.x);
    float t = 1.0 - clamp(ang / 1.0472, 0.0, 1.0);
    float r = length(vP) / ${R.toFixed(1)};
    gl_FragColor = vec4(uColor, t * t * uOpacity * (1.0 - 0.35 * r));
  }`;

function Sweep({ speed, opacity }: { speed: number; opacity: number }) {
  const group = useRef<THREE.Group>(null);
  const mat = useRef<THREE.ShaderMaterial>(null);

  useFrame((_, dt) => {
    if (group.current) group.current.rotation.y -= dt * speed;
    const u = mat.current?.uniforms.uOpacity;
    if (u) u.value = THREE.MathUtils.lerp(u.value, opacity, Math.min(1, dt * 3));
  });

  return (
    <group ref={group} position-y={0.01}>
      <mesh rotation-x={-Math.PI / 2}>
        <circleGeometry args={[R, 64, 0, Math.PI / 3]} />
        <shaderMaterial
          ref={mat}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
          uniforms={SWEEP_UNIFORMS}
          vertexShader={SWEEP_VERTEX}
          fragmentShader={SWEEP_FRAGMENT}
        />
      </mesh>
      <mesh position={[R / 2, 0.002, 0]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[R, 0.03]} />
        <meshBasicMaterial color={C.bone} transparent opacity={0.85} />
      </mesh>
    </group>
  );
}

const GLOW_UNIFORMS = { uColor: { value: new THREE.Color("#ff9a5c") } };
const GLOW_VERTEX = `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const GLOW_FRAGMENT = `varying vec2 vP; uniform vec3 uColor;
  void main(){
    float r = clamp(length(vP) / ${R.toFixed(1)}, 0.0, 1.0);
    float a = pow(1.0 - r, 2.2) * 0.16;
    gl_FragColor = vec4(uColor, a);
  }`;

function Glow() {
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={0.001}>
      <circleGeometry args={[R, 96]} />
      <shaderMaterial
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        uniforms={GLOW_UNIFORMS}
        vertexShader={GLOW_VERTEX}
        fragmentShader={GLOW_FRAGMENT}
      />
    </mesh>
  );
}

/** Sonar rings that expand from the centre while a scan is running. */
function Sonar({ active }: { active: boolean }) {
  const group = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    group.current?.children.forEach((child, i) => {
      const m = child as THREE.Mesh;
      const t = ((clock.elapsedTime + i * 1.1) % 2.2) / 2.2;
      m.scale.setScalar(active ? 0.05 + t * R : 0.0001);
      (m.material as THREE.MeshBasicMaterial).opacity = active ? (1 - t) * 0.6 : 0;
    });
  });
  return (
    <group ref={group}>
      {[0, 1].map((i) => (
        <mesh key={i} rotation-x={-Math.PI / 2} position-y={0.02}>
          <ringGeometry args={[0.97, 1, 96]} />
          <meshBasicMaterial color={C.bone} transparent opacity={0} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

/* ---------- floating dust for depth ---------- */

function Dust() {
  const ref = useRef<THREE.Points>(null);
  const positions = useMemo(() => {
    const rnd = mulberry32(7);
    const n = 420;
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const r = Math.sqrt(rnd()) * R * 1.35;
      const t = rnd() * Math.PI * 2;
      a[i * 3] = r * Math.cos(t);
      a[i * 3 + 1] = rnd() * 4;
      a[i * 3 + 2] = r * Math.sin(t);
    }
    return a;
  }, []);
  useFrame((_, dt) => {
    if (ref.current) ref.current.rotation.y += dt * 0.02;
  });
  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial size={0.035} color={C.bone} transparent opacity={0.45} sizeAttenuation depthWrite={false} />
    </points>
  );
}

/* ---------- a growing tower: listing (match score) or hotspot (thefts) ---------- */

interface TowerProps {
  x: number;
  z: number;
  height: number;
  radius: number;
  color: string;
  visible: boolean;
  delay: number;
  beacon?: boolean;
  selected?: boolean;
  emphasized?: boolean; // bone bracket, used for "your case"
  glow?: number; // ground glow radius
  label: React.ReactNode;
  ariaLabel: string;
  onSelect: () => void;
}

function Tower({
  x, z, height, radius, color, visible, delay, beacon, selected, emphasized, glow, label, ariaLabel, onSelect,
}: TowerProps) {
  const bar = useRef<THREE.Mesh>(null);
  const cap = useRef<THREE.Mesh>(null);
  const beam = useRef<THREE.Mesh>(null);
  const pulse = useRef<THREE.Mesh>(null);
  const cur = useRef(0);
  const bornAt = useRef<number | null>(null);
  const [shown, setShown] = useState(false);

  useFrame(({ clock }, dt) => {
    const now = clock.elapsedTime;
    if (visible && bornAt.current === null) bornAt.current = now + delay;
    if (!visible) bornAt.current = null;
    const live = visible && bornAt.current !== null && now >= bornAt.current;
    if (live !== shown) setShown(live);

    const target = live ? height : 0;
    cur.current += (target - cur.current) * Math.min(1, dt * 3.5);
    const h = Math.max(cur.current, 0.0001);
    const grown = h > 0.03; // below this the base would draw as a flat disc on the table
    if (bar.current) {
      bar.current.visible = grown;
      bar.current.scale.y = h;
      bar.current.position.y = h / 2;
    }
    if (cap.current) {
      cap.current.visible = grown;
      cap.current.position.y = h;
    }
    if (beam.current) {
      beam.current.position.y = h + 0.6;
      (beam.current.material as THREE.MeshBasicMaterial).opacity = live && beacon ? 0.18 + Math.sin(now * 3) * 0.06 : 0;
    }
    if (pulse.current) {
      const t = (now % 1.8) / 1.8;
      pulse.current.scale.setScalar(live && beacon ? 0.4 + t * 3.2 : 0.0001);
      (pulse.current.material as THREE.MeshBasicMaterial).opacity = live && beacon ? (1 - t) * 0.7 : 0;
    }
  });

  return (
    <group position={[x, 0, z]}>
      {glow ? (
        <mesh rotation-x={-Math.PI / 2} position-y={0.006}>
          <circleGeometry args={[glow, 48]} />
          <meshBasicMaterial color={color} transparent opacity={shown ? 0.16 : 0} depthWrite={false} />
        </mesh>
      ) : null}

      <mesh
        ref={bar}
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        onPointerOver={() => (document.body.style.cursor = "pointer")}
        onPointerOut={() => (document.body.style.cursor = "")}
      >
        <cylinderGeometry args={[radius, radius * 1.15, 1, 24]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.55} roughness={0.35} metalness={0.2} />
      </mesh>
      <mesh ref={cap}>
        <sphereGeometry args={[radius * 1.5, 24, 16]} />
        <meshBasicMaterial color={color} />
      </mesh>

      <mesh ref={beam}>
        <cylinderGeometry args={[radius * 0.3, radius * 0.3, 1.2, 12, 1, true]} />
        <meshBasicMaterial color={color} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>
      <mesh ref={pulse} rotation-x={-Math.PI / 2} position-y={0.03}>
        <ringGeometry args={[0.28, 0.32, 48]} />
        <meshBasicMaterial color={color} transparent opacity={0} depthWrite={false} />
      </mesh>

      {shown && (selected || emphasized) && (
        <mesh rotation-x={-Math.PI / 2} rotation-z={Math.PI / 4} position-y={0.04}>
          <ringGeometry args={[radius * 3.2, radius * 3.2 + 0.05, 4]} />
          <meshBasicMaterial color={emphasized ? C.bone : color} />
        </mesh>
      )}

      <Html position={[0, height + 0.5, 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: "none" }}>
        <div
          role="img"
          aria-label={ariaLabel}
          className="whitespace-nowrap text-center transition-all duration-500"
          style={{ opacity: shown ? 1 : 0, transform: `translateY(${shown ? 0 : 8}px)` }}
        >
          {label}
        </div>
      </Html>
    </group>
  );
}

/* ---------- scene ---------- */

export interface Radar3DProps {
  mode: RadarMode;
  status: ScanStatus;
  listings: ScanListing[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  hotspots?: Hotspot[];
  selectedHotspotId: string | null;
  onSelectHotspot: (id: string) => void;
  caseHotspotId: string | null;
}

function Scene({
  mode, status, listings, selectedId, onSelect, hotspots = HOTSPOTS, selectedHotspotId, onSelectHotspot, caseHotspotId,
}: Radar3DProps) {
  const scanning = status === "scanning";
  // This module only ever runs in the browser (loaded with ssr: false).
  const [reduced] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  return (
    <>
      <fog attach="fog" args={["#0b0b09", 10, 20]} />
      <ambientLight intensity={0.75} />
      <pointLight position={[0, 7, 0]} intensity={40} color="#fff2d8" />
      <pointLight position={[-6, 3, 6]} intensity={14} color="#ff8a5c" />

      <Ground mode={mode} />
      <Glow />
      <Sweep speed={scanning ? 2.6 : 0.7} opacity={scanning ? 0.5 : mode === "hotspots" ? 0.14 : 0.28} />
      <Sonar active={scanning} />
      <Dust />

      {/* origin marker */}
      <mesh position-y={0.12} rotation-y={Math.PI / 4}>
        <octahedronGeometry args={[0.14]} />
        <meshBasicMaterial color={C.bone} />
      </mesh>
      <Html position={[0, 0.02, 0.5]} center style={{ pointerEvents: "none" }}>
        <span className="whitespace-nowrap font-mono text-xs text-bone">{mode === "matches" ? "MAASTRICHT" : "MARKT"}</span>
      </Html>

      {/* marketplace listings: height = match score */}
      {listings.map((l, i) => {
        const [x, z] = place(l.distanceKm, l.bearingDeg, 30);
        const tone = verdictFor(l.matchScore).tone;
        const color = toneHex[tone];
        return (
          <Tower
            key={l.id}
            x={x}
            z={z}
            height={0.25 + (l.matchScore / 100) * 2.1}
            radius={0.09}
            color={color}
            visible={mode === "matches" && status === "done"}
            delay={0.25 + i * 0.35}
            beacon={tone === "alarm"}
            selected={l.id === selectedId}
            label={
              <div>
                <div className="font-display text-4xl font-black leading-none" style={{ color }}>
                  {l.matchScore}
                </div>
                <div className="font-mono text-xs text-bone/80">{l.location}</div>
              </div>
            }
            ariaLabel={`${l.title}, ${l.matchScore}% match`}
            onSelect={() => onSelect(l.id)}
          />
        );
      })}

      {/* theft hotspots: height = thefts per year */}
      {hotspots.map((h, i) => {
        const [x, z] = place(h.km, h.bearingDeg, HOTSPOT_MAX_KM);
        const heat = h.thefts / topThefts;
        const color = heat >= 0.55 ? C.alarm : C.signal;
        return (
          <Tower
            key={h.id}
            x={x}
            z={z}
            height={0.3 + heat * 2.0}
            radius={0.08 + heat * 0.09}
            color={color}
            visible={mode === "hotspots"}
            delay={0.1 + i * 0.12}
            beacon={heat >= 0.55}
            glow={0.35 + heat * 0.55}
            selected={h.id === selectedHotspotId}
            emphasized={h.id === caseHotspotId}
            label={
              <div>
                <div className="font-display text-3xl font-black leading-none" style={{ color }}>
                  {h.thefts}
                </div>
                <div className="font-mono text-xs text-bone/80">{h.name}</div>
              </div>
            }
            ariaLabel={`${h.name}, ${h.thefts} thefts per year`}
            onSelect={() => onSelectHotspot(h.id)}
          />
        );
      })}

      <OrbitControls
        enablePan={false}
        enableDamping
        minDistance={7}
        maxDistance={15}
        minPolarAngle={0.3}
        maxPolarAngle={1.25}
        autoRotate={!reduced}
        autoRotateSpeed={scanning ? 3.5 : 0.45}
        target={[0, -0.1, 0.1]}
      />
    </>
  );
}

export default function Radar3D(props: Radar3DProps) {
  return (
    <Canvas
      dpr={[1, 2]}
      camera={{ position: [0, 9.8, 12.4], fov: 34 }}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      style={{ background: "transparent" }}
    >
      <Scene {...props} />
    </Canvas>
  );
}
