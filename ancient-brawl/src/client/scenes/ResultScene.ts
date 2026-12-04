import Phaser from 'phaser';
import { getHeroDef } from '../../sim/heroDefs';
import { darken, DPR, hex, lighten, TEAM_COLORS } from '../config';
import { button, drawBackground, makeText, uiScale } from '../ui';
import type { MatchSummary } from './GameScene';

type PlayerRow = MatchSummary['players'][number];

/** Puntaje para elegir al MVP (sólo informativo). */
function mvpScore(p: PlayerRow): number {
  return p.kills * 2 + p.gems * 1.2 + p.damage / 1000 - p.deaths * 0.5;
}

function formatTime(s: number): string {
  const t = Math.max(0, Math.round(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

/** Pantalla de fin de partida: resultado, estadísticas y revancha. */
export class ResultScene extends Phaser.Scene {
  private summary!: MatchSummary;
  private root?: Phaser.GameObjects.Container;
  private resizeTimer?: Phaser.Time.TimerEvent;
  private shownAt = 0;
  private animate = true;

  constructor() {
    super('ResultScene');
  }

  init(data: MatchSummary): void {
    this.summary = data;
    this.animate = true;
  }

  create(): void {
    this.shownAt = this.game.loop.time;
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
    // Evita saltarse la pantalla con una tecla que venía presionada de la partida.
    if (this.game.loop.time - this.shownAt < 700) return;
    if (e.key === 'Enter') this.replay();
    else if (e.key === 'Escape' || e.key === 'm' || e.key === 'M') this.menu();
  }

  private replay(): void {
    this.scene.start('GameScene', { mode: 'gemGrab', heroId: this.summary.heroId });
  }

  private menu(): void {
    this.scene.start('MenuScene');
  }

  private build(): void {
    this.root?.destroy();
    const root = (this.root = this.add.container(0, 0));
    const w = this.scale.width;
    const h = this.scale.height;
    // Limitado también por ancho y alto para que la tabla quepa en celulares.
    const u = Math.min(uiScale(w, h, 0.5), (w / DPR / 620) * DPR, (h / DPR / 600) * DPR);
    this.cameras.main.setSize(w, h);
    const s = this.summary;
    const mine = s.localTeam;
    const other = (1 - mine) as 0 | 1;
    const won = s.winner === mine;
    const draw = s.winner === -1;

    const bg = this.add.graphics();
    drawBackground(bg, w, h, u);
    root.add(bg);

    // Título.
    let y = 22 * u;
    const title = makeText(this, w / 2, y + 34 * u, won ? '¡VICTORIA!' : draw ? 'EMPATE' : 'DERROTA', 64 * u, won ? '#ffd23f' : draw ? '#d6dcff' : '#ff6b6b');
    title.setOrigin(0.5, 0.5).setStroke(won ? '#5a3a00' : '#2a0000', 9 * u).setShadow(0, 5 * u, '#000000', 0, true, true);
    root.add(title);
    if (this.animate) {
      title.setScale(0.4).setAlpha(0);
      this.tweens.add({ targets: title, scale: 1, alpha: 1, duration: 450, ease: 'Back.easeOut' });
    }
    y += 90 * u;

    // Marcador de gemas y duración.
    const gemsMine = s.teamGems[mine];
    const gemsOther = s.teamGems[other];
    const left = makeText(this, w / 2 - 22 * u, y, `Tu equipo  ◆ ${gemsMine}`, 24 * u, hex(lighten(TEAM_COLORS[mine], 0.25))).setOrigin(1, 0.5);
    const dash = makeText(this, w / 2, y, '–', 24 * u).setOrigin(0.5, 0.5);
    const right = makeText(this, w / 2 + 22 * u, y, `${gemsOther} ◆  Rival`, 24 * u, hex(lighten(TEAM_COLORS[other], 0.25))).setOrigin(0, 0.5);
    root.add([left, dash, right]);
    y += 28 * u;
    const dur = makeText(this, w / 2, y, `Atrapagemas · ${formatTime(s.duration)}`, 15 * u, '#9aa6cf', false).setOrigin(0.5, 0.5);
    root.add(dur);
    y += 24 * u;

    // Tabla de estadísticas.
    const tableW = Math.min(w - 32 * u, 640 * u);
    const tx = (w - tableW) / 2;
    const rowH = 44 * u;
    const headH = 30 * u;
    const cols = [
      { label: 'K', x: 0.58 },
      { label: 'M', x: 0.68 },
      { label: 'Daño', x: 0.81 },
      { label: 'Gemas', x: 0.94 },
    ];
    // MVP: mejor puntaje, sólo si alguien hizo algo.
    let mvp: PlayerRow | null = null;
    for (const p of s.players) {
      if (p.kills + p.gems + p.damage <= 0) continue;
      if (!mvp || mvpScore(p) > mvpScore(mvp)) mvp = p;
    }

    const g = this.add.graphics();
    root.add(g);
    const block = (team: 0 | 1, label: string) => {
      const color = TEAM_COLORS[team];
      g.fillStyle(darken(color, 0.45), 0.95);
      g.fillRoundedRect(tx, y, tableW, headH, { tl: 10 * u, tr: 10 * u, bl: 0, br: 0 });
      root.add(makeText(this, tx + 14 * u, y + headH / 2, label, 15 * u, hex(lighten(color, 0.45))).setOrigin(0, 0.5));
      for (const c of cols) root.add(makeText(this, tx + tableW * c.x, y + headH / 2, c.label, 14 * u, '#c9d2f2').setOrigin(0.5, 0.5));
      y += headH;
      const rows = s.players.filter((p) => p.team === team);
      rows.forEach((p, i) => {
        const last = i === rows.length - 1;
        const radii = last ? { tl: 0, tr: 0, bl: 10 * u, br: 10 * u } : 0;
        g.fillStyle(p.isLocal ? 0x34406e : i % 2 ? 0x161c30 : 0x1b2238, 0.95);
        g.fillRoundedRect(tx, y, tableW, rowH, radii);
        if (p.isLocal) {
          g.lineStyle(2 * u, 0xffffff, 0.7);
          g.strokeRoundedRect(tx + 1 * u, y + 1 * u, tableW - 2 * u, rowH - 2 * u, radii);
        }
        const def = getHeroDef(p.defId);
        const cx = tx + 14 * u + rowH * 0.34;
        const cy = y + rowH / 2;
        g.fillStyle(darken(def.color, 0.4), 1);
        g.fillCircle(cx, cy + 2 * u, rowH * 0.34);
        g.fillStyle(def.color, 1);
        g.fillCircle(cx, cy, rowH * 0.34);
        g.lineStyle(2 * u, p.isLocal ? 0xffffff : darken(def.color, 0.5), 1);
        g.strokeCircle(cx, cy, rowH * 0.34);
        root.add(makeText(this, cx, cy, def.initial, rowH * 0.36).setOrigin(0.5, 0.52));
        const nx = cx + rowH * 0.5;
        const name = makeText(this, nx, cy, def.name, 18 * u, '#ffffff').setOrigin(0, 0.5);
        root.add(name);
        let tagX = nx + name.width + 8 * u;
        if (p.isLocal) {
          const you = makeText(this, tagX, cy, 'TÚ', 13 * u, '#5ee35e').setOrigin(0, 0.5);
          root.add(you);
          tagX += you.width + 8 * u;
        }
        if (p === mvp) root.add(makeText(this, tagX, cy, '★ MVP', 13 * u, '#ffd23f').setOrigin(0, 0.5));
        const vals = [p.kills, p.deaths, Math.round(p.damage), p.gems];
        cols.forEach((c, k) => {
          const v = makeText(this, tx + tableW * c.x, cy, String(vals[k]), 18 * u, k === 3 && p.gems > 0 ? '#d8b4fe' : '#ffffff', k !== 2);
          root.add(v.setOrigin(0.5, 0.5));
        });
        y += rowH;
      });
    };
    block(mine, 'TU EQUIPO');
    y += 12 * u;
    block(other, 'RIVAL');
    y += 22 * u;

    // Botones (lado a lado; apilados si no caben).
    const bh = 60 * u;
    const bw = Math.min(280 * u, (tableW - 16 * u) / 2);
    const by = Math.min(y + bh / 2, h - bh / 2 - 34 * u);
    button(this, root, w / 2 + bw / 2 + 8 * u, by, bw, bh, 'JUGAR DE NUEVO', 0x22a447, u, () => this.replay(), 21);
    button(this, root, w / 2 - bw / 2 - 8 * u, by, bw, bh, 'CAMBIAR HÉROE', 0x3b5bdb, u, () => this.menu(), 21);
    const hint = makeText(this, w / 2, by + bh / 2 + 18 * u, 'Enter: jugar de nuevo · Esc: menú', 14 * u, '#8c96bd', false).setOrigin(0.5, 0.5);
    root.add(hint);
    this.animate = false;
  }
}
