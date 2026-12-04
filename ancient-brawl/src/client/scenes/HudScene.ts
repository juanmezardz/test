import Phaser from 'phaser';
import { getHeroDef } from '../../sim/heroDefs';
import type { HeroState } from '../../sim/types';
import { DPR, hex, UI_FONT } from '../config';
import type { GameScene } from './GameScene';

interface Button {
  x: number;
  y: number;
  r: number;
}

/**
 * HUD en pantalla (cámara propia sin zoom, por encima del mundo): datos del
 * héroe, botones de súper (carga) y gadget (enfriamiento) y ayuda.
 */
export class HudScene extends Phaser.Scene {
  private gs!: GameScene;
  private u = 1;
  private gfx!: Phaser.GameObjects.Graphics;
  private heroLabel!: Phaser.GameObjects.Text;
  private help!: Phaser.GameObjects.Text;
  private helpBg!: Phaser.GameObjects.Graphics;
  private superLabel!: Phaser.GameObjects.Text;
  private superKey!: Phaser.GameObjects.Text;
  private gadgetLabel!: Phaser.GameObjects.Text;
  private gadgetKey!: Phaser.GameObjects.Text;
  private gadgetCd!: Phaser.GameObjects.Text;
  /** Textos con su tamaño base (px CSS) para reescalarlos en layout(). */
  private sized: [Phaser.GameObjects.Text, number][] = [];
  private superBtn: Button = { x: 0, y: 0, r: 0 };
  private gadgetBtn: Button = { x: 0, y: 0, r: 0 };

  constructor() {
    super('HudScene');
  }

  create(): void {
    this.gs = this.scene.get('GameScene') as unknown as GameScene;
    this.helpBg = this.add.graphics();
    this.gfx = this.add.graphics();
    const txt = (size: number, color = '#ffffff') => {
      const t = this.add.text(0, 0, '', {
        fontFamily: UI_FONT,
        fontSize: `${size}px`,
        fontStyle: 'bold',
        color,
        stroke: '#000000',
        strokeThickness: Math.max(3, size * 0.22),
        align: 'center',
      });
      this.sized.push([t, size]);
      return t;
    };
    this.heroLabel = txt(22).setOrigin(0, 0);
    this.help = txt(14, '#dfe8ff').setOrigin(0, 0);
    this.help.setFontStyle('normal').setAlign('left');
    this.superLabel = txt(14).setOrigin(0.5, 0);
    this.superKey = txt(12, '#ffe9a8').setOrigin(0.5, 0);
    this.gadgetLabel = txt(13).setOrigin(0.5, 0);
    this.gadgetKey = txt(12, '#bfefff').setOrigin(0.5, 0);
    this.gadgetCd = txt(22).setOrigin(0.5, 0.5);

    const def = getHeroDef(this.gs.localHero.defId);
    this.heroLabel.setText(`${def.name} · ${def.role}`);
    this.superLabel.setText(def.super.name);
    this.gadgetLabel.setText(def.gadget.name);
    this.superKey.setText('Espacio / Click der.');
    this.gadgetKey.setText('E');
    if (this.gs.settings.mode === 'training') {
      const heroes = (this.registry.get('heroList') as string[]) ?? [];
      const list = heroes.map((id, i) => `${i + 1} ${getHeroDef(id).name}`).join('   ');
      this.help.setText([
        'PRÁCTICA — WASD mover · Mouse apuntar · Click básico',
        'Espacio/Click der. súper · E gadget (mantén para apuntar, suelta para lanzar)',
        `R recargar súper y gadget · H ocultar ayuda · Héroe: ${list}`,
      ]);
      this.input.keyboard?.on('keydown-H', () => {
        this.help.setVisible(!this.help.visible);
        this.helpBg.setVisible(this.help.visible);
      });
    }

    this.layout();
    this.scale.on('resize', this.layout, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.layout, this));
  }

  /** Recalcula posiciones según el tamaño de pantalla. */
  private layout(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    this.cameras.main.setSize(w, h);
    // Escala de UI: base 720 px en el lado corto (en píxeles CSS).
    this.u = Math.max(0.75, Math.min(1.6, Math.min(w, h) / DPR / 720)) * DPR;
    const u = this.u;
    for (const [t, size] of this.sized) {
      t.setFontSize(size * u);
      t.setStroke('#000000', Math.max(3, size * 0.22) * u);
    }
    this.heroLabel.setPosition(16 * u, 12 * u);
    this.help.setPosition(16 * u, 48 * u).setLineSpacing(4 * u);
    this.helpBg.clear();
    if (this.help.text) {
      const pad = 8 * u;
      this.helpBg.fillStyle(0x0b0e1a, 0.55);
      this.helpBg.fillRoundedRect(this.help.x - pad, this.help.y - pad, this.help.width + pad * 2, this.help.height + pad * 2, 8 * u);
    }
    this.superBtn = { x: w - 120 * u, y: h - 110 * u, r: 52 * u };
    this.gadgetBtn = { x: w - 250 * u, y: h - 80 * u, r: 36 * u };
    this.superLabel.setPosition(this.superBtn.x, this.superBtn.y + this.superBtn.r + 6 * u);
    this.superKey.setPosition(this.superBtn.x, this.superBtn.y + this.superBtn.r + 24 * u);
    this.gadgetLabel.setPosition(this.gadgetBtn.x, this.gadgetBtn.y + this.gadgetBtn.r + 6 * u);
    this.gadgetKey.setPosition(this.gadgetBtn.x, this.gadgetBtn.y + this.gadgetBtn.r + 23 * u);
    this.gadgetCd.setPosition(this.gadgetBtn.x, this.gadgetBtn.y);
  }

  update(time: number): void {
    const hero = this.gs.localHero;
    if (!hero) return;
    const g = this.gfx;
    g.clear();
    this.drawSuper(g, hero, time / 1000);
    this.drawGadget(g, hero);
  }

  private drawSuper(g: Phaser.GameObjects.Graphics, h: HeroState, now: number): void {
    const { x, y, r } = this.superBtn;
    const u = this.u;
    const ready = h.superCharge >= 1;
    const color = getHeroDef(h.defId).super.color;
    if (ready) {
      const pulse = 0.5 + 0.5 * Math.sin(now * 6);
      g.fillStyle(0xffd23f, 0.25 + 0.2 * pulse);
      g.fillCircle(x, y, r + 10 * u + pulse * 4 * u);
    }
    g.fillStyle(0x10131f, 0.78);
    g.fillCircle(x, y, r);
    // Carga radial.
    if (h.superCharge > 0) {
      g.fillStyle(ready ? 0xffd23f : 0xc9a227, ready ? 1 : 0.85);
      g.slice(x, y, r - 5 * u, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, h.superCharge), false);
      g.fillPath();
    }
    g.fillStyle(ready ? color : 0x2a2f45, 1);
    g.fillCircle(x, y, r * 0.58);
    g.lineStyle(4 * u, ready ? 0xffffff : 0x59607a, 1);
    g.strokeCircle(x, y, r);
    // Ícono: estrella simple.
    g.fillStyle(ready ? 0xffffff : 0x8a90a8, 1);
    const s = r * 0.32;
    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 === 0 ? s : s * 0.45;
      pts.push({ x: x + Math.cos(a) * rr, y: y + Math.sin(a) * rr });
    }
    g.fillPoints(pts, true);
    this.superLabel.setColor(ready ? '#ffe066' : '#c8cde0');
  }

  private drawGadget(g: Phaser.GameObjects.Graphics, h: HeroState): void {
    const { x, y, r } = this.gadgetBtn;
    const u = this.u;
    const def = getHeroDef(h.defId).gadget;
    const ready = h.gadgetCd <= 0;
    g.fillStyle(0x10131f, 0.78);
    g.fillCircle(x, y, r);
    g.fillStyle(ready ? def.color : 0x2a3a4a, 1);
    g.fillCircle(x, y, r - 5 * u);
    if (!ready) {
      const p = h.gadgetCd / def.cooldown;
      g.fillStyle(0x000000, 0.55);
      g.slice(x, y, r - 5 * u, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p, false);
      g.fillPath();
    }
    g.lineStyle(3 * u, ready ? 0xffffff : 0x59607a, 1);
    g.strokeCircle(x, y, r);
    this.gadgetCd.setText(ready ? '' : String(Math.ceil(h.gadgetCd)));
    this.gadgetLabel.setColor(ready ? hex(0xbff0ff) : '#9aa3bd');
  }
}
