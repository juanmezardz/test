import Phaser from 'phaser';

/** Escena inicial: prepara recursos generados por código y arranca el juego. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  create(): void {
    // Textura blanca simple para partículas (sin assets externos).
    const g = this.make.graphics({}, false);
    g.fillStyle(0xffffff, 1);
    g.fillCircle(8, 8, 8);
    g.generateTexture('dot', 16, 16);
    g.destroy();
    this.scene.start('GameScene', { mode: 'training', heroId: 'pudge' });
  }
}
