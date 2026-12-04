import Phaser from 'phaser';
import { effectiveReach } from '../../sim/abilities/common';
import type { HeroDef } from '../../sim/defs';
import { playableHeroes } from '../../sim/heroDefs';
import { sfx } from '../audio/Sfx';
import { darken, hex, lighten } from '../config';
import { isTouchDevice } from '../input/TouchInput';
import { button, drawBackground, makeText, uiScale } from '../ui';

const STORAGE_KEY = 'ancientBrawl.hero';

/** Pantalla de inicio: elegir héroe y modo (Atrapagemas o práctica). */
export class MenuScene extends Phaser.Scene {
  private heroes: HeroDef[] = [];
  private selected = 0;
  private root!: Phaser.GameObjects.Container;
  private cardGfx: Phaser.GameObjects.Graphics[] = [];
  private cardRects: { x: number; y: number; w: number; h: number }[] = [];
  private detail!: Phaser.GameObjects.Container;
  private detailArea = { x: 0, y: 0, w: 0, h: 0 };
  private u = 1;
  private resizeTimer?: Phaser.Time.TimerEvent;

  constructor() {
    super('MenuScene');
  }

  create(): void {
    this.heroes = playableHeroes();
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    this.selected = Math.max(0, this.heroes.findIndex((h) => h.id === saved));
    this.build();
    this.scale.on('resize', this.onResize, this);
    this.input.keyboard?.on('keydown', this.onKey, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      this.input.keyboard?.off('keydown', this.onKey, this);
    });
  }

  private onResize(): void {
    this.resizeTimer?.remove();
    this.resizeTimer = this.time.delayedCall(60, () => this.build());
  }

  private onKey(e: KeyboardEvent): void {
    const n = this.heroes.length;
    const cols = 3;
    if (e.key === 'ArrowRight' || e.key === 'd') this.select((this.selected + 1) % n);
    else if (e.key === 'ArrowLeft' || e.key === 'a') this.select((this.selected - 1 + n) % n);
    else if (e.key === 'ArrowDown' || e.key === 's') this.select((this.selected + cols) % n);
    else if (e.key === 'ArrowUp' || e.key === 'w') this.select((this.selected - cols + n) % n);
    else if (e.key === 'Enter' || e.key === ' ') this.start('gemGrab');
    else if (e.key === 'p' || e.key === 'P') this.start('training');
    else {
      const k = Number.parseInt(e.key, 10);
      if (k >= 1 && k <= n) this.select(k - 1);
    }
  }

  private start(mode: 'gemGrab' | 'training'): void {
    const hero = this.heroes[this.selected];
    try {
      localStorage.setItem(STORAGE_KEY, hero.id);
    } catch {
      // Sin almacenamiento (modo privado): no pasa nada.
    }
    this.scene.start('GameScene', { mode, heroId: hero.id });
  }

  private select(i: number): void {
    if (i === this.selected) return;
    sfx.play('click', 0.5);
    this.selected = i;
    this.drawCards();
    this.buildDetail();
  }

  /** Construye toda la pantalla (se rehace al cambiar el tamaño). */
  private build(): void {
    this.root?.destroy();
    this.root = this.add.container(0, 0);
    this.cardGfx = [];
    this.cardRects = [];
    const w = this.scale.width;
    const h = this.scale.height;
    const u = (this.u = uiScale(w, h));
    this.cameras.main.setSize(w, h);
    const landscape = w / h >= 1.15;

    const bg = this.add.graphics();
    drawBackground(bg, w, h, u);
    this.root.add(bg);

    // Título.
    const titleSize = landscape ? 56 : 44;
    const title = makeText(this, w / 2, 20 * u, 'ANCIENT BRAWL', titleSize * u, '#ffe08a').setOrigin(0.5, 0);
    title.setStroke('#3b1d00', 8 * u).setShadow(0, 4 * u, '#000000', 0, true, true);
    const sub = makeText(this, w / 2, 20 * u + titleSize * u * 1.3, 'Brawler 3v3 con héroes inspirados en Dota 2', 17 * u, '#cfd8ff', false).setOrigin(0.5, 0);
    this.root.add([title, sub]);
    let top = sub.y + sub.height + 18 * u;
    const touch = isTouchDevice();
    if (!landscape && touch) {
      const tip = makeText(this, w / 2, top - 8 * u, '↻ Gira el teléfono para jugar mejor', 14 * u, '#ffd23f', false).setOrigin(0.5, 0);
      this.root.add(tip);
      top += tip.height + 4 * u;
    }

    // Íconos: sonido (arriba a la derecha) y pantalla completa (arriba a la izquierda).
    const iconR = 22 * u;
    const iy = 18 * u + iconR;
    const sx = w - 18 * u - iconR;
    this.iconButton(sx, iy, iconR, (g) => this.drawSpeaker(g, sx, iy, iconR, sfx.muted), () => {
      sfx.toggleMuted();
      this.build();
    });
    if (this.scale.fullscreen.available) {
      const fx = 18 * u + iconR;
      this.iconButton(fx, iy, iconR, (g) => this.drawFullscreenIcon(g, fx, iy, iconR), () => this.toggleFullscreen());
    }

    // Áreas: tarjetas y detalle (lado a lado u apiladas).
    const margin = 28 * u;
    const btnH = 66 * u;
    const bottomH = btnH + 36 * u;
    let cards: { x: number; y: number; w: number; h: number };
    if (landscape) {
      const cw = Math.min(w * 0.55, 640 * u);
      cards = { x: margin, y: top, w: cw, h: h - top - bottomH };
      this.detailArea = { x: margin * 2 + cw, y: top, w: w - cw - margin * 3, h: h - top - bottomH };
    } else {
      const ch = Math.min((h - top - bottomH) * 0.45, 420 * u);
      cards = { x: margin, y: top, w: w - margin * 2, h: ch };
      this.detailArea = { x: margin, y: top + ch + 14 * u, w: w - margin * 2, h: h - top - ch - bottomH - 14 * u };
    }

    // Tarjetas de héroe (3 x 2).
    const cols = 3;
    const rows = Math.ceil(this.heroes.length / cols);
    const gap = 14 * u;
    const cardW = (cards.w - gap * (cols - 1)) / cols;
    const cardH = Math.min((cards.h - gap * (rows - 1)) / rows, cardW * 1.2);
    const gridH = cardH * rows + gap * (rows - 1);
    const y0 = cards.y + Math.max(0, (cards.h - gridH) / 2);
    this.heroes.forEach((hero, i) => {
      const cx = cards.x + (i % cols) * (cardW + gap);
      const cy = y0 + Math.floor(i / cols) * (cardH + gap);
      const rect = { x: cx, y: cy, w: cardW, h: cardH };
      this.cardRects.push(rect);
      const g = this.add.graphics();
      this.cardGfx.push(g);
      const r = Math.min(cardW, cardH) * 0.22;
      const letter = makeText(this, cx + cardW / 2, cy + cardH * 0.38, hero.initial, r * 1.1).setOrigin(0.5, 0.52);
      const name = makeText(this, cx + cardW / 2, cy + cardH * 0.72, hero.name, Math.min(19 * u, cardW / 8.5)).setOrigin(0.5, 0.5);
      const role = makeText(this, cx + cardW / 2, cy + cardH * 0.87, hero.role, Math.min(14 * u, cardW / 11), '#aab4d8', false).setOrigin(0.5, 0.5);
      const zone = this.add.zone(cx + cardW / 2, cy + cardH / 2, cardW, cardH).setInteractive({ useHandCursor: true });
      zone.on('pointerdown', () => this.select(i));
      this.root.add([g, letter, name, role, zone]);
    });
    this.drawCards();

    // Botones.
    const by = h - bottomH / 2 - 4 * u;
    if (landscape) {
      const bx = this.detailArea.x + this.detailArea.w / 2;
      button(this, this.root, bx + 70 * u, by, 300 * u, btnH, '¡JUGAR!  Atrapagemas 3v3', 0x22a447, u, () => this.start('gemGrab'), 23);
      button(this, this.root, bx - 170 * u, by, 160 * u, btnH * 0.85, 'Práctica', 0x3b5bdb, u, () => this.start('training'), 21);
      const hintText = touch ? 'Toca un héroe para ver sus habilidades' : '← → elegir · Enter jugar · P práctica · M sonido';
      const hint = makeText(this, cards.x + cards.w / 2, by, hintText, 15 * u, '#8c96bd', false).setOrigin(0.5, 0.5);
      this.root.add(hint);
    } else {
      const bw = Math.min(w - margin * 2, 460 * u);
      button(this, this.root, w / 2 + bw * 0.17, by, bw * 0.62, btnH, '¡JUGAR!', 0x22a447, u, () => this.start('gemGrab'), 26);
      button(this, this.root, w / 2 - bw * 0.33, by, bw * 0.32, btnH * 0.85, 'Práctica', 0x3b5bdb, u, () => this.start('training'), 20);
    }

    this.detail = this.add.container(0, 0);
    this.root.add(this.detail);
    this.buildDetail();
  }

  /** Botón redondo con un ícono dibujado. */
  private iconButton(x: number, y: number, r: number, draw: (g: Phaser.GameObjects.Graphics) => void, onClick: () => void): void {
    const u = this.u;
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.35);
    g.fillCircle(x, y + 3 * u, r);
    g.fillStyle(0x2a3354, 1);
    g.fillCircle(x, y, r);
    g.lineStyle(2 * u, 0x8c96bd, 1);
    g.strokeCircle(x, y, r);
    draw(g);
    const zone = this.add.zone(x, y, r * 2.3, r * 2.3).setInteractive({ useHandCursor: true });
    zone.on('pointerup', () => {
      sfx.play('click', 0.6);
      onClick();
    });
    this.root.add([g, zone]);
  }

  private drawSpeaker(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, muted: boolean): void {
    const u = this.u;
    const s = r * 0.5;
    const cx = x - s * 0.25;
    g.fillStyle(0xffffff, 1);
    g.fillRect(cx - s * 0.9, y - s * 0.35, s * 0.5, s * 0.7);
    g.fillPoints(
      [
        { x: cx - s * 0.45, y: y - s * 0.35 },
        { x: cx + s * 0.25, y: y - s * 0.95 },
        { x: cx + s * 0.25, y: y + s * 0.95 },
        { x: cx - s * 0.45, y: y + s * 0.35 },
      ],
      true,
    );
    if (muted) {
      g.lineStyle(3 * u, 0xff6b6b, 1);
      g.lineBetween(cx + s * 0.55, y - s * 0.45, cx + s * 1.25, y + s * 0.45);
      g.lineBetween(cx + s * 1.25, y - s * 0.45, cx + s * 0.55, y + s * 0.45);
    } else {
      g.lineStyle(2.5 * u, 0xffffff, 1);
      for (const rr of [0.6, 1.05]) {
        g.beginPath();
        g.arc(cx + s * 0.25, y, s * rr, -0.8, 0.8, false);
        g.strokePath();
      }
    }
  }

  private drawFullscreenIcon(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number): void {
    const s = r * 0.45;
    const l = s * 0.6;
    g.lineStyle(3 * this.u, 0xffffff, 1);
    for (const ax of [-1, 1]) {
      for (const ay of [-1, 1]) {
        const cx = x + ax * s;
        const cy = y + ay * s;
        g.lineBetween(cx, cy, cx - ax * l, cy);
        g.lineBetween(cx, cy, cx, cy - ay * l);
      }
    }
  }

  /** Pantalla completa (en celulares además intenta fijar la orientación horizontal). */
  private toggleFullscreen(): void {
    if (this.scale.isFullscreen) {
      this.scale.stopFullscreen();
      return;
    }
    this.scale.startFullscreen();
    const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    o?.lock?.('landscape').catch(() => {});
  }

  private drawCards(): void {
    const u = this.u;
    this.heroes.forEach((hero, i) => {
      const g = this.cardGfx[i];
      const { x, y, w, h } = this.cardRects[i];
      const sel = i === this.selected;
      g.clear();
      g.fillStyle(0x000000, 0.35);
      g.fillRoundedRect(x, y + 5 * u, w, h, 16 * u);
      g.fillStyle(sel ? darken(hero.color, 0.55) : 0x1b2238, 1);
      g.fillRoundedRect(x, y, w, h, 16 * u);
      if (sel) {
        g.lineStyle(5 * u, lighten(hero.color, 0.25), 1);
        g.strokeRoundedRect(x, y, w, h, 16 * u);
      } else {
        g.lineStyle(2 * u, 0x39436b, 1);
        g.strokeRoundedRect(x, y, w, h, 16 * u);
      }
      const r = Math.min(w, h) * 0.22;
      const cx = x + w / 2;
      const cy = y + h * 0.38;
      g.fillStyle(0x000000, 0.3);
      g.fillEllipse(cx, cy + r * 0.95, r * 2.1, r * 0.6);
      g.fillStyle(darken(hero.color, 0.35), 1);
      g.fillCircle(cx, cy + 3 * u, r);
      g.fillStyle(hero.color, 1);
      g.fillCircle(cx, cy, r);
      g.fillStyle(lighten(hero.color, 0.45), 0.55);
      g.fillCircle(cx - r * 0.32, cy - r * 0.36, r * 0.34);
      g.lineStyle(3 * u, sel ? 0xffffff : darken(hero.color, 0.5), 1);
      g.strokeCircle(cx, cy, r);
    });
  }

  /** Panel con la descripción, estadísticas y habilidades del héroe elegido. */
  private buildDetail(): void {
    this.detail.removeAll(true);
    const hero = this.heroes[this.selected];
    const u = this.u;
    const { x, y, w, h } = this.detailArea;
    const compact = h < 330 * u;
    const g = this.add.graphics();
    g.fillStyle(0x0d1222, 0.75);
    g.fillRoundedRect(x, y, w, h, 16 * u);
    g.lineStyle(2 * u, darken(hero.color, 0.2), 1);
    g.strokeRoundedRect(x, y, w, h, 16 * u);
    this.detail.add(g);

    const pad = 18 * u;
    let cy = y + pad;
    const name = makeText(this, x + pad, cy, hero.name, (compact ? 24 : 30) * u, hex(lighten(hero.color, 0.25))).setOrigin(0, 0);
    const role = makeText(this, x + w - pad, cy + 6 * u, hero.role.toUpperCase(), 15 * u, '#aab4d8').setOrigin(1, 0);
    this.detail.add([name, role]);
    cy += name.height + 4 * u;
    if (!compact) {
      const desc = makeText(this, x + pad, cy, hero.description, 15 * u, '#dfe5ff', false).setOrigin(0, 0);
      desc.setWordWrapWidth(w - pad * 2);
      this.detail.add(desc);
      cy += desc.height + 10 * u;
    }

    // Estadísticas comparables (relativas al mejor héroe en cada una).
    const max = (f: (h: HeroDef) => number) => Math.max(...this.heroes.map(f));
    const reach = effectiveReach(hero.basic);
    const stats: [string, number, string][] = [
      ['Vida', hero.hp / max((h) => h.hp), String(hero.hp)],
      ['Velocidad', hero.speed / max((h) => h.speed), hero.speed.toFixed(2)],
      ['Alcance', reach / max((h) => effectiveReach(h.basic)), `${reach.toFixed(1)} tiles`],
    ];
    const barX = x + pad + 92 * u;
    const barW = Math.max(60 * u, w - pad * 2 - 92 * u - 86 * u);
    for (const [label, ratio, value] of stats) {
      const t = makeText(this, x + pad, cy, label, 14 * u, '#c9d2f2').setOrigin(0, 0);
      const v = makeText(this, barX + barW + 10 * u, cy, value, 14 * u, '#ffffff').setOrigin(0, 0);
      g.fillStyle(0x000000, 0.5);
      g.fillRoundedRect(barX, cy + 3 * u, barW, 12 * u, 6 * u);
      g.fillStyle(hero.color, 1);
      g.fillRoundedRect(barX, cy + 3 * u, Math.max(12 * u, barW * ratio), 12 * u, 6 * u);
      this.detail.add([t, v]);
      cy += 22 * u;
    }
    cy += 8 * u;

    // Habilidades.
    const rows: [string, string, string, number][] = [
      ['BÁSICO', hero.basic.name, hero.basic.description ?? '', 0xffffff],
      ['SÚPER', hero.super.name, hero.super.description ?? '', 0xffd23f],
      ['GADGET', hero.gadget.name, hero.gadget.description ?? '', 0x7ee0ff],
      ['PASIVA', hero.passive.name, hero.passive.description, 0xb8f28a],
    ];
    const tagW = 74 * u;
    const startY = cy;
    // Intenta con descripción completa; si no cabe, letra más chica; si
    // tampoco, sólo los nombres.
    const tryRows = (full: boolean, size: number, gap: number): boolean => {
      let yy = startY;
      const objs: Phaser.GameObjects.Text[] = [];
      for (const [tag, abName, desc, color] of rows) {
        const tagT = makeText(this, x + pad, yy, tag, Math.min(12, size - 1) * u, hex(color)).setOrigin(0, 0);
        const txt = makeText(this, x + pad + tagW, yy - 1 * u, full ? `${abName}: ${desc}` : abName, size * u, '#eef1ff', false).setOrigin(0, 0);
        txt.setWordWrapWidth(w - pad * 2 - tagW);
        objs.push(tagT, txt);
        yy += Math.max(tagT.height, txt.height) + gap * u;
      }
      if (yy - gap * u > y + h - 8 * u) {
        for (const o of objs) o.destroy();
        return false;
      }
      this.detail.add(objs);
      return true;
    };
    if (!tryRows(true, 14, 7) && !tryRows(true, 12, 4)) tryRows(false, 14, 6);
  }
}
