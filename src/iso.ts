import { TILE_W, TILE_H } from './config';

const HW = TILE_W / 2;
const HH = TILE_H / 2;

/** Tile coordinates (floats) -> world pixel position. Tile (0,0) top corner is at world (0,0). */
export const isoX = (tx: number, ty: number) => (tx - ty) * HW;
export const isoY = (tx: number, ty: number) => (tx + ty) * HH;

/** World pixel position -> tile coordinates (floats). */
export function worldToTile(wx: number, wy: number) {
  const a = wx / HW;
  const b = wy / HH;
  return { x: (a + b) / 2, y: (b - a) / 2 };
}

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
