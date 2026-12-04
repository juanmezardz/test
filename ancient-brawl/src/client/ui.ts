// Utilidades de interfaz compartidas por el menú y la pantalla de resultados.

import Phaser from 'phaser';
import { sfx } from './audio/Sfx';
import { DPR, darken, lighten, UI_FONT } from './config';

/** Escala de UI: 1 = pantalla de 720 px CSS en su lado corto. */
export function uiScale(w: number, h: number, min = 0.7, max = 1.6): number {
  return Math.max(min, Math.min(max, Math.min(w, h) / DPR / 720)) * DPR;
}

export function makeText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  size: number,
  color = '#ffffff',
  bold = true,
): Phaser.GameObjects.Text {
  return scene.add.text(x, y, text, {
    fontFamily: UI_FONT,
    fontSize: `${Math.round(size)}px`,
    fontStyle: bold ? 'bold' : 'normal',
    color,
    stroke: '#000000',
    strokeThickness: Math.max(2, size * (bold ? 0.16 : 0.1)),
  });
}

/** Fondo con degradado y gemas decorativas (deterministas). */
export function drawBackground(g: Phaser.GameObjects.Graphics, w: number, h: number, u: number): void {
  g.fillGradientStyle(0x1a2142, 0x1a2142, 0x090c18, 0x090c18, 1);
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 26; i++) {
    const hsh = (i * 2654435761) >>> 0;
    const x = (hsh % 1000) / 1000 * w;
    const y = ((hsh >>> 10) % 1000) / 1000 * h;
    const s = (8 + ((hsh >>> 20) % 18)) * u;
    g.fillStyle(0xa855f7, 0.05 + ((hsh >>> 5) % 10) / 120);
    g.fillPoints([{ x, y: y - s }, { x: x + s * 0.75, y }, { x, y: y + s }, { x: x - s * 0.75, y }], true);
  }
}

/**
 * Botón rectangular redondeado. Devuelve el contenedor (para destruirlo
 * junto con la pantalla).
 */
export function button(
  scene: Phaser.Scene,
  parent: Phaser.GameObjects.Container,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  color: number,
  u: number,
  onClick: () => void,
  fontSize = 24,
): Phaser.GameObjects.Container {
  const c = scene.add.container(x, y);
  const g = scene.add.graphics();
  const draw = (hover: boolean, down: boolean) => {
    g.clear();
    const r = 14 * u;
    g.fillStyle(0x000000, 0.35);
    g.fillRoundedRect(-w / 2, -h / 2 + 5 * u, w, h, r);
    g.fillStyle(down ? darken(color, 0.2) : hover ? lighten(color, 0.15) : color, 1);
    g.fillRoundedRect(-w / 2, -h / 2 + (down ? 3 * u : 0), w, h, r);
    g.fillStyle(0xffffff, 0.18);
    g.fillRoundedRect(-w / 2 + 6 * u, -h / 2 + 5 * u + (down ? 3 * u : 0), w - 12 * u, h * 0.32, r * 0.7);
    g.lineStyle(3 * u, 0x000000, 0.55);
    g.strokeRoundedRect(-w / 2, -h / 2 + (down ? 3 * u : 0), w, h, r);
  };
  draw(false, false);
  const t = makeText(scene, 0, 0, label, fontSize * u).setOrigin(0.5, 0.5);
  // Achica el texto si no cabe en el botón.
  const maxW = w - 22 * u;
  if (t.width > maxW) t.setScale(maxW / t.width);
  const zone = scene.add.zone(0, 0, w, h).setInteractive({ useHandCursor: true });
  zone.on('pointerover', () => draw(true, false));
  zone.on('pointerout', () => {
    draw(false, false);
    t.setY(0);
  });
  zone.on('pointerdown', () => {
    draw(true, true);
    t.setY(3 * u);
  });
  zone.on('pointerup', () => {
    draw(true, false);
    t.setY(0);
    sfx.play('click', 0.6);
    onClick();
  });
  c.add([g, t, zone]);
  parent.add(c);
  return c;
}
