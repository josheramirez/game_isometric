import * as THREE from 'three';
import { BuildingDef, BuildingKind, Faction, ResType, Team, UnitDef, UnitKind } from './config';
import { ResKind } from './map';
import type { P } from './path';

export class Resource {
  readonly isResource = true;
  dead = false;
  /** 3D handle: either an individual mesh or a slot in an instanced mesh (trees). */
  obj: THREE.Object3D | null = null;
  inst: { mesh: THREE.InstancedMesh; idx: number; m: THREE.Matrix4 } | null = null;
  shown = true;
  constructor(public id: number, public kind: ResKind, public tx: number, public ty: number, public amount: number) {}
  get resType(): ResType { return this.kind === 'tree' ? 'wood' : this.kind === 'gold' ? 'gold' : 'food'; }
  get x() { return this.tx + 0.5; }
  get y() { return this.ty + 0.5; }
}

export type Ent = Unit | Building;
export type Gatherable = Resource | Building;

export type Order =
  | { type: 'idle' }
  | { type: 'move'; x: number; y: number }
  | { type: 'attackMove'; x: number; y: number }
  | { type: 'attack'; t: Ent; auto?: boolean; ax?: number; ay?: number; resume?: Order }
  | { type: 'gather'; r: Gatherable; fails?: number }
  | { type: 'return' }
  | { type: 'build'; b: Building };

export class Unit {
  readonly isUnit = true;
  hp: number;
  maxHp: number;
  dead = false;
  order: Order = { type: 'idle' };
  path: P[] = [];
  carry = 0;
  carryType: ResType | null = null;
  lastRes: { r: Gatherable | null; type: ResType; x: number; y: number } | null = null;
  cd = 0;
  scanT = Math.random() * 0.5;
  repathT = 0;
  animT = Math.random() * 10;
  moving = false;
  lunge = 0;
  facing = 1;
  stuckT = 0;
  working = false;
  /** Facing angle around the vertical axis (radians, 0 = +x). */
  angle = Math.PI * 0.75;
  obj!: THREE.Object3D;
  constructor(public id: number, public team: Team, public faction: Faction, public kind: UnitKind, public def: UnitDef,
    public x: number, public y: number) {
    this.hp = this.maxHp = def.hp;
  }
  get military() { return this.kind !== 'villager'; }
}

export class Building {
  readonly isBuilding = true;
  hp: number;
  maxHp: number;
  dead = false;
  complete = false;
  progress = 0;
  queue: UnitKind[] = [];
  trainT = 0;
  rally: P | null = null;
  cd = 0;
  seen = false;
  farmer: Unit | null = null;
  popBlocked = false;
  obj!: THREE.Object3D;
  constructor(public id: number, public team: Team, public faction: Faction, public kind: BuildingKind, public def: BuildingDef,
    public tx: number, public ty: number) {
    this.maxHp = def.hp;
    this.hp = def.hp;
  }
  get size() { return this.def.size; }
  get x() { return this.tx + this.def.size / 2; }
  get y() { return this.ty + this.def.size / 2; }
}

export function rectDist(x: number, y: number, rx: number, ry: number, s: number) {
  const dx = Math.max(rx - x, 0, x - (rx + s));
  const dy = Math.max(ry - y, 0, y - (ry + s));
  return Math.hypot(dx, dy);
}

export function distTo(x: number, y: number, e: Ent | Resource): number {
  if (e instanceof Unit) return Math.hypot(e.x - x, e.y - y);
  if (e instanceof Building) return rectDist(x, y, e.tx, e.ty, e.size);
  return rectDist(x, y, e.tx, e.ty, 1);
}
