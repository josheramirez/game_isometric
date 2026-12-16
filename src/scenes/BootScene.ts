import Phaser from 'phaser';
import { makeAllTextures } from '../textures';
import { World3D } from '../world3d';
import { loadUnitModels } from '../gltfModels';
import { loadPropModels } from '../gltfProps';

export class BootScene extends Phaser.Scene {
  constructor() { super('Boot'); }
  create() {
    makeAllTextures(this);
    // glTF unit and prop models must be in before the icons are rendered and the first unit spawns
    Promise.all([loadUnitModels(), loadPropModels()]).then(() => {
      // unit/building/tree icons for the HUD and menu are rendered from the 3D models
      World3D.get().renderIcons(this.textures);
      this.scene.start('Menu');
    });
  }
}
