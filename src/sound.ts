// Tiny synthesized sound effects (WebAudio) so the game needs no audio files.
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = localStorage.getItem('ti_muted') === '1';
const last: Record<string, number> = {};

export function unlockAudio() {
  try {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.35;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') void ctx.resume();
  } catch { /* audio unsupported */ }
}

export function isMuted() { return muted; }
export function setMuted(m: boolean) {
  muted = m;
  localStorage.setItem('ti_muted', m ? '1' : '0');
  if (master) master.gain.value = m ? 0 : 0.35;
}

function ok(name: string, gapMs: number) {
  if (!ctx || !master || muted) return false;
  const now = performance.now();
  if (now - (last[name] ?? 0) < gapMs) return false;
  last[name] = now;
  return true;
}

function tone(freq: number, dur: number, type: OscillatorType, vol: number, slide = 0, delay = 0) {
  const c = ctx!, t = c.currentTime + delay;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master!);
  o.start(t);
  o.stop(t + dur + 0.02);
}

let noiseBuf: AudioBuffer | null = null;
function noise(dur: number, vol: number, freq: number, q = 1, delay = 0) {
  const c = ctx!, t = c.currentTime + delay;
  if (!noiseBuf) {
    noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master!);
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.02);
}

export const sfx = {
  select() { if (ok('select', 80)) tone(700, 0.06, 'triangle', 0.12); },
  command() { if (ok('command', 80)) { tone(480, 0.05, 'square', 0.05); tone(620, 0.06, 'square', 0.05, 0, 0.05); } },
  arrow() { if (ok('arrow', 70)) noise(0.14, 0.18, 2600, 2); },
  musket() { if (ok('musket', 90)) { noise(0.35, 0.5, 900, 0.7); tone(90, 0.2, 'sine', 0.25, -40); } },
  melee() { if (ok('melee', 90)) noise(0.06, 0.18, 1800 + Math.random() * 800, 4); },
  chop() { if (ok('chop', 260)) noise(0.05, 0.08, 1200, 5); },
  build() { if (ok('build', 150)) [523, 659, 784].forEach((f, i) => tone(f, 0.18, 'triangle', 0.16, 0, i * 0.09)); },
  train() { if (ok('train', 150)) tone(880, 0.1, 'sine', 0.12, 220); },
  alarm() { if (ok('alarm', 3000)) { tone(196, 0.45, 'sawtooth', 0.09, 20); tone(196, 0.5, 'sawtooth', 0.09, 20, 0.55); } },
  error() { if (ok('error', 200)) tone(180, 0.15, 'square', 0.06, -40); },
  collapse() { if (ok('collapse', 300)) { noise(0.9, 0.4, 300, 0.6); tone(60, 0.8, 'sine', 0.3, -20); } },
  win() { if (ok('end', 1000)) [392, 494, 587, 784].forEach((f, i) => tone(f, 0.5, 'triangle', 0.2, 0, i * 0.18)); },
  lose() { if (ok('end', 1000)) [392, 330, 262, 196].forEach((f, i) => tone(f, 0.6, 'sawtooth', 0.08, 0, i * 0.25)); },
};

// ------------------------------------------------------------------ intro music
/**
 * Synthesized theme for the intro cinematic (~16 s). Natives: frame-drum heartbeat, low drone and a
 * pentatonic flute line. Conquerors: march snare, low brass drone and a fanfare.
 * Returns a function that fades it out (call it when the cinematic ends or is skipped).
 */
export function playIntroMusic(faction: 'native' | 'conqueror'): () => void {
  if (!ctx || !master || muted) return () => {};
  const c = ctx, t0 = c.currentTime + 0.1;
  const bus = c.createGain();
  bus.gain.setValueAtTime(0.0001, t0);
  bus.gain.exponentialRampToValueAtTime(1, t0 + 1.5);
  bus.connect(master);
  const nodes: AudioScheduledSourceNode[] = [];

  const note = (freq: number, at: number, dur: number, type: OscillatorType, vol: number, vibrato = 0) => {
    const t = t0 + at;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (vibrato) {
      const lfo = c.createOscillator(), lg = c.createGain();
      lfo.frequency.value = 5; lg.gain.value = freq * vibrato;
      lfo.connect(lg).connect(o.frequency);
      lfo.start(t); lfo.stop(t + dur + 0.1);
      nodes.push(lfo);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.15, dur * 0.3));
    g.gain.setValueAtTime(vol, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus);
    o.start(t); o.stop(t + dur + 0.05);
    nodes.push(o);
  };
  const drum = (at: number, freq: number, vol: number, decay: number) => {
    const t = t0 + at;
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq * 2, t);
    o.frequency.exponentialRampToValueAtTime(freq, t + 0.08);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    o.connect(g).connect(bus);
    o.start(t); o.stop(t + decay + 0.05);
    nodes.push(o);
  };
  const snare = (at: number, vol: number) => {
    if (!noiseBuf) noise(0.001, 0.0001, 1000); // builds the shared noise buffer
    const t = t0 + at;
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = noiseBuf; f.type = 'highpass'; f.frequency.value = 1500;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    src.connect(f).connect(g).connect(bus);
    src.start(t, Math.random() * 0.5); src.stop(t + 0.2);
    nodes.push(src);
  };

  const LEN = 16;
  if (faction === 'native') {
    note(73.4, 0, LEN, 'triangle', 0.12);            // D2 drone
    note(110, 0, LEN, 'sine', 0.05);                 // A2 fifth
    for (let b = 0; b < LEN; b += 1) {               // heartbeat: strong-weak
      drum(b, 70, 0.55, 0.5);
      drum(b + 0.25, 70, 0.25, 0.35);
    }
    // D minor pentatonic flute line (beats, Hz, length)
    const D4 = 293.7, F4 = 349.2, G4 = 392, A4 = 440, C5 = 523.3, D5 = 587.3;
    const line: [number, number, number][] = [
      [2, A4, 1.5], [3.5, G4, 0.5], [4, F4, 1], [5, D4, 2],
      [8, D4, 0.75], [8.75, F4, 0.75], [9.5, G4, 0.5], [10, A4, 1], [11, C5, 1], [12, D5, 3.5],
    ];
    for (const [at, f, d] of line) note(f, at, d, 'sine', 0.13, 0.012);
  } else {
    note(65.4, 0, LEN, 'sawtooth', 0.04);            // C2 brass drone
    note(98, 0, LEN, 'sawtooth', 0.025);             // G2
    for (let b = 0; b < LEN; b += 0.5) {             // march: snare rolls, bass drum on bars
      snare(b, b % 2 === 1.5 ? 0.22 : 0.1);
      if (b % 2 === 1.75 || b % 2 === 1.5) snare(b + 0.25, 0.08);
      if (b % 2 === 0) drum(b, 55, 0.6, 0.6);
    }
    // C major fanfare
    const G3 = 196, C4 = 261.6, E4 = 329.6, G4 = 392, C5 = 523.3;
    const line: [number, number, number][] = [
      [2, G3, 0.4], [2.5, C4, 0.4], [3, E4, 0.4], [3.5, G4, 1.5],
      [6, E4, 0.4], [6.5, G4, 0.4], [7, C5, 2],
      [10, G4, 0.4], [10.5, E4, 0.4], [11, G4, 0.4], [11.5, C5, 3.5],
    ];
    for (const [at, f, d] of line) { note(f, at, d, 'square', 0.05); note(f / 2, at, d, 'sawtooth', 0.04); }
  }

  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    const t = c.currentTime;
    bus.gain.cancelScheduledValues(t);
    bus.gain.setValueAtTime(Math.max(0.0001, bus.gain.value), t);
    bus.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    for (const n of nodes) { try { n.stop(t + 0.85); } catch { /* already stopped */ } }
    setTimeout(() => bus.disconnect(), 1000);
  };
}
