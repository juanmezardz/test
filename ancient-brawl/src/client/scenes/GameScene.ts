import Phaser from 'phaser';
import { SIM_DT } from '../../sim/constants';
import { getHeroDef, playableHeroes } from '../../sim/heroDefs';
import type { PlayerInput } from '../../sim/input';
import type { HeroState, ModeKind, PlayerSlotConfig, World } from '../../sim/types';
import { createWorld, stepWorld } from '../../sim/world';
import { CRYSTAL_MINE } from '../../data/maps/crystalMine';
import { MIN_VISIBLE_TILES, TILE } from '../config';
import { DesktopInput } from '../input/DesktopInput';
import { drawAbilityIndicator } from '../render/Indicators';
import { WorldRenderer } from '../render/WorldRenderer';

export interface GameSceneData {
  mode: ModeKind;
  heroId: string;
  seed?: number;
}

/**
 * Escena de juego: corre la simulación a paso fijo (60 Hz) con acumulador y
 * dibuja interpolando. La lógica vive en src/sim; aquí sólo hay entrada,
 * cámara y render.
 */
export class GameScene extends Phaser.Scene {
  world!: World;
  view!: WorldRenderer;
  desktop!: DesktopInput;
  localId = -1;
  settings!: GameSceneData;
  private acc = 0;
  private inputs = new Map<number, PlayerInput>();
  private indicatorGfx!: Phaser.GameObjects.Graphics;
  private camX = 0;
  private camY = 0;
  private lastAlpha = 1;

  constructor() {
    super('GameScene');
  }

  init(data: Partial<GameSceneData>): void {
    this.settings = {
      mode: data.mode ?? 'training',
      heroId: data.heroId ?? 'pudge',
      seed: data.seed ?? Math.floor(Math.random() * 1e9),
    };
    this.acc = 0;
    this.inputs = new Map();
  }

  create(): void {
    this.world = createWorld({ mode: this.settings.mode, seed: this.settings.seed!, players: this.buildPlayers() });
    const local = this.world.heroes[0];
    this.localId = local.id;
    this.view = new WorldRenderer(this, this.world, this.localId);
    this.indicatorGfx = this.add.graphics().setDepth(5);
    this.desktop = new DesktopInput(this);
    this.desktop.canAim = (slot) => {
      const h = this.localHero;
      if (!h.alive) return false;
      return slot === 'super' ? h.superCharge >= 1 : slot === 'gadget' ? h.gadgetCd <= 0 : true;
    };

    this.cameras.main.setBackgroundColor(0x0b1220);
    this.camX = local.x * TILE;
    this.camY = local.y * TILE;
    this.updateZoom();
    this.scale.on('resize', this.updateZoom, this);

    // Teclas 1-6: cambiar de héroe (práctica).
    const heroes = playableHeroes();
    this.input.keyboard!.on('keydown', this.onKey, this);
    this.registry.set('heroList', heroes.map((h) => h.id));

    this.scene.launch('HudScene');
    this.events.once('shutdown', this.cleanup, this);
  }

  private onKey(e: KeyboardEvent): void {
    if (this.settings.mode !== 'training') return;
    const n = Number.parseInt(e.key, 10);
    const heroes = playableHeroes();
    if (n >= 1 && n <= heroes.length) {
      this.scene.restart({ ...this.settings, heroId: heroes[n - 1].id, seed: undefined });
    } else if (e.key === 'r' || e.key === 'R') {
      // Práctica: recarga el súper y el gadget al instante.
      const h = this.localHero;
      h.superCharge = 1;
      h.gadgetCd = 0;
    }
  }

  private buildPlayers(): PlayerSlotConfig[] {
    const map = CRYSTAL_MINE;
    const [sx, sy] = map.trainingSpawn;
    const players: PlayerSlotConfig[] = [{ team: 0, heroId: this.settings.heroId, isBot: false, name: 'Tú', spawn: { x: sx, y: sy } }];
    // Muñecos de práctica en el equipo rojo (el último camina de lado a lado).
    map.dummySpots.forEach(([x, y], i, all) => {
      const moving = i === all.length - 1;
      players.push({
        team: 1,
        heroId: 'dummy',
        isBot: false,
        isDummy: true,
        patrol: moving,
        name: moving ? 'Muñeco móvil' : 'Muñeco',
        spawn: { x, y },
      });
    });
    return players;
  }

  get localHero(): HeroState {
    return this.world.heroes.find((h) => h.id === this.localId)!;
  }

  private updateZoom(): void {
    const cam = this.cameras.main;
    const w = this.scale.width;
    const h = this.scale.height;
    cam.setSize(w, h);
    cam.setZoom(Math.min(w, h) / (MIN_VISIBLE_TILES * TILE));
  }

  update(time: number, delta: number): void {
    const now = time / 1000;
    const dtReal = Math.min(delta, 100) / 1000;
    this.acc += dtReal;
    let steps = 0;
    while (this.acc >= SIM_DT && steps < 8) {
      const hero = this.localHero;
      this.inputs.set(this.localId, this.desktop.buildInput(hero));
      stepWorld(this.world, this.inputs);
      this.view.handleEvents(this.world.events, now);
      this.acc -= SIM_DT;
      steps++;
    }
    if (steps >= 8) this.acc = 0;
    const alpha = Math.min(1, this.acc / SIM_DT);
    this.lastAlpha = alpha;
    this.view.render(alpha, now);
    this.drawIndicators(alpha);
    this.updateCamera(alpha, dtReal);
  }

  private drawIndicators(alpha: number): void {
    const g = this.indicatorGfx;
    g.clear();
    const h = this.localHero;
    if (!h.alive) {
      this.desktop.cancelAim();
      return;
    }
    const pos = this.view.heroPos(h, alpha);
    const def = getHeroDef(h.defId);
    const d = this.desktop;
    if (d.aiming) {
      const ability = def[d.aiming];
      drawAbilityIndicator(g, ability, pos.x, pos.y, d.aimX, d.aimY, h.facing, d.aiming === 'super' ? 0xffd23f : 0x7ee0ff, 0.95);
    } else if (d.pointerActive) {
      drawAbilityIndicator(g, def.basic, pos.x, pos.y, d.aimX, d.aimY, h.facing, 0xffffff, h.ammo >= 1 ? 0.4 : 0.15);
    }
  }

  private updateCamera(alpha: number, dt: number): void {
    const cam = this.cameras.main;
    const h = this.localHero;
    const pos = this.view.heroPos(h, alpha);
    const tx = pos.x * TILE;
    const ty = pos.y * TILE;
    const k = Math.min(1, dt * 10);
    this.camX += (tx - this.camX) * k;
    this.camY += (ty - this.camY) * k;
    // Limita la cámara al mapa (con un pequeño margen).
    const viewW = cam.width / cam.zoom;
    const viewH = cam.height / cam.zoom;
    const mapW = this.world.map.width * TILE;
    const mapH = this.world.map.height * TILE;
    const margin = TILE * 1.5;
    const cx = viewW >= mapW + margin * 2 ? mapW / 2 : Phaser.Math.Clamp(this.camX, viewW / 2 - margin, mapW - viewW / 2 + margin);
    const cy = viewH >= mapH + margin * 2 ? mapH / 2 : Phaser.Math.Clamp(this.camY, viewH / 2 - margin, mapH - viewH / 2 + margin);
    cam.centerOn(cx, cy);
  }

  get renderAlpha(): number {
    return this.lastAlpha;
  }

  private cleanup(): void {
    this.scale.off('resize', this.updateZoom, this);
    this.input.keyboard?.off('keydown', this.onKey, this);
    this.desktop.destroy();
    this.view.destroy();
    this.scene.stop('HudScene');
  }
}
