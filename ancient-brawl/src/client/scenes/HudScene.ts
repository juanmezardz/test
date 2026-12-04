import Phaser from 'phaser';
import { getHeroDef } from '../../sim/heroDefs';
import { DPR, UI_FONT } from '../config';
import type { GameScene } from './GameScene';

/**
 * HUD en pantalla (cámara propia sin zoom, por encima del mundo).
 */
export class HudScene extends Phaser.Scene {
  private help!: Phaser.GameObjects.Text;
  private heroLabel!: Phaser.GameObjects.Text;

  constructor() {
    super('HudScene');
  }

  private get game_(): GameScene {
    return this.scene.get('GameScene') as GameScene;
  }

  create(): void {
    const s = DPR;
    this.heroLabel = this.add.text(16 * s, 14 * s, '', {
      fontFamily: UI_FONT,
      fontSize: `${22 * s}px`,
      fontStyle: 'bold',
      color: '#ffffff',
      stroke: '#000000',
      strokeThickness: 5 * s,
    });
    this.help = this.add.text(16 * s, 46 * s, '', {
      fontFamily: UI_FONT,
      fontSize: `${14 * s}px`,
      color: '#dfe8ff',
      stroke: '#000000',
      strokeThickness: 4 * s,
      lineSpacing: 4 * s,
    });
    const gs = this.game_;
    const def = getHeroDef(gs.localHero.defId);
    this.heroLabel.setText(`${def.name} · ${def.role}`);
    const heroes = (this.registry.get('heroList') as string[]) ?? [];
    const list = heroes.map((id, i) => `${i + 1} ${getHeroDef(id).name}`).join('   ');
    this.help.setText([
      'Práctica — WASD: mover · Mouse: apuntar · Click: ataque básico',
      `Cambiar héroe: ${list}`,
    ]);
  }
}
