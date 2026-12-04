// Parámetros de "dificultad" de los bots. Súbelos o bájalos para hacerlos
// más torpes o más precisos.

export const BOT_TUNING = {
  /** Cada cuánto toma decisiones (s, mínimo y máximo). */
  thinkInterval: [0.1, 0.2] as const,
  /** Tiempo de reacción al ver a un enemigo nuevo (s). */
  reaction: [0.22, 0.45] as const,
  /** Error de puntería: desviación estándar del ángulo (radianes). */
  aimNoise: 0.07,
  /** Error extra si el objetivo se mueve rápido. */
  aimNoiseMoving: 0.05,
  /** Fracción de la predicción de movimiento que usa (1 = perfecta). */
  lead: [0.45, 1.0] as const,
  /** Pausa entre disparos básicos (s). */
  shotGap: [0.2, 0.6] as const,
  /** Probabilidad de intentar esquivar algo que viene hacia él. */
  dodgeChance: 0.4,
  /** Umbral de "vale la pena" para la súper y el gadget (ver tactics.ts). */
  superThreshold: 0.85,
  gadgetThreshold: 0.35,
  /** Segundos con la súper lista a partir de los cuales baja su exigencia. */
  superPatience: 20,
};
