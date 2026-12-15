# Fase 24 — Nether Update (primera dimensión) (Spec)

> **Estado:** `[COMPLETADA]` (2026-12-15)

> Documento creado a partir de: `docs/Notas del usuario.md` (sección
> "Dimensiones: Nether y End", 2026-08-15) y la entrevista 2026-08-15
> (numeración: F23 = diferidos de F22; **F24 = Nether Update**; F25 = End
> Update). Las dimensiones siguen **Won't hasta abrir esta fase**.
> Fecha: 2026-08-15 · Proyecto: clon de Minecraft.
> Estado: **prospectiva (sin implementar)** — prerrequisito: **Fase 23
> cerrada**.

## 0. Origen (de dónde sale cada tarea)

| # | Fuente | Petición/hallazgo | Estado en TODO | Gravedad |
|---|--------|-------------------|----------------|----------|
| A1 | Notas "Dimensiones" + entrevista | **Persistencia por dimensión**: `world/<semilla>/nether/` (opción B: la raíz actual queda como overworld; carpeta nueva sin migrar la raíz) | F24 A1 | 🟠 |
| A2 | Notas "Dimensiones" + entrevista | **Posición del jugador por dimensión** (`positions: {overworld, nether}`) **sin subir `SCHEMA_VERSION`** (campo retrocompatible en el archivo del jugador; inventario/salud/XP compartidos) | F24 A2 | 🟠 |
| A3 | Notas "Dimensiones" + entrevista | **Protocolo WS**: `enter_dimension` (C→S) + `dimension_change` (S→C) reusando el `init` existente para la nueva dimensión | F24 A3 | 🟠 |
| B1 | Notas "Dimensiones" | **Generación del Nether** (128 bloques, techo/piso bedrock, cuevas masivas con lagos de lava, offset re-anclado; reusa el formato v6) | F24 B1 | 🔴 |
| B2 | Notas "Dimensiones" | **Biomas (2)**: Nether Wastes y Soul Sand Valley (simplificados) | F24 B2 | 🟠 |
| C1 | Notas "Dimensiones" | **Bloques (~15)**: netherrack, soul sand/soil, glowstone, nether bricks, magma block, basalto, blackstone, nylium, hongos/raíces, shroomlight — estáticos | F24 C1 | 🟠 |
| D1 | Notas "Dimensiones" | **Mobs (4)**: zombified piglin (neutral), ghast (bolas de fuego), blaze (dispara), magma cube (se divide) — IA por especie existente | F24 D1 | 🔴 |
| D2 | Notas "Dimensiones" | **Fortaleza del Nether**: pasillos de nether bricks, 1-2 spawners de blaze, cofres (sin trampas de redstone) | F24 D2 | 🟠 |
| E1 | Notas "Dimensiones" + entrevista | **Portal**: marco 4×5 de obsidiana que **se activa al completarse** (sin mechero ni gesto "usar"); bloque `PORTAL` no sólido; conversión 8:1 con spawn en tierra firme | F24 E1 | 🔴 |
| F1 | Notas "Dimensiones" | **Tests específicos** (`unit-fase24.js`: generación, portal/coordenadas, mobs, persistencia) | F24 F1 | 🟢 |
| G1 | Notas "Dimensiones" | Cierre y auditoría de la fase (suite + E2E + manual) | F24 G1 | 🟢 |

**Won't de la fase (documentado en notas):** trueque de piglins (sin UI;
piglins neutros solo si llevas oro, sin comercio), piglins armados,
hoglin/zoglin, techo del Nether accesible (bedrock sólido), biomas
crimson/warped/deltas (ampliación posterior), cama que explota
(dormir se rechaza), mechero (flint & steel), redstone en fortalezas,
comercio, NBT, encantamientos/pociones, clima.

---

## 1. Contexto

- **Prerrequisito:** Fase 23 cerrada (y con ella 18→22). Es la **primera
  dimensión** del proyecto: desbloquea el Won't "dimensiones" (en
  `TODO.md`/`AGENTS.md` se mantiene hasta abrir esta fase, sin tocarlo
  antes).
- **Qué hay hoy (verificado):** persistencia por semilla en
  `world/<semilla>/` (`chunks/`, `world.json`, `players/` con el jugador
  plano `x/y/z`); `worldPaths` centraliza rutas; el `init` reenvía
  spawn+seed; `world-session.js` gestiona la sesión de mundo; mobs con
  `MOB_CLASSES`/`tickSpecies`; `server/projectiles.js` para ghast/blaze;
  `LAVA` (25), `BEDROCK` (19) y `FLINT` (252) existen; **no existe**
  `OBSIDIAN` ni `PORTAL` ni `FIRE` (los añade esta fase); el mundo es de
  128 bloques (v6, −64..+63). El Nether reusa el **mismo formato v6 y el
  mismo rango de coordenadas** (`Y = -64..63`, alto 128), no un offset 0..127.
- **Decisiones cerradas pre-apertura (2026-12-14):** opción **B** de
  guardado (carpeta `nether/` nueva; la raíz actual queda como overworld);
  **portal = solo el marco** que se activa al completarlo (sin mechero ni
  gesto "usar"); **Nether de 128 bloques** en el mismo rango Y del overworld;
  posición por dimensión sin subir `SCHEMA_VERSION`; coordenadas/estado por
  dimensión aislados (A0); retorno de portal con búsqueda/creación segura
  (E2); validación server-side de `enter_dimension`; agua/beds restringidos
  en Nether; **todos los tests en verde + tests propios en verde** para cerrar.

---

## 2. Bloque A — Infraestructura de dimensiones

### A0 — Decisiones de coordenadas y aislamiento (cerrado antes de abrir)

- **Coordenadas (Opción A, elegida):** el Nether usa el **mismo rango de
  coordenadas** que el overworld: `Y ∈ [-64, 63]`, alto 128, mismo
  `CHUNK_SIZE` y mismo formato de chunk v6. No se introduce un segundo
  sistema de coords ni se re-anclea `WORLD_MIN_Y/MAX_Y` global. El
  generador del Nether rellena ese rango con su propio contenido (piso
  bedrock cerca de `WORLD_MIN_Y`, techo bedrock cerca de `WORLD_MAX_Y`,
  netherrack/cuevas/lava en medio). Esto evita tocar cliente/física/luz/
  guardado/globales.
- **Estado por dimensión (obligatorio):** el estado mutable de mundo se
  aísla por dimensión. Cada dimensión tiene su propio contenedor:
  `chunks`, `dirtyChunks`, `mobs`, `furnaces`, `chests`, proyectiles/TNT
  activos y metadatos (`seed` derivada, `timeOffset/dayTime` local si aplica).
  Los jugadores tienen `dimension` y pertenecen a la dimensión activa para
  efectos de broadcast, mobs cercanos, chunks cargados y validación.
- **Criterio de aceptación de A0:** dos jugadores pueden estar en
  dimensiones distintas sin mezclar chunks, mobs, hornos, cofres, drops ni
  broadcasts. Guardar/cargar una dimensión no toca la otra.

### A1 — Persistencia por dimensión (opción B)

- **Qué hacer:** `worldPaths`/contexto gana una noción de **dimensión**:
  `dimension = "overworld" | "nether"` → rutas `world/<semilla>/` (raíz,
  overworld, como hoy) y `world/<semilla>/nether/` (`chunks/` +
  `world.json` propios). **La raíz actual NO se mueve** (sin migración de
  rutas). El guardado/carga y la cola dirty apuntan al contenedor de la
  dimensión correspondiente. `world.json` del nether guarda `schemaVersion`
  (6), `seed` derivada determinista (`hash(seed + ":nether")` o equivalente
  estable), y metadatos propios; no se confunde con la lista de mundos del
  menú.
- **Ficheros:** `server/constants.js` (helper de rutas por dimensión),
  `server/state.js`/`world-session.js` (contenedor por dimensión),
  `server/save.js`/`save-meta.js`/`save-chunks.js` (ruta por dimensión),
  `tests/unit-fase24.js`, `tests/unit-persistencia.js` (extendido).
- **Criterio:** el nether guarda en `world/<semilla>/nether/` sin tocar
  `chunks/` del overworld; el overworld existente carga igual (migración
  nula); dos dimensiones no comparten dirty queue/chunks en memoria.

### A2 — Posición del jugador por dimensión (sin `SCHEMA_VERSION`)

- **Qué hacer:** el archivo del jugador (`players/<id>.json`) gana campos
  opcionales: `dimension` (default `"overworld"`) y
  `positions: { overworld: {x,y,z}, nether: {x,y,z} }`. La lectura es
  retrocompatible (ausente → todo overworld, como hoy). Inventario,
  salud, comida y XP **compartidos** entre dimensiones (no se duplican).
  Al cambiar de dimensión, el servidor guarda la posición de salida en la
  dimensión actual y restaura la de entrada de la nueva (o el spawn del
  portal) — ver E2.
- **Ficheros:** `server/save-players.js` (serializar/leer campos),
  `server/players.js`, `tests/unit-fase24.js`.
- **Criterio:** test: cambiar overworld→nether y volver restaura cada
  posición; el archivo cargado sin los campos nuevos funciona igual
  (retrocompat); `SCHEMA_VERSION` se mantiene en 6.

### A3 — Protocolo WS de cambio de dimensión

- **Qué hacer:** eventos nuevos: `enter_dimension` (C→S; solicitud al
  detectar portal) y `dimension_change`/`init` (S→C). El servidor **valida**
  la solicitud: jugador vivo, no en cooldown de portal, y colisionando
  realmente con un bloque `PORTAL` en su dimensión actual (anti-teleport
  arbitrario). Tras validar: guarda posición de salida, resuelve destino
  (E2), mueve al jugador a la dimensión destino y **reenvía `init`** con
  semilla/spawn/estado de la nueva dimensión (reusar `sendInit`).
- **Limpieza cliente al cambiar:** al recibir `init` por cambio de
  dimensión, el cliente limpia chunks/meshes, mobs remotos, proyectiles,
  partículas y estado de audio/cielo dependiente de dimensión, y luego
  carga el nuevo estado. No recarga la página.
- **Ficheros:** `server/net.js` (handler + validación), `public/network.js`
  (enviar/recibir), `public/client.js`/`world.js` (reset de estado),
  `tests/unit-fase24.js`.
- **Criterio:** no se acepta `enter_dimension` si el jugador no está en un
  portal real; el cambio resetea estado cliente y renderiza la dimensión
  destino; E2E cubre flujo completo.

---

## 3. Bloque B — Generación del Nether

### B1 — Terreno y cuevas (128 bloques)

- **Qué hacer:** generador nuevo `generateNetherChunk` (en
  `server/generation.js` o módulo propio `nether-gen.js`): reusa el
  formato de chunk v6 (16×128×16) con el **mismo rango Y=-64..63** (A0).
  Capa `WORLD_MIN_Y` = bedrock piso; capa `WORLD_MAX_Y` = bedrock techo
  (ambas irrompibles). Entre medias: netherrack dominante con cuevas
  masivas (ruido 3D generoso) y lagos de lava en bandas bajas. Sin cielo
  solar, sin lluvia, sin agua natural; luz ambiente baja/teñida de Nether.
  Semilla derivada determinista (hash semilla + "nether").
- **Qué no incluir:** acuíferos, "nether roof" accesible, biomas complejos.
- **Ficheros:** `server/generation.js`/`server/nether-gen.js`,
  `server/constants.js` (+`public`), `tests/unit-fase24.js`,
  `docs/server/mecanicas.md`.
- **Criterio:** test determinista: misma semilla = mismo nether; bedrock en
  piso/techo; lagos de lava presentes; no genera agua; no rompe overworld.

### B2 — Biomas del Nether (2, simplificados)

- **Qué hacer:** `BIOME_SPAWN`-like en el nether con 2 biomas por bandas
  de ruido: **Nether Wastes** (netherrack + hongos dispersos) y
  **Soul Sand Valley** (soul sand + soul soil en superficie, basalto en
  pilares puntuales). Cada bioma con su paleta; determinista.
- **Qué no incluir:** crimson/warped forests, basalt deltas (documentados
  como ampliación posterior).
- **Ficheros:** los de B1 + `tests/unit-fase24.js` (biomas).
- **Criterio:** test: las dos regiones existen con su paleta; suite en
  verde.

---

## 4. Bloque C — Bloques del Nether (~15, estáticos)

- **Qué hacer:** bloques nuevos B (B/I sincronizados en AMBOS
  `constants.js` + tesela en `public/texturemap.js` + receta si aplica +
  icono, regla de `AGENTS.md`): `NETHERRACK` (estándar, minable), `SOUL_SAND`
  (desacelera), `SOUL_SOIL`, `GLOWSTONE` (emisor de luz), `NETHER_BRICKS`,
  `MAGMA_BLOCK` (daño al pisar, acotado), `BASALT`, `BLACKSTONE`,
  `CRIMSON_NYLIUM`, `WARPED_NYLIUM`, `CRIMSON_FUNGUS`, `WARPED_FUNGUS`,
  `CRIMSON_ROOTS`, `WARPED_ROOTS`, `SHROOMLIGHT` (emisor de luz).
  Todos **estáticos** (sin crecimiento/oxidación). Durezas/DDD según
  paridad (`unit-paridad`).
- **Criterio:** `unit-sync`/`unit-recetas`/`unit-itemicons` en verde;
  glowstone/shroomlight iluminan (pipe de luz existente); magma daña al
  pisar (test).

---

## 5. Bloque D — Mobs y estructura del Nether

### D1 — Mobs (4, IA por especie existente)

- **Qué hacer:** subclases nuevas en `server/mob-species.js` con
  `MOB_CLASSES`/`tickSpecies`, `MOB_PARTS` + textura en
  `public/mobtextures.js`, drops/XP en `unit-paridad`, spawn por bioma del
  nether: **zombified piglin** (neutral: hostil solo si se le golpea;
  efecto dominó acotado), **ghast** (flota, dispara bolas de fuego
  explosivas con `server/projectiles.js`), **blaze** (flota, dispara
  ráfagas), **magma cube** (salta, se divide como el slime). **Piglin
  (neutral con oro, sin trueque) y wither skeleton como ampliación
  posterior** (documentado; no en la primera tanda).
- **Ficheros:** `server/mob-species.js`/`server/mobs.js`,
  `server/mob-spawn.js` (nether), `server/projectiles.js`,
  `public/mobtextures.js`, `tests/unit-fase24.js` + `unit-mobs-ia.js` +
  `unit-paridad.js`.
- **Criterio:** cada mob con su mecánica (neutralidad/dominó, proyectil,
  división) testeada; sin regresión en mobs del overworld.

### D2 — Fortaleza del Nether (simplificada)

- **Qué hacer:** estructura determinista (guía el patrón de
  `server/structures.js`): pasillos rectos de `NETHER_BRICKS` en bandas
  de ruido del nether, con **1-2 spawners de blaze** (patrón de spawner
  existente si se reusa el de mobs, o spawn por zona acotado) y **cofres**
  con loot del nether (glowstone, nether bricks, oro, blackstone).
  **Sin trampas de redstone** (Won't).
- **Ficheros:** `server/structures.js`/`server/nether-gen.js`,
  `server/chests.js` (loot), `tests/unit-fase24.js`.
- **Criterio:** fortaleza determinista y en su zona; spawner de blaze
  funcional (test); loot coherente.

---

## 6. Bloque E — Portal (solo el marco; se activa al completarse)

### E1 — Bloque obsidiana y marco de portal

- **Qué hacer:** bloque nuevo `OBSIDIAN` (minable con pico de diamante,
  dureza alta, inmune a fuego/lava) + **marco de portal** 4×5 (borde de
  obsidiana con el hueco interior de 2×3) que **se activa al completarse**:
  al colocarse la última obsidiana del marco, el interior se rellena con el
  bloque no sólido `PORTAL` (B nuevo, animado/efecto visual). **Sin
  mechero, sin gesto "usar"** (decisión de la entrevista). Romper una
  obsidiana del marco apaga el portal.
- **Ficheros:** `server/constants.js` + `public/constants.js`,
  `server/mining.js` (obsidiana), `server/world.js`/`generation.js`
  (detección del marco al colocar), `public/texturemap.js` (teselas),
  `tests/unit-fase24.js`.
- **Criterio:** test: completar el marco crea el interior `PORTAL`; romper
  el marco lo apaga; obsidiana requiere pico de diamante.

### E2 — Teletransporte entre dimensiones (8:1 con spawn seguro)

- **Qué hacer:** al validar `enter_dimension` (A3), el servidor calcula el
  destino:
  - **Overworld → Nether:** `x'=round(x/8)`, `z'=round(z/8)`, `y` buscado.
  - **Nether → Overworld:** `x'=round(x*8)`, `z'=round(z*8)`.
  Luego busca un **portal existente** en la dimensión destino dentro de un
  radio (p. ej. 128 bloques en overworld, 16 en nether, ajustable por
  constante). Si existe, teletransporta a su centro. Si no existe, crea un
  **portal seguro** en destino: marco 4×5 + interior PORTAL, plataforma de
  soporte si no hay tierra firme, espacio libre para el jugador (2 bloques
  de alto), y nunca sobre/cayendo en lava.
- **Spawn seguro:** búsqueda vertical y radial acotada; si no hay sitio
  ideal, colocar plataforma mínima de netherrack/obsidiana segura.
- **Cooldown:** evitar bucle de reentrada (cooldown por jugador, p. ej. 4s
  o hasta salir del portal).
- **Ficheros:** `server/net.js`, `server/world.js`/helper portal,
  `tests/unit-fase24.js`.
- **Criterio:** test: 8:1 correcto; portal existente se reutiliza; si no
  existe se crea portal seguro; no cae en lava; volver restaura posición/
  portal esperado; cooldown evita bucle.

### E3 — Reglas de seguridad/comportamiento en Nether

- **Agua:** no se puede colocar agua en Nether (rechazo server-side; feedback
  de acción inválida). Evita romper lava/lógica del Nether.
- **Cama:** usar cama en Nether **no explota** (difiere de MC real por
  simplicidad/seguridad); se rechaza con mensaje tipo "No puedes dormir aquí".
- **Fuego/lava:** lava se comporta normalmente; fuego opcional solo si ya
  existe soporte, no es requisito de esta fase.
- **Criterio:** tests para agua bloqueada y cama rechazada en Nether.

---

## 7. Bloque F — Tests específicos de la fase

- **Qué hacer:** `tests/unit-fase24.js` cubriendo: aislamiento de estado
  por dimensión (A0), persistencia por dimensión (A1), retrocompat de
  `positions` (A2), validación de `enter_dimension` (A3), generación
  netherrack/bedrock/lava sin agua (B1), biomas (B2), bloques (iluminación,
  magma/soul sand) (C1), 4 mobs + fortaleza (D1/D2), marco/portal (E1),
  8:1 + búsqueda/creación portal seguro + cooldown (E2), agua/beds en Nether
  (E3). Registrar en `tests/run.js` y `docs/tests.md`. Añadir E2E de
  dimensiones (servidor propio estilo e2e-menu si aplica).
- **Criterio:** `unit-fase24.js` en verde + toda la suite en verde.

---

## 8. Bloque G — Cierre y auditoría de la Fase 24 (tarea obligatoria)

1. Suite unitaria completa en verde (incluidos `unit-fase24.js`,
   `unit-sync`, `unit-recetas`, `unit-paridad`, `unit-mobs-ia`,
   `unit-persistencia`), E2E clásicos + menú + E2E de dimensiones,
   `node --check` y `biome check` 0 errores.
2. Auditorías por fase sin regresiones (`audit-fase4` de generación,
   con el nether dentro de presupuesto).
3. Verificación manual en navegador: construir el marco, entrar al nether
   (8:1, tierra firme), explorar biomas/fortaleza, combatir ghast/blaze/
   magma cube, volver al overworld y recuperar la posición.
4. `SCHEMA_VERSION` **6 intacto**. El Nether usa mismo formato/rango Y y
   otra carpeta; `positions/dimension` son campos retrocompatibles.
5. Docs al día: `docs/server/mecanicas.md` (dimensiones),
   `docs/README.md` (índice), `AGENTS.md` (estado — **el Won't de
   "dimensiones" se desbloquea aquí**), `TODO.md` (F24 cerrada).

---

## 9. Criterios de aceptación (resumen)

1. El nether persiste en `world/<semilla>/nether/` (opción B) sin tocar
   overworld; posiciones por dimensión retrocompatibles; `SCHEMA_VERSION` 6.
2. **Aislamiento por dimensión:** dos jugadores pueden estar en dimensiones
   distintas sin mezclar chunks/mobs/hornos/cofres/proyectiles/broadcasts.
3. El Nether genera en Y=-64..63 (mismo formato v6) con piso/techo bedrock,
   cuevas masivas, lava, 2 biomas, sin agua natural.
4. Los ~15 bloques del nether están sincronizados B/I + receta + icono
   (glowstone/shroomlight iluminan; magma daña; soul sand desacelera).
5. Los 4 mobs funcionan con IA característica y la fortaleza tiene spawn/loot.
6. Portal 4×5 se activa al completar marco; `enter_dimension` validado server-side;
   teletransporte 8:1; reutiliza portal existente o crea uno seguro; cooldown.
7. Agua bloqueada y cama rechazada en Nether (sin explosión).
8. **Todos los tests en verde incluidos los específicos de la fase**
   (`unit-fase24.js`), Won't respetado, docs al día.

> **Tests que cubren esta fase (previstos):** `tests/unit-fase24.js`, `tests/audit-fase24.js`.

---

## Cambios en esta spec

**Cambios en esta spec (v2, 2026-12-14):**
- Cierra puntos pre-apertura: **A0** coordenadas (Opción A: Nether en el mismo
  rango Y=-64..63, mismo formato v6, sin re-ancle global) y **aislamiento de
  estado por dimensión** (contenedores separados; broadcast filtrado; dos
  jugadores en dimensiones distintas).
- Cierra **E2** retorno de portal: búsqueda de portal existente en radio;
  si no existe, crear portal seguro (marco+plataforma+aire) y cooldown.
- Añade validación server-side de `enter_dimension` y reset de estado cliente.
- Añade **E3** reglas Nether: agua no colocable, cama rechazada sin explosión.
- Aclara que no hay migración de schema (v6 intacto) y que el seed del nether
  es derivado/estable.

**Cambios en esta spec (v1):**
- 2026-08-15: creación del spec (documento de planificación de la fase 24).

---

## 10. Plan de optimización y migración (post-F24)

> Plan acordado el 2026-12-15 para optimizar/migrar el proyecto antes de
> seguir con las dimensiones (F25+). Se guarda aquí como parte de la F24.
> **No adelanta trabajo de fases futuras**: cada ítem se abre como su
> propia tarea/rama cuando toque. Orden de ejecución (fijo):

1. **Sprint 2 — Persistencia:** migrar la persistencia JSON por chunk a un
   almacenamiento binario/BD (p. ej. `better-sqlite3`/`sql.js`), manteniendo
   `SCHEMA_VERSION` 6 y migración retrocompatible; `world/<semilla>/`
   sigue siendo la raíz. Tests: `unit-persistencia.js` + nuevos.
2. **Sprint 3 — Workers:** mover la generación de chunks del servidor a
   `worker_threads` (p. ej. `piscina`) con datos transferibles y fallback
   síncrono; mantener determinismo por semilla. Tests: `unit-fase24.js`
   (generación) + nuevos.
3. **Sprint 1 — Medir:** perfilado base (`node --prof`/`0x`), métricas de
   tick y generación, establecer presupuestos antes de optimizar más.
4. **Sprint 4 — Protocolo WS binario:** migrar mensajes WS de JSON a
   binario (`msgpackr`/`cbor-x`) manteniendo compatibilidad y validación
   server-side. Tests: `unit-red.js` + nuevos.
5. **Migrar cliente a TypeScript + (React o Vue, el que dé mejor
   rendimiento) + Vite:** build step para el cliente, manteniendo sin CDN
   externos (offline en LAN); migrar módulos `public/*.js` a TS.
6. **Pasar el servidor a Rust/Go:** reescritura del servidor autoritativo
   tras cerrar F24/F25 y estabilizar el protocolo.

> Criterio: cada ítem deja la suite unitaria + E2E + `--audit` en verde y
> `node --check`/`biome` limpios antes del siguiente.