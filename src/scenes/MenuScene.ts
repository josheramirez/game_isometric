import Phaser from 'phaser';
import { Difficulty, DIFFICULTY, Faction, FACTIONS, TILE_H, TILE_W } from '../config';
import { mulberry32 } from '../iso';
import { unlockAudio } from '../sound';
import { getLang, LANG_NAMES, LANGS, setLang, t } from '../i18n';
import { getQuality, setQuality } from '../quality';
import { treeVariantCount, World3D } from '../world3d';

const FONT = '"Trebuchet MS", "Segoe UI", Roboto, sans-serif';

export class MenuScene extends Phaser.Scene {
  faction: Faction = 'native';
  difficulty: Difficulty = 'normal';
  objs: Phaser.GameObjects.GameObject[] = [];
  dpr = 1;

  constructor() { super('Menu'); }

  create() {
    this.dpr = Math.min(3, window.devicePixelRatio || 1);
    const saved = localStorage.getItem('ti_settings');
    if (saved) {
      try { const s = JSON.parse(saved); this.faction = s.faction ?? this.faction; this.difficulty = s.difficulty ?? this.difficulty; } catch { /* ignore */ }
    }
    this.build();
    const onResize = () => this.build();
    this.scale.on('resize', onResize);
    this.events.once('shutdown', () => this.scale.off('resize', onResize));
  }

  text(x: number, y: number, s: string, size: number, color = '#f3ead8', bold = false) {
    return this.add.text(x, y, s, {
      fontFamily: FONT, fontSize: `${size}px`, color, fontStyle: bold ? 'bold' : 'normal', resolution: this.dpr,
      stroke: '#000000', strokeThickness: bold ? 4 : 2, align: 'center',
    });
  }

  card(x: number, y: number, w: number, h: number, active: boolean, onClick: () => void) {
    const g = this.add.graphics();
    g.fillStyle(active ? 0x3b2d1c : 0x1b150f, 0.94); g.fillRoundedRect(x, y, w, h, 10);
    g.lineStyle(active ? 3 : 2, active ? 0xf2c94c : 0x6b5232, 1); g.strokeRoundedRect(x, y, w, h, 10);
    const zone = this.add.zone(x, y, w, h).setOrigin(0).setInteractive({ useHandCursor: true });
    zone.on('pointerup', onClick);
    this.objs.push(g, zone);
    return g;
  }

  build() {
    for (const o of this.objs) o.destroy();
    this.objs = [];
    const W = this.scale.width, H = this.scale.height;
    // decorative isometric background
    const rnd = mulberry32(99);
    const cols = Math.ceil(W / TILE_W) + 2, rows = Math.ceil(H / (TILE_H / 2)) + 2;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = c * TILE_W + (r % 2 ? TILE_W / 2 : 0) - TILE_W / 2, y = r * (TILE_H / 2) - TILE_H / 2;
      const img = this.add.image(x, y, `t_grass_${Math.floor(rnd() * 4)}`);
      this.objs.push(img);
    }
    const deco: { x: number; y: number; k: string }[] = [];
    for (let i = 0; i < Math.floor((W * H) / 9000); i++) deco.push({ x: rnd() * W, y: rnd() * H, k: `tree_${Math.floor(rnd() * treeVariantCount())}` });
    deco.sort((a, b) => a.y - b.y).forEach((d) => this.objs.push(this.add.image(d.x, d.y, d.k).setOrigin(0.5, 0.92).setScale(0.6 + rnd() * 0.25)));
    this.objs.push(this.add.rectangle(0, 0, W, H, 0x0b0805, 0.55).setOrigin(0));

    const small = W < 640 || H < 520;
    const titleSize = small ? 26 : 44;
    let y = small ? 14 : 40;
    if (W < 760) y += small ? 26 : 30; // keep the title clear of the language switch
    const title = this.text(W / 2, y, t('menu.title'), titleSize, '#f2c94c', true).setOrigin(0.5, 0);
    title.setShadow(0, 3, '#000', 6, true, true);
    y += title.height;
    const sub = this.text(W / 2, y, t('menu.subtitle'), small ? 15 : 22, '#e8dcc0', true).setOrigin(0.5, 0);
    y += sub.height + (small ? 10 : 24);
    this.objs.push(title, sub);

    // language switch (top-right)
    const lw = small ? 74 : 92, lh = small ? 26 : 30;
    LANGS.forEach((l, i) => {
      const lx = W - 10 - (LANGS.length - i) * (lw + 6), ly = 10;
      const on = getLang() === l;
      this.card(lx, ly, lw, lh, on, () => { if (getLang() !== l) { setLang(l); this.build(); } });
      this.objs.push(this.text(lx + lw / 2, ly + lh / 2, LANG_NAMES[l], small ? 11 : 13, on ? '#f2c94c' : '#f3ead8', true).setOrigin(0.5));
    });

    // graphics quality switch (top-left)
    const qw = small ? 118 : 150;
    this.card(10, 10, qw, lh, false, () => {
      setQuality(getQuality() === 'low' ? 'high' : 'low');
      World3D.get().applyQuality();
      this.build();
    });
    this.objs.push(this.text(10 + qw / 2, 10 + lh / 2, t(`gfx.${getQuality()}`), small ? 11 : 13, '#f3ead8', true).setOrigin(0.5));

    // faction cards
    const two = W >= 560;
    const cw = two ? Math.min(330, (W - 50) / 2) : Math.min(420, W - 30);
    const ch = small ? 96 : 150;
    const facs: Faction[] = ['native', 'conqueror'];
    facs.forEach((f, i) => {
      const def = FACTIONS[f];
      const x = two ? W / 2 - cw - 8 + i * (cw + 16) : (W - cw) / 2;
      const cy = two ? y : y + i * (ch + 10);
      const active = this.faction === f;
      this.card(x, cy, cw, ch, active, () => { this.faction = f; this.build(); });
      const icon = this.add.image(x + (small ? 36 : 52), cy + ch / 2 + 10, `b_${f}_${f === 'native' ? 'house' : 'barracks'}_0`);
      icon.setScale(Math.min((small ? 60 : 90) / icon.width, (ch - 20) / icon.height));
      const u1 = this.add.image(x + (small ? 54 : 78), cy + ch - 10, `u_${f}_melee_0`).setOrigin(0.5, 1);
      u1.setScale((ch - 16) / u1.height);
      const tx = x + (small ? 76 : 112);
      const tw = cw - (tx - x) - 10;
      const t1 = this.text(tx, cy + 10, def.name, small ? 14 : 18, active ? '#f2c94c' : '#f3ead8', true).setOrigin(0, 0).setAlign('left');
      t1.setWordWrapWidth(tw);
      const t2 = this.text(tx, cy + 14 + t1.height, `${def.tagline}\n${def.bonus}`, small ? 10 : 13, '#d8ccb4').setOrigin(0, 0).setAlign('left');
      t2.setWordWrapWidth(tw);
      this.objs.push(icon, u1, t1, t2);
    });
    y += two ? ch + 18 : ch * 2 + 26;

    // difficulty
    const dl = this.text(W / 2, y, t('menu.difficulty'), small ? 13 : 16, '#c9b48a', true).setOrigin(0.5, 0);
    this.objs.push(dl);
    y += dl.height + 6;
    const diffs: Difficulty[] = ['easy', 'normal', 'hard'];
    const bw = small ? 86 : 110, bh = small ? 34 : 40;
    diffs.forEach((d, i) => {
      const x = W / 2 - (bw * 3 + 20) / 2 + i * (bw + 10);
      this.card(x, y, bw, bh, this.difficulty === d, () => { this.difficulty = d; this.build(); });
      this.objs.push(this.text(x + bw / 2, y + bh / 2, DIFFICULTY[d].label, small ? 13 : 16, this.difficulty === d ? '#f2c94c' : '#f3ead8', true).setOrigin(0.5));
    });
    y += bh + (small ? 12 : 22);

    // start
    const sw = small ? 180 : 240, sh = small ? 44 : 56;
    const sx = (W - sw) / 2;
    const g = this.add.graphics();
    g.fillStyle(0x7a2e1a, 1); g.fillRoundedRect(sx, y, sw, sh, 12);
    g.lineStyle(3, 0xf2c94c, 1); g.strokeRoundedRect(sx, y, sw, sh, 12);
    const st = this.text(W / 2, y + sh / 2, t('menu.start'), small ? 17 : 22, '#ffffff', true).setOrigin(0.5);
    const zone = this.add.zone(sx, y, sw, sh).setOrigin(0).setInteractive({ useHandCursor: true });
    zone.on('pointerup', () => this.start());
    this.objs.push(g, st, zone);
    y += sh + 10;

    const hint = this.sys.game.device.input.touch
      ? t('menu.hintTouch')
      : t('menu.hintMouse');
    if (y < H - 20) {
      const h = this.text(W / 2, Math.min(H - 10, y + 10), hint, small ? 10 : 12, '#b9ad94').setOrigin(0.5, 0);
      h.setWordWrapWidth(W - 30);
      this.objs.push(h);
    }
  }

  async start() {
    unlockAudio(); // the button click is the user gesture browsers require before audio can play
    localStorage.setItem('ti_settings', JSON.stringify({ faction: this.faction, difficulty: this.difficulty }));
    // Go fullscreen + landscape on phones when possible (ignored where unsupported).
    if (this.sys.game.device.input.touch && !this.scale.isFullscreen) {
      try { this.scale.startFullscreen(); } catch { /* ignore */ }
      try { await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape'); } catch { /* ignore */ }
    }
    this.scene.start('Game', { faction: this.faction, difficulty: this.difficulty });
  }
}
