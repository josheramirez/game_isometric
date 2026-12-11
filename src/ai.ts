import { t } from './i18n';
// Computer opponent: runs an economy, expands, trains a mixed army and attacks in growing waves.
import { BuildingKind, DIFFICULTY, MAX_POP, ResType, Team, UnitKind } from './config';
import { Building, Ent, Unit } from './entities';
import type { GameScene } from './scenes/GameScene';

export class AI {
  t = 0;
  tick = 0;
  waves = 0;
  nextWave: number;
  waveSize: number;
  defendT = 0;
  threat: { x: number; y: number } | null = null;
  attacking = false;
  rebalanceT = 20;

  constructor(private g: GameScene, private team: Team) {
    const d = DIFFICULTY[g.settings.difficulty];
    this.nextWave = d.firstAttack;
    this.waveSize = d.wave;
  }

  get d() { return DIFFICULTY[this.g.settings.difficulty]; }
  get st() { return this.g.teams[this.team]; }
  get center() { return this.g.buildings.find((b) => b.team === this.team && b.kind === 'center' && !b.dead) ?? null; }

  onDamaged(t: Ent, src: Ent | null) {
    if (t.team !== this.team || !src || src.team === this.team) return;
    const c = this.center;
    if (!c) return;
    if (Math.hypot(t.x - c.x, t.y - c.y) < 18) { this.threat = { x: src.x, y: src.y }; this.defendT = 12; }
  }

  update(dt: number) {
    this.t += dt;
    this.defendT -= dt;
    this.tick -= dt;
    if (this.tick > 0) return;
    this.tick = 1;
    const c = this.center;
    if (!c) return;
    this.economy(c);
    this.construction(c);
    this.military(c);
  }

  // ------------------------------------------------------------------ economy
  economy(c: Building) {
    const g = this.g;
    const mine = g.units.filter((u) => u.team === this.team);
    const vills = mine.filter((u) => u.kind === 'villager');
    const room = this.st.pop < this.st.popCap;
    if (vills.length + c.queue.length < this.d.villagers && c.queue.length < 2 && room) g.queueUnit(c, 'villager');

    // desired distribution of gatherers
    const want: Record<ResType, number> = this.t < 150 ? { food: 0.55, wood: 0.35, gold: 0.1 }
      : this.t < 360 ? { food: 0.45, wood: 0.3, gold: 0.25 } : { food: 0.4, wood: 0.28, gold: 0.32 };
    // lean towards whatever is running low, away from what is piling up
    const res = this.st.res;
    let sum = 0;
    for (const k of ['food', 'wood', 'gold'] as ResType[]) {
      want[k] *= res[k] > 500 ? 0.4 : res[k] > 300 ? 0.7 : res[k] < 100 ? 1.4 : 1;
      sum += want[k];
    }
    for (const k of ['food', 'wood', 'gold'] as ResType[]) want[k] /= sum;
    const count: Record<ResType, number> = { food: 0, wood: 0, gold: 0 };
    for (const v of vills) {
      const ty = this.taskType(v);
      if (ty) count[ty]++;
    }
    for (const v of vills) {
      if (v.order.type !== 'idle') continue;
      const total = vills.length;
      const order = (['food', 'wood', 'gold'] as ResType[]).sort((a, b) => (count[a] - want[a] * total) - (count[b] - want[b] * total));
      let assigned = false;
      for (const type of order) {
        const r = g.findGatherable(this.team, type, c.x, c.y, 26);
        // natural food far from town: farms are better than long walks
        if (type === 'food' && (!r || Math.hypot(r.x - c.x, r.y - c.y) > 12) && this.tryBuild('farm', c, v)) { assigned = true; count.food++; break; }
        if (r && Math.hypot(r.x - c.x, r.y - c.y) < 26) {
          g.orderGather(v, r);
          count[type]++;
          assigned = true;
          break;
        }
      }
      if (!assigned) g.orderMove(v, c.x + 2, c.y + 3);
    }
    // every so often move one gatherer from the most over-staffed resource to the most needed one
    this.rebalanceT -= 1;
    if (this.rebalanceT <= 0 && vills.length >= 8) {
      this.rebalanceT = 8;
      const total = vills.length;
      const types = (['food', 'wood', 'gold'] as ResType[]).sort((a, b) => (count[a] - want[a] * total) - (count[b] - want[b] * total));
      const need = types[0], over = types[2];
      if (count[need] - want[need] * total <= -1.5) {
        const mover = vills.find((v) => this.taskType(v) === over && v.carry < 3 && !(v.order.type === 'gather' && v.order.r instanceof Building));
        const r = mover && g.findGatherable(this.team, need, c.x, c.y, 26);
        if (mover && r) { mover.carry = 0; g.orderGather(mover, r); }
      }
    }
  }

  taskType(v: Unit): ResType | null {
    const o = v.order;
    if (o.type === 'gather') return o.r instanceof Building ? 'food' : o.r.resType;
    if (o.type === 'return') return v.carryType;
    return null;
  }

  // ------------------------------------------------------------------ buildings
  count(kind: BuildingKind, includeSites = true) {
    return this.g.buildings.filter((b) => b.team === this.team && b.kind === kind && !b.dead && (includeSites || b.complete)).length;
  }

  construction(c: Building) {
    const g = this.g;
    const vills = g.units.filter((u) => u.team === this.team && u.kind === 'villager');
    const sites = g.buildings.filter((b) => b.team === this.team && !b.complete);
    // make sure foundations get finished
    for (const s of sites) {
      const builders = vills.filter((v) => v.order.type === 'build' && v.order.b === s).length;
      if (!builders) { const v = this.pickBuilder(s.x, s.y); if (v) g.orderBuild(v, s); }
    }
    if (sites.length >= 2) return;
    const st = this.st;
    const housesPending = sites.some((b) => b.kind === 'house');
    if (!housesPending && st.popCap < MAX_POP && st.popCap - st.pop <= 4) { this.tryBuild('house', c); return; }
    if (vills.length >= 6 && this.count('camp') === 0) { this.tryBuild('camp', c, undefined, 'wood'); return; }
    if (vills.length >= 8 && this.count('barracks') === 0 && this.t > 70) { this.tryBuild('barracks', c); return; }
    if (vills.length >= 11 && this.count('camp') < 2) { this.tryBuild('camp', c, undefined, 'gold'); return; }
    if (vills.length >= 13 && this.count('stable') === 0 && this.count('barracks', false) > 0) { this.tryBuild('stable', c); return; }
    if (this.t > 360 && this.count('tower') < (this.g.settings.difficulty === 'easy' ? 0 : this.g.settings.difficulty === 'normal' ? 1 : 2)) { this.tryBuild('tower', c); return; }
    if (this.t > 600 && this.count('barracks') < 2 && vills.length >= 16) { this.tryBuild('barracks', c); return; }
  }

  pickBuilder(x: number, y: number): Unit | null {
    let best: Unit | null = null, bd = Infinity;
    for (const u of this.g.units) {
      if (u.team !== this.team || u.kind !== 'villager' || u.order.type === 'build') continue;
      const d = Math.hypot(u.x - x, u.y - y) + (u.order.type === 'idle' ? -5 : 0) + (u.carry > 5 ? 3 : 0);
      if (d < bd) { bd = d; best = u; }
    }
    return best;
  }

  tryBuild(kind: BuildingKind, c: Building, builder?: Unit, near?: ResType): boolean {
    const g = this.g;
    const def = this.st.def.buildings[kind];
    if (!g.canAfford(this.team, def.cost)) return false;
    if (def.requires && !g.hasBuilding(this.team, def.requires)) return false;
    let ax = c.x, ay = c.y, minR = 3, maxR = 11;
    if (near) {
      const r = g.findGatherable(this.team, near, c.x, c.y, 24);
      if (!r) return false;
      ax = r.x; ay = r.y; minR = 1; maxR = 5;
    } else if (kind === 'farm') { minR = 3; maxR = 12; }
    else if (kind === 'tower') {
      const ex = g.buildings.find((b) => b.team !== this.team && b.kind === 'center');
      if (ex) { const d = Math.hypot(ex.x - c.x, ex.y - c.y); ax = c.x + (ex.x - c.x) / d * 6; ay = c.y + (ex.y - c.y) / d * 6; minR = 0; maxR = 5; }
    }
    const spot = this.findSpot(kind, ax, ay, minR, maxR);
    if (!spot) return false;
    g.pay(this.team, def.cost);
    const b = g.placeBuilding(this.team, kind, spot.x, spot.y, false);
    const v = builder ?? this.pickBuilder(b.x, b.y);
    if (v) g.orderBuild(v, b);
    return true;
  }

  findSpot(kind: BuildingKind, ax: number, ay: number, minR: number, maxR: number) {
    const g = this.g;
    const s = this.st.def.buildings[kind].size;
    const cands: { x: number; y: number; d: number }[] = [];
    for (let y = Math.floor(ay - maxR); y <= ay + maxR; y++) for (let x = Math.floor(ax - maxR); x <= ax + maxR; x++) {
      const d = Math.hypot(x + s / 2 - ax, y + s / 2 - ay);
      if (d < minR || d > maxR) continue;
      cands.push({ x, y, d: d + Math.random() * 1.5 });
    }
    cands.sort((a, b) => a.d - b.d);
    for (const p of cands) {
      if (!g.canPlace(kind, p.x, p.y, this.team)) continue;
      // keep a one-tile walkway around buildings so units never get boxed in
      let ok = true;
      for (let y = p.y - 1; y <= p.y + s && ok; y++) for (let x = p.x - 1; x <= p.x + s; x++) {
        if (x < 0 || y < 0 || x >= g.S || y >= g.S) continue;
        const bb = g.bldAt[y * g.S + x];
        if (bb && !(kind === 'farm' && bb.kind === 'farm')) { ok = false; break; }
      }
      if (ok) return p;
    }
    return null;
  }

  // ------------------------------------------------------------------ army
  military(c: Building) {
    const g = this.g;
    const army = g.units.filter((u) => u.team === this.team && u.military);
    // train
    const enemy = g.units.filter((u) => u.team !== this.team && u.military);
    const ec = { melee: 0, ranged: 0, cavalry: 0 } as Record<string, number>;
    enemy.forEach((u) => ec[u.kind]++);
    const vills = g.units.filter((u) => u.team === this.team && u.kind === 'villager').length;
    const reserveVillagers = vills < this.d.villagers * 0.6;
    for (const b of g.buildings) {
      if (b.team !== this.team || !b.complete || !b.def.trains.length || b.kind === 'center' || b.queue.length >= 2) continue;
      if (this.st.pop >= this.st.popCap) break;
      let kind: UnitKind = b.def.trains[0];
      if (b.def.trains.length > 1) {
        const r = Math.random();
        if (ec.cavalry > ec.melee + ec.ranged) kind = 'melee';
        else if (ec.melee > ec.ranged + 2) kind = 'ranged';
        else kind = r < 0.5 ? 'melee' : 'ranged';
      }
      const cost = this.st.def.units[kind].cost;
      const r = this.st.res;
      if (reserveVillagers && r.food < (cost.food ?? 0) + 50) continue;
      g.queueUnit(b, kind);
    }

    // defend
    if (this.defendT > 0 && this.threat) {
      const intruders = g.units.filter((u) => u.team !== this.team && Math.hypot(u.x - c.x, u.y - c.y) < 18);
      if (intruders.length) {
        for (const u of army) {
          if (u.order.type === 'attack' && !u.order.auto) continue;
          let best = intruders[0], bd = Infinity;
          for (const e of intruders) { const d = Math.hypot(e.x - u.x, e.y - u.y); if (d < bd) { bd = d; best = e; } }
          if (Math.hypot(u.x - c.x, u.y - c.y) < 26) g.orderAttack(u, best);
        }
        return;
      }
      this.defendT = 0;
    }

    // attack waves
    const idle = army.filter((u) => u.order.type === 'idle' || u.order.type === 'move');
    if (this.t >= this.nextWave && idle.length >= this.waveSize) {
      const target = this.pickTarget();
      if (target) {
        idle.sort((a, b) => b.hp - a.hp);
        g.orderGroupMove(idle.slice(0, this.waveSize + 2), target.x, target.y, true);
        this.waves++;
        this.waveSize += this.d.waveGrow;
        this.nextWave = this.t + this.d.attackEvery;
        if (this.waves === 1) g.bus.emit('toast', t('msg.enemyMarch'), '#ff8a7a');
      }
    } else if (this.attacking) {
      // keep reinforcing late game
    }
    // idle soldiers gather near home
    for (const u of army) {
      if (u.order.type === 'idle' && Math.hypot(u.x - c.x, u.y - c.y) > 9 && Math.hypot(u.x - c.x, u.y - c.y) < 24) {
        g.orderMove(u, c.x + 3 + Math.random() * 3, c.y + 3 + Math.random() * 3);
      }
    }
    // late game: soldiers far from home with nothing to do keep pushing
    for (const u of army) {
      if (u.order.type === 'idle' && Math.hypot(u.x - c.x, u.y - c.y) >= 24) {
        const t = this.pickTarget();
        if (t) g.orderMove(u, t.x, t.y, true);
      }
    }
  }

  pickTarget(): { x: number; y: number } | null {
    const g = this.g;
    const c = this.center!;
    const enemyB = g.buildings.filter((b) => b.team !== this.team && !b.dead);
    if (!enemyB.length) return null;
    // early waves raid the nearest buildings, later waves go for the town center
    const center = enemyB.find((b) => b.kind === 'center');
    if (this.waves >= 2 && center) return { x: center.x, y: center.y };
    enemyB.sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y));
    return { x: enemyB[0].x, y: enemyB[0].y };
  }
}
