// Keeps the 2D layer (HUD and menus) cheap: static art is painted into textures once, and the layer is only redrawn when it changed.
import Phaser from 'phaser';

// ================================================================= baked art
type Draw = (g: Phaser.GameObjects.Graphics, x: number, y: number) => void;
/** Room around the art for strokes that reach outside its box. */
const PAD = 4;
/** Images using each disposable texture; unused ones are dropped once there are many (tooltips come in any size). */
const uses = new Map<string, number>();
const MAX_CACHED = 60;

/** Paints `draw` into a texture, once per key. `draw` gets the position of the art's top-left corner. */
export function artTexture(scene: Phaser.Scene, key: string, w: number, h: number, draw: Draw) {
  if (!scene.textures.exists(key)) {
    const g = scene.make.graphics({}, false);
    draw(g, PAD, PAD);
    g.generateTexture(key, Math.ceil(w) + PAD * 2, Math.ceil(h) + PAD * 2);
    g.destroy();
  }
  return key;
}

/** Puts an art texture on screen with the art's top-left corner at (x, y). */
export function artImage(scene: Phaser.Scene, x: number, y: number, key: string) {
  const img = scene.add.image(Math.round(x), Math.round(y), key);
  return img.setOrigin(PAD / img.width, PAD / img.height);
}

/** artTexture + artImage for art that comes and goes. */
export function art(scene: Phaser.Scene, x: number, y: number, key: string, w: number, h: number, draw: Draw) {
  if (uses.size > MAX_CACHED) for (const [k, n] of uses) if (!n) { scene.textures.remove(k); uses.delete(k); }
  artTexture(scene, key, w, h, draw);
  uses.set(key, (uses.get(key) ?? 0) + 1);
  return artImage(scene, x, y, key).once('destroy', () => uses.set(key, uses.get(key)! - 1));
}

export interface BoxStyle { r: number; fill: number; alpha?: number; line?: number; lineW?: number }
const boxKey = (w: number, h: number, s: BoxStyle) => `art_box_${[w, h, s.r, s.fill, s.alpha, s.line, s.lineW].join('_')}`;
const boxDraw = (w: number, h: number, s: BoxStyle): Draw => (g, x, y) => {
  g.fillStyle(s.fill, s.alpha ?? 1); g.fillRoundedRect(x, y, w, h, s.r);
  if (s.line !== undefined) { g.lineStyle(s.lineW ?? 2, s.line, 1); g.strokeRoundedRect(x, y, w, h, s.r); }
};
/** A rounded box, optionally outlined. */
export function box(scene: Phaser.Scene, x: number, y: number, w: number, h: number, s: BoxStyle) {
  w = Math.round(w); h = Math.round(h);
  return art(scene, x, y, boxKey(w, h, s), w, h, boxDraw(w, h, s));
}
/** The texture of a rounded box that stays cached, for images that swap between a few looks. */
export function boxTexture(scene: Phaser.Scene, w: number, h: number, s: BoxStyle) {
  return artTexture(scene, `keep_${boxKey(w, h, s)}`, w, h, boxDraw(w, h, s));
}

// ================================================================= redraw on change
let force = true;
/** Call after repainting a texture that is on screen: that is the one change the scan below can't see. */
export function hudChanged() { force = true; }

type Obj = Phaser.GameObjects.GameObject & {
  visible: boolean; x: number; y: number; scaleX: number; scaleY: number; rotation: number; alpha: number; width: number; height: number;
  text?: string; style?: { color: unknown }; texture?: { key: string }; frame?: { name: string }; tintTopLeft?: number;
  fillColor?: number; fillAlpha?: number; commandBuffer?: unknown[]; list?: Obj[];
};

/** Everything that was on screen at the last scan, flattened. */
const last: unknown[] = [];
let at = 0, changed = false;
function note(v: unknown) {
  if (last[at] !== v) { last[at] = v; changed = true; }
  at++;
}
function scan(o: Obj) {
  note(o);
  note(o.visible);
  if (!o.visible || o.type === 'Zone') return;
  note(o.x); note(o.y); note(o.scaleX); note(o.scaleY); note(o.rotation); note(o.alpha); note(o.width); note(o.height);
  if (o.text !== undefined) { note(o.text); note(o.style?.color); }
  else if (o.texture) { note(o.texture.key); note(o.frame?.name); note(o.tintTopLeft); }
  if (o.fillColor !== undefined) { note(o.fillColor); note(o.fillAlpha); }
  if (o.commandBuffer) { note(o.commandBuffer.length); for (const c of o.commandBuffer) note(c); }
  if (o.list) { note(o.list.length); for (const c of o.list) scan(c); }
}

/** Skips drawing Phaser's canvas on frames where it would come out the same: the browser keeps showing the last one. */
export function redrawOnChange(game: Phaser.Game) {
  game.events.once(Phaser.Core.Events.READY, () => {
    let draw = true;
    game.events.on(Phaser.Core.Events.POST_STEP, () => {
      at = 0;
      changed = false;
      for (const s of game.scene.scenes) {
        if (!s.sys.isVisible() || s.sys.settings.status < Phaser.Scenes.LOADING || s.sys.settings.status >= Phaser.Scenes.SLEEPING) continue;
        note(s);
        for (const o of s.children.list) scan(o as Obj);
      }
      if (last.length !== at) { last.length = at; changed = true; }
      draw = changed || force;
      force = false;
    });
    game.scale.on('resize', hudChanged);
    game.events.on(Phaser.Core.Events.VISIBLE, hudChanged);
    game.canvas.addEventListener('webglcontextrestored', hudChanged);

    const r = game.renderer as Phaser.Renderer.WebGL.WebGLRenderer, scenes = game.scene;
    const pre = r.preRender.bind(r), post = r.postRender.bind(r), render = scenes.render.bind(scenes);
    r.preRender = () => { if (draw) pre(); };
    r.postRender = () => { if (draw) post(); };
    scenes.render = (to) => { if (draw) render(to); else (scenes as { isProcessing: boolean }).isProcessing = false; };
  });
}
