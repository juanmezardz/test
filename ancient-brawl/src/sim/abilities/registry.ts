// Registro: tipo de habilidad (kind) -> función que la ejecuta.
// Para un tipo NUEVO: crea su archivo en esta carpeta y agrégalo aquí.

import type { AbilityKind } from '../defs';
import type { Executor } from './common';
import { castArea, castAura } from './area';
import { castCone } from './cone';
import { castHook, castProjectile } from './projectile';

export const EXECUTORS: Partial<Record<AbilityKind, Executor>> = {
  projectile: castProjectile,
  hook: castHook,
  cone: castCone,
  area: castArea,
  aura: castAura,
};
