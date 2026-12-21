import Phaser from 'phaser';
import { BUILD_MENU, BuildingKind, Cost, MAP_SIZE, TEAM_COLORS, TEAM_CSS, UnitKind } from '../config';
import { Building, Resource, Unit } from '../entities';
import type { GameScene } from './GameScene';
import { getQuality, setQuality } from '../quality';
import { isMuted, setMuted, sfx, unlockAudio } from '../sound';
import { art, artImage, box, BoxStyle, boxTexture, hudChanged } from '../hud';
import { getQuality, toggleQuality } from '../quality';
import { costLong, costShort, getLang, resName, setLang, t as tr } from '../i18n';

const FONT = '"Trebuchet MS", "Segoe UI", Roboto, sans-serif';
const RES_KEYS: Record<string, string> = { tree: 'res.tree', bush: 'res.bush', gold: 'res.gold_mine', bison: 'res.bison' };

interface BtnSpec {
  icon?: string;
  label?: string;
  cost?: Cost;
  title: string;
  desc?: string;
  enabled?: () => boolean;
  onClick: () => void;
  progress?: () => number;
  small?: boolean;
}

type Btn = Phaser.GameObjects.Container & { spec?: BtnSpec; bgG?: Phaser.GameObjects.Image; prog?: Phaser.GameObjects.Graphics };

const BTN: BoxStyle = { r: 6, fill: 0x2b241b, line: 0x8a6a3a };
const BTN_HOVER: BoxStyle = { r: 6, fill: 0x4a3a26, line: 0xe0b870 };
const BTN_ON: BoxStyle = { r: 6, fill: 0x2f6a2f, line: 0x8ef07a };

export class UIScene extends Phaser.Scene {
  g!: GameScene;
  W = 0;
  H = 0;
  dpr = 1;
  blocks: Phaser.Geom.Rectangle[] = [];
  resTexts: Record<string, Phaser.GameObjects.Text> = {};
  timeText: Phaser.GameObjects.Text | null = null;
  layoutObjs: Phaser.GameObjects.GameObject[] = [];
  panelObjs: Phaser.GameObjects.GameObject[] = [];
  buttons: Btn[] = [];
  infoTexts: { hp?: Phaser.GameObjects.Text; status?: Phaser.GameObjects.Text } = {};
  tooltip: Phaser.GameObjects.Container | null = null;
  tooltipTimer: Phaser.Time.TimerEvent | null = null;
  mm = { x: 0, y: 0, w: 0, h: 0, f: 1 };
  mmTex!: Phaser.Textures.CanvasTexture;
  mmImg!: ImageData;
  mmLast = new Uint32Array(0);
  mmT = 0;
  mmGfx!: Phaser.GameObjects.Graphics;
  boxGfx!: Phaser.GameObjects.Graphics;
  pings: { x: number; y: number; t: number }[] = [];
  panel = { x: 0, y: 0, w: 0, h: 0, infoX: 0, infoW: 0, btnX: 0, btnY: 0, bs: 48, cols: 4, narrow: false, pbox: 96 };
  sig = '#';
  overlay: Phaser.GameObjects.Container | null = null;
  overlayKind: null | 'pause' | 'end' = null;
  toasts: Phaser.GameObjects.Container[] = [];
  idleBadge: Phaser.GameObjects.Text | null = null;
  boxBtn: Btn | null = null;
  mmDrag = false;
  resizeT: Phaser.Time.TimerEvent | null = null;

  constructor() { super('UI'); }

  init() {
    this.blocks = []; this.layoutObjs = []; this.panelObjs = []; this.buttons = []; this.toasts = [];
    this.overlay = null; this.overlayKind = null; this.sig = '#'; this.pings = []; this.tooltip = null; this.placementObjs = [];
  }

  create() {
    this.g = this.scene.get('Game') as GameScene;
    this.dpr = Math.min(3, window.devicePixelRatio || 1);
    const S = MAP_SIZE;
    if (this.textures.exists('minimap')) this.textures.remove('minimap');
    this.mmTex = this.textures.createCanvas('minimap', S, S)!;
    this.mmTex.setFilter(Phaser.Textures.FilterMode.NEAREST);
    this.mmImg = this.mmTex.context.createImageData(S, S);
    this.mmLast = new Uint32Array(S * S);
    this.boxGfx = this.add.graphics().setDepth(50);

    const bus = this.g.bus;
    bus.on('selection', () => { this.sig = '#'; });
    bus.on('placement', () => this.buildPlacementBar());
    bus.on('toast', (m: string, c?: string) => this.toast(m, c));
    bus.on('ping', (x: number, y: number) => this.pings.push({ x, y, t: 3 }));
    bus.on('gameover', (r: 'win' | 'lose') => this.showEnd(r));

    this.layout();
    const onResize = () => {
      this.resizeT?.remove();
      this.resizeT = this.time.delayedCall(120, () => this.layout());
    };
    this.scale.on('resize', onResize);
    this.events.once('shutdown', () => this.scale.off('resize', onResize));

    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => { if (this.inMinimap(p.x, p.y)) { this.mmDrag = true; this.minimapJump(p.x, p.y); } });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => { if (this.mmDrag && p.isDown) this.minimapJump(p.x, p.y); });
    this.input.on('pointerup', () => { this.mmDrag = false; });

    this.toast(tr('ui.goal', { me: this.g.teams[0].def.name, center: this.g.teams[1].def.buildings.center.name }), '#f2e6a0', 5000);
  }

  // ================================================================= helpers
  text(x: number, y: number, s: string, size: number, color = '#f3ead8', bold = false) {
    return this.add.text(x, y, s, {
      fontFamily: FONT, fontSize: `${size}px`, color, fontStyle: bold ? 'bold' : 'normal', resolution: this.dpr,
      stroke: '#000000', strokeThickness: bold ? 3 : 2,
    });
  }

  isOverUI(x: number, y: number) {
    if (this.overlay) return true;
    if (this.tooltip && this.tooltip.visible && this.tooltip.getBounds().contains(x, y)) return true;
    return this.blocks.some((r) => r.contains(x, y));
  }

  panelBg(x: number, y: number, w: number, h: number, alpha = 0.92) {
    w = Math.round(w); h = Math.round(h);
    return art(this, x, y, `art_panel_${w}_${h}_${alpha}`, w, h, (gfx, px, py) => {
      gfx.fillStyle(0x17120d, alpha); gfx.fillRoundedRect(px, py, w, h, 8);
      gfx.lineStyle(2, 0x6b5232, 1); gfx.strokeRoundedRect(px, py, w, h, 8);
      gfx.lineStyle(1, 0xc9a66b, 0.25); gfx.strokeRoundedRect(px + 3, py + 3, w - 6, h - 6, 6);
    });
  }

  makeButton(x: number, y: number, size: number, spec: BtnSpec): Btn {
    const c = this.add.container(x + size / 2, y + size / 2) as Btn;
    const bg = artImage(this, -size / 2, -size / 2, boxTexture(this, size, size, BTN));
    const draw = (hover: boolean) => bg.setTexture(boxTexture(this, size, size, hover ? BTN_HOVER : BTN));
    c.add(bg);
    c.bgG = bg;
    if (spec.icon) {
      const img = this.add.image(0, spec.cost ? -5 : 0, spec.icon);
      const max = size - (spec.cost ? 16 : 8);
      img.setScale(Math.min(max / img.width, max / img.height, 1.4));
      c.add(img);
    }
    if (spec.label) c.add(this.text(0, spec.icon ? 10 : 0, spec.label, spec.icon ? 10 : Math.round(size * 0.42), '#f3ead8', true).setOrigin(0.5));
    if (spec.cost) c.add(this.text(0, size / 2 - 9, costShort(spec.cost), 9, '#f2e6a0').setOrigin(0.5));
    if (spec.progress) { c.prog = this.add.graphics(); c.add(c.prog); }
    c.setSize(size, size);
    c.setInteractive({ useHandCursor: true });
    c.spec = spec;
    c.on('pointerover', () => { draw(true); if (!this.g.isTouchDevice) this.showTooltip(spec, c); });
    c.on('pointerout', () => { draw(false); if (!this.g.isTouchDevice) this.hideTooltip(); });
    c.on('pointerdown', () => { unlockAudio(); if (this.g.isTouchDevice) this.showTooltip(spec, c, 1800); c.setScale(0.93); });
    c.on('pointerup', () => {
      c.setScale(1);
      if (spec.enabled && !spec.enabled()) { spec.onClick(); return; }
      spec.onClick();
    });
    return c;
  }

  showTooltip(spec: BtnSpec, near: Btn, autoHide = 0) {
    this.hideTooltip();
    const lines = [spec.title];
    if (spec.cost) lines.push(tr('ui.cost', { cost: costLong(spec.cost) }));
    if (spec.desc) lines.push(spec.desc);
    const maxW = Math.min(300, this.W - 20);
    const t = this.text(10, 8, lines.join('\n'), 12, '#f3ead8');
    t.setWordWrapWidth(maxW - 20);
    const w = Math.min(maxW, t.width + 20), h = t.height + 16;
    const c = this.add.container(0, 0).setDepth(60);
    c.add(this.panelBg(0, 0, w, h, 0.96));
    c.add(t);
    let x = near.x - w / 2, y = near.y - near.height / 2 - h - 8;
    x = Phaser.Math.Clamp(x, 6, this.W - w - 6);
    if (y < 44) y = near.y + near.height / 2 + 8;
    c.setPosition(x, y);
    this.tooltip = c;
    if (autoHide) this.tooltipTimer = this.time.delayedCall(autoHide, () => this.hideTooltip());
  }

  hideTooltip() {
    this.tooltipTimer?.remove();
    this.tooltipTimer = null;
    this.tooltip?.destroy();
    this.tooltip = null;
  }

  toast(msg: string, color = '#f3ead8', ms = 2800) {
    if (color === '#ffd27a') sfx.error();
    const t = this.text(0, 0, msg, 14, color, true).setOrigin(0.5, 0);
    t.setWordWrapWidth(Math.min(560, this.W - 40));
    const bg = box(this, -t.width / 2 - 10, -4, t.width + 20, t.height + 8, { r: 6, fill: 0x000000, alpha: 0.55 });
    const c = this.add.container(this.W / 2, 0, [bg, t]).setDepth(40);
    this.toasts.push(c);
    if (this.toasts.length > 3) this.toasts.shift()!.destroy();
    this.positionToasts();
    this.tweens.add({
      targets: c, alpha: 0, delay: ms, duration: 500,
      onComplete: () => { c.destroy(); this.toasts = this.toasts.filter((x) => x !== c); this.positionToasts(); },
    });
  }

  positionToasts() {
    let y = 48;
    for (const t of this.toasts) { t.setPosition(this.W / 2, y); y += (t.getBounds().height || 24) + 4; }
  }

  // ================================================================= layout
  layout() {
    this.W = this.scale.width;
    this.H = this.scale.height;
    for (const o of this.layoutObjs) o.destroy();
    this.layoutObjs = [];
    this.blocks = [];
    this.clearPanel();
    const W = this.W, H = this.H;
    const small = H < 520 || W < 640;

    // ---- top bar
    const topH = 36;
    this.layoutObjs.push(
      this.add.rectangle(0, 0, W, topH, 0x17120d, 0.88).setOrigin(0),
      this.add.rectangle(0, topH - 1, W, 2, 0x6b5232).setOrigin(0),
    );
    this.blocks.push(new Phaser.Geom.Rectangle(0, 0, W, topH));
    const items: [string, string][] = [['food', 'ic_food'], ['wood', 'ic_wood'], ['gold', 'ic_gold'], ['pop', 'ic_pop']];
    const step = Math.min(110, (W - 110) / 4);
    items.forEach(([k, icon], i) => {
      const x = 10 + i * step;
      this.layoutObjs.push(this.add.image(x + 10, topH / 2, icon));
      const t = this.text(x + 24, topH / 2, '0', small ? 14 : 16, '#f3ead8', true).setOrigin(0, 0.5);
      this.resTexts[k] = t;
      this.layoutObjs.push(t);
    });
    this.timeText = W > 520 ? this.text(W - 60, topH / 2, '00:00', 14, '#c9b48a', true).setOrigin(1, 0.5) : null;
    if (this.timeText) this.layoutObjs.push(this.timeText);
    const pause = this.makeButton(W - 46, 2, 32, { label: 'II', title: tr('ui.menu'), onClick: () => this.showPause() });
    this.layoutObjs.push(pause);

    // ---- bottom panel
    const ph = small ? 104 : 124;
    const py = H - ph;
    const mmW = Math.round(Math.min(2 * (ph - 16), Math.max(130, W * 0.2)));
    const mmH = mmW / 2;
    const narrow = W < 760;
    const pbox = ph - 14; // portrait box (square) at the left of the info area
    const infoW = narrow ? 0 : Math.min(240, W * 0.2) + pbox + 12;
    const bs = small ? 42 : 50;
    const gap = 6;
    const btnX = mmW + 22 + (narrow ? 0 : infoW + 10);
    const cols = Math.max(2, Math.floor((W - btnX - 8 + gap) / (bs + gap)));
    this.panel = { x: 0, y: py, w: W, h: ph, infoX: mmW + 22, infoW, btnX, btnY: py + (ph - (bs * 2 + gap)) / 2, bs, cols, narrow, pbox };
    this.layoutObjs.push(this.panelBg(-4, py, W + 8, ph + 8));
    this.blocks.push(new Phaser.Geom.Rectangle(0, py, W, ph));

    // ---- minimap
    this.mm = { x: 10, y: py + (ph - mmH) / 2, w: mmW, h: mmH, f: mmW / (MAP_SIZE * 64) };
    this.layoutObjs.push(art(this, this.mm.x - 5, this.mm.y - 3, `art_minimap_${mmW}`, mmW + 10, mmH + 6, (gfx, x, y) => {
      const diamond = [{ x: x + 5 + mmW / 2, y }, { x: x + mmW + 10, y: y + 3 + mmH / 2 }, { x: x + 5 + mmW / 2, y: y + mmH + 6 }, { x, y: y + 3 + mmH / 2 }];
      gfx.fillStyle(0x050607, 1); gfx.fillPoints(diamond, true);
      gfx.lineStyle(2, 0x8a6a3a, 1); gfx.strokePoints(diamond, true);
    }));
    const cont = this.add.container(this.mm.x + mmW / 2, this.mm.y);
    const img = this.add.image(0, 0, 'minimap').setOrigin(0, 0).setRotation(Math.PI / 4).setScale(mmW / (MAP_SIZE * Math.SQRT2));
    cont.add(img);
    cont.setScale(1, 0.5);
    this.layoutObjs.push(cont);
    this.mmGfx = this.add.graphics();
    this.layoutObjs.push(this.mmGfx);
    this.mmT = 0;

    // ---- quick buttons (right side, above the panel)
    const qs = small ? 42 : 46;
    let qy = py - qs - 8;
    const qx = W - qs - 8;
    const quick: BtnSpec[] = [
      { icon: `u_${this.g.teams[0].faction}_villager_0`, title: tr('ui.nextIdle'), onClick: () => this.g.selectIdleVillager() },
      { icon: `u_${this.g.teams[0].faction}_melee_0`, title: tr('ui.selectArmy'), onClick: () => this.g.selectArmy() },
      { icon: `b_${this.g.teams[0].faction}_center_0`, title: tr('ui.goHome'), onClick: () => this.g.centerOnBase() },
    ];
    if (this.g.isTouchDevice) quick.push({ label: '⬚', title: tr('ui.boxSelect'), onClick: () => { this.g.boxMode = !this.g.boxMode; this.updateBoxBtn(); } });
    quick.forEach((spec, i) => {
      const b = this.makeButton(qx, qy, qs, spec);
      this.layoutObjs.push(b);
      this.blocks.push(new Phaser.Geom.Rectangle(qx, qy, qs, qs));
      if (i === 0) {
        this.idleBadge = this.text(qx + qs - 4, qy + 2, '', 11, '#ffd27a', true).setOrigin(1, 0);
        this.layoutObjs.push(this.idleBadge);
      }
      if (spec.label === '⬚') this.boxBtn = b;
      qy -= qs + 6;
    });
    this.updateBoxBtn();
    this.sig = '#';
    this.buildPlacementBar();
    if (this.overlayKind === 'pause') { this.overlay?.destroy(); this.overlay = null; this.showPause(); }
    if (this.overlayKind === 'end' && this.g.over) { this.overlay?.destroy(); this.overlay = null; this.showEnd(this.g.over); }
    this.positionToasts();
  }

  updateBoxBtn() {
    if (!this.boxBtn) return;
    const on = this.g.boxMode;
    const s = this.boxBtn.width;
    this.boxBtn.bgG!.setTexture(boxTexture(this, s, s, on ? BTN_ON : BTN));
  }

  // ================================================================= selection panel
  clearPanel() {
    for (const o of this.panelObjs) o.destroy();
    this.panelObjs = [];
    this.buttons = [];
    this.infoTexts = {};
    this.hideTooltip();
  }

  selectionSig() {
    const sel = this.g.selected;
    let s = sel.map((e) => (e instanceof Resource ? `r${e.id}` : e.id)).join(',');
    const b = sel[0];
    if (sel.length === 1 && b instanceof Building) s += `|${b.complete}|${b.queue.join('.')}`;
    return s;
  }

  buildPanel() {
    this.clearPanel();
    const g = this.g;
    const sel = g.selected;
    const P = this.panel;
    const team0 = g.teams[0];
    const specs: BtnSpec[] = [];
    // ---------- info
    let title = '', titleColor = '#f3ead8';
    const first = sel[0];
    if (!sel.length) {
      title = this.g.isTouchDevice ? tr('ui.tapSelect') : tr('ui.clickSelect');
    } else if (first instanceof Resource) {
      title = tr(RES_KEYS[first.kind]);
    } else if (sel.length === 1 && (first instanceof Unit || first instanceof Building)) {
      title = first.def.name;
      titleColor = TEAM_CSS[first.team];
    } else {
      const counts = new Map<string, number>();
      for (const u of sel) if (u instanceof Unit) counts.set(u.def.name, (counts.get(u.def.name) ?? 0) + 1);
      title = [...counts].map(([n, c]) => `${n} ×${c}`).join('  ');
      titleColor = TEAM_CSS[0];
    }
    if (P.narrow) {
      if (sel.length) {
        const y = P.y - 26;
        const w = Math.min(this.W - 70, 420);
        this.panelObjs.push(box(this, 6, y, w, 22, { r: 6, fill: 0x17120d, alpha: 0.85 }));
        this.blocks.push(new Phaser.Geom.Rectangle(6, y, w, 22));
        const t = this.text(14, y + 11, title, 12, titleColor, true).setOrigin(0, 0.5);
        this.panelObjs.push(t);
        this.infoTexts.hp = this.text(14 + t.width + 10, y + 11, '', 12, '#d8ccb4').setOrigin(0, 0.5);
        this.panelObjs.push(this.infoTexts.hp);
      }
    } else {
      // portrait box: half-body image of the selected unit (or the building's icon), with a border
      const bx = P.infoX, by = P.y + (P.h - P.pbox) / 2, bw = P.pbox;
      const pick = sel.find((e) => e instanceof Unit || e instanceof Building) as Unit | Building | undefined;
      this.panelObjs.push(art(this, bx, by, `art_portrait_${bw}`, bw, bw, (gfx, px, py) => {
        gfx.fillStyle(0x0c0a08, 1); gfx.fillRoundedRect(px, py, bw, bw, 8);
        gfx.fillStyle(0x3a2c1c, 0.55); gfx.fillRoundedRect(px + 4, py + 4, bw - 8, (bw - 8) * 0.55, { tl: 5, tr: 5, bl: 0, br: 0 });
      }));
      if (pick) {
        const key = pick instanceof Unit ? `p_${pick.faction}_${pick.kind}_${pick.team}` : `b_${pick.faction}_${pick.kind}_${pick.team}`;
        const img = this.add.image(bx + bw / 2, by + bw / 2, key);
        img.setScale((bw - 8) / Math.max(img.width, img.height));
        const mask = this.make.graphics({}, false).fillStyle(0xffffff).fillRoundedRect(bx + 3, by + 3, bw - 6, bw - 6, 6);
        img.setMask(mask.createGeometryMask());
        this.panelObjs.push(img, mask);
        if (sel.length > 1) {
          const n = this.text(bx + bw - 7, by + bw - 5, `×${sel.length}`, 13, '#f3ead8', true).setOrigin(1, 1);
          this.panelObjs.push(n);
        }
      }
      const rim = pick ? (pick.team === 0 ? 0xe0b870 : 0xd06a50) : 0x8a6a3a;
      this.panelObjs.push(art(this, bx, by, `art_frame_${bw}_${rim}`, bw, bw, (gfx, px, py) => {
        gfx.lineStyle(3, 0x6b5232, 1); gfx.strokeRoundedRect(px, py, bw, bw, 8);
        gfx.lineStyle(1.5, rim, 1); gfx.strokeRoundedRect(px + 3, py + 3, bw - 6, bw - 6, 6);
      }));

      const x = P.infoX + bw + 12, y = P.y + 12, tw = P.infoW - bw - 12;
      const t = this.text(x, y, title, 15, titleColor, true);
      t.setWordWrapWidth(tw);
      this.panelObjs.push(t);
      this.infoTexts.hp = this.text(x, y + t.height + 4, '', 13, '#d8ccb4');
      this.infoTexts.status = this.text(x, y + t.height + 22, '', 12, '#b9ad94');
      this.infoTexts.status.setWordWrapWidth(tw);
      this.panelObjs.push(this.infoTexts.hp, this.infoTexts.status);
    }
    // ---------- buttons
    const ownUnits = g.ownSelectedUnits();
    if (ownUnits.length) {
      if (ownUnits.some((u) => u.kind === 'villager')) {
        for (const kind of BUILD_MENU) {
          const def = team0.def.buildings[kind];
          specs.push({
            icon: `b_${team0.faction}_${kind}_0`, cost: def.cost, title: def.name, desc: def.desc + (def.requires ? tr('ui.needs', { name: team0.def.buildings[def.requires].name }) : ''),
            enabled: () => g.canAfford(0, def.cost) && (!def.requires || g.hasBuilding(0, def.requires)),
            onClick: () => g.startPlacement(kind),
          });
        }
      }
      specs.push({ label: '■', title: tr('ui.stop'), desc: tr('ui.stopDesc'), onClick: () => g.stopSelected() });
      specs.push({ label: '✕', title: 'Deselect', onClick: () => g.select([]) });
    } else if (sel.length === 1 && first instanceof Building && first.team === 0) {
      const b = first;
      if (b.complete) {
        for (const kind of b.def.trains) {
          const def = team0.def.units[kind];
          specs.push({
            icon: `u_${team0.faction}_${kind}_0`, cost: def.cost, title: def.name,
            desc: `${def.desc}\n${tr('ui.stats', { hp: def.hp, atk: def.attack, arm: def.armor })}${def.range > 1.5 ? tr('ui.range', { r: def.range }) : ''}`,
            enabled: () => g.canAfford(0, def.cost) && b.queue.length < 5,
            onClick: () => { const err = g.queueUnit(b, kind); if (err) this.toast(err, '#ffd27a'); else this.sig = '#'; },
          });
        }
        specs.push({ label: '✕', title: 'Deselect', onClick: () => g.select([]) });
        if (b.def.trains.length) {
          // pad so the queue starts on the second row
          while (specs.length % P.cols !== 0 && specs.length < P.cols) specs.push(null as unknown as BtnSpec);
          b.queue.forEach((kind: UnitKind, i: number) => {
            specs.push({
              icon: `u_${team0.faction}_${kind}_0`, title: tr('ui.cancelUnit', { name: team0.def.units[kind].name }), desc: tr('ui.cancelDesc'), small: true,
              progress: i === 0 ? () => b.trainT / team0.def.units[kind].trainTime : undefined,
              onClick: () => { g.cancelQueue(b, i); this.sig = '#'; },
            });
          });
        }
      } else specs.push({ label: '✕', title: 'Deselect', onClick: () => g.select([]) });
    } else if (sel.length) {
      specs.push({ label: '✕', title: 'Deselect', onClick: () => g.select([]) });
    }
    let idx = 0;
    for (const spec of specs) {
      const i = idx++;
      if (!spec) continue;
      const col = i % P.cols, row = Math.floor(i / P.cols);
      if (row > 1) break;
      const x = P.btnX + col * (P.bs + 6), y = P.btnY + row * (P.bs + 6);
      const btn = this.makeButton(x, y, P.bs, spec);
      this.buttons.push(btn);
      this.panelObjs.push(btn);
    }
  }

  refreshInfo() {
    const sel = this.g.selected;
    const first = sel[0];
    const hp = this.infoTexts.hp, st = this.infoTexts.status;
    if (!hp) return;
    let a = '', b = '';
    if (first instanceof Resource) {
      const rn = resName(first.resType);
      a = `${rn[0].toUpperCase() + rn.slice(1)}: ${Math.ceil(first.amount)}`;
    } else if (sel.length === 1 && first instanceof Unit) {
      a = `HP ${Math.ceil(first.hp)}/${first.maxHp}`;
      if (first.team === 0) {
        const o = first.order;
        if (first.kind === 'villager') {
          b = o.type === 'gather' ? tr('ui.gathering', { what: o.r instanceof Building ? tr('ui.farmFood') : resName(o.r.resType) }) : o.type === 'return' ? tr('ui.returning')
            : o.type === 'build' ? tr('ui.building', { name: o.b.def.name }) : o.type === 'attack' ? tr('ui.fighting') : o.type === 'move' ? tr('ui.moving') : tr('ui.idle');
          if (first.carry > 0.5 && first.carryType) b += ` · ${Math.floor(first.carry)} ${resName(first.carryType)}`;
        } else {
          b = tr('ui.atkArm', { atk: first.def.attack, arm: first.def.armor }) + (first.def.range > 1.5 ? tr('ui.range', { r: first.def.range }) : '');
        }
      } else b = this.g.teams[first.team].def.name;
    } else if (sel.length === 1 && first instanceof Building) {
      a = `HP ${Math.ceil(first.hp)}/${first.maxHp}`;
      if (first.team !== 0) b = this.g.teams[first.team].def.name;
      else if (!first.complete) b = tr('ui.construction', { p: Math.floor(first.progress * 100) });
      else if (first.queue.length) b = first.popBlocked ? tr('ui.waitHousing') : tr('ui.training', { name: this.g.teams[0].def.units[first.queue[0]].name });
      else if (first.def.trains.length) b = this.g.isTouchDevice ? tr('ui.rallyTouch') : tr('ui.rallyMouse');
      else if (first.def.pop) b = tr('ui.houses', { n: first.def.pop });
      else if (first.kind === 'farm') b = first.farmer && !first.farmer.dead && this.g.isFarming(first.farmer, first) ? tr('ui.farmed') : tr('ui.needsGatherer');
      else if (first.def.dropoff.length) b = tr('ui.dropoff');
      else if (first.def.attack) b = tr('ui.atkRange', { atk: first.def.attack, r: first.def.range ?? 0 });
    } else if (sel.length > 1) {
      const tot = sel.reduce((n, u) => n + (u instanceof Unit ? u.hp : 0), 0);
      const max = sel.reduce((n, u) => n + (u instanceof Unit ? u.maxHp : 0), 0);
      a = tr('ui.units', { n: sel.length, hp: Math.ceil(tot), max });
    } else if (!this.panel.narrow) {
      a = this.g.isTouchDevice ? tr('ui.helpTouchA') : tr('ui.helpMouseA');
      b = this.g.isTouchDevice ? tr('ui.helpTouchB') : tr('ui.helpMouseB');
    }
    if (this.panel.narrow) hp.setText(b ? `${a}  ·  ${b}` : a);
    else { hp.setText(a); st?.setText(b); }
  }

  // ================================================================= placement bar
  placementObjs: Phaser.GameObjects.GameObject[] = [];
  buildPlacementBar() {
    for (const o of this.placementObjs) o.destroy();
    this.placementObjs = [];
    this.blocks = this.blocks.filter((r) => !(r as Phaser.Geom.Rectangle & { pl?: boolean }).pl);
    const pl = this.g.placement;
    if (!pl) return;
    const touch = this.g.isTouchDevice;
    const name = this.g.teams[0].def.buildings[pl.kind].name;
    const msg = touch
      ? (pl.armed ? tr('ui.placeArmed', { name }) : tr('ui.placeTouch', { name }))
      : tr('ui.placeMouse', { name });
    const y = this.panel.y - (this.panel.narrow ? 76 : 52);
    const t = this.text(0, 0, msg, 13, '#f3ead8', true).setOrigin(0, 0.5);
    const bs = 38;
    const w = t.width + 24 + (touch ? bs * 2 + 16 : bs + 8);
    const x = Math.max(6, (this.W - w) / 2);
    const bg = this.panelBg(x, y, w, bs + 8);
    t.setPosition(x + 12, y + (bs + 8) / 2);
    this.placementObjs.push(bg, t);
    let bx = x + t.width + 20;
    if (touch) {
      const ok = this.makeButton(bx, y + 4, bs, { label: '✔', title: tr('ui.buildHere'), onClick: () => this.g.confirmPlacement(false) });
      this.placementObjs.push(ok);
      bx += bs + 6;
    }
    const cancel = this.makeButton(bx, y + 4, bs, { label: '✖', title: tr('ui.cancel'), onClick: () => this.g.cancelPlacement() });
    this.placementObjs.push(cancel);
    const r = new Phaser.Geom.Rectangle(x, y, w, bs + 8) as Phaser.Geom.Rectangle & { pl?: boolean };
    r.pl = true;
    this.blocks.push(r);
  }

  // ================================================================= minimap
  inMinimap(x: number, y: number) {
    const m = this.mm;
    if (this.overlay) return false;
    const cx = m.x + m.w / 2, cy = m.y + m.h / 2;
    return Math.abs(x - cx) / (m.w / 2) + Math.abs(y - cy) / (m.h / 2) <= 1.05;
  }

  minimapJump(x: number, y: number) {
    const m = this.mm;
    const wx = (x - m.x - m.w / 2) / m.f, wy = (y - m.y) / m.f;
    this.g.centerOn((wx / 32 + wy / 16) / 2, (wy / 16 - wx / 32) / 2);
  }

  drawMinimap() {
    const g = this.g, S = MAP_SIZE;
    const px = new Uint32Array(this.mmImg.data.buffer);
    const abgr = (c: number, f = 1) => {
      const r = Math.min(255, ((c >> 16) & 255) * f) | 0, gg = Math.min(255, ((c >> 8) & 255) * f) | 0, b = Math.min(255, (c & 255) * f) | 0;
      return (255 << 24) | (b << 16) | (gg << 8) | r;
    };
    for (let i = 0; i < S * S; i++) {
      if (!g.explored[i]) { px[i] = abgr(0x101216); continue; }
      let c = g.terrainColor(i);
      const r = g.resAt[i];
      if (r) c = r.kind === 'tree' ? 0x1f4f22 : r.kind === 'gold' ? 0xf0c030 : 0xd04070;
      const b = g.bldAt[i];
      if (b && (b.team === 0 || b.seen)) c = TEAM_COLORS[b.team];
      px[i] = abgr(c, g.visible[i] ? 1 : 0.55);
    }
    for (const u of g.units) {
      if (u.team !== 0 && !g.isVisibleAt(u.x, u.y)) continue;
      const i = Math.floor(u.y) * S + Math.floor(u.x);
      px[i] = abgr(u.team === 0 ? 0x9cc4ff : 0xff8a7a);
    }
    if (px.every((c, i) => c === this.mmLast[i])) return;
    this.mmLast.set(px);
    this.mmTex.context.putImageData(this.mmImg, 0, 0);
    this.mmTex.refresh();
    hudChanged();
  }

  // ================================================================= overlays
  showPause() {
    if (this.overlay || this.g.over) return;
    this.g.paused = true;
    this.overlayKind = 'pause';
    const help = this.g.isTouchDevice
      ? tr('pause.helpTouch')
      : tr('pause.helpMouse');
    this.buildOverlay(tr('pause.title'), help, [
      [tr('pause.resume'), () => { this.closeOverlay(); this.g.paused = false; }],
      [isMuted() ? tr('pause.soundOff') : tr('pause.soundOn'), () => { setMuted(!isMuted()); this.closeOverlay(); this.showPause(); }],
<<<<<<< HEAD
      [tr(`gfx.${getQuality()}`), () => {
        setQuality(getQuality() === 'low' ? 'high' : 'low');
        this.g.world.applyQuality();
        this.closeOverlay(); this.showPause();
      }],
=======
      [tr(`quality.${getQuality()}`), () => { toggleQuality(); this.g.world.applyQuality(); this.closeOverlay(); this.showPause(); }],
>>>>>>> 13961cc8f1547023ac339c997277c3ce19ca5160
      [tr('pause.lang'), () => { setLang(getLang() === 'es' ? 'en' : 'es'); this.closeOverlay(); this.layout(); this.showPause(); }],
      [tr('pause.restart'), () => this.restart()],
      [tr('pause.menu'), () => this.toMenu()],
    ]);
  }

  showEnd(r: 'win' | 'lose') {
    this.overlay?.destroy();
    this.overlay = null;
    this.overlayKind = 'end';
    const s = this.g.teams[0].stats;
    const m = Math.floor(this.g.elapsed / 60), sec = Math.floor(this.g.elapsed % 60);
    const lines = tr('end.stats', { time: `${m}:${String(sec).padStart(2, '0')}`, trained: s.trained, killed: s.killed, lost: s.lost, gathered: Math.floor(s.gathered) });
    if (r === 'win') sfx.win(); else sfx.lose();
    const title = r === 'win'
      ? (this.g.teams[0].faction === 'native' ? tr('end.winNative') : tr('end.winConq'))
      : (this.g.teams[0].faction === 'native' ? tr('end.loseNative') : tr('end.loseConq'));
    this.buildOverlay(title, lines, [[tr('end.again'), () => this.restart()], [tr('pause.menu'), () => this.toMenu()]]);
  }

  buildOverlay(title: string, body: string, actions: [string, () => void][]) {
    const W = this.W, H = this.H;
    const c = this.add.container(0, 0).setDepth(100);
    const dim = this.add.rectangle(0, 0, W, H, 0x000000, 0.6).setOrigin(0).setInteractive();
    c.add(dim);
    const pw = Math.min(560, W - 24);
    const tt = this.text(W / 2, 0, title, W < 500 ? 20 : 26, '#f2e6a0', true).setOrigin(0.5, 0);
    tt.setWordWrapWidth(pw - 30);
    const bt = this.text(W / 2, 0, body, W < 500 ? 11 : 13, '#e8dcc0').setOrigin(0.5, 0).setAlign('center');
    bt.setWordWrapWidth(pw - 30);
    const bh = 44;
<<<<<<< HEAD
    const cols = actions.length > 4 ? 3 : actions.length, rows = Math.ceil(actions.length / cols);
    const ph = tt.height + bt.height + rows * (bh + 10) + 60;
=======
    const rows = actions.length > 4 ? 2 : 1, cols = Math.ceil(actions.length / rows);
    const btnsH = rows * (bh + 10) - 10;
    const ph = tt.height + bt.height + btnsH + 70;
>>>>>>> 13961cc8f1547023ac339c997277c3ce19ca5160
    const py = (H - ph) / 2;
    c.add(this.panelBg((W - pw) / 2, py, pw, ph, 0.97));
    tt.setY(py + 18); bt.setY(py + 30 + tt.height);
    c.add([tt, bt]);
    const bw = Math.min(150, (pw - 40) / cols - 10);
    actions.forEach(([label, fn], i) => {
<<<<<<< HEAD
      const row = Math.floor(i / cols);
      const x = W / 2 - (cols * (bw + 10) - 10) / 2 + (i % cols) * (bw + 10);
      const y = py + ph - 16 - bh - (rows - 1 - row) * (bh + 10);
=======
      const x = W / 2 - (cols * (bw + 10) - 10) / 2 + (i % cols) * (bw + 10);
      const y = py + ph - btnsH - 16 + Math.floor(i / cols) * (bh + 10);
>>>>>>> 13961cc8f1547023ac339c997277c3ce19ca5160
      const btn = this.add.container(x + bw / 2, y + bh / 2);
      const bg = box(this, -bw / 2, -bh / 2, bw, bh, { r: 8, fill: 0x3a2d1e, line: 0xc9a66b });
      btn.add([bg, this.text(0, 0, label, bw < 100 ? 12 : 15, '#f3ead8', true).setOrigin(0.5)]);
      btn.setSize(bw, bh).setInteractive({ useHandCursor: true });
      btn.on('pointerup', fn);
      c.add(btn);
    });
    this.overlay = c;
  }

  closeOverlay() {
    this.overlay?.destroy();
    this.overlay = null;
    this.overlayKind = null;
  }

  restart() {
    const s = { ...this.g.settings };
    this.scene.start('Game', s);
  }

  toMenu() {
    this.scene.stop('Game');
    this.scene.start('Menu');
  }

  // ================================================================= frame update
  update(_t: number, dms: number) {
    const g = this.g;
    if (!g || !g.teams.length) return;
    const t0 = g.teams[0];
    this.resTexts.food?.setText(`${Math.floor(t0.res.food)}`);
    this.resTexts.wood?.setText(`${Math.floor(t0.res.wood)}`);
    this.resTexts.gold?.setText(`${Math.floor(t0.res.gold)}`);
    const pop = this.resTexts.pop, popColor = t0.pop >= t0.popCap ? '#ff8a7a' : '#f3ead8';
    pop?.setText(`${t0.pop}/${t0.popCap}`);
    if (pop && pop.style.color !== popColor) pop.setColor(popColor); // setColor redraws the text even if nothing changed
    if (this.timeText) {
      const m = Math.floor(g.elapsed / 60), s = Math.floor(g.elapsed % 60);
      this.timeText.setText(`${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`);
    }
    const idle = g.idleVillagers().length;
    this.idleBadge?.setText(idle ? `${idle}` : '');

    const sig = this.selectionSig();
    if (sig !== this.sig) { this.sig = sig; this.buildPanel(); }
    this.refreshInfo();
    for (const b of this.buttons) {
      const s = b.spec!;
      b.setAlpha(s.enabled && !s.enabled() ? 0.45 : 1);
      if (b.prog && s.progress) {
        const f = Phaser.Math.Clamp(s.progress(), 0, 1);
        const w = b.width;
        b.prog.clear();
        b.prog.fillStyle(0x000000, 0.6); b.prog.fillRect(-w / 2 + 4, w / 2 - 8, w - 8, 4);
        b.prog.fillStyle(0xf2e6a0, 1); b.prog.fillRect(-w / 2 + 4, w / 2 - 8, (w - 8) * f, 4);
      }
    }

    // minimap
    this.mmT -= dms / 1000;
    if (this.mmT <= 0) { this.mmT = 0.3; this.drawMinimap(); }
    const m = this.mm;
    const gfx = this.mmGfx;
    gfx.clear();
    // camera footprint on the ground (a parallelogram in tile space -> a rectangle on the iso minimap)
    const pts = g.world.viewCornersTiles().map((t) => ({
      x: Phaser.Math.Clamp(m.x + m.w / 2 + (t.x - t.y) * 32 * m.f, m.x - 4, m.x + m.w + 4),
      y: Phaser.Math.Clamp(m.y + (t.x + t.y) * 16 * m.f, m.y - 4, m.y + m.h + 4),
    }));
    gfx.lineStyle(1.5, 0xffffff, 0.9);
    gfx.strokePoints(pts, true);
    for (const p of this.pings) {
      p.t -= dms / 1000;
      const px = m.x + m.w / 2 + (p.x - p.y) * 32 * m.f, py = m.y + (p.x + p.y) * 16 * m.f;
      gfx.lineStyle(2, 0xff4040, Math.max(0, p.t / 3));
      gfx.strokeCircle(px, py, 4 + ((3 - p.t) * 8) % 12);
    }
    this.pings = this.pings.filter((p) => p.t > 0);

    // box select rectangle
    this.boxGfx.clear();
    const r = g.boxRect;
    if (r) {
      this.boxGfx.fillStyle(0x8ef07a, 0.12);
      this.boxGfx.fillRect(Math.min(r.x1, r.x2), Math.min(r.y1, r.y2), Math.abs(r.x2 - r.x1), Math.abs(r.y2 - r.y1));
      this.boxGfx.lineStyle(1.5, 0x8ef07a, 0.9);
      this.boxGfx.strokeRect(Math.min(r.x1, r.x2), Math.min(r.y1, r.y2), Math.abs(r.x2 - r.x1), Math.abs(r.y2 - r.y1));
    }
  }
}
