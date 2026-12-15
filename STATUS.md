# STATUS.md — Estado vivo del proyecto

> **Única fuente de verdad del momento actual.** Para el detalle de cada fase
> (decisiones, mecánicas, commits, auditorías) abre la spec correspondiente en
> `docs/spec/`. Para el estado de cada tarea (`[ ]`/`[x]`) mira `TODO.md`.
> Este archivo se actualiza al **abrir**, **cerrar** o **cambiar de rumbo**
> una fase (no es un log histórico: es un panel de control).

**Última actualización:** 2026-12-14 (auditoría integral)

---

## Fase activa

| | |
| --- | --- |
| **Fase** | **Fase 25 — End Update (segunda dimensión, sin dragón)** ([spec](docs/spec/fase25-spec.md)) |
| **Rama** | `fase25-end` (desde `main`, F24 cerrada) |
| **Trabajo en curso** | A0/A3: infraestructura de dimensiones ampliada a "end" (constants, state, players, net-init, save-players); H6 reprogramado a post-F25. |
| **Bloqueantes** | Ninguno. |
| **Próximo paso** | A1 generación End (islas flotantes + isla principal), A2 bloques, A3 endermite, A4 portal de regreso + persistencia. |

> **Fase 23 cerrada (2026-12-14)** — diferidos de la F22: Lush Caves
> (`MOSS_BLOCK` 123, `GLOW_BERRIES` 124, `AZALEA` 125; IDs renumerados
> porque 200/201 chocaban con las herramientas y el chunk es `Uint8Array`),
> Breeze con bola de viento (empuja, sin daño), Armor Trims sin NBT
> (`trim` opcional del `ItemStack`, 5 tintes), Tuff/Caliza con icono y
> catálogo creativo, ajolote (agua de cueva frondosa) y cabra (montaña,
> embiste) y veredicto de altura: **se mantiene 128 bloques**.
> Detalle: [`fase23-spec.md`](docs/spec/fase23-spec.md) §6.

> **Subfases 22.x cerradas (2026-08-23/24)**
> - **22.1 — Tooling**: CI bloqueante, Dependabot, madge/knip, stats.js+F3 GPU.
> - **22.2 — JSDoc + tsc**: `// @ts-check` en los **36 módulos server/** +
>   `public/constants.js` y `public/network.js`; tipos compartidos en
>   `server/types.js`; prueba de valor (bug `birchLogs` detectado por tsc);
>   decisión final: `typecheck` **BLOQUEANTE en CI** (cobertura total del
>   servidor superó la condición que lo mantenía informativo). Sin build step.
> - **22.3 — Correcciones diferidas**: L1 linterna fiel (luz nivel 15,
>   receta 8 nuggets); B1 cabezas (`headSide`, UVs por cara); R1 residuos
>   CL-1/CL-2 + materiales de partículas; S1 pase servidor (16 áreas,
>   9 fixes: mob_death por proyectil, poison en snapshot, cooldown wind
>   charge, pesca 32 s + reelBobber, saneamiento restorePlayer, creaking
>   se congela, reset de estado entre mundos, jukebox floor+p.send, miel
>   validada); V1 perfilado en vivo (`tests/diag-v1-perfilado.js`):
>   `/locate` mediana 34 ms, arrows_update ~8,3 kB/s con 3 pescando,
>   30 hornos sin regresión (p95 < 7 ms). Suite 65/65, E2E 7/7,
>   `--audit` 9/9.

> **Fase 22 cerrada (2026-08-22)** — profundidad, minerales y fauna
> 1.17–1.21: A1 veredicto altura (**se mantienen 128 bloques**, `SCHEMA_VERSION`
> 6 intacto), A2 terreno 1.18, A3 deepslate, A4 raw ores, A5 cobre,
> B1 amatista (block/cluster/shard), B2 catalejo, C1 Deep Dark/sculk,
> D1 rana, G1 rate limit por conexión; **A6 altura configurable no aplica**
> por veredicto de A1. Suite **64/64** (`unit-fase22.js`, 115 checks),
> E2E 7/7, `--audit` 8/8. Detalle: [`fase22-spec.md`](docs/spec/fase22-spec.md).

> **Fase 21.6 cerrada (2026-08-22)** — correcciones de la auditoría
> consolidada 2026-08-22 + bloque P de paridad MC (escudo total, pesca
> 5-30 s, loot fiel, miel 2,4, bambú 2→2, maza consume caída, blast furnace
> data-driven); suite **63/63** (`unit-fase21.6.js`, 115 checks), E2E 7/7,
> `--audit` 8/8. Detalle: [`fase21.6-spec.md`](docs/spec/fase21.6-spec.md).

## Plan de optimización y migración (post-F24)

> Guardado como parte de la F24 (ver `docs/spec/fase24-spec.md` §10 y
> `TODO.md` §H). Orden fijo: Sprint 2 (persistencia) → Sprint 3 (workers) →
> Sprint 1 (medir) → Sprint 4 (WS binario) → cliente TS/React-Vue+Vite →
> servidor Rust/Go. No adelanta trabajo de fases futuras.

## Implementado (fases cerradas y auditadas)

| Fase | Spec | Estado |
| --- | --- | --- |
| 0 — Base entregada | — | ✅ Completada |
| 1 — Cimientos técnicos | [`fase1-spec.md`](docs/spec/fase1-spec.md) | ✅ Completada y auditada |
| 2 — Identidad sensorial | [`fase2-spec.md`](docs/spec/fase2-spec.md) | ✅ Completada y auditada |
| 3 — Bucle de supervivencia | [`fase3-spec.md`](docs/spec/fase3-spec.md) | ✅ Completada y auditada |
| 4 — Profundidad de terreno | [`fase4-spec.md`](docs/spec/fase4-spec.md) | ✅ Completada y auditada |
| 5 — Progresión y combate | [`fase5-spec.md`](docs/spec/fase5-spec.md) | ✅ Completada y auditada |
| 6 — Mundo jugable y pulido | [`fase6-spec.md`](docs/spec/fase6-spec.md) | ✅ Completada y auditada |
| 7 — Pulido, UX y estética | [`fase7-spec.md`](docs/spec/fase7-spec.md) | ✅ Completada y auditada |
| 8 — Caza de bugs | [`fase8-spec.md`](docs/spec/fase8-spec.md) | ✅ Completada |
| 9 — Paridad, IA, mundo y menú | [`fase9-spec.md`](docs/spec/fase9-spec.md) | ✅ Completada |
| 9.5 — Skills, docs y `.gitignore` | [`fase9.5-spec.md`](docs/spec/fase9.5-spec.md) | ✅ Completada |
| 10 — Notas del usuario y paridad avanzada | [`fase10-spec.md`](docs/spec/fase10-spec.md) | ✅ Completada |
| 11 — Input/cámara, biomas y cierre de tests | [`fase11-spec.md`](docs/spec/fase11-spec.md) | ✅ Completada |
| 12 — Mobs por bioma, estructuras, persistencia | [`fase12-spec.md`](docs/spec/fase12-spec.md) | ✅ Completada y auditada |
| 13 — Paridad 1.0, rendimiento, POO | [`fase13-spec.md`](docs/spec/fase13-spec.md) | ✅ Completada y auditada |
| 14 — Auditoría y cierre de Fases 12-13 | [`fase14-spec.md`](docs/spec/fase14-spec.md) | ✅ Completada y auditada |
| 15 — Corrección de auditoría y mejoras | [`fase15-spec.md`](docs/spec/fase15-spec.md) | ✅ Completada y auditada |
| 16 — Corrección de la auditoría 2026-08-10 | [`fase16-spec.md`](docs/spec/fase16-spec.md) | ✅ Completada y auditada |
| 17 — Menú inicial tipo MC, UI/UX y móvil | [`fase17-spec.md`](docs/spec/fase17-spec.md) | ✅ Completada y auditada |
| 18 — Refactor a convenciones, cierre de fases | [`fase18-spec.md`](docs/spec/fase18-spec.md) | ✅ Completada y auditada |
| 19 — Texturas de ítems, interfaces y pulido visual | [`fase19-spec.md`](docs/spec/fase19-spec.md) | ✅ Completada y auditada (2026-08-15, `acca3c9`) |
| 19.5 — Skills del proyecto: audio por bioma, accesibilidad y refinamientos | [`fase19.5-spec.md`](docs/spec/fase19.5-spec.md) | ✅ Completada y auditada (2026-08-15, `82b288b`) |
| 19.6 — Motor 3D: iluminación, materiales, shaders, instancing y animación | [`fase19.6-spec.md`](docs/spec/fase19.6-spec.md) | ✅ Completada (2026-08-16) |
| 20 — Rolling release (ciclo de estabilización y paridad) | [`fase20-spec.md`](docs/spec/fase20-spec.md) | ✅ **Cerrada (v20.2, etiqueta `v20.2`)** — v20.1 + v20.2 (D1/D2, backlog B6, `audit-fase20`, `--audit` 7/7) |
| 21 — Biomas ampliados, estructuras y más mobs | [`fase21-spec.md`](docs/spec/fase21-spec.md) | ✅ **Cerrada y auditada (2026-08-17, etiqueta `v21.2`)** — A1/A2/B1/B2/C1/C2/C3 + D1 (ríos al nivel del mar); suite 61/61, `--audit` 8/8 (nueva `audit-fase21.js`); D2/D3 diferidos a la F21.5 |
| 21.5 — Contenido y paridad ampliados: pesca, bloques 1.8-1.15, combate y Trial Chambers | [`fase21.5-spec.md`](docs/spec/fase21.5-spec.md) | ✅ **Cerrada y auditada (2026-08-20)** — pesca, bloques 1.8-1.15, escudo/tótem/maza, Trial Chambers, cobre/tuff, 1.21.5/1.22, comandos; suite 62/62, E2E 7/7, `--audit` 8/8; la auditoría [2026-08-22](docs/audits/auditoria-2026-08-22.md) deriva sus fixes a la F21.6 |
| 21.6 — Correcciones de la auditoría y paridad MC (pre-F22) | [`fase21.6-spec.md`](docs/spec/fase21.6-spec.md) | ✅ **Cerrada (2026-08-22)** — A seguridad (`/locate` incremental+caché, allowlist Origin sin bypass), B escudo/maza (proyectil, reválida mano, desgastes), C mochila (close, repintado, split ≤MAX_STACK sin pérdida), D jukebox/note (validación, stopDisc, persistencia aditiva en `world.json`), E `/summon` cuota+clamp, F powerPreference; **bloque P — manda MC real**: escudo total, pesca 5-30 s, loot fiel, miel 2,4, bambú 2→2, maza consume caída, blast data-driven; suite **63/63** (`unit-fase21.6.js` 115 checks), E2E 7/7, `--audit` 8/8 |
| 22 — Profundidad, minerales y fauna 1.17–1.21 | [`fase22-spec.md`](docs/spec/fase22-spec.md) | ✅ **Cerrada (2026-08-22)** — A1 altura 128 (SCHEMA_VERSION 6 intacto), A2 terreno 1.18, A3 deepslate, A4 raw ores, A5 cobre, B1 amatista (block/cluster/shard), B2 catalejo, C1 Deep Dark/sculk, D1 rana, G1 rate limit por conexión; A6 no-aplicable (veredicto A1); suite **64/64** (`unit-fase22.js` 115 checks), E2E 7/7, `--audit` 8/8 |
| 22.1 — Tooling: CI, Dependabot, madge/knip, stats.js | [`fase22.1-spec.md`](docs/spec/fase22.1-spec.md) | ✅ **Cerrada (2026-08-22)** — CI Actions bloqueante, Dependabot semanal, madge/knip informativos, stats.js + GPUStatsPanel+F3, addons three (BufferGeometryUtils, tween, Line2) vendorizados e integrados; suite **64/64**, `node --check` limpio |
| 22.2 — JSDoc + `tsc --noEmit` (sin build step) | [`fase22.2-spec.md`](docs/spec/fase22.2-spec.md) | ✅ **Cerrada (2026-08-23/24)** — `// @ts-check` en los **36 módulos server/** + `public/constants.js` + `public/network.js`, tipos compartidos (`server/types.js`), prueba de valor `birchLogs`; decisión final: `typecheck` **bloqueante en CI**; `public/window.d.ts` para los globales `__mc*` |
| 22.3 — Correcciones y paridad diferidas | [`fase22.3-spec.md`](docs/spec/fase22.3-spec.md) | ✅ **Cerrada (2026-08-24)** — L1 linterna fiel (luz 15, 8 nuggets), B1 cabezas (`headSide`), R1 residuos CL-1/CL-2 + partículas, S1 pase servidor (16 áreas, 9 fixes), V1 perfilado en vivo (`tests/diag-v1-perfilado.js`: locate mediana 34 ms, arrows ~8,3 kB/s con 3 pescando, hornos sin regresión); suite **65/65**, E2E 7/7, `--audit` **9/9** |

**Línea base de la próxima fase (F23):** la del cierre de las 22.x:
suite **65/65 unitarios**, **E2E 7/7**, `--audit` 9/9 verdes, biome
0 errores, `node --check` limpio, `npm run typecheck` limpio
(bloqueante en CI).

## Prospectiva (planificadas, sin implementar)

| Fase | Spec | Prerrequisito |
| --- | --- | --- |
| 23 — Diferidos de la F22 | [`fase23-spec.md`](docs/spec/fase23-spec.md) | F22 cerrada ✅ |
| 24 — Nether Update | [`fase24-spec.md`](docs/spec/fase24-spec.md) | ✅ Cerrada (2026-12-15) |
| 25 — End Update (sin dragón) | [`fase25-spec.md`](docs/spec/fase25-spec.md) | 🔄 EN CURSO (2026-12-15) |

Grafo de dependencias completo: [`DEPENDENCIAS.md`](DEPENDENCIAS.md).

## Bloqueantes / riesgos abiertos

- Ningún bloqueante actual. Riesgos históricos documentados en cada spec y en
  las auditorías ([`docs/audits/`](docs/audits/README.md)).

## Cómo consultar

- **¿Qué fase es la activa?** Este archivo (sección "Fase activa").
- **¿Qué tarea toca ahora?** `TODO.md` (tracker `[ ]`/`[x]`).
- **¿Qué se hizo y cómo?** La spec de la fase en `docs/spec/`.
- **¿Hay problemas conocidos?** Auditorías en `docs/audits/` y `Notas del
  usuario.md`.
- **¿Qué tests cubren cada fase?** `docs/tests.md` (matriz módulo→test).

## Conventions al actualizar

- Al **abrir** una fase: añadir su fila a "En revisión" y marcar la spec
  `[EN CURSO]` en `docs/README.md`/spec.
- Al **cerrar** una fase: mover a "Implementado", actualizar "Fase activa",
  marcar la spec `[COMPLETADA]` y añadir el bloque de cierre con commits.
- Al **archivar**: mover la spec a `docs/archive/` (o marcar `[ARCHIVADA]`) y
  documentarlo aquí.
