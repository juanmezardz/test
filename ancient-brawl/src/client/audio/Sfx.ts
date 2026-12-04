// Efectos de sonido sintetizados con Web Audio (sin archivos de audio).
// Cada sonido es una pequeña receta de osciladores y ruido filtrado.

export type SfxName =
  | 'shoot'
  | 'bullet'
  | 'fire'
  | 'ice'
  | 'slash'
  | 'cleave'
  | 'hit'
  | 'crit'
  | 'thunk'
  | 'explosion'
  | 'bigExplosion'
  | 'zap'
  | 'laguna'
  | 'charge'
  | 'hook'
  | 'aura'
  | 'blink'
  | 'quake'
  | 'boxBreak'
  | 'stun'
  | 'gem'
  | 'gemEnemy'
  | 'gemDrop'
  | 'death'
  | 'respawn'
  | 'superReady'
  | 'tick'
  | 'alarm'
  | 'victory'
  | 'defeat'
  | 'draw'
  | 'click'
  | 'empty'
  | 'heal';

const STORAGE_KEY = 'ancientBrawl.muted';

/** Separación mínima (s) entre dos reproducciones del mismo sonido. */
const MIN_GAP: Partial<Record<SfxName, number>> = {
  hit: 0.04,
  crit: 0.05,
  explosion: 0.06,
  thunk: 0.05,
  shoot: 0.03,
  ice: 0.03,
  tick: 0.2,
};

interface Voice {
  ctx: AudioContext;
  out: AudioNode;
  t: number;
  vol: number;
}

class SfxEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private last = new Map<SfxName, number>();
  private listeners = new Set<(muted: boolean) => void>();
  muted = false;
  volume = 0.55;

  constructor() {
    try {
      this.muted = localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      // sin almacenamiento
    }
  }

  /**
   * Crea o reanuda el contexto de audio. Los navegadores sólo lo permiten
   * dentro de un gesto del usuario (toque, click o tecla).
   */
  unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      // Compresor suave para que muchas explosiones juntas no saturen.
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      this.master.connect(comp);
      comp.connect(this.ctx.destination);
      const len = Math.floor(this.ctx.sampleRate * 1.0);
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    try {
      localStorage.setItem(STORAGE_KEY, m ? '1' : '0');
    } catch {
      // sin almacenamiento
    }
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.02);
    for (const fn of this.listeners) fn(m);
  }

  toggleMuted(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  onMuteChange(fn: (muted: boolean) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /**
   * Reproduce un sonido.
   * @param vol volumen relativo (0..1), ya atenuado por distancia
   * @param pan paneo estéreo (-1 izquierda .. 1 derecha)
   */
  play(name: SfxName, vol = 1, pan = 0, pitch = 1): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.muted || ctx.state !== 'running' || vol <= 0.01) return;
    const now = ctx.currentTime;
    const gap = MIN_GAP[name] ?? 0.025;
    const prev = this.last.get(name) ?? -1;
    if (now - prev < gap) return;
    this.last.set(name, now);

    let out: AudioNode = this.master;
    if (pan !== 0 && typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      p.connect(this.master);
      out = p;
    }
    const v: Voice = { ctx, out, t: now + 0.005, vol: Math.min(1, vol) };
    RECIPES[name](this, v, pitch);
  }

  // --- Bloques básicos -----------------------------------------------------

  /** Oscilador con barrido de frecuencia y envolvente de ataque/caída. */
  tone(v: Voice, type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0, attack = 0.005): void {
    const { ctx } = v;
    const t = v.t + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * v.vol), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(v.out);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  /** Ruido blanco filtrado (explosiones, golpes, viento). */
  noise(
    v: Voice,
    filter: BiquadFilterType,
    f0: number,
    f1: number,
    dur: number,
    vol: number,
    delay = 0,
    q = 1,
    attack = 0.004,
  ): void {
    const { ctx } = v;
    if (!this.noiseBuf) return;
    const t = v.t + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * v.vol), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(v.out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }
}

type Recipe = (s: SfxEngine, v: Voice, pitch: number) => void;

/** Notas (Hz) para melodías cortas. */
const N = { C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A4: 440, F4: 349.23, D4: 293.66, C6: 1046.5, E6: 1318.5, G6: 1568 };

const RECIPES: Record<SfxName, Recipe> = {
  shoot: (s, v, p) => {
    s.tone(v, 'square', 900 * p, 380 * p, 0.09, 0.12);
    s.noise(v, 'highpass', 2500, 1200, 0.05, 0.08);
  },
  bullet: (s, v) => {
    s.noise(v, 'bandpass', 2400, 500, 0.16, 0.45, 0, 0.8);
    s.tone(v, 'sine', 150, 45, 0.16, 0.5);
  },
  fire: (s, v) => {
    s.noise(v, 'lowpass', 700, 2600, 0.3, 0.5, 0, 1, 0.03);
    s.tone(v, 'sawtooth', 130, 70, 0.28, 0.08);
  },
  ice: (s, v, p) => {
    s.tone(v, 'triangle', 1500 * p, 2300 * p, 0.09, 0.16);
    s.tone(v, 'sine', 2900 * p, 2600 * p, 0.12, 0.08, 0.03);
  },
  slash: (s, v) => {
    s.noise(v, 'highpass', 3500, 900, 0.13, 0.35, 0, 0.7, 0.02);
  },
  cleave: (s, v) => {
    s.noise(v, 'bandpass', 1800, 400, 0.18, 0.4, 0, 0.9, 0.02);
    s.tone(v, 'sine', 110, 60, 0.12, 0.25);
  },
  hit: (s, v, p) => {
    s.tone(v, 'sine', 240 * p, 90 * p, 0.09, 0.4);
    s.noise(v, 'lowpass', 1800, 300, 0.06, 0.25);
  },
  crit: (s, v) => {
    s.tone(v, 'sine', 260, 90, 0.11, 0.5);
    s.noise(v, 'lowpass', 2500, 300, 0.08, 0.3);
    s.tone(v, 'triangle', 1400, 1900, 0.12, 0.18, 0.01);
  },
  thunk: (s, v) => {
    s.noise(v, 'lowpass', 900, 200, 0.07, 0.2);
  },
  explosion: (s, v) => {
    s.noise(v, 'lowpass', 1600, 120, 0.45, 0.55);
    s.tone(v, 'sine', 110, 38, 0.4, 0.5);
  },
  bigExplosion: (s, v) => {
    s.noise(v, 'lowpass', 2200, 80, 0.9, 0.7);
    s.tone(v, 'sine', 90, 28, 0.85, 0.7);
    s.noise(v, 'bandpass', 600, 150, 0.6, 0.3, 0.05, 1.5);
  },
  zap: (s, v) => {
    s.tone(v, 'sawtooth', 1900, 220, 0.22, 0.16);
    s.noise(v, 'bandpass', 3000, 900, 0.2, 0.2, 0, 2);
  },
  laguna: (s, v) => {
    s.tone(v, 'sawtooth', 2400, 60, 0.6, 0.22);
    s.tone(v, 'square', 1200, 50, 0.5, 0.12, 0.02);
    s.noise(v, 'lowpass', 3000, 100, 0.7, 0.6);
    s.tone(v, 'sine', 80, 30, 0.6, 0.6);
  },
  charge: (s, v) => {
    s.tone(v, 'sawtooth', 220, 1800, 0.3, 0.07, 0, 0.2);
    s.noise(v, 'bandpass', 800, 4000, 0.3, 0.12, 0, 3, 0.2);
  },
  hook: (s, v) => {
    s.noise(v, 'bandpass', 900, 2600, 0.22, 0.35, 0, 2, 0.05);
    for (let i = 0; i < 4; i++) s.noise(v, 'highpass', 4000, 3000, 0.03, 0.15, 0.05 + i * 0.05);
  },
  aura: (s, v) => {
    s.noise(v, 'bandpass', 300, 1400, 0.5, 0.45, 0, 1.2, 0.08);
    s.tone(v, 'sawtooth', 90, 140, 0.45, 0.06, 0, 0.1);
  },
  blink: (s, v) => {
    s.tone(v, 'sine', 1100, 2600, 0.08, 0.2);
    s.noise(v, 'highpass', 5000, 2500, 0.08, 0.25);
  },
  quake: (s, v) => {
    s.noise(v, 'lowpass', 500, 60, 0.7, 0.7, 0, 1, 0.02);
    s.tone(v, 'sine', 70, 35, 0.6, 0.6);
    s.noise(v, 'bandpass', 1200, 300, 0.3, 0.25, 0.05, 2);
  },
  boxBreak: (s, v) => {
    s.noise(v, 'bandpass', 900, 300, 0.22, 0.5, 0, 1.4);
    for (let i = 0; i < 3; i++) s.noise(v, 'highpass', 2600, 1500, 0.04, 0.22, 0.04 + i * 0.045);
  },
  stun: (s, v) => {
    s.tone(v, 'triangle', 700, 300, 0.14, 0.3);
    s.tone(v, 'sine', 1800, 2400, 0.25, 0.08, 0.06);
  },
  gem: (s, v, p) => {
    s.tone(v, 'triangle', N.C6 * p, N.C6 * p, 0.08, 0.25);
    s.tone(v, 'triangle', N.E6 * p, N.E6 * p, 0.08, 0.25, 0.06);
    s.tone(v, 'triangle', N.G6 * p, N.G6 * p, 0.14, 0.25, 0.12);
  },
  gemEnemy: (s, v) => {
    s.tone(v, 'triangle', N.E5, N.E5, 0.08, 0.18);
    s.tone(v, 'triangle', N.C5, N.C5, 0.12, 0.18, 0.07);
  },
  gemDrop: (s, v) => {
    s.tone(v, 'triangle', N.G6, N.G6, 0.07, 0.2);
    s.tone(v, 'triangle', N.E6, N.E6, 0.07, 0.2, 0.06);
    s.tone(v, 'triangle', N.C6, N.C6, 0.07, 0.2, 0.12);
    s.tone(v, 'triangle', N.G5, N.G5, 0.16, 0.2, 0.18);
  },
  death: (s, v) => {
    s.tone(v, 'square', 520, 90, 0.45, 0.14);
    s.noise(v, 'lowpass', 1500, 100, 0.4, 0.35);
  },
  respawn: (s, v) => {
    s.tone(v, 'sine', 440, 880, 0.25, 0.25, 0, 0.05);
    s.tone(v, 'triangle', 880, 1320, 0.2, 0.12, 0.12);
  },
  superReady: (s, v) => {
    s.tone(v, 'triangle', 660, 1320, 0.22, 0.25);
    s.tone(v, 'sine', 1980, 1980, 0.3, 0.12, 0.12);
  },
  tick: (s, v, p) => {
    s.tone(v, 'sine', 1000 * p, 1000 * p, 0.07, 0.3);
  },
  alarm: (s, v, p) => {
    s.tone(v, 'square', 660 * p, 660 * p, 0.12, 0.22);
    s.tone(v, 'square', 880 * p, 880 * p, 0.16, 0.22, 0.14);
  },
  victory: (s, v) => {
    const notes = [N.C5, N.E5, N.G5, N.C6];
    notes.forEach((f, i) => s.tone(v, 'triangle', f, f, i === 3 ? 0.6 : 0.16, 0.3, i * 0.13));
    s.tone(v, 'sine', N.E6, N.E6, 0.6, 0.1, 0.39);
  },
  defeat: (s, v) => {
    const notes = [N.A4, N.F4, N.D4];
    notes.forEach((f, i) => s.tone(v, 'sawtooth', f, f * 0.98, i === 2 ? 0.7 : 0.25, 0.24, i * 0.24, 0.02));
  },
  draw: (s, v) => {
    s.tone(v, 'triangle', N.G5, N.G5, 0.2, 0.25);
    s.tone(v, 'triangle', N.G5, N.G5, 0.35, 0.25, 0.22);
  },
  click: (s, v) => {
    s.tone(v, 'sine', 700, 500, 0.05, 0.2);
  },
  empty: (s, v) => {
    s.tone(v, 'square', 170, 120, 0.07, 0.1);
  },
  heal: (s, v) => {
    s.tone(v, 'sine', 520, 780, 0.22, 0.12, 0, 0.04);
  },
};

/** Motor de sonido único para todo el juego. */
export const sfx = new SfxEngine();

/** Desbloquea el audio con el primer gesto del usuario (requisito de los navegadores). */
export function installAudioUnlock(): void {
  const unlock = () => sfx.unlock();
  for (const ev of ['pointerdown', 'touchend', 'keydown']) window.addEventListener(ev, unlock, { capture: true, passive: true });
}
