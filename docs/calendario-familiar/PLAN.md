# Calendario Familiar (PWA): planeación

App web instalable (PWA) para **iPhone y Android** en la que toda la familia comparte un calendario, **agrega eventos en 2 o 3 toques** y ve de un vistazo **el mes y la semana**.

---

## 1. Lo primero: qué es posible con el "widget"

Una PWA **no puede poner un widget en la pantalla de inicio del teléfono**, ni en iPhone ni en Android. Hoy los widgets de PWA solo existen en Windows 11 con Edge. Esto define la arquitectura, así que conviene tenerlo claro desde el inicio.

| Capacidad | iPhone (Safari, app instalada) | Android (Chrome, app instalada) |
|---|---|---|
| Widget en pantalla de inicio | ❌ | ❌ |
| Acceso directo al mantener presionado el ícono ("Nuevo evento") | ❌ | ✅ (`shortcuts` del manifest) |
| Notificaciones push | ✅ iOS 16.4+ (solo si está instalada) | ✅ |
| Número en el ícono (badge) | ✅ iOS 16.4+ | ⚠️ El sistema muestra un punto cuando hay notificaciones |
| Sincronizar en segundo plano | ❌ | ✅ |
| Funcionar sin conexión | ✅ | ✅ |

### Tres caminos para el widget

| Ruta | Qué obtienes | Costo / esfuerzo |
|---|---|---|
| **A. Widget dentro de la app** | La pantalla de inicio de la app *es* el widget: mini-mes, lista de la semana y botón **+** siempre visible. Se abre en 1 toque desde el ícono. | Incluido en el MVP |
| **B. Feed de calendario (ICS)** | Cada quien se suscribe al calendario familiar desde Calendario de iPhone o Google Calendar, y **los widgets nativos de esas apps** muestran los eventos. Es solo lectura y se actualiza con retraso (minutos en iPhone, hasta horas en Google). | Bajo: una función en el servidor |
| **C. Widget nativo real** | Se envuelve la misma app con Capacitor y se agregan widgets nativos (WidgetKit en iOS, Glance en Android) con mes/semana y un botón **+** que abre la app en "Nuevo evento". | Alto: requiere Mac con Xcode, Apple Developer (99 USD/año) y Google Play (25 USD, pago único). Deja de ser "solo PWA". |

**Recomendación:** hacer **A** en el MVP, agregar **B** después (es barato y da un widget de solo lectura) y pasar a **C** únicamente si, tras usarla en familia, el widget en la pantalla de inicio sigue siendo indispensable. El código se organiza para que C sea posible sin reescribir nada (capa de datos separada y deep links como `/nuevo?fecha=2026-11-05`).

---

## 2. Funcionalidades

### MVP (indispensable)
- **Familia compartida:** crear una familia e invitar con enlace o código QR. Cada miembro tiene nombre, color y avatar. Los niños pueden ser miembros sin cuenta.
- **Eventos:** título, fecha, hora o "todo el día", duración, para quién (uno o varios miembros), lugar y notas.
- **Agregar rápido** (ver sección 3): botón **+** flotante, tocar un día del mes o una hora de la semana y la fecha llega ya puesta.
- **Vistas:**
  - **Inicio (widget):** mini-mes con puntos de color + agenda de la semana + botón **+**.
  - **Mes:** cuadrícula con puntos de color por miembro. Se desliza a los lados para cambiar de mes.
  - **Semana:** 7 días en columnas (o lista en pantallas chicas). Se desliza para cambiar de semana.
  - **Detalle del evento:** editar y borrar.
- **Filtro por miembro** (por ejemplo, "solo lo de Mateo").
- **Tiempo real:** lo que agrega uno aparece al instante en los demás teléfonos.
- **Sin conexión:** se puede ver y agregar eventos sin internet y se sincronizan al reconectar.
- **Instalación guiada:** botón "Instalar" en Android y pantalla con instrucciones en iPhone.

### Fase 2 (muy deseable)
- **Recordatorios push** (15 min, 1 h o 1 día antes) y **resumen diario** ("Hoy: 3 eventos").
- **Eventos recurrentes:** diario, semanal (por ejemplo, martes y jueves), mensual y anual (cumpleaños).
- **Accesos directos en Android:** "Nuevo evento" y "Esta semana" al mantener presionado el ícono.
- **Badge** con el número de eventos de hoy (iPhone).
- **Modo oscuro**, semana que empieza en lunes o domingo.

### Fase 3 (extras)
- **Texto natural:** escribir "Fútbol Mateo martes 5pm" y que se llene solo (`chrono-node`, que soporta español).
- **Plantillas / recientes:** sugerir "Dentista", "Fútbol" o "Cena abuelos" con su miembro y hora habituales.
- **Feed ICS** (ruta B del widget) e **importar .ics** desde otro calendario.
- Adjuntar una foto al evento (por ejemplo, la invitación de un cumpleaños).

### Fase 4 (opcional)
- Widget nativo real (ruta C).

---

## 3. Experiencia: "agregar fácil" y la pantalla widget

**Meta:** crear un evento en **3 toques o menos y en menos de 10 segundos**.

```
┌──────────────────────────────┐
│ Familia                  ⚙︎   │
├──────────────────────────────┤
│  ◀    Noviembre 2026    ▶    │
│  L   M   M   J   V   S   D   │
│                          1   │
│  2•  3   4•• 5   6•  7   8   │
│  9   10• 11  12  13  14• 15  │
│  ...                         │
├──────────────────────────────┤
│ Esta semana                  │
│ Lun 2  ● 17:00 Fútbol Mateo  │
│ Mié 4  ● 09:00 Dentista Ana  │
│        ● 20:00 Cena abuelos  │
│ Vie 6  ● Todo el día Viaje   │
│                       ( + )  │
├──────────────────────────────┤
│  Inicio   Mes   Semana   Más │
└──────────────────────────────┘
```

**Flujo de "Agregar rápido"** (una hoja que sube desde abajo):
1. Tocar **+**, un día del mes o una hora de la semana. La fecha ya viene puesta.
2. Escribir el título. El teclado se abre solo.
3. Tocar **quién** (chips de colores) y **cuándo** (chips: *Todo el día · Mañana · Tarde · Hora exacta*).
4. **Guardar.** El evento aparece al instante y se sincroniza en segundo plano.

Detalles que hacen la diferencia:
- Usar los selectores nativos `<input type="date">` y `<input type="time">`, que son cómodos en ambos sistemas.
- En iPhone el teclado solo se abre si `focus()` ocurre dentro del mismo toque del usuario.
- Los campos deben tener una letra de 16 px o más para que iPhone no haga zoom al escribir.
- Áreas táctiles de al menos 44×44 px y botón **+** al alcance del pulgar.
- Deshacer en lugar de pedir confirmación ("Evento borrado · Deshacer").

---

## 4. Arquitectura y stack

```
┌─────────── PWA (iPhone / Android) ────────────┐
│  React + TypeScript (UI)                       │
│  Service Worker: caché de la app + push        │
│  SDK de Firestore: caché offline en IndexedDB  │
└───────────────┬───────────────────────────────┘
                │ sincronización en tiempo real
┌───────────────▼───────────────────────────────┐
│ Firebase                                       │
│  Auth · Firestore · Cloud Functions · FCM      │
│  Hosting (HTTPS)                               │
└───────────────────────────────────────────────┘
```

| Capa | Elección | Por qué |
|---|---|---|
| UI | **React + TypeScript + Vite** | Ecosistema grande y arranque rápido |
| PWA | **vite-plugin-pwa** (Workbox, modo `injectManifest`) | Genera el manifest y el service worker, y permite código propio para push |
| Estilos | **Tailwind CSS** | Rápido para una UI móvil |
| Fechas | **date-fns** (locale `es`) + **rrule** | Vistas de mes/semana hechas a mano (más ligeras y táctiles que una librería de calendario completa) y repeticiones estándar |
| Backend | **Firebase** | Auth, base de datos en tiempo real, **caché offline incluida** y push (funciona en iPhone 16.4+) en un solo SDK, casi sin servidor propio |
| Servidor | **Cloud Functions** | Recordatorios programados y feed ICS |
| Hosting | **Firebase Hosting** | HTTPS (obligatorio para una PWA) y mismo proyecto |

> Alternativa: **Supabase** (Postgres) si prefieres SQL, pero el modo sin conexión habría que construirlo a mano (por ejemplo, con Dexie).
> Cloud Functions requiere el plan **Blaze** (pago por uso). Con el uso de una familia normalmente no se sale de la cuota gratuita; conviene configurar una alerta de presupuesto en 1 USD.

---

## 5. Modelo de datos (Firestore)

```
families/{familyId}
  name, timezone ("America/Mexico_City"), weekStartsOn (1 = lunes)
  createdAt

families/{familyId}/members/{memberId}
  name, color ("#F97316"), avatar
  userId | null          ← null = niño sin cuenta
  role: "admin" | "miembro"

families/{familyId}/invites/{code}
  createdBy, expiresAt (48 h), usedBy[]

families/{familyId}/events/{eventId}
  title, notes, location
  allDay: bool
  start, end             ← Timestamp (UTC) si tiene hora
  startDate, endDate     ← "2026-11-06" si es todo el día (evita que se recorra de día por zona horaria)
  memberIds[]            ← de quién es (define el color)
  rrule | null           ← "FREQ=WEEKLY;BYDAY=TU,TH"
  exdates[]              ← ocurrencias borradas de una serie
  reminders[]            ← minutos antes: [15, 1440]
  nextReminderAt | null  ← lo calcula el servidor
  createdBy, createdAt, updatedAt

users/{uid}
  familyIds[]
  pushTokens[] { token, platform, updatedAt }
  settings { dailySummaryAt: "07:00", notifyNewEvents: bool }
```

- **Repeticiones:** la regla se guarda una sola vez y las ocurrencias se calculan en el teléfono solo para el rango visible (mes o semana).
  - MVP: editar = cambia toda la serie; borrar una = se agrega a `exdates`.
  - Más adelante: "solo este / este y los siguientes / todos".
- **Reglas de seguridad:** solo los miembros de una familia leen y escriben en ella; se validan tipos y campos obligatorios.

---

## 6. Checklist PWA por plataforma

### Común
- [ ] `manifest.webmanifest` con `name`, `short_name`, `start_url`, `scope`, `display: "standalone"`, `theme_color`, `background_color`, `lang: "es"`.
- [ ] Íconos de 192 y 512 px, más versión **maskable**.
- [ ] HTTPS.
- [ ] El service worker precarga la app y la abre sin conexión.
- [ ] Aviso "Hay una nueva versión · Actualizar" cuando se publica un cambio.
- [ ] Altura con `100dvh` (no `100vh`) para que las barras del navegador no corten la vista.

### iPhone
- [ ] Instalación: Safari → Compartir → **Agregar a pantalla de inicio** (en iOS 26 abre como app por defecto). No hay aviso automático, así que se muestra una pantalla de ayuda con capturas cuando la app detecta que no está instalada (`navigator.standalone` / `display-mode`).
- [ ] `apple-touch-icon` de 180×180 y `apple-mobile-web-app-status-bar-style`.
- [ ] `viewport-fit=cover` y `env(safe-area-inset-*)` para respetar el notch y la barra inferior.
- [ ] El permiso de notificaciones se pide **desde un botón** y solo con la app instalada.
- [ ] Sin sincronización en segundo plano: la app sincroniza al abrirse y **los recordatorios los manda el servidor**.
- [ ] Safari puede borrar datos locales de apps poco usadas, así que **el servidor es la fuente de verdad** y lo local es solo caché.

### Android
- [ ] Botón propio "Instalar" usando `beforeinstallprompt`.
- [ ] `shortcuts` en el manifest:
  ```json
  "shortcuts": [
    { "name": "Nuevo evento", "url": "/nuevo", "icons": [{ "src": "/icons/plus-96.png", "sizes": "96x96" }] },
    { "name": "Esta semana", "url": "/semana", "icons": [{ "src": "/icons/week-96.png", "sizes": "96x96" }] }
  ]
  ```
- [ ] Opcional: publicar en Google Play como TWA (con Bubblewrap). Tampoco da widget, pero aparece en la tienda.

---

## 7. Notificaciones y recordatorios

1. **En el teléfono:** en Ajustes, "Activar notificaciones" pide el permiso, obtiene el token de FCM y lo guarda en `users/{uid}.pushTokens`.
2. **En el servidor**, una función programada cada 5 min:
   - busca eventos con `nextReminderAt <= ahora + 5 min`;
   - envía el push a los miembros del evento (o a toda la familia si no tiene miembros asignados);
   - calcula el siguiente `nextReminderAt` (importante en eventos recurrentes);
   - borra los tokens que ya no son válidos.
3. **Tipos de notificación:** recordatorio de evento, resumen diario a la hora elegida y, opcionalmente, "Ana agregó *Dentista* el miércoles".
4. Tocar la notificación abre la app en el evento (`/evento/{id}`).

---

## 8. Plan por fases

| Fase | Entregables | Listo cuando… |
|---|---|---|
| **0. Base** | Proyecto Vite + React + TS, Tailwind, vite-plugin-pwa, manifest, íconos, despliegue en Firebase Hosting | Se instala en un iPhone y en un Android y abre sin conexión |
| **1. MVP** | Login (Google y enlace por correo), crear o unirse a una familia (enlace/QR), miembros con color, crear/editar/borrar eventos, Inicio-widget, Mes, Semana, Agregar rápido, filtro por miembro, offline + tiempo real | Un evento creado en el iPhone aparece en el Android en menos de 2 s, y uno creado en modo avión aparece en el otro teléfono al reconectar |
| **2. Notificaciones y comodidad** | Push, recordatorios, resumen diario, eventos recurrentes, cumpleaños, accesos directos en Android, badge en iPhone, modo oscuro | Llega un recordatorio con la app cerrada en ambos teléfonos |
| **3. Extras** | Texto natural, plantillas/recientes, feed ICS, importar .ics, foto en el evento | Los eventos familiares aparecen en el widget nativo de Calendario de iPhone y de Google Calendar |
| **4. Widget nativo (opcional)** | Capacitor + WidgetKit (iOS, tamaños mediano = semana y grande = mes) + Glance (Android). Botón **+** que abre `/nuevo` | El widget en la pantalla de inicio muestra la semana y el **+** abre directo "Agregar rápido" |

> En la fase 4, la app escribe un "resumen" de las próximas 6 semanas en un espacio compartido (App Group en iOS, SharedPreferences en Android) y el widget lo lee. Los widgets no permiten escribir texto, así que el **+** siempre abre la app.

---

## 9. Estructura del proyecto

```
calendario-familiar/
├─ public/
│  ├─ icons/                 (192, 512, maskable, accesos directos)
│  └─ apple-touch-icon.png
├─ src/
│  ├─ app/                   rutas: /, /mes, /semana, /nuevo, /evento/:id, /ajustes, /unirse/:codigo
│  ├─ features/
│  │  ├─ calendar/           HomeWidget, MonthGrid, WeekView, AgendaList
│  │  ├─ events/             QuickAddSheet, EventForm, useEvents, recurrence.ts
│  │  ├─ family/             miembros, colores, invitaciones
│  │  └─ notifications/      permisos, tokens
│  ├─ lib/                   firebase.ts, dates.ts
│  └─ sw.ts                  service worker (caché + push)
├─ functions/                reminders.ts, dailySummary.ts, icsFeed.ts
├─ firestore.rules
├─ firebase.json
└─ vite.config.ts
```

> Este repositorio hoy contiene un demo de Spring Boot (`build.gradle`, `src/main/java`). Conviene crear la PWA en **un repositorio propio** o, al menos, en una carpeta separada `calendario-familiar/` para no mezclar proyectos.

---

## 10. Pruebas

- **Unitarias (Vitest):** cálculo de repeticiones, zonas horarias, eventos de todo el día y cambio de horario.
- **Reglas de Firestore** con el emulador de Firebase: alguien que no es miembro de la familia no puede leer ni escribir en ella.
- **E2E (Playwright)** emulando iPhone (WebKit) y Pixel (Chromium): agregar rápido, cambiar de mes/semana, modo sin conexión.
- **En teléfonos reales** (indispensable para PWA):
  - [ ] Instalar en iPhone desde Safari e instalar en Android desde Chrome.
  - [ ] Permitir notificaciones y recibir un recordatorio con la app cerrada.
  - [ ] Crear un evento en modo avión y verlo sincronizado al reconectar.
  - [ ] Notch, barra inferior, modo oscuro y teclado sin tapar el botón Guardar.

---

## 11. Seguridad y privacidad

- Reglas de Firestore estrictas por familia.
- Códigos de invitación que caducan a las 48 h y se pueden revocar.
- El feed ICS usa una URL con un token largo y aleatorio que se puede regenerar si se comparte por error.
- Sin anuncios ni analítica de terceros. Opción para borrar la familia y todos sus datos.

---

## 12. Costos estimados

| Concepto | Costo |
|---|---|
| Firebase (uso familiar) | ~0 USD (plan Blaze dentro de la cuota gratuita) |
| Dominio propio (opcional) | ~10–15 USD/año |
| Solo si se hace la fase 4: Apple Developer | 99 USD/año |
| Solo si se hace la fase 4: Google Play | 25 USD (único) |

---

## 13. Decisiones pendientes

1. **¿El widget en la pantalla de inicio del teléfono es indispensable?** Define si se llega a la fase 4 o si basta con el Inicio-widget dentro de la app y el feed ICS.
2. **¿Cuántas personas y quiénes tendrán cuenta?** (¿los niños solo como miembros sin cuenta?)
3. **¿Hay que importar eventos existentes** de Google Calendar o iCloud?
4. **¿La semana empieza en lunes o en domingo?** (propuesta: lunes)
5. **¿Firebase está bien o prefieres otro backend?** (Supabase, uno propio, etc.)
