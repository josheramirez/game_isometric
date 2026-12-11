// All game art is drawn procedurally here, so the game ships with zero image assets.
import Phaser from 'phaser';
import { BuildingKind, Faction, FACTIONS, TEAM_COLORS, UnitKind } from './config';
import { mulberry32 } from './iso';

type G = Phaser.GameObjects.Graphics;

export const BUILDING_EXTRA: Record<BuildingKind, number> = {
  center: 96, house: 76, camp: 46, farm: 28, barracks: 76, stable: 56, tower: 110,
};

function gen(scene: Phaser.Scene, key: string, w: number, h: number, draw: (g: G) => void) {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  draw(g);
  g.generateTexture(key, w, h);
  g.destroy();
}

export function shade(c: number, f: number): number {
  const r = Math.min(255, Math.max(0, Math.round(((c >> 16) & 255) * f)));
  const g = Math.min(255, Math.max(0, Math.round(((c >> 8) & 255) * f)));
  const b = Math.min(255, Math.max(0, Math.round((c & 255) * f)));
  return (r << 16) | (g << 8) | b;
}

// ---------------------------------------------------------------- terrain
function tile(scene: Phaser.Scene, key: string, base: number, seed: number,
  specks: { c: number; n: number; w: number; h: number; a?: number }[]) {
  gen(scene, key, 66, 34, (g) => {
    g.fillStyle(base, 1);
    g.fillPoints([{ x: 33, y: 0 }, { x: 66, y: 17 }, { x: 33, y: 34 }, { x: 0, y: 17 }], true);
    const r = mulberry32(seed);
    for (const s of specks) {
      g.fillStyle(s.c, s.a ?? 1);
      for (let i = 0; i < s.n; i++) {
        const x = r() * 66, y = r() * 34;
        if (Math.abs(x - 33) / 33 + Math.abs(y - 17) / 17 > 0.82) continue;
        g.fillRect(x, y, s.w, s.h);
      }
    }
  });
}

function makeTerrain(scene: Phaser.Scene) {
  const grass = [0x5b8f3b, 0x61963f, 0x578a39, 0x5e933e];
  grass.forEach((c, i) => tile(scene, `t_grass_${i}`, c, 10 + i, [
    { c: shade(c, 0.82), n: 26, w: 1, h: 3 },
    { c: shade(c, 1.18), n: 18, w: 1, h: 2 },
    { c: 0xe8e070, n: i === 1 ? 3 : 0, w: 1.5, h: 1.5 },
  ]));
  [0x8b7350, 0x87704c, 0x8f7653, 0x846d49].forEach((c, i) => tile(scene, `t_dirt_${i}`, c, 30 + i, [
    { c: shade(c, 0.8), n: 22, w: 2, h: 1 }, { c: shade(c, 1.2), n: 14, w: 1.5, h: 1.5 },
  ]));
  [0xc9b47c, 0xc4af77, 0xcdb880, 0xc6b17a].forEach((c, i) => tile(scene, `t_sand_${i}`, c, 40 + i, [
    { c: shade(c, 0.88), n: 22, w: 1.5, h: 1 }, { c: 0xe9dcae, n: 10, w: 1, h: 1 },
  ]));
  [0x2b6aa0, 0x2d6ea5, 0x29669b, 0x2c6ca2].forEach((c, i) => tile(scene, `t_water_${i}`, c, 50 + i, [
    { c: 0x3f86bf, n: 14, w: 6, h: 1 }, { c: 0x9fd0f0, n: 4, w: 3, h: 1, a: 0.8 },
  ]));
  [0x5a96a8, 0x5c99aa, 0x5893a5, 0x5b97a9].forEach((c, i) => tile(scene, `t_ford_${i}`, c, 60 + i, [
    { c: 0xc8b27a, n: 22, w: 2, h: 1.5, a: 0.7 }, { c: 0x8fc7da, n: 10, w: 5, h: 1 }, { c: 0x6f6a60, n: 6, w: 2, h: 2 },
  ]));
}

// ---------------------------------------------------------------- resources
function makeResources(scene: Phaser.Scene) {
  const pine = (key: string, dark: number, light: number) => gen(scene, key, 44, 72, (g) => {
    g.fillStyle(0x000000, 0.22); g.fillEllipse(22, 64, 28, 9);
    g.fillStyle(0x5b3a1e, 1); g.fillRect(20, 52, 4, 13);
    const layers: [number, number, number][] = [[24, 57, 18], [12, 44, 14.5], [2, 30, 11]];
    for (const [apex, base, hw] of layers) {
      g.fillStyle(dark, 1); g.fillTriangle(22, apex, 22 - hw, base, 22 + hw, base);
      g.fillStyle(light, 1); g.fillTriangle(22, apex, 22 - hw, base, 22 - 1, base);
    }
  });
  pine('tree_0', 0x1f5a2c, 0x2e7a3a);
  pine('tree_1', 0x24603a, 0x357f47);
  gen(scene, 'tree_2', 44, 72, (g) => {
    g.fillStyle(0x000000, 0.22); g.fillEllipse(22, 64, 30, 9);
    g.fillStyle(0x5b3a1e, 1); g.fillRect(19, 40, 6, 25);
    const blobs: [number, number, number][] = [[22, 24, 14], [13, 33, 10], [31, 33, 10], [22, 38, 11], [16, 18, 8], [29, 19, 8]];
    g.fillStyle(0x2b6e2c, 1); blobs.forEach(([x, y, r]) => g.fillCircle(x, y, r));
    g.fillStyle(0x3f8a38, 1); blobs.forEach(([x, y, r]) => g.fillCircle(x - r * 0.3, y - r * 0.3, r * 0.6));
    g.fillStyle(0x5aa848, 0.7); blobs.forEach(([x, y, r]) => g.fillCircle(x - r * 0.45, y - r * 0.45, r * 0.25));
  });
  gen(scene, 'bush', 34, 28, (g) => {
    g.fillStyle(0x000000, 0.22); g.fillEllipse(17, 23, 30, 8);
    g.fillStyle(0x2c6a2a, 1); [[10, 16, 8], [22, 15, 9], [16, 10, 8]].forEach(([x, y, r]) => g.fillCircle(x, y, r));
    g.fillStyle(0x3b8236, 1); [[9, 13, 4], [20, 11, 5], [15, 7, 4]].forEach(([x, y, r]) => g.fillCircle(x, y, r));
    const r = mulberry32(7);
    for (let i = 0; i < 16; i++) {
      g.fillStyle(i % 3 ? 0xc2185b : 0x6a1b9a, 1);
      g.fillCircle(5 + r() * 24, 5 + r() * 15, 1.6);
    }
  });
  gen(scene, 'gold', 50, 38, (g) => {
    g.fillStyle(0x000000, 0.25); g.fillEllipse(25, 31, 46, 12);
    g.fillStyle(0x7a7570, 1); g.fillPoints([{ x: 4, y: 30 }, { x: 10, y: 14 }, { x: 22, y: 8 }, { x: 34, y: 12 }, { x: 46, y: 28 }, { x: 30, y: 35 }], true);
    g.fillStyle(0x9a958e, 1); g.fillPoints([{ x: 10, y: 14 }, { x: 22, y: 8 }, { x: 26, y: 20 }, { x: 12, y: 26 }], true);
    g.fillStyle(0x625e59, 1); g.fillPoints([{ x: 34, y: 12 }, { x: 46, y: 28 }, { x: 30, y: 35 }, { x: 28, y: 22 }], true);
    const r = mulberry32(3);
    for (let i = 0; i < 12; i++) {
      const x = 10 + r() * 30, y = 12 + r() * 18;
      g.fillStyle(0xf5c542, 1); g.fillRect(x, y, 3 + r() * 3, 2 + r() * 2);
      g.fillStyle(0xfff2a8, 1); g.fillRect(x, y, 1.5, 1);
    }
  });
  gen(scene, 'bison', 42, 32, (g) => {
    g.fillStyle(0x000000, 0.25); g.fillEllipse(21, 28, 34, 8);
    g.fillStyle(0x2a1c12, 1);
    [[10, 20], [15, 21], [26, 21], [31, 20]].forEach(([x, y]) => g.fillRect(x, y, 3, 8));
    g.fillStyle(0x5a3b22, 1); g.fillEllipse(19, 17, 26, 14);
    g.fillStyle(0x3d2614, 1); g.fillEllipse(28, 13, 15, 15);
    g.fillStyle(0x2a1c12, 1); g.fillEllipse(35, 18, 9, 9);
    g.fillStyle(0xe8e0c8, 1); g.fillTriangle(33, 13, 31, 9, 34, 12); g.fillTriangle(38, 13, 40, 9, 37, 12);
    g.lineStyle(2, 0x3d2614, 1); g.lineBetween(6, 15, 3, 21);
  });
}

// ---------------------------------------------------------------- units
const SKIN = { native: 0xa86a42, conqueror: 0xe8b894 };

interface HumanOpts { faction: Faction; kind: UnitKind; team: number; cx: number; foot: number; mounted?: boolean }

function drawHuman(g: G, o: HumanOpts) {
  const { cx, foot } = o;
  const team = TEAM_COLORS[o.team];
  const nat = o.faction === 'native';
  const skin = SKIN[o.faction];
  if (!o.mounted) {
    g.fillStyle(0x000000, 0.28); g.fillEllipse(cx, foot, 18, 6);
    // legs
    const legs = nat ? 0x9a7148 : o.kind === 'villager' ? 0x5a4a3a : 0x34344a;
    g.fillStyle(legs, 1); g.fillRect(cx - 4, foot - 11, 3, 10); g.fillRect(cx + 1, foot - 11, 3, 10);
    g.fillStyle(nat ? 0x5a3a22 : 0x1e1a16, 1); g.fillRect(cx - 5, foot - 2, 4, 2); g.fillRect(cx + 1, foot - 2, 4, 2);
  } else {
    g.fillStyle(nat ? 0x9a7148 : 0x34344a, 1); g.fillRect(cx - 1, foot - 11, 3, 9);
  }
  const top = foot - 22;
  // torso
  if (nat) {
    if (o.kind === 'villager') {
      g.fillStyle(0xc29a6b, 1); g.fillRect(cx - 5, top, 10, 13);
      g.fillStyle(team, 1); g.fillRect(cx - 5, top + 10, 10, 2); g.fillRect(cx - 5, top + 3, 10, 1.5);
    } else {
      g.fillStyle(skin, 1); g.fillRect(cx - 5, top, 10, 12);
      g.lineStyle(2.4, team, 1); g.lineBetween(cx - 5, top + 1, cx + 5, top + 9);
      g.fillStyle(team, 1); g.fillRect(cx - 4, top + 10, 8, 5);
      g.fillStyle(0xffffff, 0.8); g.fillRect(cx - 3, top + 4, 2, 1); // war paint
    }
  } else {
    g.fillStyle(o.kind === 'villager' ? 0x8a6d4b : team, 1); g.fillRect(cx - 5, top, 10, 12);
    if (o.kind === 'villager') { g.fillStyle(team, 1); g.fillRect(cx - 5, top + 2, 10, 3); }
    if (o.kind === 'melee' || o.kind === 'cavalry') {
      g.fillStyle(0xb8bec5, 1); g.fillRect(cx - 4, top + 1, 8, 7);
      g.fillStyle(0xe2e6ea, 1); g.fillRect(cx - 3, top + 2, 2, 4);
    }
    g.fillStyle(0x3b2a1a, 1); g.fillRect(cx - 5, top + 9, 10, 2);
  }
  // arms
  g.fillStyle(nat ? skin : o.kind === 'villager' ? 0x8a6d4b : shade(team, 0.85), 1);
  g.fillRect(cx - 7, top + 1, 2, 9); g.fillRect(cx + 5, top + 1, 2, 9);
  g.fillStyle(skin, 1); g.fillRect(cx + 5, top + 9, 2, 2); g.fillRect(cx - 7, top + 9, 2, 2);
  // head
  const hy = top - 5;
  g.fillStyle(skin, 1); g.fillCircle(cx, hy, 4.5);
  if (nat) {
    g.fillStyle(0x151515, 1); g.fillEllipse(cx - 1, hy - 2.5, 10, 5); g.fillRect(cx - 5, hy - 2, 3, 10);
    g.fillStyle(team, 1); g.fillRect(cx - 4.5, hy - 2, 9, 1.6);
    if (o.kind !== 'villager') {
      g.fillStyle(0xf5f0e1, 1); g.fillTriangle(cx - 2, hy - 3, cx - 5, hy - 14, cx, hy - 4);
      g.fillStyle(0x2a1a10, 1); g.fillTriangle(cx - 4.2, hy - 11, cx - 5, hy - 14, cx - 3.2, hy - 11.5);
    }
  } else if (o.kind === 'villager') {
    g.fillStyle(0x3b2a1a, 1); g.fillEllipse(cx, hy - 3, 14, 3.5); g.fillRect(cx - 3.5, hy - 8, 7, 5);
  } else {
    g.fillStyle(0xaeb4ba, 1); g.fillEllipse(cx, hy - 3, 14, 3.6); g.fillEllipse(cx, hy - 5, 8, 7);
    g.fillStyle(0xd9dde1, 1); g.fillTriangle(cx - 3, hy - 7, cx + 3, hy - 7, cx, hy - 11);
    g.fillStyle(team, 1); g.fillRect(cx - 1, hy - 13, 2, 3);
  }
  // weapons / tools
  const wood = 0x6b4a2a;
  const hx = cx + 6, hyy = top + 8;
  switch (o.kind) {
    case 'villager':
      if (nat) {
        g.fillStyle(0xb08a4a, 1); g.fillRect(cx - 10, top, 5, 9);
        g.lineStyle(1, 0x7a5a2a, 1); g.lineBetween(cx - 10, top + 3, cx - 5, top + 3); g.lineBetween(cx - 10, top + 6, cx - 5, top + 6);
        g.lineStyle(1.5, wood, 1); g.lineBetween(hx, hyy + 2, hx + 3, hyy - 10);
      } else {
        g.lineStyle(1.6, wood, 1); g.lineBetween(hx, hyy + 3, hx + 3, hyy - 10);
        g.fillStyle(0x9aa0a6, 1); g.fillRect(hx + 1, hyy - 11, 5, 3);
      }
      break;
    case 'melee':
      if (nat) {
        g.lineStyle(2, wood, 1); g.lineBetween(hx, hyy + 2, hx + 4, hyy - 10);
        g.fillStyle(0x8f949a, 1); g.fillTriangle(hx + 2, hyy - 11, hx + 8, hyy - 9, hx + 4, hyy - 6);
        g.fillStyle(team, 1); g.fillRect(hx + 3, hyy - 5, 2, 2);
      } else {
        g.lineStyle(1.6, wood, 1); g.lineBetween(hx + 1, foot, hx + 1, 1);
        g.fillStyle(0xd0d4d8, 1); g.fillTriangle(hx - 1, 5, hx + 3, 5, hx + 1, -1);
      }
      break;
    case 'ranged':
      if (nat) {
        g.fillStyle(0x8a5a2b, 1); g.fillRect(cx - 9, top - 3, 3, 10);
        g.lineStyle(1, 0xd8c8a8, 1); g.lineBetween(cx - 8, top - 6, cx - 8, top - 2); g.lineBetween(cx - 7, top - 6, cx - 6, top - 2);
        g.lineStyle(1.8, 0x7a5230, 1); g.beginPath(); g.arc(hx - 1, hyy - 4, 10, -1.25, 1.25); g.strokePath();
        g.lineStyle(0.8, 0xeeeeee, 1);
        g.lineBetween(hx - 1 + 10 * Math.cos(-1.25), hyy - 4 + 10 * Math.sin(-1.25), hx - 1 + 10 * Math.cos(1.25), hyy - 4 + 10 * Math.sin(1.25));
      } else {
        g.lineStyle(2.2, 0x4a3220, 1); g.lineBetween(hx - 3, hyy + 2, hx + 7, hyy - 10);
        g.lineStyle(1.4, 0x555555, 1); g.lineBetween(hx + 4, hyy - 6, hx + 10, hyy - 14);
        g.fillStyle(0xf0e0c0, 1); g.fillRect(cx - 6, top + 1, 2, 2); g.fillRect(cx - 3, top + 1, 2, 2);
      }
      break;
    case 'cavalry':
      if (nat) {
        g.lineStyle(1.6, wood, 1); g.lineBetween(hx - 4, hyy + 6, hx + 8, hyy - 16);
        g.fillStyle(0x8f949a, 1); g.fillTriangle(hx + 6, hyy - 15, hx + 10, hyy - 17, hx + 9, hyy - 13);
        g.fillStyle(0xf5f0e1, 1); g.fillRect(hx + 4, hyy - 12, 2, 3);
      } else {
        g.lineStyle(2.2, 0x8a6a4a, 1); g.lineBetween(hx - 6, hyy + 6, hx + 16, hyy - 16);
        g.fillStyle(0xd0d4d8, 1); g.fillTriangle(hx + 14, hyy - 17, hx + 18, hyy - 19, hx + 17, hyy - 14);
        g.fillStyle(team, 1); g.fillTriangle(hx + 10, hyy - 12, hx + 14, hyy - 16, hx + 6, hyy - 16);
      }
      break;
  }
}

function drawHorse(g: G, faction: Faction, team: number) {
  const nat = faction === 'native';
  const body = nat ? 0xe6dccb : 0x4a3020;
  const dark = nat ? 0x6a4428 : 0x2a1a10;
  g.fillStyle(0x000000, 0.28); g.fillEllipse(23, 42, 36, 8);
  g.fillStyle(shade(body, 0.75), 1);
  [[10, 30], [15, 31], [29, 31], [34, 30]].forEach(([x, y]) => g.fillRect(x, y, 3, 11));
  g.fillStyle(dark, 1); g.lineStyle(3, dark, 1); g.lineBetween(9, 25, 5, 36);
  g.fillStyle(body, 1); g.fillEllipse(22, 27, 28, 13);
  g.fillTriangle(30, 25, 36, 12, 40, 20);
  g.fillEllipse(39, 14, 10, 6);
  g.fillStyle(dark, 1); g.fillTriangle(31, 21, 35, 11, 33, 23);
  if (nat) {
    g.fillStyle(0x7a4a2a, 1); g.fillEllipse(14, 26, 8, 6); g.fillEllipse(26, 30, 7, 5); g.fillEllipse(37, 14, 4, 4);
    g.fillStyle(TEAM_COLORS[team], 1); g.fillCircle(17, 30, 2); g.fillRect(19, 20, 9, 4);
  } else {
    g.fillStyle(TEAM_COLORS[team], 1); g.fillRect(12, 22, 19, 9);
    g.fillStyle(0xf0d060, 1); g.fillRect(12, 30, 19, 1.5);
    g.fillStyle(0x9aa0a6, 1); g.fillEllipse(39, 13, 7, 4);
  }
}

function makeUnits(scene: Phaser.Scene) {
  for (const faction of ['native', 'conqueror'] as Faction[]) {
    for (const team of [0, 1]) {
      for (const kind of ['villager', 'melee', 'ranged'] as UnitKind[]) {
        gen(scene, `u_${faction}_${kind}_${team}`, 32, 44, (g) => drawHuman(g, { faction, kind, team, cx: 15, foot: 41 }));
      }
      gen(scene, `u_${faction}_cavalry_${team}`, 48, 46, (g) => {
        drawHorse(g, faction, team);
        drawHuman(g, { faction, kind: 'cavalry', team, cx: 21, foot: 33, mounted: true });
      });
    }
  }
}

// ---------------------------------------------------------------- buildings
type V3 = [number, number, number];

class Iso {
  constructor(public g: G, public ox: number, public oy: number) {}
  p(u: number, v: number, z = 0) { return { x: this.ox + (u - v) * 32, y: this.oy + (u + v) * 16 - z }; }
  poly(color: number, pts: V3[], alpha = 1) {
    this.g.fillStyle(color, alpha);
    this.g.fillPoints(pts.map(([u, v, z]) => this.p(u, v, z)), true);
  }
  ground(s: number, color: number, inset = 0.04, alpha = 1) {
    this.poly(color, [[inset, inset, 0], [s - inset, inset, 0], [s - inset, s - inset, 0], [inset, s - inset, 0]], alpha);
  }
  box(u0: number, v0: number, u1: number, v1: number, z0: number, z1: number, top: number, left: number, right: number) {
    this.poly(left, [[u0, v1, z0], [u1, v1, z0], [u1, v1, z1], [u0, v1, z1]]);
    this.poly(right, [[u1, v0, z0], [u1, v1, z0], [u1, v1, z1], [u1, v0, z1]]);
    this.poly(top, [[u0, v0, z1], [u1, v0, z1], [u1, v1, z1], [u0, v1, z1]]);
  }
  /** Gable roof with ridge running along the u axis. */
  gableU(u0: number, v0: number, u1: number, v1: number, z: number, h: number, front: number, back: number, end: number, over = 0.1) {
    const vm = (v0 + v1) / 2;
    u0 -= over; v0 -= over; u1 += over; v1 += over;
    this.poly(back, [[u0, v0, z], [u1, v0, z], [u1, vm, z + h], [u0, vm, z + h]]);
    this.poly(front, [[u0, v1, z], [u1, v1, z], [u1, vm, z + h], [u0, vm, z + h]]);
    this.poly(end, [[u1 - over, v0 + over, z], [u1 - over, v1 - over, z], [u1 - over, vm, z + h - 1]]);
  }
  ellipsePts(cu: number, cv: number, r: number, z: number, n = 20) {
    const out: { x: number; y: number }[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      out.push(this.p(cu + Math.cos(a) * r, cv + Math.sin(a) * r, z));
    }
    return out;
  }
  cone(cu: number, cv: number, r: number, h: number, light: number, dark: number, z0 = 0) {
    const g = this.g;
    const apex = this.p(cu, cv, z0 + h);
    const c = this.p(cu, cv, z0);
    const rx = r * 32 * Math.SQRT2, ry = r * 16 * Math.SQRT2;
    g.fillStyle(light, 1); g.fillEllipse(c.x, c.y, rx * 2, ry * 2);
    g.fillTriangle(apex.x, apex.y, c.x - rx, c.y, c.x, c.y + ry);
    g.fillStyle(dark, 1); g.fillTriangle(apex.x, apex.y, c.x, c.y + ry, c.x + rx, c.y);
    const lower: { x: number; y: number }[] = [];
    for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI / 2; lower.push({ x: c.x + Math.cos(a) * rx, y: c.y + Math.sin(a) * ry }); }
    lower.push({ x: c.x, y: c.y }); g.fillPoints(lower, true);
    return { apex, c, rx, ry };
  }
  dome(cu: number, cv: number, r: number, h: number, light: number, dark: number, stripe: number) {
    const g = this.g;
    const c = this.p(cu, cv, 0);
    const rx = r * 32 * Math.SQRT2, ry = r * 16 * Math.SQRT2;
    const shape = (a0: number, a1: number) => {
      const pts: { x: number; y: number }[] = [];
      for (let i = 0; i <= 16; i++) { const a = a0 + (a1 - a0) * (i / 16); pts.push({ x: c.x + Math.cos(a) * rx, y: c.y - Math.sin(a) * h }); }
      for (let i = 0; i <= 16; i++) { const a = a1 + (a0 - a1) * (i / 16); pts.push({ x: c.x + Math.cos(a) * rx, y: c.y + Math.abs(Math.sin(a)) * ry * 0.999 }); }
      return pts;
    };
    g.fillStyle(light, 1); g.fillPoints(shape(Math.PI / 2, Math.PI), true);
    g.fillStyle(dark, 1); g.fillPoints(shape(0, Math.PI / 2), true);
    g.lineStyle(1.5, stripe, 0.8);
    for (let k = 1; k <= 3; k++) {
      const yy = (k / 4);
      const pts: { x: number; y: number }[] = [];
      for (let i = 0; i <= 20; i++) {
        const a = Math.PI * (i / 20);
        const w = Math.sqrt(1 - yy * yy);
        pts.push({ x: c.x + Math.cos(a) * rx * w, y: c.y - yy * h + Math.sin(a) * ry * w });
      }
      g.strokePoints(pts, false);
    }
    return { c, rx, ry };
  }
  pole(u: number, v: number, z0: number, z1: number, color: number, w = 2) {
    const a = this.p(u, v, z0), b = this.p(u, v, z1);
    this.g.lineStyle(w, color, 1); this.g.lineBetween(a.x, a.y, b.x, b.y);
  }
  line(a: V3, b: V3, color: number, w = 1.5) {
    const p = this.p(...a), q = this.p(...b);
    this.g.lineStyle(w, color, 1); this.g.lineBetween(p.x, p.y, q.x, q.y);
  }
  flag(u: number, v: number, z0: number, h: number, team: number) {
    this.pole(u, v, z0, z0 + h, 0x4a3420, 2);
    const t = this.p(u, v, z0 + h);
    this.g.fillStyle(TEAM_COLORS[team], 1);
    this.g.fillPoints([{ x: t.x, y: t.y }, { x: t.x + 16, y: t.y + 4 }, { x: t.x + 13, y: t.y + 7 }, { x: t.x + 16, y: t.y + 10 }, { x: t.x, y: t.y + 11 }], true);
    this.g.fillStyle(0xffffff, 0.25); this.g.fillRect(t.x, t.y + 1, 12, 2);
  }
}

function drawField(iso: Iso, s: number, faction: Faction, team: number) {
  const g = iso.g;
  iso.ground(s, 0x6b4a2a, 0.06);
  for (let i = 0; i < 6; i++) {
    const v = 0.35 + i * 0.47;
    iso.line([0.2, v, 0], [s - 0.2, v, 0], 0x553a20, 3);
    for (let u = 0.3; u < s - 0.2; u += 0.32) {
      const p = iso.p(u, v, 0);
      if (faction === 'native') {
        g.lineStyle(1.6, 0x3f8f2f, 1); g.lineBetween(p.x, p.y, p.x, p.y - 13);
        g.fillStyle(0x5aa83f, 1); g.fillTriangle(p.x, p.y - 8, p.x + 5, p.y - 11, p.x + 1, p.y - 6);
        g.fillStyle(0xf2c94c, 1); g.fillRect(p.x - 1.5, p.y - 11, 2, 3);
        if (((u * 10) | 0) % 3 === 0) { g.fillStyle(0xe08a2a, 1); g.fillCircle(p.x + 3, p.y - 1, 2.2); }
      } else {
        g.fillStyle(0xd8b54a, 1);
        for (let k = -2; k <= 2; k++) g.fillRect(p.x + k * 1.6, p.y - 9 + Math.abs(k), 1, 9 - Math.abs(k));
        g.fillStyle(0xf0d070, 1); g.fillRect(p.x - 1, p.y - 10, 2, 2);
      }
    }
  }
  iso.flag(0.2, 0.2, 0, 18, team);
}

function drawNative(iso: Iso, kind: BuildingKind, s: number, team: number) {
  const g = iso.g;
  const bark = 0x7a5a3a, barkD = 0x5a4028, barkL = 0x93704a, hide = 0xd9c39a, hideD = 0xb39a72;
  const T = TEAM_COLORS[team];
  switch (kind) {
    case 'center': {
      iso.ground(s, 0x9b7f55);
      iso.cone(2.45, 0.55, 0.42, 40, hide, hideD);
      iso.cone(0.55, 0.6, 0.38, 36, hide, hideD);
      // longhouse with a barrel roof
      const u0 = 0.45, u1 = 2.6, v0 = 0.95, v1 = 2.15, wall = 10, H = 30;
      iso.box(u0, v0, u1, v1, 0, wall, barkL, bark, barkD);
      const vm = (v0 + v1) / 2, hw = (v1 - v0) / 2;
      const N = 10;
      for (let k = N - 1; k >= 0; k--) {
        const a0 = (k / N) * Math.PI, a1 = ((k + 1) / N) * Math.PI;
        const pv = (a: number) => vm + Math.cos(a) * hw * 1.08, pz = (a: number) => wall + Math.sin(a) * H;
        const col = shade(barkL, 0.75 + 0.45 * Math.sin((a0 + a1) / 2) * (k < N / 2 ? 1 : 0.8));
        iso.poly(col, [[u0, pv(a0), pz(a0)], [u1, pv(a0), pz(a0)], [u1, pv(a1), pz(a1)], [u0, pv(a1), pz(a1)]]);
      }
      for (let k = 1; k < 6; k++) iso.line([u0 + k * 0.36, v1 + 0.05, wall], [u0 + k * 0.36, vm, wall + H], barkD, 1);
      const cap: V3[] = [];
      for (let k = 0; k <= N; k++) { const a = (k / N) * Math.PI; cap.push([u1, vm + Math.cos(a) * hw * 1.08, wall + Math.sin(a) * H]); }
      cap.push([u1, v0, 0], [u1, v1, 0]);
      iso.poly(barkD, [[u1, v1 + 0.05, 0], ...cap.slice(0, N + 1), [u1, v0 - 0.05, 0]]);
      iso.poly(0x2a1a10, [[u1, vm + 0.2, 0], [u1, vm - 0.2, 0], [u1, vm - 0.2, 16], [u1, vm + 0.2, 16]]);
      iso.poly(T, [[u1, v1, 8], [u1, v0, 8], [u1, v0, 11], [u1, v1, 11]]);
      // smoke hole + fire pit + banner
      const sh = iso.p(1.5, vm, wall + H); g.fillStyle(0x3a2a1a, 1); g.fillEllipse(sh.x, sh.y, 10, 4);
      const fp = iso.p(1.0, 2.6, 0); g.fillStyle(0x555049, 1); g.fillEllipse(fp.x, fp.y, 16, 7); g.fillStyle(0xff8a2a, 1); g.fillEllipse(fp.x, fp.y - 2, 7, 5); g.fillStyle(0xffd24a, 1); g.fillEllipse(fp.x, fp.y - 3, 3, 3);
      iso.flag(2.75, 2.55, 0, 52, team);
      // totem
      const tp = iso.p(2.75, 2.55, 0);
      [0x9a3b2a, 0x2a5a8a, 0xd8a83a].forEach((c, i) => { g.fillStyle(c, 1); g.fillRect(tp.x - 3, tp.y - 10 - i * 9, 6, 8); });
      break;
    }
    case 'house': {
      iso.ground(s, 0x8f7a55, 0.25, 0.6);
      const { apex, c, rx, ry } = iso.cone(1, 1, 0.72, 64, hide, hideD);
      g.lineStyle(2, 0x6b4a2a, 1);
      g.lineBetween(apex.x, apex.y, apex.x - 7, apex.y - 12); g.lineBetween(apex.x, apex.y, apex.x + 6, apex.y - 13); g.lineBetween(apex.x, apex.y, apex.x + 1, apex.y - 14);
      // painted band
      const by = c.y - 14, bw = rx * 0.82;
      g.fillStyle(T, 1);
      for (let i = -3; i <= 3; i++) g.fillTriangle(c.x + i * bw / 3.5 - 5, by + Math.abs(i) * 0.6, c.x + i * bw / 3.5 + 5, by + Math.abs(i) * 0.6, c.x + i * bw / 3.5, by - 7);
      g.fillStyle(T, 1); g.fillRect(c.x - rx * 0.9, c.y + ry * 0.1 - 6, rx * 1.8 * 0.95, 3);
      g.fillStyle(0x2a1a10, 1); g.fillTriangle(c.x - 9, c.y + ry * 0.9, c.x + 3, c.y + ry * 0.9, c.x - 3, c.y - 14);
      break;
    }
    case 'camp': {
      iso.ground(s, 0x957a52, 0.1);
      iso.pole(0.35, 0.5, 0, 28, 0x5a3a22, 2.5); iso.pole(1.6, 0.5, 0, 28, 0x5a3a22, 2.5);
      iso.line([0.35, 0.5, 26], [1.6, 0.5, 26], 0x5a3a22, 2.5);
      iso.poly(0xc8a878, [[0.5, 0.5, 25], [0.95, 0.5, 25], [0.95, 0.5, 8], [0.5, 0.5, 12]]);
      iso.poly(0xa8885a, [[1.05, 0.5, 25], [1.45, 0.5, 25], [1.45, 0.5, 10], [1.05, 0.5, 6]]);
      iso.poly(T, [[0.62, 0.5, 20], [0.82, 0.5, 20], [0.82, 0.5, 16], [0.62, 0.5, 16]]);
      for (const [u, v, r] of [[0.7, 1.4, 0.22], [1.2, 1.55, 0.25], [1.55, 1.15, 0.2]]) {
        const p = iso.p(u, v, 0);
        g.fillStyle(0xa07a3a, 1); g.fillRect(p.x - r * 40, p.y - 12, r * 80, 12); g.fillEllipse(p.x, p.y, r * 80, r * 30);
        g.fillStyle(0xc89a4a, 1); g.fillEllipse(p.x, p.y - 12, r * 80, r * 30);
        g.fillStyle(0xc2185b, 1); g.fillCircle(p.x - 2, p.y - 13, 2); g.fillCircle(p.x + 3, p.y - 12, 2);
      }
      iso.flag(1.75, 1.75, 0, 26, team);
      break;
    }
    case 'farm': drawField(iso, s, 'native', team); break;
    case 'barracks': {
      iso.ground(s, 0x9b7f55);
      const { c, ry } = iso.dome(1.45, 1.35, 1.05, 50, barkL, barkD, 0x4a3420);
      g.fillStyle(0x2a1a10, 1); g.fillEllipse(c.x - 14, c.y + ry * 0.55, 16, 22);
      // shields and spears
      for (const [u, v] of [[2.55, 0.9], [2.55, 1.6], [2.2, 2.5]]) {
        const p = iso.p(u, v, 14);
        g.fillStyle(0xe8dcc0, 1); g.fillCircle(p.x, p.y, 7); g.fillStyle(T, 1); g.fillCircle(p.x, p.y, 5); g.fillStyle(0xffffff, 1); g.fillCircle(p.x, p.y, 1.5);
        iso.pole(u, v, 0, 10, 0x5a3a22, 2);
      }
      iso.line([0.3, 2.5, 0], [0.9, 2.7, 34], 0x5a3a22, 1.6); iso.line([0.9, 2.5, 0], [0.3, 2.7, 34], 0x5a3a22, 1.6);
      iso.flag(2.75, 2.75, 0, 46, team);
      break;
    }
    case 'stable': {
      iso.ground(s, 0x7f8f4a, 0.06);
      const post = 0x6b4a2a;
      const edge = (a: V3, b: V3) => {
        const n = 6;
        for (let i = 0; i <= n; i++) { const t = i / n; iso.pole(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0, 13, post, 2.4); }
        iso.line([a[0], a[1], 6], [b[0], b[1], 6], post, 1.6); iso.line([a[0], a[1], 11], [b[0], b[1], 11], post, 1.6);
      };
      edge([0.15, 0.15, 0], [2.85, 0.15, 0]); edge([0.15, 0.15, 0], [0.15, 2.85, 0]);
      iso.box(0.3, 0.3, 1.3, 1.0, 0, 18, barkL, bark, barkD);
      iso.poly(hide, [[0.2, 1.1, 18], [1.4, 1.1, 18], [1.4, 0.2, 26], [0.2, 0.2, 26]]);
      const hp = iso.p(2.2, 0.7, 0); g.fillStyle(0xd8b54a, 1); g.fillEllipse(hp.x, hp.y - 5, 26, 14); g.fillStyle(0xf0d070, 1); g.fillEllipse(hp.x - 3, hp.y - 8, 14, 6);
      // a resting horse
      const h = iso.p(1.6, 1.8, 0);
      g.fillStyle(0xe6dccb, 1); g.fillEllipse(h.x, h.y - 10, 24, 11); g.fillTriangle(h.x + 8, h.y - 12, h.x + 14, h.y - 24, h.x + 16, h.y - 15);
      g.fillStyle(0x7a4a2a, 1); g.fillEllipse(h.x - 5, h.y - 11, 7, 5);
      g.fillStyle(0xc8bca8, 1); [[-8, 0], [-4, 0], [4, 0], [8, 0]].forEach(([x]) => g.fillRect(h.x + x, h.y - 6, 2, 7));
      edge([2.85, 0.15, 0], [2.85, 2.85, 0]); edge([0.15, 2.85, 0], [2.85, 2.85, 0]);
      iso.flag(2.85, 2.85, 0, 34, team);
      break;
    }
    case 'tower': {
      iso.ground(s, 0x8f7a55, 0.2, 0.7);
      const legs: [number, number][] = [[0.45, 0.45], [1.55, 0.45], [0.45, 1.55], [1.55, 1.55]];
      for (const [u, v] of legs) iso.pole(u, v, 0, 62, 0x5a3a22, 3);
      iso.line([0.45, 1.55, 0], [1.55, 1.55, 55], 0x6b4a2a, 1.6); iso.line([1.55, 1.55, 0], [0.45, 1.55, 55], 0x6b4a2a, 1.6);
      iso.line([1.55, 0.45, 0], [1.55, 1.55, 55], 0x6b4a2a, 1.6); iso.line([1.55, 1.55, 0], [1.55, 0.45, 55], 0x6b4a2a, 1.6);
      iso.box(0.3, 0.3, 1.7, 1.7, 60, 66, barkL, bark, barkD);
      for (const [u, v] of [[0.35, 1.65], [1.0, 1.65], [1.65, 1.65], [1.65, 1.0], [1.65, 0.35]]) iso.pole(u, v, 66, 76, 0x5a3a22, 2);
      iso.line([0.35, 1.65, 74], [1.65, 1.65, 74], 0x5a3a22, 2); iso.line([1.65, 1.65, 74], [1.65, 0.35, 74], 0x5a3a22, 2);
      iso.poly(T, [[0.35, 1.65, 70], [1.65, 1.65, 70], [1.65, 1.65, 73], [0.35, 1.65, 73]]);
      iso.cone(1, 1, 0.75, 22, hide, hideD, 78);
      iso.flag(1, 1, 98, 10, team);
      break;
    }
  }
}

function drawConqueror(iso: Iso, kind: BuildingKind, s: number, team: number) {
  const g = iso.g;
  const T = TEAM_COLORS[team];
  const stT = 0xbab2a2, stL = 0x9c9484, stR = 0x7c7466;
  const logL = 0x8b5a2b, logR = 0x6e4521, logT = 0x9c6a38;
  const roofF = 0x9a3e2a, roofB = 0xb24a33, roofE = 0x7a3020;
  const window = (u: number, v: number, z: number, face: 'L' | 'R') => {
    if (face === 'L') iso.poly(0x1e1a18, [[u, v, z], [u + 0.18, v, z], [u + 0.18, v, z + 7], [u, v, z + 7]]);
    else iso.poly(0x1e1a18, [[u, v, z], [u, v + 0.18, z], [u, v + 0.18, z + 7], [u, v, z + 7]]);
  };
  switch (kind) {
    case 'center': {
      iso.ground(s, 0x8f7f62);
      iso.box(0.15, 0.15, 2.85, 0.45, 0, 22, stT, stL, stR);
      iso.box(0.15, 0.15, 0.45, 2.85, 0, 22, stT, stL, stR);
      iso.box(0.85, 0.75, 2.05, 1.95, 0, 40, stT, stL, stR);
      iso.gableU(0.85, 0.75, 2.05, 1.95, 40, 20, roofF, roofB, stR);
      window(1.1, 1.95, 22, 'L'); window(1.6, 1.95, 22, 'L'); window(2.05, 1.1, 22, 'R'); window(2.05, 1.55, 22, 'R');
      iso.flag(1.45, 1.35, 60, 26, team);
      iso.box(0.15, 2.55, 2.85, 2.85, 0, 22, stT, stL, stR);
      iso.box(2.55, 0.15, 2.85, 2.85, 0, 22, stT, stL, stR);
      iso.poly(0x2a2420, [[1.15, 2.85, 0], [1.75, 2.85, 0], [1.75, 2.85, 15], [1.45, 2.85, 19], [1.15, 2.85, 15]]);
      iso.poly(T, [[0.4, 2.85, 13], [0.95, 2.85, 13], [0.95, 2.85, 17], [0.4, 2.85, 17]]);
      for (const [a, b] of [[0.05, 0.05], [2.35, 0.05], [0.05, 2.35], [2.35, 2.35]]) {
        iso.box(a, b, a + 0.6, b + 0.6, 0, 34, stT, stL, stR);
        for (const [cu, cv] of [[a, b + 0.6], [a + 0.3, b + 0.6], [a + 0.6, b + 0.6], [a + 0.6, b + 0.3]]) iso.box(cu - 0.06, cv - 0.06, cu + 0.06, cv + 0.06, 34, 39, stT, stL, stR);
      }
      break;
    }
    case 'house': {
      iso.ground(s, 0x8f7f62, 0.2, 0.6);
      iso.box(0.3, 0.45, 1.7, 1.55, 0, 22, logT, logL, logR);
      for (let z = 4; z < 22; z += 4) { iso.line([0.3, 1.55, z], [1.7, 1.55, z], 0x5a3a1a, 1); iso.line([1.7, 0.45, z], [1.7, 1.55, z], 0x4a2a12, 1); }
      iso.box(0.5, 0.6, 0.75, 0.85, 22, 48, stT, stL, stR);
      iso.gableU(0.3, 0.45, 1.7, 1.55, 22, 20, 0x5a3a28, 0x6b4630, logR);
      iso.poly(0x2a1a10, [[0.75, 1.55, 0], [1.05, 1.55, 0], [1.05, 1.55, 14], [0.75, 1.55, 14]]);
      iso.poly(T, [[1.25, 1.55, 9], [1.55, 1.55, 9], [1.55, 1.55, 16], [1.25, 1.55, 16]]);
      window(1.7, 0.8, 8, 'R');
      iso.flag(1.8, 1.05, 42, 14, team);
      break;
    }
    case 'camp': {
      iso.ground(s, 0x8f7f62, 0.1);
      iso.box(0.25, 0.25, 1.5, 1.15, 0, 20, logT, logL, logR);
      iso.poly(0x6b4630, [[0.15, 1.25, 18], [1.6, 1.25, 18], [1.6, 0.15, 30], [0.15, 0.15, 30]]);
      iso.poly(0x2a1a10, [[0.6, 1.15, 0], [1.1, 1.15, 0], [1.1, 1.15, 14], [0.6, 1.15, 14]]);
      iso.box(1.6, 0.4, 1.9, 0.7, 0, 10, 0xb08a5a, 0x8a6a40, 0x6e5030);
      iso.box(0.3, 1.45, 0.65, 1.8, 0, 11, 0xb08a5a, 0x8a6a40, 0x6e5030);
      for (const [u, v] of [[1.2, 1.6], [1.55, 1.45]]) {
        const p = iso.p(u, v, 0);
        g.fillStyle(0x6e4521, 1); g.fillRect(p.x - 7, p.y - 14, 14, 14); g.fillEllipse(p.x, p.y, 14, 6);
        g.fillStyle(0x8b5a2b, 1); g.fillEllipse(p.x, p.y - 14, 14, 6);
        g.fillStyle(0x333333, 1); g.fillRect(p.x - 7, p.y - 10, 14, 1.5); g.fillRect(p.x - 7, p.y - 4, 14, 1.5);
      }
      iso.flag(1.8, 1.8, 0, 26, team);
      break;
    }
    case 'farm': drawField(iso, s, 'conqueror', team); break;
    case 'barracks': {
      iso.ground(s, 0x8f7f62);
      iso.box(0.35, 0.55, 2.65, 2.25, 0, 28, stT, stL, stR);
      iso.gableU(0.35, 0.55, 2.65, 2.25, 28, 24, roofF, roofB, stR);
      iso.poly(0x2a2420, [[1.2, 2.25, 0], [1.7, 2.25, 0], [1.7, 2.25, 18], [1.2, 2.25, 18]]);
      iso.poly(T, [[0.55, 2.25, 8], [0.95, 2.25, 8], [0.95, 2.25, 24], [0.55, 2.25, 24]]);
      iso.poly(T, [[1.95, 2.25, 8], [2.35, 2.25, 8], [2.35, 2.25, 24], [1.95, 2.25, 24]]);
      window(2.65, 1.0, 12, 'R'); window(2.65, 1.6, 12, 'R');
      for (let i = 0; i < 3; i++) iso.pole(2.85, 0.8 + i * 0.35, 0, 26, 0x6b4a2a, 1.5);
      iso.flag(2.8, 2.6, 0, 50, team);
      break;
    }
    case 'stable': {
      iso.ground(s, 0x8a8a52, 0.06);
      const red = 0x8a3a2a;
      iso.box(0.3, 0.3, 2.1, 1.55, 0, 26, shade(red, 1.1), red, shade(red, 0.78));
      for (let u = 0.5; u < 2.1; u += 0.3) iso.line([u, 1.55, 0], [u, 1.55, 26], shade(red, 0.7), 1);
      iso.gableU(0.3, 0.3, 2.1, 1.55, 26, 22, 0x4a3a2a, 0x5a4632, shade(red, 0.78));
      iso.poly(0x2a1a10, [[0.9, 1.55, 0], [1.5, 1.55, 0], [1.5, 1.55, 20], [0.9, 1.55, 20]]);
      iso.line([0.9, 1.55, 0], [1.5, 1.55, 20], 0xe8dcc0, 1.5); iso.line([1.5, 1.55, 0], [0.9, 1.55, 20], 0xe8dcc0, 1.5);
      const post = 0xe8dcc0;
      for (const [a, b] of [[[0.2, 2.8], [2.8, 2.8]], [[2.8, 0.2], [2.8, 2.8]]] as [number, number][][]) {
        for (let i = 0; i <= 6; i++) { const t = i / 6; iso.pole(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0, 12, post, 2); }
        iso.line([a[0], a[1], 10], [b[0], b[1], 10], post, 1.6); iso.line([a[0], a[1], 5], [b[0], b[1], 5], post, 1.6);
      }
      const hp = iso.p(2.4, 1.0, 0); g.fillStyle(0xd8b54a, 1); g.fillEllipse(hp.x, hp.y - 5, 24, 13);
      iso.flag(2.8, 2.8, 0, 36, team);
      break;
    }
    case 'tower': {
      iso.ground(s, 0x8f7f62, 0.2, 0.7);
      iso.box(0.45, 0.45, 1.55, 1.55, 0, 74, stT, stL, stR);
      for (let z = 10; z < 74; z += 12) { iso.line([0.45, 1.55, z], [1.55, 1.55, z], shade(stL, 0.85), 1); iso.line([1.55, 0.45, z], [1.55, 1.55, z], shade(stR, 0.85), 1); }
      iso.box(0.35, 0.35, 1.65, 1.65, 74, 80, stT, stL, stR);
      for (const [u, v] of [[0.35, 1.65], [0.85, 1.65], [1.35, 1.65], [1.65, 1.35], [1.65, 0.85], [1.65, 0.35]])
        iso.box(u - 0.08, v - 0.08, u + 0.08, v + 0.08, 80, 88, stT, stL, stR);
      iso.poly(0x1e1a18, [[0.95, 1.55, 40], [1.05, 1.55, 40], [1.05, 1.55, 54], [0.95, 1.55, 54]]);
      iso.poly(0x1e1a18, [[1.55, 0.95, 40], [1.55, 1.05, 40], [1.55, 1.05, 54], [1.55, 0.95, 54]]);
      iso.poly(0x2a2420, [[0.8, 1.55, 0], [1.2, 1.55, 0], [1.2, 1.55, 16], [0.8, 1.55, 16]]);
      iso.poly(T, [[0.55, 1.55, 60], [1.45, 1.55, 60], [1.45, 1.55, 66], [0.55, 1.55, 66]]);
      iso.flag(1, 1, 80, 22, team);
      break;
    }
  }
}

export function buildingTexSize(size: number, kind: BuildingKind) {
  return { w: size * 64 + 8, h: size * 32 + BUILDING_EXTRA[kind] + 4 };
}

function makeBuildings(scene: Phaser.Scene) {
  for (const faction of ['native', 'conqueror'] as Faction[]) {
    for (const team of [0, 1]) {
      for (const kind of Object.keys(FACTIONS[faction].buildings) as BuildingKind[]) {
        const s = FACTIONS[faction].buildings[kind].size;
        const { w, h } = buildingTexSize(s, kind);
        gen(scene, `b_${faction}_${kind}_${team}`, w, h, (g) => {
          const iso = new Iso(g, 4 + s * 32, BUILDING_EXTRA[kind]);
          if (faction === 'native') drawNative(iso, kind, s, team); else drawConqueror(iso, kind, s, team);
        });
      }
    }
  }
  // construction sites
  for (const s of [2, 3]) {
    const extra = 40;
    gen(scene, `site_${s}`, s * 64 + 8, s * 32 + extra + 4, (g) => {
      const iso = new Iso(g, 4 + s * 32, extra);
      iso.ground(s, 0x8b7350, 0.08);
      iso.line([0.2, 0.2, 0], [s - 0.2, 0.2, 0], 0x5a3a1a, 2); iso.line([0.2, 0.2, 0], [0.2, s - 0.2, 0], 0x5a3a1a, 2);
      for (const [u, v] of [[0.3, 0.3], [s - 0.3, 0.3], [0.3, s - 0.3], [s - 0.3, s - 0.3]]) iso.pole(u, v, 0, 30, 0x6b4a2a, 2.5);
      iso.line([0.3, 0.3, 28], [s - 0.3, 0.3, 28], 0x6b4a2a, 2); iso.line([0.3, 0.3, 28], [0.3, s - 0.3, 28], 0x6b4a2a, 2);
      iso.line([s - 0.3, 0.3, 28], [s - 0.3, s - 0.3, 28], 0x6b4a2a, 2); iso.line([0.3, s - 0.3, 28], [s - 0.3, s - 0.3, 28], 0x6b4a2a, 2);
      iso.line([0.3, s - 0.3, 0], [s - 0.3, s - 0.3, 28], 0x7a5a3a, 1.5);
      iso.box(s / 2 - 0.4, s / 2 - 0.2, s / 2 + 0.4, s / 2 + 0.3, 0, 5, 0xb08a5a, 0x8a6a40, 0x6e5030);
      iso.box(s / 2 - 0.3, s / 2 - 0.1, s / 2 + 0.3, s / 2 + 0.2, 5, 9, 0xc09a6a, 0x9a7a50, 0x7e6040);
    });
  }
}

// ---------------------------------------------------------------- fx & ui
function makeFx(scene: Phaser.Scene) {
  gen(scene, 'arrow', 16, 4, (g) => {
    g.fillStyle(0x6b4a2a, 1); g.fillRect(0, 1.5, 12, 1);
    g.fillStyle(0xcccccc, 1); g.fillTriangle(12, 0, 16, 2, 12, 4);
    g.fillStyle(0xeeeeee, 1); g.fillRect(0, 0.5, 3, 3);
  });
  gen(scene, 'bullet', 4, 4, (g) => { g.fillStyle(0xfff2b0, 1); g.fillCircle(2, 2, 2); });
  gen(scene, 'puff', 24, 24, (g) => {
    for (let r = 12; r > 0; r -= 2) { g.fillStyle(0xdddddd, 0.12); g.fillCircle(12, 12, r); }
  });
  gen(scene, 'dust', 24, 24, (g) => {
    for (let r = 12; r > 0; r -= 2) { g.fillStyle(0x9a8060, 0.14); g.fillCircle(12, 12, r); }
  });
  gen(scene, 'rally', 14, 22, (g) => {
    g.lineStyle(2, 0x3a2a1a, 1); g.lineBetween(2, 2, 2, 22);
    g.fillStyle(0xffffff, 1); g.fillTriangle(3, 2, 14, 6, 3, 10);
  });
  gen(scene, 'ic_food', 22, 22, (g) => {
    g.fillStyle(0x2e7a32, 1); g.fillEllipse(14, 5, 10, 5);
    [[8, 11], [14, 11], [11, 16], [6, 16], [16, 16]].forEach(([x, y]) => { g.fillStyle(0xc2185b, 1); g.fillCircle(x, y, 4); g.fillStyle(0xff7aa8, 1); g.fillCircle(x - 1, y - 1, 1.3); });
  });
  gen(scene, 'ic_wood', 22, 22, (g) => {
    g.fillStyle(0x8b5a2b, 1); g.fillRect(2, 8, 16, 7); g.fillRect(4, 14, 16, 7);
    g.fillStyle(0xd9b07a, 1); g.fillEllipse(18, 11.5, 5, 7); g.fillEllipse(20, 17.5, 5, 7);
    g.fillStyle(0x8b5a2b, 1); g.fillCircle(18, 11.5, 1); g.fillCircle(20, 17.5, 1);
  });
  gen(scene, 'ic_gold', 22, 22, (g) => {
    g.fillStyle(0xc9952a, 1); g.fillCircle(8, 14, 6); g.fillCircle(15, 12, 6); g.fillCircle(12, 7, 5);
    g.fillStyle(0xf5c542, 1); g.fillCircle(8, 13, 4.5); g.fillCircle(15, 11, 4.5); g.fillCircle(12, 6, 3.5);
    g.fillStyle(0xfff2a8, 1); g.fillCircle(7, 11, 1.5); g.fillCircle(14, 9, 1.5);
  });
  gen(scene, 'ic_pop', 22, 22, (g) => {
    g.fillStyle(0xe8dcc0, 1); g.fillCircle(11, 6, 4.5); g.fillEllipse(11, 18, 14, 12);
  });
}

export function makeAllTextures(scene: Phaser.Scene) {
  makeTerrain(scene);
  makeResources(scene);
  makeUnits(scene);
  makeBuildings(scene);
  makeFx(scene);
}
