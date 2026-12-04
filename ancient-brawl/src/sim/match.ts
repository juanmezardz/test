// Armado de partidas: qué héroes juegan en cada equipo.

import { playableHeroes } from './heroDefs';
import { createRng, shuffle } from './rng';
import type { MatchConfig, PlayerSlotConfig } from './types';

/**
 * Atrapagemas 3v3. El jugador (si hay) va en el equipo azul con 2 bots de
 * héroes distintos al suyo; el equipo rojo son 3 bots de héroes distintos
 * entre sí. Con `playerHeroId = null` juegan 6 bots (pruebas headless).
 */
export function gemGrabMatch(seed: number, playerHeroId: string | null): MatchConfig {
  const rng = createRng((seed ^ 0x5bd1e995) >>> 0);
  const ids = playableHeroes().map((h) => h.id);
  const allies = shuffle(rng, ids.filter((id) => id !== playerHeroId));
  const enemies = shuffle(rng, [...ids]);
  const blue: PlayerSlotConfig[] = [];
  if (playerHeroId) {
    // El jugador aparece en el punto del medio (2º de la lista de spawns).
    blue.push({ team: 0, heroId: allies[0], isBot: true });
    blue.push({ team: 0, heroId: playerHeroId, isBot: false, name: 'Tú' });
    blue.push({ team: 0, heroId: allies[1], isBot: true });
  } else {
    for (let i = 0; i < 3; i++) blue.push({ team: 0, heroId: allies[i], isBot: true });
  }
  const red: PlayerSlotConfig[] = [0, 1, 2].map((i) => ({ team: 1, heroId: enemies[i], isBot: true }));
  return { mode: 'gemGrab', seed, players: [...blue, ...red] };
}
