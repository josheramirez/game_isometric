// "Great River Valley": the single hand-tuned, symmetric map.
// A winding river with three fords splits the valley; each side mirrors the other for fairness.
import { MAP_SIZE } from './config';
import { mulberry32 } from './iso';

export const GRASS = 0, DIRT = 1, WATER = 2, FORD = 3, SAND = 4;
export type ResKind = 'tree' | 'bush' | 'gold' | 'bison';
export const RES_AMOUNT: Record<ResKind, number> = { tree: 100, bush: 150, gold: 450, bison: 300 };

export interface ResSpawn { kind: ResKind; x: number; y: number }
export interface MapData {
  size: number;
  tiles: Uint8Array;
  variant: Uint8Array;
  res: ResSpawn[];
  /** Top-left tile of each team's 3x3 town center. [player, ai] */
  starts: { x: number; y: number }[];
}

export function generateMap(seed = 4242): MapData {
  const S = MAP_SIZE;
  const mid = S - 1;
  const rnd = mulberry32(seed);
  const tiles = new Uint8Array(S * S);
  const variant = new Uint8Array(S * S);
  const I = (x: number, y: number) => y * S + x;
  const inMap = (x: number, y: number) => x >= 0 && y >= 0 && x < S && y < S;

  // River along the anti-diagonal. wig() is odd so the map stays point-symmetric.
  const wig = (d: number) => 2.6 * Math.sin(d * 0.16) + 1.1 * Math.sin(d * 0.37);
  const fordAt = (d: number) => [0, 23, -23].some((c) => Math.abs(d - c) <= 2);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const d = x - y;
      const v = x + y - mid + wig(d);
      if (Math.abs(v) <= 1.7) tiles[I(x, y)] = fordAt(d) ? FORD : WATER;
      variant[I(x, y)] = Math.floor(rnd() * 4);
    }
  }
  // Sandy banks next to water.
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    if (tiles[I(x, y)] !== GRASS) continue;
    let near = false;
    for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (inMap(nx, ny) && tiles[I(nx, ny)] === WATER) { near = true; break; }
    }
    if (near) tiles[I(x, y)] = SAND;
  }

  // Ford neighbourhood: keep free of resources so crossings stay open.
  const nearFord = new Uint8Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    if (tiles[I(x, y)] !== FORD) continue;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      if (inMap(x + dx, y + dy)) nearFord[I(x + dx, y + dy)] = 1;
    }
  }

  const pStart = { x: S - 12, y: S - 12 };
  const cx = pStart.x + 1.5, cy = pStart.y + 1.5;
  // Dirt ground around both towns.
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dd = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
    if (dd < 4.2 + rnd() * 0.8 && tiles[I(x, y)] === GRASS) {
      tiles[I(x, y)] = DIRT;
      tiles[I(mid - x, mid - y)] = DIRT;
    } else if (tiles[I(x, y)] === GRASS && x + y > mid && rnd() < 0.035) {
      tiles[I(x, y)] = DIRT;
      if (tiles[I(mid - x, mid - y)] === GRASS) tiles[I(mid - x, mid - y)] = DIRT;
    }
  }

  const occ = new Uint8Array(S * S);
  const res: ResSpawn[] = [];
  const free = (x: number, y: number, clearance: number) => {
    if (!inMap(x, y)) return false;
    const t = tiles[I(x, y)];
    if (t === WATER || t === FORD) return false;
    if (occ[I(x, y)] || nearFord[I(x, y)]) return false;
    if (x + y <= mid + 2) return false; // generate on player half only, then mirror
    return Math.hypot(x + 0.5 - cx, y + 0.5 - cy) >= clearance;
  };
  const add = (kind: ResKind, x: number, y: number, clearance = 6) => {
    if (!free(x, y, clearance)) return false;
    occ[I(x, y)] = 1;
    occ[I(mid - x, mid - y)] = 1;
    res.push({ kind, x, y }, { kind, x: mid - x, y: mid - y });
    return true;
  };
  const blob = (kind: ResKind, bx: number, by: number, r: number, p: number, clearance = 7) => {
    for (let y = Math.floor(by - r); y <= by + r; y++) for (let x = Math.floor(bx - r); x <= bx + r; x++) {
      if (Math.hypot(x - bx, y - by) <= r && rnd() < p) add(kind, x, y, clearance);
    }
  };

  // --- Base resources (close to each town) ---
  for (const [x, y] of [[39, 50], [40, 50], [39, 51], [40, 51]]) add('gold', x, y, 5);
  for (const [x, y] of [[50, 39], [51, 39], [52, 39], [50, 40], [51, 40], [52, 40]]) add('bush', x, y, 5);
  for (const [x, y] of [[40, 41], [38, 44], [45, 38], [49, 47]]) add('bison', x, y, 5);
  blob('tree', 53.5, 47.5, 3.2, 0.85, 6.5);
  blob('tree', 47, 53.5, 2.8, 0.85, 6.5);
  blob('tree', 34, 50, 2.6, 0.8);
  blob('tree', 50, 33, 2.6, 0.8);

  // --- Scattered forests ---
  for (let i = 0; i < 26; i++) {
    const x = Math.floor(rnd() * S), y = Math.floor(rnd() * S);
    if (x + y < mid + 6 || Math.hypot(x - cx, y - cy) < 10) continue;
    blob('tree', x, y, 1.5 + rnd() * 2.2, 0.75);
  }
  // --- Contested resources in the middle of the valley ---
  const mids: [ResKind, number, number][] = [
    ['gold', 33, 30], ['gold', 30, 42], ['gold', 46, 22],
    ['bush', 38, 32], ['bison', 26, 36], ['bison', 36, 26], ['bison', 42, 36],
  ];
  for (const [kind, x, y] of mids) {
    const n = kind === 'gold' ? 4 : kind === 'bush' ? 5 : 3;
    let placed = 0;
    for (let tries = 0; placed < n && tries < 60; tries++) {
      const ox = Math.floor(rnd() * 4) - 1, oy = Math.floor(rnd() * 4) - 1;
      const sp = kind === 'bison' ? 2 : 1;
      if (add(kind, x + ox * sp, y + oy * sp, 9)) placed++;
    }
  }
  // --- Forest frame on the map edges ---
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const edge = Math.min(S - 1 - x, S - 1 - y);
    if (edge === 0 && rnd() < 0.75) add('tree', x, y, 5);
    else if (edge === 1 && rnd() < 0.35) add('tree', x, y, 5);
  }

  return { size: S, tiles, variant, res, starts: [pStart, { x: mid - pStart.x - 2, y: mid - pStart.y - 2 }] };
}
