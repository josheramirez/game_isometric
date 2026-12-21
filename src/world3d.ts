// Three.js renderer for the battlefield: low-poly meshes under a fixed isometric orthographic camera.
// Phaser draws the HUD on a transparent canvas on top of this one.
import * as THREE from 'three';
import Phaser from 'phaser';
import { BuildingKind, Faction, FACTIONS, MAP_SIZE, UnitKind } from './config';
import { DIRT, FORD, GRASS, MapData, SAND, WATER } from './map';
import { Building, Resource, Unit } from './entities';
import * as M from './models';
import { makeUnitModel, UnitAnim } from './gltfModels';
import { gltfAnimal, gltfTree, gltfTreeCount, gltfTreeSpecies, makeGltfAnimal } from './gltfProps';
import { getQuality } from './quality';
import { Roamer, Terrain } from './wildlife';
import { qualityDef } from './quality';
import type { GameScene } from './scenes/GameScene';

/** Camera elevation 30° + azimuth 45° gives the classic 2:1 isometric look. */
const EL = Math.PI / 6;
const AZ = Math.PI / 4;
const BASE_PPU = 64 / Math.SQRT2; // pixels per world unit at zoom 1 (a tile diamond is 64px wide)
const CAM_DIR = new THREE.Vector3(Math.cos(EL) * Math.sin(AZ), Math.sin(EL), Math.cos(EL) * Math.cos(AZ));
const SUN_DIR = new THREE.Vector3(-0.9, 1.7, 0.35).normalize();

interface Fx { t: number; dur: number; step(k: number, dt: number): void; end(): void }
type Pickable = Unit | Building | Resource;
/** The part of a rigged model's animation state that playDeath needs (animals carry just this, units a full UnitAnim). */
type DeathAnim = Pick<UnitAnim, 'mixer' | 'death'>;

const TILE_H: Record<number, number> = { [GRASS]: 0, [DIRT]: 0, [SAND]: -0.06, [FORD]: -0.3, [WATER]: -0.6 };

/** Tree variant v: a glTF tree from 3d_models/ when any loaded, else one of the 3 procedural ones. */
export function treeVariantCount() { return gltfTreeCount() || 3; }
function treeGeo(v: number) { return gltfTreeCount() ? gltfTree(v) : M.treeGeometry(v); }
/** Static glTF animal for the bison resource when it has no rigged one, else the procedural bison. */
function bisonGeo() { return gltfAnimal('bison') ?? M.bisonGeometry(); }

/**
 * Which tree variant grows on a tile. glTF species form groves (low-frequency noise picks the species),
 * and the variant within the species is random per tile.
 */
function treeVariantAt(tx: number, ty: number) {
  const sp = gltfTreeSpecies();
  if (!sp.length) return (tx * 7 + ty * 13) % 3;
  const n = Math.min(0.999, Math.max(0, (vnoise(tx * 0.11 + 3.7, ty * 0.11 + 1.3) - 0.2) / 0.6));
  const s = sp[Math.floor(n * sp.length)];
  return s.first + Math.floor(hash2(tx * 3 + 1, ty * 5 + 2) * s.count) % s.count;
}

function hash2(x: number, y: number) {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/** Smooth value noise over tile coordinates, used for lush grass patches. */
function vnoise(x: number, y: number) {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  let fx = x - x0, fy = y - y0;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = hash2(x0, y0), b = hash2(x0 + 1, y0), c = hash2(x0, y0 + 1), d = hash2(x0 + 1, y0 + 1);
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}

/**
 * Low-poly ground: flat colors per terrain type with a small per-triangle tint (like the models).
 * A per-tile weight map (R lush grass, G dirt, B sand, A forest floor) is filtered bilinearly and
 * thresholded against world-space noise, so borders are ragged instead of following the tile grid.
 * Dirt gets a dark rim where it meets grass.
 */
const TERRAIN_FRAG = `
uniform sampler2D uSplat;
uniform float uMapSize;
varying vec2 vFogXZ;
varying float vWorldY;
float th(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float tn(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(th(i), th(i + vec2(1, 0)), f.x), mix(th(i + vec2(0, 1)), th(i + vec2(1, 1)), f.x), f.y);
}
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }
vec3 groundColor(vec2 wp) {
  float n = tn(wp * 0.8) * 0.6 + tn(wp * 2.3 + 17.0) * 0.4;
  float nd = n - 0.5;
  vec4 sp = texture2D(uSplat, wp / uMapSize);
  float wLush = step(0.5, sp.r + nd * 0.8);
  float wDirt = smoothstep(0.48, 0.52, sp.g + nd * 0.55);
  float wSand = smoothstep(0.47, 0.53, sp.b + nd * 0.5);
  float wForest = step(0.5, sp.a + nd * 0.6);
  // one tint per terrain triangle, matching the mesh's alternating diagonals
  vec2 cell = floor(wp), f = fract(wp);
  float side = mod(cell.x + cell.y, 2.0) > 0.5 ? step(f.y, f.x) : step(1.0, f.x + f.y);
  float facet = 0.93 + 0.14 * th(cell * vec2(3.0, 7.0) + side * 0.5);
  vec3 col = lin(vec3(0.357, 0.561, 0.231));                 // grass
  col = mix(col, lin(vec3(0.49, 0.70, 0.27)), wLush);
  col = mix(col, col * vec3(0.72, 0.78, 0.68), wForest);
  float rim = 1.0 - abs(wDirt * 2.0 - 1.0);
  col = mix(col, lin(vec3(0.60, 0.44, 0.27)), wDirt);        // dirt
  col *= 1.0 - 0.4 * rim;
  col = mix(col, lin(vec3(0.79, 0.71, 0.49)), wSand);        // sand
  col *= facet;
  col *= mix(0.5, 1.0, smoothstep(-0.65, -0.05, vWorldY));   // darker river bed
  return col;
}
`;

let instance: World3D | null = null;
<<<<<<< HEAD
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
/** Trees are drawn in square blocks of this many tiles, so the ones out of view can be skipped. */
const TREE_BLOCK = 14;
=======
/** How far outside the view things are still drawn, in tiles: covers their height and the shadow they cast. */
const VIEW_MARGIN = 3;
/** Below this zoom models are so small that they animate every other frame only. */
const FAR_ZOOM = 0.8;
/** Layer of objects the camera skips: units drawn through a batch, and rigged models that are asleep. Picking still sees it. */
const UNDRAWN = 1;

/** Puts a rigged model to sleep while it is out of view: not drawn, and its dozens of bones are not updated. */
function setAsleep(o: THREE.Object3D, on: boolean) {
  if (!!o.userData.asleep === on) return;
  if (o.userData.asleep === undefined) {
    o.updateMatrixWorld = function (force) { if (!this.userData.asleep) THREE.Object3D.prototype.updateMatrixWorld.call(this, force); };
  }
  o.userData.asleep = on;
  o.traverse((c) => c.layers.set(on ? UNDRAWN : 0));
}
>>>>>>> 13961cc8f1547023ac339c997277c3ce19ca5160

export class World3D {
  static get() { return (instance ??= new World3D()); }

  renderer: THREE.WebGLRenderer;
  canvas: HTMLCanvasElement;
  scene = new THREE.Scene();
  camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 400);
  sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
  root = new THREE.Group();
  mat: THREE.MeshLambertMaterial;
  iconMat: THREE.MeshLambertMaterial;
  ghostMat: THREE.MeshLambertMaterial;
  waterMat: THREE.MeshLambertMaterial;
  terrainMat: THREE.MeshLambertMaterial;
  splatData = new Uint8Array(4);
  splatTex = new THREE.DataTexture(this.splatData, 1, 1, THREE.RGBAFormat);
  fogTex: THREE.DataTexture;
  fogData: Uint8Array;
  fogUniforms: { uFogMap: { value: THREE.Texture }; uFogSize: { value: number } };
  ringMats: Record<string, THREE.MeshBasicMaterial>;
  ringGeo = new THREE.RingGeometry(0.3, 0.38, 20).rotateX(-Math.PI / 2);
  squareGeo = new THREE.RingGeometry(0.88, 1, 4, 1, Math.PI / 4).rotateX(-Math.PI / 2);
  w = 1;
  h = 1;
  view = { x: 0, y: 0, zoom: 1 };
  heights = new Float32Array(1);
  S = MAP_SIZE;
  water: THREE.Mesh | null = null;
  rings: THREE.Mesh[] = [];
  ghost: THREE.Mesh | null = null;
  ghostFoot: THREE.Mesh | null = null;
  rally: THREE.Mesh | null = null;
  fx: Fx[] = [];
  trees: THREE.InstancedMesh[] = [];
  /** The set of trees to draw may have changed (camera moved, tree revealed or cut). */
  treesDirty = true;
  /** Units without a rigged model, drawn together: one instanced mesh per geometry. */
  unitBatches = new Map<THREE.BufferGeometry, THREE.InstancedMesh>();
  frameNo = 0;
  /** The view changed since the last drawn frame; a paused game only redraws then. */
  stale = true;
  /** Frames since the shadow map was drawn, and the view it was drawn for. */
  shadowAge = Infinity;
  shadowView = { x: 0, y: 0, zoom: 1 };
  resMeshes = new Set<THREE.Object3D>();
  /** The animals that wander around, by resource. */
  roamers = new Map<Resource, Roamer>();
  time = 0;
  raycaster = new THREE.Raycaster();
  plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  mobile: boolean;

  constructor() {
    this.raycaster.layers.enable(UNDRAWN);
    this.mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || navigator.maxTouchPoints > 1;
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'three';
    document.getElementById('game')!.prepend(this.canvas);
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
<<<<<<< HEAD
=======
    this.canvas.addEventListener('webglcontextrestored', () => { this.stale = true; this.shadowAge = Infinity; });
    this.applyQuality();
>>>>>>> 13961cc8f1547023ac339c997277c3ce19ca5160
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false; // see updateShadows()
    this.scene.background = new THREE.Color(0x0b0d10);

    this.scene.add(new THREE.HemisphereLight(0xcfe4ff, 0x5a4a30, 1.15));
<<<<<<< HEAD
    const sm = this.mobile ? 1024 : 2048;
    this.sun.shadow.mapSize.set(sm, sm);
=======
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
>>>>>>> 13961cc8f1547023ac339c997277c3ce19ca5160
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.sun, this.sun.target);
    this.scene.add(this.root);

    const F = this.S + 2;
    this.fogData = new Uint8Array(F * F * 4).fill(255);
    this.fogTex = new THREE.DataTexture(this.fogData, F, F, THREE.RGBAFormat);
    this.fogTex.magFilter = THREE.LinearFilter;
    this.fogTex.minFilter = THREE.LinearFilter;
    this.fogTex.needsUpdate = true;
    this.fogUniforms = { uFogMap: { value: this.fogTex }, uFogSize: { value: F } };

    this.mat = this.withFog(new THREE.MeshLambertMaterial({ vertexColors: true }));
    this.iconMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.ghostMat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.6, emissive: 0x00ff00, emissiveIntensity: 0.3 });
    this.waterMat = this.withFog(new THREE.MeshLambertMaterial({ color: 0x2c74b5, transparent: true, opacity: 0.82 }));
    this.terrainMat = this.makeTerrainMat();
    const rm = (c: number) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.95, depthWrite: false });
    this.ringMats = { own: rm(0x8ef07a), enemy: rm(0xff5a4a), res: rm(0xf2e6a0) };
    this.applyQuality();
    this.setActive(false);
  }

  /** Applies the player's graphics quality (see quality.ts); can be called at any time. */
  applyQuality() {
    const low = getQuality() === 'low';
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, low ? 1 : this.mobile ? 1.5 : 2));
    this.sun.castShadow = !low;
  }

  /** Darkens every fragment by the fog-of-war texture, sampled at its world position. */
  withFog<T extends THREE.Material>(mat: T): T {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uFogMap = this.fogUniforms.uFogMap;
      sh.uniforms.uFogSize = this.fogUniforms.uFogSize;
      sh.vertexShader = 'varying vec2 vFogXZ;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        vec4 fogWP = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          fogWP = instanceMatrix * fogWP;
        #endif
        fogWP = modelMatrix * fogWP;
        vFogXZ = fogWP.xz;`);
      sh.fragmentShader = 'uniform sampler2D uFogMap;\nuniform float uFogSize;\nvarying vec2 vFogXZ;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>
        float fogD = texture2D(uFogMap, (vFogXZ + 1.0) / uFogSize).r;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.012, 0.015, 0.022), fogD);`);
    };
    mat.customProgramCacheKey = () => 'fog';
    return mat;
  }

  makeTerrainMat() {
    const mat = new THREE.MeshLambertMaterial({ flatShading: true });
    const fog = this.withFog(new THREE.MeshLambertMaterial());
    mat.onBeforeCompile = (sh, r) => {
      fog.onBeforeCompile(sh, r);
      Object.assign(sh.uniforms, {
        uSplat: { value: this.splatTex }, uMapSize: { value: this.S },
      });
      mat.userData.shader = sh;
      sh.vertexShader = 'varying float vWorldY;\n' + sh.vertexShader.replace('vFogXZ = fogWP.xz;', 'vFogXZ = fogWP.xz; vWorldY = fogWP.y;');
      sh.fragmentShader = sh.fragmentShader.replace('varying vec2 vFogXZ;\n', '')
        .replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= groundColor(vFogXZ);')
        .replace('void main() {', TERRAIN_FRAG + '\nvoid main() {');
    };
    mat.customProgramCacheKey = () => 'terrain';
    return mat;
  }

  /** Marks forest floor under trees in the splat map (alpha channel), softened over neighbours. */
  paintForest(list: Resource[]) {
    const S = this.S, d = this.splatData;
    const f = new Float32Array(S * S);
    for (const r of list) if (r.kind === 'tree') {
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = r.tx + dx, y = r.ty + dy;
        if (x < 0 || y < 0 || x >= S || y >= S) continue;
        f[y * S + x] = Math.max(f[y * S + x], dx || dy ? 0.55 : 1);
      }
    }
    for (let i = 0; i < S * S; i++) d[i * 4 + 3] = Math.round(f[i] * 255);
    this.splatTex.needsUpdate = true;
  }

  setActive(on: boolean) { this.canvas.style.display = on ? 'block' : 'none'; }

  /** Applies the current graphics quality setting. */
  applyQuality() {
    const q = qualityDef();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.mobile ? q.mobilePixelRatio : q.pixelRatio));
    this.stale = true;
  }

  resize(w: number, h: number) {
    this.w = Math.max(1, w);
    this.h = Math.max(1, h);
    this.renderer.setSize(this.w, this.h, false);
    this.shadowAge = Infinity;
    this.setView(this.view.x, this.view.y, this.view.zoom);
  }

  // ================================================================ world construction
  clear() {
    for (const f of this.fx) f.end();
    this.fx = [];
    const disposeMats = (o: THREE.Object3D) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m && (m as THREE.Material & { _fx?: boolean })._fx) m.dispose();
      (o as THREE.SkinnedMesh).skeleton?.dispose(); // bone textures
    };
    this.root.traverse(disposeMats);
    for (const t of this.trees) t.dispose();
    for (const b of this.unitBatches.values()) b.dispose();
    this.unitBatches.clear();
    this.water?.geometry.dispose();
    this.root.clear();
    this.rings = [];
    this.trees = [];
    this.resMeshes.clear();
    this.roamers.clear();
    this.ghost = this.ghostFoot = this.rally = this.water = null;
    this.setActive(false);
  }

  init(map: MapData) {
    this.clear();
    this.S = map.size;
    this.buildTerrain(map);
    this.fogData.fill(255);
    this.fogTex.needsUpdate = true;
    this.stale = true;
    this.shadowAge = Infinity;
    this.setActive(true);
  }

  buildTerrain(map: MapData) {
    const S = map.size, N = S + 1;
    const h = new Float32Array(N * N);
    for (let cy = 0; cy <= S; cy++) for (let cx = 0; cx <= S; cx++) {
      let sum = 0, n = 0, land = true;
      for (const [tx, ty] of [[cx - 1, cy - 1], [cx, cy - 1], [cx - 1, cy], [cx, cy]]) {
        if (tx < 0 || ty < 0 || tx >= S || ty >= S) continue;
        const t = map.tiles[ty * S + tx];
        sum += TILE_H[t]; n++;
        if (t !== GRASS && t !== DIRT) land = false;
      }
      h[cy * N + cx] = (n ? sum / n : 0) + (land ? (hash2(cx, cy) - 0.5) * 0.12 + (vnoise(cx * 0.2, cy * 0.2) - 0.5) * 0.12 : 0);
    }
    this.heights = h;

    // splat weights per tile; lush grass comes in noisy patches on open grassland
    this.splatData = new Uint8Array(S * S * 4);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x, t = map.tiles[i], o = i * 4;
      const lush = vnoise(x * 0.22 + 3.1, y * 0.22 + 7.7) * 0.65 + vnoise(x * 0.5, y * 0.5) * 0.35;
      this.splatData[o] = t === GRASS && lush > 0.62 ? 255 : 0;
      this.splatData[o + 1] = t === DIRT ? 255 : 0;
      this.splatData[o + 2] = t === SAND || t === FORD || t === WATER ? 255 : 0;
    }
    this.splatTex.dispose();
    this.splatTex = new THREE.DataTexture(this.splatData, S, S, THREE.RGBAFormat);
    this.splatTex.magFilter = this.splatTex.minFilter = THREE.LinearFilter;
    this.splatTex.needsUpdate = true;
    const sh = this.terrainMat.userData.shader as { uniforms: Record<string, { value: unknown }> } | undefined;
    if (sh) { sh.uniforms.uSplat.value = this.splatTex; sh.uniforms.uMapSize.value = S; }

    // height field (flat-shaded by the material, like the models)
    const pos = new Float32Array(N * N * 3), idx: number[] = [];
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const o = (z * N + x) * 3;
      pos[o] = x; pos[o + 1] = h[z * N + x]; pos[o + 2] = z;
    }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const a = y * N + x, b = a + 1, c = a + N, d = c + 1;
      if ((x + y) % 2) idx.push(a, c, d, a, d, b); else idx.push(a, c, b, b, c, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const terrain = new THREE.Mesh(geo, this.terrainMat);
    terrain.receiveShadow = true;
    this.root.add(terrain);

    // earthy cliff skirt around the map edge: the valley looks like a little diorama
    const sk: number[] = [], skc: number[] = [];
    const top = new THREE.Color(0x6b4f35), bot = new THREE.Color(0x2e2218);
    const wall = (x0: number, z0: number, x1: number, z1: number) => {
      const h0 = h[z0 * N + x0], h1 = h[z1 * N + x1], d = -1.6;
      sk.push(x0, h0, z0, x0, d, z0, x1, d, z1, x0, h0, z0, x1, d, z1, x1, h1, z1);
      for (const cc of [top, bot, bot, top, bot, top]) skc.push(cc.r, cc.g, cc.b);
    };
    for (let i = 0; i < S; i++) { wall(i, S, i + 1, S); wall(S, i + 1, S, i); wall(i + 1, 0, i, 0); wall(0, i, 0, i + 1); }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sk, 3));
    sg.setAttribute('color', new THREE.Float32BufferAttribute(skc, 3));
    sg.computeVertexNormals();
    const skirtMat = this.withFog(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    (skirtMat as THREE.Material & { _fx?: boolean })._fx = true;
    this.root.add(new THREE.Mesh(sg, skirtMat));

    // faceted water surface
    const wg = new THREE.PlaneGeometry(S, S, S, S).rotateX(-Math.PI / 2).toNonIndexed();
    const wp = wg.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < wp.count; i++) wp.setY(i, (hash2(Math.round(wp.getX(i) * 10), Math.round(wp.getZ(i) * 10)) - 0.5) * 0.05);
    wg.computeVertexNormals();
    this.water = new THREE.Mesh(wg, this.waterMat);
    this.water.position.set(S / 2, -0.17, S / 2);
    this.root.add(this.water);
  }

  heightAt(x: number, y: number) {
    const S = this.S, N = S + 1;
    x = Math.max(0, Math.min(S - 0.001, x)); y = Math.max(0, Math.min(S - 0.001, y));
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, h = this.heights;
    const a = h[y0 * N + x0], b = h[y0 * N + x0 + 1], c = h[(y0 + 1) * N + x0], d = h[(y0 + 1) * N + x0 + 1];
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  }

  updateFog(alpha: Float32Array) {
    const S = this.S, F = S + 2, d = this.fogData;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) d[((y + 1) * F + x + 1) * 4] = alpha[y * S + x];
    this.fogTex.needsUpdate = true;
  }

  // ================================================================ camera
  setView(x: number, y: number, zoom: number) {
    this.view = { x, y, zoom };
    this.stale = this.treesDirty = true;
    const ppu = BASE_PPU * zoom, cam = this.camera;
    cam.left = -this.w / 2 / ppu; cam.right = this.w / 2 / ppu;
    cam.top = this.h / 2 / ppu; cam.bottom = -this.h / 2 / ppu;
    cam.updateProjectionMatrix();
    const tgt = new THREE.Vector3(x, 0, y);
    cam.position.copy(tgt).addScaledVector(CAM_DIR, 100);
    cam.lookAt(tgt);
    cam.updateMatrixWorld();
    this.sun.position.copy(tgt).addScaledVector(SUN_DIR, 40);
    this.sun.target.position.copy(tgt);
    this.sun.target.updateMatrixWorld();
    this.fitShadow(tgt);
  }

  /** Shrinks the shadow camera to what the view shows, so only nearby models are drawn into the shadow map. */
  fitShadow(tgt: THREE.Vector3) {
    // axes of the sun's camera, which looks at tgt
    const m = new THREE.Matrix4().lookAt(this.sun.position, tgt, this.sun.up);
    const right = new THREE.Vector3(), up = new THREE.Vector3(), p = new THREE.Vector3();
    m.extractBasis(right, up, new THREE.Vector3());
    const cam = this.camera, bb = new THREE.Box2(), v = new THREE.Vector2();
    // screen corners, followed down to the lowest terrain and up to the tallest model
    for (const sx of [cam.left, cam.right]) for (const sy of [cam.bottom, cam.top]) for (const h of [-1, 4]) {
      p.set(sx, sy, 0).applyMatrix4(cam.matrixWorld);
      p.addScaledVector(CAM_DIR, (h - p.y) / CAM_DIR.y).sub(tgt);
      bb.expandByPoint(v.set(p.dot(right), p.dot(up)));
    }
    const sc = this.sun.shadow.camera, clamp = (n: number) => Math.max(-48, Math.min(48, n));
    sc.left = clamp(bb.min.x - 0.5); sc.right = clamp(bb.max.x + 0.5);
    sc.bottom = clamp(bb.min.y - 0.5); sc.top = clamp(bb.max.y + 0.5);
    sc.near = 1; sc.far = 120;
    sc.updateProjectionMatrix();
  }

  screenToTile(sx: number, sy: number) {
    const ndc = new THREE.Vector2((sx / this.w) * 2 - 1, -(sy / this.h) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const out = new THREE.Vector3();
    this.raycaster.ray.intersectPlane(this.plane, out);
    return { x: out.x, y: out.z };
  }

  /** Converts a drag of (dx,dy) screen pixels into a tile-space delta at the current zoom. */
  screenDeltaToTile(dx: number, dy: number) {
    const ppu = BASE_PPU * this.view.zoom;
    const r = dx / ppu / Math.SQRT2, d = dy / ppu / Math.SQRT2 / Math.sin(EL);
    return { x: r + d, y: -r + d };
  }

  project(x: number, h: number, y: number) {
    const v = new THREE.Vector3(x, h, y).project(this.camera);
    return { x: (v.x + 1) / 2 * this.w, y: (1 - v.y) / 2 * this.h };
  }

  onScreen(x: number, y: number, margin = 60) {
    const p = this.project(x, 0, y);
    return p.x > -margin && p.y > -margin && p.x < this.w + margin && p.y < this.h + margin;
  }

  viewCornersTiles() {
    return [[0, 0], [this.w, 0], [this.w, this.h], [0, this.h]].map(([x, y]) => this.screenToTile(x, y));
  }

  // ================================================================ entities
  addUnit(u: Unit) {
    const gl = makeUnitModel(u.faction, u.kind, u.team, (m) => this.withFog(m));
    const mesh: THREE.Object3D = gl ? gl.root : new THREE.Mesh(M.unitGeometry(u.faction, u.kind, u.team), this.mat);
    mesh.castShadow = true;
    mesh.rotation.order = 'YXZ';
    mesh.traverse((o) => { o.userData.ent = u; });
    if (gl) mesh.userData.anim = gl.anim;
    else { mesh.layers.set(UNDRAWN); mesh.matrixAutoUpdate = false; } // see syncBatches()
    mesh.position.set(u.x, this.heightAt(u.x, u.y), u.y);
    mesh.rotation.y = u.angle;
    this.root.add(mesh);
    u.obj = mesh;
  }

  addBuilding(b: Building) {
    const g = new THREE.Group();
    const main = new THREE.Mesh(M.buildingGeometry(b.faction, b.kind, b.team), this.mat);
    main.castShadow = !b.def.walkable;
    main.receiveShadow = true;
    main.userData.ent = b;
    main.name = 'main';
    const sc = new THREE.Mesh(M.scaffoldGeometry(b.size), this.mat);
    sc.castShadow = true;
    sc.userData.ent = b;
    sc.name = 'scaffold';
    g.add(main, sc);
    g.position.set(b.x, 0, b.y);
    this.root.add(g);
    b.obj = g;
    this.refreshBuilding(b);
  }

  refreshBuilding(b: Building) {
    const main = b.obj.getObjectByName('main')!, sc = b.obj.getObjectByName('scaffold')!;
    main.scale.y = b.complete ? 1 : 0.06 + 0.94 * Math.max(0, Math.min(1, b.progress));
    sc.visible = !b.complete;
  }

  buildingTop(b: Building) {
    const g = M.buildingGeometry(b.faction, b.kind, b.team);
    return b.complete ? g.boundingBox!.max.y : Math.max(1.0, g.boundingBox!.max.y * b.progress);
  }

  /** Builds all resource meshes at once (trees are instanced per block and variant: hundreds of them, few draw calls). */
  addResources(list: Resource[]) {
    this.paintForest(list);
    const groves = new Map<string, { v: number; arr: Resource[] }>();
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    let herd = 0;
    for (const r of list) {
      if (r.kind === 'tree') {
        const v = treeVariantAt(r.tx, r.ty), key = `${v},${Math.floor(r.tx / TREE_BLOCK)},${Math.floor(r.ty / TREE_BLOCK)}`;
        let grove = groves.get(key);
        if (!grove) groves.set(key, grove = { v, arr: [] });
        grove.arr.push(r);
        continue;
      }
      const animal = r.kind === 'bison' ? makeGltfAnimal('bison', this.mat, hash2(r.ty, r.tx)) : null;
      const mesh = animal?.root
        ?? new THREE.Mesh(r.kind === 'gold' ? M.goldGeometry() : r.kind === 'bush' ? M.bushGeometry() : bisonGeo(), this.mat);
      if (animal) mesh.userData.anim = animal.anim;
      mesh.castShadow = true;
      mesh.position.set(r.x, this.heightAt(r.x, r.y), r.y);
      mesh.rotation.y = hash2(r.tx, r.ty) * Math.PI * 2;
      mesh.traverse((o) => { o.userData.ent = r; });
      this.root.add(mesh);
      this.resMeshes.add(mesh);
      r.obj = mesh;
      // half the herd roams; the map adds animals in mirrored pairs, so take every other pair to treat both sides alike
      if (animal?.idle && animal.walk && (herd++ >> 1) % 2 === 0) {
        this.roamers.set(r, new Roamer(mesh, new THREE.Vector2(r.x, r.y), animal.anim.mixer, animal.idle, animal.walk));
      }
    }
    for (const { v, arr } of groves.values()) {
      const im = new THREE.InstancedMesh(treeGeo(v), this.mat, arr.length);
      im.castShadow = true;
<<<<<<< HEAD
      im.userData.res = arr;
      im.userData.shown = arr.length;
=======
      im.userData.all = arr;
      im.userData.res = arr.slice(); // the resource of each drawn instance, kept by syncTrees()
>>>>>>> 13961cc8f1547023ac339c997277c3ce19ca5160
      arr.forEach((r, i) => {
        const s = 0.85 + hash2(r.tx, r.ty * 3) * 0.4;
        const jx = (hash2(r.tx * 5, r.ty) - 0.5) * 0.25, jz = (hash2(r.tx, r.ty * 5) - 0.5) * 0.25;
        m4.compose(new THREE.Vector3(r.x + jx, this.heightAt(r.x, r.y), r.y + jz), q.setFromEuler(e.set(0, hash2(r.ty, r.tx) * 6.28, 0)), new THREE.Vector3(s, s * (0.9 + hash2(r.tx * 2, r.ty) * 0.25), s));
        im.setMatrixAt(i, m4);
        r.inst = { mesh: im, m: m4.clone() };
      });
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere(); // of the whole forest: stays valid whichever trees are drawn
      this.root.add(im);
      this.trees.push(im);
<<<<<<< HEAD
=======
    });
    this.treesDirty = true;
  }

  private tmp = new THREE.Vector3();
  /** Is this point in view, or close enough for what stands there to matter? */
  inView(at: THREE.Vector3) {
    const cam = this.camera, p = this.tmp.copy(at).applyMatrix4(cam.matrixWorldInverse), m = VIEW_MARGIN;
    return p.x > cam.left - m && p.x < cam.right + m && p.y > cam.bottom - m && p.y < cam.top + m;
  }

  /** Fills the instanced meshes with just the trees that are explored and in view. */
  syncTrees() {
    if (!this.treesDirty) return;
    this.treesDirty = false;
    for (const im of this.trees) {
      const drawn: Resource[] = [];
      for (const r of im.userData.all as Resource[]) {
        if (!r.shown) continue;
        if (!this.inView(this.tmp.setFromMatrixPosition(r.inst!.m))) continue;
        im.setMatrixAt(drawn.length, r.inst!.m);
        drawn.push(r);
      }
      im.userData.res = drawn;
      im.count = drawn.length;
      im.visible = drawn.length > 0;
      im.instanceMatrix.needsUpdate = true;
>>>>>>> 13961cc8f1547023ac339c997277c3ce19ca5160
    }
  }

  /** Hides resources on unexplored tiles (so tree tops never poke out of the fog). */
  setResourceShown(r: Resource, on: boolean) {
    r.shown = on;
<<<<<<< HEAD
    if (r.inst) {
      r.inst.mesh.setMatrixAt(r.inst.idx, on ? r.inst.m : ZERO);
      r.inst.mesh.instanceMatrix.needsUpdate = true;
      this.countShown(r.inst.mesh, on ? 1 : -1);
    } else if (r.obj) r.obj.visible = on;
=======
    if (r.inst) this.treesDirty = true;
    else if (r.obj) r.obj.visible = on;
>>>>>>> 13961cc8f1547023ac339c997277c3ce19ca5160
  }

  /** Keeps track of how many trees of a block are shown: a block without any is not drawn at all. */
  countShown(im: THREE.InstancedMesh, d: number) {
    im.userData.shown += d;
    im.visible = im.userData.shown > 0;
  }

  removeResource(r: Resource) {
    if (r.inst) {
<<<<<<< HEAD
      const { mesh, idx } = r.inst;
      const m4 = r.inst.m;
      mesh.setMatrixAt(idx, ZERO);
      mesh.instanceMatrix.needsUpdate = true;
      (mesh.userData.res as (Resource | null)[])[idx] = null;
      if (r.shown) this.countShown(mesh, -1);
=======
      const { mesh, m: m4 } = r.inst;
      const all = mesh.userData.all as Resource[];
      all.splice(all.indexOf(r), 1);
      this.treesDirty = true;
>>>>>>> 13961cc8f1547023ac339c997277c3ce19ca5160
      // falling tree
      const fall = new THREE.Mesh(mesh.geometry, this.mat);
      fall.castShadow = true;
      m4.decompose(fall.position, fall.quaternion, fall.scale);
      const dir = Math.random() * Math.PI * 2;
      fall.rotation.order = 'YXZ';
      fall.rotation.y = dir;
      this.root.add(fall);
      this.addFx(1.2, (k) => {
        fall.rotation.z = -(Math.min(1, k * 1.6) ** 2) * (Math.PI / 2);
        if (k > 0.6) fall.position.y -= 0.02;
      }, () => this.root.remove(fall));
    } else if (r.obj) {
      const o = r.obj;
      this.resMeshes.delete(o);
      this.roamers.delete(r);
      if (o.userData.anim) setAsleep(o, false);
      if (this.playDeath(o)) return;
      this.addFx(0.5, (k) => o.scale.setScalar(1 - k), () => this.root.remove(o));
    }
  }

  /** Plays a rigged model's own death clip, holds the last frame, then sinks it into the ground. False if it has none. */
  playDeath(o: THREE.Object3D) {
    const anim = o.userData.anim as DeathAnim | undefined;
    if (!anim?.death) return false;
    const { mixer, death } = anim;
    mixer.stopAllAction();
    death.reset().play();
    const len = death.getClip().duration, dur = len + 1.4, y0 = o.position.y;
    o.rotation.z = 0;
    this.addFx(dur, (k, dt) => {
      mixer.update(dt);
      const t = k * dur - len - 0.6;
      if (t > 0) o.position.y = y0 - t * 0.5;
    }, () => { mixer.stopAllAction(); this.root.remove(o); });
    return true;
  }

  removeUnit(u: Unit) {
    const o = u.obj;
    o.traverse((c) => { c.userData.ent = null; });
    if (o.userData.anim) setAsleep(o, false);
    else { o.layers.set(0); o.matrixAutoUpdate = true; } // leaves its batch to fall on its own
    if (this.playDeath(o)) return;
    const side = Math.random() < 0.5 ? 1 : -1;
    const y0 = o.position.y;
    this.addFx(1.6, (k) => {
      o.rotation.x = side * Math.min(1, k * 3) * (Math.PI / 2);
      if (k > 0.5) o.position.y = y0 - (k - 0.5) * 0.6;
    }, () => this.root.remove(o));
  }

  removeBuilding(b: Building) {
    const g = b.obj;
    g.traverse((o) => { o.userData.ent = null; });
    const y0 = g.position.y;
    this.addFx(1.4, (k) => {
      g.position.y = y0 - k * k * 1.6;
      g.position.x = b.x + Math.sin(k * 60) * 0.03 * (1 - k);
    }, () => this.root.remove(g));
    this.dust(b.x, b.y, b.size);
  }

  // ================================================================ effects
  addFx(dur: number, step: (k: number, dt: number) => void, end: () => void) {
    this.fx.push({ t: 0, dur, step, end });
  }

  fxMat(color: number, opacity = 1, basic = false) {
    const m = basic
      ? new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })
      : new THREE.MeshLambertMaterial({ color, transparent: true, opacity, depthWrite: false });
    (m as THREE.Material & { _fx?: boolean })._fx = true;
    return m;
  }

  marker(x: number, y: number, color: number) {
    const mat = this.fxMat(color, 1, true);
    const ring = new THREE.Mesh(this.ringGeo, mat);
    ring.position.set(x, this.heightAt(x, y) + 0.05, y);
    this.root.add(ring);
    this.addFx(0.45, (k) => { ring.scale.setScalar(1.8 - k * 1.3); mat.opacity = 1 - k; }, () => { this.root.remove(ring); mat.dispose(); });
  }

  projectile(kind: 'arrow' | 'bullet', from: THREE.Vector3, to: THREE.Vector3, dur: number, show: boolean) {
    if (!show) return;
    if (kind === 'arrow') {
      const a = new THREE.Mesh(M.arrowGeometry(), this.mat);
      a.rotation.order = 'YZX';
      const dist = from.distanceTo(to);
      const arc = Math.min(2.2, dist * 0.22);
      const dx = to.x - from.x, dz = to.z - from.z;
      a.rotation.y = Math.atan2(-dz, dx);
      const horiz = Math.hypot(dx, dz) || 1;
      this.root.add(a);
      this.addFx(dur, (k) => {
        a.position.lerpVectors(from, to, k);
        a.position.y += Math.sin(Math.PI * k) * arc;
        const vy = (to.y - from.y) + Math.cos(Math.PI * k) * Math.PI * arc;
        a.rotation.z = Math.atan2(vy, horiz);
      }, () => this.root.remove(a));
    } else {
      const mat = this.fxMat(0xfff2b0, 1, true);
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.05, 0), mat);
      this.root.add(b);
      this.addFx(dur, (k) => b.position.lerpVectors(from, to, k), () => { this.root.remove(b); b.geometry.dispose(); mat.dispose(); });
      // muzzle smoke
      const sm = this.fxMat(0xdddddd, 0.7);
      const p = new THREE.Mesh(new THREE.IcosahedronGeometry(0.12, 0), sm);
      p.position.copy(from).lerp(to, 0.04);
      this.root.add(p);
      this.addFx(0.9, (k) => { p.scale.setScalar(1 + k * 3); p.position.y += 0.006; sm.opacity = 0.7 * (1 - k); }, () => { this.root.remove(p); p.geometry.dispose(); sm.dispose(); });
    }
  }

  dust(x: number, y: number, size: number) {
    for (let i = 0; i < 10; i++) {
      const mat = this.fxMat(0x9a8060, 0.75);
      const d = new THREE.Mesh(new THREE.IcosahedronGeometry(0.25 + Math.random() * 0.25, 0), mat);
      d.position.set(x + (Math.random() - 0.5) * size, 0.2 + Math.random() * 0.5, y + (Math.random() - 0.5) * size);
      const vy = 0.3 + Math.random() * 0.5;
      this.root.add(d);
      this.addFx(1.2 + Math.random() * 0.6, (k, dt) => { d.scale.setScalar(1 + k * 2.5); d.position.y += vy * dt; mat.opacity = 0.75 * (1 - k); },
        () => { this.root.remove(d); d.geometry.dispose(); mat.dispose(); });
    }
  }

  // ================================================================ per-frame sync
  frame(g: GameScene, dt: number) {
    this.time += dt;
    this.frameNo++;
    if (this.water) this.water.position.y = -0.17 + Math.sin(this.time * 1.3) * 0.015;
    for (const u of g.units) this.syncUnit(g, u, dt);
    this.syncBatches(g);
    this.syncAnimals(g, dt);
    for (const b of g.buildings) {
      b.obj.visible = b.team === 0 || b.seen;
      if (!b.complete) this.refreshBuilding(b);
    }
    this.syncSelection(g);
    this.syncGhost(g);
    this.syncRally(g);
    for (const f of this.fx.slice()) {
      f.t += dt;
      const k = Math.min(1, f.t / f.dur);
      f.step(k, dt);
      if (k >= 1) { f.end(); this.fx.splice(this.fx.indexOf(f), 1); }
    }
    this.syncTrees();
    this.updateShadows();
    this.renderer.render(this.scene, this.camera);
    this.stale = false;
  }

  /** Redraws the shadow map every few frames only, or when the camera has left the area it was drawn for. */
  updateShadows() {
    const v = this.view, s = this.shadowView;
    if (++this.shadowAge < qualityDef().shadowEvery && v.zoom === s.zoom && Math.hypot(v.x - s.x, v.y - s.y) < 1) return;
    this.shadowAge = 0;
    this.shadowView = { ...v };
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** Draws all units that share a geometry at once. Their own meshes stay in the scene, undrawn, for picking and movement. */
  syncBatches(g: GameScene) {
    const groups = new Map<THREE.BufferGeometry, THREE.Object3D[]>();
    for (const u of g.units) {
      const o = u.obj;
      if (o.userData.anim || u.dead) continue;
      o.updateMatrix();
      if (!o.visible || !this.inView(o.position)) continue;
      const geo = (o as THREE.Mesh).geometry, list = groups.get(geo);
      if (list) list.push(o); else groups.set(geo, [o]);
    }
    for (const [geo, b] of this.unitBatches) if (!groups.has(geo)) b.visible = false;
    for (const [geo, list] of groups) {
      let b = this.unitBatches.get(geo);
      if (!b || b.instanceMatrix.count < list.length) {
        if (b) { this.root.remove(b); b.dispose(); }
        b = new THREE.InstancedMesh(geo, this.mat, Math.max(16, list.length * 2));
        b.castShadow = true;
        b.frustumCulled = false; // only holds units in view
        this.root.add(b);
        this.unitBatches.set(geo, b);
      }
      b.visible = true;
      b.count = list.length;
      list.forEach((o, i) => b.setMatrixAt(i, o.matrix));
      b.instanceMatrix.needsUpdate = true;
    }
  }

  /** Time to advance a rigged model's clips by this frame: 0 out of view, and on every other frame when zoomed far out. */
  animStep(o: THREE.Object3D, id: number, dt: number) {
    const on = o.visible && this.inView(o.position);
    setAsleep(o, !on);
    if (!on) { o.userData.lag = 0; return 0; }
    const t = dt + ((o.userData.lag as number | undefined) ?? 0);
    const skip = this.view.zoom < FAR_ZOOM && (this.frameNo + id) % 2 === 0;
    o.userData.lag = skip ? t : 0;
    return skip ? 0 : t;
  }

  syncAnimals(g: GameScene, dt: number) {
    // animals a villager is gathering from, or will come back to after dropping off its load
    const hunted = new Set<unknown>();
    for (const u of g.units) {
      if (u.order.type === 'gather') hunted.add(u.order.r);
      else if (u.order.type === 'return') hunted.add(u.lastRes?.r);
    }
    const terrain: Terrain = {
      free: (x, z) => {
        const tx = Math.floor(x), ty = Math.floor(z), r = g.resAt[ty * g.S + tx];
        if (tx < 0 || ty < 0 || tx >= g.S || ty >= g.S || !g.explored[ty * g.S + tx]) return false;
        // a roamer's own tile is blocked for units, but there is nothing on it while the animal is away
        if (g.grid.isBlocked(tx, ty) && !(r && this.roamers.has(r))) return false;
        return this.heightAt(x, z) > -0.1; // keeps its feet dry
      },
      height: (x, z) => this.heightAt(x, z),
    };
    for (const r of g.resources) {
<<<<<<< HEAD
      if (!r.obj?.visible) continue;
      const seen = this.onScreen(r.obj.position.x, r.obj.position.z, 110 * this.view.zoom); // margin: body and shadow
      const roamer = this.roamers.get(r);
      if (roamer) roamer.update(dt, hunted.has(r), seen, terrain, this.roamers.values());
      else if (seen) (r.obj.userData.anim as DeathAnim | undefined)?.mixer.update(dt);
=======
      const anim = r.obj?.userData.anim as DeathAnim | undefined;
      if (!anim) continue;
      const step = this.animStep(r.obj!, r.id, dt);
      if (!r.obj!.visible) continue;
      const roamer = this.roamers.get(r);
      if (roamer) roamer.update(dt, step, hunted.has(r), terrain, this.roamers.values());
      else if (step) anim.mixer.update(step);
>>>>>>> 13961cc8f1547023ac339c997277c3ce19ca5160
    }
  }

  syncUnit(g: GameScene, u: Unit, dt: number) {
    const o = u.obj;
    u.animT += dt;
    const anim = o.userData.anim as UnitAnim | undefined;
    // rigged models walk with their own animation; the procedural ones just bob
    const bob = u.moving && !anim ? Math.abs(Math.sin(u.animT * 11)) * 0.06 : 0;
    // a rigged model with an attack clip swings its weapon instead of lunging forward
    const lunge = u.lunge > 0 && !anim?.attack ? 0.14 : 0;
    let diff = u.angle - o.rotation.y;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    o.rotation.y += diff * Math.min(1, dt * 14);
    const a = o.rotation.y;
    o.position.set(u.x + Math.cos(a) * lunge, this.heightAt(u.x, u.y) + bob, u.y - Math.sin(a) * lunge);
    o.rotation.z = u.working ? -Math.max(0, Math.sin(u.animT * 9)) * 0.25 : u.moving ? -0.06 : 0;
    o.visible = u.team === 0 || g.isVisibleAt(u.x, u.y);
    if (anim) this.animateUnit(u, anim, this.animStep(o, u.id, dt), dt);
  }

  /** Blends a rigged unit's idle / walk / attack clips from its game state. */
  animateUnit(u: Unit, anim: UnitAnim, step: number, dt: number) {
    // GameScene sets lunge when a strike lands: start a fresh swing, sped up if the unit attacks faster than the clip
    if (anim.attack && u.lunge > anim.lunge) {
      const len = anim.attack.getClip().duration;
      anim.attack.timeScale = Math.max(1, len / (u.def.cooldown * 0.9));
      anim.attack.reset().play();
    }
    anim.lunge = u.lunge;
    // a unit that starts moving (chasing, or ordered away) drops its swing at once so it runs instead of sliding in the attack pose
    const swinging = !!anim.attack?.isRunning() && !u.moving;
    anim.w += ((u.moving ? 1 : 0) - anim.w) * Math.min(1, dt * (u.moving ? 16 : 10));
    anim.a += ((swinging ? 1 : 0) - anim.a) * Math.min(1, dt * (u.moving ? 30 : 18));
    if (anim.attack) {
      anim.attack.setEffectiveWeight(anim.a);
      if (!swinging && anim.a < 0.01) anim.attack.stop();
    }
    // weights are normalised by the mixer, so the looping clips give way while the swing plays
    const rest = 1 - anim.a;
    if (anim.walk) {
      anim.walk.setEffectiveWeight(anim.w * rest);
      // one walk cycle covers ~0.63 tiles at the model's scale
      anim.walk.timeScale = Math.min(3, u.def.speed / 0.63);
    }
    anim.idle?.setEffectiveWeight((anim.walk ? 1 - anim.w : 1) * rest);
    if (step) anim.mixer.update(step);
  }

  ring(i: number, geo: THREE.BufferGeometry, mat: THREE.Material) {
    let r = this.rings[i];
    if (!r) { r = new THREE.Mesh(geo, mat); r.renderOrder = 2; this.root.add(r); this.rings.push(r); }
    r.geometry = geo;
    r.material = mat;
    r.visible = true;
    return r;
  }

  syncSelection(g: GameScene) {
    let i = 0;
    for (const s of g.selected) {
      const mat = s instanceof Resource ? this.ringMats.res : s.team === 0 ? this.ringMats.own : this.ringMats.enemy;
      if (s instanceof Unit) {
        const r = this.ring(i++, this.ringGeo, mat);
        r.position.set(s.obj.position.x, this.heightAt(s.x, s.y) + 0.04, s.obj.position.z);
        r.scale.setScalar(s.kind === 'cavalry' ? 1.45 : 1);
      } else {
        const size = s instanceof Building ? s.size : 1;
        const r = this.ring(i++, s instanceof Building ? this.squareGeo : this.ringGeo, mat);
        const p = s instanceof Resource && s.obj ? s.obj.position : { x: s.x, z: s.y }; // animals may have strayed from their tile
        r.position.set(p.x, s instanceof Building ? 0.08 : this.heightAt(p.x, p.z) + 0.04, p.z);
        r.scale.setScalar(s instanceof Building ? (size / 2 + 0.06) * Math.SQRT2 : 1.4);
      }
    }
    for (; i < this.rings.length; i++) this.rings[i].visible = false;
  }

  syncGhost(g: GameScene) {
    const pl = g.placement;
    if (!pl) { if (this.ghost) this.ghost.visible = false; if (this.ghostFoot) this.ghostFoot.visible = false; return; }
    const f = g.teams[0].faction;
    const s = FACTIONS[f].buildings[pl.kind].size;
    if (!this.ghost) {
      this.ghost = new THREE.Mesh(undefined, this.ghostMat);
      this.ghost.renderOrder = 3;
      this.ghostFoot = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), this.fxMat(0x60ff60, 0.35, true));
      this.root.add(this.ghost, this.ghostFoot);
    }
    this.ghost.geometry = M.buildingGeometry(f, pl.kind, 0);
    this.ghost.visible = true;
    this.ghost.position.set(pl.tx + s / 2, 0.02, pl.ty + s / 2);
    this.ghostMat.emissive.setHex(pl.valid ? 0x00ff00 : 0xff0000);
    const fm = this.ghostFoot!.material as THREE.MeshBasicMaterial;
    fm.color.setHex(pl.valid ? 0x60ff60 : 0xff4040);
    this.ghostFoot!.visible = true;
    this.ghostFoot!.scale.set(s, 1, s);
    this.ghostFoot!.position.set(pl.tx + s / 2, 0.1, pl.ty + s / 2);
  }

  syncRally(g: GameScene) {
    const sb = g.selected.length === 1 && g.selected[0] instanceof Building ? g.selected[0] : null;
    const show = !!(sb && sb.team === 0 && sb.rally);
    if (show && !this.rally) { this.rally = new THREE.Mesh(M.rallyGeometry(), this.mat); this.root.add(this.rally); }
    if (this.rally) {
      this.rally.visible = show;
      if (show) this.rally.position.set(sb!.rally!.x, this.heightAt(sb!.rally!.x, sb!.rally!.y), sb!.rally!.y);
    }
  }

  // ================================================================ picking
  pick(sx: number, sy: number, touch: boolean): Pickable | null {
    const ndc = new THREE.Vector2((sx / this.w) * 2 - 1, -(sy / this.h) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const objs: THREE.Object3D[] = [];
    this.root.children.forEach((o) => {
      if (!o.visible) return;
      if (o.userData.ent || o.userData.res) objs.push(o);
      else if (o instanceof THREE.Group && o.children.some((c) => c.userData.ent)) objs.push(o);
    });
    let rayHit: Pickable | null = null;
    for (const hit of this.raycaster.intersectObjects(objs, true)) {
      if (!hit.object.visible) continue;
      if (hit.object instanceof THREE.InstancedMesh && hit.instanceId !== undefined) {
        const r = (hit.object.userData.res as Resource[])[hit.instanceId];
        if (r.dead) continue; // cut since the last frame
        rayHit = r;
        break;
      }
      const e = hit.object.userData.ent as Pickable | null;
      if (e && !(e as { dead?: boolean }).dead) { rayHit = e; break; }
    }
    // units: the one whose body center is closest to the pointer wins (generous on touch screens)
    const rad = (touch ? 30 : 18) * Math.max(0.8, Math.min(1.5, this.view.zoom));
    let near: Unit | null = null, nd = rad;
    for (const o of this.root.children) {
      const u = o.userData.ent;
      if (!(u instanceof Unit) || !o.visible || u.dead) continue;
      const p = this.project(o.position.x, o.position.y + (u.kind === 'cavalry' ? 0.7 : 0.4), o.position.z);
      const d = Math.hypot(p.x - sx, p.y - sy);
      if (d < nd) { nd = d; near = u; }
    }
    if (near && (!(rayHit instanceof Building) || nd < 18)) return near;
    return rayHit ?? null;
  }

  // ================================================================ UI icons
  /** Renders every unit/building/tree model to a small image so the 2D HUD can show it. */
  renderIcons(textures: Phaser.Textures.TextureManager) {
    const size = 128;
    const rt = new THREE.WebGLRenderTarget(size, size, { samples: 4 });
    rt.texture.colorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xcfe4ff, 0x5a4a30, 1.3));
    const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
    sun.position.copy(SUN_DIR).multiplyScalar(10);
    scene.add(sun);
    const fill = new THREE.DirectionalLight(0xfff6e8, 0); // front light, used only for portraits
    scene.add(fill);
    const mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(undefined, this.iconMat);
    scene.add(mesh);
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
    const buf = new Uint8Array(size * size * 4);
    const prevClear = this.renderer.getClearAlpha();
    this.renderer.setClearColor(0x000000, 0);
    /** Puts a procedural geometry (on the shared icon mesh) or a ready model in front of the icon camera. */
    const stage = (src: THREE.BufferGeometry | THREE.Object3D) => {
      if (src instanceof THREE.Object3D) { mesh.visible = false; scene.add(src); return src; }
      mesh.visible = true;
      mesh.geometry = src;
      return mesh;
    };
    const unstage = (o: THREE.Object3D) => { if (o !== mesh) scene.remove(o); };
    const unitSrc = (f: Faction, k: UnitKind, team: number) => makeUnitModel(f, k, team)?.root ?? M.unitGeometry(f, k, team);
    const shot = (key: string, src: THREE.BufferGeometry | THREE.Object3D) => {
      const obj = stage(src);
      obj.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(obj);
      const center = bb.getCenter(new THREE.Vector3());
      cam.position.copy(center).addScaledVector(CAM_DIR, 20);
      cam.lookAt(center);
      cam.updateMatrixWorld();
      let half = 0.1;
      for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) {
        const v = new THREE.Vector3(x, y, z).applyMatrix4(cam.matrixWorldInverse);
        half = Math.max(half, Math.abs(v.x), Math.abs(v.y));
      }
      half *= 1.04;
      cam.left = -half; cam.right = half; cam.top = half; cam.bottom = -half;
      cam.updateProjectionMatrix();
      this.renderer.setRenderTarget(rt);
      this.renderer.clear();
      this.renderer.render(scene, cam);
      this.renderer.readRenderTargetPixels(rt, 0, 0, size, size, buf);
      unstage(obj);
      const cv = document.createElement('canvas');
      cv.width = size; cv.height = size;
      const ctx = cv.getContext('2d')!;
      const img = ctx.createImageData(size, size);
      for (let y = 0; y < size; y++) img.data.set(buf.subarray((size - 1 - y) * size * 4, (size - y) * size * 4), y * size * 4);
      ctx.putImageData(img, 0, 0);
      if (textures.exists(key)) textures.remove(key);
      textures.addCanvas(key, cv);
    };
    // Half-body portraits for the selection panel: waist up, turned three-quarters toward a lower, more frontal camera.
    const psize = 192;
    const prt = new THREE.WebGLRenderTarget(psize, psize, { samples: 4 });
    prt.texture.colorSpace = THREE.SRGBColorSpace;
    const pbuf = new Uint8Array(psize * psize * 4);
    const pdir = new THREE.Vector3(CAM_DIR.x, 0, CAM_DIR.z).normalize().setY(0.32).normalize();
    const portrait = (key: string, src: THREE.BufferGeometry | THREE.Object3D, mounted: boolean) => {
      const obj = stage(src);
      obj.rotation.y = Math.atan2(-pdir.z, pdir.x) + 0.55; // model faces +X: point it at the camera, then turn 3/4
      obj.updateMatrixWorld(true);
      const [lo, hi] = mounted ? [0.62, 1.22] : [0.4, 1.0]; // waist to just above the head
      const half = (hi - lo) / 2 + 0.02;
      const tgt = new THREE.Vector3(0, (lo + hi) / 2, 0);
      cam.position.copy(tgt).addScaledVector(pdir, 20);
      cam.lookAt(tgt);
      cam.left = -half; cam.right = half; cam.top = half; cam.bottom = -half;
      cam.updateProjectionMatrix();
      fill.position.copy(pdir).multiplyScalar(10);
      fill.intensity = 0.9;
      this.renderer.setRenderTarget(prt);
      this.renderer.clear();
      this.renderer.render(scene, cam);
      this.renderer.readRenderTargetPixels(prt, 0, 0, psize, psize, pbuf);
      fill.intensity = 0;
      obj.rotation.y = 0;
      obj.updateMatrixWorld();
      unstage(obj);
      const cv = document.createElement('canvas');
      cv.width = psize; cv.height = psize;
      const ctx = cv.getContext('2d')!;
      const img = ctx.createImageData(psize, psize);
      for (let y = 0; y < psize; y++) img.data.set(pbuf.subarray((psize - 1 - y) * psize * 4, (psize - y) * psize * 4), y * psize * 4);
      ctx.putImageData(img, 0, 0);
      if (textures.exists(key)) textures.remove(key);
      textures.addCanvas(key, cv);
    };
    for (const f of ['native', 'conqueror'] as Faction[]) for (const team of [0, 1]) {
      for (const k of ['villager', 'melee', 'ranged', 'cavalry'] as UnitKind[]) {
        shot(`u_${f}_${k}_${team}`, unitSrc(f, k, team));
        portrait(`p_${f}_${k}_${team}`, unitSrc(f, k, team), k === 'cavalry');
      }
      for (const k of Object.keys(FACTIONS[f].buildings) as BuildingKind[]) shot(`b_${f}_${k}_${team}`, M.buildingGeometry(f, k, team));
    }
    for (let v = 0; v < treeVariantCount(); v++) shot(`tree_${v}`, treeGeo(v));
    mesh.visible = true;
    this.renderer.setRenderTarget(null);
    this.renderer.setClearColor(0x0b0d10, prevClear);
    rt.dispose();
    prt.dispose();
  }
}
