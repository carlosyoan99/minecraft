# Servidor — Arquitectura y módulos

> Documentación técnica del lado servidor del clon de Minecraft.
> Complementa a [`../README.md`](../README.md) (índice de docs) y a las
> especificaciones por fase (`../fase*-spec.md`). Aquí se explica **cómo
> funciona** cada pieza y **por qué** está hecha así; el protocolo de red
> se resume en la sección homónima. Las mecánicas de juego viven en
> **ficheros independientes por mecánica** (cómo funciona, por qué,
> mejoras a futuro y constantes/cambios esperados) — índice en
> [`mecanicas.md`](./mecanicas.md). Guía práctica de uso y
> administración: [`help.md`](./help.md).

## Principio rector: el servidor es la única fuente de verdad

Toda la lógica que puede ser abusada o desincronizada vive en el servidor:
validación de movimiento, física, inventario, rotura de bloques, crafteo,
combate, economía y persistencia. El cliente solo **predice y dibuja**.

**Por qué así:**

- **Anti-trampas por diseño.** Si el cliente dijera "he roto este bloque"
  y el servidor le creyera, sería trivial modificar el JS del navegador
  (no hay binario que firmar). Al validarlo todo en el servidor, un
  cliente alterado solo puede *pedir*; nunca *decidir*.
- **Un solo estado.** No hay que reconciliar dos verdades (cliente y
  servidor). El `state.js` del servidor es el único mundo que importa;
  los clientes son vistas.
- **Multijugador barato.** El mismo estado sirve a N jugadores; los
  broadcasts de `net.js` son la única vía de sincronización.

El coste es latencia (cada acción es un round-trip) y más código en el
servidor. Para un clon educativo de Minecraft es el equilibrio correcto:
Minecraft real hace *server-side validation* por la misma razón.

## Cómo arranca (server/server.js)

`server.js` es deliberadamente pequeño: solo carga los módulos, cablea los
**hooks de broadcast** y arranca. Los hooks existen para romper los ciclos
de `require` (world/save/players → net):

```js
world.setBlockChangeHandler((x, y, z, block) => net.broadcast("block_update", ...));
save.setUnloadHandler((keys) => net.broadcast("chunks_unload", { keys }));
playerHelpers.setBroadcastHandler((event, data) => net.broadcast(event, data));
```

**Por qué así:** los módulos se requieren en cadena (players → world →
constants…); si `world.js` importara `net.js` directamente habría un ciclo.
El patrón "el que arranca inyecta las dependencias" mantiene cada módulo
independiente y testeable en Node (los tests requieren los módulos sin red).

## Mapa de módulos

| Módulo | Responsabilidad | Depende de |
|---|---|---|
| `constants.js` | **Fachada (Fase 23):** re-exporta los módulos `constants-world/ids/blocks/mining/gear/progression/mobs.js` y los alias `worldPaths`; el API es el mismo de antes | los 7 hijos |
| `constants-world/ids/blocks/mining/gear/progression/mobs.js` | Constantes por dominio: mundo/física, `B`/`I` y helpers, predicados de bloques, minería, herramientas/armadura, XP y catálogos, colores/especies de mobs (Fase 23) | entre sí (sin ciclos) |
| `state.js` | Estado compartido: chunks, players, furnaces, chests, crops, mobs, arrows, dirtyChunks, timeOffset, damageLog | — |
| `world.js` | Núcleo del mundo: clases `World`/`Chunk` (**POO F13**), `getBlock`/`setBlock`, límites (`DESIGN_OFFSET`, mundo de 128 bloques Y ∈ −64..+63, Fase 15 D5), serialización y `ensureChunksAround`. La generación vive en `noise.js`/`biomes.js`/`generation.js`/`structures.js` (Fase 18 D-3) | constants, state, chests |
| `generation.js` | Ruido + `generateChunk` (columnas, cuevas, minerales C-2, árboles, pozos, lagos) — el bloque más pesado de la generación; **RNG determinista por chunk (F20 B4/P4)**: mulberry32 sembrado por semilla+cx,cz (`setChunkRng` para tests) — la generación ya no marca dirty | constants, noise, biomes |
| `biomes.js` | `getBiome`, transiciones, elevación y vegetación por bioma | constants |
| `structures.js` | Templo de jungla, naufragio, minas, pozos y hash 2D de estructuras | constants |
| `noise.js` | Ruido compartido (simplex/multi-octava) para terreno y biomas | constants |
| `save.js` | Orquestador de persistencia (qué se guarda y cuándo). La escritura vive en `save-chunks.js` (cola asíncrona por lotes), `save-meta.js` (`world.json`, migraciones, `switchWorld`) y `save-players.js` (jugadores F17 B1) | constants, state, world, mobs, crafting, chests |
| `save-chunks.js` | Cola `setImmediate` del autosave, `writeChunkFile` (gzip), atomicidad tmp+rename | constants, state |
| `save-meta.js` | `world.json` (meta, `worldGamemode`, tamaño), migraciones v1→v6 y backup `.bak` | constants, state |
| `save-players.js` | `savePlayer`/`restorePlayer` (F17 B1) con ruta por nombre saneada | constants |
| `players.js` | Clase `Player` (**POO F13**, move/física/hambre/saturación, respawn, teleport) + fachadas históricas. El inventario vive en `inventory.js` y el combate/XP/muerte en `combat.js` (Fase 18 D-5) | world, state, constants |
| `inventory.js` | `addToInventory`/`removeFromInventory`, fusión de stacks | items, constants |
| `combat.js` | `damagePlayer`, armadura (puntos MC), `applyToolWear`, XP/niveles, hambre y muerte (con el orbe de C-8) | world, state, constants |
| `items.js` | **POO (F13):** clase `ItemStack` — los slots de inventario/cofre/drop | — |
| `mobs.js` | Clase base `Mob` (**POO F13**, tick/chase/flee/attack), fábricas, snapshot/broadcast y orbes de XP (C-8). Las especies viven en `mob-species.js`, el spawn en `mob-spawn.js` y los proyectiles en `projectiles.js` (Fase 18 D-2) | constants |
| `mob-species.js` | Subclases por especie (`Zombie`, `Creeper`, `Slime`, ...) con IA plana por tipo, cría/doma/esquileo y IA de la abeja (Fase 18 D-2) | constants, state, world, projectiles |
| `mob-spawn.js` | `BIOME_SPAWN`/`WATER_SPAWN`, `attemptSpawn`, zona segura de spawn y cuota de mobs | constants, world |
| `projectiles.js` | `tickArrows`, `tickTridents`, impacto y recogida (flechas/tridentes con hooks inyectables) | constants, state |
| `crafting.js` | Recetas 3×3 + hornos, hot-reload de `recetas.json`, tick de hornos (desperdicio/cola C-6), `emptyFurnace` | state, constants |
| `mining.js` | Sesiones de rotura con progreso (dureza × herramienta), grietas al cliente | constants |
| `tnt.js` | TNT: mechas, explosión con cráter, reacciones en cadena, **knockback (F20 B3)**: empuje radial a jugadores (evento `knockback` + ventana `kbUntil` en el anti-cheat) y a mobs (`mob.kb` integrado en su tick) | state, constants |
| `chests.js` | Cofres (estado + snapshot), loot de minas abandonadas | state, constants |
| `commands.js` | Comandos de chat (`/help`, `/tp`, `/give`, `/time`, `/gamemode`), reloj del mundo | constants |
| `anticheat.js` | Validación del `move`: coords, void, bordes, sólidos, parábola del salto/hover y ventana de velocidad (Fase 18 D-1) | constants, world |
| `chunk-fill.js` | Relleno progresivo del radio de render (lote por tick y jugador, por anillos) | constants, world |
| `world-session.js` | `set_seed`, `join_world`, `leave_world`, `world_*` (clonar/renombrar/modo/eliminar) y la cuota anti-spam (Fase 18 D-1) | constants, state, world, save |
| `actions.js` | Handlers de juego del switch (crafteo, horno, cofre, armadura, cubo/puerta, cama/comida, mobs, agricultura, chat) con hooks de broadcast inyectados (Fase 18 D-1) | constants, state, world, players, crafting, chests, mobs, commands |
| `timers.js` | Bucle principal (`mainLoop`, tick 20 Hz), trampa del templo, métricas, `biome_update` del jugador (F19.5 A1) y arranque HTTP/WS (`start`) con hooks de broadcast inyectados (Fase 18 D-1) | constants, state, world, players, mobs, crafting, mining, tnt, chunk-fill |
| `log.js` | Niveles de log uniformes `info`/`warn`/`error` con prefijo `[info]`/`[warn]`/`[error]` (F19.5 E2) — wrapper de `console.*`, única excepción de `noConsole` | — |
| `net.js` | HTTP + WebSocket, `sendInit` (payload en `net-init.js`), switch de mensajes (despacha a `actions.js` y `net-handlers.js`), broadcast y fachada `start`/`mainLoop` (→ `timers.js`) | todos |
| `net-init.js` | Constructor del payload `init` (`buildInitData`) y setter de `worldTime`; `net.js` conserva el wrapper `sendInit` (Fase 23) | constants, state, commands, mobs, fishing |
| `net-handlers.js` | Handlers `move`/`settings`/`block_action` extraídos del switch, más `sendChunksFragmented`/`placeLifts`; `broadcast`/`broadcastMining` inyectados por setter (Fase 23) | constants, state, world, players, mining, tnt, anticheat |
| `net-player.js` | Defaults del jugador (`playerDefaults`) e inventarios inicial/creativo (`creativeInventory`/`initialInventory`) (Fase 23) | — |

## El bucle principal (timers.js `mainLoop`)

> Fase 18 (D-1): el bucle, la trampa del templo, las métricas y el arranque
> salieron de `net.js` a `server/timers.js`; `net.js` re-exporta `mainLoop`/
> `getServerMetrics`/`start` como fachada (los tests y `server.js` no cambian).
> Los hooks de broadcast (`broadcast`, `broadcastMining`, `worldTime`) se
> inyectan desde `net.js` al cargar (patrón del arranque de `server.js`).

El juego no usa un game loop cliente: corre a **20 ticks/s** (`TICK_MS = 50`)
en el servidor. Cada tick:

1. Avanza el reloj del mundo (`worldTime`).
2. Ticks a los jugadores (física, hambre, lava, caídas — `tickPlayer`).
3. Ticks a los mobs (IA) y flechas (`tickArrows`).
4. Ticks a los hornos y cultivos.
5. Spawnea mobs (de noche o en zonas oscuras).
6. Broadcasts de estado (mobs, salud, comida) a los clientes.

**Por qué 20 Hz:** es el paso del mundo de Minecraft (20 TPS) y suficiente
para que la física se sienta bien sin sobrecargar la red ni el CPU. El
cliente **interpola** entre ticks para que el render vaya a más FPS.

## POO del servidor (Fase 13, C3)

Desde la Fase 13 las entidades del servidor son **clases** con fachadas
compatibles (el wire y el guardado NO cambian):

- **`ItemStack`** (`server/items.js`): la clase de los slots de
  inventario/cofre/drop. `JSON.stringify` de una instancia produce el mismo
  objeto que los literales `{ id, count }` / `{ id, count, durability }`
  anteriores (solo serializa las propiedades propias). Helpers:
  `ItemStack.from(slot)` normaliza literal→instancia (para migrar datos del
  disco/red), `ItemStack.slots(n)` crea n huecos vacíos y `toPlain()`
  devuelve el shape histórico.
- **`World`/`Chunk`** (`server/world.js`): `module.exports` es una
  INSTANCIA de `World`; los ~40 métodos históricos viven en su prototipo
  (asignados desde `api`). `world.getBlock(...)` funciona igual que antes y
  los tests que parchean `world.getBlock = ...` siguen funcionando (asignan
  una propiedad propia sobre la instancia). `world.getChunk(cx, cz)`
  devuelve un `Chunk` (16×128×16) con `getBlock`/`setBlock` locales, `dirty`
  y `save()`/`load()` (gzip, mismo formato que `writeChunkFile`).
- **`Player`** (`server/players.js`): los jugadores conectados (net.js) son
  instancias de `Player` creadas con `createPlayer({...})`; sus métodos de
  entidad (`damage`, `heal`, `eat`, `addXp`, `addItem`, `applyToolWear`,
  ...) delegan en las fachadas históricas (`damagePlayer`, `eatFood`,
  `addToInventory`, ...). Desde la Fase 18 (D-5) la lógica de inventario
  vive en `inventory.js` y el combate/XP/muerte en `combat.js`; `players.js`
  las re-exporta.
- **Mobs por subclase** (`server/mob-species.js`, Fase 18 D-2): 15
  subclases de `Mob` (`Zombie`, `Creeper`, `Skeleton`, `Spider`, `Enderman`,
  `Wolf`, `Slime`, `Drowned`, pasivos y `Ocelot`) creadas con la fábrica
  `createMob(type, x, y, z)` (`MOB_CLASSES` tipo→clase, fachada de
  `mobs.js`). La variación por especie vive en `tickSpecies`/`onDeath` que
  delegan en la IA plana de este módulo; la clase base conserva el despacho
  por tipo para que `new Mob("zombie")` de los tests siga funcionando.

**Por qué así:** dar a las entidades un modelo de objeto (herencia por
especie, métodos de entidad) sin tocar el protocolo ni el formato de
Guardado — la promesa de compatibilidad del C3 de la Fase 13. La
serialización (JSON de una instancia = JSON de un literal) es la clave que
lo permite.

## Persistencia (save.js)

- **Incremental por chunk:** cada chunk `cx,cz` se escribe gzip en
  `world/<semilla>/chunks/<cx>_<cz>.json` (extensión `.json` sin
  cambio; la lectura detecta la cabecera gzip y descomprime — los
  mundos viejos en JSON plano siguen leyéndose sin migración).
- **Meta global:** `world/<semilla>/world.json` guarda mobs, hornos,
  cofres, cultivos, `gamemode`, hora del mundo (`timeOffset`, Fase 10)
  y `schemaVersion`.
- **Escritura atómica:** fichero temporal + `rename`, para que un corte de
  luz no deje un chunk a medias (ver skill `save-systems`).
- **Backup `.bak`:** `world.json` se copia a `world.json.bak` antes de
  sobrescribir; `loadWorld` restaura desde el backup si el principal es
  ilegible (Fase 9.5).
- **Versión de esquema (`SCHEMA_VERSION = 6`)** con migraciones
  retrocompatibles (`migrateWorldLayout`, `migrateLegacyWorld` y v5→v6 en
  `save-meta.js`, Fase 18 D-4). La **v6** es el mundo de 128 bloques: los
  chunks pasan de `16×64×16` a `16×128×16` (Y ∈ −64..+63, el terreno anclado
  en ~0 con `DESIGN_OFFSET`); un chunk v5 (local y == mundo y, 0..63) se
  migra subiendo el dato a local 64..127 y rellenando el fondo nuevo con
  piedra. La **v5** persistía mascotas (`ownerId/ownerName/sitting`) y el
  tamaño del slime (`slimeSize`) en `world.json`; un mundo v4 sin esos
  campos carga igual (mob salvaje, slime grande).
- **Guardado asíncrono por lotes** (`saveWorldAsync`, Fase 16 C1): el
  autosave periódico del `setInterval` escribe los chunks sucios **por lotes
  de 6 con `setImmediate`**, cediendo el turno al event loop entre lotes —
  antes todo el guardado era síncrono y con cientos de chunks congelaba el
  servidor (causa de los timeouts E2E). El chunk se borra de `dirtyChunks`
  al escribirse (un chunk re-ensuciado durante el guardado no se pierde),
  los errores de escritura no reintentan en bucle y la llamada es
  idempotente. `saveWorld()` síncrono se conserva para los puntos que
  necesitan el resultado inmediato (`switchWorld`, SIGINT). Las señales
  **SIGINT y SIGTERM** (F19.5 E1) guardan el mundo y los jugadores y salen
  limpio; los logs usan niveles uniformes vía `server/log.js` (`[info]`/
  `[warn]`/`[error]`, sin dependencia de logging).
- **Descarga de chunks lejanos** (>10 chunks del jugador, cada 10 s) para
  acotar la memoria del servidor.

**Por qué por chunk:** guardar el mundo entero a cada autosave sería O(n)
y lento; incremental es O(chunks sucios). Es la misma decisión que el
formato de regiones de Minecraft, simplificada.

## Mundos por semilla

`world/<semilla>/`. La semilla se cambia en runtime (`switchWorld`):
persiste el mundo actual, cambia `worldPaths` y regenera. **Cambiar de
semilla nunca pisa mundos anteriores.** Cada mundo guarda su `name`, su
`gamemode` (survival/creative) y su `worldSize` (pequeño/medio/grande/
infinito, Fase 10) en `world.json`.

**Por qué:** permite al menú del cliente listar y abrir mundos (Fase 7),
elegir modo de juego por mundo (Fase 9) y tamaño de mundo al crearlo
(Fase 10) sin máquinas de estado complejas.

## Protocolo WebSocket (resumen)

Eventos **cliente → servidor**: `move`, `block_action`, `attack_mob`,
`craft`, `grid_set/clear`, `furnace_open/action`, `chest_open/action`,
`inventory_select`, `eat`, `sleep`, `till`, `plant`, `feed_mob`,
`shear_mob`, `bonemeal`, `equip/unequip_armor`, `chat`, `set_name`,
`set_seed`, `settings`, `recipe_book`, `worlds_list`, `world_delete`,
`creative_fly`, `creative_pick`, `sit_pet`, `throw_trident`, **`keepalive`**.

Eventos **servidor → cliente**: `init`, `chunks_add`, `chunks_unload`,
`block_update`, `block_break_progress`, `mobs_update`, `arrows_update`,
`mob_death`, `mob_hit`, `mob_breed`, `tame_ok`, `health_update`,
`food_update`,
`xp_update`, `level_up`, `inventory_update`, `crafting_grid_update`,
`furnace_state`, `chest_state`, `tool_broke`, `eat_rejected`,
`sleep_ok/sleep_rejected`, `teleport`, `time_set`, `chat`,
`player_join/move/leave`, `player_rename`, `recipe_book`, `worlds_list`,
`world_delete_result`, `seed_rejected`, `server_metrics`, `damage_debug`,
`fire_state`, `death`, `tnt_fuse`, `tnt_explode`, `textures_reload`.

**Convenciones:** nombres en `snake_case`; el servidor **sanitiza todo**
(nombres, semillas, mensajes) antes de usarlo; `WS_MAX_PAYLOAD` limita el
tamaño de los mensajes entrantes (anti-DoS).

### Heartbeat y keepalive (CL-4)

El servidor envía `ws.ping()` a todos los sockets cada **15 s** (`timers.js`).
Si el cliente no responde con `pong` en la siguiente ronda (30 s total), el
servidor termina la conexión con `ws.terminate()` (code=1006, causa
`heartbeat`). Esto detecta conexiones muertas y mantiene vivas las que pasan
por proxies con timeout de inactividad.

**Problema:** los navegadores modernos (Chrome/Firefox) throttlean los frames
ping/pong de WebSocket en pestañas de fondo (~1 Hz tras ~5 min de
inactividad), causando desconexiones periódicas code=1006.

**Fix (CL-4, 2026-08-22):** doble mecanismo:
1. **Servidor** (`net.js`): al recibir **cualquier** mensaje del cliente, se
   resetea `ws.isAlive = true`. Así los keepalives y el tráfico normal
   (moves, chat) mantienen la conexión viva aunque el pong se retrase.
2. **Cliente** (`connection.js`): envía `{ event: "keepalive" }` cada **10 s**
   (`setInterval`) y un keepalive inmediato al volver la pestaña a primer
   plano (`visibilitychange`). Incluso throttled a ~1 Hz, 1 s < 15 s → la
   conexión nunca expira.

## Verificación

```bash
node tests/run.js --unit      # unitarios (sin servidor)
node tests/run.js --unit --filter <regex>   # solo los que casan (con tiempo por test)
PORT=3998 node server.js      # servidor para E2E (otra terminal)
WS_URL=ws://localhost:3998 node tests/run.js --e2e
node tests/run.js --audit     # auditorías por fase (3-6 + altura)
npm run test:coverage         # c8: % de cobertura de server/ y public/
node tests/audit-fase7.js     # render CDP con Chrome headless (por separado)
node tests/audit-altura.js    # auditoría del mundo de 128 bloques (72 checks)
node tests/unit-mobs-poo.js   # POO de mobs (subclases por especie + createMob)
node tests/unit-poo-entities.js  # POO de entidades (ItemStack/World/Chunk/Player)
node tests/unit-lagunas.js    # lagunas L1-L5 (arco, puertas, escaleras, cubo, recetas)
```

Los tests importan los módulos del servidor directamente (CommonJS) y
usan **servidores WS falsos** (patrón `unit-red.js`) o **redirigen el I/O**
a un directorio temporal (`unit-persistencia.js`), para nunca tocar el
`world/` real del proyecto.
