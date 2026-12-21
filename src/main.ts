import Phaser from 'phaser';
import './i18n'; // picks the saved / browser language before any text is drawn
import { BootScene } from './scenes/BootScene';
import { MenuScene } from './scenes/MenuScene';
import { GameScene } from './scenes/GameScene';
import { UIScene } from './scenes/UIScene';
import { IntroScene } from './scenes/IntroScene';
import { paceGame } from './quality';
import { redrawOnChange } from './hud';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  transparent: true, // the Three.js battlefield renders underneath
  scale: {
    mode: Phaser.Scale.RESIZE,
    width: window.innerWidth,
    height: window.innerHeight,
    fullscreenTarget: 'game',
  },
  render: { antialias: true, powerPreference: 'high-performance' },
  input: { activePointers: 3 },
  disableContextMenu: true,
  scene: [BootScene, MenuScene, GameScene, UIScene, IntroScene],
});

paceGame(game);
redrawOnChange(game);

// Handy for debugging from the browser console.
(window as unknown as { __game: Phaser.Game }).__game = game;
