# Ancient Brawl

Prototipo jugable de un brawler top-down 3v3 de partidas cortas (estilo Brawl Stars)
con héroes cuyas habilidades están inspiradas en Dota 2.

- **Phaser 3 + TypeScript + Vite**, sin backend y **sin assets externos**: todo se dibuja con
  formas geométricas y partículas, y los sonidos se sintetizan con Web Audio.
- Funciona en navegador de escritorio (teclado + mouse) y en celular (táctil).
- La **simulación está separada del render** (`src/sim` no conoce Phaser), así que más adelante
  se puede mover a un servidor autoritativo (Colyseus o similar).

---

## Cómo correrlo

Requisitos: **Node.js 20.19+ o 22.12+** (lo pide Vite 8) y npm.

```bash
cd ancient-brawl
npm install
npm run dev
```

Abre <http://localhost:5173>. El servidor escucha en toda la red (`--host`), así que desde el
celular, conectado al mismo Wi-Fi, puedes entrar a `http://<IP-de-tu-PC>:5173` (Vite muestra
la dirección "Network" al arrancar).

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo con recarga automática. |
| `npm run build` | Revisa tipos y genera la versión optimizada en `dist/`. |
| `npm run preview` | Sirve lo que quedó en `dist/` (para probar el build). |
| `npm run typecheck` | Sólo revisa tipos con TypeScript. |
| `npm run sim -- 200` | Juega 200 partidas **sólo con bots, sin navegador**, y muestra victorias por equipo y por héroe. Sirve para balancear. Un segundo número fija la semilla inicial: `npm run sim -- 20 1234`. |

---

## Cómo se juega

**Menú:** eliges héroe (clic/toque en la tarjeta, flechas o teclas 1–6) y modo:

- **Atrapagemas 3v3** (el modo principal). Cada 7 s aparece una gema en la mina del centro. El
  equipo que junte **10 gemas** y las mantenga **15 s** gana; si baja de 10, la cuenta se cancela.
  Al morir sueltas tus gemas. Reapareces a los 3 s. Si se acaban los 2:30 gana quien tenga más
  gemas (o empate). Tú controlas un héroe y el resto son bots.
- **Práctica**: tú solo contra muñecos que se curan, para probar los héroes.

**Mecánicas base:**

- Básico con **3 cargas de munición** que se recargan solas (cada héroe a su ritmo).
- El daño del básico **carga la súper**. El **gadget** tiene enfriamiento (~15 s). Cada héroe
  tiene una **pasiva**.
- Tras **3 s sin atacar ni recibir daño** te regeneras.
- **Arbustos**: te esconden. Te ven si un enemigo está muy cerca o si atacas.
- **Muros** sólidos, **cajas** destructibles (las rompen las súpers) y **agua** (no se camina,
  pero se dispara por encima).
- Apuntado: arrastrar para apuntar; **toque o clic rápido = auto-apuntado** al enemigo más
  cercano dentro del alcance. Se dibujan indicadores de alcance y área.

### Controles en PC

| Acción | Tecla |
| --- | --- |
| Moverse | `WASD` o flechas |
| Apuntar | Mouse |
| Ataque básico | Clic izquierdo |
| Súper | Clic derecho o `Espacio` |
| Gadget | `E` |
| Pausa | `Esc` |
| Silenciar / activar sonido | `M` |
| *(Práctica)* cambiar de héroe | `1`–`6` |
| *(Práctica)* recargar súper y gadget | `R` |
| *(Práctica)* ocultar la ayuda | `H` |

### Controles en celular

- **Mitad izquierda de la pantalla:** joystick de movimiento (aparece donde apoyas el dedo).
- **Joystick de ataque (abajo a la derecha):** arrastra para apuntar y **suelta para disparar**.
  Un toque rápido dispara con auto-apuntado. Si vuelves al centro antes de soltar, se cancela.
  Los arcos alrededor muestran la munición.
- **Botones de súper y gadget:** funcionan igual que el ataque (toque = auto, arrastrar = apuntar).
  En habilidades con punto de destino, la distancia del arrastre es la distancia del lanzamiento.
- Botón de pausa arriba a la derecha. En el menú hay botones de sonido y pantalla completa
  (en Android también bloquea la orientación horizontal, que es la más cómoda).

El juego cambia solo entre controles de mouse y táctiles según lo último que usaste.

---

## Héroes

Todos los números están en [`src/data/heroes.ts`](src/data/heroes.ts).

| Héroe | Rol | Vida | Básico | Súper | Gadget | Pasiva |
| --- | --- | --- | --- | --- | --- | --- |
| Pudge | Tanque | 6000 | Cuchillazo (cono) | Meat Hook (gancho que te jala) | Rot (aura de daño y lentitud) | Flesh Heap: +vida máxima por eliminación |
| Crystal Maiden | Control | 3500 | Crystal Nova (proyectil que ralentiza) | Freezing Field (canalización con explosiones de hielo) | Frostbite (enraíza al más cercano) | Arcane Aura: aliados cercanos recargan más rápido |
| Sniper | Tirador | 2900 | Disparo de largo alcance | Assassinate (apunta 1 s y dispara bala teledirigida) | Shrapnel (zona que daña y ralentiza) | Headshot: cada 4.º disparo hace más daño y empuja |
| Juggernaut | Asesino | 4600 | Tajo (cono rápido) | Omnislash (salta entre enemigos golpeando) | Blade Fury (giro inmune a control) | Blade Dance: probabilidad de crítico |
| Lina | Maga | 3000 | Dragon Slave (onda que atraviesa) | Laguna Blade (rayo de daño enorme) | Light Strike Array (área que aturde) | Fiery Soul: cada habilidad da velocidad |
| Earthshaker | Iniciador | 5200 | Enchant Totem (golpe en área al frente) | Echo Slam (más daño cuantos más enemigos) | Fissure (grieta que hace daño y deja un muro temporal) | Aftershock: cada habilidad suelta una onda que aturde |

Mapeo Dota 2 → Brawl: el **básico** es la habilidad más "spameable", la **súper** es la
definitiva, el **gadget** es otra activa y la **pasiva** es la pasiva o aura del héroe.

Balance actual (300 partidas bot contra bot con `npm run sim -- 300`): todos los héroes quedan
entre ~43 % y ~56 % de victorias. Ten en cuenta que esto mide también qué tan bien los bots
juegan cada héroe, no sólo sus números.

---

## Estructura del proyecto

```
ancient-brawl/
├── index.html                 Página base (canvas a pantalla completa, sin zoom táctil)
├── vite.config.ts
├── scripts/
│   └── headless-match.ts      `npm run sim`: partidas sólo de bots en Node, para balancear
└── src/
    ├── main.ts                Arranque de Phaser: escenas, escala y desbloqueo del audio
    ├── data/                  ← DATOS editables (no hace falta tocar código para balancear)
    │   ├── heroes.ts          Los 6 héroes: vida, velocidad, recarga, habilidades, pasiva, IA
    │   └── maps/
    │       ├── types.ts       Formato del mapa (leyenda de caracteres)
    │       └── crystalMine.ts El mapa de 30×40 tiles dibujado como texto
    ├── sim/                   ← SIMULACIÓN PURA (sin Phaser, corre en navegador o en Node)
    │   ├── index.ts           API pública: createWorld, stepWorld, tipos…
    │   ├── world.ts           Crea el mundo y avanza un tick fijo (60 Hz)
    │   ├── input.ts           PlayerInput / CastCommand: lo único que entra a la simulación
    │   ├── types.ts           Estado (World, HeroState, proyectiles, zonas…) y SimEvent
    │   ├── defs.ts            Esquema de datos de héroes, habilidades, efectos y pasivas
    │   ├── constants.ts       Reglas globales (regeneración, arbustos, gemas, duración…)
    │   ├── heroes.ts          Munición, recarga, súper, gadget, regeneración, reaparición
    │   ├── combat.ts          Daño, críticos, efectos (slow, stun, root, empuje…)
    │   ├── status.ts          Estados temporales y cargas (slow, haste, inmune…)
    │   ├── passives.ts        Pasivas data-driven
    │   ├── physics.ts         Movimiento y colisiones con el mapa
    │   ├── grid.ts            Mapa en tiles, muros, cajas, agua, arbustos
    │   ├── visibility.ts      Quién ve a quién (arbustos)
    │   ├── entities.ts, math.ts, rng.ts  Utilidades (RNG con semilla = partidas reproducibles)
    │   ├── match.ts           Arma una partida de Atrapagemas o de práctica
    │   ├── modes/             Reglas de cada modo (gemGrab.ts) e interfaz común (mode.ts)
    │   ├── abilities/         ← Sistema de habilidades genérico
    │   │   ├── registry.ts    kind → función que lo ejecuta
    │   │   ├── cast.ts        Validación, apuntado/auto-apuntado y lanzamiento
    │   │   ├── common.ts      Utilidades compartidas (golpear, romper cajas, alcance…)
    │   │   └── projectile.ts, cone.ts, area.ts, beam.ts, dash.ts, channel.ts, wall.ts
    │   └── ai/                ← Bots (también sin Phaser)
    │       ├── bot.ts         Máquina de estados: objetivo, distancia ideal, gemas, huida…
    │       ├── tactics.ts     Evalúa cualquier habilidad según su `kind` y sus pistas `ai`
    │       ├── nav.ts         Búsqueda de caminos (A*) sobre el mapa
    │       └── tuning.ts      "Dificultad": puntería, reacción, umbrales de súper/gadget
    └── client/                ← PRESENTACIÓN (Phaser)
        ├── config.ts          Tamaño del tile en pantalla, colores de equipo, fuente
        ├── ui.ts              Textos, botones y fondo compartidos por las pantallas
        ├── scenes/
        │   ├── BootScene.ts   Genera texturas mínimas (la partícula) y va al menú
        │   ├── MenuScene.ts   Selección de héroe y modo
        │   ├── GameScene.ts   Bucle de juego: entrada → simulación → render
        │   ├── HudScene.ts    HUD: marcador, tiempo, munición, súper, gadget, pausa, joysticks
        │   └── ResultScene.ts Victoria/derrota con estadísticas y MVP
        ├── render/
        │   ├── WorldRenderer.ts  Dibuja el mundo e interpreta los SimEvent como efectos
        │   ├── MapRenderer.ts    Suelo, muros, cajas, agua y arbustos
        │   ├── HeroView.ts       Cada héroe: círculo, inicial, flecha de dirección, barra de vida
        │   ├── FxLayer.ts        Destellos, ondas, rayos y números de daño
        │   ├── Particles.ts      Partículas (chispas, humo, hielo, escombros…)
        │   └── Indicators.ts     Indicadores de alcance y área al apuntar
        ├── input/
        │   ├── DesktopInput.ts   Teclado y mouse → PlayerInput
        │   └── TouchInput.ts     Joysticks táctiles → PlayerInput
        └── audio/
            ├── Sfx.ts            Sintetizador Web Audio (todos los sonidos son "recetas")
            └── EventSounds.ts    SimEvent → sonido, con volumen por distancia y paneo
```

---

## Arquitectura (y el camino a multijugador)

```
 Teclado/mouse/táctil ─┐
                       ├─► PlayerInput por héroe ─► stepWorld(world, inputs) ─► world + SimEvent[]
 Bots (BotBrain) ──────┘          (60 Hz fijos)                                       │
                                                                                      ▼
                                                         WorldRenderer, HUD, partículas, sonidos
```

- **`src/sim` no importa nada de Phaser ni del navegador.** El estado es un objeto plano
  (`World`) y avanza con `stepWorld(world, inputs)` en pasos fijos de 1/60 s. El azar sale de un
  RNG con semilla, así que una partida con las mismas entradas se repite igual.
- **Jugador y bots producen exactamente lo mismo:** un `PlayerInput` por héroe y por tick
  (movimiento, apuntado y como mucho un `CastCommand`). Es lo que viajaría por la red.
- Cada tick la simulación deja una lista de **`SimEvent`** (`damage`, `cast`, `zone`, `beam`,
  `death`, `gem`…). El cliente los convierte en efectos visuales, números de daño y sonidos; la
  simulación nunca "dibuja" nada.
- El cliente corre la simulación con un acumulador (máximo 8 pasos por frame) e **interpola**
  entre el estado anterior y el actual para que se vea fluido a cualquier tasa de refresco.
- La prueba de que la separación funciona es `npm run sim`: las mismas reglas y bots corren en
  Node sin navegador.

**Para agregar multijugador con servidor autoritativo** (por ejemplo, Colyseus):

1. El servidor importa `src/sim` y `src/data`, crea la partida con `createWorld`, junta el
   `PlayerInput` más reciente de cada cliente y llama a `stepWorld` a 60 Hz. Los bots
   (`src/sim/ai`) corren en el servidor para los lugares vacíos.
2. Los clientes, en vez de llamar a `stepWorld`, envían su `PlayerInput` y reciben del servidor
   el estado (o un subconjunto) más los `SimEvent` de cada tick.
3. `WorldRenderer`, el HUD y los sonidos ya trabajan a partir de un `World` + eventos, así que se
   reutilizan tal cual. Lo nuevo sería la predicción local del propio héroe y la reconciliación.

---

## Cómo agregar un héroe nuevo

Los héroes son **datos**. Si el héroe sólo usa tipos de habilidad que ya existen, basta con
agregar una entrada al arreglo `HEROES` de [`src/data/heroes.ts`](src/data/heroes.ts); el menú,
los bots, el HUD, la práctica (teclas numéricas) y `npm run sim` lo toman automáticamente.

### 1. Agrega la entrada

Ejemplo completo (probado: compila y los bots lo juegan) con Drow Ranger:

```ts
  {
    id: 'drow',
    name: 'Drow Ranger',
    initial: 'D',                 // letra dibujada en el círculo
    role: 'Tiradora',
    description: 'Arquera de alcance largo que ralentiza y castiga en abanico.',
    color: 0x9fd8ff,
    hp: 3100,
    speed: 2.9,                   // tiles por segundo
    reload: 1.6,                  // segundos para recargar UNA munición
    superChargeDamage: 3400,      // daño con el básico para llenar la súper
    basic: {
      kind: 'projectile',
      name: 'Frost Arrows',
      description: 'Flecha que ralentiza un 25 % durante 1 s.',
      range: 9,
      speed: 16,
      radius: 0.25,
      damage: 600,
      effects: [{ type: 'slow', amount: 0.25, duration: 1 }],
      cooldown: 0.45,             // tiempo mínimo entre disparos
      color: 0xbfe9ff,
      fx: 'ice',                  // reutiliza el aspecto (y el sonido) de Crystal Nova
    },
    super: {
      kind: 'projectile',
      name: 'Multishot',
      description: 'Siete flechas en abanico.',
      range: 8,
      speed: 15,
      radius: 0.3,
      count: 7,
      spreadDeg: 50,
      damage: 520,
      color: 0x7ee0ff,
      fx: 'ice',
    },
    gadget: {
      kind: 'cone',
      name: 'Gust',
      description: 'Ráfaga en cono que empuja a los enemigos.',
      range: 4.5,
      angleDeg: 60,
      damage: 200,
      effects: [{ type: 'knockback', distance: 2.5 }],
      cooldown: 14,
      color: 0xd8f3ff,
      ai: { defensive: true },    // el bot lo usa también para escapar
    },
    passive: {
      type: 'crit',
      name: 'Marksmanship',
      description: '20 % de probabilidad de hacer 1.5× de daño con el básico.',
      chance: 0.2,
      multiplier: 1.5,
      slots: ['basic'],
    },
    ai: { idealRange: 7, retreatHp: 0.4, aggression: 0.45 },
  },
```

Unidades: distancias en tiles, tiempos en segundos, porcentajes como fracción (`0.25` = 25 %).
TypeScript valida la entrada contra el esquema de [`src/sim/defs.ts`](src/sim/defs.ts), donde
cada campo está comentado. Lo que tienes disponible:

- **Tipos de habilidad (`kind`)**: `projectile` (con `pierce`, `count`/`spreadDeg`,
  `homingTurnDeg`), `hook`, `cone`, `area` (con `delay`, `placement`, zona persistente con
  `duration`/`tickDamage`), `aura`, `dash` (salto o cadena tipo Omnislash), `channel`
  (canalización con `onTick`/`onComplete`), `beam` (`line` o `nearest`) y `wall`.
- **Efectos**: `slow`, `stun`, `root`, `knockback`, `pull`, `dot`, `invulnerable`, `immune`,
  `haste` (en `effects` para los enemigos golpeados o en `selfEffects` para el lanzador).
- **Pasivas (`passive.type`)**: `killMaxHp`, `reloadAura`, `everyNthBasic`, `crit`,
  `castStacks`, `castShockwave` o `none`.
- **`fx`** (opcional) reutiliza el aspecto y el sonido de una habilidad existente: `fireWave`,
  `ice`, `bullet`, `assassinate`, `laguna`, `frostbite`, `lsa`, `frost`, `shrapnel`, `echo`,
  `totem`, `rot`, `bladeFury`, `hook`, `cleave`, `slash`… Sin `fx` se usan el dibujo y el sonido
  genéricos de su `kind`.
- **IA**: `ai` del héroe (distancia ideal, vida a la que huye, agresividad) y, opcionalmente,
  `ai` en cada habilidad (`minTargets`, `targetHpBelow`, `unsafeIfEnemyCloserThan`,
  `preferredRange`, `defensive`). Los bots evalúan cualquier habilidad a partir de su `kind`.

### 2. Pruébalo

1. `npm run dev` → elige el héroe en el menú → **Práctica** para probar sus habilidades contra
   los muñecos (`R` recarga súper y gadget).
2. `npm run sim -- 200` para ver cómo le va en Atrapagemas bot contra bot. Con los números del
   ejemplo, Drow gana bastante menos que el resto: buen ejercicio para ajustarlo en
   `heroes.ts` hasta que quede cerca del 50 %.

### Si necesitas una mecánica nueva

Sólo hace falta código cuando ningún `kind`, efecto o pasiva existente sirve:

- **Nuevo tipo de habilidad**
  1. Define su interfaz en `src/sim/defs.ts` y agrégala a la unión `AbilityDef`.
  2. Implementa el ejecutor `(ctx: CastContext) => boolean` en `src/sim/abilities/<kind>.ts`
     y regístralo en `src/sim/abilities/registry.ts` (TypeScript avisa si falta).
  3. Enséñale a los bots a evaluarlo en `evaluateAbility` de `src/sim/ai/tactics.ts`.
  4. Si hace falta, ajusta su alcance o auto-apuntado en `src/sim/abilities/common.ts`
     (`effectiveReach`, `isSelfCast`, `needsTarget`) y su indicador en
     `src/client/render/Indicators.ts`.
  5. Para el aspecto: emite `SimEvent` desde el ejecutor (los existentes ya se dibujan y suenan)
     o agrega un `fx` nuevo en `src/client/render/WorldRenderer.ts` y su sonido en
     `src/client/audio/EventSounds.ts`.
- **Nuevo efecto**: agrégalo a `EffectDef` en `defs.ts` y aplícalo en `src/sim/combat.ts` /
  `src/sim/status.ts`.
- **Nueva pasiva**: agrégala a `PassiveDef` en `defs.ts` e impleméntala en
  `src/sim/passives.ts` (o en `combat.ts` si depende del daño).

---

## Ajustes rápidos

| Quiero cambiar… | Archivo |
| --- | --- |
| Números de un héroe (vida, daño, recarga, alcance…) | `src/data/heroes.ts` |
| Reglas globales (regeneración, arbustos, gemas, duración, reaparición) | `src/sim/constants.ts` |
| Dificultad de los bots (puntería, reacción, uso de súper) | `src/sim/ai/tuning.ts` |
| El mapa | `src/data/maps/crystalMine.ts` (`.` suelo, `#` muro, `X` caja, `*` arbusto, `~` agua) |
| Tamaño de la vista / colores de equipo | `src/client/config.ts` |
| Sonidos | `src/client/audio/Sfx.ts` (cada sonido es una "receta" de osciladores y ruido) |

El sonido se puede silenciar con `M` o desde el menú; la preferencia y el último héroe elegido se
guardan en el navegador (`localStorage`).

---

## Notas

- Es un prototipo para jugar y aprender: el balance y la IA se pueden seguir puliendo.
- El proyecto Java que está en la raíz del repositorio es anterior y no se tocó; este juego vive
  completo en la carpeta `ancient-brawl/`.
