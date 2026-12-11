// A* pathfinding on the tile grid (8 directions, no corner cutting) + string-pulling.
export type P = { x: number; y: number };

export class Grid {
  blocked: Uint8Array;
  constructor(public S: number) { this.blocked = new Uint8Array(S * S); }
  isBlocked(x: number, y: number) {
    return x < 0 || y < 0 || x >= this.S || y >= this.S || this.blocked[y * this.S + x] > 0;
  }
}

class Heap {
  items: number[] = [];
  constructor(private f: Float32Array) {}
  get size() { return this.items.length; }
  push(n: number) {
    const a = this.items, f = this.f;
    a.push(n);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (f[a[p]] <= f[a[i]]) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop(): number {
    const a = this.items, f = this.f;
    const top = a[0];
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < a.length && f[a[l]] < f[a[m]]) m = l;
        if (r < a.length && f[a[r]] < f[a[m]]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/**
 * Finds a path of tile centers from (sx,sy) to the first tile satisfying goal().
 * If the goal is unreachable, returns a path to the explored tile closest to (hx,hy).
 */
export function findPath(grid: Grid, sx: number, sy: number, goal: (x: number, y: number) => boolean,
  hx: number, hy: number, maxIter = 4000): { path: P[]; reached: boolean } {
  const S = grid.S, N = S * S;
  sx = Math.max(0, Math.min(S - 1, sx));
  sy = Math.max(0, Math.min(S - 1, sy));
  const g = new Float32Array(N).fill(Infinity);
  const f = new Float32Array(N);
  const came = new Int32Array(N).fill(-1);
  const closed = new Uint8Array(N);
  const heap = new Heap(f);
  const h = (x: number, y: number) => {
    const dx = Math.abs(x + 0.5 - hx), dy = Math.abs(y + 0.5 - hy);
    return Math.max(dx, dy) + 0.4142 * Math.min(dx, dy);
  };
  const start = sy * S + sx;
  g[start] = 0;
  f[start] = h(sx, sy);
  heap.push(start);
  let best = start, bestH = f[start], found = -1, iter = 0;
  while (heap.size && iter++ < maxIter) {
    const cur = heap.pop();
    if (closed[cur]) continue;
    closed[cur] = 1;
    const cx = cur % S, cy = (cur / S) | 0;
    if (goal(cx, cy)) { found = cur; break; }
    const hh = h(cx, cy);
    if (hh < bestH) { bestH = hh; best = cur; }
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx, ny = cy + dy;
      if (grid.isBlocked(nx, ny)) continue;
      if (dx && dy && (grid.isBlocked(cx + dx, cy) || grid.isBlocked(cx, cy + dy))) continue;
      const n = ny * S + nx;
      if (closed[n]) continue;
      const ng = g[cur] + (dx && dy ? 1.4142 : 1);
      if (ng < g[n]) {
        g[n] = ng;
        came[n] = cur;
        f[n] = ng + h(nx, ny) * 1.05;
        heap.push(n);
      }
    }
  }
  const end = found >= 0 ? found : best;
  const path: P[] = [];
  for (let n = end; n !== start && n >= 0; n = came[n]) path.push({ x: (n % S) + 0.5, y: ((n / S) | 0) + 0.5 });
  path.reverse();
  return { path, reached: found >= 0 };
}

const OFFS = [[0, 0], [0.28, 0], [-0.28, 0], [0, 0.28], [0, -0.28]];
export function lineClear(grid: Grid, x0: number, y0: number, x1: number, y1: number) {
  const d = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(d / 0.2));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
    for (const [ox, oy] of OFFS) if (grid.isBlocked(Math.floor(x + ox), Math.floor(y + oy))) return false;
  }
  return true;
}

/** Removes unnecessary waypoints so units walk in straight lines where possible. */
export function smoothPath(grid: Grid, sx: number, sy: number, pts: P[]): P[] {
  if (pts.length < 2) return pts;
  const out: P[] = [];
  let ax = sx, ay = sy, i = 0;
  while (i < pts.length) {
    let j = Math.min(pts.length - 1, i + 10);
    while (j > i && !lineClear(grid, ax, ay, pts[j].x, pts[j].y)) j--;
    out.push(pts[j]);
    ax = pts[j].x; ay = pts[j].y;
    i = j + 1;
  }
  return out;
}
