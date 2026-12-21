// Wandering animals: some guanacos stroll around the tile they stand on, stopping to graze and look around.
// Purely visual: the resource keeps its tile (path blocking, gathering range), so a roamer never goes far, and it
// walks back home and holds still as soon as a villager is sent to gather from it.
import * as THREE from 'three';

/** Farthest a roamer strays from its home tile's center, in tiles. */
const RANGE = 1.7;
/** Tiles per second that match the feet of the Walk clip at the model's scale. */
const WALK_SPEED = 0.28;
/** Speed-up (of the clip and the motion alike) when called home by a villager. */
const HURRY = 2.2;
const TURN = 1.8; // radians per second

/** What a roamer needs to know about the world around it. */
export interface Terrain {
  /** Can an animal stand at this point? */
  free(x: number, z: number): boolean;
  height(x: number, z: number): number;
}

export class Roamer {
  private target: THREE.Vector2 | null = null;
  private rest = Math.random() * 6;
  private w = 0; // weight of the walk clip, 0 = idle

  constructor(private obj: THREE.Object3D, private home: THREE.Vector2,
    private mixer: THREE.AnimationMixer, private idle: THREE.AnimationAction, private walk: THREE.AnimationAction) {
    walk.play();
    this.blend(0);
  }

<<<<<<< HEAD
  /** `seen` = on screen: elsewhere the animal still moves, but its skeleton is not animated (the costly part). */
  update(dt: number, hunted: boolean, seen: boolean, terrain: Terrain, others: Iterable<Roamer>) {
=======
  /** `animDt` = time to advance the clips by; 0 on frames where the animation is skipped. */
  update(dt: number, animDt: number, hunted: boolean, terrain: Terrain, others: Iterable<Roamer>) {
>>>>>>> 13961cc8f1547023ac339c997277c3ce19ca5160
    const p = this.obj.position;
    if (hunted) {
      this.target = Math.hypot(this.home.x - p.x, this.home.y - p.z) > 0.05 ? this.home : null;
      this.rest = 4; // stays a while after the villagers have left
    } else if (!this.target && (this.rest -= dt) <= 0) {
      this.target = this.pickTarget(terrain, others);
      if (!this.target) this.rest = 2;
    }
    const pace = hunted ? HURRY : 1;
    this.blend(this.w + ((this.target ? 1 : 0) - this.w) * Math.min(1, dt * 5));
    this.walk.timeScale = pace;
    if (this.target) this.stepTo(this.target, dt, pace, hunted, terrain);
<<<<<<< HEAD
    if (seen) this.mixer.update(dt);
=======
    if (animDt) this.mixer.update(animDt);
>>>>>>> 13961cc8f1547023ac339c997277c3ce19ca5160
  }

  private blend(w: number) {
    this.w = w;
    this.walk.setEffectiveWeight(w);
    this.idle.setEffectiveWeight(1 - w);
  }

  private stepTo(t: THREE.Vector2, dt: number, pace: number, hunted: boolean, terrain: Terrain) {
    const p = this.obj.position;
    const dx = t.x - p.x, dz = t.y - p.z, dist = Math.hypot(dx, dz);
    // models face +x, so a turn of `a` around y looks along (cos a, -sin a)
    const want = Math.atan2(-dz, dx) - this.obj.rotation.y;
    const diff = Math.atan2(Math.sin(want), Math.cos(want));
    const turn = TURN * pace * dt;
    this.obj.rotation.y += Math.max(-turn, Math.min(turn, diff));
    // slows down in sharp turns, and while the walk clip is still fading in
    const step = Math.min(dist, WALK_SPEED * pace * this.w * Math.max(0, Math.cos(diff)) * dt);
    const x = p.x + (dx / (dist || 1)) * step, z = p.z + (dz / (dist || 1)) * step;
    const newTile = Math.floor(x) !== Math.floor(p.x) || Math.floor(z) !== Math.floor(p.z);
    if (!hunted && newTile && !terrain.free(x, z)) { this.stop(); return; } // something was built in the way
    p.set(x, terrain.height(x, z), z);
    if (dist - step < 0.03) this.stop();
  }

  private stop() {
    this.target = null;
    this.rest = 4 + Math.random() * 8;
  }

  /** A random spot near home with a clear way there and, from there, back home. */
  private pickTarget(terrain: Terrain, others: Iterable<Roamer>) {
    const from = new THREE.Vector2(this.obj.position.x, this.obj.position.z);
    const near = [...others].filter((o) => o !== this);
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2, d = RANGE * Math.sqrt(Math.random());
      const t = new THREE.Vector2(this.home.x + Math.cos(a) * d, this.home.y + Math.sin(a) * d);
      if (t.distanceTo(from) < 0.8) continue;
      if (this.clear(from, t, terrain, near) && this.clear(t, this.home, terrain, near)) return t;
    }
    return null;
  }

  private clear(a: THREE.Vector2, b: THREE.Vector2, terrain: Terrain, near: Roamer[]) {
    const len = a.distanceTo(b), n = Math.ceil(len / 0.2);
    const sx = len ? (-(b.y - a.y) / len) * 0.25 : 0, sz = len ? ((b.x - a.x) / len) * 0.25 : 0; // half a body's width
    for (let i = 1; i <= n; i++) {
      const x = a.x + (b.x - a.x) * (i / n), z = a.y + (b.y - a.y) * (i / n);
      if (!terrain.free(x + sx, z + sz) || !terrain.free(x - sx, z - sz)) return false;
      for (const o of near) {
        const q = o.obj.position;
        if (Math.hypot(q.x - x, q.z - z) < 0.8 || (o.target && Math.hypot(o.target.x - x, o.target.y - z) < 0.8)) return false;
      }
    }
    return true;
  }
}
