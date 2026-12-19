// Low-poly 3D models, built procedurally from primitives with flat shading + vertex colors.
// Conventions: 1 tile = 1 world unit, ground at y = 0, footprint centered on the origin, units face +X.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BuildingKind, Faction, FACTIONS, TEAM_COLORS, UnitKind } from './config';
import { gltfBuilding } from './gltfProps';

type V3 = [number, number, number];
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();

function hash3(x: number, y: number, z: number) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

export function shade(c: number, f: number): number {
  const r = Math.min(255, Math.max(0, Math.round(((c >> 16) & 255) * f)));
  const g = Math.min(255, Math.max(0, Math.round(((c >> 8) & 255) * f)));
  const b = Math.min(255, Math.max(0, Math.round((c & 255) * f)));
  return (r << 16) | (g << 8) | b;
}

/** Model builder: collects colored primitives and merges them into one flat-shaded geometry. */
export class Mb {
  parts: THREE.BufferGeometry[] = [];

  add(geo: THREE.BufferGeometry, color: number, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scl: V3 = [1, 1, 1], jitter = 0): this {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    _m.compose(_p.set(...pos), _q.setFromEuler(_e.set(...rot)), _s.set(...scl));
    g.applyMatrix4(_m);
    const pa = g.attributes.position as THREE.BufferAttribute;
    if (jitter) {
      for (let i = 0; i < pa.count; i++) {
        const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
        const rx = Math.round(x * 500), ry = Math.round(y * 500), rz = Math.round(z * 500);
        pa.setXYZ(i, x + (hash3(rx, ry, rz) - 0.5) * jitter, y + (hash3(ry, rz, rx) - 0.5) * jitter, z + (hash3(rz, rx, ry) - 0.5) * jitter);
      }
    }
    const c = new THREE.Color(color);
    const col = new Float32Array(pa.count * 3);
    for (let i = 0; i < pa.count; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.parts.push(g);
    return this;
  }
  /** Box with its bottom at y. */
  box(w: number, h: number, d: number, c: number, x = 0, y = 0, z = 0, rot: V3 = [0, 0, 0]) { return this.add(new THREE.BoxGeometry(w, h, d), c, [x, y + h / 2, z], rot); }
  /** Box centered at (x,y,z). */
  boxC(w: number, h: number, d: number, c: number, x = 0, y = 0, z = 0, rot: V3 = [0, 0, 0]) { return this.add(new THREE.BoxGeometry(w, h, d), c, [x, y, z], rot); }
  cyl(rt: number, rb: number, h: number, seg: number, c: number, x = 0, y = 0, z = 0, rot: V3 = [0, 0, 0]) {
    return this.add(new THREE.CylinderGeometry(rt, rb, h, seg), c, [x, y + h / 2, z], rot);
  }
  cone(r: number, h: number, seg: number, c: number, x = 0, y = 0, z = 0, rot: V3 = [0, 0, 0], jitter = 0) {
    return this.add(new THREE.ConeGeometry(r, h, seg), c, [x, y + h / 2, z], rot, [1, 1, 1], jitter);
  }
  ico(r: number, c: number, x = 0, y = 0, z = 0, scl: V3 = [1, 1, 1], jitter = 0) {
    return this.add(new THREE.IcosahedronGeometry(r, 0), c, [x, y, z], [0, 0, 0], scl, jitter);
  }
  dodec(r: number, c: number, x = 0, y = 0, z = 0, scl: V3 = [1, 1, 1], rot: V3 = [0, 0, 0]) {
    return this.add(new THREE.DodecahedronGeometry(r, 0), c, [x, y, z], rot, scl, 0.04);
  }
  /** Stick (thin box along local x) centered at (x,y,z), pitched by angle a around z. */
  stick(len: number, th: number, c: number, x: number, y: number, z: number, a: number) {
    return this.boxC(len, th, th, c, x, y, z, [0, 0, a]);
  }
  /** Triangular-prism gable roof with the ridge along x; bottom at y. */
  prism(len: number, w: number, h: number, c: number, x = 0, y = 0, z = 0, rotY = 0) {
    const l = len / 2, d = w / 2;
    const A = [-l, 0, -d], B = [l, 0, -d], C = [l, 0, d], D = [-l, 0, d], E = [-l, h, 0], F = [l, h, 0];
    const tris = [A, E, F, A, F, B, D, C, F, D, F, E, B, F, C, D, E, A].flat();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(tris, 3));
    return this.add(g, c, [x, y, z], [0, rotY, 0]);
  }
  /** Append another builder's parts with a transform. */
  include(other: Mb, pos: V3 = [0, 0, 0], rotY = 0, scale = 1) {
    _m.compose(_p.set(...pos), _q.setFromEuler(_e.set(0, rotY, 0)), _s.set(scale, scale, scale));
    for (const g of other.parts) { g.applyMatrix4(_m); this.parts.push(g); }
    other.parts = [];
    return this;
  }
  merge(): THREE.BufferGeometry {
    const g = mergeGeometries(this.parts, false)!;
    for (const p of this.parts) p.dispose();
    this.parts = [];
    g.computeVertexNormals();
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

// ======================================================================= people & animals
const SKIN: Record<Faction, number> = { native: 0xa86a42, conqueror: 0xe8b894 };
const WOOD = 0x6b4a2a;

function human(m: Mb, f: Faction, kind: UnitKind, team: number, mounted = false, y0 = 0) {
  const T = TEAM_COLORS[team], nat = f === 'native', skin = SKIN[f];
  if (!mounted) {
    const legC = nat ? (kind === 'villager' ? 0xb08a5a : 0x9a7148) : kind === 'villager' ? 0x5a4a3a : 0x34344a;
    m.box(0.09, 0.3, 0.09, legC, 0, y0, -0.065).box(0.09, 0.3, 0.09, legC, 0, y0, 0.065);
    const boot = nat ? 0x6a4a2a : 0x1e1a16;
    m.box(0.13, 0.05, 0.1, boot, 0.02, y0, -0.065).box(0.13, 0.05, 0.1, boot, 0.02, y0, 0.065);
  } else {
    const legC = nat ? 0x9a7148 : 0x34344a;
    m.box(0.18, 0.08, 0.08, legC, 0.05, y0 + 0.01, -0.16).box(0.18, 0.08, 0.08, legC, 0.05, y0 + 0.01, 0.16);
    m.box(0.08, 0.22, 0.08, legC, 0.12, y0 - 0.2, -0.17).box(0.08, 0.22, 0.08, legC, 0.12, y0 - 0.2, 0.17);
  }
  const ty = mounted ? y0 : y0 + 0.3;
  const torso = nat ? (kind === 'villager' ? 0xc29a6b : skin) : kind === 'villager' ? 0x7a5d3f : T;
  m.box(0.2, 0.3, 0.27, torso, 0, ty, 0);
  if (nat) {
    if (kind === 'villager') { m.box(0.21, 0.04, 0.28, T, 0, ty + 0.03, 0).box(0.21, 0.03, 0.28, T, 0, ty + 0.22, 0); }
    else {
      m.box(0.22, 0.12, 0.24, T, 0, ty - 0.04, 0);
      m.boxC(0.215, 0.05, 0.32, T, 0, ty + 0.17, 0, [0.75, 0, 0]);
      m.box(0.01, 0.025, 0.1, 0xffffff, 0.105, ty + 0.21, -0.04);
    }
  } else {
    if (kind === 'villager') m.box(0.21, 0.05, 0.28, T, 0, ty + 0.22, 0);
    if (kind === 'melee' || kind === 'cavalry') m.box(0.22, 0.17, 0.285, 0xb8bec5, 0, ty + 0.1, 0);
    if (kind === 'ranged') m.boxC(0.215, 0.035, 0.32, 0xe8e0d0, 0, ty + 0.15, 0, [0.75, 0, 0]);
    m.box(0.21, 0.04, 0.28, 0x3b2a1a, 0, ty + 0.02, 0);
  }
  const arm = nat ? skin : kind === 'villager' ? 0x7a5d3f : shade(T, 0.85);
  m.box(0.08, 0.26, 0.08, arm, 0.02, ty + 0.03, -0.175).box(0.08, 0.26, 0.08, arm, 0.04, ty + 0.03, 0.175);
  m.box(0.08, 0.06, 0.08, skin, 0.04, ty - 0.02, 0.175).box(0.08, 0.06, 0.08, skin, 0.02, ty - 0.02, -0.175);
  const hy = ty + 0.3;
  m.box(0.17, 0.17, 0.17, skin, 0, hy, 0);
  m.box(0.01, 0.03, 0.03, 0x1a1a1a, 0.086, hy + 0.09, -0.04).box(0.01, 0.03, 0.03, 0x1a1a1a, 0.086, hy + 0.09, 0.04);
  if (nat) {
    m.box(0.19, 0.07, 0.19, 0x151515, -0.01, hy + 0.13, 0);
    m.box(0.06, 0.24, 0.19, 0x151515, -0.07, hy - 0.08, 0);
    m.box(0.195, 0.035, 0.195, T, 0, hy + 0.11, 0);
    if (kind !== 'villager') {
      m.boxC(0.03, 0.22, 0.07, 0xf5f0e1, -0.08, hy + 0.3, 0, [0, 0, 0.35]);
      m.boxC(0.035, 0.06, 0.075, 0x2a1a10, -0.12, hy + 0.41, 0, [0, 0, 0.35]);
    }
  } else if (kind === 'villager') {
    m.cyl(0.17, 0.17, 0.025, 8, 0x3b2a1a, 0, hy + 0.15, 0).cyl(0.1, 0.11, 0.1, 8, 0x3b2a1a, 0, hy + 0.16, 0);
  } else {
    m.cyl(0.18, 0.18, 0.02, 8, 0xaeb4ba, 0, hy + 0.14, 0).cone(0.11, 0.15, 6, 0xaeb4ba, 0, hy + 0.15, 0);
    m.box(0.14, 0.05, 0.03, T, 0, hy + 0.27, 0);
  }
  const hz = 0.21;
  switch (kind) {
    case 'villager':
      if (nat) { m.cyl(0.09, 0.07, 0.17, 7, 0xb08a4a, -0.16, ty + 0.06, 0); m.stick(0.36, 0.025, WOOD, 0.1, ty + 0.05, hz, 1.2); }
      else { m.stick(0.42, 0.025, WOOD, 0.08, ty + 0.1, hz, 1.1); m.boxC(0.06, 0.1, 0.03, 0x9aa0a6, 0.17, ty + 0.29, hz); }
      break;
    case 'melee':
      if (nat) {
        m.stick(0.38, 0.03, WOOD, 0.12, ty + 0.1, hz, 1.0);
        m.boxC(0.07, 0.12, 0.035, 0x8f949a, 0.22, ty + 0.25, hz);
        m.boxC(0.03, 0.03, 0.04, T, 0.17, ty + 0.2, hz);
      } else {
        m.cyl(0.015, 0.015, 1.35, 5, WOOD, 0.12, y0, hz);
        m.cone(0.035, 0.14, 4, 0xd0d4d8, 0.12, y0 + 1.35, hz);
      }
      break;
    case 'ranged':
      if (nat) {
        m.cyl(0.05, 0.045, 0.3, 6, 0x8a5a2b, -0.14, ty + 0.06, 0, [0.35, 0, 0]);
        m.boxC(0.012, 0.08, 0.012, 0xe8dcc0, -0.14, ty + 0.4, -0.04);
        m.add(new THREE.TorusGeometry(0.25, 0.018, 3, 8, Math.PI), 0x7a5230, [0.12, ty + 0.12, hz], [0, 0, -Math.PI / 2]);
        m.boxC(0.01, 0.5, 0.01, 0xeeeeee, 0.12, ty + 0.12, hz);
      } else {
        m.stick(0.66, 0.045, 0x4a3220, 0.12, ty + 0.12, hz, 0.4);
        m.stick(0.32, 0.028, 0x555555, 0.33, ty + 0.21, hz, 0.4);
      }
      break;
    case 'cavalry': {
      const a = nat ? 0.45 : 0.22, len = nat ? 0.95 : 1.2;
      const cx = 0.22, cy = ty + 0.14;
      m.stick(len, nat ? 0.025 : 0.04, nat ? WOOD : 0x8a6a4a, cx, cy, hz, a);
      const tx = cx + Math.cos(a) * len / 2, tyy = cy + Math.sin(a) * len / 2;
      m.cone(0.035, 0.12, 4, 0xd0d4d8, tx, tyy - 0.02, hz, [0, 0, a - Math.PI / 2]);
      if (nat) m.boxC(0.03, 0.1, 0.05, 0xf5f0e1, tx - 0.12, tyy - 0.12, hz);
      else m.boxC(0.16, 0.08, 0.01, T, tx - 0.14, tyy - 0.1, hz, [0, 0, a]);
      break;
    }
  }
}

function horse(m: Mb, f: Faction, team: number) {
  const T = TEAM_COLORS[team], nat = f === 'native';
  const body = nat ? 0xe6dccb : 0x4a3020, dark = nat ? 0x6a4428 : 0x22160e, leg = shade(body, 0.82);
  for (const [x, z] of [[0.21, -0.08], [0.21, 0.08], [-0.21, -0.08], [-0.21, 0.08]]) m.box(0.07, 0.34, 0.07, leg, x, 0, z);
  for (const [x, z] of [[0.21, -0.08], [0.21, 0.08], [-0.21, -0.08], [-0.21, 0.08]]) m.box(0.08, 0.04, 0.08, 0x1a1410, x, 0, z);
  m.box(0.64, 0.24, 0.24, body, 0, 0.32, 0);
  m.boxC(0.15, 0.34, 0.15, body, 0.34, 0.62, 0, [0, 0, -0.55]);
  m.boxC(0.27, 0.11, 0.12, body, 0.47, 0.76, 0, [0, 0, -0.35]);
  m.boxC(0.2, 0.06, 0.05, dark, 0.3, 0.7, 0, [0, 0, -0.55]);
  m.boxC(0.04, 0.07, 0.03, body, 0.4, 0.86, -0.04).boxC(0.04, 0.07, 0.03, body, 0.4, 0.86, 0.04);
  m.boxC(0.05, 0.3, 0.06, dark, -0.36, 0.42, 0, [0, 0, 0.5]);
  if (nat) {
    m.box(0.2, 0.25, 0.25, 0x7a4a2a, -0.17, 0.315, 0).box(0.1, 0.25, 0.25, 0x7a4a2a, 0.18, 0.315, 0);
    m.box(0.26, 0.03, 0.26, T, -0.03, 0.56, 0);
    m.box(0.06, 0.06, 0.01, T, -0.22, 0.42, 0.126).box(0.06, 0.06, 0.01, T, -0.22, 0.42, -0.126);
  } else {
    m.box(0.56, 0.2, 0.27, T, 0, 0.32, 0).box(0.565, 0.03, 0.275, 0xf0d060, 0, 0.32, 0);
    m.boxC(0.2, 0.06, 0.13, 0x9aa0a6, 0.5, 0.79, 0, [0, 0, -0.35]);
  }
  m.box(0.2, 0.04, 0.26, 0x3b2a1a, -0.02, 0.56, 0);
}

const unitCache = new Map<string, THREE.BufferGeometry>();
export function unitGeometry(f: Faction, kind: UnitKind, team: number) {
  const key = `${f}_${kind}_${team}`;
  let g = unitCache.get(key);
  if (!g) {
    const m = new Mb();
    if (kind === 'cavalry') { horse(m, f, team); human(m, f, kind, team, true, 0.6); }
    else human(m, f, kind, team);
    g = m.merge();
    unitCache.set(key, g);
  }
  return g;
}

// ======================================================================= resources
const resCache = new Map<string, THREE.BufferGeometry>();
function cached(key: string, build: (m: Mb) => void) {
  let g = resCache.get(key);
  if (!g) { const m = new Mb(); build(m); g = m.merge(); resCache.set(key, g); }
  return g;
}

export function treeGeometry(v: number) {
  return cached(`tree${v}`, (m) => {
    if (v === 2) {
      m.cyl(0.05, 0.08, 0.5, 5, 0x5b3a1e, 0, 0, 0);
      m.ico(0.36, 0x2f7a32, 0, 0.78, 0, [1, 0.9, 1], 0.08);
      m.ico(0.26, 0x3f8a38, 0.16, 0.62, 0.12, [1, 1, 1], 0.06);
      m.ico(0.24, 0x2b6e2c, -0.15, 0.66, -0.1, [1, 1, 1], 0.06);
      m.ico(0.2, 0x4a9a40, 0.02, 1.02, 0.02, [1, 1, 1], 0.05);
    } else {
      const dark = v ? 0x24603a : 0x1f5a2c, light = v ? 0x357f47 : 0x2e7a3a;
      m.cyl(0.05, 0.07, 0.3, 5, 0x5b3a1e, 0, 0, 0);
      m.cone(0.42, 0.55, 7, dark, 0, 0.22, 0, [0, 0.2, 0], 0.05);
      m.cone(0.34, 0.5, 7, light, 0, 0.52, 0, [0, 0.6, 0], 0.05);
      m.cone(0.24, 0.45, 7, dark, 0, 0.82, 0, [0, 1.1, 0], 0.04);
    }
  });
}

export function bushGeometry() {
  return cached('bush', (m) => {
    m.ico(0.2, 0x2c6a2a, -0.1, 0.16, 0.05, [1, 0.8, 1], 0.05).ico(0.22, 0x3b8236, 0.1, 0.18, -0.04, [1, 0.8, 1], 0.05).ico(0.16, 0x2c6a2a, 0, 0.28, 0, [1, 0.8, 1], 0.04);
    const pts: V3[] = [[0.12, 0.3, 0.12], [-0.15, 0.25, 0.15], [0.25, 0.2, -0.05], [-0.05, 0.36, -0.1], [0.02, 0.22, 0.22], [-0.24, 0.18, -0.06], [0.16, 0.32, -0.15]];
    pts.forEach(([x, y, z], i) => m.boxC(0.055, 0.055, 0.055, i % 3 ? 0xc2185b : 0x6a1b9a, x, y, z));
  });
}

export function goldGeometry() {
  return cached('gold', (m) => {
    m.dodec(0.26, 0x8a8580, -0.12, 0.12, 0.08, [1, 0.75, 1]);
    m.dodec(0.22, 0x9a958e, 0.16, 0.1, -0.1, [1, 0.8, 1], [0.4, 0.3, 0]);
    m.dodec(0.18, 0x74706a, 0.05, 0.24, 0.12, [1, 0.8, 1], [0.2, 0.9, 0.3]);
    const pts: V3[] = [[0.0, 0.3, 0.0], [-0.2, 0.2, 0.22], [0.22, 0.2, 0.08], [0.1, 0.14, -0.25], [-0.25, 0.12, -0.1], [0.12, 0.33, 0.18]];
    pts.forEach(([x, y, z]) => m.add(new THREE.OctahedronGeometry(0.06), 0xf5c542, [x, y, z], [0.3, 0.5, 0]));
  });
}

export function bisonGeometry() {
  return cached('bison', (m) => {
    for (const [x, z] of [[0.17, -0.08], [0.17, 0.08], [-0.17, -0.08], [-0.17, 0.08]]) m.box(0.08, 0.2, 0.08, 0x2a1c12, x, 0, z);
    m.box(0.5, 0.26, 0.28, 0x5a3b22, -0.02, 0.18, 0);
    m.box(0.26, 0.36, 0.32, 0x3d2614, 0.12, 0.16, 0);
    m.box(0.16, 0.17, 0.18, 0x2a1c12, 0.32, 0.17, 0);
    m.boxC(0.04, 0.08, 0.03, 0xe8e0c8, 0.34, 0.37, -0.1, [0.5, 0, 0]).boxC(0.04, 0.08, 0.03, 0xe8e0c8, 0.34, 0.37, 0.1, [-0.5, 0, 0]);
    m.boxC(0.04, 0.16, 0.04, 0x2a1c12, -0.28, 0.34, 0, [0, 0, 0.5]);
  });
}

// ======================================================================= buildings
function flag(m: Mb, x: number, z: number, y0: number, h: number, team: number) {
  m.cyl(0.025, 0.025, h, 4, 0x4a3420, x, y0, z);
  m.box(0.34, 0.2, 0.02, TEAM_COLORS[team], x + 0.18, y0 + h - 0.22, z);
  m.box(0.1, 0.2, 0.021, 0xffffff, x + 0.3, y0 + h - 0.22, z);
}

function plate(m: Mb, s: number, c: number, inset = 0.06, h = 0.05) { m.box(s - inset * 2, h, s - inset * 2, c, 0, 0, 0); }

function cropRows(m: Mb, s: number, faction: Faction) {
  plate(m, s, 0x6b4a2a, 0.05, 0.05);
  for (let i = 0; i < 6; i++) {
    const z = -s / 2 + 0.3 + i * ((s - 0.6) / 5);
    m.box(s - 0.3, 0.05, 0.16, 0x553a20, 0, 0.05, z);
    for (let x = -s / 2 + 0.3; x < s / 2 - 0.2; x += 0.34) {
      const jx = x + ((i * 7) % 3) * 0.04;
      if (faction === 'native') {
        m.box(0.035, 0.36, 0.035, 0x3f8f2f, jx, 0.08, z);
        m.boxC(0.16, 0.025, 0.05, 0x5aa83f, jx + 0.05, 0.3, z, [0, 0.4, 0.4]);
        m.box(0.05, 0.1, 0.05, 0xf2c94c, jx + 0.03, 0.26, z);
        if (((x * 10) | 0) % 3 === 0) m.ico(0.06, 0xe08a2a, jx + 0.12, 0.12, z + 0.06);
      } else {
        m.box(0.14, 0.22, 0.12, 0xd8b54a, jx, 0.08, z);
        m.box(0.1, 0.05, 0.08, 0xf0d070, jx, 0.3, z);
      }
    }
  }
}

function nativeBuilding(m: Mb, kind: BuildingKind, s: number, team: number) {
  const T = TEAM_COLORS[team];
  const bark = 0x7a5a3a, barkL = 0x93704a, barkD = 0x5a4028, hide = 0xd9c39a;
  switch (kind) {
    case 'center': {
      plate(m, s, 0x9b7f55);
      m.cone(0.36, 0.95, 7, hide, 1.0, 0.05, -1.0).cone(0.32, 0.85, 7, hide, -1.05, 0.05, -0.95);
      m.box(2.1, 0.32, 1.12, bark, 0, 0.05, 0.1);
      m.add(new THREE.CylinderGeometry(0.58, 0.58, 2.1, 8, 1, false, 0, Math.PI), barkL, [0, 0.37, 0.1], [0, 0, Math.PI / 2], [1.15, 1, 1]);
      for (let k = -2; k <= 2; k++) m.add(new THREE.CylinderGeometry(0.6, 0.6, 0.04, 8, 1, false, 0, Math.PI), barkD, [k * 0.4, 0.37, 0.1], [0, 0, Math.PI / 2], [1.15, 1, 1]);
      m.box(2.12, 0.06, 1.14, T, 0, 0.26, 0.1);
      m.box(0.04, 0.34, 0.32, 0x2a1a10, 1.06, 0.05, 0.1);
      m.cyl(0.1, 0.12, 0.06, 6, 0x3a2a1a, 0, 1.0, 0.1);
      m.cyl(0.18, 0.2, 0.06, 7, 0x555049, -0.7, 0.05, 1.15).cone(0.09, 0.22, 5, 0xff8a2a, -0.7, 0.1, 1.15).cone(0.05, 0.14, 5, 0xffd24a, -0.7, 0.1, 1.15);
      [0x9a3b2a, 0x2a5a8a, 0xd8a83a, 0x2a2a2a].forEach((c, i) => m.box(0.16, 0.2, 0.16, c, 1.15, 0.05 + i * 0.2, 1.15));
      m.boxC(0.4, 0.06, 0.08, 0xd8a83a, 1.15, 0.78, 1.15);
      flag(m, 1.3, 0.85, 0.05, 1.3, team);
      break;
    }
    case 'house': {
      m.cyl(0.82, 0.86, 0.03, 8, 0x8f7a55, 0, 0, 0);
      m.cone(0.72, 1.5, 7, hide, 0, 0.03, 0);
      m.cyl(0.535, 0.6, 0.15, 7, T, 0, 0.3, 0);
      m.cyl(0.3, 0.33, 0.08, 7, 0xf5f0e1, 0, 0.83, 0);
      m.boxC(0.05, 0.36, 0.24, 0x2a1a10, 0.58, 0.2, 0.2, [0, -0.3, 0.42]);
      m.stick(0.42, 0.025, WOOD, 0.04, 1.6, 0.04, 1.2).stick(0.42, 0.025, WOOD, -0.04, 1.6, -0.03, 1.9).boxC(0.025, 0.4, 0.025, WOOD, 0, 1.6, 0.06, [0.4, 0, 0]);
      break;
    }
    case 'camp': {
      plate(m, s, 0x957a52, 0.1);
      m.cyl(0.025, 0.03, 0.8, 4, WOOD, -0.6, 0.05, -0.5).cyl(0.025, 0.03, 0.8, 4, WOOD, 0.6, 0.05, -0.5).boxC(1.3, 0.04, 0.04, WOOD, 0, 0.82, -0.5);
      m.box(0.4, 0.45, 0.02, 0xc8a878, -0.3, 0.33, -0.5).box(0.38, 0.5, 0.02, 0xa8885a, 0.28, 0.3, -0.5).box(0.2, 0.08, 0.022, T, -0.3, 0.6, -0.5);
      for (const [x, z, r] of [[-0.3, 0.4, 0.16], [0.35, 0.5, 0.18], [0.55, 0.0, 0.14]]) {
        m.cyl(r, r * 0.8, 0.24, 7, 0xa07a3a, x, 0.05, z).cyl(r * 0.9, r * 0.9, 0.03, 7, 0xc2185b, x, 0.29, z);
      }
      m.box(0.5, 0.08, 0.3, 0x8b5a2b, -0.4, 0.05, 0.0);
      flag(m, 0.75, 0.75, 0.05, 0.9, team);
      break;
    }
    case 'farm': cropRows(m, s, 'native'); flag(m, -1.3, -1.3, 0.05, 0.7, team); break;
    case 'barracks': {
      plate(m, s, 0x9b7f55);
      m.add(new THREE.SphereGeometry(1.0, 9, 4, 0, Math.PI * 2, 0, Math.PI / 2), barkL, [0, 0.05, 0], [0, 0, 0], [1, 0.85, 1]);
      m.cyl(0.985, 0.985, 0.08, 9, T, 0, 0.18, 0);
      m.cyl(0.7, 0.72, 0.05, 9, barkD, 0, 0.62, 0);
      m.cyl(0.12, 0.14, 0.08, 6, 0x3a2a1a, 0, 0.88, 0);
      m.box(0.12, 0.48, 0.36, 0x2a1a10, 0.95, 0.05, 0);
      for (const [x, z] of [[1.2, -0.75], [1.2, 0.75], [-0.5, 1.25], [0.4, 1.25]]) {
        m.cyl(0.025, 0.025, 0.5, 4, WOOD, x, 0.05, z);
        m.add(new THREE.CylinderGeometry(0.15, 0.15, 0.03, 8), 0xe8dcc0, [x + 0.02, 0.42, z + 0.02], [Math.PI / 2, 0, 0.6]);
        m.add(new THREE.CylinderGeometry(0.11, 0.11, 0.035, 8), T, [x + 0.02, 0.42, z + 0.02], [Math.PI / 2, 0, 0.6]);
      }
      m.stick(0.9, 0.03, WOOD, -1.1, 0.45, -0.6, 1.2).stick(0.9, 0.03, WOOD, -1.1, 0.45, -0.4, 1.9);
      flag(m, 1.3, 1.3, 0.05, 1.3, team);
      break;
    }
    case 'stable': {
      plate(m, s, 0x7f8f4a, 0.05);
      const e = 1.35;
      for (let t = -e; t <= e + 0.01; t += 0.45) {
        for (const [x, z] of [[t, -e], [t, e], [-e, t], [e, t]]) m.box(0.07, 0.38, 0.07, WOOD, x, 0.05, z);
      }
      for (const y of [0.18, 0.32]) {
        m.box(2.75, 0.04, 0.04, 0x7a5230, 0, y, -e).box(2.75, 0.04, 0.04, 0x7a5230, 0, y, e);
        m.box(0.04, 0.04, 2.75, 0x7a5230, -e, y, 0).box(0.04, 0.04, 2.75, 0x7a5230, e, y, 0);
      }
      m.box(1.0, 0.5, 0.7, bark, -0.7, 0.05, -0.75);
      m.boxC(1.15, 0.05, 0.95, hide, -0.7, 0.63, -0.72, [0.25, 0, 0]);
      m.ico(0.3, 0xd8b54a, 0.7, 0.2, -0.8, [1.2, 0.7, 1], 0.06);
      const h = new Mb(); horse(h, 'native', team); m.include(h, [0.3, 0.05, 0.4], 0.6);
      flag(m, 1.35, 1.35, 0.05, 1.2, team);
      break;
    }
    case 'tower': {
      m.cyl(0.85, 0.9, 0.03, 8, 0x8f7a55, 0, 0, 0);
      for (const [x, z] of [[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]]) m.box(0.08, 1.9, 0.08, barkD, x, 0, z);
      m.stick(1.5, 0.035, WOOD, 0, 0.7, 0.55, 0.9).stick(1.5, 0.035, WOOD, 0, 0.7, 0.55, -0.9);
      m.add(new THREE.BoxGeometry(0.035, 1.5, 0.035), WOOD, [0.55, 0.7, 0], [0.9, 0, 0]).add(new THREE.BoxGeometry(0.035, 1.5, 0.035), WOOD, [0.55, 0.7, 0], [-0.9, 0, 0]);
      m.box(1.4, 0.1, 1.4, bark, 0, 1.4, 0);
      for (const y of [1.6, 1.75]) {
        m.box(1.4, 0.04, 0.04, barkL, 0, y, 0.68).box(1.4, 0.04, 0.04, barkL, 0, y, -0.68);
        m.box(0.04, 0.04, 1.4, barkL, 0.68, y, 0).box(0.04, 0.04, 1.4, barkL, -0.68, y, 0);
      }
      m.box(1.42, 0.1, 0.02, T, 0, 1.62, 0.69).box(0.02, 0.1, 1.42, T, 0.69, 1.62, 0);
      m.cone(0.95, 0.6, 7, hide, 0, 1.9, 0);
      flag(m, 0, 0, 2.4, 0.5, team);
      break;
    }
  }
}

function conquerorBuilding(m: Mb, kind: BuildingKind, s: number, team: number) {
  const T = TEAM_COLORS[team];
  const stone = 0xb8b0a0, stoneD = 0x9c9484, log = 0x8b5a2b, logD = 0x6e4521, red = 0xa0412d;
  const crenels = (x0: number, x1: number, z0: number, z1: number, y: number, step = 0.3, sz = 0.12) => {
    for (let x = x0; x <= x1 + 0.001; x += step) { m.box(sz, 0.12, sz, stone, x, y, z0); if (z1 !== z0) m.box(sz, 0.12, sz, stone, x, y, z1); }
  };
  switch (kind) {
    case 'center': {
      plate(m, s, 0x8f7f62);
      const e = 1.27;
      m.box(2.6, 0.55, 0.22, stoneD, 0, 0.05, -e).box(2.6, 0.55, 0.22, stoneD, 0, 0.05, e);
      m.box(0.22, 0.55, 2.6, stoneD, -e, 0.05, 0).box(0.22, 0.55, 2.6, stoneD, e, 0.05, 0);
      crenels(-1.0, 1.0, -e, e, 0.6, 0.4);
      for (let z = -1.0; z <= 1.01; z += 0.4) { m.box(0.12, 0.12, 0.12, stone, -e, 0.6, z); m.box(0.12, 0.12, 0.12, stone, e, 0.6, z); }
      for (const [x, z] of [[-1.15, -1.15], [1.15, -1.15], [-1.15, 1.15], [1.15, 1.15]]) {
        m.box(0.55, 0.95, 0.55, stone, x, 0.05, z);
        for (const [dx, dz] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) m.box(0.13, 0.13, 0.13, stone, x + dx, 1.0, z + dz);
      }
      m.box(1.1, 0.95, 1.1, stone, -0.05, 0.05, -0.05);
      m.prism(1.22, 1.22, 0.5, red, -0.05, 1.0, -0.05);
      for (const z of [-0.25, 0.25]) m.box(0.02, 0.2, 0.12, 0x1e1a18, 0.51, 0.55, z - 0.05);
      m.box(0.03, 0.4, 0.44, 0x2a2420, 1.39, 0.05, 0);
      m.box(0.03, 0.34, 0.18, T, 1.39, 0.15, -0.65).box(0.03, 0.34, 0.18, T, 1.39, 0.15, 0.65);
      m.box(0.18, 0.34, 0.03, T, -0.65, 0.15, 1.39).box(0.18, 0.34, 0.03, T, 0.65, 0.15, 1.39);
      flag(m, -0.05, -0.05, 1.45, 0.65, team);
      break;
    }
    case 'house': {
      m.box(1.7, 0.03, 1.7, 0x8f7f62, 0, 0, 0);
      m.box(1.3, 0.58, 1.0, log, 0, 0.03, 0);
      for (const y of [0.15, 0.29, 0.43]) { m.box(1.32, 0.03, 1.02, logD, 0, y, 0); }
      m.prism(1.5, 1.2, 0.5, 0x5a3a28, 0, 0.61, 0);
      m.box(0.2, 0.75, 0.2, stoneD, -0.45, 0.4, -0.2);
      m.box(0.26, 0.4, 0.03, 0x2a1a10, 0.15, 0.03, 0.5);
      m.box(0.03, 0.2, 0.26, 0x1e1a18, 0.66, 0.27, 0).box(0.035, 0.2, 0.06, T, 0.66, 0.27, -0.17).box(0.035, 0.2, 0.06, T, 0.66, 0.27, 0.17);
      m.box(0.26, 0.2, 0.03, 0x1e1a18, -0.35, 0.27, 0.5);
      flag(m, 0.7, 0.6, 0.03, 0.85, team);
      break;
    }
    case 'camp': {
      plate(m, s, 0x8f7f62, 0.1);
      m.box(1.2, 0.5, 0.9, log, -0.2, 0.05, -0.3);
      m.boxC(1.35, 0.06, 1.1, 0x6b4630, -0.2, 0.62, -0.25, [-0.25, 0, 0]);
      m.box(0.4, 0.38, 0.03, 0x2a1a10, -0.2, 0.05, 0.15);
      for (const [x, z] of [[0.5, 0.5], [0.15, 0.65], [0.65, 0.15]]) {
        m.cyl(0.13, 0.13, 0.32, 8, logD, x, 0.05, z).cyl(0.135, 0.135, 0.03, 8, 0x333333, x, 0.12, z).cyl(0.135, 0.135, 0.03, 8, 0x333333, x, 0.28, z);
      }
      m.box(0.3, 0.3, 0.3, 0xb08a5a, -0.55, 0.05, 0.55).box(0.24, 0.24, 0.24, 0xc09a6a, -0.55, 0.35, 0.55);
      flag(m, 0.75, -0.7, 0.05, 1.0, team);
      break;
    }
    case 'farm': cropRows(m, s, 'conqueror'); flag(m, -1.3, -1.3, 0.05, 0.7, team); break;
    case 'barracks': {
      plate(m, s, 0x8f7f62);
      m.box(2.2, 0.8, 1.6, stone, -0.1, 0.05, -0.15);
      m.prism(2.35, 1.78, 0.65, red, -0.1, 0.85, -0.15);
      m.box(0.03, 0.5, 0.45, 0x2a2420, 1.0, 0.05, -0.15);
      for (const x of [-0.75, 0.55]) { m.box(0.32, 0.55, 0.03, T, x, 0.2, 0.66).box(0.32, 0.05, 0.035, 0xf0d060, x, 0.2, 0.66); }
      for (const z of [-0.65, 0.35]) m.box(0.02, 0.22, 0.16, 0x1e1a18, 1.0, 0.45, z);
      for (let i = 0; i < 4; i++) m.cyl(0.015, 0.015, 1.0, 4, WOOD, 1.25, 0.05, -0.9 + i * 0.18);
      m.box(0.06, 0.06, 0.7, WOOD, 1.25, 0.6, -0.63);
      flag(m, 1.2, 1.15, 0.05, 1.5, team);
      break;
    }
    case 'stable': {
      plate(m, s, 0x8a8a52, 0.05);
      const barn = 0x8a3a2a;
      m.box(1.8, 0.7, 1.3, barn, -0.4, 0.05, -0.5);
      m.prism(1.95, 1.45, 0.55, 0x4a3a2a, -0.4, 0.75, -0.5);
      m.box(0.03, 0.5, 0.55, 0x2a1a10, 0.51, 0.05, -0.5);
      m.boxC(0.035, 0.7, 0.04, 0xe8dcc0, 0.52, 0.3, -0.5, [0.85, 0, 0]).boxC(0.035, 0.7, 0.04, 0xe8dcc0, 0.52, 0.3, -0.5, [-0.85, 0, 0]);
      const e = 1.35;
      for (let t = -e; t <= e + 0.01; t += 0.45) { m.box(0.07, 0.36, 0.07, 0xe8dcc0, t, 0.05, e); m.box(0.07, 0.36, 0.07, 0xe8dcc0, e, 0.05, t); }
      for (const y of [0.16, 0.3]) { m.box(2.75, 0.04, 0.04, 0xe8dcc0, 0, y, e); m.box(0.04, 0.04, 2.75, 0xe8dcc0, e, y, 0); }
      m.ico(0.3, 0xd8b54a, 0.9, 0.2, -0.9, [1.2, 0.7, 1], 0.06);
      const h = new Mb(); horse(h, 'conqueror', team); m.include(h, [0.4, 0.05, 0.6], -0.4);
      flag(m, -1.25, 1.2, 0.05, 1.2, team);
      break;
    }
    case 'tower': {
      m.box(1.6, 0.03, 1.6, 0x8f7f62, 0, 0, 0);
      m.box(1.1, 1.95, 1.1, stone, 0, 0.03, 0);
      for (const y of [0.5, 1.0]) m.box(1.12, 0.03, 1.12, stoneD, 0, y, 0);
      m.box(1.12, 0.14, 1.12, T, 0, 1.45, 0);
      m.box(1.3, 0.12, 1.3, stoneD, 0, 1.98, 0);
      for (const [x, z] of [[-0.55, -0.55], [0, -0.55], [0.55, -0.55], [-0.55, 0], [0.55, 0], [-0.55, 0.55], [0, 0.55], [0.55, 0.55]]) m.box(0.16, 0.16, 0.16, stone, x, 2.1, z);
      m.box(0.02, 0.28, 0.08, 0x1e1a18, 0.56, 0.9, 0).box(0.08, 0.28, 0.02, 0x1e1a18, 0, 0.9, 0.56);
      m.box(0.03, 0.4, 0.3, 0x2a2420, 0.56, 0.03, 0);
      flag(m, 0, 0, 2.1, 0.6, team);
      break;
    }
  }
}

/** Where the team flag stands on glTF buildings, which carry no team colors of their own: x, z, height. */
const GLTF_FLAGS: Partial<Record<BuildingKind, V3>> = { center: [0.1, -0.95, 1.6], house: [0.66, -0.66, 1.35] };

const bldCache = new Map<string, THREE.BufferGeometry>();
export function buildingGeometry(f: Faction, kind: BuildingKind, team: number) {
  const key = `${f}_${kind}_${team}`;
  let g = bldCache.get(key);
  if (!g) {
    const m = new Mb();
    const s = FACTIONS[f].buildings[kind].size;
    const model = gltfBuilding(f, kind);
    if (model) {
      m.parts.push(model.clone().deleteAttribute('normal')); // merge() recomputes the normals
      const [x, z, h] = GLTF_FLAGS[kind] ?? [s / 2 - 0.2, s / 2 - 0.2, 1];
      flag(m, x, z, 0, h, team);
    } else if (f === 'native') nativeBuilding(m, kind, s, team); else conquerorBuilding(m, kind, s, team);
    g = m.merge();
    bldCache.set(key, g);
  }
  return g;
}

export function scaffoldGeometry(s: number) {
  return cached(`scaffold${s}`, (m) => {
    const e = s / 2 - 0.12;
    m.box(s - 0.1, 0.04, s - 0.1, 0x8b7350, 0, 0, 0);
    for (const [x, z] of [[-e, -e], [e, -e], [-e, e], [e, e]]) m.box(0.07, 1.0, 0.07, WOOD, x, 0, z);
    for (const y of [0.45, 0.95]) {
      m.box(s - 0.2, 0.05, 0.05, 0x7a5a3a, 0, y, -e).box(s - 0.2, 0.05, 0.05, 0x7a5a3a, 0, y, e);
      m.box(0.05, 0.05, s - 0.2, 0x7a5a3a, -e, y, 0).box(0.05, 0.05, s - 0.2, 0x7a5a3a, e, y, 0);
    }
    m.boxC(s * 1.1, 0.04, 0.04, 0x7a5a3a, 0, 0.5, e, [0, 0, 0.38]);
    m.box(0.7, 0.06, 0.3, 0xc09a6a, 0, 0.04, 0.2).box(0.7, 0.06, 0.3, 0xb08a5a, 0.05, 0.1, 0.18, [0, 0.2, 0]);
  });
}

export function rallyGeometry() {
  return cached('rally', (m) => {
    m.cyl(0.02, 0.02, 0.7, 4, 0x3a2a1a, 0, 0, 0);
    m.box(0.3, 0.18, 0.02, 0xffffff, 0.15, 0.48, 0);
  });
}

export function arrowGeometry() {
  return cached('arrow', (m) => {
    m.boxC(0.4, 0.02, 0.02, 0x6b4a2a, 0, 0, 0);
    m.boxC(0.08, 0.05, 0.05, 0xcccccc, 0.22, 0, 0);
    m.boxC(0.08, 0.04, 0.04, 0xeeeeee, -0.18, 0, 0);
  });
}
