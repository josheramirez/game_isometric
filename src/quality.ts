// Graphics quality, chosen by the player and remembered between sessions.
// Low is meant for modest phones: no shadows and one canvas pixel per CSS pixel.
export type Quality = 'high' | 'low';

let current: Quality = localStorage.getItem('ti_quality') === 'low' ? 'low' : 'high';

export function getQuality(): Quality { return current; }
export function setQuality(q: Quality) {
  current = q;
  localStorage.setItem('ti_quality', q);
}
