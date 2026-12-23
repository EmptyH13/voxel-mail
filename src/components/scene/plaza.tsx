"use client";

import { type ThreeEvent, useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { BoxGeometry, Color, type InstancedMesh, Matrix4, type PointLight } from "three";
import { daylight } from "./daylight";
import { hash2 } from "./random";
import { blockMaterial, groundMaterial } from "./textures";
import type { World } from "./world";

const DEBRIS = 48;
const GRAVITY = 9;

export function Plaza({ world }: { world: World }) {
  const tiles = useRef<InstancedMesh>(null);
  const debris = useRef<InstancedMesh>(null);
  const hovered = useRef(-1);
  const lift = useRef(new Float32Array(world.tiles.length));
  const speed = useRef(new Float32Array(world.tiles.length));
  const next = useRef(0);
  const pieces = useRef(
    Array.from({ length: DEBRIS }, () => ({ x: 0, y: -9, z: 0, vx: 0, vy: 0, vz: 0, life: 0 })),
  );
  const material = useMemo(() => groundMaterial("cobble"), []);
  const tones = useMemo(
    () => world.tiles.map(([x, , z]) => 0.82 + hash2(Math.floor(x), Math.floor(z)) * 0.26),
    [world],
  );
  const matrix = useMemo(() => new Matrix4(), []);
  const color = useMemo(() => new Color(), []);
  useEffect(() => () => material.dispose(), [material]);

  useLayoutEffect(() => {
    world.tiles.forEach(([x, y, z], i) => {
      tiles.current!.setMatrixAt(i, matrix.makeTranslation(x, y, z));
      tiles.current!.setColorAt(i, color.setScalar(tones[i]!));
    });
    tiles.current!.instanceMatrix.needsUpdate = true;
    tiles.current!.computeBoundingSphere();
  }, [world, tones, matrix, color]);

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    let moving = false;
    world.tiles.forEach(([x, y, z], i) => {
      const target = i === hovered.current ? 0.3 : 0;
      const height = lift.current[i]!;
      const velocity = speed.current[i]!;
      if (target === 0 && Math.abs(height) < 0.0005 && Math.abs(velocity) < 0.001) return;
      moving = true;
      const nextVelocity = velocity + ((target - height) * 190 - velocity * 15) * delta;
      speed.current[i] = nextVelocity;
      lift.current[i] = height + nextVelocity * delta;
      tiles.current!.setMatrixAt(i, matrix.makeTranslation(x, y + lift.current[i]!, z));
      tiles.current!.setColorAt(i, color.setScalar(tones[i]! * (1 + Math.max(0, height) * 1.6)));
    });
    if (moving) {
      tiles.current!.instanceMatrix.needsUpdate = true;
      tiles.current!.instanceColor!.needsUpdate = true;
    }

    pieces.current.forEach((piece, i) => {
      if (piece.life > 0) {
        piece.life -= delta;
        piece.vy -= GRAVITY * delta;
        piece.x += piece.vx * delta;
        piece.y += piece.vy * delta;
        piece.z += piece.vz * delta;
        if (piece.y < 0.05 && piece.vy < 0) {
          piece.y = 0.05;
          piece.vy *= -0.35;
          piece.vx *= 0.6;
          piece.vz *= 0.6;
        }
      }
      const size = Math.max(0, Math.min(1, piece.life * 3)) * 0.11;
      debris.current!.setMatrixAt(
        i,
        matrix.makeScale(size, size, size).setPosition(piece.x, piece.y, piece.z),
      );
    });
    debris.current!.instanceMatrix.needsUpdate = true;
  });

  function move(event: ThreeEvent<PointerEvent>) {
    event.stopPropagation();
    hovered.current = event.instanceId ?? -1;
  }

  function hit(event: ThreeEvent<MouseEvent>) {
    event.stopPropagation();
    if (event.instanceId === undefined || event.delta > 5) return;
    speed.current[event.instanceId] = -4;
    const [x, , z] = world.tiles[event.instanceId]!;
    for (let i = 0; i < 10; i++) {
      const piece = pieces.current[next.current++ % DEBRIS]!;
      Object.assign(piece, {
        x: x + (Math.random() - 0.5) * 0.7,
        y: 0.1,
        z: z + (Math.random() - 0.5) * 0.7,
        vx: (Math.random() - 0.5) * 2.4,
        vy: 2 + Math.random() * 2,
        vz: (Math.random() - 0.5) * 2.4,
        life: 0.8 + Math.random() * 0.5,
      });
    }
  }

  return (
    <>
      <instancedMesh
        ref={tiles}
        args={[undefined, material, world.tiles.length]}
        castShadow
        receiveShadow
        onPointerMove={move}
        onPointerOut={() => {
          hovered.current = -1;
        }}
        onClick={hit}
      >
        <boxGeometry args={[0.98, 1, 0.98]} />
      </instancedMesh>
      <instancedMesh
        ref={debris}
        args={[undefined, material, DEBRIS]}
        frustumCulled={false}
        castShadow
      >
        <boxGeometry />
      </instancedMesh>
      <Lantern position={[-2.5, 0, 3.5]} />
      <Lantern position={[2.5, 0, 3.5]} />
    </>
  );
}

function Lantern({ position }: { position: [number, number, number] }) {
  const light = useRef<PointLight>(null);
  const [post, lamp] = useMemo(() => {
    const glow = blockMaterial("lantern", { emissive: "#ffb347" });
    glow.emissiveMap = glow.map;
    return [groundMaterial("logSide"), glow];
  }, []);
  const geometry = useMemo(() => new BoxGeometry(0.42, 0.46, 0.42), []);
  useEffect(
    () => () => {
      post.dispose();
      lamp.dispose();
      geometry.dispose();
    },
    [post, lamp, geometry],
  );
  useFrame(({ clock }) => {
    const flicker = 1 + Math.sin(clock.elapsedTime * 9 + position[0]) * 0.04;
    const power = Math.max(daylight.night, daylight.glow * 0.7);
    lamp.emissiveIntensity = 0.15 + power * 2.6 * flicker;
    if (light.current) light.current.intensity = power * 14 * flicker;
  });
  return (
    <group position={position}>
      <mesh position-y={0.55} material={post} castShadow receiveShadow>
        <boxGeometry args={[0.24, 1.1, 0.24]} />
      </mesh>
      <mesh position-y={1.33} material={lamp} geometry={geometry} />
      <pointLight ref={light} position-y={1.4} color="#ffae52" distance={11} decay={1.7} />
    </group>
  );
}
