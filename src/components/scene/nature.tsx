"use client";

import { Detailed } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  type InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  Object3D,
  type Points,
  type PointsMaterial,
  PlaneGeometry,
} from "three";
import { daylight } from "./daylight";
import { createRandom, noise2 } from "./random";
import { groundMaterial, plantTexture, type TextureName } from "./textures";
import { WIDTH, type World } from "./world";

export function Terrain({ world }: { world: World }) {
  const meshes = useMemo(
    () =>
      [...world.geometries].map(([name, geometry]) => ({
        name,
        geometry,
        material: groundMaterial(name as TextureName, {
          vertexColors: true,
          ...(name === "leaves" && { alphaTest: 0.5, side: DoubleSide }),
        }),
      })),
    [world],
  );
  useEffect(() => () => meshes.forEach(({ material }) => material.dispose()), [meshes]);
  return meshes.map(({ name, geometry, material }) => (
    <mesh key={name} geometry={geometry} material={material} castShadow receiveShadow />
  ));
}

// Beyond the detailed terrain, hills are drawn with blocks four times larger.
export function DistantHills() {
  const ref = useRef<InstancedMesh>(null);
  const columns = useMemo(() => {
    const cell = 4;
    const list: { x: number; z: number; height: number }[] = [];
    for (let x = -84; x <= 84; x += cell) {
      for (let z = -92; z <= 64; z += cell) {
        if (Math.abs(x) < WIDTH / 2 && Math.abs(z) < WIDTH / 2) continue;
        const behind = Math.max(0, Math.min(1, (20 - z) / 60));
        const height = 1 + Math.round(noise2(x * 0.045 + 9, z * 0.045 + 9) * (3 + behind * 15));
        list.push({ x: x + cell / 2, z: z + cell / 2, height });
      }
    }
    return list;
  }, []);

  useLayoutEffect(() => {
    const matrix = new Matrix4();
    const color = new Color();
    columns.forEach(({ x, z, height }, i) => {
      matrix.makeScale(4, height + 6, 4).setPosition(x, (height - 6) / 2, z);
      ref.current!.setMatrixAt(i, matrix);
      color.set(height > 13 ? "#85888c" : "#5d8a3c").multiplyScalar(0.85 + noise2(x, z) * 0.25);
      ref.current!.setColorAt(i, color);
    });
    ref.current!.instanceMatrix.needsUpdate = true;
    if (ref.current!.instanceColor) ref.current!.instanceColor.needsUpdate = true;
  }, [columns]);

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, columns.length]} frustumCulled={false}>
      <boxGeometry />
      <meshLambertMaterial />
    </instancedMesh>
  );
}

function crossedPlanes(): BufferGeometry {
  const plane = new PlaneGeometry(0.9, 0.9).translate(0, 0.45, 0);
  const other = plane.clone().rotateY(Math.PI / 2);
  const geometry = new BufferGeometry();
  for (const name of ["position", "uv"] as const) {
    const a = plane.getAttribute(name);
    const b = other.getAttribute(name);
    const data = new Float32Array(a.array.length * 2);
    data.set(a.array);
    data.set(b.array, a.array.length);
    geometry.setAttribute(name, new BufferAttribute(data, a.itemSize));
  }
  // Pointing normals up lights the plants like the ground under them.
  geometry.setAttribute(
    "normal",
    new BufferAttribute(new Float32Array(Array.from({ length: 8 }, () => [0, 1, 0]).flat()), 3),
  );
  const indices = [...plane.index!.array];
  geometry.setIndex([...indices, ...indices.map((i) => i + 4)]);
  return geometry;
}

const wind = { value: 0 };

function PlantField({ plants, flower }: { plants: World["plants"]; flower: boolean }) {
  const ref = useRef<InstancedMesh>(null);
  const geometry = useMemo(crossedPlanes, []);
  const material = useMemo(() => {
    const result = new MeshLambertMaterial({
      map: plantTexture(flower ? "flower" : "grass"),
      alphaTest: 0.5,
      side: DoubleSide,
    });
    result.onBeforeCompile = (shader) => {
      shader.uniforms.uWind = wind;
      shader.vertexShader = `uniform float uWind;\n${shader.vertexShader}`.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float sway = position.y * position.y * 0.16;
        vec2 root = instanceMatrix[3].xz;
        transformed.x += sin(uWind * 1.7 + root.x * 0.6 + root.y * 0.4) * sway;
        transformed.z += cos(uWind * 1.3 + root.y * 0.7) * sway;`,
      );
      // Double-sided materials flip the normal of back faces, which would leave them unlit.
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <normal_fragment_begin>",
        "#include <normal_fragment_begin>\nnormal = normalize(vNormal);",
      );
    };
    return result;
  }, [flower]);
  useEffect(
    () => () => {
      geometry.dispose();
      material.map?.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  useLayoutEffect(() => {
    const dummy = new Object3D();
    const color = new Color();
    plants.forEach((plant, i) => {
      dummy.position.set(plant.x, plant.y, plant.z);
      dummy.rotation.y = plant.turn;
      dummy.scale.setScalar(0.75 + (plant.turn / Math.PI) * 0.4);
      dummy.updateMatrix();
      ref.current!.setMatrixAt(i, dummy.matrix);
      ref.current!.setColorAt(i, color.setScalar(0.85 + (plant.turn / Math.PI) * 0.25));
    });
    ref.current!.instanceMatrix.needsUpdate = true;
  }, [plants]);

  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, plants.length]}
      frustumCulled={false}
      receiveShadow
    />
  );
}

export function Plants({ world }: { world: World }) {
  const [grass, flowers, sparse] = useMemo(() => {
    const blades = world.plants.filter((plant) => !plant.flower);
    return [
      blades,
      world.plants.filter((plant) => plant.flower),
      blades.filter((plant) => Math.hypot(plant.x, plant.z) < 12),
    ];
  }, [world]);
  useFrame(({ clock }) => {
    wind.value = clock.elapsedTime;
  });
  return (
    <>
      <Detailed distances={[0, 15]}>
        <PlantField plants={grass} flower={false} />
        <PlantField plants={sparse} flower={false} />
      </Detailed>
      <PlantField plants={flowers} flower />
    </>
  );
}

const LEAF_COUNT = 70;

export function FallingLeaves({ world }: { world: World }) {
  const ref = useRef<InstancedMesh>(null);
  const leaves = useMemo(() => {
    const random = createRandom(31);
    return Array.from({ length: LEAF_COUNT }, () => {
      const [x, y, z] = world.canopies[Math.floor(random() * world.canopies.length)] ?? [0, 6, -8];
      return {
        x: x + (random() - 0.5) * 5,
        z: z + (random() - 0.5) * 5,
        top: y,
        speed: 0.35 + random() * 0.4,
        phase: random() * 40,
      };
    });
  }, [world]);
  const dummy = useMemo(() => new Object3D(), []);

  useFrame(({ clock }) => {
    const time = clock.elapsedTime;
    leaves.forEach((leaf, i) => {
      const fall = ((time + leaf.phase) * leaf.speed) % (leaf.top + 1);
      dummy.position.set(
        leaf.x + Math.sin(time * 0.9 + leaf.phase) * 0.7 + fall * 0.35,
        leaf.top - fall,
        leaf.z + Math.cos(time * 0.7 + leaf.phase) * 0.5,
      );
      dummy.rotation.set(time * leaf.speed * 2 + leaf.phase, leaf.phase, Math.sin(time + leaf.phase));
      dummy.updateMatrix();
      ref.current!.setMatrixAt(i, dummy.matrix);
    });
    ref.current!.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, LEAF_COUNT]} frustumCulled={false}>
      <planeGeometry args={[0.13, 0.13]} />
      <meshLambertMaterial color="#7fa845" side={DoubleSide} />
    </instancedMesh>
  );
}

const FIREFLY_COUNT = 60;

export function Fireflies() {
  const ref = useRef<Points>(null);
  const origins = useMemo(() => {
    const random = createRandom(63);
    return Array.from({ length: FIREFLY_COUNT }, () => {
      const angle = random() * Math.PI * 2;
      const distance = 3 + random() * 11;
      return [Math.cos(angle) * distance, 0.5 + random() * 2.2, Math.sin(angle) * distance, random() * 20] as const;
    });
  }, []);
  const geometry = useMemo(
    () =>
      new BufferGeometry().setAttribute(
        "position",
        new BufferAttribute(new Float32Array(FIREFLY_COUNT * 3), 3),
      ),
    [],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame(({ clock }) => {
    const points = ref.current;
    if (!points) return;
    points.visible = daylight.night > 0.05;
    if (!points.visible) return;
    const time = clock.elapsedTime;
    const position = geometry.getAttribute("position") as BufferAttribute;
    origins.forEach(([x, y, z, phase], i) => {
      position.setXYZ(
        i,
        x + Math.sin(time * 0.5 + phase) * 0.9,
        y + Math.sin(time * 0.8 + phase * 2) * 0.4,
        z + Math.cos(time * 0.4 + phase) * 0.9,
      );
    });
    position.needsUpdate = true;
    (points.material as PointsMaterial).opacity = daylight.night * (0.65 + Math.sin(time * 2) * 0.2);
  });

  return (
    <points ref={ref} geometry={geometry} frustumCulled={false}>
      <pointsMaterial
        color="#ffe38a"
        size={0.09}
        transparent
        depthWrite={false}
        blending={AdditiveBlending}
      />
    </points>
  );
}
