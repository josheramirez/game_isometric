// Static models (trees, huntable animals, buildings) exported from Blender as glTF into 3d_models/<name>/*.glb.
// Every .glb found there is picked up at build time: a folder listed in ANIMALS is a huntable animal, one in BUILDINGS a building, any other folder is a tree species
// whose files are its variants. Each model is baked into one flat-shaded, vertex-colored geometry (material colors -> vertex colors),
// so it renders with the shared world material: instancing, fog of war and the falling-tree effect keep working.
// An animal exported with a skeleton stays rigged instead: it plays its Idle clip (and Walk, if it roams: see wildlife.ts), and Death once it is used up.
// Conventions match models.ts: 1 tile = 1 world unit, ground at y = 0, footprint centered on the origin, animals face +X.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { BuildingKind, Faction } from './config';

const FILES = import.meta.glob('../3d_models/*/*.glb', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

interface PropDef {
  /** Blender units -> tiles. Omitted: the species' tallest variant is scaled to `height`. */
  scale?: number;
  height?: number;
  /** Rotation that turns the model to face +X (Blender exports face +Z). */
  yaw?: number;
}

/** Tree species tuned by hand; a new species folder without an entry gets the default (tallest variant 1.2 tiles high). */
const TREES: Record<string, PropDef> = {
  algarrobo: { scale: 0.11 }, // broad, tall canopy: 0.9 .. 1.25 tiles high
  chanar: { scale: 0.14 },    // smaller yellow-flowered tree: 0.65 .. 1.1 tiles high
};
/** Animal folders and the resource they stand for. */
const ANIMALS: Record<string, PropDef & { res: 'bison' }> = {
  guanaco2: { res: 'bison', height: 0.96, yaw: Math.PI / 2 },
};

/** Building folders and the building each one stands for. `width` = longest footprint side in tiles, `tall` = extra height factor. */
const BUILDINGS: Record<string, { key: `${Faction}_${BuildingKind}`; width: number; tall?: number }> = {
  ruka: { key: 'native_house', width: 1.9 },
  casa: { key: 'native_center', width: 2.85, tall: 1.3 }, // long and low: raised a bit so the town center stands out
};

/** Folders under 3d_models/ not used in the game yet (spare buildings, the old unrigged guanaco), so they are never planted as trees. */
const NOT_PROPS = new Set(['guanaco', 'casa_atacama', 'aldea_tulor', 'casa_desierto']);

/** Tree geometries by species, variants in file-name order. */
const trees = new Map<string, THREE.BufferGeometry[]>();
let treeList: THREE.BufferGeometry[] = [];
const animals = new Map<string, THREE.BufferGeometry>();
const buildings = new Map<string, THREE.BufferGeometry>();
/** Animals with a skeleton, by resource kind. */
const rigged = new Map<string, { root: THREE.Object3D; clips: THREE.AnimationClip[] }>();

/** Merges every mesh of a glTF scene into one non-indexed geometry with per-vertex colors from its materials. `keep` = extra attributes to carry over. */
function bake(scene: THREE.Object3D, keep: string[] = []): THREE.BufferGeometry {
  scene.updateMatrixWorld(true);
  const parts: THREE.BufferGeometry[] = [];
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const src = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    for (const k of Object.keys(src.attributes)) if (k !== 'position' && !keep.includes(k)) src.deleteAttribute(k);
    src.applyMatrix4(mesh.matrixWorld);
    const n = src.attributes.position.count;
    const col = new Float32Array(n * 3);
    // multi-material meshes come as groups (after toNonIndexed, group ranges count vertices)
    const groups = mesh.geometry.groups.length ? mesh.geometry.groups : [{ start: 0, count: n, materialIndex: 0 }];
    for (const g of groups) {
      const c = ((mats[g.materialIndex ?? 0] ?? mats[0]) as THREE.MeshStandardMaterial).color ?? new THREE.Color(0xffffff);
      for (let i = g.start; i < Math.min(n, g.start + g.count); i++) col.set([c.r, c.g, c.b], i * 3);
    }
    src.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(src);
  });
  const g = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  return g;
}

/** Adds the back side of every triangle: building interiors are modeled double-sided, the world material draws front faces only. */
function doubleSided(g: THREE.BufferGeometry) {
  const back = g.clone();
  for (const a of Object.values(back.attributes) as THREE.BufferAttribute[]) {
    for (let i = 0; i < a.count; i += 3) {
      const x = a.getX(i), y = a.getY(i), z = a.getZ(i);
      a.setXYZ(i, a.getX(i + 1), a.getY(i + 1), a.getZ(i + 1));
      a.setXYZ(i + 1, x, y, z);
    }
  }
  const out = mergeGeometries([g, back], false)!;
  g.dispose();
  back.dispose();
  return out;
}

/** Scales, turns and centers a baked geometry: footprint on the origin, ground at y = 0, flat normals. */
function place(g: THREE.BufferGeometry, scale: number, yaw = 0) {
  g.rotateY(yaw);
  g.computeBoundingBox();
  const bb = g.boundingBox!;
  g.translate(-(bb.min.x + bb.max.x) / 2, 0, -(bb.min.z + bb.max.z) / 2); // keep y: models stand on y = 0, roots dip slightly below
  g.scale(scale, scale, scale);
  g.computeVertexNormals(); // non-indexed, so this gives flat shading like the procedural models
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/** Turns a rigged glTF scene into a template: its meshes merged into one skinned mesh, sized and turned like place() does. */
function rig(scene: THREE.Object3D, def: PropDef) {
  const meshes: THREE.SkinnedMesh[] = [];
  scene.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh); });
  const geo = bake(scene, ['skinIndex', 'skinWeight']);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const mesh = new THREE.SkinnedMesh(geo);
  mesh.bind(meshes[0].skeleton, meshes[0].bindMatrix);
  for (const m of meshes) { m.removeFromParent(); m.geometry.dispose(); }
  scene.add(mesh);
  scene.position.set(-(bb.min.x + bb.max.x) / 2, 0, -(bb.min.z + bb.max.z) / 2);
  const inner = new THREE.Group();
  inner.rotation.y = def.yaw ?? 0;
  inner.scale.setScalar(def.scale ?? (def.height ?? 1) / bb.max.y);
  inner.add(scene);
  return new THREE.Group().add(inner);
}

/** Loads every glTF prop. A file that fails to load is skipped; with none left the procedural model is used. */
export async function loadPropModels() {
  const loader = new GLTFLoader();
  const raw = new Map<string, { file: string; geo: THREE.BufferGeometry }[]>();
  await Promise.all(Object.entries(FILES).map(async ([path, url]) => {
    const m = /3d_models\/([^/]+)\/([^/]+)\.glb$/.exec(path);
    if (!m || NOT_PROPS.has(m[1])) return;
    try {
      const gltf = await loader.loadAsync(url);
      let skinned = false;
      gltf.scene.traverse((o) => { skinned ||= !!(o as THREE.SkinnedMesh).isSkinnedMesh; });
      const animal = ANIMALS[m[1]];
      if (animal && skinned) {
        rigged.set(animal.res, { root: rig(gltf.scene, animal), clips: gltf.animations });
        return;
      }
      const list = raw.get(m[1]) ?? [];
      list.push({ file: m[2], geo: bake(gltf.scene) });
      raw.set(m[1], list);
    } catch (err) {
      console.warn(`prop model ${path} failed to load, skipping it`, err);
    }
  }));
  for (const [name, list] of [...raw].sort(([a], [b]) => a.localeCompare(b))) {
    list.sort((a, b) => a.file.localeCompare(b.file));
    const bld = BUILDINGS[name];
    if (bld) {
      const geo = doubleSided(list[0].geo);
      geo.computeBoundingBox();
      const size = geo.boundingBox!.getSize(new THREE.Vector3());
      geo.scale(1, bld.tall ?? 1, 1);
      buildings.set(bld.key, place(geo, bld.width / Math.max(size.x, size.z)));
      continue;
    }
    const def = ANIMALS[name] ?? TREES[name] ?? {};
    const tallest = Math.max(...list.map(({ geo }) => { geo.computeBoundingBox(); return geo.boundingBox!.max.y; }));
    const scale = def.scale ?? (def.height ?? 1.2) / tallest;
    const geos = list.map(({ geo }) => place(geo, scale, def.yaw));
    if (ANIMALS[name]) animals.set(ANIMALS[name].res, geos[0]);
    else trees.set(name, geos);
  }
  treeList = [...trees.values()].flat();
}

/** Number of glTF tree variants (0 = none loaded, use the procedural trees). */
export function gltfTreeCount() { return treeList.length; }
/** Tree variant v (0 .. gltfTreeCount()-1), species after species. */
export function gltfTree(v: number) { return treeList[v]; }
/** The species names and, for each, the range of its variants in gltfTree() numbering. */
export function gltfTreeSpecies() {
  let i = 0;
  return [...trees].map(([name, g]) => ({ name, first: (i += g.length) - g.length, count: g.length }));
}
/** A fresh animated instance of a resource's rigged model, idling from `phase` (0..1) of its loop, or null if it has none. */
export function makeGltfAnimal(res: string, mat: THREE.Material, phase: number) {
  const t = rigged.get(res);
  if (!t) return null;
  const root = cloneSkinned(t.root);
  root.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (mesh.isSkinnedMesh) { mesh.material = mat; mesh.castShadow = true; }
  });
  const mixer = new THREE.AnimationMixer(root);
  const action = (re: RegExp) => {
    const clip = t.clips.find((c) => re.test(c.name));
    return clip ? mixer.clipAction(clip) : null;
  };
  const idle = action(/idle/i), walk = action(/^walk/i), death = action(/death|die/i);
  if (idle) { idle.play(); idle.time = phase * idle.getClip().duration; }
  if (death) { death.setLoop(THREE.LoopOnce, 1); death.clampWhenFinished = true; }
  mixer.update(0);
  return { root, anim: { mixer, death }, idle, walk };
}
/** The static glTF model standing for a resource kind, if any. */
export function gltfAnimal(res: string) { return animals.get(res) ?? null; }
/** The glTF model of a building (without team colors), if any. */
export function gltfBuilding(f: Faction, kind: BuildingKind) { return buildings.get(`${f}_${kind}`) ?? null; }
