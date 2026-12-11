import Phaser from 'phaser';
import { makeAllTextures } from '../textures';
import { World3D } from '../world3d';

export class BootScene extends Phaser.Scene {
  constructor() { super('Boot'); }
  create() {
    makeAllTextures(this);
    // unit/building/tree icons for the HUD and menu are rendered from the 3D models
    World3D.get().renderIcons(this.textures);
    this.scene.start('Menu');
  }
}
