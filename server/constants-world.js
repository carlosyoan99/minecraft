// @ts-check
"use strict";

// ============================================================
// CONFIGURACIÓN DE MUNDO Y GUARDADO (split desde constants.js)
// ============================================================
// Split por dominio desde constants.js (Fase 23): mundo, rutas, guardado, tamaños y operadores.
// La fachada pública sigue siendo server/constants.js (no romperla).

const path = require("node:path");

const PORT = process.env.PORT || 3000;
const CHUNK_SIZE = 16;
// Fase 15 (D5): mundo de 128 bloques de altura, Y ∈ [WORLD_MIN_Y, WORLD_MAX_Y]
// (−64..+63). El terreno queda anclado en y≈0: 64 bloques de subsuelo para
// minar/cuevas y 64 por encima para construir. Mantener en sincronía con
// public/constants.js (lo audita tests/unit-sync.js).
const WORLD_HEIGHT = 128;
const WORLD_MIN_Y = -64; // fondo del mundo (capa de bedrock)
const WORLD_MAX_Y = WORLD_MIN_Y + WORLD_HEIGHT - 1; // 63
const TICK_MS = 50; // 20 ticks por segundo
// Auditoría 2026-08-15 (F1): intervalo de autosave configurable con la env
// SAVE_INTERVAL_MS (ms) y bajado de 30 s a 15 s por defecto — los E2E y la
// resiliencia ante crashes/cortes de luz sufren menos pérdida de
// inventario/construcciones (la cola async hace el coste de escritura
// despreciable: lotes con setImmediate).
const SAVE_INTERVAL_MS = Number(process.env.SAVE_INTERVAL_MS) || 15000;
const VIEW_DISTANCE_CHUNKS = 6; // Chunks generados alrededor de cada jugador al conectar
const UNLOAD_DISTANCE_CHUNKS = 10; // Chunks sin jugadores a menos de esta distancia (en chunks) se descargan
const UNLOAD_INTERVAL_MS = 10000; // Cada 10s se buscan chunks lejanos que descargar
const DAY_CYCLE_MS = 1200000; // 20 minutos como Minecraft: ~10 de día, ~10 de noche (atardecer/amanecer suaves en el cliente)
// Fase 18 (C-1): franjas del ciclo día/noche estilo MC sobre DAY_CYCLE_MS
// (20 min = día 10 / atardecer 1,5 / noche 7 / amanecer 1,5), expresadas
// como fracción del ciclo. Fase 0 = amanecer, 0.25 = mediodía, 0.5 =
// atardecer, 0.75 = medianoche. La NOCHE ESTRICTA (spawn hostil, dormir)
// empieza al terminar el atardecer; la QUEMA SOLAR aplica fuera de ella.
// Mantener en sincronía con public/constants.js (lo audita unit-sync) y con
// public/daymath.js (helpers puros segmentOf/isNightPhase).
const DAY_PHASES = {
	dawnEnd: 0.075, // fin del amanecer (1,5 min) → empieza el día
	dayEnd: 0.575, // fin del día (10 min) → empieza el atardecer
	duskEnd: 0.65 // fin del atardecer (1,5 min) → empieza la noche (7 min)
};
// ¿Es noche ESTRICTA en el instante t (ms dentro del ciclo)? Antes el umbral
// era DAY_CYCLE_MS/2 (binario 10/10); con las franjas MC la noche son 7 min
// (fase ≥ duskEnd). Lo usan spawnMobs (hostiles), dormir y el mainLoop.
const isNightTime = (t) =>
	(t % DAY_CYCLE_MS) / DAY_CYCLE_MS >= DAY_PHASES.duskEnd;
// ¿Es día ESTRICTO? (sin amanecer ni atardecer): quema solar y pasivos.
const isDayTime = (t) => {
	const f = (t % DAY_CYCLE_MS) / DAY_CYCLE_MS;
	return f >= DAY_PHASES.dawnEnd && f < DAY_PHASES.dayEnd;
};
// Fase 8 (B8): fases lunares — ciclo completo cada 8 días de juego, derivado
// del MISMO reloj del mundo (worldTime) + offset determinista por semilla.
const MOON_DAYS = 8;
const MOON_CYCLE_MS = DAY_CYCLE_MS * MOON_DAYS;

// Offset por semilla (determinista y estable, sin cripto): mismo mundo → la
// luna está en la misma fase en el mismo instante, para todos los jugadores
// y entre reinicios (el reloj base es Date.now(), no un contador de ticks).
function seedMoonOffsetMs(seed) {
	// Defensivo (Fase 17 A1): en modo menú la semilla activa puede ser null.
	let h = 0;
	for (let i = 0; i < (seed || "").length; i++)
		h = (h * 31 + seed.charCodeAt(i)) >>> 0;
	return h % MOON_CYCLE_MS;
}
// Gracia inicial de spawn (Fase 8, B2): tras entrar o reaparecer, N ms sin
// daño de MOBS (lava/caída/hambre siguen doliendo). Da tiempo a orientarse
// sin morir en el spawn; la zona segura de spawn es la otra mitad del fix.
const SPAWN_GRACE_MS = 30000;
// Auditoría 2026-08-09 (§4.3): distancia de despawn de mobs (MC Java: los
// mobs se eliminan a >128 bloques del jugador). Las mascotas con dueño se
// excluyen (siguen al jugador esté donde esté).
const DESPAWN_DIST = 128;
// Auditoría 2026-08-09 (§3.1): límite de conexiones simultáneas (jugadores +
// conexiones a medias). Cada conexión genera un radio de chunks al conectar y
// entra en todos los broadcasts; un tope evita el agotamiento de memoria/CPU
// por inundación de sockets.
const MAX_CONNECTIONS = 10;
// Auditoría 2026-08-09 (§3.1): rate-limit de mensajes por conexión. El
// protocolo emite ~20 moves/s en juego normal; el máximo admisible (30/s)
// deja margen a bloqueos del cliente (jitter/tabloss) sin permitir flood.
// superarlo corta la conexión (el cliente la reintenta).
const MAX_MSG_RATE = 30;
// Auditoría 2026-08-15 (B2): rate-limit POR ACCIÓN. La cuota global
// MAX_MSG_RATE la agotan normalmente los ~20 moves/s del juego, así que un
// cliente hostil podía colar hasta 30 block_action/chest_action/interact/chat
// por segundo sin tocar el límite (spam de interacciones "legítimas"). Este
// tope SEPARADO cuenta solo los eventos de mutación/no-move y, al ser MÁS
// BAJO que el global (20/s), sí les pone un techo real: minar ~4/s + colocar
// ~4/s + ráfagas de chest/inventario caben holgados; más es flood.
const MAX_ACTION_RATE = 20;
// Auditoría 2026-08-15 (CL-3/Notas del usuario): tope de TAMAÑO del JSON de
// cada mensaje. El protocolo real es de mensajes pequeños (moves ~100 B,
// chat ≤ 200 caracteres); `maxPayload` del WS (1 MiB) es el techo por FRAME,
// pero un cliente hostil puede enviar frames pequeños con JSON enormes sin
// tocar el límite por-ventana (30/s) y saturar el parse del servidor. Este
// tope por mensaje (64 KiB, ~300× el mensaje más grande legítimo) descarta
// el mensaje sin mutar estado ni inventario (misma política que la guardia
// de forma del handler).
const MAX_MSG_BYTES = 64 * 1024;
// Fase 17 (A1): la semilla se configura con la env var SEED. Sin SEED el
// servidor arranca en MODO MENÚ: no carga ningún mundo hasta que el primer
// jugador elige/crea uno (join_world). Con SEED (p. ej. los E2E) arranca
// directo al mundo como siempre. `SEED` conserva el default histórico
// (miSemilla2026) para que los tests deterministas y los ruidos por defecto
// no cambien; `currentSeed` (la semilla ACTIVA) es null en modo menú.
const SEED = process.env.SEED || "miSemilla2026";
// Modo menú = ausencia de SEED en el entorno (boot). El mundo se carga al
// recibir `join_world`; al quedarse vacío el servidor vuelve al menú.
const MENU_MODE = !process.env.SEED;

// Skins oficiales de jugador (Fase 17): el servidor es la fuente de verdad
// del wire (los valida en ?skin= y set_skin); el cliente tiene la lista
// paralela en public/skins.js (SKINS). Lo audita tests/unit-skins.js
// (sincronía entre ambos lados, patrón de B/I y DURABILITY).
const PLAYER_SKINS = [
	"steve",
	"alex",
	"noor",
	"sunny",
	"ari",
	"zuri",
	"makena",
	"kai",
	"efe"
];

// Física del jugador (Fase 7): el cliente envía la posición del OJO en `move`
// (altura del ojo EYE_HEIGHT sobre los pies) y el servidor la usa para inferir
// el suelo al calcular el daño por caída. Mantener en sincronía con EYE_HEIGHT
// de public/constants.js (lo verifica tests/unit-sync.js).
const EYE_HEIGHT = 1.6;
// Daño por caída (Fase 7): los primeros bloques de caída no dañan (estilo
// Minecraft); a partir de ahí, 1 HP por bloque (23 bloques = muerte segura).
const FALL_DAMAGE_FREE_BLOCKS = 3;
// Caer del mundo (void, Fase 7): por debajo de este y el jugador muere y
// reaparece (solo lo necesita el servidor: el respawn envía el teleport).
const VOID_Y = -72; // por debajo del fondo del mundo (−64) → caída al vacío

// Física del movimiento (Fase 8, mejora anti-cheat): paridad con el cliente
// (public/player.js, JUMP_SPEED=7/GRAVITY=18). El servidor usa estos valores
// para validar el ascenso contra la parábola del salto (vy = JUMP_SPEED -
// GRAVITY·t, distancia subida = JUMP_SPEED·dt - GRAVITY·dt²/2) y para
// inferir la altura de una caída desde la velocidad vertical observada
// (h = v²/(2·GRAVITY)) cuando el jugador aterriza más rápido de lo que su
// trayectoria posicional sugiere. Mantener en sincronía con public/player.js
// (lo verifica tests/unit-sync.js).
const JUMP_SPEED = 7; // bloques/s de velocidad vertical inicial del salto
const GRAVITY = 18; // bloques/s² de gravedad (caída libre)
const MAX_STACK = 64; // tope de apilamiento de ítems (paridad MC; SV-5)

// Límite de tamaño de mensaje WS entrante (Fase 8, mejora documentada): la
// librería `ws` aplica su default de ~100 MiB por mensaje; los mensajes
// reales del protocolo son pequeños (moves, chat ≤200 chars, block_action),
// así que 1 MiB basta para impedir que un cliente malicioso sature la
// memoria del servidor con payloads gigantes. Por encima de esto `ws`
// cierra la conexión (1009).
const WS_MAX_PAYLOAD = 1 * 1024 * 1024;

// Persistencia (paths y versión del formato de guardado)
const WORLD_ROOT = path.join(__dirname, "..", "world");
// Nombre de directorio seguro a partir de una semilla (función pura, testeable)
function seedDir(seed) {
	return (
		(seed || "")
			.toLowerCase()
			.replace(/[^a-z0-9_-]+/g, "_")
			.replace(/^_+|_+$/g, "")
			.slice(0, 40) || "default"
	);
}
// Rutas de mundo MUTABLES (holder): la semilla se puede cambiar en runtime con
// setWorldSeed() desde el menú del cliente (Fase 6, evento set_seed). save.js
// y world.js leen SIEMPRE de aquí en tiempo de llamada (nunca de constantes
// capturadas al cargar el módulo), y los tests mutan worldRoot/worldDir para
// aislar el I/O en un directorio temporal.
const worldPaths = {
	worldRoot: WORLD_ROOT,
	// Fase 17 (A1): semilla ACTIVA — null en modo menú (sin mundo cargado);
	// join_world la fija al elegir/crear el mundo. En el arranque clásico
	// (SEED en el entorno) es la SEED. El directorio se deriva de ella
	// (seedDir).
	currentSeed: process.env.SEED || null, // semilla activa (el directorio se deriva de ella)
	// Fase 7: nombre MOSTRADO del mundo (world.json, campo `name` del menú).
	// La semilla es la identidad; el nombre es solo cosmético y viaja con
	// set_seed. Por defecto, la semilla (buildMeta/loadWorld lo mantienen).
	worldName: SEED,
	// Fase 9 (Bloque B): modo de juego FIJO por mundo (survival/creative). Se
	// persiste en world.json (buildMeta/loadWorld) y aplica a TODOS los
	// jugadores que entran: el modo es propiedad del mundo, no del jugador.
	worldGamemode: "survival",
	// Fase 10 (B1): TAMAÑO del mundo en bloques por lado (256/512/1024/8192).
	// Se persiste en world.json; los mundos viejos (sin el campo) abren con
	// 8192 (el tamaño "infinito" que había antes, retrocompatible).
	worldSize: 8192,
	worldDir: null,
	chunksDir: null,
	legacyFile: null,
	metaFile: null
};
worldPaths.worldDir = path.join(
	worldPaths.worldRoot,
	seedDir(worldPaths.currentSeed)
);
worldPaths.chunksDir = path.join(worldPaths.worldDir, "chunks");
worldPaths.legacyFile = path.join(worldPaths.worldDir, "world.dat");
worldPaths.metaFile = path.join(worldPaths.worldDir, "world.json");

// Cambia la semilla activa (y sus rutas) en runtime. No toca ruido ni estado:
// eso lo hace save.switchWorld() (persistir → limpiar → re-seedar).
// `name` (opcional) fija el nombre mostrado del mundo nuevo; si no llega, se
// conserva el actual (loadWorld restaura el del disco al cargar).
// `gamemode` (opcional, Fase 9) fija el modo de juego del mundo nuevo
// (survival/creative); si no llega se conserva el actual. El mundo EXISTENTE
// gana: loadWorld restaura el modo persistido en su world.json.
function setWorldSeed(seed, name, gamemode) {
	worldPaths.currentSeed = seed;
	worldPaths.worldDir = path.join(worldPaths.worldRoot, seedDir(seed));
	worldPaths.chunksDir = path.join(worldPaths.worldDir, "chunks");
	worldPaths.legacyFile = path.join(worldPaths.worldDir, "world.dat");
	worldPaths.metaFile = path.join(worldPaths.worldDir, "world.json");
	if (name !== undefined) worldPaths.worldName = name;
	if (gamemode !== undefined && GAMEMODES.has(gamemode))
		worldPaths.worldGamemode = gamemode;
}

// Modos de juego válidos (Fase 9, Bloque B): fijo por mundo.
const GAMEMODES = new Set(["survival", "creative"]);
// Sanea un modo de juego desde el wire o desde world.json (lectura defensiva):
// cualquier otro valor cae a survival (decisión del usuario: los mundos
// existentes sin el campo abren como survival).
function sanitizeGamemode(raw) {
	return GAMEMODES.has(raw) ? raw : "survival";
}

const SCHEMA_VERSION = 6;
// v6: mundo −64..+63 (chunks 16×128×16; migración de v5)

// Fase 24 (A1): dimensiones. El overworld vive en world/<seed>/ (raíz,
// retrocompatible), el nether en world/<seed>/nether/ y el End en
// world/<seed>/end/ (opción B, sin migrar). Fase 25 añade "end".
const DIMENSIONS = new Set(["overworld", "nether", "end"]);
function normalizeDimension(dim) {
	return DIMENSIONS.has(dim) ? dim : "overworld";
}
function dimensionDir(seed, dim = "overworld") {
	// Si la semilla pedida es la activa, se usan las rutas del holder mutable
	// (permite redirigir el I/O a un directorio temporal en tests y refleja
	// setWorldSeed). Para otra semilla se deriva del directorio raíz.
	const base =
		seed === worldPaths.currentSeed
			? worldPaths.worldDir
			: path.join(worldPaths.worldRoot, seedDir(seed));
	const norm = normalizeDimension(dim);
	if (norm === "nether") return path.join(base, "nether");
	if (norm === "end") return path.join(base, "end");
	return base;
}
function worldPathsFor(seed, dim = "overworld") {
	const worldDir = dimensionDir(seed, dim);
	return {
		worldDir,
		chunksDir: path.join(worldDir, "chunks"),
		metaFile: path.join(worldDir, "world.json"),
		legacyFile: path.join(worldDir, "world.dat"),
	};
}
// Fase 11 (Bloque B): 3 → 4 — se añadieron bloques nuevos (jungla/pantano),
// sin cambio de estructura del guardado (los chunks viejos v3 cargan igual:
// simplemente no contienen los bloques nuevos; se regeneran al explorar).
// Fase 12 (Bloque D): 4 → 5 — buildMeta persiste ahora mascotas (ownerId/
// ownerName/sitting) y el tamaño del slime (slimeSize); un mundo v4 sin esos
// campos carga igual (restoreMobs los deja por defecto: mob salvaje, slime
// grande), migración retrocompatible cubierta por unit-persistencia.
// Layout antiguo (v2 pre-semilla, todo en la raíz de world/) que se migra al
// directorio de la semilla al arrancar (save.migrateWorldLayout()).
const LEGACY_ROOT_FILES = [
	"world.json",
	"chunks",
	"world.dat",
	"world.dat.legacy"
];
// Historial de formatos:
//   v1 — world/world.dat (un solo JSON: seed, chunks, mobs, furnaces)
//   v2 — world/chunks/*.json + world/world.json (incremental por chunk)
//   v3 — world/<semilla>/chunks + world/<semilla>/world.json (un mundo por semilla)
//   v4 — v3 + world.json con `gamemode` (Fase 9, Bloque B): los mundos v3 sin
//        el campo abren como survival (migración retrocompatible, sin pasos
//        extra: loadWorld lo lee de forma defensiva).
// Migraciones: v1 → v2 migrateLegacyWorld() · layout raíz → por semilla migrateWorldLayout()


// ============================================================
// TAMAÑO DE MUNDO (Fase 10, B1)
// Lados en bloques por dimensión (el mundo es cuadrado: [-half, +half)).
// `debug` e `infinito` NO se ofrecen en el menú (solo interno). El límite se
// aplica en world.js (generación/bordes) y net.js (validación de move).
// ============================================================
const WORLD_SIZES = {
	debug: 64,
	small: 256,
	medium: 512,
	large: 1024,
	infinite: 8192
};

// Límite por lado (mitad del tamaño): coordenadas fuera de [-half, half) se
// rechazan (movimiento, colocación, generación). Los tests lo consultan.
function worldHalfExtent() {
	const size = worldPaths.worldSize || WORLD_SIZES.medium;
	return Math.floor(size / 2);
}

// Normaliza un tamaño pedido (número de bloques por lado o clave de
// WORLD_SIZES): devuelve el lado válido o el tamaño por defecto (medio).
function sanitizeWorldSize(raw) {
	if (typeof raw === "number" && Number.isFinite(raw) && raw >= 64) {
		const side = Math.round(raw);
		return side >= 8192 ? WORLD_SIZES.infinite : side;
	}
	if (typeof raw === "string" && WORLD_SIZES[raw]) return WORLD_SIZES[raw];
	return WORLD_SIZES.medium;
}
function worldSizeBlocks() {
	return worldPaths.worldSize || WORLD_SIZES.medium; // lado del mundo en bloques
}

// Operadores (Fase 7, auditoría): nombres con permiso para los comandos que
// mutan el mundo o al jugador (/tp, /give, /time, /gamemode, /reload, /op).
// Se configuran con la env var OPS (nombres separados por comas, sin
// distinción de mayúsculas). Auditoría 2026-08-15 (M4): el "primer jugador
// conectado es OP" (host) SOLO aplica cuando OPS está vacía (LAN/menú/E2E
// sin lista); con OPS definida la lista manda y no hay host automático (se
// elimina la carrera de privilegios tras un reinicio). Fuera de alcance:
// autenticación real — esto es un control básico para servidores pequeños.
const OPS = new Set(
	(process.env.OPS || "")
		.split(",")
		.map((s) => s.trim().toLowerCase())
		.filter(Boolean)
);

module.exports = {
	PORT,
	CHUNK_SIZE,
	WORLD_HEIGHT,
	WORLD_MIN_Y,
	WORLD_MAX_Y,
	TICK_MS,
	SAVE_INTERVAL_MS,
	VIEW_DISTANCE_CHUNKS,
	UNLOAD_DISTANCE_CHUNKS,
	UNLOAD_INTERVAL_MS,
	DAY_CYCLE_MS,
	DAY_PHASES,
	isNightTime,
	isDayTime,
	MOON_DAYS,
	MOON_CYCLE_MS,
	seedMoonOffsetMs,
	SPAWN_GRACE_MS,
	DESPAWN_DIST,
	SEED,
	MENU_MODE,
	PLAYER_SKINS,
	EYE_HEIGHT,
	FALL_DAMAGE_FREE_BLOCKS,
	VOID_Y,
	JUMP_SPEED,
	GRAVITY,
	MAX_STACK,
	WS_MAX_PAYLOAD,
	MAX_CONNECTIONS,
	MAX_MSG_RATE,
	MAX_ACTION_RATE,
	MAX_MSG_BYTES,
	WORLD_ROOT,
	seedDir,
	setWorldSeed,
	worldPaths,
	GAMEMODES,
	sanitizeGamemode,
	SCHEMA_VERSION,
	DIMENSIONS,
	normalizeDimension,
	dimensionDir,
	worldPathsFor,
	LEGACY_ROOT_FILES,
	WORLD_SIZES,
	worldHalfExtent,
	sanitizeWorldSize,
	worldSizeBlocks,
	OPS
};
