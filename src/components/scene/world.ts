import { BufferAttribute, BufferGeometry } from "three";
import { createRandom, hash2, noise2, smoothstep } from "./random";
import type { TextureName } from "./textures";

export const WIDTH = 84;
const HEIGHT = 26;
const HALF = WIDTH / 2;
// Voxel layer whose top face sits at y = 0 in the scene.
const GROUND = 5;

export const WATER_LEVEL = -0.3;
export const POND = { x: 8, z: 2, radius: 4.6 };
export const PLAZA_RADIUS = 4.6;

const AIR = 0;
const GRASS = 1;
const DIRT = 2;
const STONE = 3;
const SAND = 4;
const GRAVEL = 5;
const LOG = 6;
const LEAVES = 7;
const PLANKS = 8;
const COBBLE = 9;

const FACES = {
  [GRASS]: ["grassTop", "grassSide", "dirt"],
  [DIRT]: ["dirt", "dirt", "dirt"],
  [STONE]: ["stone", "stone", "stone"],
  [SAND]: ["sand", "sand", "sand"],
  [GRAVEL]: ["gravel", "gravel", "gravel"],
  [LOG]: ["logTop", "logSide", "logTop"],
  [LEAVES]: ["leaves", "leaves", "leaves"],
  [PLANKS]: ["planks", "planks", "planks"],
  [COBBLE]: ["cobble", "cobble", "cobble"],
} satisfies Record<number, [TextureName, TextureName, TextureName]>;

type Vec3 = readonly [number, number, number];
type Corner = readonly [number, number, number, number, number];

const DIRECTIONS: { normal: Vec3; face: 0 | 1 | 2; light: number; corners: readonly Corner[] }[] = [
  { normal: [-1, 0, 0], face: 1, light: 0.94, corners: [[0, 1, 0, 0, 1], [0, 0, 0, 0, 0], [0, 1, 1, 1, 1], [0, 0, 1, 1, 0]] },
  { normal: [1, 0, 0], face: 1, light: 0.94, corners: [[1, 1, 1, 0, 1], [1, 0, 1, 0, 0], [1, 1, 0, 1, 1], [1, 0, 0, 1, 0]] },
  { normal: [0, -1, 0], face: 2, light: 0.8, corners: [[1, 0, 1, 1, 0], [0, 0, 1, 0, 0], [1, 0, 0, 1, 1], [0, 0, 0, 0, 1]] },
  { normal: [0, 1, 0], face: 0, light: 1, corners: [[0, 1, 1, 1, 1], [1, 1, 1, 0, 1], [0, 1, 0, 1, 0], [1, 1, 0, 0, 0]] },
  { normal: [0, 0, -1], face: 1, light: 0.9, corners: [[1, 0, 0, 0, 0], [0, 0, 0, 1, 0], [1, 1, 0, 0, 1], [0, 1, 0, 1, 1]] },
  { normal: [0, 0, 1], face: 1, light: 0.98, corners: [[0, 0, 1, 0, 0], [1, 0, 1, 1, 0], [0, 1, 1, 0, 1], [1, 1, 1, 1, 1]] },
];

const AO_LIGHT = [0.42, 0.62, 0.82, 1];

const index = (x: number, y: number, z: number) => (y * WIDTH + z) * WIDTH + x;
const inPond = (x: number, z: number, extra = 0) =>
  Math.hypot(x - POND.x, (z - POND.z) * 1.15) + noise2(x * 0.7, z * 0.7) * 1.2 <
  POND.radius + extra;
const onPath = (x: number, z: number) => z > 3 && Math.abs(x + Math.sin(z * 0.3) * 0.9) < 1.5;

function surface(x: number, z: number): number {
  const distance = Math.hypot(x, z);
  const behind = smoothstep(14, -16, z);
  const rise = smoothstep(9, 30, distance) * (0.12 + 0.88 * behind);
  const hills = noise2(x * 0.09 + 40, z * 0.09 + 40) * 0.7 + noise2(x * 0.2, z * 0.2) * 0.3;
  return Math.round(rise * hills * 10);
}

export interface World {
  geometries: Map<TextureName, BufferGeometry>;
  plants: { x: number; y: number; z: number; flower: boolean; turn: number }[];
  canopies: Vec3[];
  tiles: Vec3[];
}

function plantTree(voxels: Uint8Array, x: number, base: number, z: number, random: () => number) {
  const trunk = 4 + Math.floor(random() * 3);
  for (let y = 0; y < trunk; y++) voxels[index(x, base + y, z)] = LOG;
  for (let dy = -2; dy <= 1; dy++) {
    const radius = dy < 0 ? 2 : 1;
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dz = -radius; dz <= radius; dz++) {
        const corner = Math.abs(dx) === radius && Math.abs(dz) === radius;
        if (corner && (dy === 1 || random() < 0.55)) continue;
        const target = index(x + dx, base + trunk + dy, z + dz);
        if (voxels[target] === AIR) voxels[target] = LEAVES;
      }
    }
  }
  return base + trunk;
}

function mesh(voxels: Uint8Array): Map<TextureName, BufferGeometry> {
  const read = (x: number, y: number, z: number) =>
    x < 0 || z < 0 || y < 0 || x >= WIDTH || z >= WIDTH || y >= HEIGHT ? AIR : voxels[index(x, y, z)]!;
  const solid = (x: number, y: number, z: number) => (read(x, y, z) === AIR ? 0 : 1);
  const buffers = new Map<
    TextureName,
    { position: number[]; normal: number[]; uv: number[]; color: number[]; index: number[] }
  >();

  for (let y = 0; y < HEIGHT; y++) {
    for (let z = 0; z < WIDTH; z++) {
      for (let x = 0; x < WIDTH; x++) {
        const block = read(x, y, z);
        if (block === AIR) continue;
        const tint = 0.93 + hash2(x + y * 57, z) * 0.12;
        for (const { normal, face, light, corners } of DIRECTIONS) {
          const [nx, ny, nz] = normal;
          if (solid(x + nx, y + ny, z + nz)) continue;
          // Outer walls and the underside of the world are never visible.
          if (y + ny < 0 || x + nx < 0 || z + nz < 0 || x + nx >= WIDTH || z + nz >= WIDTH) continue;

          const name = FACES[block as keyof typeof FACES][face];
          let buffer = buffers.get(name);
          if (!buffer) {
            buffer = { position: [], normal: [], uv: [], color: [], index: [] };
            buffers.set(name, buffer);
          }
          const start = buffer.position.length / 3;
          const ao = corners.map(([cx, cy, cz]) => {
            const offset = [cx * 2 - 1, cy * 2 - 1, cz * 2 - 1] as const;
            const px = x + nx;
            const py = y + ny;
            const pz = z + nz;
            const [a, b]: [Vec3, Vec3] = nx
              ? [[0, offset[1], 0], [0, 0, offset[2]]]
              : ny
                ? [[offset[0], 0, 0], [0, 0, offset[2]]]
                : [[offset[0], 0, 0], [0, offset[1], 0]];
            const side1 = solid(px + a[0], py + a[1], pz + a[2]);
            const side2 = solid(px + b[0], py + b[1], pz + b[2]);
            const corner = solid(px + a[0] + b[0], py + a[1] + b[1], pz + a[2] + b[2]);
            return side1 && side2 ? 0 : 3 - side1 - side2 - corner;
          });
          corners.forEach(([cx, cy, cz, u, v], i) => {
            buffer.position.push(x + cx - HALF, y + cy - GROUND, z + cz - HALF);
            buffer.normal.push(nx, ny, nz);
            buffer.uv.push(u, v);
            const value = AO_LIGHT[ao[i]!]! * light * tint;
            buffer.color.push(value, value, value);
          });
          // Pick the diagonal that keeps the ambient occlusion gradient smooth.
          const order =
            ao[0]! + ao[3]! > ao[1]! + ao[2]! ? [0, 1, 3, 0, 3, 2] : [0, 1, 2, 2, 1, 3];
          buffer.index.push(...order.map((i) => start + i));
        }
      }
    }
  }

  return new Map(
    [...buffers].map(([name, data]) => {
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new BufferAttribute(new Float32Array(data.position), 3));
      geometry.setAttribute("normal", new BufferAttribute(new Float32Array(data.normal), 3));
      geometry.setAttribute("uv", new BufferAttribute(new Float32Array(data.uv), 2));
      geometry.setAttribute("color", new BufferAttribute(new Float32Array(data.color), 3));
      geometry.setIndex(data.index);
      geometry.computeBoundingSphere();
      return [name, geometry];
    }),
  );
}

export function buildWorld(): World {
  const voxels = new Uint8Array(WIDTH * WIDTH * HEIGHT);
  const random = createRandom(2024);
  const plants: World["plants"] = [];
  const canopies: Vec3[] = [];
  const tiles: Vec3[] = [];
  const tops = new Int16Array(WIDTH * WIDTH);

  for (let z = 0; z < WIDTH; z++) {
    for (let x = 0; x < WIDTH; x++) {
      const wx = x - HALF;
      const wz = z - HALF;
      const plaza = Math.hypot(wx, wz) < PLAZA_RADIUS;
      const pond = !plaza && inPond(wx, wz);
      const shore = !plaza && inPond(wx, wz, 1.4);
      const top = GROUND + (pond ? -3 : surface(wx, wz)) - 1;
      for (let y = 0; y <= top; y++) {
        const depth = top - y;
        voxels[index(x, y, z)] =
          depth > 3 ? STONE : shore ? SAND : depth > 0 ? DIRT : top > GROUND + 9 ? STONE : GRASS;
      }
      if (plaza) {
        // The top layer of the plaza is made of loose blocks that react to the pointer.
        voxels[index(x, top, z)] = AIR;
        if (Math.hypot(wx, wz) > 0.5) tiles.push([wx + 0.5, -0.5, wz + 0.5]);
        else voxels[index(x, top, z)] = COBBLE;
      } else if (!pond && !shore && onPath(wx + 0.5, wz)) {
        voxels[index(x, top, z)] = random() < 0.25 ? COBBLE : GRAVEL;
      }
      tops[z * WIDTH + x] = top;
    }
  }

  const trees: [number, number][] = [[-9, -4], [-7, -12], [13, -7]];
  for (let attempt = 0; attempt < 400 && trees.length < 34; attempt++) {
    const x = Math.floor(random() * (WIDTH - 8)) + 4 - HALF;
    const z = Math.floor(random() * (WIDTH - 8)) + 4 - HALF;
    const clear = Math.hypot(x, z) > 13 && !(z < 0 && Math.abs(x - z * -0.35) < 6) && !(z > 4 && Math.abs(x) < 9 + z * 0.4) && !inPond(x, z, 3);
    if (clear && trees.every(([tx, tz]) => Math.hypot(tx - x, tz - z) > 5)) trees.push([x, z]);
  }
  for (const [x, z] of trees) {
    const vx = x + HALF;
    const vz = z + HALF;
    const base = tops[vz * WIDTH + vx]! + 1;
    if (base + 8 >= HEIGHT) continue;
    const crown = plantTree(voxels, vx, base, vz, random);
    if (Math.hypot(x, z) < 20) canopies.push([x + 0.5, crown - GROUND, z + 0.5]);
  }

  for (let z = 1; z < WIDTH - 1; z++) {
    for (let x = 1; x < WIDTH - 1; x++) {
      const top = tops[z * WIDTH + x]!;
      const wx = x - HALF + 0.5;
      const wz = z - HALF + 0.5;
      if (Math.hypot(wx, wz) > 26) continue;
      if (voxels[index(x, top, z)] !== GRASS || voxels[index(x, top + 1, z)] !== AIR) continue;
      if (random() > 0.16 + noise2(wx * 0.35, wz * 0.35) * 0.32) continue;
      plants.push({
        x: wx + (random() - 0.5) * 0.4,
        y: top + 1 - GROUND,
        z: wz + (random() - 0.5) * 0.4,
        flower: random() < 0.12,
        turn: random() * Math.PI,
      });
    }
  }

  return { geometries: mesh(voxels), plants, canopies, tiles };
}
