// Hand-made, rigged unit models exported from Blender (glTF). Units without one use the procedural models in models.ts.
// Conventions match models.ts: 1 tile = 1 world unit, feet at y = 0, the returned object faces +X.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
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
  /** Triangles to aim for on the battlefield, where units are tiny. Icons and portraits use the full model. */
  fieldTris: number;
}

const DEFS: Partial<Record<`${Faction}_${UnitKind}`, ModelDef>> = {
  native_melee: { url: warriorUrl, scale: 0.52, girth: [1.4, 1.3], yaw: Math.PI / 2, fieldTris: 750 },
};

interface Template { scene: THREE.Object3D; field: THREE.Object3D; clips: THREE.AnimationClip[]; def: ModelDef }
const templates = new Map<string, Template>();

const isTeamMat = (m: THREE.Material) => /team/i.test(m.name);

/** A material's texture as raw pixels, or null if it has none. */
function readTexture(mat: THREE.MeshStandardMaterial) {
  const img = mat.map?.image as ImageBitmap | undefined;
  if (!img) return null;
  const cv = document.createElement('canvas');
  cv.width = img.width; cv.height = img.height;
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, cv.width, cv.height);
}

/**
 * The battlefield version of a model: simplified, and merged into a single flat-colored mesh so it takes one draw call.
 * The simplifier can only collapse edges whose faces share vertices, so the faces are welded by position first;
 * every remaining triangle then takes the texture color of the original triangle closest to it.
 * `geometry.userData.team` tells which vertices are team-colored (see teamGeometry).
 */
function makeField(scene: THREE.Object3D, tris: number) {
  const root = cloneSkinned(scene);
  const meshes: THREE.SkinnedMesh[] = [];
  root.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh); });

  const ids = new Map<string, number>(), index: number[] = [];
  const pos: number[] = [], skinI: number[] = [], skinW: number[] = [], team: boolean[] = [];
  const faces: { c: THREE.Vector3; n: THREE.Vector3; team: boolean; color: THREE.Color }[] = [];
  const tri = new THREE.Triangle(), px = new THREE.Color();
  for (const m of meshes) {
    const mat = m.material as THREE.MeshStandardMaterial, isTeam = isTeamMat(mat), tex = readTexture(mat);
    const { position: P, uv: UV, skinIndex: I, skinWeight: W } = m.geometry.attributes, idx = m.geometry.index!;
    for (let i = 0; i < idx.count; i += 3) {
      const v = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)];
      for (const k of v) {
        const key = `${isTeam}|${P.getX(k)}|${P.getY(k)}|${P.getZ(k)}`;
        let id = ids.get(key);
        if (id === undefined) {
          ids.set(key, id = ids.size);
          pos.push(P.getX(k), P.getY(k), P.getZ(k));
          skinI.push(I.getX(k), I.getY(k), I.getZ(k), I.getW(k));
          skinW.push(W.getX(k), W.getY(k), W.getZ(k), W.getW(k));
          team.push(isTeam);
        }
        index.push(id);
      }
      tri.setFromAttributeAndIndices(P, v[0], v[1], v[2]);
      // average of a few texels: the middle of the face and halfway to each corner
      const color = new THREE.Color(0, 0, 0);
      for (const w of [[1, 1, 1], [4, 1, 1], [1, 4, 1], [1, 1, 4]]) {
        const sum = w[0] + w[1] + w[2];
        if (!tex) { color.addScalar(0.25); continue; }
        const at = (get: (k: number) => number, size: number) => Math.min(size - 1, Math.max(0, Math.floor((v.reduce((t, k, j) => t + get(k) * w[j], 0) / sum) * size)));
        const o = (at((k) => UV.getY(k), tex.height) * tex.width + at((k) => UV.getX(k), tex.width)) * 4;
        color.add(px.setRGB(tex.data[o] / 255, tex.data[o + 1] / 255, tex.data[o + 2] / 255, THREE.SRGBColorSpace).multiplyScalar(0.25));
      }
      if (!isTeam) color.multiply(mat.color);
      faces.push({ c: tri.getMidpoint(new THREE.Vector3()), n: tri.getNormal(new THREE.Vector3()), team: isTeam, color });
    }
  }
  const [simple] = MeshoptSimplifier.simplify(new Uint32Array(index), new Float32Array(pos), 3, Math.min(index.length, tris * 3), 0.1);

  const n = simple.length, size = new THREE.Box3().setFromArray(pos).getSize(new THREE.Vector3()).length();
  const out = { pos: new Float32Array(n * 3), color: new Float32Array(n * 3), skinI: new Uint16Array(n * 4), skinW: new Float32Array(n * 4) };
  const c = new THREE.Vector3(), nor = new THREE.Vector3(), corner = [tri.a, tri.b, tri.c];
  for (let i = 0; i < n; i += 3) {
    corner.forEach((p, j) => p.fromArray(pos, simple[i + j] * 3));
    tri.getMidpoint(c); tri.getNormal(nor);
    let best = faces[0], bd = Infinity;
    for (const f of faces) {
      if (f.team !== team[simple[i]]) continue;
      const d = f.c.distanceTo(c) / size + (1 - f.n.dot(nor)) * 0.02; // prefers faces looking the same way
      if (d < bd) { bd = d; best = f; }
    }
    for (let j = 0; j < 3; j++) {
      const k = simple[i + j];
      corner[j].toArray(out.pos, (i + j) * 3);
      best.color.toArray(out.color, (i + j) * 3);
      for (let q = 0; q < 4; q++) { out.skinI[(i + j) * 4 + q] = skinI[k * 4 + q]; out.skinW[(i + j) * 4 + q] = skinW[k * 4 + q]; }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(out.pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(out.color, 3));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(out.skinI, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(out.skinW, 4));
  geo.computeVertexNormals();
  geo.userData.team = [...simple].map((k) => team[k]);
  const [first, ...rest] = meshes;
  first.geometry = geo;
  for (const m of rest) m.removeFromParent();
  return root;
}

const teamGeos = new Map<string, THREE.BufferGeometry>();
/** A field model's geometry with its team-colored parts tinted. Everything but the colors is shared between teams. */
function teamGeometry(key: string, src: THREE.BufferGeometry, team: number) {
  const k = `${key}|${team}`;
  let g = teamGeos.get(k);
  if (!g) {
    g = new THREE.BufferGeometry();
    for (const name of Object.keys(src.attributes)) g.setAttribute(name, src.attributes[name]);
    const col = src.attributes.color.clone() as THREE.BufferAttribute, c = new THREE.Color(TEAM_COLORS[team]);
    (src.userData.team as boolean[]).forEach((on, i) => { if (on) col.setXYZ(i, col.getX(i) * c.r, col.getY(i) * c.g, col.getZ(i) * c.b); });
    g.setAttribute('color', col);
    teamGeos.set(k, g);
  }
  return g;
}

/** Loads every glTF unit model. A model that fails to load is skipped, so that unit keeps its procedural look. */
export async function loadUnitModels() {
  const loader = new GLTFLoader();
  await Promise.all(Object.entries(DEFS).map(async ([key, def]) => {
    try {
      const gltf = await loader.loadAsync(def!.url);
      await MeshoptSimplifier.ready;
      templates.set(key, { scene: gltf.scene, field: makeField(gltf.scene, def!.fieldTris), clips: gltf.animations, def: def! });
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
 * With `wrap` it is the light battlefield version, and `wrap` adapts its material (adds the fog of war); without, the full model.
 * Materials are shared between instances.
 */
export function makeUnitModel(f: Faction, kind: UnitKind, team: number, wrap?: (m: THREE.MeshLambertMaterial) => THREE.Material) {
  const key = `${f}_${kind}`, t = templates.get(key);
  if (!t) return null;
  const model = cloneSkinned(wrap ? t.field : t.scene);
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    const src = mesh.material as THREE.MeshStandardMaterial;
    if (wrap) mesh.geometry = teamGeometry(key, mesh.geometry, team);
    const ck = wrap ? `${key}|field` : `${key}|${src.name}|${team}`;
    let mat = matCache.get(ck);
    if (!mat) {
      // Lambert + flat shading, like the rest of the low-poly world
      const lam = wrap
        ? new THREE.MeshLambertMaterial({ side: src.side, flatShading: true, vertexColors: true })
        : new THREE.MeshLambertMaterial({ map: src.map, color: src.color, side: src.side, flatShading: true });
      if (!wrap && isTeamMat(src)) lam.color.setHex(TEAM_COLORS[team]);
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
