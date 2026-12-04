/**
 * Definición de un mapa en texto. Cada string es una fila (de arriba hacia
 * abajo) y cada carácter un tile:
 *
 *   .  suelo
 *   #  muro sólido (bloquea movimiento y disparos)
 *   X  pared destructible (como un muro, pero los súpers la rompen)
 *   *  arbusto (te esconde)
 *   ~  agua (no se camina, pero se dispara por encima)
 *
 * Coordenadas: x hacia la derecha, y hacia abajo, en tiles. El centro de un
 * tile (tx, ty) está en (tx + 0.5, ty + 0.5).
 */
export interface MapDef {
  id: string;
  name: string;
  tiles: string[];
  /** Puntos de aparición: azul (abajo) y rojo (arriba). */
  spawns: { blue: [number, number][]; red: [number, number][] };
  /** Centro de la mina de gemas. */
  gemMine: [number, number];
  /** Modo práctica: dónde aparece el jugador y dónde están los muñecos. */
  trainingSpawn: [number, number];
  dummySpots: [number, number][];
}
