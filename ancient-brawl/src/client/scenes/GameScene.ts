import Phaser from 'phaser';
import type { BotBrain } from '../../sim/ai';
import { createBots, updateBots } from '../../sim/ai';
import { SIM_DT } from '../../sim/constants';
import { getHeroDef, playableHeroes } from '../../sim/heroDefs';
import type { CastCommand, PlayerInput } from '../../sim/input';
import { canAct } from '../../sim/status';
import { gemGrabMatch } from '../../sim/match';
import type { HeroState, MatchConfig, ModeKind, PlayerSlotConfig, TeamId, World } from '../../sim/types';
import { createWorld, stepWorld } from '../../sim/world';
import { CRYSTAL_MINE } from '../../data/maps/crystalMine';
import { EventSounds } from '../audio/EventSounds';
import { sfx } from '../audio/Sfx';
import { MIN_VISIBLE_TILES, TILE } from '../config';
import { DesktopInput } from '../input/DesktopInput';
import { TouchInput } from '../input/TouchInput';
import { drawAbilityIndicator } from '../render/Indicators';
import { WorldRenderer } from '../render/WorldRenderer';

export interface GameSceneData {
  mode: ModeKind;
  heroId: string;
  seed?: number;
}

/** Resumen de la partida que recibe la pantalla de resultados. */
export interface MatchSummary {
  heroId: string;
  winner: TeamId | -1;
  localTeam: TeamId;
  teamGems: [number, number];
  duration: number;
  players: {
    name: string;
    defId: string;
    team: TeamId;
    isLocal: boolean;
    kills: number;
    deaths: number;
    damage: number;
    gems: number;
  }[];
}

/** Segundos que se muestra el cartel de fin antes de ir a resultados. */
const END_BANNER_TIME = 3;

/**
 * Escena de juego: corre la simulación a paso fijo (60 Hz) con acumulador y
 * dibuja interpolando. La lógica vive en src/sim; aquí sólo hay entrada,
 * cámara y render.
 */
export class GameScene extends Phaser.Scene {
  world!: World;
  view!: WorldRenderer;
  desktop!: DesktopInput;
  touch!: TouchInput;
  private sounds!: EventSounds;
  localId = -1;
  settings!: GameSceneData;
  private acc = 0;
  private inputs = new Map<number, PlayerInput>();
  /**
   * Lanzamiento pedido justo antes de poder usarse (ej. durante la pausa
   * entre ataques): se guarda un instante para que el toque no se pierda.
   */
  private pendingCast: { cmd: CastCommand; until: number } | null = null;
  private indicatorGfx!: Phaser.GameObjects.Graphics;
  private camX = 0;
  private camY = 0;
  private lastAlpha = 1;
  private bots: BotBrain[] = [];
  /** Pausa (sólo detiene la simulación; el render sigue). */
  paused = false;
  /** Momento (s, reloj real) en que terminó la partida, o -1. */
  endedAt = -1;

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
    this.pendingCast = null;
    this.paused = false;
    this.endedAt = -1;
  }

  create(): void {
    this.world = createWorld(this.buildMatch());
    const local = this.world.heroes.find((h) => !h.isBot && !h.isDummy)!;
    this.localId = local.id;
    this.bots = createBots(this.world);
    this.view = new WorldRenderer(this, this.world, this.localId);
    this.indicatorGfx = this.add.graphics().setDepth(5);
    this.sounds = new EventSounds(this.world, this.localId);
    const canAim = (slot: 'basic' | 'super' | 'gadget') => {
      const h = this.localHero;
      if (!h.alive || this.paused || this.endedAt >= 0) return false;
      return slot === 'super' ? h.superCharge >= 1 : slot === 'gadget' ? h.gadgetCd <= 0 : true;
    };
    this.desktop = new DesktopInput(this);
    this.desktop.canAim = canAim;
    this.touch = new TouchInput(this);
    this.touch.canAim = canAim;
    this.touch.onNotReady = () => sfx.play('empty', 0.6);
    this.touch.onActivate = () => {
      this.desktop.pointerActive = false;
    };
    // Si se mueve un mouse de verdad, se vuelve a los controles de PC.
    this.desktop.onMouse = () => {
      if (this.touch.enabled && !this.touch.busy) this.touch.deactivate();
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
    if (e.key === 'Escape') {
      this.setPaused(!this.paused);
      return;
    }
    if (e.key === 'm' || e.key === 'M') {
      sfx.toggleMuted();
      return;
    }
    if (this.settings.mode !== 'training' || this.paused) return;
    const n = Number.parseInt(e.key, 10);
    const heroes = playableHeroes();
    if (n >= 1 && n <= heroes.length) {
      this.scene.restart({ ...this.settings, heroId: heroes[n - 1].id, seed: undefined });
    } else if (e.key === 'r' || e.key === 'R') {
      this.refillAbilities();
    }
  }

  /** Pausa o reanuda (no se puede pausar con la partida terminada). */
  setPaused(p: boolean): void {
    if (this.endedAt >= 0) return;
    this.paused = p;
    this.acc = 0;
    this.desktop.reset();
    this.touch.cancelAll();
  }

  /** Práctica: recarga el súper y el gadget al instante. */
  refillAbilities(): void {
    if (this.settings.mode !== 'training') return;
    const h = this.localHero;
    h.superCharge = 1;
    h.gadgetCd = 0;
  }

  quitToMenu(): void {
    this.scene.start('MenuScene');
  }

  private buildMatch(): MatchConfig {
    const seed = this.settings.seed!;
    if (this.settings.mode === 'gemGrab') return gemGrabMatch(seed, this.settings.heroId);
    return { mode: 'training', seed, players: this.buildTrainingPlayers() };
  }

  private buildTrainingPlayers(): PlayerSlotConfig[] {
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
    if (!this.paused) this.acc += dtReal;
    let steps = 0;
    while (this.acc >= SIM_DT && steps < 8) {
      const hero = this.localHero;
      updateBots(this.world, this.bots, this.inputs);
      this.inputs.set(this.localId, this.localInput(hero));
      stepWorld(this.world, this.inputs);
      this.view.handleEvents(this.world.events, now);
      this.sounds.handle(this.world.events);
      this.events.emit('simEvents', this.world.events, now);
      this.acc -= SIM_DT;
      steps++;
      if (this.world.mode.ended && this.endedAt < 0) {
        this.endedAt = now;
        this.desktop.cancelAim();
        this.touch.cancelAll();
      }
    }
    if (steps >= 8) this.acc = 0;
    if (this.endedAt >= 0 && now - this.endedAt >= END_BANNER_TIME) {
      this.scene.start('ResultScene', this.summary());
      return;
    }
    const alpha = Math.min(1, this.acc / SIM_DT);
    this.lastAlpha = alpha;
    this.view.render(alpha, now);
    this.drawIndicators(alpha);
    this.updateCamera(alpha, dtReal);
  }

  /** Combina teclado/mouse y táctil en una sola entrada para la simulación. */
  private localInput(hero: HeroState): PlayerInput {
    const d = this.desktop.buildInput(hero);
    const t = this.touch.buildInput(hero);
    const touchMove = t.moveX !== 0 || t.moveY !== 0;
    return {
      moveX: touchMove ? t.moveX : d.moveX,
      moveY: touchMove ? t.moveY : d.moveY,
      aimX: t.hasAim ? t.aimX : d.aimX,
      aimY: t.hasAim ? t.aimY : d.aimY,
      hasAim: t.hasAim || (d.hasAim && !this.touch.enabled),
      cast: this.bufferCast(hero, t.cast ?? d.cast),
    };
  }

  /** Búfer de entrada: guarda el pedido hasta 0.3 s si todavía no se puede lanzar. */
  private bufferCast(hero: HeroState, cmd: CastCommand | null): CastCommand | null {
    const now = this.world.time;
    if (cmd) this.pendingCast = { cmd, until: now + 0.3 };
    const p = this.pendingCast;
    if (!p) return null;
    if (now > p.until || !hero.alive) {
      this.pendingCast = null;
      return null;
    }
    const slot = p.cmd.slot;
    const ready =
      canAct(hero, now) &&
      (slot === 'basic' ? hero.ammo >= 1 && hero.attackLock <= 0 : slot === 'super' ? hero.superCharge >= 1 : hero.gadgetCd <= 0);
    if (!ready) return null;
    this.pendingCast = null;
    return p.cmd;
  }

  private drawIndicators(alpha: number): void {
    const g = this.indicatorGfx;
    g.clear();
    const h = this.localHero;
    if (!h.alive) {
      this.desktop.cancelAim();
      if (this.touch.aiming) this.touch.cancelAll();
      return;
    }
    const pos = this.view.heroPos(h, alpha);
    const def = getHeroDef(h.defId);
    const d = this.desktop;
    const t = this.touch;
    if (t.aiming) {
      const color = t.aiming === 'super' ? 0xffd23f : t.aiming === 'gadget' ? 0x7ee0ff : 0xffffff;
      drawAbilityIndicator(g, def[t.aiming], pos.x, pos.y, t.aimX, t.aimY, h.facing, color, 0.95);
    } else if (d.aiming) {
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

  private summary(): MatchSummary {
    const w = this.world;
    const local = this.localHero;
    return {
      heroId: this.settings.heroId,
      winner: w.mode.winner ?? -1,
      localTeam: local.team,
      teamGems: [w.mode.teamGems[0], w.mode.teamGems[1]],
      duration: w.time,
      players: w.heroes
        .filter((h) => !h.isDummy)
        .map((h) => ({
          name: h.name,
          defId: h.defId,
          team: h.team,
          isLocal: h.id === this.localId,
          kills: h.kills,
          deaths: h.deaths,
          damage: h.damageDealt,
          gems: h.gemsPicked,
        })),
    };
  }

  get renderAlpha(): number {
    return this.lastAlpha;
  }

  private cleanup(): void {
    this.scale.off('resize', this.updateZoom, this);
    this.input.keyboard?.off('keydown', this.onKey, this);
    this.desktop.destroy();
    this.touch.destroy();
    this.view.destroy();
    this.scene.stop('HudScene');
  }
}
