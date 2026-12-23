"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { ShaderMaterial } from "three";
import { daylight } from "./daylight";
import { POND, WATER_LEVEL } from "./world";

const vertex = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragment = /* glsl */ `
  uniform float uTime;
  uniform float uDay;
  uniform float uIntensity;
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  uniform vec3 uLight;
  uniform vec3 uLightColor;
  varying vec3 vWorld;

  float wave(vec2 p) {
    return sin(p.x * 1.7 + uTime * 0.9) * 0.4
      + sin(p.y * 2.3 - uTime * 0.7 + p.x * 0.6) * 0.35
      + sin((p.x + p.y) * 4.1 + uTime * 1.5) * 0.15;
  }

  void main() {
    vec2 p = (floor(vWorld.xz * 16.0) + 0.5) / 16.0;
    float e = 0.0625;
    float h = wave(p);
    vec3 normal = normalize(vec3((h - wave(p + vec2(e, 0.0))) * 1.3, 1.0, (h - wave(p + vec2(0.0, e))) * 1.3));
    vec3 view = normalize(cameraPosition - vWorld);
    float fresnel = 0.05 + 0.95 * pow(1.0 - max(dot(view, normal), 0.0), 4.0);
    vec3 bounced = reflect(-view, normal);
    vec3 sky = mix(uHorizon, uTop, clamp(bounced.y, 0.0, 1.0));
    vec3 deep = vec3(0.03, 0.19, 0.24) * (0.14 + 0.86 * uDay);
    vec3 color = mix(deep + (h * 0.02 + 0.02) * uDay, sky, clamp(fresnel + 0.12, 0.0, 1.0));
    float glint = pow(max(dot(bounced, uLight), 0.0), 160.0);
    color += uLightColor * glint * min(uIntensity, 1.6);
    gl_FragColor = vec4(color, 0.78 + fresnel * 0.2);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function Water() {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        transparent: true,
        uniforms: {
          uTime: { value: 0 },
          uDay: { value: 1 },
          uIntensity: { value: 1 },
          uTop: { value: daylight.top },
          uHorizon: { value: daylight.horizon },
          uLight: { value: daylight.light },
          uLightColor: { value: daylight.lightColor },
        },
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  useFrame(({ clock }) => {
    material.uniforms.uTime!.value = clock.elapsedTime;
    material.uniforms.uDay!.value = daylight.day;
    material.uniforms.uIntensity!.value = daylight.lightIntensity;
  });
  const size = (POND.radius + 2) * 2;
  return (
    <mesh position={[POND.x, WATER_LEVEL, POND.z]} rotation-x={-Math.PI / 2} material={material}>
      <planeGeometry args={[size, size]} />
    </mesh>
  );
}
