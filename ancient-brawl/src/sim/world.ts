// Mundo de simulación: creación y paso fijo (stepWorld). No depende de Phaser:
// el mismo código puede correr en un servidor o en Node (ver scripts/).

import { CRYSTAL_MINE } from '../data/maps/crystalMine';
import type { MapDef } from '../data/maps/types';
import { updateProjectiles } from './abilities/projectile';
import { updateZones } from './abilities/area';
import { updateBeams } from './abilities/beam';
import { updateChannels } from './abilities/channel';
import { updateChains } from './abilities/dash';
import { updateWalls } from './abilities/wall';
import { SIM_DT } from './constants';
import { compact } from './entities';
import { createMapState } from './grid';
import { applyInput, createHero, respawnHero, updateForcedMove, updateHeroTimers } from './heroes';
import type { PlayerInput } from './input';
import { emptyInput } from './input';
import { createModeState, dummyInput, updateMode } from './modes/mode';
import { createRng } from './rng';
import type { MatchConfig, World } from './types';
import { updateVisibility } from './visibility';

export function createWorld(config: MatchConfig, mapDef: MapDef = CRYSTAL_MINE): World {
  const map = createMapState(mapDef);
  const world: World = {
    tick: 0,
    time: 0,
    dt: SIM_DT,
    rng: createRng(config.seed),
    nextId: 1,
    config,
    map,
    heroes: [],
    projectiles: [],
    zones: [],
    beams: [],
    walls: [],
    gems: [],
    mode: createModeState(config.mode),
    events: [],
  };
  const used = [0, 0];
  for (const p of config.players) {
    const spots = map.spawns[p.team];
    const spawn = p.spawn ?? spots[used[p.team]++ % spots.length];
    world.heroes.push(createHero(world, p, spawn));
  }
  updateVisibility(world);
  return world;
}

const NO_INPUT = emptyInput();

/**
 * Avanza la simulación un tick fijo (SIM_DT). `inputs` lleva la entrada de
 * cada héroe controlado (jugador o bot) indexada por id de héroe.
 * Los eventos del tick quedan en world.events hasta el próximo paso.
 */
export function stepWorld(world: World, inputs: ReadonlyMap<number, PlayerInput>): void {
  world.events.length = 0;
  if (world.mode.ended) return;
  world.tick++;
  world.time = world.tick * world.dt;

  for (const h of world.heroes) {
    h.prevX = h.x;
    h.prevY = h.y;
  }
  for (const g of world.gems) {
    g.prevX = g.x;
    g.prevY = g.y;
  }

  // 1) Movimiento forzado y entrada de cada héroe.
  for (const h of world.heroes) {
    if (!h.alive) continue;
    updateForcedMove(world, h);
    const input = inputs.get(h.id) ?? (h.isDummy ? dummyInput(world, h) : NO_INPUT);
    applyInput(world, h, input);
  }

  // 2) Canalizaciones, cadenas (Omnislash) y entidades de habilidades.
  updateChannels(world);
  updateChains(world);
  updateProjectiles(world);
  updateZones(world);
  updateBeams(world);
  updateWalls(world);

  // 3) Temporizadores de héroes y reapariciones.
  for (const h of world.heroes) {
    if (h.alive) updateHeroTimers(world, h);
    else if (world.time >= h.respawnAt) respawnHero(world, h);
  }

  // 4) Reglas del modo y visibilidad.
  updateMode(world);
  updateVisibility(world);

  for (const h of world.heroes) {
    h.vx = (h.x - h.prevX) / world.dt;
    h.vy = (h.y - h.prevY) / world.dt;
  }

  compact(world.projectiles);
  compact(world.zones);
  compact(world.beams);
  compact(world.walls);
  compact(world.gems);
}
