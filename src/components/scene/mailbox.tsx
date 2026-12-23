"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { BoxGeometry, type Group, type InstancedMesh, type Material, Object3D } from "three";
import { smoothstep } from "./random";
import { blockMaterial, groundMaterial } from "./textures";

// Keeps the texel size constant whatever the size of the box.
function texturedBox(width: number, height: number, depth: number): BoxGeometry {
  const geometry = new BoxGeometry(width, height, depth);
  const uv = geometry.getAttribute("uv");
  const sizes = [
    [depth, height],
    [depth, height],
    [width, depth],
    [width, depth],
    [width, height],
    [width, height],
  ] as const;
  for (let i = 0; i < uv.count; i++) {
    const [u, v] = sizes[Math.floor(i / 4)]!;
    uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
  }
  return geometry;
}

function Box(props: {
  size: [number, number, number];
  position: [number, number, number];
  material: Material;
}) {
  const [width, height, depth] = props.size;
  const geometry = useMemo(() => texturedBox(width, height, depth), [width, height, depth]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh
      geometry={geometry}
      material={props.material}
      position={props.position}
      castShadow
      receiveShadow
    />
  );
}

export interface LetterBurst {
  id: number;
  count: number;
}

const LETTERS = 14;
const FLIGHT_SECONDS = 2.6;

export function Mailbox(props: { open: boolean; hasMail: boolean; burst: LetterBurst }) {
  const { open, hasMail, burst } = props;
  const door = useRef<Group>(null);
  const flag = useRef<Group>(null);
  const body = useRef<Group>(null);
  const materials = useMemo(
    () => ({
      red: blockMaterial("redMetal", { roughness: 0.48, metalness: 0.25 }),
      dark: blockMaterial("darkMetal", { roughness: 0.55, metalness: 0.4 }),
      wood: groundMaterial("logSide"),
      plank: groundMaterial("planks"),
      flag: blockMaterial("redMetal", { color: "#ffd45c", roughness: 0.6 }),
      paper: groundMaterial("paper"),
    }),
    [],
  );
  useEffect(() => () => Object.values(materials).forEach((m) => m.dispose()), [materials]);

  useFrame(({ clock }, delta) => {
    const ease = 1 - Math.exp(-Math.min(delta, 0.1) * 5.5);
    if (door.current) door.current.rotation.x += ((open ? 1.95 : 0) - door.current.rotation.x) * ease;
    if (flag.current) flag.current.rotation.x += ((hasMail ? 0 : 1.57) - flag.current.rotation.x) * ease;
    if (body.current) body.current.rotation.z = Math.sin(clock.elapsedTime * 1.1) * 0.006;
  });

  return (
    <group>
      <Box size={[1.1, 0.16, 1.1]} position={[0, 0.08, 0]} material={materials.plank} />
      <Box size={[0.4, 1.3, 0.4]} position={[0, 0.75, 0]} material={materials.wood} />
      <group ref={body} position={[0, 1.4, 0]}>
        <Box size={[1.5, 0.12, 2]} position={[0, 0.06, 0]} material={materials.dark} />
        <Box size={[0.12, 0.8, 2]} position={[-0.69, 0.52, 0]} material={materials.red} />
        <Box size={[0.12, 0.8, 2]} position={[0.69, 0.52, 0]} material={materials.red} />
        <Box size={[1.26, 0.8, 0.12]} position={[0, 0.52, -0.94]} material={materials.red} />
        <Box size={[1.26, 0.12, 2]} position={[0, 0.98, 0]} material={materials.red} />
        <Box size={[1, 0.12, 2]} position={[0, 1.1, 0]} material={materials.red} />
        <Box size={[0.62, 0.1, 2]} position={[0, 1.21, 0]} material={materials.red} />
        {hasMail && (
          <>
            <Box size={[0.9, 0.05, 0.9]} position={[0.05, 0.16, 0.3]} material={materials.paper} />
            <Box size={[0.9, 0.05, 0.9]} position={[-0.08, 0.22, 0.22]} material={materials.paper} />
            <Box size={[0.9, 0.05, 0.9]} position={[0.02, 0.28, 0.27]} material={materials.paper} />
          </>
        )}
        <group ref={door} position={[0, 0.12, 1]}>
          <Box size={[1.42, 0.84, 0.09]} position={[0, 0.42, 0.04]} material={materials.red} />
          <Box size={[0.94, 0.2, 0.09]} position={[0, 0.92, 0.04]} material={materials.red} />
          <Box size={[0.3, 0.1, 0.12]} position={[0, 0.72, 0.13]} material={materials.dark} />
          <Box size={[0.7, 0.08, 0.05]} position={[0, 0.42, 0.1]} material={materials.dark} />
        </group>
        <group ref={flag} position={[0.8, 0.6, 0.35]} rotation-x={1.57}>
          <Box size={[0.07, 0.8, 0.1]} position={[0, 0.36, 0]} material={materials.dark} />
          <Box size={[0.07, 0.26, 0.42]} position={[0, 0.66, -0.2]} material={materials.flag} />
        </group>
      </group>
      <Letters burst={burst} material={materials.paper} />
    </group>
  );
}

function Letters({ burst, material }: { burst: LetterBurst; material: Material }) {
  const ref = useRef<InstancedMesh>(null);
  const start = useRef<number | null>(null);
  const handled = useRef(0);
  const dummy = useMemo(() => new Object3D(), []);

  useFrame(({ clock }) => {
    const mesh = ref.current;
    if (!mesh) return;
    const now = clock.elapsedTime;
    if (burst.id !== handled.current) {
      handled.current = burst.id;
      start.current = now + 0.35;
    }
    mesh.visible = start.current !== null;
    if (start.current === null) return;

    const total = Math.min(LETTERS, burst.count);
    let finished = true;
    for (let i = 0; i < LETTERS; i++) {
      const t = (now - start.current - i * 0.13) / FLIGHT_SECONDS;
      if (i < total && t < 1) finished = false;
      if (i >= total || t <= 0 || t >= 1) {
        dummy.scale.setScalar(0);
      } else {
        const angle = i * 2.399 + t * 2.4;
        const spread = smoothstep(0.12, 0.9, t) * (1.1 + (i % 4) * 0.5);
        dummy.position.set(
          Math.cos(angle) * spread,
          1.95 + Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.62) * (2 + (i % 3) * 0.5),
          0.7 + smoothstep(0, 0.35, t) * 1.7 + Math.sin(angle) * spread * 0.7,
        );
        dummy.rotation.set(Math.sin(t * 9 + i) * 0.5 - 0.2, angle * 0.6, Math.cos(t * 7 + i) * 0.5);
        dummy.scale.setScalar(smoothstep(0, 0.1, t) * (1 - smoothstep(0.8, 1, t)));
      }
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (finished) start.current = null;
  });

  return (
    <instancedMesh ref={ref} args={[undefined, material, LETTERS]} frustumCulled={false} castShadow>
      <boxGeometry args={[0.62, 0.42, 0.035]} />
    </instancedMesh>
  );
}
