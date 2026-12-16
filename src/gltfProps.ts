// Static resource models (trees, huntable animals) exported from Blender as glTF into 3d_models/<name>/*.glb.
// Every .glb found there is picked up at build time: a folder listed in ANIMALS is a huntable animal, any other folder is a tree species
// whose files are its variants. Each model is baked into one flat-shaded, vertex-colored geometry (material colors -> vertex colors),
// so it renders with the shared world material: instancing, fog of war and the falling-tree effect keep working.
// Conventions match models.ts: 1 tile = 1 world unit, ground at y = 0, footprint centered on the origin, animals face +X.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const FILES = import.meta.glob('../3d_models/**/*.glb', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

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
  guanaco: { res: 'bison', height: 0.8, yaw: Math.PI / 2 },
};

/** Folders under 3d_models/ that are not resource props (buildings etc.), so they are never planted as trees. */
const NOT_PROPS = new Set(['casa_atacama', 'aldea_tulor', 'casa', 'casa_desierto', 'ruka']);

/** Tree geometries by species, variants in file-name order. */
const trees = new Map<string, THREE.BufferGeometry[]>();
let treeList: THREE.BufferGeometry[] = [];
const animals = new Map<string, THREE.BufferGeometry>();

/** Merges every mesh of a glTF scene into one non-indexed geometry with per-vertex colors from its materials. */
function bake(scene: THREE.Object3D): THREE.BufferGeometry {
  scene.updateMatrixWorld(true);
  const parts: THREE.BufferGeometry[] = [];
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const src = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    for (const k of Object.keys(src.attributes)) if (k !== 'position') src.deleteAttribute(k);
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

/** Loads every glTF prop. A file that fails to load is skipped; with none left the procedural model is used. */
export async function loadPropModels() {
  const loader = new GLTFLoader();
  const raw = new Map<string, { file: string; geo: THREE.BufferGeometry }[]>();
  await Promise.all(Object.entries(FILES).map(async ([path, url]) => {
    const m = /3d_models\/([^/]+)\/([^/]+)\.glb$/.exec(path);
    if (!m || NOT_PROPS.has(m[1])) return;
    try {
      const gltf = await loader.loadAsync(url);
      const list = raw.get(m[1]) ?? [];
      list.push({ file: m[2], geo: bake(gltf.scene) });
      raw.set(m[1], list);
    } catch (err) {
      console.warn(`prop model ${path} failed to load, skipping it`, err);
    }
  }));
  for (const [name, list] of [...raw].sort(([a], [b]) => a.localeCompare(b))) {
    list.sort((a, b) => a.file.localeCompare(b.file));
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
/** The glTF model standing for a resource kind, if any. */
export function gltfAnimal(res: string) { return animals.get(res) ?? null; }
