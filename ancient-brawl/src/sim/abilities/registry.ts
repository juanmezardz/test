// Registro: tipo de habilidad (kind) -> función que la ejecuta.
// Para un tipo NUEVO: crea su archivo en esta carpeta, agrega el tipo a
// AbilityDef (src/sim/defs.ts) y regístralo aquí. TypeScript exige que todos
// los tipos tengan ejecutor.

import type { AbilityKind } from '../defs';
import type { Executor } from './common';
import { castArea, castAura } from './area';
import { castBeam } from './beam';
import { castChannel } from './channel';
import { castCone } from './cone';
import { castDash } from './dash';
import { castHook, castProjectile } from './projectile';
import { castWall } from './wall';

export const EXECUTORS: Record<AbilityKind, Executor> = {
  projectile: castProjectile,
  hook: castHook,
  cone: castCone,
  area: castArea,
  aura: castAura,
  dash: castDash,
  channel: castChannel,
  beam: castBeam,
  wall: castWall,
};
