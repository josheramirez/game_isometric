import { t as tr, resName } from '../i18n';
import Phaser from 'phaser';
import {
  BuildingKind, CARRY_CAP, Cost, DIFFICULTY, Difficulty, Faction, FACTIONS, FactionDef, MAP_SIZE, MAX_POP,
  ResType, START_RES, Team, TILE_W, UnitDef, UnitKind, BuildingDef,
  DEV_CONQUEROR_DAMAGE,
} from '../config';
import * as THREE from 'three';
import { World3D } from '../world3d';
import { setIdle } from '../quality';
import { generateMap, MapData, RES_AMOUNT, WATER, FORD, DIRT, SAND } from '../map';
import { findPath, Grid, P, smoothPath, lineClear } from '../path';
import { Building, distTo, Ent, Gatherable, Order, rectDist, Resource, Unit } from '../entities';
import { AI } from '../ai';
import { sfx, unlockAudio } from '../sound';
import type { UIScene } from './UIScene';

export interface TeamState {
  faction: Faction;
  def: FactionDef;
  res: Record<ResType, number>;
  pop: number;
  popCap: number;
  stats: { trained: number; killed: number; lost: number; gathered: number };
}

export interface Settings { faction: Faction; difficulty: Difficulty }
type Selectable = Unit | Building | Resource;
interface PtrState { sx: number; sy: number; vx: number; vy: number; button: number; ui: boolean; moved: boolean; touch: boolean; shift: boolean }

// Offsets sorted by distance, used for spiral searches.
const SPIRAL: P[] = [];
for (let y = -12; y <= 12; y++) for (let x = -12; x <= 12; x++) SPIRAL.push({ x, y });
SPIRAL.sort((a, b) => a.x * a.x + a.y * a.y - (b.x * b.x + b.y * b.y));

export class GameScene extends Phaser.Scene {
  settings!: Settings;
  map!: MapData;
  grid!: Grid;
  readonly S = MAP_SIZE;
  units: Unit[] = [];
  buildings: Building[] = [];
  resources: Resource[] = [];
  resAt: (Resource | null)[] = [];
  bldAt: (Building | null)[] = [];
  teams: TeamState[] = [];
  selected: Selectable[] = [];
  visible!: Uint8Array;
  explored!: Uint8Array;
  fogAlpha!: Float32Array;
  world!: World3D;
  fogDirty = true;
  ai!: AI;
  bus!: Phaser.Events.EventEmitter;
  placement: { kind: BuildingKind; tx: number; ty: number; valid: boolean; armed: boolean } | null = null;
  /** Screen-space HUD overlay (HP bars, box selection). The Phaser camera stays at identity. */
  barGfx!: Phaser.GameObjects.Graphics;
  /** Isometric camera: target tile position + zoom. */
  view = { x: 0, y: 0, zoom: 1 };
  nextId = 1;
  elapsed = 0;
  paused = false;
  over: null | 'win' | 'lose' = null;
  boxMode = false;
  boxRect: { x1: number; y1: number; x2: number; y2: number } | null = null;
  visT = 0;
  attackWarnT = 0;
  popWarnT = 0;
  ptrs = new Map<number, PtrState>();
  gesture: null | 'pinch' = null;
  pinch = { dist: 1, zoom: 1, mx: 0, my: 0 };
  lastTap = { t: 0, e: null as Selectable | null };
  keys: Record<string, Phaser.Input.Keyboard.Key> | null = null;
  ui: UIScene | null = null;
  isTouchDevice = false;
  /** Debug: reveal the whole map (set from the console: __game.scene.getScene('Game').revealAll = true). */
  revealAll = false;
  /** True while the intro cinematic plays: simulation frozen, player input ignored, map revealed. */
  cinematic = false;
  /** Projectiles in flight: damage lands on game time, so pausing/fast-forward stay correct. */
  hits: { t: number; target: Ent; dmg: number; src: Ent }[] = [];

  constructor() { super('Game'); }

  init(data: Settings) {
    this.settings = { faction: data.faction ?? 'native', difficulty: data.difficulty ?? 'normal' };
    this.units = []; this.buildings = []; this.resources = []; this.selected = [];
    this.placement = null; this.nextId = 1; this.elapsed = 0; this.paused = false; this.over = null;
    this.boxMode = false; this.boxRect = null; this.visT = 0; this.attackWarnT = 0; this.popWarnT = 0;
    this.ptrs = new Map(); this.gesture = null; this.ui = null; this.hits = [];
    this.cinematic = false; this.revealAll = false;
  }

  get diff() { return DIFFICULTY[this.settings.difficulty]; }

  // =============================================================== setup
  create() {
    const S = this.S;
    this.bus = new Phaser.Events.EventEmitter();
    this.isTouchDevice = this.sys.game.device.input.touch;
    this.map = generateMap();
    this.grid = new Grid(S);
    this.resAt = new Array(S * S).fill(null);
    this.bldAt = new Array(S * S).fill(null);
    this.visible = new Uint8Array(S * S);
    this.explored = new Uint8Array(S * S);
    this.fogAlpha = new Float32Array(S * S).fill(255);

    this.world = World3D.get();
    this.world.init(this.map);
    this.world.resize(this.scale.width, this.scale.height);
    for (let i = 0; i < S * S; i++) if (this.map.tiles[i] === WATER) this.grid.blocked[i] = 1;
    for (const r of this.map.res) this.addResource(r.kind, r.x, r.y);
    this.world.addResources(this.resources);

    const pf = this.settings.faction;
    const af: Faction = pf === 'native' ? 'conqueror' : 'native';
    const mk = (f: Faction, bonus: number): TeamState => ({
      faction: f, def: FACTIONS[f], pop: 0, popCap: 0,
      res: { food: START_RES.food + bonus, wood: START_RES.wood + bonus, gold: START_RES.gold + bonus },
      stats: { trained: 0, killed: 0, lost: 0, gathered: 0 },
    });
    this.teams = [mk(pf, 0), mk(af, this.diff.startBonus)];

    for (const team of [0, 1] as Team[]) {
      const s = this.map.starts[team];
      const center = this.placeBuilding(team, 'center', s.x, s.y, true);
      const kinds: UnitKind[] = ['villager', 'villager', 'villager', 'villager', 'melee'];
      kinds.forEach((k) => {
        const p = this.spawnPointNear(center, null);
        this.spawnUnit(team, k, p.x, p.y);
      });
      const vills = this.units.filter((u) => u.team === team && u.kind === 'villager');
      vills.forEach((v, i) => {
        const r = this.findGatherable(team, i < 2 ? 'food' : 'wood', center.x, center.y, 14);
        if (r) this.orderGather(v, r);
      });
    }
    this.updatePop();

    // overlays (screen space)
    this.barGfx = this.add.graphics().setDepth(10);
    this.fogDirty = true;

    // camera
    const c0 = this.buildings[0];
    this.view = { x: c0.x, y: c0.y, zoom: this.isTouchDevice ? 0.95 : 1.1 };
    this.applyView();
    const onResize = (gs: Phaser.Structs.Size) => { this.world.resize(gs.width, gs.height); this.applyView(); };
    this.scale.on('resize', onResize);

    this.setupInput();
    this.ai = new AI(this, 1);
    // Intro cinematic first; it calls endCinematic() when done (or skipped), which launches the HUD.
    this.cinematic = true;
    this.revealAll = true;
    this.updateVisibility(true);
    this.scene.launch('Intro');
    this.events.once('shutdown', () => {
      this.bus.removeAllListeners();
      this.scale.off('resize', onResize);
      this.world.clear();
      this.scene.stop('Intro');
    });
  }

  /** Called by IntroScene: restore the fog of war and give the player control + HUD. */
  endCinematic() {
    if (!this.cinematic) return;
    this.cinematic = false;
    this.revealAll = false;
    this.explored.fill(0);
    this.updateVisibility(true);
    this.scene.launch('UI');
    this.ui = this.scene.get('UI') as UIScene;
  }

  addResource(kind: Resource['kind'], tx: number, ty: number) {
    const r = new Resource(this.nextId++, kind, tx, ty, RES_AMOUNT[kind]);
    const i = ty * this.S + tx;
    this.resAt[i] = r;
    this.grid.blocked[i] = 1;
    this.resources.push(r);
    return r;
  }

  // =============================================================== entity creation
  spawnUnit(team: Team, kind: UnitKind, x: number, y: number) {
    const t = this.teams[team];
    const u = new Unit(this.nextId++, team, t.faction, kind, t.def.units[kind], x, y);
    const home = this.map.starts[team === 0 ? 1 : 0];
    u.angle = Math.atan2(-(home.y - y), home.x - x);
    this.world.addUnit(u);
    this.units.push(u);
    t.pop++;
    return u;
  }

  placeBuilding(team: Team, kind: BuildingKind, tx: number, ty: number, complete: boolean) {
    const t = this.teams[team];
    const def = t.def.buildings[kind];
    const b = new Building(this.nextId++, team, t.faction, kind, def, tx, ty);
    b.complete = complete;
    b.progress = complete ? 1 : 0;
    b.hp = complete ? def.hp : Math.max(1, def.hp * 0.1);
    for (let y = ty; y < ty + def.size; y++) for (let x = tx; x < tx + def.size; x++) {
      const i = y * this.S + x;
      this.bldAt[i] = b;
      if (!def.walkable) this.grid.blocked[i] = 1;
    }
    this.world.addBuilding(b);
    this.buildings.push(b);
    if (team === 0) b.seen = true;
    if (!def.walkable) {
      for (const u of this.units) {
        if (u.x >= tx && u.x < tx + def.size && u.y >= ty && u.y < ty + def.size) {
          const p = this.spawnPointNear(b, { x: u.x, y: u.y });
          u.x = p.x; u.y = p.y; u.path = [];
        }
      }
    }
    return b;
  }

  canPlace(kind: BuildingKind, tx: number, ty: number, team: Team) {
    const s = this.teams[team].def.buildings[kind].size;
    for (let y = ty; y < ty + s; y++) for (let x = tx; x < tx + s; x++) {
      if (x < 0 || y < 0 || x >= this.S || y >= this.S) return false;
      const i = y * this.S + x;
      const t = this.map.tiles[i];
      if (t === WATER || t === FORD) return false;
      if (this.resAt[i] || this.bldAt[i]) return false;
      if (team === 0 && !this.explored[i]) return false;
    }
    return true;
  }

  /** Nearest walkable tile center around a building's footprint (ring by ring), biased towards `prefer`. */
  spawnPointNear(b: Building, prefer: P | null): P {
    const px = prefer?.x ?? b.tx + b.size / 2 + 0.6, py = prefer?.y ?? b.ty + b.size + 0.5;
    for (let r = 1; r < 8; r++) {
      let best: P | null = null, bd = Infinity;
      for (let y = b.ty - r; y < b.ty + b.size + r; y++) for (let x = b.tx - r; x < b.tx + b.size + r; x++) {
        const ring = x === b.tx - r || y === b.ty - r || x === b.tx + b.size + r - 1 || y === b.ty + b.size + r - 1;
        if (!ring || this.grid.isBlocked(x, y)) continue;
        const d = Math.hypot(x + 0.5 - px, y + 0.5 - py) + Math.random() * 0.3;
        if (d < bd) { bd = d; best = { x: x + 0.5, y: y + 0.5 }; }
      }
      if (best) return best;
    }
    return { x: b.x, y: b.y + b.size };
  }

  freeTileNear(x: number, y: number, maxR = 8): P | null {
    const fx = Math.floor(x), fy = Math.floor(y);
    for (const o of SPIRAL) {
      if (o.x * o.x + o.y * o.y > maxR * maxR) break;
      if (!this.grid.isBlocked(fx + o.x, fy + o.y)) return { x: fx + o.x + 0.5, y: fy + o.y + 0.5 };
    }
    return null;
  }

  // =============================================================== economy helpers
  canAfford(team: Team, c: Cost) {
    const r = this.teams[team].res;
    return (r.food >= (c.food ?? 0)) && (r.wood >= (c.wood ?? 0)) && (r.gold >= (c.gold ?? 0));
  }
  pay(team: Team, c: Cost, sign = 1) {
    const r = this.teams[team].res;
    r.food -= sign * (c.food ?? 0); r.wood -= sign * (c.wood ?? 0); r.gold -= sign * (c.gold ?? 0);
  }
  missing(team: Team, c: Cost) {
    const r = this.teams[team].res;
    for (const k of ['food', 'wood', 'gold'] as ResType[]) if (r[k] < (c[k] ?? 0)) return k;
    return null;
  }
  hasBuilding(team: Team, kind: BuildingKind) {
    return this.buildings.some((b) => b.team === team && b.kind === kind && b.complete && !b.dead);
  }

  queueUnit(b: Building, kind: UnitKind): string | null {
    if (!b.complete || b.dead) return tr('msg.notFinished');
    if (b.queue.length >= 5) return tr('msg.queueFull');
    const def = this.teams[b.team].def.units[kind];
    const miss = this.missing(b.team, def.cost);
    if (miss) return tr('msg.notEnough', { res: resName(miss) });
    this.pay(b.team, def.cost);
    b.queue.push(kind);
    return null;
  }

  cancelQueue(b: Building, idx: number) {
    const kind = b.queue[idx];
    if (!kind) return;
    b.queue.splice(idx, 1);
    if (idx === 0) b.trainT = 0;
    this.pay(b.team, this.teams[b.team].def.units[kind].cost, -1);
  }

  findGatherable(team: Team, type: ResType, x: number, y: number, maxD: number, exclude?: Gatherable | null): Gatherable | null {
    let best: Gatherable | null = null, bd = maxD;
    for (const r of this.resources) {
      if (r.dead || r === exclude || r.resType !== type) continue;
      const d = Math.hypot(r.x - x, r.y - y);
      if (d < bd) { bd = d; best = r; }
    }
    if (type === 'food') {
      for (const b of this.buildings) {
        if (b.dead || b.team !== team || b.kind !== 'farm' || !b.complete || b === exclude) continue;
        if (b.farmer && !b.farmer.dead && this.isFarming(b.farmer, b)) continue;
        const d = Math.hypot(b.x - x, b.y - y) + 2; // slight preference for natural food
        if (d < bd) { bd = d; best = b; }
      }
    }
    return best;
  }

  isFarming(u: Unit, farm: Building) {
    if (u.order.type === 'gather') return u.order.r === farm;
    if (u.order.type === 'return') return u.lastRes?.r === farm;
    return false;
  }

  findDropoff(team: Team, type: ResType, x: number, y: number): Building | null {
    let best: Building | null = null, bd = Infinity;
    for (const b of this.buildings) {
      if (b.dead || b.team !== team || !b.complete || !b.def.dropoff.includes(type)) continue;
      const d = rectDist(x, y, b.tx, b.ty, b.size);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }

  // =============================================================== orders
  pathTo(u: Unit, goal: (x: number, y: number) => boolean, hx: number, hy: number, exact?: P): boolean {
    const sx = Math.floor(u.x), sy = Math.floor(u.y);
    if (goal(sx, sy)) {
      u.path = [exact ?? { x: sx + 0.5, y: sy + 0.5 }];
      return true;
    }
    const r = findPath(this.grid, sx, sy, goal, hx, hy);
    let pts = r.path;
    if (exact && r.reached && pts.length) pts[pts.length - 1] = exact;
    pts = smoothPath(this.grid, u.x, u.y, pts);
    u.path = pts;
    return r.reached;
  }

  adjGoal(tx: number, ty: number, s: number) {
    return (x: number, y: number) => x >= tx - 1 && x <= tx + s && y >= ty - 1 && y <= ty + s && !(x >= tx && x < tx + s && y >= ty && y < ty + s);
  }

  orderMove(u: Unit, x: number, y: number, attackMove = false) {
    u.order = attackMove ? { type: 'attackMove', x, y } : { type: 'move', x, y };
    const tx = Math.floor(x), ty = Math.floor(y);
    const exact = this.grid.isBlocked(tx, ty) ? undefined : { x, y };
    this.pathTo(u, (a, b) => a === tx && b === ty, x, y, exact);
    if (!u.path.length) u.order = { type: 'idle' };
  }

  orderGroupMove(units: Unit[], x: number, y: number, attackMove = false) {
    const spots: P[] = [];
    const sp = 0.75;
    for (let ring = 0; spots.length < units.length && ring < 12; ring++) {
      for (let j = -ring; j <= ring; j++) for (let i = -ring; i <= ring; i++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
        const px = x + i * sp, py = y + j * sp;
        if (!this.grid.isBlocked(Math.floor(px), Math.floor(py))) spots.push({ x: px, y: py });
      }
    }
    const sorted = [...units].sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
    sorted.forEach((u, i) => {
      const s = spots[i] ?? { x, y };
      this.orderMove(u, s.x, s.y, attackMove);
    });
  }

  orderGather(u: Unit, r: Gatherable) {
    if (u.kind !== 'villager') return;
    u.order = { type: 'gather', r };
    u.path = [];
    u.stuckT = 0;
  }

  orderBuild(u: Unit, b: Building) {
    if (u.kind !== 'villager') return;
    u.order = { type: 'build', b };
    u.path = [];
    u.stuckT = 0;
  }

  orderAttack(u: Unit, t: Ent) {
    u.order = { type: 'attack', t };
    u.path = [];
    u.repathT = 0;
    u.stuckT = 0;
  }

  // =============================================================== main loop
  update(_time: number, deltaMs: number) {
    const dt = Math.min(deltaMs / 1000, 0.1);
    const idle = (this.paused || !!this.over) && !!this.ui?.overlay;
    setIdle(idle);
    if (this.cinematic) { this.render(dt); return; }
    this.updateCamera(dt);
    // behind the pause / end panel nothing moves: the last frame stays on screen until the camera or the window changes
    if (this.paused || this.over) { if (!idle || this.world.stale) this.render(0); return; }
    this.elapsed += dt;
    this.attackWarnT -= dt;
    this.popWarnT -= dt;
    if (this.hits.length) {
      const due = this.hits.filter((h) => (h.t -= dt) <= 0);
      if (due.length) {
        this.hits = this.hits.filter((h) => h.t > 0);
        for (const h of due) this.applyDamage(h.target, h.dmg, h.src);
      }
    }
    for (const u of this.units.slice()) if (!u.dead) this.updateUnit(u, dt);
    for (const b of this.buildings.slice()) if (!b.dead) this.updateBuilding(b, dt);
    this.separate(dt);
    this.updatePop();
    this.ai.update(dt);
    this.visT -= dt;
    if (this.visT <= 0) { this.visT = 0.2; this.updateVisibility(false); }
    this.updateFog(dt);
    this.render(dt);
  }

  /** Draws the 3D world, then the screen-space bars on top. */
  render(dt: number) {
    if (this.placement) this.placement.valid = this.canPlace(this.placement.kind, this.placement.tx, this.placement.ty, 0);
    this.world.frame(this, dt);
    this.renderOverlay();
  }

  updatePop() {
    for (const t of [0, 1] as Team[]) {
      let cap = 0;
      for (const b of this.buildings) if (b.team === t && b.complete && !b.dead) cap += b.def.pop;
      this.teams[t].popCap = Math.min(MAX_POP, cap);
      this.teams[t].pop = this.units.reduce((n, u) => n + (u.team === t ? 1 : 0), 0);
    }
  }

  // =============================================================== units
  stepPath(u: Unit, dt: number): boolean {
    if (!u.path.length) return true;
    const fi = Math.floor(u.y) * this.S + Math.floor(u.x);
    let step = u.def.speed * dt * (this.map.tiles[fi] === FORD ? 0.65 : 1);
    while (step > 0 && u.path.length) {
      const p = u.path[0];
      const dx = p.x - u.x, dy = p.y - u.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.001) this.face(u, dx, dy);
      if (d <= step) { u.x = p.x; u.y = p.y; step -= d; u.path.shift(); }
      else { u.x += (dx / d) * step; u.y += (dy / d) * step; step = 0; }
    }
    u.moving = true;
    return u.path.length === 0;
  }

  face(u: Unit, dx: number, dy: number) {
    const sx = dx - dy;
    if (Math.abs(sx) > 0.02) u.facing = sx > 0 ? 1 : -1;
    if (dx * dx + dy * dy > 1e-6) u.angle = Math.atan2(-dy, dx);
  }

  findEnemyNear(team: Team, x: number, y: number, r: number, unitsOnly = false): Ent | null {
    let best: Ent | null = null, bd = r;
    for (const e of this.units) {
      if (e.team === team || e.dead) continue;
      if (team === 0 && !this.isVisibleAt(e.x, e.y)) continue;
      const d = Math.hypot(e.x - x, e.y - y) - (e.military ? 0.6 : 0); // prefer soldiers
      if (d < bd) { bd = d; best = e; }
    }
    if (best || unitsOnly) return best;
    for (const b of this.buildings) {
      if (b.team === team || b.dead) continue;
      if (team === 0 && !b.seen) continue;
      const d = rectDist(x, y, b.tx, b.ty, b.size) + 1;
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }

  updateUnit(u: Unit, dt: number) {
    u.cd -= dt;
    u.moving = false;
    u.working = false;
    if (u.lunge > 0) u.lunge -= dt;
    const o = u.order;
    switch (o.type) {
      case 'idle': {
        if (u.path.length) this.stepPath(u, dt);
        if (u.military) {
          u.scanT -= dt;
          if (u.scanT <= 0) {
            u.scanT = 0.4 + Math.random() * 0.2;
            const e = this.findEnemyNear(u.team, u.x, u.y, u.def.sight);
            if (e) u.order = { type: 'attack', t: e, auto: true, ax: u.x, ay: u.y };
          }
        }
        break;
      }
      case 'move':
        if (this.stepPath(u, dt)) u.order = { type: 'idle' };
        break;
      case 'attackMove': {
        u.scanT -= dt;
        if (u.scanT <= 0) {
          u.scanT = 0.4 + Math.random() * 0.2;
          const e = this.findEnemyNear(u.team, u.x, u.y, u.def.sight);
          if (e) { u.order = { type: 'attack', t: e, auto: true, ax: u.x, ay: u.y, resume: o }; u.path = []; break; }
        }
        if (this.stepPath(u, dt)) {
          if (Math.hypot(u.x - o.x, u.y - o.y) > 2) this.orderMove(u, o.x, o.y, true);
          else u.order = { type: 'idle' };
        }
        break;
      }
      case 'attack': this.updateAttack(u, o, dt); break;
      case 'gather': this.updateGather(u, o, dt); break;
      case 'return': this.updateReturn(u, dt); break;
      case 'build': this.updateBuild(u, o.b, dt); break;
    }
  }

  endAttack(u: Unit, o: Extract<Order, { type: 'attack' }>) {
    u.path = [];
    // keep fighting if another enemy is close by (stay leashed to the original anchor)
    if (u.military || !o.auto) {
      const next = this.findEnemyNear(u.team, u.x, u.y, u.def.sight, true);
      if (next && (!o.auto || o.ax === undefined || o.ay === undefined || Math.hypot(next.x - o.ax, next.y - o.ay) < 10)) {
        u.order = { type: 'attack', t: next, auto: true, ax: o.ax ?? u.x, ay: o.ay ?? u.y, resume: o.resume };
        u.repathT = 0;
        return;
      }
    }
    if (o.resume && o.resume.type === 'attackMove') this.orderMove(u, o.resume.x, o.resume.y, true);
    else if (o.auto && o.ax !== undefined && o.ay !== undefined && Math.hypot(u.x - o.ax, u.y - o.ay) > 2 && u.team === 0) this.orderMove(u, o.ax, o.ay);
    else u.order = { type: 'idle' };
    u.scanT = 0;
  }

  updateAttack(u: Unit, o: Extract<Order, { type: 'attack' }>, dt: number) {
    const t = o.t;
    if (t.dead || (u.team === 0 && t instanceof Unit && !this.isVisibleAt(t.x, t.y))) { this.endAttack(u, o); return; }
    if (o.auto && o.ax !== undefined && o.ay !== undefined && Math.hypot(u.x - o.ax, u.y - o.ay) > 11) { o.resume = undefined; this.endAttack(u, o); return; }
    const range = u.def.range;
    const d = distTo(u.x, u.y, t);
    if (d <= range + (t instanceof Building ? 0.05 : 0.15)) {
      u.path = [];
      u.stuckT = 0;
      this.face(u, t.x - u.x, t.y - u.y);
      if (u.cd <= 0) { u.cd = u.def.cooldown; this.performAttack(u, t); }
      return;
    }
    u.repathT -= dt;
    if (u.repathT <= 0 || !u.path.length) {
      u.repathT = 0.6 + Math.random() * 0.3;
      let reached: boolean;
      if (t instanceof Building) {
        reached = range > 1.5
          ? this.pathTo(u, (x, y) => rectDist(x + 0.5, y + 0.5, t.tx, t.ty, t.size) <= range - 0.3, t.x, t.y)
          : this.pathTo(u, this.adjGoal(t.tx, t.ty, t.size), t.x, t.y);
      } else if (range > 1.5) {
        reached = this.pathTo(u, (x, y) => Math.hypot(x + 0.5 - t.x, y + 0.5 - t.y) <= range - 0.3, t.x, t.y);
      } else if (d < 2.5 && lineClear(this.grid, u.x, u.y, t.x, t.y)) {
        u.path = [{ x: t.x, y: t.y }]; reached = true;
      } else {
        const ttx = Math.floor(t.x), tty = Math.floor(t.y);
        reached = this.pathTo(u, (x, y) => Math.abs(x - ttx) <= 1 && Math.abs(y - tty) <= 1, t.x, t.y);
        if (reached) u.path.push({ x: t.x, y: t.y });
      }
      if (!reached && !u.path.length) { u.stuckT += 1; if (u.stuckT > 3) { this.endAttack(u, o); return; } }
    }
    this.stepPath(u, dt);
  }

  calcDamage(def: UnitDef | BuildingDef, t: Ent) {
    const bonus = (def as UnitDef).bonus;
    const mult = t instanceof Building ? bonus?.building ?? 1 : bonus?.[t.kind] ?? 1;
    const armor = t instanceof Building ? 1 : t.def.armor;
    return Math.max(1, (def.attack ?? 0) * mult - armor);
  }

  performAttack(u: Unit, t: Ent) {
    const dmg = this.calcDamage(u.def, t);
    u.lunge = 0.15;
    if (u.def.projectile) this.fire(u.x, u.y, 18, t, dmg, u.def.projectile, u);
    else {
      if (this.onScreen(u.x, u.y) && (u.team === 0 || this.isVisibleAt(u.x, u.y))) sfx.melee();
      this.applyDamage(t, dmg, u);
    }
  }

  /** Launches a projectile from (x,y) at height z (world units). Damage lands via the game-time hit queue. */
  fire(x: number, y: number, z: number, t: Ent, dmg: number, kind: 'arrow' | 'bullet', src: Ent) {
    const w = this.world;
    const from = new THREE.Vector3(x, w.heightAt(x, y) + z, y);
    const th = t instanceof Building ? Math.min(1.2, w.buildingTop(t) * 0.5) : 0.45;
    const to = new THREE.Vector3(t.x, (t instanceof Building ? 0 : w.heightAt(t.x, t.y)) + th, t.y);
    const dist = from.distanceTo(to);
    const show = src.team === 0 || this.isVisibleAt(x, y) || this.isVisibleAt(t.x, t.y);
    if (show && this.onScreen(x, y)) { if (kind === 'arrow') sfx.arrow(); else sfx.musket(); }
    const dur = kind === 'arrow' ? Math.max(0.15, dist / 11) : Math.max(0.06, dist / 35);
    this.hits.push({ t: dur, target: t, dmg, src });
    w.projectile(kind, from, to, dur, show);
  }

  applyDamage(t: Ent, dmg: number, src: Ent | null) {
    if (t.dead) return;
    if (src?.faction === 'conqueror') dmg *= DEV_CONQUEROR_DAMAGE;
    t.hp -= dmg;
    if (t.team === 0 && this.attackWarnT <= 0 && src && src.team !== 0) {
      this.attackWarnT = 15;
      this.bus.emit('toast', t instanceof Building ? tr('msg.bldAttacked', { name: t.def.name }) : tr('msg.attacked'), '#ff8a7a');
      this.bus.emit('ping', t.x, t.y);
      sfx.alarm();
    }
    if (t instanceof Unit && src && !src.dead && src.team !== t.team) {
      const o = t.order;
      const busy = o.type === 'attack' && !(o.auto && o.t instanceof Building);
      if (t.military && !busy && o.type !== 'move') {
        t.order = { type: 'attack', t: src, auto: true, ax: t.x, ay: t.y, resume: o.type === 'attackMove' ? o : undefined };
        t.path = [];
      }
    }
    this.ai.onDamaged(t, src);
    if (t.hp <= 0) this.kill(t, src);
  }

  kill(e: Ent, src: Ent | null) {
    if (e.dead) return;
    e.dead = true;
    if (src && src.team !== e.team) this.teams[src.team].stats.killed++;
    this.teams[e.team].stats.lost++;
    if (e instanceof Unit) {
      this.units = this.units.filter((u) => u !== e);
      this.world.removeUnit(e);
    } else {
      const b0: Building = e;
      for (let y: number = b0.ty; y < b0.ty + b0.size; y++) for (let x: number = b0.tx; x < b0.tx + b0.size; x++) {
        const i = y * this.S + x;
        if (this.bldAt[i] === e) { this.bldAt[i] = null; this.grid.blocked[i] = 0; }
      }
      this.buildings = this.buildings.filter((b) => b !== e);
      if (this.onScreen(e.x, e.y)) sfx.collapse();
      this.world.removeBuilding(e);
      for (const u of this.units) if (u.order.type === 'gather' && u.order.r === e) u.order = { type: 'idle' };
      if (e.kind === 'center') {
        this.over = e.team === 0 ? 'lose' : 'win';
        this.placement = null;
        this.time.delayedCall(1200, () => this.bus.emit('gameover', this.over));
      }
    }
    if (this.selected.includes(e)) this.select(this.selected.filter((s) => s !== e));
  }

  depleteResource(r: Resource) {
    r.dead = true;
    const i = r.ty * this.S + r.tx;
    this.resAt[i] = null;
    this.grid.blocked[i] = 0;
    this.resources = this.resources.filter((x) => x !== r);
    this.world.removeResource(r);
    if (this.selected.includes(r)) this.select([]);
  }

  /** After a resource is exhausted (or unreachable) look for the next one of the same type. */
  continueGathering(u: Unit, x: number, y: number, type: ResType, exclude?: Gatherable) {
    const n = this.findGatherable(u.team, type, x, y, 10, exclude);
    if (n) { u.order = { type: 'gather', r: n }; u.path = []; }
    else if (u.carry > 0) { u.order = { type: 'return' }; u.path = []; }
    else u.order = { type: 'idle' };
  }

  updateGather(u: Unit, o: Extract<Order, { type: 'gather' }>, dt: number) {
    const r = o.r;
    const isFarm = r instanceof Building;
    const type: ResType = isFarm ? 'food' : (r as Resource).resType;
    if (r.dead) { this.continueGathering(u, r.x, r.y, type); return; }
    if (isFarm) {
      if (!r.complete) { this.orderBuild(u, r); return; }
      if (r.farmer && r.farmer !== u && !r.farmer.dead && this.isFarming(r.farmer, r)) {
        this.continueGathering(u, r.x, r.y, 'food', r);
        return;
      }
      r.farmer = u;
    }
    if (u.carryType && u.carryType !== type) u.carry = 0;
    u.carryType = type;
    const inReach = isFarm
      ? rectDist(u.x, u.y, r.tx + 0.25, r.ty + 0.25, r.size - 0.5) <= 0.01
      : distTo(u.x, u.y, r) <= 0.78;
    if (!inReach) {
      if (!u.path.length) {
        const ok = isFarm
          ? this.pathTo(u, (x, y) => x >= r.tx && x < r.tx + r.size && y >= r.ty && y < r.ty + r.size, r.x, r.y,
            { x: r.tx + 0.5 + Math.random() * (r.size - 1), y: r.ty + 0.5 + Math.random() * (r.size - 1) })
          : this.pathTo(u, this.adjGoal((r as Resource).tx, (r as Resource).ty, 1), r.x, r.y);
        if (!ok) {
          o.fails = (o.fails ?? 0) + 1;
          if (o.fails > 2) { this.continueGathering(u, r.x, r.y, type, r); return; }
        }
      }
      this.stepPath(u, dt);
      return;
    }
    u.path = [];
    u.working = true;
    this.face(u, r.x - u.x, r.y - u.y);
    const key = isFarm ? 'farm' : (r as Resource).kind;
    let rate = this.teams[u.team].def.gather[key];
    if (u.team === 1) rate *= this.diff.gather;
    let amt = Math.min(rate * dt, CARRY_CAP - u.carry);
    if (!isFarm) amt = Math.min(amt, (r as Resource).amount);
    u.carry += amt;
    u.lastRes = { r, type, x: r.x, y: r.y };
    if (!isFarm) {
      (r as Resource).amount -= amt;
      if ((r as Resource).amount <= 0.001) this.depleteResource(r as Resource);
    }
    if (u.carry >= CARRY_CAP - 1e-6) { u.order = { type: 'return' }; u.path = []; }
    else if (r.dead) this.continueGathering(u, r.x, r.y, type);
  }

  updateReturn(u: Unit, dt: number) {
    if (u.carry <= 0 || !u.carryType) { this.resumeGather(u); return; }
    const drop = this.findDropoff(u.team, u.carryType, u.x, u.y);
    if (!drop) { u.order = { type: 'idle' }; return; }
    if (distTo(u.x, u.y, drop) <= 0.8) {
      const t = this.teams[u.team];
      t.res[u.carryType] += u.carry;
      t.stats.gathered += u.carry;
      u.carry = 0;
      u.path = [];
      this.resumeGather(u);
      return;
    }
    if (!u.path.length) {
      const ok = this.pathTo(u, this.adjGoal(drop.tx, drop.ty, drop.size), drop.x, drop.y);
      if (!ok && !u.path.length) { u.stuckT += 1; if (u.stuckT > 3) { u.order = { type: 'idle' }; u.stuckT = 0; } }
    }
    this.stepPath(u, dt);
  }

  resumeGather(u: Unit) {
    const lr = u.lastRes;
    if (lr && lr.r && !lr.r.dead) { u.order = { type: 'gather', r: lr.r }; u.path = []; }
    else if (lr) this.continueGathering(u, lr.x, lr.y, lr.type);
    else u.order = { type: 'idle' };
  }

  updateBuild(u: Unit, b: Building, dt: number) {
    if (b.dead) { u.order = { type: 'idle' }; return; }
    if (b.complete) { this.afterBuild(u, b); return; }
    if (distTo(u.x, u.y, b) <= 0.8) {
      u.path = [];
      u.working = true;
      this.face(u, b.x - u.x, b.y - u.y);
      const k = dt / b.def.buildTime;
      b.progress += k;
      b.hp = Math.min(b.maxHp, b.hp + b.maxHp * 0.9 * k);
      if (b.progress >= 1) this.completeBuilding(b);
      return;
    }
    if (!u.path.length) {
      const ok = this.pathTo(u, this.adjGoal(b.tx, b.ty, b.size), b.x, b.y);
      if (!ok && !u.path.length) { u.stuckT += 1; if (u.stuckT > 3) { u.order = { type: 'idle' }; u.stuckT = 0; } }
    }
    this.stepPath(u, dt);
  }

  completeBuilding(b: Building) {
    b.complete = true;
    b.progress = 1;
    this.world.refreshBuilding(b);
    if (b.team === 0) { this.bus.emit('toast', tr('msg.completed', { name: b.def.name }), '#bfe8a0'); sfx.build(); }
    if (this.selected.includes(b)) this.bus.emit('selection');
  }

  afterBuild(u: Unit, b: Building) {
    if (b.kind === 'farm' && (!b.farmer || b.farmer.dead || !this.isFarming(b.farmer, b))) { this.orderGather(u, b); return; }
    if (b.kind === 'camp') {
      let best: Resource | null = null, bd = 7;
      for (const r of this.resources) {
        const d = Math.hypot(r.x - b.x, r.y - b.y) - (r.kind === 'gold' ? 1 : 0);
        if (d < bd) { bd = d; best = r; }
      }
      if (best) { this.orderGather(u, best); return; }
    }
    // help finish any other nearby foundation
    const other = this.buildings.find((o) => o.team === u.team && !o.complete && !o.dead && Math.hypot(o.x - u.x, o.y - u.y) < 8);
    if (other) { this.orderBuild(u, other); return; }
    u.order = { type: 'idle' };
  }

  // =============================================================== buildings
  updateBuilding(b: Building, dt: number) {
    if (!b.complete) return;
    const team = this.teams[b.team];
    if (b.queue.length) {
      const kind = b.queue[0];
      const def = team.def.units[kind];
      b.trainT += dt;
      if (b.trainT >= def.trainTime) {
        b.trainT = def.trainTime;
        if (team.pop >= team.popCap) {
          if (b.team === 0 && this.popWarnT <= 0) {
            this.popWarnT = 12;
            this.bus.emit('toast', team.popCap >= MAX_POP ? tr('msg.popLimit') : tr('msg.buildHouses', { name: team.def.buildings.house.name }), '#ffd27a');
          }
          b.popBlocked = true;
        } else {
          b.popBlocked = false;
          b.queue.shift();
          b.trainT = 0;
          const p = this.spawnPointNear(b, b.rally);
          const u = this.spawnUnit(b.team, kind, p.x, p.y);
          team.stats.trained++;
          if (b.rally) {
            const ri = Math.floor(b.rally.y) * this.S + Math.floor(b.rally.x);
            const res = this.resAt[ri];
            const rb = this.bldAt[ri];
            if (u.kind === 'villager' && res) this.orderGather(u, res);
            else if (u.kind === 'villager' && rb && rb.team === b.team && (rb.kind === 'farm' || !rb.complete)) {
              if (rb.complete) this.orderGather(u, rb); else this.orderBuild(u, rb);
            } else this.orderMove(u, b.rally.x + (Math.random() - 0.5), b.rally.y + (Math.random() - 0.5));
          }
          if (b.team === 0) { this.bus.emit('trained'); sfx.train(); }
        }
      }
    }
    if (b.def.attack) {
      b.cd -= dt;
      if (b.cd <= 0) {
        let best: Unit | null = null, bd = b.def.range!;
        for (const u of this.units) {
          if (u.team === b.team || u.dead) continue;
          const d = rectDist(u.x, u.y, b.tx, b.ty, b.size);
          if (d < bd) { bd = d; best = u; }
        }
        if (best) {
          b.cd = b.def.cooldown!;
          this.fire(b.x, b.y, b.kind === 'tower' ? 2.0 : 1.2, best, this.calcDamage(b.def, best), b.def.projectile ?? 'arrow', b);
        } else b.cd = 0.3;
      }
    }
  }

  // =============================================================== physics-ish
  separate(dt: number) {
    const us = this.units;
    const n = us.length;
    const R = 0.42;
    const k = Math.min(1, dt * 8);
    for (let i = 0; i < n; i++) {
      const a = us[i];
      for (let j = i + 1; j < n; j++) {
        const b = us[j];
        let dx = b.x - a.x;
        if (dx > R || dx < -R) continue;
        let dy = b.y - a.y;
        if (dy > R || dy < -R) continue;
        let d2 = dx * dx + dy * dy;
        if (d2 >= R * R) continue;
        if (d2 < 1e-6) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; d2 = dx * dx + dy * dy; }
        const d = Math.sqrt(d2);
        const push = (R - d) * k;
        const wa = a.working ? 0.1 : a.moving ? 0.35 : 1;
        const wb = b.working ? 0.1 : b.moving ? 0.35 : 1;
        const ws = wa + wb;
        const nx = dx / d, ny = dy / d;
        this.nudge(a, -nx * push * wa / ws, -ny * push * wa / ws);
        this.nudge(b, nx * push * wb / ws, ny * push * wb / ws);
      }
    }
  }

  nudge(u: Unit, dx: number, dy: number) {
    const nx = u.x + dx, ny = u.y + dy;
    if (!this.grid.isBlocked(Math.floor(nx), Math.floor(ny))) { u.x = nx; u.y = ny; }
  }

  onScreen(x: number, y: number) {
    return this.world.onScreen(x, y, 0);
  }

  // =============================================================== fog of war
  isVisibleAt(x: number, y: number) {
    const fx = Math.floor(x), fy = Math.floor(y);
    if (fx < 0 || fy < 0 || fx >= this.S || fy >= this.S) return false;
    return this.visible[fy * this.S + fx] === 1;
  }

  updateVisibility(instant: boolean) {
    const S = this.S, vis = this.visible, exp = this.explored;
    vis.fill(0);
    const mark = (cx: number, cy: number, r: number) => {
      const r2 = r * r, fx = Math.floor(cx), fy = Math.floor(cy), ir = Math.ceil(r);
      for (let dy = -ir; dy <= ir; dy++) {
        const y = fy + dy;
        if (y < 0 || y >= S) continue;
        for (let dx = -ir; dx <= ir; dx++) {
          const x = fx + dx;
          if (x < 0 || x >= S || dx * dx + dy * dy > r2) continue;
          vis[y * S + x] = 1;
          exp[y * S + x] = 1;
        }
      }
    };
    if (this.revealAll) { vis.fill(1); exp.fill(1); }
    for (const u of this.units) if (u.team === 0) mark(u.x, u.y, u.def.sight);
    for (const b of this.buildings) if (b.team === 0) mark(b.x, b.y, b.def.sight + b.size / 2);
    for (const r of this.resources) {
      const e = exp[r.ty * S + r.tx] === 1;
      if (e !== r.shown) this.world.setResourceShown(r, e);
    }
    for (const b of this.buildings) {
      if (b.team === 0 || b.seen) continue;
      for (let y = b.ty; y < b.ty + b.size && !b.seen; y++) for (let x = b.tx; x < b.tx + b.size; x++) if (vis[y * S + x]) { b.seen = true; break; }
    }
    if (instant) { this.updateFog(10); }
  }

  updateFog(dt: number) {
    const S = this.S, a = this.fogAlpha;
    const k = Math.min(1, dt * 6);
    let changed = this.fogDirty;
    this.fogDirty = false;
    for (let i = 0; i < S * S; i++) {
      const target = this.visible[i] ? 0 : this.explored[i] ? 125 : 255;
      const cur = a[i];
      if (cur !== target) {
        const nv = Math.abs(target - cur) < 2 ? target : cur + (target - cur) * k;
        a[i] = nv;
        changed = true;
      }
    }
    if (changed) this.world.updateFog(a);
  }

  // =============================================================== screen-space overlay
  renderOverlay() {
    const bars = this.barGfx, w = this.world;
    bars.clear();
    const bar = (x: number, y: number, bw: number, f: number, color: number) => {
      bars.fillStyle(0x000000, 0.7); bars.fillRect(x - bw / 2 - 1, y - 1, bw + 2, 5);
      bars.fillStyle(color, 1); bars.fillRect(x - bw / 2, y, bw * Math.max(0, Math.min(1, f)), 3);
    };
    const hpColor = (f: number) => (f > 0.6 ? 0x5fd35f : f > 0.3 ? 0xf2c94c : 0xe5533d);
    const zs = Math.max(0.75, Math.min(1.3, this.view.zoom));
    for (const u of this.units) {
      const o = u.obj;
      if (!o.visible) continue;
      const sel = this.selected.includes(u);
      const carry = u.team === 0 && u.carry > 0.5 && u.carryType;
      if (!sel && u.hp >= u.maxHp && !carry) continue;
      const p = w.project(o.position.x, o.position.y + (u.kind === 'cavalry' ? 1.45 : 0.95), o.position.z);
      if (p.x < -40 || p.y < -40 || p.x > w.w + 40 || p.y > w.h + 40) continue;
      if (sel || u.hp < u.maxHp) { const f = u.hp / u.maxHp; bar(p.x, p.y, 20 * zs, f, hpColor(f)); }
      if (carry) {
        bars.fillStyle(u.carryType === 'food' ? 0xe0457a : u.carryType === 'wood' ? 0xa0703a : 0xf5c542, 1);
        bars.fillRect(p.x + 12 * zs, p.y - 1, 5, 5);
      }
    }
    for (const b of this.buildings) {
      if (!b.obj.visible) continue;
      const sel = this.selected.includes(b);
      const training = b.complete && b.team === 0 && b.queue.length > 0;
      if (!sel && b.hp >= b.maxHp && b.complete && !training) continue;
      const p = w.project(b.x, w.buildingTop(b) + 0.35, b.y);
      const bw = 40 * zs;
      if (sel || b.hp < b.maxHp) { const f = b.hp / b.maxHp; bar(p.x, p.y, bw, f, hpColor(f)); }
      if (!b.complete) bar(p.x, p.y + 7, bw, b.progress, 0x5ab0ff);
      else if (training) bar(p.x, p.y + 7, bw, b.trainT / this.teams[0].def.units[b.queue[0]].trainTime, 0xf2e6a0);
    }
    const sb = this.selected.length === 1 && this.selected[0] instanceof Building ? this.selected[0] : null;
    if (sb && sb.team === 0 && sb.rally) {
      const a = w.project(sb.x, 0.1, sb.y), c = w.project(sb.rally.x, w.heightAt(sb.rally.x, sb.rally.y), sb.rally.y);
      bars.lineStyle(1, 0xffffff, 0.35); bars.lineBetween(a.x, a.y, c.x, c.y);
    }
  }

  marker(x: number, y: number, color: number) { this.world.marker(x, y, color); }

  // =============================================================== selection & commands
  select(list: Selectable[], sound = false) {
    if (sound && list.length) sfx.select();
    this.selected = list;
    this.bus.emit('selection');
  }

  ownSelectedUnits() { return this.selected.filter((e): e is Unit => e instanceof Unit && e.team === 0); }

  /** Picks the entity under a screen position (raycast against the 3D models, generous for units). */
  pickAt(sx: number, sy: number, touch: boolean): Selectable | null {
    const e = this.world.pick(sx, sy, touch);
    if (e instanceof Resource) return this.explored[e.ty * this.S + e.tx] ? e : null;
    if (e) return e;
    const t = this.world.screenToTile(sx, sy);
    const tx = Math.floor(t.x), ty = Math.floor(t.y);
    if (tx < 0 || ty < 0 || tx >= this.S || ty >= this.S) return null;
    const b = this.bldAt[ty * this.S + tx];
    if (b && b.obj.visible) return b;
    const r = this.resAt[ty * this.S + tx];
    return r && this.explored[ty * this.S + tx] ? r : null;
  }

  commandAt(sx: number, sy: number, touch: boolean) {
    const units = this.ownSelectedUnits();
    if (!units.length) return;
    this.ack();
    const tgt = this.pickAt(sx, sy, touch);
    const t = this.world.screenToTile(sx, sy);
    const vills = units.filter((u) => u.kind === 'villager');
    const others = units.filter((u) => u.kind !== 'villager');
    if (tgt instanceof Unit || tgt instanceof Building) {
      if (tgt.team !== 0) {
        units.forEach((u) => this.orderAttack(u, tgt));
        this.marker(tgt.x, tgt.y, 0xff4040);
        return;
      }
      if (tgt instanceof Building) {
        if (!tgt.complete) vills.forEach((v) => this.orderBuild(v, tgt));
        else if (tgt.kind === 'farm') {
          vills.forEach((v, i) => {
            const target = i === 0 ? tgt : this.findGatherable(0, 'food', tgt.x, tgt.y, 12, tgt);
            if (target) this.orderGather(v, target);
          });
        } else if (tgt.def.dropoff.length) {
          vills.forEach((v) => { if (v.carry > 0) { v.order = { type: 'return' }; v.path = []; } else this.orderMove(v, t.x, t.y); });
        } else if (vills.length) vills.forEach((v) => this.orderMove(v, t.x, t.y));
        if (others.length) this.orderGroupMove(others, t.x, t.y);
        this.marker(tgt.x, tgt.y, 0x8ef07a);
        return;
      }
    }
    if (tgt instanceof Resource) {
      vills.forEach((v) => this.orderGather(v, tgt));
      if (others.length) this.orderGroupMove(others, t.x, t.y);
      this.marker(tgt.x, tgt.y, 0xf2e6a0);
      return;
    }
    this.orderGroupMove(units, t.x, t.y);
    this.marker(t.x, t.y, 0x8ef07a);
  }

  /** Plays the command acknowledgement after any command issued by the player. */
  private ack() { sfx.command(); }

  tap(sx: number, sy: number, touch: boolean, shift: boolean) {
    const t = this.world.screenToTile(sx, sy);
    if (this.placement) { this.placementTap(Math.floor(t.x), Math.floor(t.y), touch, shift); return; }
    const e = this.pickAt(sx, sy, touch);
    const ownUnits = this.ownSelectedUnits();
    const now = this.time.now;
    if (e && !(e instanceof Resource) && e.team === 0) {
      const helps = e instanceof Building && ownUnits.some((u) => u.kind === 'villager') && (!e.complete || e.kind === 'farm');
      if (helps) { this.commandAt(sx, sy, touch); return; }
      if (e instanceof Unit && this.lastTap.e === e && now - this.lastTap.t < 380) {
        this.select(this.units.filter((u) => u.team === 0 && u.kind === e.kind && this.world.onScreen(u.x, u.y, 0)), true);
      } else if (shift && e instanceof Unit && ownUnits.length) {
        this.select(this.selected.includes(e) ? this.selected.filter((s) => s !== e) : [...ownUnits, e]);
      } else this.select([e], true);
      this.lastTap = { t: now, e };
      return;
    }
    this.lastTap = { t: now, e };
    if (ownUnits.length) { this.commandAt(sx, sy, touch); return; }
    const sb = this.selected.length === 1 ? this.selected[0] : null;
    if (sb instanceof Building && sb.team === 0 && sb.complete && sb.def.trains.length && !(e instanceof Unit || e instanceof Building)) {
      sb.rally = { x: t.x, y: t.y };
      this.marker(t.x, t.y, 0xffffff);
      return;
    }
    this.select(e ? [e] : []);
  }

  boxSelect(r: { x1: number; y1: number; x2: number; y2: number }, add: boolean) {
    const x1 = Math.min(r.x1, r.x2), x2 = Math.max(r.x1, r.x2), y1 = Math.min(r.y1, r.y2), y2 = Math.max(r.y1, r.y2);
    const inBox = this.units.filter((u) => {
      if (u.team !== 0) return false;
      const p = this.world.project(u.obj.position.x, u.obj.position.y + 0.35, u.obj.position.z);
      return p.x >= x1 && p.x <= x2 && p.y >= y1 && p.y <= y2;
    });
    if (!inBox.length) { if (!add) this.select([]); return; }
    const army = inBox.filter((u) => u.military);
    const pick = army.length ? army : inBox;
    this.select(add ? [...new Set([...this.ownSelectedUnits(), ...pick])] : pick, true);
  }

  // =============================================================== UI-facing actions
  startPlacement(kind: BuildingKind) {
    const def = this.teams[0].def.buildings[kind];
    if (def.requires && !this.hasBuilding(0, def.requires)) {
      this.bus.emit('toast', tr('msg.requires', { name: this.teams[0].def.buildings[def.requires].name }), '#ffd27a');
      return;
    }
    const miss = this.missing(0, def.cost);
    if (miss) { this.bus.emit('toast', tr('msg.notEnough', { res: resName(miss) }), '#ffd27a'); return; }
    const c = this.view;
    this.placement = { kind, tx: Math.floor(c.x - def.size / 2), ty: Math.floor(c.y - def.size / 2), valid: false, armed: false };
    if (!this.isTouchDevice) {
      const p = this.input.activePointer;
      const t = this.world.screenToTile(p.x, p.y);
      this.placement.tx = Math.floor(t.x - def.size / 2 + 0.5);
      this.placement.ty = Math.floor(t.y - def.size / 2 + 0.5);
    }
    this.bus.emit('placement');
  }

  placementTap(tx: number, ty: number, touch: boolean, shift: boolean) {
    const pl = this.placement!;
    const s = this.teams[0].def.buildings[pl.kind].size;
    const nx = Math.floor(tx - s / 2 + 0.5), ny = Math.floor(ty - s / 2 + 0.5);
    if (touch) {
      const inside = tx >= pl.tx && tx < pl.tx + s && ty >= pl.ty && ty < pl.ty + s;
      if (inside && pl.armed) { this.confirmPlacement(false); return; }
      pl.tx = nx; pl.ty = ny; pl.armed = true;
      this.bus.emit('placement');
      return;
    }
    pl.tx = nx; pl.ty = ny;
    this.confirmPlacement(shift);
  }

  confirmPlacement(keep: boolean) {
    const pl = this.placement;
    if (!pl) return;
    const def = this.teams[0].def.buildings[pl.kind];
    if (!this.canPlace(pl.kind, pl.tx, pl.ty, 0)) { this.bus.emit('toast', tr('msg.cannotBuild'), '#ff8a7a'); return; }
    const miss = this.missing(0, def.cost);
    if (miss) { this.bus.emit('toast', tr('msg.notEnough', { res: resName(miss) }), '#ffd27a'); this.cancelPlacement(); return; }
    this.pay(0, def.cost);
    const b = this.placeBuilding(0, pl.kind, pl.tx, pl.ty, false);
    const vills = this.ownSelectedUnits().filter((u) => u.kind === 'villager');
    vills.forEach((v) => this.orderBuild(v, b));
    this.marker(b.x, b.y, 0x8ef07a);
    if (!keep) this.cancelPlacement();
  }

  cancelPlacement() {
    this.placement = null;
    this.bus.emit('placement');
  }

  stopSelected() {
    for (const u of this.ownSelectedUnits()) { u.order = { type: 'idle' }; u.path = []; }
  }

  idleVillagers() { return this.units.filter((u) => u.team === 0 && u.kind === 'villager' && u.order.type === 'idle'); }

  selectIdleVillager() {
    const idle = this.idleVillagers();
    if (!idle.length) { this.bus.emit('toast', tr('msg.noIdle'), '#cccccc'); return; }
    const cur = this.selected[0];
    const i = cur instanceof Unit ? (idle.indexOf(cur) + 1) % idle.length : 0;
    this.select([idle[i]]);
    this.centerOn(idle[i].x, idle[i].y);
  }

  selectArmy() {
    const army = this.units.filter((u) => u.team === 0 && u.military);
    if (!army.length) { this.bus.emit('toast', tr('msg.noArmy'), '#cccccc'); return; }
    this.select(army);
  }

  centerOn(tx: number, ty: number) {
    this.view.x = tx;
    this.view.y = ty;
    this.applyView();
  }

  /** Clamps the camera to the map and pushes it to the 3D renderer. */
  applyView() {
    const v = this.view, S = this.S;
    v.zoom = Phaser.Math.Clamp(v.zoom, 0.45, 2.4);
    v.x = Phaser.Math.Clamp(v.x, -2, S + 2);
    v.y = Phaser.Math.Clamp(v.y, -2, S + 2);
    this.world.setView(v.x, v.y, v.zoom);
  }

  /** Moves the camera so the content follows a screen drag of (dx,dy) pixels. */
  panBy(dx: number, dy: number) {
    const d = this.world.screenDeltaToTile(dx, dy);
    this.view.x -= d.x;
    this.view.y -= d.y;
    this.applyView();
  }

  centerOnBase() {
    const c = this.buildings.find((b) => b.team === 0 && b.kind === 'center');
    if (c) this.centerOn(c.x, c.y);
  }

  // =============================================================== input
  setupInput() {
    const input = this.input;
    input.mouse?.disableContextMenu();
    if (input.keyboard) {
      this.keys = input.keyboard.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,ESC,H,PERIOD,DELETE') as Record<string, Phaser.Input.Keyboard.Key>;
      this.keys.ESC.on('down', () => { if (this.cinematic) return; if (this.placement) this.cancelPlacement(); else this.select([]); });
      this.keys.H.on('down', () => { if (!this.cinematic) this.centerOnBase(); });
      this.keys.PERIOD.on('down', () => { if (!this.cinematic) this.selectIdleVillager(); });
    }
    input.on('pointerdown', (p: Phaser.Input.Pointer) => { if (!this.cinematic) this.onDown(p); });
    input.on('pointermove', (p: Phaser.Input.Pointer) => { if (!this.cinematic) this.onMove(p); });
    input.on('pointerup', (p: Phaser.Input.Pointer) => { if (!this.cinematic) this.onUp(p); });
    input.on('pointerupoutside', (p: Phaser.Input.Pointer) => { if (!this.cinematic) this.onUp(p); });
    input.on('wheel', (p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => {
      if (this.cinematic || this.ui?.isOverUI(p.x, p.y)) return;
      this.zoomAt(p.x, p.y, this.view.zoom * (dy > 0 ? 0.88 : 1.12));
    });
  }

  touchesDown() {
    const list: Phaser.Input.Pointer[] = [];
    for (const p of [this.input.pointer1, this.input.pointer2, this.input.pointer3]) if (p && p.isDown) list.push(p);
    return list;
  }

  onDown(p: Phaser.Input.Pointer) {
    unlockAudio();
    const ui = this.ui?.isOverUI(p.x, p.y) ?? false;
    const ev = p.event as MouseEvent | undefined;
    this.ptrs.set(p.id, { sx: p.x, sy: p.y, vx: this.view.x, vy: this.view.y, button: p.button, ui, moved: false, touch: p.wasTouch, shift: !!ev?.shiftKey });
    const touches = this.touchesDown();
    if (touches.length >= 2) {
      const [a, b] = touches;
      this.gesture = 'pinch';
      this.boxRect = null;
      this.pinch = { dist: Math.max(10, Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y)), zoom: this.view.zoom, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
    }
  }

  onMove(p: Phaser.Input.Pointer) {
    if (this.placement && !p.wasTouch && !p.isDown && !this.ui?.isOverUI(p.x, p.y)) {
      const t = this.world.screenToTile(p.x, p.y);
      const s = this.teams[0].def.buildings[this.placement.kind].size;
      this.placement.tx = Math.floor(t.x - s / 2 + 0.5);
      this.placement.ty = Math.floor(t.y - s / 2 + 0.5);
    }
    if (this.gesture === 'pinch') {
      const touches = this.touchesDown();
      if (touches.length >= 2) {
        const [a, b] = touches;
        const d = Math.max(10, Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y));
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        this.panBy(mx - this.pinch.mx, my - this.pinch.my);
        this.pinch.mx = mx; this.pinch.my = my;
        this.zoomAt(mx, my, this.pinch.zoom * d / this.pinch.dist);
      }
      return;
    }
    const st = this.ptrs.get(p.id);
    if (!st || st.ui || !p.isDown) return;
    const dx = p.x - st.sx, dy = p.y - st.sy;
    if (!st.moved && Math.hypot(dx, dy) > (st.touch ? 12 : 6)) st.moved = true;
    if (!st.moved) return;
    const boxing = (!st.touch && st.button === 0) || (st.touch && this.boxMode);
    if (boxing && !this.placement) this.boxRect = { x1: st.sx, y1: st.sy, x2: p.x, y2: p.y };
    else { this.view.x = st.vx; this.view.y = st.vy; this.panBy(dx, dy); }
  }

  onUp(p: Phaser.Input.Pointer) {
    const st = this.ptrs.get(p.id);
    this.ptrs.delete(p.id);
    if (this.gesture === 'pinch') { if (this.touchesDown().length === 0) this.gesture = null; return; }
    if (!st || st.ui || this.over) return;
    if (this.boxRect) { this.boxSelect(this.boxRect, st.shift); this.boxRect = null; return; }
    if (st.moved) return;
    if (st.button === 2) {
      if (this.placement) this.cancelPlacement();
      else {
        const sb = this.selected.length === 1 ? this.selected[0] : null;
        if (sb instanceof Building && sb.team === 0 && sb.def.trains.length) {
          const t = this.world.screenToTile(p.x, p.y);
          sb.rally = { x: t.x, y: t.y };
          this.marker(t.x, t.y, 0xffffff);
        } else this.commandAt(p.x, p.y, false);
      }
      return;
    }
    if (st.button !== 0) return;
    this.tap(p.x, p.y, st.touch, st.shift);
  }

  /** Zooms keeping the ground point under (sx,sy) fixed on screen. */
  zoomAt(sx: number, sy: number, z: number) {
    const before = this.world.screenToTile(sx, sy);
    this.view.zoom = Phaser.Math.Clamp(z, 0.45, 2.4);
    this.applyView();
    const after = this.world.screenToTile(sx, sy);
    this.view.x += before.x - after.x;
    this.view.y += before.y - after.y;
    this.applyView();
  }

  updateCamera(dt: number) {
    const k = this.keys;
    if (!k) return;
    const sp = 700 * dt;
    let dx = 0, dy = 0;
    if (k.A.isDown || k.LEFT.isDown) dx += sp;
    if (k.D.isDown || k.RIGHT.isDown) dx -= sp;
    if (k.W.isDown || k.UP.isDown) dy += sp;
    if (k.S.isDown || k.DOWN.isDown) dy -= sp;
    if (dx || dy) this.panBy(dx, dy);
  }

  // used by the minimap
  terrainColor(i: number) {
    const t = this.map.tiles[i];
    return t === WATER ? 0x2b5f94 : t === FORD ? 0x5c96aa : t === SAND ? 0xc0ab72 : t === DIRT ? 0x84704c : 0x4f7f34;
  }
}
