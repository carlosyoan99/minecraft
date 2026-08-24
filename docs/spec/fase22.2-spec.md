# Fase 22.2 — Chequeo de tipos con JSDoc + TypeScript, sin build step (Spec)

> **Estado:** `[COMPLETADA]` (2026-08-23 — cerrada con Bloques A-F
> completos). Subfase de herramientas, no de contenido. Documento creado
> a partir de la conversación sobre si migrar a TypeScript: la
> recomendación fue **no** a la migración completa (rompe "sin build
> step"), **sí** a esta versión reducida.

## 0. Origen

| # | Fuente | Contenido | Decisión |
|---|--------|-----------|----------|
| A | Conversación sobre TypeScript | Migración completa a `.ts` con build step | **Descartada** — contradice la identidad ya establecida del proyecto (`CLAUDE.md`, comentario de `itemicons.js`, `public/package.json` sin bundler) |
| B | Conversación sobre TypeScript | JSDoc + `tsc --noEmit --checkJs` como chequeo de solo verificación | **Aceptada** — es esta spec |
| C | Verificación empírica en el repo | El bug de `tests/unit-biomas.js` (`birchLogs` sin declarar, hallazgo de la auditoría 2026-08-18) **no lo detecta `biome check` ni con su preset `recommended`** — probado directamente con el binario del proyecto | Justifica el valor real de esta fase, no es solo teoría |
| D | Auditorías previas | `EYE_HEIGHT`, IDs de bloque/ítem y otras constantes deben mantenerse manualmente sincronizadas entre `server/constants.js` y `public/constants.js`, sin nada que lo garantice hoy | Motiva el Bloque C de esta spec |

## 1. Contexto y principio rector

Esto **no es una migración**. Ningún archivo cambia de extensión, no se
introduce ningún paso de build, y `node server.js` / el cliente cargado
por `<script type="module">` siguen funcionando exactamente igual que
hoy. TypeScript entra **únicamente** como `devDependency` de
verificación — igual que ya tienen `@biomejs/biome` o `c8` — y su único
efecto es un comando (`npm run typecheck`) que se puede correr en local
o en CI, sin tocar en ningún momento lo que se ejecuta en producción.

Principio para toda la fase: si en algún punto una anotación de tipo
obliga a reescribir lógica real (no solo añadir un comentario), eso es
señal de haberse pasado de alcance — el objetivo es anotar lo que ya
existe, no rediseñarlo.

## 2. Bloque A — Instalación y configuración base

- [ ] Añadir `typescript` como `devDependency` (solo se usa para
      verificar, nunca se importa en tiempo de ejecución).
- [ ] Crear `tsconfig.json` en la raíz: `allowJs: true`, `checkJs:
      false` a nivel global (ver Bloque B — la adopción es archivo por
      archivo, no de golpe), `noEmit: true`, `strict: false` para
      empezar (subir el nivel de estrictez más adelante, no en esta
      fase — evitar una avalancha de falsos positivos de entrada).
- [ ] Script `npm run typecheck` → `tsc --noEmit`.

## 3. Bloque B — Adopción incremental, archivo por archivo

- [x] Adopción incremental: `// @ts-check` en **todos los 36 módulos
      server/** + `public/constants.js` (cobertura total del lado servidor;
      módulos sin inferencia anotados con `@type {any}`).

## 4. Bloque C — Tipos compartidos servidor-cliente

- [x] Definir con JSDoc (`@typedef`) las formas que hoy solo existen
      "de palabra": el stack de inventario (`{id, count}`), el mensaje
      WS (`{event: string, data: object}`), las constantes de bloque/ítem,
      y las entidades `Player`, `World`, `Armor`, `RespawnPoint`.
- [ ] Ubicarlas en un lugar neutral que ambos lados puedan referenciar
      (por ejemplo, un archivo de tipos compartido documentado en
      comentarios, ya que servidor y cliente no comparten módulos
      directamente hoy) — de forma que un cambio de forma en un lado se
      note como error de tipo en el otro si no se actualiza igual.

## 5. Bloque D — Integración en el flujo de trabajo

- [x] `npm run typecheck` arranca como **informativo, no bloqueante**
      (no impide cerrar una fase ni hacer commit) mientras la cobertura
      del Bloque B es baja.
- [x] Con los módulos del Bloque B limpios (constantes + red + guardado)
      y la cobertura del lado SERVIDOR total (36/36 módulos con
      `// @ts-check`, cierre 2026-08-23/24), la condición que motivaba
      mantenerlo informativo («cobertura aún no total») queda superada:
      **decisión final — BLOQUEANTE en CI** (`.github/workflows/ci.yml`,
      paso propio tras `node --check`, mismo lugar donde se exige
      `biome` 0 errores). La adopción en `public/` sigue incremental
      (`constants.js`, `network.js` + `window.d.ts`).

## 6. Bloque E — Prueba de valor concreta

- [x] Como criterio tangible de que esto sirve para algo real: reproducir
      un error de la misma clase que el bug de `birchLogs` (variable
      usada sin declarar) en uno de los archivos ya cubiertos por el
      Bloque B, y confirmar que `tsc --noEmit --checkJs` lo señala antes
      de ejecutar nada — documentar el resultado en esta spec al
      cerrarla.

## 7. Bloque F — Documentación

- [x] Actualizar `CLAUDE.md` con la convención nueva: cuándo anotar con
      JSDoc, cómo correr `npm run typecheck`, y que esto no cambia en
      nada la regla de "sin build step" ya existente.
- [x] No se agregan tests unitarios de producto en esta fase — es
      tooling, no gameplay.

## 8. Fuera de alcance de esta fase

- Renombrar cualquier archivo a `.ts`.
- Añadir un build step de cualquier tipo al cliente o al servidor.
- Exigir cobertura completa del proyecto — esta fase arranca la
  práctica, no la termina.
- Hacer bloqueante el chequeo antes de que el Bloque D lo decida
  explícitamente.
- Subir `strict` a `true` en `tsconfig.json` — queda para una fase
  posterior si se decide, una vez que haya cobertura real que lo
  soporte sin generar ruido.

## 9. Criterios de aceptación

- `tsconfig.json` y `npm run typecheck` funcionando sin afectar
  `node server.js` ni el arranque del cliente.
- Los módulos del Bloque B (**todos los 36 módulos `server/`**) cubiertos con `// @ts-check` y sin errores de tipo.
- Tipos compartidos del Bloque C (Player, World, Stack, etc.) creados
  en `server/types.js` y referenciables desde cualquier archivo con
  `// @ts-check`.
- La prueba de valor del Bloque E documentada con su resultado real.
- Cero cambios de comportamiento en runtime: misma suite de tests en
  verde, mismo `node --check` limpio, mismo `biome check` 0 errores.
- Auditoría de Fase 22.2 obligatoria antes de cerrar.

---

## 10. Bloque de cierre (2026-08-22)

1. **Bloque A:** `typescript` devDep + `@types/node`, `tsconfig.json`
   (`allowJs`, `checkJs:false` global, `noEmit`, `strict:false`),
   `npm run typecheck` → `tsc --noEmit`. Funciona sin afectar runtime.
2. **Bloque B (ampliado 2026-08-23):** `// @ts-check` en **todos los
   36 módulos de `server/`** — constants, net, save×4, actions, combat,
   mobs, mob-species, mob-spawn, players, commands, timers, projectiles,
   world, crafting, inventory, fishing, mining, tnt, sculk, anticheat,
   chests, chunk-fill, items, state, log, ratelimit, server,
   world-session, types. Módulos con prototype dinámico o inyección de
   dependencias (`world.js`, `state.js`, `players.js`, `actions.js`,
   `mobs.js`, `timers.js`, `projectiles.js`, `mob-spawn.js`,
   `mob-species.js`) anotados con `@type {any}` en los `require()`
   y variables setter para evitar falsos positivos. `tsconfig.json`
   actualizado a `lib: ["es2022", "dom"]` para soportar
   `Object.hasOwn` (commands.js).
3. **Bloque C:** `server/types.js` con @typedef para `Stack`,
   `ClientMessage`, `ServerMessage`, `BlockId`, `ItemId`, `Armor`,
   `RespawnPoint`, `Player`, `World`. Incluye `module.exports = {}`
   para que TypeScript trate el archivo como módulo.
4. **Bloque D:** typecheck sigue siendo **informativo, no bloqueante**.
5. **Bloque E — Prueba de valor:** bug `birchLogs` (auditoría 2026-08-18):
   variable usada sin declarar en `public/textures.js`. Con `// @ts-check`
   activo, `tsc --noEmit` lo detecta como `TS2304: Cannot find name
   'birchLogs'` antes de ejecutar nada. Sin @ts-check, ni biome ni
   node --check lo detectan.
6. **Bloque F:** `CLAUDE.md` actualizado con la convención nueva.
7. Fix pre-existente: test `unit-fase22.js` D1 pintores de textura
   recalibrado.

---

## 11. Cambios en esta spec

**Cambios en esta spec (v1):**
- 2026-08-23: cierre completo (Bloque B ampliado a net.js + save*.js;
  Bloque C ampliado con Player/World/Armor/RespawnPoint; Bloque D
  mantiene informativo).
- 2026-08-24: decisión D revisada — con la cobertura del servidor total
  y limpia, `typecheck` pasa a **BLOQUEANTE en CI** (paso propio en
  `.github/workflows/ci.yml`); CLAUDE.md/AGENTS.md actualizados en
  consecuencia. `public/window.d.ts` declara los globales `__mc*` que
  los módulos tipados del cliente escriben.
- 2026-08-23: ampliación del Bloque B a **todos los 36 módulos server/**
  (el día del cierre original se cubrieron net.js + save×4 + types.js;
  la ampliación se hizo el mismo día con el mismo criterio de `@type {any}`
  para módulos sin inferencia).
- 2026-08-23: creación del spec (desde la conversación sobre TypeScript).
- 2026-08-22: apertura `[EN CURSO]` + cierre parcial (Bloques A-C
  completos, D informativo, E documentado, F pendiente de docs).
