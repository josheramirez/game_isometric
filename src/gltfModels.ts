// Hand-made, rigged unit models exported from Blender (glTF). Units without one use the procedural models in models.ts.
// Conventions match models.ts: 1 tile = 1 world unit, feet at y = 0, the returned object faces +X.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { Faction, TEAM_COLORS, UnitKind } from './config';
import warriorUrl from '../new/export/atacameno_warrior.glb?url';

interface ModelDef {
  url: string;
  /** Blender units -> tiles (the procedural humans are ~0.8 tall to the top of the head). */
  scale: number;
  /** Extra width (shoulder axis) and depth on top of `scale`, to bulk up a slim model. */
  girth?: [number, number];
  /** Rotation that turns the model to face +X (glTF characters face +Z). */
  yaw: number;
}

const DEFS: Partial<Record<`${Faction}_${UnitKind}`, ModelDef>> = {
  native_melee: { url: warriorUrl, scale: 0.52, girth: [1.4, 1.3], yaw: Math.PI / 2 },
};

interface Template { scene: THREE.Object3D; clips: THREE.AnimationClip[]; def: ModelDef }
const templates = new Map<string, Template>();

/** Loads every glTF unit model. A model that fails to load is skipped, so that unit keeps its procedural look. */
export async function loadUnitModels() {
  const loader = new GLTFLoader();
  await Promise.all(Object.entries(DEFS).map(async ([key, def]) => {
    try {
      const gltf = await loader.loadAsync(def!.url);
      templates.set(key, { scene: gltf.scene, clips: gltf.animations, def: def! });
    } catch (err) {
      console.warn(`unit model ${key} failed to load, using the procedural one`, err);
    }
  }));
}

export function hasUnitModel(f: Faction, kind: UnitKind) { return templates.has(`${f}_${kind}`); }

/**
 * A rigged model's animation state. Any clip may be missing: the unit then falls back to the procedural motion for it.
 * w = walk weight (0 standing .. 1 walking), a = attack weight, lunge = last seen Unit.lunge (to spot a new strike).
 */
export interface UnitAnim {
  mixer: THREE.AnimationMixer;
  walk: THREE.AnimationAction | null;
  idle: THREE.AnimationAction | null;
  attack: THREE.AnimationAction | null;
  death: THREE.AnimationAction | null;
  w: number;
  a: number;
  lunge: number;
}

const matCache = new Map<string, THREE.Material>();

/**
 * A fresh instance of a unit's glTF model in team colors, or null if it has none.
 * `wrap` lets the caller adapt each material (e.g. add fog of war); materials are shared per (model, team, wrap key).
 */
export function makeUnitModel(f: Faction, kind: UnitKind, team: number, wrapKey = '', wrap?: (m: THREE.MeshLambertMaterial) => THREE.Material) {
  const key = `${f}_${kind}`, t = templates.get(key);
  if (!t) return null;
  const model = cloneSkinned(t.scene);
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    const src = mesh.material as THREE.MeshStandardMaterial;
    const ck = `${key}|${src.name}|${team}|${wrapKey}`;
    let mat = matCache.get(ck);
    if (!mat) {
      // Lambert + flat shading, like the rest of the low-poly world
      const lam = new THREE.MeshLambertMaterial({ map: src.map, color: src.color, side: src.side, flatShading: true });
      if (/team/i.test(src.name)) lam.color.setHex(TEAM_COLORS[team]);
      mat = wrap ? wrap(lam) : lam;
      matCache.set(ck, mat);
    }
    mesh.material = mat;
  });
  const inner = new THREE.Group();
  inner.rotation.y = t.def.yaw;
  // scale is applied in the model's own frame (before the yaw), so x is shoulder width and z is depth
  const [gw, gd] = t.def.girth ?? [1, 1];
  inner.scale.set(t.def.scale * gw, t.def.scale, t.def.scale * gd);
  inner.add(model);
  const root = new THREE.Group();
  root.add(inner);
  const mixer = new THREE.AnimationMixer(model);
  const action = (re: RegExp, once = false) => {
    const clip = t.clips.find((c) => re.test(c.name));
    if (!clip) return null;
    const act = mixer.clipAction(clip);
    if (once) { act.setLoop(THREE.LoopOnce, 1); act.clampWhenFinished = true; }
    return act;
  };
  const walk = action(/walk/i), idle = action(/idle/i), attack = action(/attack/i, true), death = action(/death|die/i, true);
  // walk and idle loop all the time and are cross-faded by weight; attack and death are one-shots started on demand
  if (walk) { walk.play(); walk.setEffectiveWeight(0); }
  if (idle) { idle.play(); idle.setEffectiveWeight(1); }
  const anim: UnitAnim = { mixer, walk, idle, attack, death, w: 0, a: 0, lunge: 0 };
  return { root, anim };
}
