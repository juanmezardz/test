import { getHeroDef } from '../../sim/heroDefs';
import type { HeroState, SimEvent, World } from '../../sim/types';
import { sfx, type SfxName } from './Sfx';

/** Sonido al lanzar cada habilidad, según su `fx` (null = lo pone otro evento). */
const CAST_SOUND: Record<string, SfxName | null> = {
  ice: 'ice',
  bullet: 'bullet',
  fireWave: 'fire',
  cleave: 'cleave',
  slash: 'slash',
  hook: 'hook',
  rot: 'aura',
  bladeFury: 'aura',
  omnislash: 'slash',
  laguna: 'charge',
  lsa: 'charge',
  shrapnel: 'shoot',
  freezingField: 'aura',
  assassinate: 'charge',
  frostbite: null,
  echo: null,
  totem: null,
  fissure: null,
};

/** Sonido de las zonas que explotan, según su `fx`. */
const ZONE_SOUND: Record<string, SfxName | null> = {
  frost: 'ice',
  lsa: 'explosion',
  echo: 'bigExplosion',
  totem: 'cleave',
  shrapnel: 'explosion',
  aftershock: 'thunk',
  rot: null,
  bladeFury: null,
};

/**
 * Traduce los eventos de la simulación a sonidos, atenuados por la distancia
 * al héroe local y paneados a izquierda/derecha. No suena lo que el equipo
 * local no puede ver (enemigos escondidos en arbustos).
 */
export class EventSounds {
  private readonly localTeam: number;

  constructor(
    private world: World,
    private localId: number,
  ) {
    const local = world.heroes.find((h) => h.id === localId);
    this.localTeam = local ? local.team : 0;
  }

  private hero(id: number): HeroState | undefined {
    return this.world.heroes.find((h) => h.id === id);
  }

  private seen(h: HeroState | undefined): boolean {
    return !!h && (h.team === this.localTeam || h.visibleTo[this.localTeam]);
  }

  /** Reproduce un sonido ubicado en el mundo (tiles). */
  private at(name: SfxName, x: number, y: number, vol = 1, pitch = 1): void {
    const l = this.hero(this.localId);
    if (!l) return sfx.play(name, vol, 0, pitch);
    const dx = x - l.x;
    const dy = y - l.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    const fall = d <= 5 ? 1 : Math.max(0, 1 - (d - 5) / 14);
    sfx.play(name, vol * fall, Math.max(-0.75, Math.min(0.75, dx / 12)), pitch);
  }

  handle(events: readonly SimEvent[]): void {
    for (const e of events) {
      switch (e.t) {
        case 'cast': {
          const h = this.hero(e.id);
          if (!this.seen(h)) break;
          const name = CAST_SOUND[e.fx];
          if (name === null) break;
          const own = e.id === this.localId;
          this.at(name ?? (e.kind === 'cone' ? 'slash' : 'shoot'), e.x, e.y, own ? 0.9 : 0.6);
          break;
        }
        case 'channel': {
          // Assassinate: el disparo sale al terminar la canalización.
          if (e.state !== 'end') break;
          const h = this.hero(e.id);
          if (!h || !this.seen(h)) break;
          if (getHeroDef(h.defId).super.fx === 'assassinate') this.at('bullet', h.x, h.y, 1, 0.75);
          break;
        }
        case 'damage': {
          if (e.dot) break;
          const target = this.hero(e.id);
          const mine = e.id === this.localId || e.src === this.localId;
          if (!mine && !this.seen(target)) break;
          this.at(e.crit ? 'crit' : 'hit', e.x, e.y, mine ? 0.9 : 0.45, e.id === this.localId ? 0.8 : 1);
          break;
        }
        case 'projEnd':
          if (e.reason === 'wall') this.at('thunk', e.x, e.y, 0.5);
          break;
        case 'zone': {
          const name = ZONE_SOUND[e.fx];
          if (name === null) break;
          const pitch = e.fx === 'frost' ? 0.8 + Math.random() * 0.5 : 1;
          this.at(name ?? (e.slot === 'super' ? 'bigExplosion' : 'explosion'), e.x, e.y, e.fx === 'frost' ? 0.55 : 0.85, pitch);
          break;
        }
        case 'beam':
          this.at(e.fx === 'laguna' ? 'laguna' : e.fx === 'frostbite' ? 'ice' : 'zap', e.x2, e.y2, 0.9, e.fx === 'frostbite' ? 0.6 : 1);
          break;
        case 'death':
          this.at('death', e.x, e.y, e.id === this.localId ? 1 : 0.75, e.id === this.localId ? 0.8 : 1);
          break;
        case 'respawn':
          if (e.id === this.localId) sfx.play('respawn', 0.8);
          break;
        case 'tile':
          this.at('boxBreak', e.tx + 0.5, e.ty + 0.5, 0.8);
          break;
        case 'status': {
          if (e.status !== 'stun' && e.status !== 'root') break;
          const h = this.hero(e.id);
          if (!h || !this.seen(h)) break;
          this.at(e.status === 'stun' ? 'stun' : 'ice', h.x, h.y, 0.6, e.status === 'root' ? 0.7 : 1);
          break;
        }
        case 'blink':
          this.at('blink', e.x2, e.y2, 0.6);
          break;
        case 'wallUp':
          this.at('quake', (e.ax + e.bx) / 2, (e.ay + e.by) / 2, 0.9);
          break;
        case 'gem': {
          if (e.kind === 'pickup') {
            const h = this.hero(e.id);
            if (!h || !this.seen(h)) break;
            if (h.team === this.localTeam) this.at('gem', e.x, e.y, e.id === this.localId ? 0.9 : 0.5);
            else this.at('gemEnemy', e.x, e.y, 0.5);
          } else if (e.kind === 'drop') {
            this.at('gemDrop', e.x, e.y, 0.8);
          }
          break;
        }
        case 'countdown':
          if (e.team !== -1) sfx.play('alarm', 0.8, 0, e.team === this.localTeam ? 1.2 : 0.8);
          break;
        case 'end':
          sfx.play(e.winner === -1 ? 'draw' : e.winner === this.localTeam ? 'victory' : 'defeat', 1);
          break;
        case 'castFail':
          if (e.id === this.localId) sfx.play('empty', 0.7);
          break;
        default:
          break;
      }
    }
  }
}
