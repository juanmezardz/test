import Phaser from 'phaser';
import type { Slot } from '../../sim/defs';
import type { CastCommand, PlayerInput } from '../../sim/input';
import type { HeroState } from '../../sim/types';
import { TILE } from '../config';

/**
 * Teclado + mouse:
 *  - WASD / flechas: moverse
 *  - Mouse: apuntar
 *  - Click izquierdo: ataque básico
 *  - Click derecho o Espacio (mantener y soltar): súper
 *  - E (mantener y soltar): gadget
 */
export class DesktopInput {
  private keys: Record<'W' | 'A' | 'S' | 'D' | 'UP' | 'DOWN' | 'LEFT' | 'RIGHT' | 'SPACE' | 'E', Phaser.Input.Keyboard.Key>;
  private queue: CastCommand[] = [];
  /** Habilidad que se está apuntando (mantener presionado) o null. */
  aiming: Slot | null = null;
  /** Último vector de apuntado (tiles, relativo al héroe). */
  aimX = 0;
  aimY = -1;
  /** El mouse está sobre el canvas (para mostrar el indicador del básico). */
  pointerActive = false;
  /** ¿Se puede empezar a apuntar esta habilidad? (súper cargado, gadget listo). */
  canAim: (slot: Slot) => boolean = () => true;
  /** Devuelve true si el click cae sobre el HUD (no debe disparar en el mundo). */
  blockPointer: (x: number, y: number) => boolean = () => false;
  /** Se movió un mouse de verdad (no un dedo). */
  onMouse: () => void = () => {};

  constructor(private scene: Phaser.Scene) {
    const kb = scene.input.keyboard!;
    this.keys = kb.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,SPACE,E') as DesktopInput['keys'];
    kb.addCapture('SPACE,UP,DOWN,LEFT,RIGHT');

    scene.input.on('pointerdown', this.onPointerDown, this);
    scene.input.on('pointerup', this.onPointerUp, this);
    scene.input.on('pointermove', this.onPointerMove, this);
    scene.input.on('gameout', () => (this.pointerActive = false));
    scene.input.on('gameover', () => {
      if (!scene.input.activePointer.wasTouch) this.pointerActive = true;
    });
    this.keys.SPACE.on('down', () => this.beginAim('super'));
    this.keys.SPACE.on('up', () => this.releaseAim('super'));
    this.keys.E.on('down', () => this.beginAim('gadget'));
    this.keys.E.on('up', () => this.releaseAim('gadget'));
  }

  private onPointerMove(p: Phaser.Input.Pointer): void {
    if (p.wasTouch) return;
    this.pointerActive = true;
    this.onMouse();
  }

  private onPointerDown(p: Phaser.Input.Pointer): void {
    if (p.wasTouch) return; // el táctil lo maneja TouchInput
    this.pointerActive = true;
    this.onMouse();
    if (this.blockPointer(p.x, p.y)) return;
    if (p.rightButtonDown()) this.beginAim('super');
    else if (p.leftButtonDown()) this.queueCast('basic');
  }

  private onPointerUp(p: Phaser.Input.Pointer): void {
    if (p.wasTouch) return;
    if (p.rightButtonReleased()) this.releaseAim('super');
  }

  private beginAim(slot: Slot): void {
    if (this.aiming || !this.canAim(slot)) return;
    this.aiming = slot;
  }

  /** Cancela el apuntado en curso (ej. si murió). */
  cancelAim(): void {
    this.aiming = null;
  }

  /** Descarta apuntados y lanzamientos pendientes (al pausar/reanudar). */
  reset(): void {
    this.aiming = null;
    this.queue.length = 0;
  }

  private releaseAim(slot: Slot): void {
    if (this.aiming !== slot) return;
    this.aiming = null;
    this.queueCast(slot);
  }

  private queueCast(slot: Slot): void {
    if (this.queue.length < 3) this.queue.push({ slot, auto: false, aimX: this.aimX, aimY: this.aimY });
  }

  /** Actualiza el apuntado según la posición del mouse respecto al héroe. */
  updateAim(hero: HeroState): void {
    const p = this.scene.input.activePointer;
    if (p.wasTouch) return;
    const cam = this.scene.cameras.main;
    const wp = cam.getWorldPoint(p.x, p.y);
    const ax = wp.x / TILE - hero.x;
    const ay = wp.y / TILE - hero.y;
    if (ax * ax + ay * ay > 0.0004) {
      this.aimX = ax;
      this.aimY = ay;
    }
  }

  /** Construye la entrada de este tick (consume como máximo un lanzamiento). */
  buildInput(hero: HeroState): PlayerInput {
    const k = this.keys;
    const mx = (k.D.isDown || k.RIGHT.isDown ? 1 : 0) - (k.A.isDown || k.LEFT.isDown ? 1 : 0);
    const my = (k.S.isDown || k.DOWN.isDown ? 1 : 0) - (k.W.isDown || k.UP.isDown ? 1 : 0);
    this.updateAim(hero);
    const cast = this.queue.shift() ?? null;
    if (cast) {
      // Usa el apuntado más reciente al momento de lanzar.
      cast.aimX = this.aimX;
      cast.aimY = this.aimY;
    }
    return { moveX: mx, moveY: my, aimX: this.aimX, aimY: this.aimY, hasAim: this.pointerActive, cast };
  }

  destroy(): void {
    this.scene.input.off('pointerdown', this.onPointerDown, this);
    this.scene.input.off('pointerup', this.onPointerUp, this);
    this.scene.input.off('pointermove', this.onPointerMove, this);
    for (const k of Object.values(this.keys)) k.removeAllListeners();
  }
}
