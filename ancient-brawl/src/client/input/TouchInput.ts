import Phaser from 'phaser';
import { effectiveReach } from '../../sim/abilities/common';
import type { Slot } from '../../sim/defs';
import { getHeroDef } from '../../sim/heroDefs';
import type { CastCommand, PlayerInput } from '../../sim/input';
import type { HeroState } from '../../sim/types';

/** Un joystick en pantalla (coordenadas en píxeles del canvas). */
export interface Stick {
  /** Puntero (dedo) que lo controla, o -1 si está libre. */
  pointerId: number;
  /** Posición de reposo. */
  homeX: number;
  homeY: number;
  /** Centro actual (el de movimiento aparece donde se apoya el dedo). */
  baseX: number;
  baseY: number;
  knobX: number;
  knobY: number;
  /** Recorrido máximo de la perilla. */
  radius: number;
  /** Radio sensible al toque (habilidades). */
  hitR: number;
  /** Salió de la zona muerta: apuntado manual (si no, es un toque = auto-aim). */
  dragging: boolean;
}

/** Fracción del radio que es zona muerta (toque rápido o cancelar). */
const DEAD = 0.3;
/** Fracción del radio a la que el movimiento ya es a velocidad máxima. */
const MOVE_FULL = 0.55;
const SLOTS: Slot[] = ['basic', 'super', 'gadget'];

/** ¿Pantalla táctil sin mouse (celular/tablet)? */
export function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  return coarse || (navigator.maxTouchPoints > 0 && !window.matchMedia?.('(pointer: fine)').matches);
}

/**
 * Controles táctiles:
 *  - Mitad izquierda: joystick de movimiento flotante (aparece donde tocas).
 *  - Abajo a la derecha: joystick de ataque. Toque rápido = auto-apuntado al
 *    enemigo más cercano; arrastrar = apuntar y se dispara al soltar; volver al
 *    centro antes de soltar = cancelar.
 *  - Súper y gadget: igual que el ataque (toque = auto, arrastrar = apuntar).
 *    En habilidades con punto de destino la distancia arrastrada es la
 *    fracción del alcance.
 */
export class TouchInput {
  /** Se usó el táctil: el HUD muestra los joysticks. */
  enabled = false;
  readonly move: Stick;
  readonly sticks: Record<Slot, Stick>;
  /** Habilidad que se está apuntando con el dedo. */
  aiming: Slot | null = null;
  /** Apuntado actual (tiles, relativo al héroe) para el indicador. */
  aimX = 0;
  aimY = -1;
  canAim: (slot: Slot) => boolean = () => true;
  /** Devuelve true si el toque cae en un botón del HUD (pausa) o la partida está detenida. */
  blockPointer: (x: number, y: number) => boolean = () => false;
  /** Se llama cuando se activa el modo táctil (para reacomodar el HUD). */
  onActivate: () => void = () => {};
  /** Toque en un botón que no está listo (súper sin cargar, gadget en enfriamiento). */
  onNotReady: (slot: Slot) => void = () => {};
  private queue: CastCommand[] = [];
  private hero: HeroState | null = null;
  private u = 1;

  constructor(private scene: Phaser.Scene) {
    const mk = (): Stick => ({ pointerId: -1, homeX: 0, homeY: 0, baseX: 0, baseY: 0, knobX: 0, knobY: 0, radius: 60, hitR: 80, dragging: false });
    this.move = mk();
    this.sticks = { basic: mk(), super: mk(), gadget: mk() };
    scene.input.on('pointerdown', this.onDown, this);
    scene.input.on('pointermove', this.onMove, this);
    scene.input.on('pointerup', this.onUp, this);
    scene.input.on('pointerupoutside', this.onUp, this);
    this.enabled = isTouchDevice();
  }

  /** Ubica los joysticks según el tamaño de pantalla (u = escala de UI). */
  layout(w: number, h: number, u: number): void {
    this.u = u;
    const narrow = w / u < 760;
    const place = (s: Stick, x: number, y: number, r: number, hit: number) => {
      s.homeX = x;
      s.homeY = y;
      s.radius = r;
      s.hitR = hit;
      if (s.pointerId === -1) this.resetStick(s);
    };
    if (narrow) {
      // Celular vertical: súper encima del ataque y gadget a su izquierda, abajo.
      place(this.sticks.basic, w - 118 * u, h - 130 * u, 62 * u, 92 * u);
      place(this.sticks.super, w - 118 * u, h - 292 * u, 48 * u, 66 * u);
      place(this.sticks.gadget, w - 252 * u, h - 96 * u, 36 * u, 50 * u);
      place(this.move, 130 * u, h - 140 * u, 64 * u, 0);
    } else {
      place(this.sticks.basic, w - 150 * u, h - 150 * u, 68 * u, 102 * u);
      place(this.sticks.super, w - 322 * u, h - 108 * u, 50 * u, 70 * u);
      place(this.sticks.gadget, w - 296 * u, h - 248 * u, 38 * u, 54 * u);
      place(this.move, 170 * u, h - 160 * u, 70 * u, 0);
    }
  }

  private resetStick(s: Stick): void {
    s.pointerId = -1;
    s.baseX = s.knobX = s.homeX;
    s.baseY = s.knobY = s.homeY;
    s.dragging = false;
  }

  private activate(): void {
    if (this.enabled) return;
    this.enabled = true;
    this.onActivate();
  }

  /** Vuelve al modo teclado/mouse (se movió un mouse de verdad). */
  deactivate(): void {
    if (!this.enabled) return;
    this.cancelAll();
    this.enabled = false;
  }

  private onDown(p: Phaser.Input.Pointer): void {
    if (!p.wasTouch) return;
    this.activate();
    if (this.blockPointer(p.x, p.y)) return;
    // 1) Joysticks de habilidad (el más cercano dentro de su zona).
    let best: Slot | null = null;
    let bestD = Infinity;
    for (const slot of SLOTS) {
      const s = this.sticks[slot];
      const d = Math.hypot(p.x - s.homeX, p.y - s.homeY);
      if (d <= s.hitR && d < bestD) {
        best = slot;
        bestD = d;
      }
    }
    if (best) {
      const s = this.sticks[best];
      if (s.pointerId !== -1 || this.aiming) return; // una habilidad a la vez
      if (!this.canAim(best)) {
        this.onNotReady(best);
        return;
      }
      s.pointerId = p.id;
      s.dragging = false;
      s.baseX = s.knobX = s.homeX;
      s.baseY = s.knobY = s.homeY;
      return;
    }
    // 2) Movimiento: cualquier punto de la mitad izquierda.
    const m = this.move;
    if (m.pointerId === -1 && p.x < this.scene.scale.width * 0.5) {
      const w = this.scene.scale.width;
      const h = this.scene.scale.height;
      const pad = m.radius + 12 * this.u;
      m.pointerId = p.id;
      m.baseX = Phaser.Math.Clamp(p.x, pad, w - pad);
      m.baseY = Phaser.Math.Clamp(p.y, pad, h - pad);
      m.knobX = p.x;
      m.knobY = p.y;
    }
  }

  private onMove(p: Phaser.Input.Pointer): void {
    if (!p.wasTouch) return;
    const m = this.move;
    if (m.pointerId === p.id) {
      let dx = p.x - m.baseX;
      let dy = p.y - m.baseY;
      const d = Math.hypot(dx, dy);
      if (d > m.radius) {
        // La base sigue al dedo si se aleja demasiado.
        const k = (d - m.radius) / d;
        m.baseX += dx * k;
        m.baseY += dy * k;
        dx = p.x - m.baseX;
        dy = p.y - m.baseY;
      }
      m.knobX = m.baseX + dx;
      m.knobY = m.baseY + dy;
      return;
    }
    for (const slot of SLOTS) {
      const s = this.sticks[slot];
      if (s.pointerId !== p.id) continue;
      const dx = p.x - s.baseX;
      const dy = p.y - s.baseY;
      const d = Math.hypot(dx, dy);
      const k = d > s.radius ? s.radius / d : 1;
      s.knobX = s.baseX + dx * k;
      s.knobY = s.baseY + dy * k;
      const ratio = Math.min(1, d / s.radius);
      if (ratio > DEAD) s.dragging = true;
      if (s.dragging) {
        this.aiming = slot;
        this.updateAim(slot, dx, dy, ratio);
      }
      return;
    }
  }

  /** Convierte el arrastre en un vector de apuntado en tiles. */
  private updateAim(slot: Slot, dx: number, dy: number, ratio: number): void {
    const d = Math.hypot(dx, dy);
    if (d < 1e-3) return;
    let reach = 6;
    if (this.hero) reach = effectiveReach(getHeroDef(this.hero.defId)[slot]);
    const dist = Math.max(0.15, (ratio - DEAD * 0.5) / (1 - DEAD * 0.5)) * reach;
    this.aimX = (dx / d) * dist;
    this.aimY = (dy / d) * dist;
  }

  private onUp(p: Phaser.Input.Pointer): void {
    const m = this.move;
    if (m.pointerId === p.id) {
      this.resetStick(m);
      return;
    }
    for (const slot of SLOTS) {
      const s = this.sticks[slot];
      if (s.pointerId !== p.id) continue;
      const ratio = Math.hypot(s.knobX - s.baseX, s.knobY - s.baseY) / s.radius;
      if (!s.dragging) {
        // Toque rápido: auto-apuntado al enemigo más cercano.
        this.queueCast({ slot, auto: true, aimX: this.aimX, aimY: this.aimY });
      } else if (ratio > DEAD) {
        this.queueCast({ slot, auto: false, aimX: this.aimX, aimY: this.aimY });
      }
      // (arrastrado y devuelto al centro: cancelado)
      this.resetStick(s);
      if (this.aiming === slot) this.aiming = null;
      return;
    }
  }

  private queueCast(c: CastCommand): void {
    if (this.queue.length < 3) this.queue.push(c);
  }

  /** Cancela apuntados (al morir o pausar). */
  cancelAll(): void {
    for (const slot of SLOTS) this.resetStick(this.sticks[slot]);
    this.resetStick(this.move);
    this.aiming = null;
    this.queue.length = 0;
  }

  /** ¿Hay algún dedo usando los controles? */
  get busy(): boolean {
    return this.move.pointerId !== -1 || SLOTS.some((s) => this.sticks[s].pointerId !== -1);
  }

  /** Entrada de este tick (consume como máximo un lanzamiento). */
  buildInput(hero: HeroState): PlayerInput {
    this.hero = hero;
    let mx = 0;
    let my = 0;
    const m = this.move;
    if (m.pointerId !== -1) {
      const dx = m.knobX - m.baseX;
      const dy = m.knobY - m.baseY;
      const d = Math.hypot(dx, dy);
      if (d > m.radius * 0.12) {
        const k = Math.min(1, d / (m.radius * MOVE_FULL));
        mx = (dx / d) * k;
        my = (dy / d) * k;
      }
    }
    const cast = this.queue.shift() ?? null;
    return { moveX: mx, moveY: my, aimX: this.aimX, aimY: this.aimY, hasAim: this.aiming !== null, cast };
  }

  destroy(): void {
    this.scene.input.off('pointerdown', this.onDown, this);
    this.scene.input.off('pointermove', this.onMove, this);
    this.scene.input.off('pointerup', this.onUp, this);
    this.scene.input.off('pointerupoutside', this.onUp, this);
  }
}
