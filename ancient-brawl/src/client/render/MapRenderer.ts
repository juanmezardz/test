import Phaser from 'phaser';
import type { MapState } from '../../sim/types';
import { Tile } from '../../sim/types';
import { TILE } from '../config';

// Paleta del mapa.
const FLOOR_A = 0x3f7247;
const FLOOR_B = 0x3a6a42;
const BORDER = 0x1d2a3a;
const WATER = 0x1f6fb2;
const WATER_LIGHT = 0x3d93dc;
const WATER_FOAM = 0x9fd8ff;
const BUSH_DARK = 0x1f6a2a;
const BUSH = 0x2f8a3a;
const BUSH_LIGHT = 0x58b85f;
const WALL_SIDE = 0x34304a;
const WALL_TOP = 0x6b6488;
const WALL_EDGE = 0x8c84ac;
const BOX_SIDE = 0x6e4320;
const BOX_TOP = 0xb8793a;
const BOX_PLANK = 0x8a5626;
const BOX_EDGE = 0xd9a05a;

/** Altura visual (pseudo-3D) de muros y cajas, en fracción de tile. */
const WALL_H = 0.26;

/**
 * Dibuja el mapa. El suelo, el agua y los arbustos se "hornean" en una
 * RenderTexture (estáticos). Muros y cajas van en un Graphics aparte que se
 * redibuja cuando una caja se rompe.
 */
export class MapRenderer {
  private staticLayer: Phaser.GameObjects.RenderTexture;
  private wallLayer: Phaser.GameObjects.Graphics;
  private drawnVersion = -1;

  constructor(
    scene: Phaser.Scene,
    private map: MapState,
  ) {
    const w = map.width * TILE;
    const h = map.height * TILE;
    const g = scene.make.graphics({}, false);
    this.drawStatic(g);
    this.staticLayer = scene.add.renderTexture(0, 0, w, h).setOrigin(0, 0).setDepth(0);
    this.staticLayer.draw(g, 0, 0);
    g.destroy();

    // Marco alrededor del mapa.
    const frame = scene.add.graphics().setDepth(0);
    frame.lineStyle(TILE * 0.18, BORDER, 1);
    frame.strokeRect(-TILE * 0.09, -TILE * 0.09, w + TILE * 0.18, h + TILE * 0.18);

    this.wallLayer = scene.add.graphics().setDepth(2);
    this.update();
  }

  /** Redibuja muros/cajas si el mapa cambió. */
  update(): void {
    if (this.drawnVersion === this.map.version) return;
    this.drawnVersion = this.map.version;
    this.drawWalls(this.wallLayer);
  }

  private tile(tx: number, ty: number): Tile {
    if (tx < 0 || ty < 0 || tx >= this.map.width || ty >= this.map.height) return Tile.Floor;
    return this.map.tiles[ty * this.map.width + tx] as Tile;
  }

  private drawStatic(g: Phaser.GameObjects.Graphics): void {
    const { width, height } = this.map;
    for (let ty = 0; ty < height; ty++) {
      for (let tx = 0; tx < width; tx++) {
        g.fillStyle((tx + ty) % 2 === 0 ? FLOOR_A : FLOOR_B, 1);
        g.fillRect(tx * TILE, ty * TILE, TILE, TILE);
      }
    }
    // Pequeños detalles de pasto (deterministas).
    g.fillStyle(0x4c8655, 0.55);
    for (let ty = 0; ty < height; ty++) {
      for (let tx = 0; tx < width; tx++) {
        const hsh = ((tx * 73856093) ^ (ty * 19349663)) >>> 0;
        if (hsh % 7 !== 0) continue;
        const ox = ((hsh >> 3) % 40) + 12;
        const oy = ((hsh >> 9) % 40) + 12;
        g.fillRect(tx * TILE + ox, ty * TILE + oy, 3, 9);
        g.fillRect(tx * TILE + ox + 5, ty * TILE + oy + 3, 3, 7);
      }
    }
    // Agua.
    for (let ty = 0; ty < height; ty++) {
      for (let tx = 0; tx < width; tx++) {
        if (this.tile(tx, ty) !== Tile.Water) continue;
        const x = tx * TILE;
        const y = ty * TILE;
        g.fillStyle(WATER, 1);
        g.fillRect(x, y, TILE, TILE);
        g.fillStyle(WATER_LIGHT, 0.7);
        g.fillRect(x + 10, y + 16, 22, 4);
        g.fillRect(x + 34, y + 40, 18, 4);
        // Espuma en los bordes que tocan tierra.
        g.fillStyle(WATER_FOAM, 0.85);
        if (this.tile(tx, ty - 1) !== Tile.Water) g.fillRect(x, y, TILE, 5);
        if (this.tile(tx, ty + 1) !== Tile.Water) g.fillRect(x, y + TILE - 5, TILE, 5);
        if (this.tile(tx - 1, ty) !== Tile.Water) g.fillRect(x, y, 5, TILE);
        if (this.tile(tx + 1, ty) !== Tile.Water) g.fillRect(x + TILE - 5, y, 5, TILE);
      }
    }
    // Mina de gemas (decoración en el centro).
    const mx = this.map.gemMine.x * TILE;
    const my = this.map.gemMine.y * TILE;
    g.fillStyle(0x2a2f45, 1);
    g.fillCircle(mx, my, TILE * 1.05);
    g.lineStyle(6, 0x4b5275, 1);
    g.strokeCircle(mx, my, TILE * 1.05);
    g.fillStyle(0x151827, 1);
    g.fillCircle(mx, my, TILE * 0.62);
    const crystal = (cx: number, cy: number, s: number, c: number) => {
      g.fillStyle(c, 1);
      g.fillTriangle(cx, cy - s, cx + s * 0.55, cy, cx - s * 0.55, cy);
      g.fillStyle(0xffffff, 0.35);
      g.fillTriangle(cx, cy - s, cx + s * 0.2, cy - s * 0.3, cx - s * 0.1, cy - s * 0.2);
    };
    crystal(mx - TILE * 0.75, my + TILE * 0.55, 20, 0xb36bff);
    crystal(mx + TILE * 0.78, my - TILE * 0.45, 18, 0xd28bff);
    crystal(mx + TILE * 0.6, my + TILE * 0.72, 14, 0x9c5cf0);
    // Arbustos: base oscura + hojas.
    for (let ty = 0; ty < height; ty++) {
      for (let tx = 0; tx < width; tx++) {
        if (this.tile(tx, ty) !== Tile.Bush) continue;
        const x = tx * TILE;
        const y = ty * TILE;
        g.fillStyle(BUSH_DARK, 1);
        g.fillRoundedRect(x + 2, y + 2, TILE - 4, TILE - 4, 14);
        // Rellena las uniones con vecinos para que se vean continuos.
        if (this.tile(tx + 1, ty) === Tile.Bush) g.fillRect(x + TILE - 16, y + 2, 32, TILE - 4);
        if (this.tile(tx, ty + 1) === Tile.Bush) g.fillRect(x + 2, y + TILE - 16, TILE - 4, 32);
      }
    }
    for (let ty = 0; ty < height; ty++) {
      for (let tx = 0; tx < width; tx++) {
        if (this.tile(tx, ty) !== Tile.Bush) continue;
        const x = tx * TILE;
        const y = ty * TILE;
        const hsh = ((tx * 92837111) ^ (ty * 689287499)) >>> 0;
        g.fillStyle(BUSH, 1);
        g.fillCircle(x + 18, y + 20, 15);
        g.fillCircle(x + 44, y + 18, 14);
        g.fillCircle(x + 30, y + 40, 17);
        g.fillCircle(x + 50, y + 46, 12);
        g.fillCircle(x + 14, y + 48, 11);
        g.fillStyle(BUSH_LIGHT, 0.9);
        g.fillCircle(x + 14 + (hsh % 8), y + 14, 5);
        g.fillCircle(x + 40, y + 12 + ((hsh >> 4) % 6), 4);
        g.fillCircle(x + 26 + ((hsh >> 8) % 8), y + 34, 5);
        g.fillCircle(x + 48, y + 40, 4);
      }
    }
  }

  private drawWalls(g: Phaser.GameObjects.Graphics): void {
    g.clear();
    const { width, height } = this.map;
    const h = WALL_H * TILE;
    for (let ty = 0; ty < height; ty++) {
      for (let tx = 0; tx < width; tx++) {
        const t = this.tile(tx, ty);
        if (t !== Tile.Wall && t !== Tile.Box) continue;
        const x = tx * TILE;
        const y = ty * TILE;
        const isBox = t === Tile.Box;
        const below = this.tile(tx, ty + 1);
        const belowSolid = below === Tile.Wall || below === Tile.Box;
        // Sombra en el suelo.
        if (!belowSolid) {
          g.fillStyle(0x000000, 0.22);
          g.fillRect(x + 4, y + TILE - 2, TILE - 4, 10);
        }
        // Cara frontal.
        g.fillStyle(isBox ? BOX_SIDE : WALL_SIDE, 1);
        g.fillRect(x, y + TILE - h, TILE, h);
        // Cara superior (elevada).
        g.fillStyle(isBox ? BOX_TOP : WALL_TOP, 1);
        g.fillRect(x, y - h, TILE, TILE);
        if (isBox) {
          g.lineStyle(4, BOX_PLANK, 1);
          g.strokeRect(x + 6, y - h + 6, TILE - 12, TILE - 12);
          g.lineBetween(x + 8, y - h + 8, x + TILE - 8, y - h + TILE - 8);
          g.lineBetween(x + TILE - 8, y - h + 8, x + 8, y - h + TILE - 8);
          g.fillStyle(BOX_EDGE, 1);
          g.fillRect(x, y - h, TILE, 4);
        } else {
          // Bordes iluminados donde no hay otro muro.
          g.fillStyle(WALL_EDGE, 1);
          const up = this.tile(tx, ty - 1);
          if (up !== Tile.Wall) g.fillRect(x, y - h, TILE, 5);
          const left = this.tile(tx - 1, ty);
          if (left !== Tile.Wall) g.fillRect(x, y - h, 4, TILE);
          g.fillStyle(0x5a5478, 1);
          const hsh = ((tx * 31) ^ (ty * 17)) & 3;
          g.fillRect(x + 12 + hsh * 6, y - h + 18, 16, 6);
          g.fillRect(x + 30 - hsh * 3, y - h + 38, 20, 6);
        }
      }
    }
  }

  destroy(): void {
    this.staticLayer.destroy();
    this.wallLayer.destroy();
  }
}
