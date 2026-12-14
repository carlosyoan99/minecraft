# Auditoría spec-vs-código (F0→F22.3) — 2026-12-14

> **Objetivo:** comparar lo que la documentación/spec de cada fase dice que debía hacerse contra el
> código y los tests reales. **No se toma la documentación como verdad**: la evidencia es el código.
>
> **Alcance:** Fases 0–22.3 (cerradas). **F23 excluida** (en desarrollo por otro agente; solo se
> registra que hay WIP en la rama).
>
> **Rama auditada:** `fase23-diferidos-f22`.
> **Fuentes consultadas:** `docs/spec/fase*-spec.md`, `STATUS.md`, `TODO.md`, `DEPENDENCIAS.md`, y
> verificación directa en `server/`, `public/`, `tests/`.

## 1. Línea base (ejecutada)

| Comprobación | Resultado |
|---|---|
| `node --check server.js` | OK |
| `node --check public/client.js` | OK |
| `node tests/run.js --unit` | **65/65 PASS** |
| `npm run typecheck` (`tsc --noEmit`) | OK |
| `npm run graph` (`madge --circular server/ public/`) | OK, sin ciclos (116 archivos) |
| `npm run lint` (`biome check .`) | 12 errores / 49 warnings / 6 infos (informativo por política) |

> La línea base confirma que el árbol actual compila/tipa y pasa unitarios; no sustituye la
> verificación funcional de cada fase, por eso abajo se cruza spec→código.

## 2. Metodología

- Se revisó el objetivo/bloques de cada spec (F1-F22.3) y se contrastó con evidencia concreta:
  existencia de módulos, símbolos/funciones/clases, constantes, rutas, wiring y tests asociados.
- Muestreo dirigido por fase (requisitos clave y riesgos de regresión), no prueba manual de gameplay.
- Resultado por fase: **Implementado** (evidencia clara), **Implementado con observación** (evidencia
  presente pero con hueco/desface), **Brecha** (requisito de spec sin evidencia encontrada).

## 3. Resultado fase por fase (spec → código)

| Fase | Lo que pedía la spec/plan | Evidencia en código/tests | Resultado |
|---|---|---|---|
| F0 | Servidor autoritativo, chunks/biomas, IA mobs, crafteo 3x3, horno, persistencia, cliente Three.js | `server/server.js`, `server/world.js`, `server/mobs.js`, `server/crafting.js`, `server/save.js`, `public/client.js`, `public/world.js` | Implementado |
| F1 | Guardado por chunk (`world/<seed>/chunks/`), `SCHEMA_VERSION`+migración, descarga chunks lejanos, modularización | `server/save.js` + `save-chunks/meta/players.js`; `SCHEMA_VERSION` (actual 6) en `server/constants.js`; tests `unit-persistencia.js` | Implementado |
| F2 | Atlas procedural 16x16, UV mapping, sonidos Web Audio, día/noche visual | `public/textures.js`, `public/texturemap.js`, `public/audio.js`, `public/daynight.js`, `public/sky.js`/`skycolors.js`; `unit-sky.js`, `unit-dia.js` | Implementado |
| F3 | Hambre/saturación/regeneración/inanición, drops comida, cocina, comer, cría | `server/constants-progression.js` (FOOD), `server/actions.js` (eat), `server/mob-species.js` (cría), recetas horno; `unit-hambre.js`, `unit-cria.js` | Implementado |
| F4 | Cuevas 3D ridged, agua/lagos/flujo físico, nieve/montaña | `server/generation.js` (`CAVE_THRESHOLD`), `server/noise.js`, `server/biomes.js`; `unit-mundo.js`, `unit-biomas.js`, `unit-mobs-agua.js` | Implementado |
| F5 | Durabilidad herramientas, rotura, daño espada por material, más mobs, XP/niveles | `server/constants-gear.js` (`TOOL_DURABILITY`, `HOE_DURABILITY`), `server/constants-mobs.js` (`MOB_XP`), `server/combat.js`; `unit-durabilidad.js`, `unit-paridad.js`, `unit-mobs-poo.js` | Implementado |
| F6 | Minería por sesión, drop condicional, cofre, antorchas/luz, comandos, F3, hot-reload, culling/LOD/pool, cama, armadura, minas, pozos, gzip | `server/mining.js`, `server/chests.js`, `server/commands.js`, `server/tnt.js`, `public/lighting.js`, `public/geopool.js`, `public/lod*.js`; `unit-mineria.js`, `unit-cofre.js`, `unit-antorchas.js`, `unit-cama.js`, `unit-armadura.js`, `unit-terreno.js`, `unit-lod.js`, `unit-geopool.js`, `unit-reload.js` | Implementado |
| F7 | Nombre, ajustes persistidos, selector mundos, coords, texturas mobs/iconos, cielo/partículas, caída/void/respawn, métricas, crack sync | `public/menus.js/hud.js/settings.js`, `public/mobtextures.js`, `public/itemicons.js`, `server/constants-world.js` (`VOID_Y`, `EYE_HEIGHT`), `server/combat.js` (`fallDamage`), `server/mining.js`; `unit-ajustes.js`, `unit-itemicons.js`, `unit-caida.js`, `unit-respawn.js`, `unit-crack.js`, `unit-metricas.js` | Implementado |
| F8 | B1-B10 (controles invertidos, vida sin causa, minar a mano, día 20 min, foco E, LOD chunks, estrellas, sol/luna, mobs multibloque, combate) | `public/settings.js/game-input.js` (`invertControls`), raycast/minería/mobs/cámara/audio/daynight; regresiones cubiertas por suite (minería/raycast/cámara/sky) | Implementado |
| F9 | Gamemode por mundo, borrado mundos, paridad (azadas/cultivos, etc.), IA por especie, biomas/ítems/libro recetas | `server/save-meta.js`/`world-session.js` (`worldGamemode`), `server/actions.js` (`recipe_book`, `creative_pick/fly`), `public/recipebook.js`; `unit-fase9.js`, `unit-recipecats.js`, `unit-commands.js` | Implementado |
| F9.5 | Colisión flechas, clamp pitch, backup `.bak`, variación pitch audio, docs técnicas, .gitignore | `server/projectiles.js`, `public/audio.js` (`pitchVar`), `server/save-players.js` backup; `docs/server/README.md+mecanicas.md`, `docs/public/README.md+mecanicas.md` | Implementado |
| F10 | Salir agua, lava quema, hitbox 1.8, /tp lejano, sin lava en hielo, agua profunda/cuevas/lakes/ríos, spawn por luz, tamaño mundo, muerte, /kill, TNT/gravedad, sprint, visuales/audio | `server/constants-world.js` (`EYE_HEIGHT`), `server/commands.js` (`/kill`), `server/tnt.js`, `server/anticheat.js`, `public/clouds.js`; `unit-fase11.js` (incluye pendientes F10), `unit-muerte.js` | Implementado |
| F11 | Clic PLC en canvas, clamp pitch limpio, 4 biomas nuevos, esquilar, bonemeal, fuente agua infinita, sonidos, tests | `server/biomes.js` (ocean/biome helpers), `server/actions.js` (`SHEARS`), `server/constants-ids.js` (`SHEARS`), `public/raycast.js`; `unit-camara.js`, `unit-raycast.js`, `unit-mining-click.js`, `unit-fase11.js` | Implementado |
| F12 | Lobo/slime/ocelote→gato/ahogado+tridente, templo/naufragio, spawn por bioma, persistencia mascotas v5 | `server/mob-species.js`, `server/mob-spawn.js`, `server/structures.js` (`temple/shipwreck`), `server/save-meta.js` (`ownerId/sitting`, schema v6 actual con compat v5); `unit-fase12.js`, `unit-persistencia.js` | Implementado |
| F13 | Greedy meshing, worker chunks, paridad valores, arco/puertas/escaleras/losas/vallas/cubo, recetas, POO server | `public/chunkGeometry.js`, `public/chunkWorker.js`, `server/items.js` (`class ItemStack`), `server/world.js` (`class World/Chunk`), `server/players.js`; `unit-greedy.js`, `unit-workers.js`, `unit-paridad.js`, `unit-lagunas.js`, `unit-mobs-poo.js`, `unit-poo-entities.js` | Implementado |
| F14 | Spawn por bioma, persistencia v5, tridente daña mobs, slime determinista, drop menas/tier, XP/combustible, perf/red | `server/mob-spawn.js`, `server/mining.js`/`constants-mining.js` (`canHarvest`), `server/mobs.js`/projectiles, `server/net.js`; `unit-fase12.js`, `unit-persistencia.js`, `unit-perf-server.js` | Implementado |
| F15 | Regresión uuid, copas árboles bordes, WIP commiteado, L1-L5/POO confirmadas, nubes, tooltip, D5 altura 128 v6+migración | `server/generation.js` (`pendingLeaves`), `server/constants-world.js` (`WORLD_HEIGHT=128`, `WORLD_MIN_Y=-64`, `WORLD_MAX_Y=63`), `SCHEMA_VERSION=6`; `unit-arboles.js`, `audit-altura.js` | Implementado |
| F16 | Niebla agua, cofre Shift, IA agresiva/aggro, inventario con texturas/tooltip, libro, calidad, guardado async, coords `isFinite`, anti-cheat v2, set_seed cooldown, hornos huérfanos, paridad horno/drops/recetas, cobertura G | `server/anticheat.js`, `server/save-chunks.js`, `server/actions.js` (`Number.isFinite` coords), `server/timers.js` (origin/verifyClient), `server/commands.js`; `unit-fase16.js`, `unit-anticheat.js`, `unit-red.js`, `audit-fase7` CDP | Implementado |
| F17 | Modo menú (sin SEED), pantallas menú/mundos/ajustes/pausa, join_world, persistencia inventario por nombre, heartbeat, watchdog chunks, flor/hierba, cuevas largas, hostiles no agreden creative, minar mantenido, skins 9, táctil | `server/server.js` (modo menú sin SEED), `server/world-session.js`, `server/net-init.js/net-player.js`, `public/menus.js`, `public/touch.js`, `public/skins.js`; `unit-fase17.js`, `unit-skins.js`, `e2e-menu.js` | Implementado |
| F18 | Refactor D1-D8 (fachadas intactas), C1-C9 (franjas día, minerales v6, zanahoria/patata, carbón vegetal ítem, MOB_XP, horno, recetas muertas, orbes XP, sonidos) | refactor visible en `server/net-handlers/init/player/chunk-fill/actions/timers/inventory/combat/noise/biomes/structures/*` y `public/hud/menus/panels/recipebook/game-input/raycast/menu-input/touch/chunkstore/lightclient/meshbuild/lodmesh.js`; `DAY_PHASES` en `server/constants-world.js`; orbes XP en `server/combat.js/state.js`; `unit-fase18.js`, `unit-minerales.js` | Implementado |
| F19 | Cobertura iconos total, UI MC (inventario/horno/cofre/libro), drag&drop (inventory/chest/furnace), hot-reload iconos, táctil | `public/itemicons.js`, `public/panels.js`, `public/draglogic.js`, `server/actions.js` (`destino explícito chestSlot`/swap inventory); `unit-fase19.js`, `unit-itemicons.js` | Implementado |
| F19.5 | Audio ambiental por bioma, a11y (teclado paneles, contraste HUD, valores numéricos, reduceMotion), tokens CSS, SIGTERM, logger, repaso validación | `public/musicpalette.js`, `public/a11y-nav.js`, `server/log.js`, `server/server.js`/señales; `unit-fase19.5.js` | Implementado |
| F19.6 | HemisphereLight, antorchas puntuales con presupuesto toggle, toon toggle (no default), agua shader, viento vegetación, animación mobs, mipmaps toggle; instancing evaluado y rechazado | `public/materialstyle.js`, `public/torchlogic.js`, `public/torchlights.js`, `public/scene.js`; no hay `public/instancing.js` (coherente con rechazo D1); `unit-fase19.6.js` | Implementado (decisión D1 documentada/rechazada) |
| F20 | Rolling release v20.1/v20.2, backlog B3/B4, auditoría de iteración | `docs/v20.1.md`, `tests/audit-fase20.js`, `unit-fase20.js`; `tests/run.js` incluye `audit-fase20.js` | Implementado |
| F21 | Biomas más grandes/sub-biomas, pozo/pirámide, vaca/gallina/enderman, mejoras IA, ríos D1 | `server/biomes.js` (`getSubBiome`, river/ocean logic), `server/generation.js` (`isRiver/riverCarvedHeight`), `server/structures.js` (`pyramidCenterAt`), `server/mob-species.js`; `unit-fase21.js`, `audit-fase21.js` | Implementado |
| F21.5 | Pesca, bloques 1.8-1.15, escudo/tótem/maza, Trial Chambers/Breeze/Bogged, cobre/tuff, discos/pinturas/note block, pale garden/creaking/heart/bundle, comandos | `server/fishing.js`, `server/projectiles.js` (wind charge), `server/actions.js`, `server/constants-*.js`, `public/*`; `unit-fase21.5.js`, `e2e-pesca.js` | Implementado |
| F21.6 | Fixes auditoría 2026-08-22 + paridad MC (locate/origin, escudo/maza, mochila, jukebox/note, summon, powerPreference, P1-P7) | `server/commands.js`, `server/actions.js`, `server/net.js`, `server/timers.js`; `unit-fase21.6.js` | Implementado |
| F22 | Altura 128 mantenida, terreno 1.18, deepslate, raw ores, cobre, amatista, catalejo, Deep Dark/sculk, rana, rate limit | `server/generation.js`, `server/sculk.js`, `server/ratelimit.js`, `server/constants-blocks/ids/mining.*`; `unit-fase22.js` | Implementado |
| F22.1 | CI bloqueante, Dependabot, madge/knip, stats.js+GPU/F3, addons vendorizados | `.github/workflows/ci.yml`, `package.json` (`lint/graph/deadcode/typecheck/test:coverage`), `public/vendor/` | Implementado |
| F22.2 | JSDoc + `tsc --noEmit` (sin build step), tipos compartidos, typecheck bloqueante | `// @ts-check` en server (incl. `server/net.js`, `server/world.js`) y public (`public/constants.js`), `server/types.js`; `npm run typecheck` OK | Implementado |
| F22.3 | Linterna fiel, cabezas, residuos CL, pase servidor 16 áreas, perfilado V1 | fixes server/client; `tests/unit-fase22.3.js`, `tests/diag-v1-perfilado.js` | Implementado |

## 4. Desfaces encontradas (doc/plan vs código real)

| ID | Sev. | Desface | Evidencia | Recomendación |
|---|---|---|---|---|
| D-01 | Baja | Conteo de tests en docs desfasado (decía 62; reales 65). | `node tests/run.js --unit` => 65 PASS; `docs/tests.md` estaba desactualizado. | Corregido en esta auditoría (encabezado). Mantener conteo automático/actualizado al cerrar fase. |
| D-02 | Baja | `docs/README.md` tenía texto histórico desfasado (fases "en curso/prospectivas" ya cerradas) y tabla de auditorías incompleta. | Sección "Cómo usar estas specs" / tabla auditorías. | Corregido en esta auditoría. |
| D-03 | Info | Badge README indica "22 fases completadas" (cierto) pero no muestra F23 en curso. | `README.md`. | Opcional: aclarar "22 cerradas, F23 en curso". |
| D-04 | Info | `npm run lint` reporta 12 errores/49 warnings (política informativa). No bloquea, pero hay ruido. | `biome check .`. | Limpiar errores en archivos que se toquen; luego considerar bloquear solo errores. |
| D-05 | Info | No se observaron pruebas E2E/`--audit` ejecutadas en esta pasada (solo unit/typecheck/graph/check). | Alcance de ejecución. | Para cierre de fase o release, correr también E2E (con SEED) y `--audit` según política. |

## 5. Brecha vs Minecraft real (estado del clon)

> No es bug por sí mismo; es diferencia de alcance/paridad.

| Área | Estado | Brecha principal |
|---|---|---|
| Mundo | Parcial | Altura 128 (Y -64..63), no mundo moderno completo 320/384; subset de biomas/estructuras. |
| Supervivencia | Alto | Núcleo funcional (hambre, vida, caída, crafteo, horno, cama, cofre). |
| Combate | Parcial | Arco/espadas/escudo/maza/tridente/proyectiles; faltan encantamientos, pociones y paridad fina completa. |
| Mobs/IA | Parcial | Subset amplio con IA por especie; no cobertura total de mobs vanilla. |
| Redstone/mecanismos | Ausente | No implementado (decisión de alcance). |
| Aldeas/comercio | Ausente | No implementado. |
| Dimensiones | Ausente | Nether/End planificados F24/F25. |
| Encantamientos/pociones | Ausente | Planificados F26/F26.5. |
| Fluídos/luz | Parcial | Simplificados respecto a MC vanilla. |
| Multijugador/cuentas | Parcial | WS multiusuario sin autenticación/cuentas oficiales. |

## 6. Riesgos/errores por gravedad (base F0-F22.3)

### 🟠 Media
1. **Ruido de lint (12 errores biome)**: no bloquea CI hoy, pero puede ocultar regresiones de estilo/calidad en cambios futuros. *Acción:* reducir a 0 errores en áreas tocadas.

### 🟡 Baja
2. **Desfase documental menor (conteos/textos históricos)**: ya corregido parcialmente en esta auditoría. *Acción:* mantener `STATUS/TODO/docs/README/tests.md` sincronizados al cerrar fase.
3. **Cobertura de ejecución limitada a unit/typecheck/graph en esta auditoría**: no se ejecutaron E2E/`--audit` aquí. *Acción:* ejecutar en validación de release/cierre.

### 🟢 Info
4. **Base estable:** 65/65 unit, typecheck OK, sin ciclos de dependencia, server/client syntax check OK.
5. **Decisión explícita coherente:** F19.6 instancing rechazado (no existe módulo dedicado) — coincide con la spec.

## 7. Optimizaciones sugeridas

- **P1 (mantenimiento):** bajar errores de biome a 0 en módulos activos; mantener `typecheck` bloqueante (ya lo está).
- **P1 (proceso):** al cerrar fase, actualizar en el mismo commit: spec + TODO + STATUS + docs/README + tests.md (conteo) + auditoría.
- **P2 (rendimiento):** conservar mediciones de perfilado (F22.3 diag) como referencia; repetir ante cambios de generación/mobs/proyectiles.
- **P2 (calidad):** añadir chequeo automático de conteo de tests en docs o generarlo desde `tests/run.js`.
- **P3 (paridad):** priorizar según roadmap ya definido (F23+), sin adelantar fases fuera de TODO.

## 8. F23 (fuera de alcance)

F23 está en desarrollo por otro agente en esta rama. Hay WIP local/commits de F23, pero **no se
audita ni valida su implementación** en este documento.

## 9. Conclusión

Para **F0-F22.3**, la comparación spec→código muestra **implementación presente y consistente** en los
requisitos clave revisados, con evidencia en módulos y tests. No se detectaron brechas funcionales
graves en fases cerradas durante esta revisión estática+unitaria; los desfaces hallados fueron
principalmente documentales menores (corregidos) y ruido de lint.

La documentación de estado fue actualizada para reflejar esta auditoría sin tomar F23 como validada.
