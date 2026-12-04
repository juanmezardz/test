import Phaser from 'phaser';
import type { HeroDef } from '../../sim/defs';
import type { HeroState } from '../../sim/types';
import { darken, lighten, SELF_COLOR, TEAM_COLORS, TILE, UI_FONT } from '../config';

const HP_W = 80;
const HP_H = 14;

/**
 * Representación visual de un héroe: círculo de color con su inicial,
 * indicador de hacia dónde mira, barra de vida, nombre y (para el jugador)
 * la munición en 3 segmentos.
 */
export class HeroView {
  readonly body: Phaser.GameObjects.Container;
  readonly ui: Phaser.GameObjects.Container;
  private base: Phaser.GameObjects.Graphics;
  private overlay: Phaser.GameObjects.Graphics;
  private facing: Phaser.GameObjects.Graphics;
  private bars: Phaser.GameObjects.Graphics;
  private hpText: Phaser.GameObjects.Text;
  private nameText: Phaser.GameObjects.Text;
  private letter: Phaser.GameObjects.Text;
  private gemText: Phaser.GameObjects.Text;
  private r: number;
  private flashUntil = 0;
  private lastHp = -1;
  private lastMaxHp = -1;
  private hpShown = 0;

  constructor(
    scene: Phaser.Scene,
    hero: HeroState,
    private def: HeroDef,
    private isLocal: boolean,
    private localTeam: number,
  ) {
    this.r = hero.radius * TILE;
    const r = this.r;
    const teamColor = TEAM_COLORS[hero.team];

    this.base = scene.add.graphics();
    // Sombra y anillo del equipo en el suelo.
    this.base.fillStyle(0x000000, 0.28);
    this.base.fillEllipse(0, r * 0.62, r * 2.3, r * 0.95);
    this.base.lineStyle(5, teamColor, 0.9);
    this.base.strokeEllipse(0, r * 0.55, r * 2.5, r * 1.15);
    if (isLocal) {
      this.base.lineStyle(3, 0xffffff, 0.55);
      this.base.strokeEllipse(0, r * 0.55, r * 2.75, r * 1.32);
    }
    // Cuerpo.
    this.base.fillStyle(darken(def.color, 0.35), 1);
    this.base.fillCircle(0, 3, r);
    this.base.fillStyle(def.color, 1);
    this.base.fillCircle(0, 0, r);
    this.base.fillStyle(lighten(def.color, 0.45), 0.55);
    this.base.fillCircle(-r * 0.32, -r * 0.36, r * 0.34);
    this.base.lineStyle(4, teamColor, 1);
    this.base.strokeCircle(0, 0, r + 1);

    this.facing = scene.add.graphics();
    this.facing.fillStyle(0xffffff, 0.95);
    this.facing.fillTriangle(r + 15, 0, r + 3, -9, r + 3, 9);
    this.facing.lineStyle(2, darken(teamColor, 0.3), 1);
    this.facing.strokeTriangle(r + 15, 0, r + 3, -9, r + 3, 9);

    this.overlay = scene.add.graphics();

    this.letter = scene.add
      .text(0, 0, def.initial, {
        fontFamily: UI_FONT,
        fontSize: `${Math.round(r * 1.1)}px`,
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#1a1a2a',
        strokeThickness: 5,
      })
      .setOrigin(0.5, 0.52)
      .setResolution(2);

    this.body = scene.add.container(hero.x * TILE, hero.y * TILE, [this.base, this.facing, this.overlay, this.letter]);
    this.body.setDepth(10);

    this.bars = scene.add.graphics();
    this.hpText = scene.add
      .text(0, -r - 18, '', {
        fontFamily: UI_FONT,
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#000000',
        strokeThickness: 3,
      })
      .setOrigin(0.5, 0.5)
      .setResolution(2);
    this.nameText = scene.add
      .text(0, -r - 42, hero.name, {
        fontFamily: UI_FONT,
        fontSize: '14px',
        fontStyle: 'bold',
        color: isLocal ? '#c8ffc8' : hero.team === localTeam ? '#cfe4ff' : '#ffd0d0',
        stroke: '#000000',
        strokeThickness: 3,
      })
      .setOrigin(0.5, 0.5)
      .setResolution(2);
    this.gemText = scene.add
      .text(0, -r - 64, '', {
        fontFamily: UI_FONT,
        fontSize: '16px',
        fontStyle: 'bold',
        color: '#e7c6ff',
        stroke: '#2a0b45',
        strokeThickness: 4,
      })
      .setOrigin(0.5, 0.5)
      .setResolution(2);
    this.ui = scene.add.container(hero.x * TILE, hero.y * TILE, [this.bars, this.hpText, this.nameText, this.gemText]);
    this.ui.setDepth(30);
  }

  flash(now: number): void {
    this.flashUntil = now + 0.09;
  }

  /**
   * @param x,y posición interpolada en píxeles
   * @param visible si el equipo local puede verlo
   * @param now tiempo de render (s) para animaciones
   */
  update(h: HeroState, x: number, y: number, visible: boolean, now: number, simTime: number): void {
    const show = h.alive && visible;
    this.body.setVisible(show);
    this.ui.setVisible(show);
    if (!show) return;

    this.body.setPosition(x, y);
    this.ui.setPosition(x, y);
    this.facing.setRotation(h.facing);

    // Aliados/propio dentro de un arbusto: semitransparentes.
    const hidden = h.inBush && h.team === this.localTeam;
    this.body.setAlpha(hidden ? 0.55 : 1);

    // Overlay: destello al recibir daño y protección de aparición.
    const r = this.r;
    this.overlay.clear();
    if (now < this.flashUntil) {
      this.overlay.fillStyle(0xffffff, 0.75);
      this.overlay.fillCircle(0, 0, r);
    }
    if (h.spawnProtectedUntil > simTime) {
      this.overlay.lineStyle(3, 0xffffff, 0.5 + 0.3 * Math.sin(now * 12));
      this.overlay.strokeCircle(0, 0, r + 8);
    }
    this.drawStatuses(h, now, simTime);

    // Barra de vida (animada hacia el valor real).
    if (this.lastHp < 0) this.hpShown = h.hp;
    this.hpShown += (h.hp - this.hpShown) * 0.25;
    if (h.hp !== this.lastHp || h.maxHp !== this.lastMaxHp || Math.abs(this.hpShown - h.hp) > 1) {
      this.lastHp = h.hp;
      this.lastMaxHp = h.maxHp;
      this.drawBars(h);
    } else if (this.isLocal) {
      this.drawBars(h);
    }

    this.gemText.setText(h.gems > 0 ? `◆ ${h.gems}` : '');
  }

  /** Indicadores visuales de estados alterados. */
  private drawStatuses(h: HeroState, now: number, simTime: number): void {
    const g = this.overlay;
    const r = this.r;
    let slow = false;
    let stun = false;
    let root = false;
    let immune = false;
    let invuln = h.chain !== null;
    let dot = false;
    let haste = 0;
    for (const st of h.statuses) {
      if (st.until <= simTime) continue;
      if (st.type === 'slow') slow = true;
      else if (st.type === 'stun') stun = true;
      else if (st.type === 'root') root = true;
      else if (st.type === 'immune') immune = true;
      else if (st.type === 'invulnerable') invuln = true;
      else if (st.type === 'dot') dot = true;
      else if (st.type === 'haste') haste = Math.max(haste, st.stacks);
    }
    if (slow) {
      g.fillStyle(0x7fd4ff, 0.35);
      g.fillCircle(0, 0, r);
    }
    if (dot) {
      g.fillStyle(0x9be05a, 0.2 + 0.15 * Math.sin(now * 10));
      g.fillCircle(0, 0, r);
    }
    if (root) {
      g.lineStyle(5, 0xbff0ff, 0.9);
      g.strokeEllipse(0, r * 0.55, r * 2.6, r * 1.2);
      g.fillStyle(0xdff8ff, 0.95);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const bx = Math.cos(a) * r * 1.25;
        const by = r * 0.55 + Math.sin(a) * r * 0.58;
        g.fillTriangle(bx - 5, by, bx + 5, by, bx, by - 14);
      }
    }
    if (immune) {
      g.lineStyle(4, 0xffd166, 0.6 + 0.3 * Math.sin(now * 14));
      g.strokeCircle(0, 0, r + 6);
    }
    if (invuln) {
      g.lineStyle(4, 0xffffff, 0.5 + 0.4 * Math.sin(now * 30));
      g.strokeCircle(0, 0, r + 4);
    }
    if (haste > 0) {
      g.fillStyle(0xff8a2a, 0.9);
      for (let i = 0; i < haste; i++) {
        const a = Math.PI / 2 + (i - (haste - 1) / 2) * 0.45;
        g.fillCircle(Math.cos(a) * (r + 7), Math.sin(a) * (r + 7), 4);
      }
    }
    if (stun) {
      for (let i = 0; i < 3; i++) {
        const a = now * 5 + (i * Math.PI * 2) / 3;
        const sx = Math.cos(a) * r * 0.75;
        const sy = -r * 0.85 + Math.sin(a) * r * 0.25;
        g.fillStyle(0xffe066, 1);
        g.fillCircle(sx, sy, 6);
        g.fillStyle(0xffffff, 1);
        g.fillCircle(sx, sy, 2.5);
      }
    }
    if (h.channel) {
      const c = h.channel;
      const p = Math.max(0, Math.min(1, (simTime - c.startedAt) / Math.max(0.01, c.endsAt - c.startedAt)));
      g.lineStyle(5, 0x000000, 0.5);
      g.strokeCircle(0, 0, r + 9);
      g.lineStyle(5, c.def.color, 1);
      g.beginPath();
      g.arc(0, 0, r + 9, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2, false);
      g.strokePath();
    }
  }

  private drawBars(h: HeroState): void {
    const g = this.bars;
    const r = this.r;
    g.clear();
    const color = this.isLocal ? SELF_COLOR : h.team === this.localTeam ? 0x4aa8ff : 0xff5a5a;
    const bx = -HP_W / 2;
    const by = -r - 25;
    g.fillStyle(0x000000, 0.65);
    g.fillRoundedRect(bx - 2, by - 2, HP_W + 4, HP_H + 4, 5);
    const ratio = Math.max(0, h.hp / h.maxHp);
    const shown = Math.max(0, Math.min(1, this.hpShown / h.maxHp));
    if (shown > ratio) {
      g.fillStyle(0xffffff, 0.8);
      g.fillRoundedRect(bx, by, HP_W * shown, HP_H, 4);
    }
    g.fillStyle(color, 1);
    if (ratio > 0) g.fillRoundedRect(bx, by, Math.max(6, HP_W * ratio), HP_H, 4);
    g.fillStyle(0xffffff, 0.25);
    if (ratio > 0) g.fillRect(bx + 2, by + 2, Math.max(2, HP_W * ratio - 4), 3);
    this.hpText.setText(String(Math.max(0, Math.ceil(h.hp))));
    this.hpText.setY(by + HP_H / 2);

    if (this.isLocal) {
      // Munición: 3 segmentos debajo del héroe.
      const segW = 24;
      const gap = 4;
      const total = h.maxAmmo * segW + (h.maxAmmo - 1) * gap;
      const ay = r + 14;
      for (let i = 0; i < h.maxAmmo; i++) {
        const sx = -total / 2 + i * (segW + gap);
        g.fillStyle(0x000000, 0.6);
        g.fillRoundedRect(sx - 2, ay - 2, segW + 4, 11, 3);
        const fill = Math.max(0, Math.min(1, h.ammo - i));
        if (fill >= 1) {
          g.fillStyle(0xff9b26, 1);
          g.fillRoundedRect(sx, ay, segW, 7, 2);
        } else if (fill > 0) {
          g.fillStyle(0x8a5a2a, 1);
          g.fillRoundedRect(sx, ay, segW * fill, 7, 2);
        }
      }
    }
  }

  get heroDef(): HeroDef {
    return this.def;
  }

  destroy(): void {
    this.body.destroy();
    this.ui.destroy();
  }
}
