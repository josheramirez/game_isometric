import Phaser from 'phaser';
import type { GameScene } from './GameScene';
import { playIntroMusic } from '../sound';

const FONT = '"Trebuchet MS", "Segoe UI", Roboto, sans-serif';

/** A camera keyframe: where to look (tile coords), how close, and how long to travel there. */
interface Shot { x: number; y: number; zoom: number; move: number; hold: number; caption?: string }

/**
 * In-engine intro cinematic played before the battle starts.
 * Letterbox bars + captions on top, while it flies the 3D camera through a list of shots.
 * The simulation is frozen meanwhile (GameScene.cinematic), and the HUD is only launched when it ends.
 */
export class IntroScene extends Phaser.Scene {
  g!: GameScene;
  shots: Shot[] = [];
  idx = 0;
  t = 0;
  from = { x: 0, y: 0, zoom: 1 };
  barTop!: Phaser.GameObjects.Rectangle;
  barBot!: Phaser.GameObjects.Rectangle;
  caption!: Phaser.GameObjects.Text;
  skipBtn!: Phaser.GameObjects.Text;
  ending = false;
  stopMusic: () => void = () => {};

  constructor() { super('Intro'); }

  init() { this.idx = 0; this.t = 0; this.ending = false; }

  create() {
    this.g = this.scene.get('Game') as GameScene;
    const g = this.g;
    const me = g.teams[0].def, foe = g.teams[1].def;
    const home = g.map.starts[0], enemy = g.map.starts[1];
    const mid = g.S / 2;
    const ourC = g.buildings.find((b) => b.team === 0 && b.kind === 'center')!;
    const theirC = g.buildings.find((b) => b.team === 1 && b.kind === 'center')!;

    // Edit this list to change the cinematic.
    this.shots = [
      { x: theirC?.x ?? enemy.x, y: theirC?.y ?? enemy.y, zoom: 0.9, move: 0, hold: 3.2,
        caption: g.settings.faction === 'native'
          ? `Strangers have come from across the sea…\nThe ${foe.name} has raised its ${foe.buildings.center.name}.`
          : `Beyond the river lies the land of the ${foe.name}.\nTheir ${foe.buildings.center.name} stands in your way.` },
      { x: mid, y: mid, zoom: 0.5, move: 3.5, hold: 2.2,
        caption: 'The Great River Valley.\nOnly three fords cross the water.' },
      { x: ourC?.x ?? home.x, y: ourC?.y ?? home.y, zoom: g.isTouchDevice ? 0.95 : 1.1, move: 3.5, hold: 2.4,
        caption: `${me.name}\n${me.tagline}` },
    ];
    const s0 = this.shots[0];
    this.from = { x: s0.x, y: s0.y, zoom: s0.zoom };
    g.view = { ...this.from };
    g.applyView();

    const W = this.scale.width, H = this.scale.height;
    const barH = Math.round(H * 0.12);
    this.barTop = this.add.rectangle(0, -barH, W, barH, 0x000000).setOrigin(0);
    this.barBot = this.add.rectangle(0, H, W, barH, 0x000000).setOrigin(0);
    this.tweens.add({ targets: this.barTop, y: 0, duration: 600, ease: 'Sine.easeOut' });
    this.tweens.add({ targets: this.barBot, y: H - barH, duration: 600, ease: 'Sine.easeOut' });

    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const small = W < 640;
    this.caption = this.add.text(W / 2, H - barH - 16, '', {
      fontFamily: FONT, fontSize: `${small ? 16 : 24}px`, color: '#f3ead8', fontStyle: 'bold',
      align: 'center', stroke: '#000000', strokeThickness: 4, resolution: dpr,
      wordWrap: { width: W - 40 },
    }).setOrigin(0.5, 1).setAlpha(0).setShadow(0, 2, '#000', 6, true, true);

    this.skipBtn = this.add.text(W - 16, H - barH / 2, 'Skip ▸▸', {
      fontFamily: FONT, fontSize: `${small ? 14 : 18}px`, color: '#c9b48a', fontStyle: 'bold', resolution: dpr,
    }).setOrigin(1, 0.5).setInteractive({ useHandCursor: true }).setAlpha(0);
    this.tweens.add({ targets: this.skipBtn, alpha: 1, delay: 600, duration: 400 });
    this.skipBtn.on('pointerup', () => this.finish());
    this.input.keyboard?.on('keydown-ESC', () => this.finish());
    this.input.keyboard?.on('keydown-SPACE', () => this.finish());
    this.input.keyboard?.on('keydown-ENTER', () => this.finish());

    this.showCaption(s0.caption);
    this.stopMusic = playIntroMusic(g.settings.faction);
    this.events.once('shutdown', () => this.stopMusic());
  }

  showCaption(text?: string) {
    this.tweens.killTweensOf(this.caption);
    this.tweens.add({
      targets: this.caption, alpha: 0, duration: 250,
      onComplete: () => {
        if (!text) return;
        this.caption.setText(text);
        this.tweens.add({ targets: this.caption, alpha: 1, duration: 500 });
      },
    });
  }

  update(_time: number, deltaMs: number) {
    if (this.ending) return;
    const dt = Math.min(deltaMs / 1000, 0.1);
    const shot = this.shots[this.idx];
    this.t += dt;
    const k = shot.move > 0 ? Math.min(1, this.t / shot.move) : 1;
    const e = Phaser.Math.Easing.Sine.InOut(k);
    const f = this.from, g = this.g;
    g.view.x = f.x + (shot.x - f.x) * e;
    g.view.y = f.y + (shot.y - f.y) * e;
    g.view.zoom = f.zoom + (shot.zoom - f.zoom) * e;
    g.applyView();

    if (this.t >= shot.move + shot.hold) {
      if (this.idx >= this.shots.length - 1) { this.finish(); return; }
      this.from = { x: shot.x, y: shot.y, zoom: shot.zoom };
      this.idx++;
      this.t = 0;
      this.showCaption(this.shots[this.idx].caption);
    }
  }

  /** Snap to the last shot, slide the bars away and hand control to the player. */
  finish() {
    if (this.ending) return;
    this.ending = true;
    this.stopMusic();
    const last = this.shots[this.shots.length - 1];
    this.g.view = { x: last.x, y: last.y, zoom: last.zoom };
    this.g.applyView();
    this.tweens.killAll();
    const H = this.scale.height;
    this.tweens.add({ targets: [this.caption, this.skipBtn], alpha: 0, duration: 250 });
    this.tweens.add({ targets: this.barTop, y: -this.barTop.height, duration: 400, ease: 'Sine.easeIn' });
    this.tweens.add({
      targets: this.barBot, y: H, duration: 400, ease: 'Sine.easeIn',
      onComplete: () => { this.g.endCinematic(); this.scene.stop(); },
    });
  }
}
