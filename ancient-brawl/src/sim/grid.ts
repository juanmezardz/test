// Mapa de tiles: parseo, consultas de colisión y raycast (DDA).

import type { MapDef } from '../data/maps/types';
import type { MapState, World } from './types';
import { Tile } from './types';

const CHAR_TO_TILE: Record<string, Tile> = {
  '.': Tile.Floor,
  '#': Tile.Wall,
  X: Tile.Box,
  '*': Tile.Bush,
  '~': Tile.Water,
};

export function createMapState(def: MapDef): MapState {
  const height = def.tiles.length;
  const width = def.tiles[0]?.length ?? 0;
  if (width === 0 || height === 0) throw new Error(`Mapa ${def.id} vacío`);
  const tiles = new Uint8Array(width * height);
  def.tiles.forEach((row, y) => {
    if (row.length !== width) {
      throw new Error(`Mapa ${def.id}: la fila ${y} mide ${row.length} y debería medir ${width}`);
    }
    for (let x = 0; x < width; x++) {
      const t = CHAR_TO_TILE[row[x]];
      if (t === undefined) throw new Error(`Mapa ${def.id}: carácter desconocido '${row[x]}' en (${x}, ${y})`);
      tiles[y * width + x] = t;
    }
  });
  const toVec = ([x, y]: [number, number]) => ({ x, y });
  return {
    name: def.name,
    width,
    height,
    tiles,
    spawns: [def.spawns.blue.map(toVec), def.spawns.red.map(toVec)],
    gemMine: toVec(def.gemMine),
    dummySpots: def.dummySpots.map(toVec),
    version: 0,
  };
}

/** Tile en coordenadas de tile. Fuera del mapa se considera muro. */
export function tileAt(map: MapState, tx: number, ty: number): Tile {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return Tile.Wall;
  return map.tiles[ty * map.width + tx] as Tile;
}

/** Tile en coordenadas de mundo. */
export function tileAtPos(map: MapState, x: number, y: number): Tile {
  return tileAt(map, Math.floor(x), Math.floor(y));
}

export function blocksMove(t: Tile): boolean {
  return t === Tile.Wall || t === Tile.Box || t === Tile.Water;
}

export function blocksShot(t: Tile): boolean {
  return t === Tile.Wall || t === Tile.Box;
}

export function isBushAt(map: MapState, x: number, y: number): boolean {
  return tileAtPos(map, x, y) === Tile.Bush;
}

/** Rompe una pared destructible. Devuelve true si había una. */
export function destroyBox(world: World, tx: number, ty: number): boolean {
  const map = world.map;
  if (tileAt(map, tx, ty) !== Tile.Box) return false;
  map.tiles[ty * map.width + tx] = Tile.Floor;
  map.version++;
  world.events.push({ t: 'tile', tx, ty });
  return true;
}

export interface RayHit {
  /** Fracción del segmento [0,1] donde golpea. */
  t: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  tile: Tile;
}

/**
 * Recorre los tiles atravesados por el segmento (x0,y0)-(x1,y1) (algoritmo DDA)
 * y devuelve el primero para el que `solid` es verdadero. `solid` puede tener
 * efectos secundarios (p. ej. romper cajas y devolver false para seguir).
 */
export function raycast(
  map: MapState,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  solid: (tile: Tile, tx: number, ty: number) => boolean,
): RayHit | null {
  const dx = x1 - x0;
  const dy = y1 - y0;
  let tx = Math.floor(x0);
  let ty = Math.floor(y0);
  const startTile = tileAt(map, tx, ty);
  if (solid(startTile, tx, ty)) return { t: 0, x: x0, y: y0, tx, ty, tile: startTile };
  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
  const tDeltaX = stepX !== 0 ? Math.abs(1 / dx) : Infinity;
  const tDeltaY = stepY !== 0 ? Math.abs(1 / dy) : Infinity;
  let tMaxX = stepX > 0 ? (tx + 1 - x0) / dx : stepX < 0 ? (tx - x0) / dx : Infinity;
  let tMaxY = stepY > 0 ? (ty + 1 - y0) / dy : stepY < 0 ? (ty - y0) / dy : Infinity;
  // Límite de seguridad para no iterar infinito con datos raros.
  for (let i = 0; i < 512; i++) {
    let t: number;
    if (tMaxX < tMaxY) {
      t = tMaxX;
      tMaxX += tDeltaX;
      tx += stepX;
    } else {
      t = tMaxY;
      tMaxY += tDeltaY;
      ty += stepY;
    }
    if (t > 1) return null;
    const tile = tileAt(map, tx, ty);
    if (solid(tile, tx, ty)) return { t, x: x0 + dx * t, y: y0 + dy * t, tx, ty, tile };
  }
  return null;
}

/** ¿Hay línea de tiro libre (sin muros ni cajas) entre dos puntos? */
export function hasLineOfFire(map: MapState, x0: number, y0: number, x1: number, y1: number): boolean {
  return raycast(map, x0, y0, x1, y1, blocksShot) === null;
}
