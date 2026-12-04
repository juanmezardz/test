import Phaser from 'phaser';
import { GEMS_TO_WIN } from '../../sim/constants';
import { getHeroDef } from '../../sim/heroDefs';
import type { HeroState, SimEvent } from '../../sim/types';
import { sfx } from '../audio/Sfx';
import { DPR, hex, TEAM_COLORS, UI_FONT } from '../config';
import type { Stick } from '../input/TouchInput';
import { button } from '../ui';
import type { GameScene } from './GameScene';

interface Button {
  x: number;
  y: number;
  r: number;
}

interface FeedLine {
  killer: Phaser.GameObjects.Text;
  victim: Phaser.GameObjects.Text;
  t: number;
  /** Murió sin asesino (o por su propio daño). */
  self: boolean;
}

const BLUE = TEAM_COLORS[0];
const RED = TEAM_COLORS[1];
const GEM = 0xb36bff;
const FEED_TIME = 5;

/**
 * HUD en pantalla (cámara propia sin zoom, por encima del mundo): marcador de
 * gemas y tiempo, cuenta regresiva, plantel de cada equipo, eliminaciones,
 * botones de súper (carga) y gadget (enfriamiento), pausa y carteles.
 */
export class HudScene extends Phaser.Scene {
  private gs!: GameScene;
  private u = 1;
  private gfx!: Phaser.GameObjects.Graphics;
  private overlay!: Phaser.GameObjects.Graphics;
  private helpBg!: Phaser.GameObjects.Graphics;
  private heroLabel!: Phaser.GameObjects.Text;
  private help!: Phaser.GameObjects.Text;
  private superLabel!: Phaser.GameObjects.Text;
  private superKey!: Phaser.GameObjects.Text;
  private gadgetLabel!: Phaser.GameObjects.Text;
  private gadgetKey!: Phaser.GameObjects.Text;
  private gadgetCd!: Phaser.GameObjects.Text;
  // Atrapagemas
  private blueGems!: Phaser.GameObjects.Text;
  private redGems!: Phaser.GameObjects.Text;
  private timer!: Phaser.GameObjects.Text;
  private countdown!: Phaser.GameObjects.Text;
  private roster: { h: HeroState; letter: Phaser.GameObjects.Text; info: Phaser.GameObjects.Text; x: number; y: number }[] = [];
  private feed: FeedLine[] = [];
  private center!: Phaser.GameObjects.Text;
  private centerSub!: Phaser.GameObjects.Text;
  private respawn!: Phaser.GameObjects.Text;
  private pauseIcon!: Phaser.GameObjects.Text;
  private pauseMenu?: Phaser.GameObjects.Container;
  /** Botón "Recargar" de la práctica (útil en celular, donde no hay tecla R). */
  private refillBtn?: Phaser.GameObjects.Container;
  /** El HUD está acomodado para controles táctiles. */
  private touchMode = false;
  private prevSuperReady = false;
  private lastCountdownSecs = -1;
  /** Momento (s) del último golpe recibido por el héroe local. */
  private hurtAt = -99;
  /** Textos con su tamaño base (px CSS) para reescalarlos en layout(). */
  private sized: [Phaser.GameObjects.Text, number][] = [];
  private superBtn: Button = { x: 0, y: 0, r: 0 };
  private gadgetBtn: Button = { x: 0, y: 0, r: 0 };
  private pauseBtn: Button = { x: 0, y: 0, r: 0 };
  private board = { x: 0, y: 0, w: 0, h: 0 };
  /** Borde superior del cartel de cuenta regresiva y de la lista de bajas. */
  private countdownY = 0;
  private feedY = 0;
  /** La ayuda de teclado cabe sin tapar los botones. */
  private hintFits = true;
  private gemMode = false;
  private startTime = 0;
  private lastTimer = '';

  constructor() {
    super('HudScene');
  }

  create(): void {
    this.gs = this.scene.get('GameScene') as unknown as GameScene;
    this.gemMode = this.gs.world.mode.kind === 'gemGrab';
    this.sized = [];
    this.roster = [];
    this.feed = [];
    this.pauseMenu = undefined;
    this.refillBtn = undefined;
    this.lastTimer = '';
    this.lastCountdownSecs = -1;
    this.hurtAt = -99;
    this.prevSuperReady = this.gs.localHero.superCharge >= 1;
    this.startTime = this.game.loop.time / 1000;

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

    // Marcador y plantel (Atrapagemas).
    this.blueGems = txt(30, hex(0xd7e8ff)).setOrigin(0.5, 0.5);
    this.redGems = txt(30, hex(0xffd9d9)).setOrigin(0.5, 0.5);
    this.timer = txt(22).setOrigin(0.5, 0.5);
    this.countdown = txt(20).setOrigin(0.5, 0.5);
    for (const h of this.gs.world.heroes) {
      if (h.isDummy) continue;
      const def = getHeroDef(h.defId);
      const letter = txt(15).setOrigin(0.5, 0.52).setText(def.initial);
      const info = txt(12, '#ffffff').setOrigin(0.5, 0.5);
      this.roster.push({ h, letter, info, x: 0, y: 0 });
    }
    for (let i = 0; i < 4; i++) {
      const killer = txt(15).setOrigin(1, 0.5);
      const victim = txt(15).setOrigin(1, 0.5);
      this.feed.push({ killer, victim, t: -99, self: false });
    }

    this.overlay = this.add.graphics();
    this.respawn = txt(30).setOrigin(0.5, 0.5);
    this.center = txt(64).setOrigin(0.5, 0.5);
    this.centerSub = txt(20, '#e8ecff').setOrigin(0.5, 0.5);
    this.pauseIcon = txt(18).setOrigin(0.5, 0.5).setText('II');

    const def = getHeroDef(this.gs.localHero.defId);
    this.heroLabel.setText(`${def.name} · ${def.role}`);
    this.superLabel.setText(def.super.name);
    this.gadgetLabel.setText(def.gadget.name);
    this.superKey.setText('Espacio / Click der.');
    this.gadgetKey.setText('E');
    if (this.gs.settings.mode === 'training') {
      this.input.keyboard?.on('keydown-H', () => {
        this.help.setVisible(!this.help.visible);
        this.helpBg.setVisible(this.help.visible);
      });
    }

    // Los clicks sobre el HUD no deben disparar en el mundo.
    this.gs.desktop.blockPointer = (x, y) => this.isOverUi(x, y);
    this.gs.touch.blockPointer = (x, y) => this.blocksTouch(x, y);
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      const b = this.pauseBtn;
      if ((p.x - b.x) ** 2 + (p.y - b.y) ** 2 <= (b.r + 8 * this.u) ** 2) this.gs.setPaused(!this.gs.paused);
    });

    this.gs.events.on('simEvents', this.onSimEvents, this);
    this.layout();
    this.scale.on('resize', this.layout, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.layout, this);
      this.gs.events.off('simEvents', this.onSimEvents, this);
    });
  }

  /** Toques que no van a los joysticks: botón de pausa, o partida detenida. */
  private blocksTouch(x: number, y: number): boolean {
    if (this.gs.paused || this.gs.endedAt >= 0) return true;
    const b = this.pauseBtn;
    return (x - b.x) ** 2 + (y - b.y) ** 2 <= (b.r + 10 * this.u) ** 2;
  }

  /** Textos de ayuda según el modo y el tipo de control. */
  private updateHelpText(): void {
    if (this.gs.settings.mode === 'training') {
      if (this.touchMode) {
        this.help.setText([
          'PRÁCTICA — Joystick izquierdo: moverte',
          'Joystick derecho: toca para auto-apuntar o arrastra, apunta y suelta',
          'Súper y gadget funcionan igual · Recargar: súper y gadget al instante',
        ]);
      } else {
        const heroes = (this.registry.get('heroList') as string[]) ?? [];
        const list = heroes.map((id, i) => `${i + 1} ${getHeroDef(id).name}`).join('   ');
        this.help.setText([
          'PRÁCTICA — WASD mover · Mouse apuntar · Click básico',
          'Espacio/Click der. súper · E gadget (mantén para apuntar, suelta para lanzar)',
          `R recargar súper y gadget · H ocultar ayuda · M sonido · Esc pausa · Héroe: ${list}`,
        ]);
      }
    } else {
      this.help.setText(this.touchMode ? '' : 'WASD mover · Click básico · Espacio súper · E gadget · M sonido · Esc pausa');
    }
  }

  /** Menú de pausa (se rehace al cambiar el tamaño o el sonido). */
  private buildPauseMenu(): void {
    const visible = this.pauseMenu?.visible ?? false;
    this.pauseMenu?.destroy();
    const w = this.scale.width;
    const h = this.scale.height;
    const u = this.u;
    const c = this.add.container(0, 0).setVisible(visible);
    const bw = 300 * u;
    const bh = 58 * u;
    const y0 = h * 0.5;
    const gap = 72 * u;
    button(this, c, w / 2, y0, bw, bh, 'Continuar', 0x22a447, u, () => this.gs.setPaused(false), 22);
    button(this, c, w / 2, y0 + gap, bw, bh, sfx.muted ? 'Sonido: NO' : 'Sonido: SÍ', 0x3b5bdb, u, () => {
      sfx.toggleMuted();
      this.buildPauseMenu();
    }, 22);
    button(this, c, w / 2, y0 + gap * 2, bw, bh, 'Salir al menú', 0x8a2f3a, u, () => this.gs.quitToMenu(), 22);
    this.pauseMenu = c;
  }

  /** Botón de recarga de la práctica (arriba a la derecha, junto a la pausa). */
  private buildRefillButton(): void {
    this.refillBtn?.destroy();
    this.refillBtn = undefined;
    if (this.gs.settings.mode !== 'training') return;
    const u = this.u;
    const c = this.add.container(0, 0);
    button(this, c, this.pauseBtn.x - this.pauseBtn.r - 78 * u, this.pauseBtn.y, 130 * u, 40 * u, this.touchMode ? 'Recargar' : 'Recargar (R)', 0x7c5cff, u, () => this.gs.refillAbilities(), 16);
    this.refillBtn = c;
  }

  /** ¿La posición (px de pantalla) está sobre un control del HUD? */
  isOverUi(x: number, y: number): boolean {
    if (this.gs.paused || this.gs.endedAt >= 0) return true;
    const inside = (b: Button, pad: number) => (x - b.x) ** 2 + (y - b.y) ** 2 <= (b.r + pad) ** 2;
    return inside(this.pauseBtn, 8 * this.u) || inside(this.superBtn, 4 * this.u) || inside(this.gadgetBtn, 4 * this.u);
  }

  private onSimEvents(events: readonly SimEvent[]): void {
    for (const e of events) {
      if (e.t === 'damage' && e.id === this.gs.localId && !e.dot && e.amount > 0) this.hurtAt = this.game.loop.time / 1000;
      if (e.t !== 'death') continue;
      const victim = this.gs.world.heroes.find((h) => h.id === e.id);
      if (!victim || victim.isDummy) continue;
      const killer = this.gs.world.heroes.find((h) => h.id === e.killer);
      // La línea más vieja se reutiliza arriba de todo.
      const line = this.feed.pop()!;
      this.feed.unshift(line);
      line.t = this.game.loop.time / 1000;
      const name = (h: HeroState) => (h.id === this.gs.localId ? 'Tú' : getHeroDef(h.defId).name);
      const color = (h: HeroState) => hex(h.team === this.gs.localHero.team ? 0x8fc2ff : 0xff9a9a);
      line.self = !killer || killer === victim;
      if (line.self) line.killer.setText('');
      else line.killer.setText(name(killer!)).setColor(color(killer!));
      line.victim.setText(name(victim)).setColor(color(victim));
    }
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
    const narrow = w / u < 980;
    this.heroLabel.setPosition(16 * u, 12 * u).setVisible(!(this.gemMode && narrow));
    this.help.setLineSpacing(4 * u);
    if (this.gemMode) this.help.setPosition(16 * u, h - 30 * u).setFontSize(13 * u);
    else this.help.setPosition(16 * u, 48 * u);

    const touch = this.gs.touch;
    touch.layout(w, h, u);
    this.touchMode = touch.enabled;
    if (this.touchMode) {
      const st = touch.sticks;
      this.superBtn = { x: st.super.homeX, y: st.super.homeY, r: st.super.radius };
      this.gadgetBtn = { x: st.gadget.homeX, y: st.gadget.homeY, r: st.gadget.radius };
    } else {
      this.superBtn = { x: w - 120 * u, y: h - 110 * u, r: 52 * u };
      this.gadgetBtn = { x: w - 250 * u, y: h - 80 * u, r: 36 * u };
    }
    for (const t of [this.superLabel, this.superKey, this.gadgetLabel, this.gadgetKey]) t.setVisible(!this.touchMode);
    this.pauseBtn = { x: w - 34 * u, y: 32 * u, r: 20 * u };
    this.updateHelpText();
    this.helpBg.clear();
    if (this.help.text && !this.gemMode) {
      const pad = 8 * u;
      this.helpBg.fillStyle(0x0b0e1a, 0.55);
      this.helpBg.fillRoundedRect(this.help.x - pad, this.help.y - pad, this.help.width + pad * 2, this.help.height + pad * 2, 8 * u);
    }
    this.superLabel.setPosition(this.superBtn.x, this.superBtn.y + this.superBtn.r + 6 * u);
    this.superKey.setPosition(this.superBtn.x, this.superBtn.y + this.superBtn.r + 24 * u);
    this.gadgetLabel.setPosition(this.gadgetBtn.x, this.gadgetBtn.y + this.gadgetBtn.r + 6 * u);
    this.gadgetKey.setPosition(this.gadgetBtn.x, this.gadgetBtn.y + this.gadgetBtn.r + 23 * u);
    this.gadgetCd.setPosition(this.gadgetBtn.x, this.gadgetBtn.y);
    this.pauseIcon.setPosition(this.pauseBtn.x, this.pauseBtn.y);

    // Marcador: [◆ azul] [tiempo] [rojo ◆] centrado arriba.
    const bw = 290 * u;
    const bh = 66 * u;
    const top = 8 * u;
    this.board = { x: w / 2 - bw / 2, y: top, w: bw, h: bh };
    this.blueGems.setPosition(w / 2 - 88 * u, top + 27 * u);
    this.redGems.setPosition(w / 2 + 88 * u, top + 27 * u);
    this.timer.setPosition(w / 2, top + 27 * u);
    // Plantel: azules a la izquierda del marcador y rojos a la derecha; en
    // pantallas angostas (celular vertical) van debajo de cada mitad.
    const stack = w < 664 * u;
    const blue = this.roster.filter((r) => r.h.team === 0);
    const red = this.roster.filter((r) => r.h.team === 1);
    blue.forEach((r, i) => {
      r.x = stack ? w / 2 - 62 * u - i * 40 * u : this.board.x - 26 * u - i * 40 * u;
      r.y = stack ? top + bh + 24 * u : top + 27 * u;
    });
    red.forEach((r, i) => {
      r.x = stack ? w / 2 + 62 * u + i * 40 * u : this.board.x + bw + 26 * u + i * 40 * u;
      r.y = stack ? top + bh + 24 * u : top + 27 * u;
    });
    this.countdownY = stack ? top + bh + 64 * u : top + bh + 6 * u;
    this.countdown.setPosition(w / 2, this.countdownY + 20 * u);
    this.feedY = stack ? this.countdownY + 66 * u : 76 * u;
    this.hintFits = 16 * u + this.help.width < this.gadgetBtn.x - this.gadgetBtn.r - 70 * u;
    for (const r of this.roster) {
      r.letter.setPosition(r.x, r.y);
      r.info.setPosition(r.x, r.y + 27 * u);
    }
    this.respawn.setPosition(w / 2, h * 0.42);
    this.center.setPosition(w / 2, h * 0.4);
    this.centerSub.setPosition(w / 2, h * 0.4 + 58 * u);
    this.buildPauseMenu();
    this.buildRefillButton();
  }

  update(time: number): void {
    const hero = this.gs.localHero;
    if (!hero) return;
    const now = time / 1000;
    if (this.gs.touch.enabled !== this.touchMode) this.layout();
    const g = this.gfx;
    g.clear();
    // Aviso sonoro cuando el súper queda cargado.
    const superReady = hero.superCharge >= 1;
    if (superReady && !this.prevSuperReady && hero.alive) sfx.play('superReady', 0.7);
    this.prevSuperReady = superReady;
    if (this.touchMode) this.drawTouchControls(g, hero);
    this.drawSuper(g, hero, now);
    this.drawGadget(g, hero);
    if (this.touchMode) {
      const st = this.gs.touch.sticks;
      this.drawKnob(g, st.super, 0xffd23f);
      this.drawKnob(g, st.gadget, 0x7ee0ff);
    }
    this.drawPauseButton(g);
    if (this.gemMode) {
      this.drawScoreboard(g, now);
      this.drawRoster(g);
      this.drawFeed(g, now);
      this.help.setVisible(this.hintFits).setAlpha(Math.max(0, Math.min(0.8, 20 - (now - this.startTime))));
    } else {
      for (const r of this.roster) {
        r.letter.setVisible(false);
        r.info.setVisible(false);
      }
      for (const t of [this.blueGems, this.redGems, this.timer, this.countdown]) t.setVisible(false);
      for (const f of this.feed) {
        f.killer.setVisible(false);
        f.victim.setVisible(false);
      }
    }
    this.drawOverlay(hero, now);
  }

  private drawPauseButton(g: Phaser.GameObjects.Graphics): void {
    const { x, y, r } = this.pauseBtn;
    g.fillStyle(0x10131f, 0.7);
    g.fillCircle(x, y, r);
    g.lineStyle(2.5 * this.u, 0xffffff, 0.7);
    g.strokeCircle(x, y, r);
  }

  private drawScoreboard(g: Phaser.GameObjects.Graphics, now: number): void {
    const u = this.u;
    const m = this.gs.world.mode;
    const { x, y, w, h } = this.board;
    const cx = x + w / 2;
    // Fondo: mitad azul, mitad roja y centro oscuro para el tiempo.
    g.fillStyle(0x0d1222, 0.82);
    g.fillRoundedRect(x - 3 * u, y - 3 * u, w + 6 * u, h + 6 * u, 14 * u);
    g.fillStyle(BLUE, 0.85);
    g.fillRoundedRect(x, y, w / 2 - 40 * u, h, { tl: 12 * u, bl: 12 * u, tr: 0, br: 0 });
    g.fillStyle(RED, 0.85);
    g.fillRoundedRect(cx + 40 * u, y, w / 2 - 40 * u, h, { tl: 0, bl: 0, tr: 12 * u, br: 12 * u });
    g.fillStyle(0x161b2e, 1);
    g.fillRect(cx - 40 * u, y, 80 * u, h);
    // Íconos de gema junto a los números.
    this.gemIcon(g, cx - 122 * u, y + 27 * u, 11 * u);
    this.gemIcon(g, cx + 122 * u, y + 27 * u, 11 * u);
    // 10 marcas por equipo (progreso hacia la meta).
    const pip = (px: number, py: number, filled: boolean, color: number) => {
      const s = 4.2 * u;
      const pts = [
        { x: px, y: py - s },
        { x: px + s * 0.8, y: py },
        { x: px, y: py + s },
        { x: px - s * 0.8, y: py },
      ];
      g.fillStyle(filled ? 0xf3e8ff : 0x000000, filled ? 1 : 0.35);
      g.fillPoints(pts, true);
      if (filled) {
        g.lineStyle(1.2 * u, color, 1);
        g.strokePoints(pts, true);
      }
    };
    for (let i = 0; i < GEMS_TO_WIN; i++) {
      pip(cx - 50 * u - i * 9.2 * u, y + h - 10 * u, m.teamGems[0] > i, BLUE);
      pip(cx + 50 * u + i * 9.2 * u, y + h - 10 * u, m.teamGems[1] > i, RED);
    }
    this.blueGems.setVisible(true).setText(String(m.teamGems[0]));
    this.redGems.setVisible(true).setText(String(m.teamGems[1]));
    // Tiempo (o "EXTRA" si se acabó con una cuenta regresiva en curso).
    const left = Math.ceil(m.timeLeft);
    const label = m.timeLeft <= 0 && !m.ended ? 'EXTRA' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    if (label !== this.lastTimer) {
      this.lastTimer = label;
      this.timer.setText(label);
    }
    this.timer.setVisible(true).setColor(left <= 10 && !m.ended ? '#ff8a8a' : '#ffffff');

    // Cuenta regresiva.
    if (m.countdownTeam !== -1 && !m.ended) {
      const secs = Math.max(0, Math.ceil(m.countdownEndsAt - this.gs.world.time));
      const ours = m.countdownTeam === this.gs.localHero.team;
      if (secs !== this.lastCountdownSecs) {
        if (secs > 0 && secs <= 5 && this.lastCountdownSecs !== -1) sfx.play('tick', 0.7, 0, ours ? 1.25 : 0.85);
        this.lastCountdownSecs = secs;
      }
      const pulse = 0.5 + 0.5 * Math.sin(now * 8);
      const bw = 330 * u;
      const bh = 40 * u;
      const by = this.countdownY;
      g.fillStyle(0x0d1222, 0.85);
      g.fillRoundedRect(cx - bw / 2 - 3 * u, by - 3 * u, bw + 6 * u, bh + 6 * u, 12 * u);
      g.fillStyle(TEAM_COLORS[m.countdownTeam], 0.75 + 0.25 * pulse);
      g.fillRoundedRect(cx - bw / 2, by, bw, bh, 10 * u);
      this.countdown.setVisible(true).setText(ours ? `¡Tu equipo gana en ${secs}!` : `¡El rival gana en ${secs}!`);
    } else {
      this.countdown.setVisible(false);
      this.lastCountdownSecs = -1;
    }
  }

  private gemIcon(g: Phaser.GameObjects.Graphics, x: number, y: number, s: number): void {
    g.fillStyle(0x3b0764, 1);
    g.fillPoints([{ x, y: y - s - 2 }, { x: x + s * 0.8 + 2, y }, { x, y: y + s + 2 }, { x: x - s * 0.8 - 2, y }], true);
    g.fillStyle(GEM, 1);
    g.fillPoints([{ x, y: y - s }, { x: x + s * 0.8, y }, { x, y: y + s }, { x: x - s * 0.8, y }], true);
    g.fillStyle(0xf3e8ff, 0.9);
    g.fillTriangle(x, y - s, x - s * 0.8, y, x - s * 0.2, y - s * 0.1);
  }

  private drawRoster(g: Phaser.GameObjects.Graphics): void {
    const u = this.u;
    const now = this.gs.world.time;
    for (const r of this.roster) {
      const h = r.h;
      const def = getHeroDef(h.defId);
      const rad = 15 * u;
      g.fillStyle(0x0d1222, 0.8);
      g.fillCircle(r.x, r.y, rad + 4 * u);
      g.fillStyle(h.alive ? def.color : 0x3a3f52, 1);
      g.fillCircle(r.x, r.y, rad);
      g.lineStyle(3 * u, TEAM_COLORS[h.team], 1);
      g.strokeCircle(r.x, r.y, rad + 1.5 * u);
      if (h.id === this.gs.localId) {
        g.lineStyle(2 * u, 0xffffff, 0.9);
        g.strokeCircle(r.x, r.y, rad + 5 * u);
      }
      r.letter.setVisible(true).setAlpha(h.alive ? 1 : 0.45);
      if (!h.alive) {
        r.info.setVisible(true).setColor('#ffffff').setText(String(Math.max(1, Math.ceil(h.respawnAt - now))));
      } else if (h.gems > 0) {
        r.info.setVisible(true).setColor(hex(0xe9d5ff)).setText(`◆${h.gems}`);
      } else r.info.setVisible(false);
    }
  }

  private drawFeed(g: Phaser.GameObjects.Graphics, now: number): void {
    const u = this.u;
    const right = this.scale.width - 16 * u;
    let row = 0;
    for (const f of this.feed) {
      const age = now - f.t;
      const show = age < FEED_TIME;
      f.killer.setVisible(show && !f.self);
      f.victim.setVisible(show);
      if (!show) continue;
      const alpha = age > FEED_TIME - 0.6 ? (FEED_TIME - age) / 0.6 : 1;
      const y = this.feedY + row * 32 * u;
      f.victim.setPosition(right, y).setAlpha(alpha);
      const ix = right - f.victim.width - 18 * u;
      const startX = f.self ? ix - 12 * u : ix - 16 * u - f.killer.width;
      g.fillStyle(0x0d1222, 0.6 * alpha);
      g.fillRoundedRect(startX - 8 * u, y - 13 * u, right - startX + 16 * u, 26 * u, 8 * u);
      // Ícono: dos espadas cruzadas.
      g.lineStyle(3 * u, 0xe5e7eb, alpha);
      g.lineBetween(ix - 8 * u, y - 8 * u, ix + 8 * u, y + 8 * u);
      g.lineBetween(ix + 8 * u, y - 8 * u, ix - 8 * u, y + 8 * u);
      g.lineStyle(3 * u, 0xfbbf24, alpha);
      g.lineBetween(ix - 9 * u, y + 3 * u, ix - 3 * u, y + 9 * u);
      g.lineBetween(ix + 9 * u, y + 3 * u, ix + 3 * u, y + 9 * u);
      f.killer.setPosition(ix - 14 * u, y).setAlpha(alpha);
      row++;
    }
  }

  private drawOverlay(hero: HeroState, now: number): void {
    const o = this.overlay;
    o.clear();
    const w = this.scale.width;
    const h = this.scale.height;
    const gs = this.gs;
    const m = gs.world.mode;

    // Borde rojo: golpe recibido y vida baja.
    const ratio = hero.hp / Math.max(1, hero.maxHp);
    if (hero.alive && ratio < 0.35 && gs.endedAt < 0) {
      const pulse = 0.5 + 0.5 * Math.sin(now * (ratio < 0.2 ? 9 : 5));
      this.edgeGlow(o, w, h, 0xff1a1a, ((0.35 - ratio) / 0.35) * (0.45 + 0.35 * pulse));
    }
    const hurt = now - this.hurtAt;
    if (hurt < 0.3 && hero.alive) this.edgeGlow(o, w, h, 0xff0000, 0.6 * (1 - hurt / 0.3));

    // Reaparición.
    if (!hero.alive && gs.endedAt < 0) {
      o.fillStyle(0x000000, 0.35);
      o.fillRect(0, 0, w, h);
      this.respawn.setVisible(true).setText(`Reapareces en ${Math.max(1, Math.ceil(hero.respawnAt - gs.world.time))}`);
    } else this.respawn.setVisible(false);

    // Carteles grandes: inicio, pausa y fin.
    let title = '';
    let sub = '';
    let color = '#ffffff';
    let alpha = 1;
    let scale = 1;
    if (gs.endedAt >= 0) {
      const won = m.winner === hero.team;
      const draw = m.winner === -1;
      title = draw ? 'EMPATE' : won ? '¡VICTORIA!' : 'DERROTA';
      color = draw ? '#e5e7eb' : won ? '#ffd23f' : '#ff6b6b';
      sub = `Gemas  ${m.teamGems[hero.team]} – ${m.teamGems[1 - hero.team]}`;
      const k = Math.min(1, (now - gs.endedAt) / 0.4);
      o.fillStyle(0x000000, 0.45 * k);
      o.fillRect(0, 0, w, h);
      scale = 0.6 + 0.4 * k;
    } else if (gs.paused) {
      title = 'PAUSA';
      o.fillStyle(0x000000, 0.55);
      o.fillRect(0, 0, w, h);
    } else if (this.gemMode && now - this.startTime < 3.5) {
      const t = now - this.startTime;
      title = '¡ATRAPAGEMAS!';
      sub = `Junta ${GEMS_TO_WIN} gemas y defiéndelas 15 segundos`;
      color = '#e9d5ff';
      alpha = t > 2.8 ? (3.5 - t) / 0.7 : 1;
    }
    this.center
      .setVisible(title !== '')
      .setText(title)
      .setColor(color)
      .setAlpha(alpha)
      .setScale(scale)
      .setY(gs.paused ? h * 0.34 : h * 0.4);
    this.centerSub.setVisible(sub !== '').setText(sub).setAlpha(alpha);
    this.pauseMenu?.setVisible(gs.paused);
    this.refillBtn?.setVisible(!gs.paused);
  }

  /** Brillo en los bordes de la pantalla (capas que se desvanecen hacia adentro). */
  private edgeGlow(g: Phaser.GameObjects.Graphics, w: number, h: number, color: number, alpha: number): void {
    const layers = 7;
    const t = 12 * this.u;
    for (let i = 0; i < layers; i++) {
      const a = alpha * 0.5 * (1 - i / layers);
      if (a <= 0.005) continue;
      const o = i * t;
      g.fillStyle(color, a);
      g.fillRect(o, o, w - 2 * o, t);
      g.fillRect(o, h - o - t, w - 2 * o, t);
      g.fillRect(o, o + t, t, h - 2 * o - 2 * t);
      g.fillRect(w - o - t, o + t, t, h - 2 * o - 2 * t);
    }
  }

  /** Joystick de movimiento y de ataque básico (modo táctil). */
  private drawTouchControls(g: Phaser.GameObjects.Graphics, hero: HeroState): void {
    const u = this.u;
    const t = this.gs.touch;
    // Movimiento: tenue en reposo, marcado mientras se usa.
    const m = t.move;
    const moving = m.pointerId !== -1;
    g.fillStyle(0x000000, moving ? 0.28 : 0.12);
    g.fillCircle(m.baseX, m.baseY, m.radius);
    g.lineStyle(3 * u, 0xffffff, moving ? 0.5 : 0.2);
    g.strokeCircle(m.baseX, m.baseY, m.radius);
    g.fillStyle(0xffffff, moving ? 0.6 : 0.2);
    g.fillCircle(m.knobX, m.knobY, m.radius * 0.42);

    // Ataque básico con la munición alrededor.
    const b = t.sticks.basic;
    const active = b.pointerId !== -1;
    g.fillStyle(0x10131f, active ? 0.6 : 0.45);
    g.fillCircle(b.homeX, b.homeY, b.radius);
    const n = hero.maxAmmo;
    const gapA = 0.12;
    for (let i = 0; i < n; i++) {
      const a0 = -Math.PI / 2 + (i * Math.PI * 2) / n + gapA / 2;
      const a1 = a0 + (Math.PI * 2) / n - gapA;
      const fill = Math.max(0, Math.min(1, hero.ammo - i));
      g.lineStyle(7 * u, 0x000000, 0.45);
      g.beginPath();
      g.arc(b.homeX, b.homeY, b.radius + 7 * u, a0, a1, false);
      g.strokePath();
      if (fill > 0) {
        g.lineStyle(7 * u, fill >= 1 ? 0xffa53d : 0x9a6a3a, 1);
        g.beginPath();
        g.arc(b.homeX, b.homeY, b.radius + 7 * u, a0, a0 + (a1 - a0) * fill, false);
        g.strokePath();
      }
    }
    g.lineStyle(3 * u, 0xffffff, active ? 0.7 : 0.4);
    g.strokeCircle(b.homeX, b.homeY, b.radius);
    if (active) {
      this.drawKnob(g, b, 0xffffff);
    } else {
      // Mira.
      const r = b.radius * 0.32;
      g.lineStyle(3 * u, 0xffffff, 0.75);
      g.strokeCircle(b.homeX, b.homeY, r);
      g.lineBetween(b.homeX - r * 1.6, b.homeY, b.homeX - r * 0.6, b.homeY);
      g.lineBetween(b.homeX + r * 0.6, b.homeY, b.homeX + r * 1.6, b.homeY);
      g.lineBetween(b.homeX, b.homeY - r * 1.6, b.homeX, b.homeY - r * 0.6);
      g.lineBetween(b.homeX, b.homeY + r * 0.6, b.homeX, b.homeY + r * 1.6);
    }
  }

  /** Perilla de un joystick de habilidad mientras se arrastra. */
  private drawKnob(g: Phaser.GameObjects.Graphics, s: Stick, color: number): void {
    if (s.pointerId === -1) return;
    const u = this.u;
    g.lineStyle(3 * u, color, 0.5);
    g.strokeCircle(s.baseX, s.baseY, s.radius);
    g.fillStyle(color, 0.85);
    g.fillCircle(s.knobX, s.knobY, s.radius * 0.42);
    g.lineStyle(3 * u, 0xffffff, 0.9);
    g.strokeCircle(s.knobX, s.knobY, s.radius * 0.42);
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
