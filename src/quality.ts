<<<<<<< HEAD
// Graphics quality, chosen by the player and remembered between sessions.
// Low is meant for modest phones: no shadows and one canvas pixel per CSS pixel.
export type Quality = 'high' | 'low';

let current: Quality = localStorage.getItem('ti_quality') === 'low' ? 'low' : 'high';

export function getQuality(): Quality { return current; }
export function setQuality(q: Quality) {
  current = q;
  localStorage.setItem('ti_quality', q);
=======
// Graphics quality (saved per device) and frame pacing.
import type Phaser from 'phaser';

export type Quality = 'low' | 'high';
interface QualityDef {
  /** Frame rate cap. */
  fps: number;
  /** Most battlefield pixels per CSS pixel (the HUD always stays sharp). Phone screens are dense and small: they need no less than 1. */
  pixelRatio: number;
  mobilePixelRatio: number;
  /** The shadow map is redrawn every this many frames. */
  shadowEvery: number;
}
const DEFS: Record<Quality, QualityDef> = {
  low: { fps: 30, pixelRatio: 0.75, mobilePixelRatio: 1, shadowEvery: 3 },
  high: { fps: 60, pixelRatio: 2, mobilePixelRatio: 1.5, shadowEvery: 2 },
};
/** Frame rate cap on still screens (menu, pause, end of the match). */
const IDLE_FPS = 30;

let current: Quality = localStorage.getItem('ti_quality') === 'low' ? 'low' : 'high';
let idle = false;

export function getQuality() { return current; }
export function qualityDef() { return DEFS[current]; }
export function toggleQuality() {
  current = current === 'low' ? 'high' : 'low';
  localStorage.setItem('ti_quality', current);
}
/** Tells the frame pacing whether the screen is still. */
export function setIdle(on: boolean) { idle = on; }

/**
 * Caps the game's frame rate. Call right after creating the game, before its loop starts.
 * (Phaser's own fps.limit can't change at run time, and drops frames when the cap equals the display's refresh rate.)
 */
export function paceGame(game: Phaser.Game) {
  const step = game.step.bind(game);
  let next = 0, pending = 0;
  game.step = (time: number, delta: number) => {
    pending += delta;
    if (time < next - 2) return; // 2 ms of slack for display timing jitter
    const interval = 1000 / (idle ? Math.min(IDLE_FPS, qualityDef().fps) : qualityDef().fps);
    next = time > next + interval ? time + interval : next + interval;
    const dt = pending;
    pending = 0;
    step(time, dt);
  };
>>>>>>> 13961cc8f1547023ac339c997277c3ce19ca5160
}
