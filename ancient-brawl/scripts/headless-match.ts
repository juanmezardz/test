// Corre partidas de Atrapagemas SOLO con bots, sin navegador ni Phaser, para
// probar la IA y el balance. Uso:
//   npm run sim            (6 partidas)
//   npm run sim -- 20      (20 partidas)
//   npm run sim -- 5 1234  (5 partidas empezando en la semilla 1234)

import { createBots, updateBots } from '../src/sim/ai';
import { getHeroDef } from '../src/sim/heroDefs';
import type { PlayerInput } from '../src/sim/input';
import { gemGrabMatch } from '../src/sim/match';
import { createWorld, stepWorld } from '../src/sim/world';

// Sin depender de @types/node: sólo necesitamos los argumentos.
declare const process: { argv: string[] };

const matches = Number(process.argv[2] ?? 6);
const firstSeed = Number(process.argv[3] ?? 1000);
const TEAM = ['Azul', 'Rojo'];

interface HeroStats {
  casts: Record<string, number>;
  moved: number;
}

let wins = [0, 0, 0];
let byCountdown = 0;
const heroWins = new Map<string, { played: number; won: number; kills: number; deaths: number; dmg: number }>();
const t0 = Date.now();

for (let i = 0; i < matches; i++) {
  const seed = firstSeed + i;
  const world = createWorld(gemGrabMatch(seed, null));
  const bots = createBots(world);
  const inputs = new Map<number, PlayerInput>();
  const stats = new Map<number, HeroStats>();
  for (const h of world.heroes) stats.set(h.id, { casts: { basic: 0, super: 0, gadget: 0 }, moved: 0 });
  let countdowns = 0;
  const maxTicks = 60 * 240;
  while (!world.mode.ended && world.tick < maxTicks) {
    updateBots(world, bots, inputs);
    stepWorld(world, inputs);
    for (const e of world.events) {
      // (Omnislash emite un 'cast' por golpe: sólo contamos el lanzamiento real.)
      if (e.t === 'cast' && e.kind === getHeroDef(world.heroes.find((h) => h.id === e.id)!.defId)[e.slot].kind) {
        stats.get(e.id)!.casts[e.slot]++;
      }
      if (e.t === 'countdown' && e.team !== -1) countdowns++;
    }
    for (const h of world.heroes) {
      if (!Number.isFinite(h.x) || !Number.isFinite(h.y)) throw new Error(`Posición inválida: ${h.name}`);
      stats.get(h.id)!.moved += Math.hypot(h.x - h.prevX, h.y - h.prevY);
    }
  }
  const m = world.mode;
  const winner = m.winner;
  wins[winner === null || winner === -1 ? 2 : winner]++;
  const endedByCountdown = m.ended && m.countdownTeam !== -1 && winner === m.countdownTeam;
  if (endedByCountdown) byCountdown++;
  console.log(
    `\n#${i + 1} semilla ${seed}: ${winner === null ? 'SIN TERMINAR' : winner === -1 ? 'EMPATE' : 'gana ' + TEAM[winner]}` +
      ` en ${world.time.toFixed(0)} s (${endedByCountdown ? 'cuenta regresiva' : 'tiempo'}) · gemas ${m.teamGems[0]}-${m.teamGems[1]}` +
      ` · gemas salidas ${m.gemsSpawned} · cuentas regresivas ${countdowns}`,
  );
  for (const h of world.heroes) {
    const s = stats.get(h.id)!;
    const name = getHeroDef(h.defId).name.padEnd(15);
    console.log(
      `   ${TEAM[h.team].padEnd(5)} ${name} K ${String(h.kills).padStart(2)} M ${String(h.deaths).padStart(2)}` +
        ` daño ${String(h.damageDealt).padStart(6)} gemas ${String(h.gemsPicked).padStart(2)}` +
        ` · básicos ${String(s.casts.basic).padStart(3)} súper ${s.casts.super} gadget ${String(s.casts.gadget).padStart(2)}` +
        ` · recorrió ${s.moved.toFixed(0)} tiles`,
    );
    const hw = heroWins.get(h.defId) ?? { played: 0, won: 0, kills: 0, deaths: 0, dmg: 0 };
    hw.played++;
    if (winner === h.team) hw.won++;
    hw.kills += h.kills;
    hw.deaths += h.deaths;
    hw.dmg += h.damageDealt;
    heroWins.set(h.defId, hw);
  }
}

console.log(`\n=== ${matches} partidas en ${((Date.now() - t0) / 1000).toFixed(1)} s ===`);
console.log(`Azul ${wins[0]} · Rojo ${wins[1]} · Empates ${wins[2]} · por cuenta regresiva: ${byCountdown}`);
for (const [id, w] of [...heroWins].sort((a, b) => b[1].won / b[1].played - a[1].won / a[1].played)) {
  console.log(
    `  ${getHeroDef(id).name.padEnd(15)} victorias ${((100 * w.won) / w.played).toFixed(0).padStart(3)}% (${w.played} partidas)` +
      ` · K/M ${(w.kills / w.played).toFixed(1)}/${(w.deaths / w.played).toFixed(1)} · daño medio ${(w.dmg / w.played).toFixed(0)}`,
  );
}
