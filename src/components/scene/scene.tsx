"use client";

import { PerformanceMonitor } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { useEffect, useMemo, useState } from "react";
import { ACESFilmicToneMapping } from "three";
import { CameraRig } from "./camera-rig";
import { type LetterBurst, Mailbox } from "./mailbox";
import { DistantHills, FallingLeaves, Fireflies, Plants, Terrain } from "./nature";
import { Plaza } from "./plaza";
import { Sky } from "./sky";
import { Water } from "./water";
import { buildWorld } from "./world";

export interface SceneProps {
  panelOpen: boolean;
  doorOpen: boolean;
  hasMail: boolean;
  burst: LetterBurst;
  onFailure: () => void;
}

// Best first. Each step down costs less to draw.
const QUALITY = [
  { dpr: 1.75, plants: true, shadows: true },
  { dpr: 1.25, plants: true, shadows: true },
  { dpr: 1, plants: true, shadows: true },
  { dpr: 0.85, plants: false, shadows: true },
  { dpr: 0.7, plants: false, shadows: false },
] as const;
const WARM_UP_MS = 5000;

export default function Scene({ panelOpen, doorOpen, hasMail, burst, onFailure }: SceneProps) {
  const world = useMemo(buildWorld, []);
  const [level, setLevel] = useState(0);
  const [measuring, setMeasuring] = useState(false);
  const quality = QUALITY[level]!;
  // Compiling shaders makes the first seconds slower; they say nothing about the device.
  useEffect(() => {
    const timer = setTimeout(() => setMeasuring(true), WARM_UP_MS);
    return () => clearTimeout(timer);
  }, []);
  useEffect(
    () => () => world.geometries.forEach((geometry) => geometry.dispose()),
    [world],
  );

  return (
    <Canvas
      aria-hidden
      shadows="percentage"
      dpr={Math.min(quality.dpr, typeof window === "undefined" ? 1 : window.devicePixelRatio)}
      camera={{ fov: 48, near: 0.1, far: 220, position: [-15, 13, 27] }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) => {
        gl.toneMapping = ACESFilmicToneMapping;
        gl.toneMappingExposure = 0.95;
        gl.domElement.addEventListener("webglcontextlost", onFailure, { once: true });
      }}
    >
      <fog attach="fog" args={["#b9d9ee", 24, 92]} />
      {measuring && (
        <PerformanceMonitor
          key={level}
          ms={200}
          iterations={6}
          bounds={() => [48, 1000]}
          onDecline={() => setLevel((current) => Math.min(QUALITY.length - 1, current + 1))}
        />
      )}
      <Sky shadows={quality.shadows} />
      <Terrain world={world} />
      <DistantHills />
      <Water />
      {quality.plants && <Plants world={world} />}
      <FallingLeaves world={world} />
      <Fireflies />
      <Plaza world={world} />
      <Mailbox open={doorOpen} hasMail={hasMail} burst={burst} />
      <CameraRig panelOpen={panelOpen} />
    </Canvas>
  );
}
