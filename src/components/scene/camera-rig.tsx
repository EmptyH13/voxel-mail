"use client";

import { OrbitControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { type ComponentRef, useEffect, useRef, useState } from "react";
import { type PerspectiveCamera, Vector3 } from "three";
import { smoothstep } from "./random";

const INTRO_SECONDS = 3.4;
const FROM = new Vector3(-15, 13, 27);
const TARGET = new Vector3(0, 1.75, 0);
const LANDSCAPE = new Vector3(-4.4, 2.75, 9.4);
const PORTRAIT = new Vector3(-3.6, 3.6, 12.5);

export function CameraRig({ panelOpen }: { panelOpen: boolean }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const size = useThree((state) => state.size);
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const elapsed = useRef(0);
  const shift = useRef(0);
  const [ready, setReady] = useState(false);
  const portrait = size.width < size.height;
  const destination = portrait ? PORTRAIT : LANDSCAPE;

  useEffect(() => () => camera.clearViewOffset(), [camera]);

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    if (!ready) {
      elapsed.current += delta;
      const t = Math.min(1, elapsed.current / INTRO_SECONDS);
      const eased = 1 - (1 - smoothstep(0, 1, t)) ** 2;
      camera.position.lerpVectors(FROM, destination, eased);
      camera.lookAt(TARGET);
      if (t === 1) setReady(true);
    }
    // Slides the picture so the mailbox stays visible next to the open panel.
    shift.current += ((panelOpen ? 1 : 0) - shift.current) * (1 - Math.exp(-delta * 4));
    const wide = size.width >= 1024;
    const x = wide ? size.width * 0.2 * shift.current : 0;
    // Without an open inbox the form is at the top, so the mailbox moves down.
    const [closedY, openY] = wide ? [-0.13, 0.04] : [-0.17, 0.32];
    const y = size.height * (closedY + (openY - closedY) * shift.current);
    camera.setViewOffset(size.width, size.height, x, y, size.width, size.height);
  });

  return (
    <OrbitControls
      ref={controls}
      enabled={ready}
      target={TARGET}
      enablePan={false}
      enableDamping
      dampingFactor={0.07}
      rotateSpeed={0.55}
      minDistance={6}
      maxDistance={15}
      minPolarAngle={0.85}
      maxPolarAngle={1.47}
      minAzimuthAngle={-1.15}
      maxAzimuthAngle={1.15}
    />
  );
}
