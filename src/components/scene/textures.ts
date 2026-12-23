import {
  ClampToEdgeWrapping,
  DataTexture,
  LinearMipmapLinearFilter,
  LinearFilter,
  MeshLambertMaterial,
  type MeshLambertMaterialParameters,
  MeshStandardMaterial,
  type MeshStandardMaterialParameters,
  NearestFilter,
  NearestMipmapLinearFilter,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
} from "three";
import { createRandom } from "./random";

const SIZE = 16;
const RELIEF = 4;

// [r, g, b, height 0..1, alpha 0..1]. Row 0 is the bottom of the face.
type Pixel = [number, number, number, number, number?];
type Painter = (x: number, y: number, random: () => number) => Pixel;
type Rgb = [number, number, number];

const shade = ([r, g, b]: Rgb, factor: number, height: number): Pixel => [
  r * factor,
  g * factor,
  b * factor,
  height,
];

function speckle(base: Rgb, spread: number): Painter {
  return (_x, _y, random) => {
    const value = random();
    return shade(base, 1 - spread / 2 + value * spread, value);
  };
}

const DIRT: Rgb = [134, 96, 67];
const GRASS: Rgb = [104, 152, 62];

const cobbleCells = (() => {
  const random = createRandom(11);
  return Array.from({ length: 11 }, () => [random() * SIZE, random() * SIZE, random()] as const);
})();

const cobble =
  (base: Rgb): Painter =>
  (x, y, random) => {
    let nearest = 99;
    let second = 99;
    let tone = 0;
    for (const [cx, cy, value] of cobbleCells) {
      const dx = Math.min(Math.abs(x - cx), SIZE - Math.abs(x - cx));
      const dy = Math.min(Math.abs(y - cy), SIZE - Math.abs(y - cy));
      const distance = Math.hypot(dx, dy);
      if (distance < nearest) {
        second = nearest;
        nearest = distance;
        tone = value;
      } else if (distance < second) second = distance;
    }
    const gap = second - nearest < 0.9;
    return gap
      ? shade(base, 0.66 + random() * 0.08, 0)
      : shade(base, 0.82 + tone * 0.3 + random() * 0.08, 0.6 + tone * 0.4);
  };

const PAINTERS = {
  grassTop: speckle(GRASS, 0.42),
  dirt: speckle(DIRT, 0.4),
  grassSide: (x, y, random) => {
    const edge = 12 + Math.floor(((x * 7919) % 13) / 5);
    return y >= edge ? speckle(GRASS, 0.42)(x, y, random) : speckle(DIRT, 0.4)(x, y, random);
  },
  sand: speckle([219, 205, 158], 0.14),
  gravel: (x, y, random) => {
    const value = random();
    return shade(value > 0.7 ? [150, 138, 130] : [122, 116, 112], 0.8 + value * 0.35, value);
  },
  stone: (x, y, random) => {
    const band = Math.sin(y * 1.9 + Math.sin(x * 0.8) * 1.4) > 0.72 ? -0.14 : 0;
    const value = random();
    return shade([128, 129, 132], 0.92 + band + value * 0.14, band ? 0.1 : 0.5 + value * 0.3);
  },
  cobble: cobble([136, 137, 140]),
  logSide: (x, _y, random) => {
    const groove = [0, 3, 4, 8, 11, 12, 15].includes(x);
    return shade([112, 84, 50], (groove ? 0.62 : 0.95) + random() * 0.18, groove ? 0 : 0.8);
  },
  logTop: (x, y, random) => {
    const ring = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
    if (ring > 6.6) return shade([112, 84, 50], 0.8 + random() * 0.15, 1);
    return shade([184, 148, 92], Math.floor(ring) % 2 ? 0.82 : 1, Math.floor(ring) % 2 ? 0.2 : 0.6);
  },
  leaves: (_x, _y, random) => {
    const value = random();
    const pixel = shade([72, 118, 44], 0.55 + value * 0.8, value);
    return [pixel[0], pixel[1], pixel[2], pixel[3], value < 0.17 ? 0 : 1];
  },
  planks: (x, y, random) => {
    const row = Math.floor(y / 4);
    const seam = y % 4 === 0 || x === (row % 2 ? 4 : 12);
    return shade([172, 136, 82], (seam ? 0.6 : 0.92) + random() * 0.14, seam ? 0 : 0.7);
  },
  redMetal: (x, y, random) => {
    const rim = x === 0 || y === 0 || x === 15 || y === 15;
    const rivet = (x === 2 || x === 13) && (y === 2 || y === 13);
    return shade([188, 48, 40], (rim ? 0.72 : rivet ? 1.3 : 0.96) + random() * 0.08, rivet ? 1 : rim ? 0 : 0.5);
  },
  darkMetal: (x, y, random) =>
    shade([64, 67, 74], (x % 8 === 0 || y % 8 === 0 ? 0.7 : 1) + random() * 0.16, x % 8 && y % 8 ? 0.6 : 0),
  paper: (x, y, random) => {
    const slope = Math.abs(x - 7.5);
    const fold = Math.abs(15 - slope - y) < 0.8 && y > 6;
    const seal = Math.abs(x - 7.5) < 2 && y > 6 && y < 10;
    if (seal) return shade([206, 60, 48], 1, 1);
    return shade([240, 232, 210], (fold ? 0.68 : 1) - random() * 0.05, fold ? 0 : 0.6);
  },
  lantern: (x, y, random) => {
    const frame = x < 2 || x > 13 || y < 2 || y > 13;
    return frame ? shade([58, 60, 68], 0.9 + random() * 0.2, 1) : shade([255, 206, 110], 0.85 + random() * 0.2, 0);
  },
} satisfies Record<string, Painter>;

export type TextureName = keyof typeof PAINTERS;

function paint(name: TextureName) {
  const random = createRandom([...name].reduce((sum, char) => sum * 31 + char.charCodeAt(0), 7));
  const color = new Uint8Array(SIZE * SIZE * 4);
  const heights = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const [r, g, b, height, alpha = 1] = PAINTERS[name](x, y, random);
      const index = y * SIZE + x;
      color.set([r, g, b].map((v) => Math.min(255, Math.max(0, v))), index * 4);
      color[index * 4 + 3] = alpha * 255;
      heights[index] = height;
    }
  }
  return { color, heights };
}

function colorTexture(data: Uint8Array<ArrayBuffer>): DataTexture {
  const texture = new DataTexture(data, SIZE, SIZE, RGBAFormat);
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestMipmapLinearFilter;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

// Bevels the edges between texels of different height, so every pixel catches the light.
function normalTexture(heights: Float32Array): DataTexture {
  const size = SIZE * RELIEF;
  const data = new Uint8Array(size * size * 4);
  const at = (x: number, y: number) => heights[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)]!;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tx = Math.floor(x / RELIEF);
      const ty = Math.floor(y / RELIEF);
      const height = at(tx, ty);
      const drop = (dx: number, dy: number) => Math.max(0, height - at(tx + dx, ty + dy));
      let nx = 0;
      let ny = 0;
      if (x % RELIEF === 0) nx = -drop(-1, 0);
      if (x % RELIEF === RELIEF - 1) nx = drop(1, 0);
      if (y % RELIEF === 0) ny = -drop(0, -1);
      if (y % RELIEF === RELIEF - 1) ny = drop(0, 1);
      const length = Math.hypot(nx * 1.6, ny * 1.6, 1);
      const index = (y * size + x) * 4;
      data[index] = ((nx * 1.6) / length) * 127 + 128;
      data[index + 1] = ((ny * 1.6) / length) * 127 + 128;
      data[index + 2] = (1 / length) * 127 + 128;
      data[index + 3] = 255;
    }
  }
  const texture = new DataTexture(data, size, size, RGBAFormat);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

const cache = new Map<TextureName, { map: DataTexture; normalMap: DataTexture }>();

export function blockTextures(name: TextureName) {
  let textures = cache.get(name);
  if (!textures) {
    const { color, heights } = paint(name);
    textures = { map: colorTexture(color), normalMap: normalTexture(heights) };
    cache.set(name, textures);
  }
  return textures;
}

export function blockMaterial(name: TextureName, options: MeshStandardMaterialParameters = {}) {
  return new MeshStandardMaterial({ ...blockTextures(name), roughness: 0.92, ...options });
}

// Much cheaper to shade than blockMaterial. Used for everything that fills the screen.
export function groundMaterial(name: TextureName, options: MeshLambertMaterialParameters = {}) {
  return new MeshLambertMaterial({ ...blockTextures(name), ...options });
}

export function plantTexture(kind: "grass" | "flower"): DataTexture {
  const random = createRandom(kind === "grass" ? 5 : 9);
  const data = new Uint8Array(SIZE * SIZE * 4);
  const put = (x: number, y: number, rgb: Rgb) => {
    if (x < 0 || x >= SIZE || y < 0 || y >= SIZE) return;
    data.set([...rgb, 255], (y * SIZE + x) * 4);
  };
  if (kind === "grass") {
    for (let blade = 0; blade < 11; blade++) {
      const x = 1 + Math.floor(random() * 14);
      const height = 5 + Math.floor(random() * 9);
      const lean = random() - 0.5;
      const tone = 0.75 + random() * 0.4;
      for (let y = 0; y < height; y++) {
        const light = tone * (0.7 + (y / height) * 0.45);
        put(Math.round(x + (lean * y) / 2.5), y, [98 * light, 146 * light, 58 * light]);
      }
    }
  } else {
    for (let y = 0; y < 9; y++) put(7, y, [70, 116, 48]);
    put(8, 3, [82, 130, 54]);
    put(9, 4, [82, 130, 54]);
    for (const [x, y] of [[6, 9], [7, 9], [8, 9], [5, 10], [6, 10], [8, 10], [9, 10], [6, 11], [7, 11], [8, 11]] as const) {
      put(x, y, [238, 236, 226]);
    }
    put(7, 10, [240, 186, 60]);
  }
  const texture = colorTexture(data);
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
  return texture;
}
