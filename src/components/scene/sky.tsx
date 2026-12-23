"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  AdditiveBlending,
  BackSide,
  type DirectionalLight,
  type Fog,
  type Group,
  type HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  ShaderMaterial,
} from "three";
import { daylight, updateDaylight } from "./daylight";
import { createRandom } from "./random";

const skyVertex = /* glsl */ `
  varying vec3 vDirection;
  void main() {
    vDirection = position;
    vec4 clip = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0);
    gl_Position = clip.xyww;
  }
`;

const skyFragment = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  uniform vec3 uSun;
  uniform float uGlow;
  uniform float uNight;
  uniform float uTime;
  varying vec3 vDirection;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  void main() {
    vec3 direction = normalize(vDirection);
    float height = max(direction.y, 0.0);
    vec3 color = mix(uHorizon, uTop, pow(smoothstep(0.0, 0.75, height), 0.62));
    float toSun = max(dot(direction, uSun), 0.0);
    color += vec3(1.0, 0.55, 0.25) * pow(toSun, 7.0) * uGlow * 0.55;
    color += vec3(1.0, 0.9, 0.7) * pow(toSun, 90.0) * (1.0 - uNight) * 0.35;

    vec3 cell = floor(direction * 130.0);
    float star = step(0.9972, hash(cell)) * uNight * smoothstep(0.04, 0.3, direction.y);
    star *= 0.6 + 0.4 * sin(uTime * 1.6 + hash(cell + 3.0) * 40.0);
    color += vec3(star);

    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

export function Sky({ shadows }: { shadows: boolean }) {
  const light = useRef<DirectionalLight>(null);
  const hemisphere = useRef<HemisphereLight>(null);
  const discs = useRef<Group>(null);
  const frame = useRef(0);
  const scene = useThree((state) => state.scene);

  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: skyVertex,
        fragmentShader: skyFragment,
        side: BackSide,
        depthWrite: false,
        toneMapped: false,
        uniforms: {
          uTop: { value: daylight.top },
          uHorizon: { value: daylight.horizon },
          uSun: { value: daylight.sun },
          uGlow: { value: 0 },
          uNight: { value: 0 },
          uTime: { value: 0 },
        },
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);

  useFrame(({ clock, gl }, delta) => {
    // The sun moves slowly, so shadows do not need every frame.
    frame.current += 1;
    gl.shadowMap.autoUpdate = false;
    if (frame.current % 4 === 0) gl.shadowMap.needsUpdate = true;
    updateDaylight(Math.min(delta, 0.1));
    material.uniforms.uGlow!.value = daylight.glow;
    material.uniforms.uNight!.value = daylight.night;
    material.uniforms.uTime!.value = clock.elapsedTime;
    (scene.fog as Fog | null)?.color.copy(daylight.horizon);
    if (light.current) {
      light.current.position.copy(daylight.light).multiplyScalar(45);
      light.current.color.copy(daylight.lightColor);
      light.current.intensity = daylight.lightIntensity;
    }
    if (hemisphere.current) {
      hemisphere.current.color.copy(daylight.ambient);
      hemisphere.current.intensity = 1.15 + daylight.day * 0.65;
    }
    if (discs.current) {
      const [sun, moon] = discs.current.children as [Mesh, Mesh];
      sun.position.copy(daylight.sun).multiplyScalar(150);
      moon.position.set(-daylight.sun.x, -daylight.sun.y, daylight.sun.z - 0.7).multiplyScalar(150);
      sun.lookAt(0, 0, 0);
      moon.lookAt(0, 0, 0);
      (moon.material as MeshBasicMaterial).opacity = daylight.night;
    }
  });

  return (
    <>
      <mesh material={material} frustumCulled={false} renderOrder={10}>
        <sphereGeometry args={[1, 32, 20]} />
      </mesh>
      <group ref={discs}>
        <mesh renderOrder={11}>
          <planeGeometry args={[15, 15]} />
          <meshBasicMaterial
            color="#fff2c4"
            fog={false}
            toneMapped={false}
            depthWrite={false}
            transparent
          />
        </mesh>
        <mesh renderOrder={11}>
          <planeGeometry args={[10, 10]} />
          <meshBasicMaterial
            color="#e4ebff"
            fog={false}
            toneMapped={false}
            depthWrite={false}
            transparent
            blending={AdditiveBlending}
          />
        </mesh>
      </group>
      <hemisphereLight ref={hemisphere} groundColor="#6d5f49" />
      <directionalLight
        ref={light}
        castShadow={shadows}
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
        shadow-radius={3}
      >
        <orthographicCamera attach="shadow-camera" args={[-24, 24, 24, -24, 1, 100]} />
      </directionalLight>
      <Clouds />
    </>
  );
}

const CLOUD_SPAN = 150;

function Clouds() {
  const ref = useRef<InstancedMesh>(null);
  const boxes = useMemo(() => {
    const random = createRandom(77);
    return Array.from({ length: 13 }, () => {
      const x = (random() - 0.5) * CLOUD_SPAN;
      const z = -random() * 95 + 15;
      return Array.from({ length: 4 }, () => ({
        x: x + (random() - 0.5) * 11,
        z: z + (random() - 0.5) * 8,
        width: 5 + Math.floor(random() * 4) * 2,
        depth: 4 + Math.floor(random() * 3) * 2,
      }));
    }).flat();
  }, []);
  const matrix = useMemo(() => new Matrix4(), []);

  useFrame(({ clock }) => {
    if (!ref.current) return;
    const drift = clock.elapsedTime * 0.45;
    boxes.forEach((box, i) => {
      const x = ((box.x + drift + CLOUD_SPAN * 1.5) % CLOUD_SPAN) - CLOUD_SPAN / 2;
      matrix.makeScale(box.width, 1.6, box.depth).setPosition(x, 30 + (i % 3) * 0.05, box.z);
      ref.current!.setMatrixAt(i, matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
    const tone = 0.13 + daylight.day * 0.87;
    (ref.current.material as MeshBasicMaterial).color
      .setRGB(tone, tone, tone + daylight.night * 0.06)
      .lerp(daylight.horizon, 0.25);
  });

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, boxes.length]} frustumCulled={false} renderOrder={12}>
      <boxGeometry />
      <meshBasicMaterial transparent opacity={0.82} fog={false} depthWrite={false} />
    </instancedMesh>
  );
}
