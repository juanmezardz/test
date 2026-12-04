import Phaser from 'phaser';
import { getHeroDef } from '../../sim/heroDefs';
import type { BeamState, HeroState, ProjectileState, SimEvent, WallState, World, ZoneState } from '../../sim/types';
import { lighten, TILE } from '../config';
import { FxLayer } from './FxLayer';
import { HeroView } from './HeroView';
import { MapRenderer } from './MapRenderer';

/**
 * Dibuja el estado de la simulación. Sólo LEE el mundo: nunca lo modifica.
 * Las posiciones se interpolan entre el tick anterior y el actual (alpha).
 */
export class WorldRenderer {
  readonly fx: FxLayer;
  private mapRenderer: MapRenderer;
  private heroViews = new Map<number, HeroView>();
  private zoneGfx: Phaser.GameObjects.Graphics;
  private entityGfx: Phaser.GameObjects.Graphics;
  private gemGfx: Phaser.GameObjects.Graphics;
  /** Equipo cuyo punto de vista se dibuja (visibilidad en arbustos). */
  readonly localTeam: number;

  constructor(
    private scene: Phaser.Scene,
    private world: World,
    private localId: number,
  ) {
    const local = world.heroes.find((h) => h.id === localId);
    this.localTeam = local ? local.team : 0;
    this.mapRenderer = new MapRenderer(scene, world.map);
    this.zoneGfx = scene.add.graphics().setDepth(3);
    this.entityGfx = scene.add.graphics().setDepth(20);
    this.gemGfx = scene.add.graphics().setDepth(8);
    this.fx = new FxLayer(scene);
    for (const h of world.heroes) this.ensureView(h);
  }

  private ensureView(h: HeroState): HeroView {
    let v = this.heroViews.get(h.id);
    if (!v) {
      v = new HeroView(this.scene, h, getHeroDef(h.defId), h.id === this.localId, this.localTeam);
      this.heroViews.set(h.id, v);
    }
    return v;
  }

  /** Interpreta los eventos de un tick (efectos visuales y números). */
  handleEvents(events: readonly SimEvent[], now: number): void {
    const fx = this.fx;
    for (const e of events) {
      switch (e.t) {
        case 'damage': {
          const v = this.heroViews.get(e.id);
          v?.flash(now);
          const target = this.world.heroes.find((h) => h.id === e.id);
          if (target && !target.visibleTo[this.localTeam] && target.alive) break;
          const own = e.id === this.localId;
          const color = e.crit ? 0xffd23f : own ? 0xff6b6b : 0xffffff;
          fx.popup(now, e.x, e.y, e.crit ? `${e.amount}!` : String(e.amount), color, e.dot ? 16 : e.crit ? 30 : 22);
          if (!e.dot) fx.puff(now, e.x, e.y, 0xffffff, 0.3);
          break;
        }
        case 'heal':
          fx.popup(now, e.x, e.y, `+${e.amount}`, 0x6cff6c, 18);
          break;
        case 'cast':
          if (e.kind === 'cone') fx.slash(now, e.x, e.y, e.angle, e.halfAngle, e.range, e.color);
          break;
        case 'projEnd':
          fx.puff(now, e.x, e.y, e.color, e.reason === 'wall' ? 0.3 : 0.4);
          break;
        case 'zone':
          fx.ring(now, e.x, e.y, e.radius * 0.4, e.radius, e.color, e.slot === 'super' ? 0.5 : 0.3, e.slot === 'super' ? 10 : 6);
          break;
        case 'death':
          fx.ring(now, e.x, e.y, 0.2, 1.4, 0xffffff, 0.5, 8);
          fx.disc(now, e.x, e.y, 0.9, 0x222222, 0.6);
          break;
        case 'respawn':
          fx.ring(now, e.x, e.y, 1.2, 0.3, 0xffffff, 0.4, 5);
          break;
        case 'text': {
          const h = this.world.heroes.find((x) => x.id === e.id);
          if (h && h.visibleTo[this.localTeam]) fx.popup(now, h.x, h.y - 0.4, e.text, e.color, 18, 1.1);
          break;
        }
        case 'status': {
          const h = this.world.heroes.find((x) => x.id === e.id);
          if (!h || !h.visibleTo[this.localTeam]) break;
          const label: Record<string, [string, number]> = {
            stun: ['¡Aturdido!', 0xffe066],
            root: ['¡Enraizado!', 0x9fe6ff],
            knockback: ['¡Empujado!', 0xffffff],
            pull: ['¡Atrapado!', 0xc0c8d0],
          };
          const l = label[e.status];
          if (l) fx.popup(now, h.x, h.y - 0.4, l[0], l[1], 17, 0.9);
          break;
        }
        case 'beam':
          fx.line(now, e.x1, e.y1, e.x2, e.y2, e.color, Math.max(8, e.width * TILE), e.fx === 'laguna' ? 0.45 : 0.3);
          fx.puff(now, e.x2, e.y2, e.color, e.fx === 'laguna' ? 1.0 : 0.5);
          break;
        case 'blink':
          fx.line(now, e.x1, e.y1, e.x2, e.y2, 0xffe066, 10, 0.3);
          fx.ring(now, e.x2, e.y2, 0.2, 0.9, 0xffe066, 0.25, 4);
          break;
        case 'wallUp': {
          const n = 6;
          for (let i = 0; i <= n; i++) {
            const t = i / n;
            fx.puff(now, e.ax + (e.bx - e.ax) * t, e.ay + (e.by - e.ay) * t, 0xc49a6c, 0.6);
          }
          break;
        }
        case 'tile':
          fx.puff(now, e.tx + 0.5, e.ty + 0.5, 0xc98a4a, 0.8);
          fx.ring(now, e.tx + 0.5, e.ty + 0.5, 0.2, 0.9, 0xd9a05a, 0.3, 5);
          break;
        case 'gem': {
          if (e.kind === 'spawn') {
            fx.ring(now, e.x, e.y, 0.3, 1.3, 0xc084fc, 0.45, 5);
          } else if (e.kind === 'drop') {
            fx.ring(now, e.x, e.y, 0.2, 1.6, 0xc084fc, 0.5, 6);
          } else {
            const h = this.world.heroes.find((x) => x.id === e.id);
            if (h && h.visibleTo[this.localTeam]) {
              fx.puff(now, e.x, e.y, 0xd8b4fe, 0.5);
              fx.popup(now, e.x, e.y, '+1', 0xe9d5ff, 18, 0.7);
            }
          }
          break;
        }
        case 'castFail':
          if (e.id === this.localId) {
            const h = this.world.heroes.find((x) => x.id === e.id);
            if (h) fx.popup(now, h.x, h.y - 0.4, e.reason, 0xffb0b0, 16, 0.8);
          }
          break;
        default:
          break;
      }
    }
  }

  /**
   * @param alpha fracción [0,1] entre el tick anterior y el actual
   * @param now   tiempo real (s) para animaciones
   */
  render(alpha: number, now: number): void {
    const world = this.world;
    const simTime = world.time - (1 - alpha) * world.dt;
    this.mapRenderer.update();

    for (const h of world.heroes) {
      const v = this.ensureView(h);
      const x = (h.prevX + (h.x - h.prevX) * alpha) * TILE;
      const y = (h.prevY + (h.y - h.prevY) * alpha) * TILE;
      v.update(h, x, y, h.visibleTo[this.localTeam], now, simTime);
    }

    this.drawZones(simTime, now);
    this.drawGems(alpha, now, simTime);
    this.drawEntities(alpha, now);
    this.fx.update(now);
  }

  /** Posición interpolada de un héroe (tiles). */
  heroPos(h: HeroState, alpha: number): { x: number; y: number } {
    return { x: h.prevX + (h.x - h.prevX) * alpha, y: h.prevY + (h.y - h.prevY) * alpha };
  }

  private drawZones(simTime: number, now: number): void {
    const g = this.zoneGfx;
    g.clear();
    for (const z of this.world.zones) this.drawZone(g, z, simTime, now);
  }

  private drawZone(g: Phaser.GameObjects.Graphics, z: ZoneState, simTime: number, now: number): void {
    const x = z.x * TILE;
    const y = z.y * TILE;
    const r = z.radius * TILE;
    if (!z.triggered) {
      // Aviso: círculo que se llena hasta explotar.
      const total = Math.max(0.01, z.triggerAt - z.createdAt);
      const p = Math.max(0, Math.min(1, (simTime - z.createdAt) / total));
      g.fillStyle(z.color, 0.12);
      g.fillCircle(x, y, r);
      g.lineStyle(3, z.color, 0.75);
      g.strokeCircle(x, y, r);
      g.fillStyle(z.color, 0.3);
      g.fillCircle(x, y, r * p);
      return;
    }
    if (z.attachId >= 0) {
      // Aura que sigue al héroe.
      const pulse = 0.5 + 0.5 * Math.sin(now * 8);
      g.fillStyle(z.color, 0.14 + pulse * 0.06);
      g.fillCircle(x, y, r);
      g.lineStyle(3, z.color, 0.6);
      g.strokeCircle(x, y, r);
      const spin = now * (z.fx === 'bladeFury' ? 14 : 3);
      g.lineStyle(z.fx === 'bladeFury' ? 7 : 4, lighten(z.color, 0.3), 0.8);
      for (let i = 0; i < 3; i++) {
        const a = spin + (i * Math.PI * 2) / 3;
        g.beginPath();
        g.arc(x, y, r * 0.78, a, a + 0.9, false);
        g.strokePath();
      }
      return;
    }
    // Zona persistente (Shrapnel, etc.).
    const remaining = z.endsAt - simTime;
    const fade = Math.min(1, remaining / 0.3);
    g.fillStyle(z.color, 0.16 * fade);
    g.fillCircle(x, y, r);
    g.lineStyle(3, z.color, 0.7 * fade);
    g.strokeCircle(x, y, r);
    g.fillStyle(lighten(z.color, 0.4), 0.75 * fade);
    for (let i = 0; i < 7; i++) {
      const seed = (z.id * 13 + i * 71 + Math.floor(now * 10)) % 997;
      const a = (seed / 997) * Math.PI * 2;
      const d = (((seed * 7) % 100) / 100) * r * 0.9;
      g.fillCircle(x + Math.cos(a) * d, y + Math.sin(a) * d, 3);
    }
  }

  /** Gemas sueltas (rombos morados que flotan) y brillo de la mina. */
  private drawGems(alpha: number, now: number, simTime: number): void {
    const g = this.gemGfx;
    g.clear();
    const m = this.world.mode;
    if (m.kind === 'gemGrab' && !m.ended) {
      // La mina brilla justo antes de soltar una gema.
      const left = m.nextGemAt - simTime;
      if (left < 1.2) {
        const k = 1 - Math.max(0, left) / 1.2;
        const mx = this.world.map.gemMine.x * TILE;
        const my = this.world.map.gemMine.y * TILE;
        g.fillStyle(0xc084fc, 0.15 + 0.25 * k);
        g.fillCircle(mx, my, TILE * (0.5 + 0.4 * k));
        g.lineStyle(4, 0xe9d5ff, 0.3 + 0.5 * k);
        g.strokeCircle(mx, my, TILE * (1.1 - 0.4 * k));
      }
    }
    for (const gem of this.world.gems) {
      const x = (gem.prevX + (gem.x - gem.prevX) * alpha) * TILE;
      const y = (gem.prevY + (gem.y - gem.prevY) * alpha) * TILE;
      const bob = Math.sin(now * 4 + gem.id * 1.7) * 4;
      const a = simTime < gem.pickableAt ? 0.7 : 1;
      const s = 15;
      g.fillStyle(0x000000, 0.25);
      g.fillEllipse(x, y + 12, 26 - bob, 9);
      const cy = y - 6 + bob;
      g.fillStyle(0x5b21b6, a);
      g.fillPoints([{ x, y: cy - s - 2 }, { x: x + s * 0.75 + 2, y: cy }, { x, y: cy + s + 2 }, { x: x - s * 0.75 - 2, y: cy }], true);
      g.fillStyle(0xa855f7, a);
      g.fillPoints([{ x, y: cy - s }, { x: x + s * 0.75, y: cy }, { x, y: cy + s }, { x: x - s * 0.75, y: cy }], true);
      g.fillStyle(0xe9d5ff, a * 0.9);
      g.fillTriangle(x, cy - s, x - s * 0.75, cy, x - s * 0.2, cy - s * 0.1);
      const tw = 0.5 + 0.5 * Math.sin(now * 6 + gem.id);
      g.fillStyle(0xffffff, a * tw);
      g.fillCircle(x + s * 0.3, cy - s * 0.35, 2.5);
    }
  }

  private drawEntities(alpha: number, now: number): void {
    const g = this.entityGfx;
    g.clear();
    const simTime = this.world.time - (1 - alpha) * this.world.dt;
    for (const w of this.world.walls) this.drawWall(this.zoneGfx, w, simTime);
    this.drawChannelsAndPulls(g, alpha, now);
    for (const p of this.world.projectiles) this.drawProjectile(g, p, alpha, now);
    for (const b of this.world.beams) this.drawBeam(g, b, simTime, now);
  }

  private drawWall(g: Phaser.GameObjects.Graphics, w: WallState, simTime: number): void {
    const life = Math.max(0, Math.min(1, (w.endsAt - simTime) / 0.4));
    const grow = Math.max(0, Math.min(1, (simTime - w.createdAt) / 0.12));
    const ax = w.ax * TILE;
    const ay = w.ay * TILE;
    const bx = (w.ax + (w.bx - w.ax) * grow) * TILE;
    const by = (w.ay + (w.by - w.ay) * grow) * TILE;
    const width = w.halfWidth * 2 * TILE;
    g.lineStyle(width + 10, 0x000000, 0.25 * life);
    g.lineBetween(ax, ay + 6, bx, by + 6);
    g.lineStyle(width, 0x6b4423, life);
    g.lineBetween(ax, ay, bx, by);
    g.fillStyle(0x6b4423, life);
    g.fillCircle(ax, ay, width / 2);
    g.fillCircle(bx, by, width / 2);
    g.lineStyle(width * 0.45, 0x9c6b3c, life);
    g.lineBetween(ax, ay, bx, by);
    // Grieta (zig-zag) en el centro.
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    const px = -dy / len;
    const py = dx / len;
    g.lineStyle(3, 0x2b1a0c, life);
    g.beginPath();
    g.moveTo(ax, ay);
    const steps = Math.max(2, Math.round(len / 22));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const off = i % 2 === 0 ? -5 : 5;
      g.lineTo(ax + dx * t + px * off, ay + dy * t + py * off);
    }
    g.strokePath();
  }

  private drawBeam(g: Phaser.GameObjects.Graphics, b: BeamState, simTime: number, now: number): void {
    if (b.fired) return; // el impacto lo dibuja el efecto 'beam'
    // Aviso antes de disparar.
    const total = Math.max(0.01, b.fireAt - b.createdAt);
    const p = Math.max(0, Math.min(1, (simTime - b.createdAt) / total));
    const owner = this.world.heroes.find((h) => h.id === b.ownerId);
    const x1 = (owner && b.targetId >= 0 ? owner.x : b.x1) * TILE;
    const y1 = (owner && b.targetId >= 0 ? owner.y : b.y1) * TILE;
    g.lineStyle(Math.max(4, b.width * TILE * (0.3 + p * 0.7)), b.color, 0.25 + 0.35 * p);
    g.lineBetween(x1, y1, b.x2 * TILE, b.y2 * TILE);
    g.lineStyle(2, 0xffffff, 0.5 + 0.5 * Math.sin(now * 40));
    g.lineBetween(x1, y1, b.x2 * TILE, b.y2 * TILE);
  }

  private drawChannelsAndPulls(g: Phaser.GameObjects.Graphics, alpha: number, now: number): void {
    for (const h of this.world.heroes) {
      if (!h.alive) continue;
      const hp = this.heroPos(h, alpha);
      // Cadena del gancho mientras arrastra.
      if (h.forced && h.forced.kind === 'pull') {
        const src = this.world.heroes.find((x) => x.id === h.forced!.towardId);
        if (src) {
          const sp = this.heroPos(src, alpha);
          g.lineStyle(5, 0x6b7280, 1);
          g.lineBetween(sp.x * TILE, sp.y * TILE, hp.x * TILE, hp.y * TILE);
          g.lineStyle(2, 0xe5e7eb, 1);
          g.lineBetween(sp.x * TILE, sp.y * TILE, hp.x * TILE, hp.y * TILE);
        }
      }
      const c = h.channel;
      if (!c) continue;
      if (c.def.lockTarget) {
        // Línea roja de apuntado (visible para todos) y mira sobre el objetivo.
        const t = this.world.heroes.find((x) => x.id === c.targetId);
        if (t && t.alive) {
          const tp = this.heroPos(t, alpha);
          const flick = 0.55 + 0.45 * Math.sin(now * 25);
          g.lineStyle(3, 0xff2020, flick);
          g.lineBetween(hp.x * TILE, hp.y * TILE, tp.x * TILE, tp.y * TILE);
          const r = (t.radius + 0.35) * TILE;
          g.lineStyle(3, 0xff2020, 0.9);
          g.strokeCircle(tp.x * TILE, tp.y * TILE, r);
          g.lineBetween(tp.x * TILE - r - 8, tp.y * TILE, tp.x * TILE - r + 10, tp.y * TILE);
          g.lineBetween(tp.x * TILE + r - 10, tp.y * TILE, tp.x * TILE + r + 8, tp.y * TILE);
          g.lineBetween(tp.x * TILE, tp.y * TILE - r - 8, tp.x * TILE, tp.y * TILE - r + 10);
          g.lineBetween(tp.x * TILE, tp.y * TILE + r - 10, tp.x * TILE, tp.y * TILE + r + 8);
        }
      } else if (c.def.radius) {
        // Área de la canalización (Freezing Field).
        const r = c.def.radius * TILE;
        g.lineStyle(3, c.def.color, 0.35 + 0.15 * Math.sin(now * 6));
        g.strokeCircle(hp.x * TILE, hp.y * TILE, r);
      }
    }
  }

  private drawProjectile(g: Phaser.GameObjects.Graphics, p: ProjectileState, alpha: number, now: number): void {
    const x = (p.prevX + (p.x - p.prevX) * alpha) * TILE;
    const y = (p.prevY + (p.y - p.prevY) * alpha) * TILE;
    const r = Math.max(4, p.radius * TILE);
    const ang = Math.atan2(p.dirY, p.dirX);
    const tx = -Math.cos(ang);
    const ty = -Math.sin(ang);
    switch (p.fx) {
      case 'bullet':
      case 'assassinate': {
        const big = p.fx === 'assassinate';
        const trail = (big ? 1.6 : 1.0) * TILE;
        g.lineStyle(big ? 10 : 5, p.color, 0.35);
        g.lineBetween(x, y, x + tx * trail, y + ty * trail);
        g.lineStyle(big ? 4 : 2, 0xffffff, 0.7);
        g.lineBetween(x, y, x + tx * trail * 0.5, y + ty * trail * 0.5);
        if (big) {
          g.fillStyle(p.color, 0.3);
          g.fillCircle(x, y, r * 2.2);
        }
        g.fillStyle(p.color, 1);
        g.fillCircle(x, y, r * 1.1);
        g.fillStyle(0xffffff, 1);
        g.fillCircle(x, y, r * 0.5);
        break;
      }
      case 'fireWave': {
        // Media luna de fuego.
        const R = r * 1.6;
        const cx = x + tx * R * 0.6;
        const cy = y + ty * R * 0.6;
        g.lineStyle(r * 0.9, p.color, 0.85);
        g.beginPath();
        g.arc(cx, cy, R, ang - 0.9, ang + 0.9, false);
        g.strokePath();
        g.lineStyle(r * 0.35, 0xffe38a, 0.95);
        g.beginPath();
        g.arc(cx, cy, R, ang - 0.7, ang + 0.7, false);
        g.strokePath();
        break;
      }
      case 'ice': {
        g.fillStyle(p.color, 0.35);
        g.fillCircle(x + tx * r * 1.4, y + ty * r * 1.4, r * 0.8);
        g.fillStyle(p.color, 0.95);
        g.fillCircle(x, y, r);
        g.fillStyle(0xffffff, 0.95);
        g.fillCircle(x - r * 0.25, y - r * 0.25, r * 0.4);
        break;
      }
      case 'hook': {
        const owner = this.world.heroes.find((h) => h.id === p.ownerId);
        if (owner) {
          const op = this.heroPos(owner, alpha);
          g.lineStyle(4, 0x6b7280, 1);
          g.lineBetween(op.x * TILE, op.y * TILE, x, y);
          g.lineStyle(2, 0xd1d5db, 1);
          g.lineBetween(op.x * TILE, op.y * TILE, x, y);
        }
        g.fillStyle(0x9ca3af, 1);
        g.fillCircle(x, y, r);
        g.lineStyle(5, 0xe5e7eb, 1);
        g.beginPath();
        g.arc(x - tx * r * 0.2, y - ty * r * 0.2, r * 1.1, ang - 1.6, ang + 1.6, false);
        g.strokePath();
        break;
      }
      default: {
        g.fillStyle(p.color, 1);
        g.fillCircle(x, y, r);
        break;
      }
    }
    if (p.empowered) {
      g.lineStyle(3, 0xffd23f, 0.6 + 0.4 * Math.sin(now * 30));
      g.strokeCircle(x, y, r * 2);
    }
  }

  destroy(): void {
    for (const v of this.heroViews.values()) v.destroy();
    this.heroViews.clear();
    this.mapRenderer.destroy();
    this.zoneGfx.destroy();
    this.entityGfx.destroy();
    this.gemGfx.destroy();
    this.fx.destroy();
  }
}
