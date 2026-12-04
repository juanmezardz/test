import Phaser from 'phaser';
import { installAudioUnlock, sfx } from './client/audio/Sfx';
import { DPR } from './client/config';
import { BootScene } from './client/scenes/BootScene';
import { GameScene } from './client/scenes/GameScene';
import { HudScene } from './client/scenes/HudScene';
import { MenuScene } from './client/scenes/MenuScene';
import { ResultScene } from './client/scenes/ResultScene';

// El canvas se crea al tamaño real en píxeles del dispositivo (DPR) y se
// escala con CSS al tamaño de la ventana: así se ve nítido en celulares.
const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: Math.round(window.innerWidth * DPR),
  height: Math.round(window.innerHeight * DPR),
  backgroundColor: '#0b1220',
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  input: {
    activePointers: 5,
  },
  render: {
    antialias: true,
    powerPreference: 'high-performance',
  },
  disableContextMenu: true,
  scene: [BootScene, MenuScene, GameScene, HudScene, ResultScene],
});

let resizeTimer = 0;
function onResize(): void {
  window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    game.scale.setGameSize(Math.round(window.innerWidth * DPR), Math.round(window.innerHeight * DPR));
  }, 100);
}
window.addEventListener('resize', onResize);
installAudioUnlock();
window.addEventListener('orientationchange', onResize);

// Útil para depurar desde la consola del navegador.
(window as unknown as { game: Phaser.Game }).game = game;
if (import.meta.env.DEV) (window as unknown as { sfx: typeof sfx }).sfx = sfx;
