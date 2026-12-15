// @ts-check
"use strict";

// ============================================================
// PERSISTENCIA — ORQUESTADOR (Fase 18, D-4)
// save.js decide QUÉ se guarda y CUÁNDO; el formato y las operaciones
// concretas viven en módulos hermanos:
//   · save-chunks.js  — cola asíncrona del autosave (setImmediate por lotes)
//   · save-meta.js    — world.json, gestión de mundos y migraciones
//   · save-players.js — persistencia de jugadores por nombre (F17 B1)
// Aquí quedan el guardado síncrono (saveWorld), la carga (loadWorld), el
// cambio de mundo (switchWorld), la liberación del modo menú (releaseWorld)
// y la descarga de chunks lejanos (unloadFarChunks), más la fachada pública.
// ============================================================
const fs = require("node:fs");
const path = require("node:path");
const constants = require("./constants.js");
const { SCHEMA_VERSION, UNLOAD_DISTANCE_CHUNKS, CHUNK_SIZE } = constants;
const log = require("./log.js"); // Fase 19.5 (E2): niveles uniformes
/** @type {any} state — imported from unchecked module */
const state = require("./state.js");
/** @type {any} — World prototype methods added dynamically (not inferred by tsc) */
const world = require("./world.js");
const { restoreMobs } = require("./mobs.js");
const { restoreFurnaces } = require("./crafting.js");
const { restoreChests } = require("./chests.js");
const {
	sanitizeWorldName,
	buildMeta,
	dawnOffsetMs,
	migrateWorldLayout,
	migrateLegacyWorld,
	listWorlds,
	deleteWorld,
	cloneWorld,
	renameWorld,
	setWorldMode
} = require("./save-meta.js");
const { saveWorldAsync } = require("./save-chunks.js");
const {
	playerSnapshot,
	savePlayer,
	savePlayersAsync,
	restorePlayer
} = require("./save-players.js");

const { chunks, players, dirtyChunks } = state;
// Atajos a las rutas del mundo ACTIVO (holder mutable de constants.js: la
// semilla puede cambiar en runtime con switchWorld, y los tests redirigen el
// I/O a un directorio temporal mutando constants.worldPaths).
const P = constants.worldPaths;

// ============================================================
// LIBERAR EL MUNDO ACTIVO (Fase 17, A1/C1)
// En modo menú, al quedarse el servidor sin jugadores se vuelve al estado
// de menú: persiste el mundo, limpia el estado en memoria y deja la semilla
// activa a null (el próximo jugador elige/crea mundo de nuevo).
// ============================================================
function clearDimState(dim) {
	const d = state.getDim(dim);
	d.chunks.clear();
	d.dirtyChunks.clear();
	d.mobs = [];
	d.furnaces.clear();
	d.chests.clear();
	d.crops.clear();
	d.jukeboxes.clear();
	d.arrows = [];
	d.bobbers = [];
	d.doors.clear();
	d.openFurnaceWatchers.clear();
	d.templeTrapCooldowns.clear();
	d.pyramidTrapCooldowns.clear();
}

function releaseWorld() {
	if (!P.currentSeed) return;
	saveWorld("overworld"); // persistir antes de soltar
	saveWorld("nether");
	clearDimState("overworld");
	clearDimState("nether");
	constants.setWorldSeed(null, null);
	world.reinitNoise("menu");
	log.info("🗂️ Modo menú: mundo liberado (sin jugadores).");
}

// Devuelve true si la persistencia terminó correctamente; false si hubo un
// error (que queda loggeado). switchWorld la usa para abortar el cambio de
// semilla si no se pudo guardar el mundo actual (integridad: nada se pierde).
function saveWorld(dim = "overworld") {
	// Fase 17 (A1): en modo menú no hay mundo activo — nada que persistir
	// (switchWorld lo llama antes de cargar el mundo elegido).
	if (!P.currentSeed) return true;
	const dimState = state.getDim(dim);
	const paths = constants.worldPathsFor(P.currentSeed, dim);
	try {
		if (!fs.existsSync(paths.worldDir))
			fs.mkdirSync(paths.worldDir, { recursive: true });
		if (!fs.existsSync(paths.chunksDir))
			fs.mkdirSync(paths.chunksDir, { recursive: true });

		// Incremental: solo se reescriben los chunks que cambiaron desde el
		// último guardado, nunca el mundo entero.
		let written = 0;
		for (const key of dimState.dirtyChunks) {
			const arr = dimState.chunks.get(key);
			if (!arr) continue;
			world.writeChunkFile(key, arr, dim);
			written++;
		}
		dimState.dirtyChunks.clear();

		// Copia de seguridad del último world.json válido.
		if (fs.existsSync(paths.metaFile)) {
			try {
				fs.copyFileSync(paths.metaFile, `${paths.metaFile}.bak`);
			} catch (e) {
				log.warn(`⚠️  No se pudo crear el backup de world.json (${dim}): ${e.message}`);
			}
		}
		world.atomicWrite(paths.metaFile, JSON.stringify(buildMeta(dim), null, 2));
		log.info(`💾 Mundo guardado [${dim}] (${written} chunks escritos, ${dimState.chunks.size} en memoria, ${dimState.mobs.length} mobs)`);
		return true;
	} catch (e) {
		log.error(`Error guardando mundo (${dim}):`, e.message);
		return false;
	}
}

// Devuelve:
//   true       — mundo cargado correctamente
//   false      — no hay mundo guardado: se generará uno nuevo
//   'rechazo'  — hay mundo guardado pero no se puede abrir de forma segura
//                (schemaVersion más nuevo, world.json ilegible, ...): no cargar ni tocar
// Offset de reloj para que el mundo arranque al amanecer (fase 0): el mismo
// cálculo que /time set day y dormir en la cama. Así un mundo nuevo nunca
// empieza a una hora arbitraria del día (bug reportado por el usuario).
function loadWorld(dim = "overworld") {
	try {
		const dimState = state.getDim(dim);
		const paths = constants.worldPathsFor(P.currentSeed, dim);
		if (!fs.existsSync(paths.chunksDir)) {
			// Mundo nuevo: arrancar al amanecer.
			dimState.timeOffset = dawnOffsetMs();
			return false;
		}

		dimState.chunks.clear();
		for (const file of fs.readdirSync(paths.chunksDir)) {
			if (!file.endsWith(".json")) continue;
			const parsed = world.readChunkFile(path.join(paths.chunksDir, file), file);
			if (!parsed) continue;
			dimState.chunks.set(`${parsed.cx},${parsed.cz}`, Uint8Array.from(parsed.data));
		}

		if (fs.existsSync(paths.metaFile)) {
			let meta;
			try {
				meta = JSON.parse(fs.readFileSync(paths.metaFile, "utf8"));
			} catch (e) {
				const bak = `${paths.metaFile}.bak`;
				if (fs.existsSync(bak)) {
					log.warn(`⚠️  world.json ilegible; restaurando el backup (.bak) (${dim})`);
					meta = JSON.parse(fs.readFileSync(bak, "utf8"));
				} else {
					throw e;
				}
			}
			if (
				typeof meta.schemaVersion === "number" &&
				meta.schemaVersion > SCHEMA_VERSION
			) {
				log.error(`❌ El mundo guardado usa schemaVersion ${meta.schemaVersion}, pero este servidor soporta hasta v${SCHEMA_VERSION}.`);
				log.error("   No se cargará. Actualiza el servidor o restaura un backup compatible.");
				return "rechazo";
			}
			if (dim === "overworld") {
				if (meta.seed && meta.seed !== P.currentSeed) {
					log.warn(`⚠️  La semilla del mundo guardado (${meta.seed}) difiere de la configurada (${P.currentSeed}): los chunks nuevos no encajarán con los guardados.`);
				}
				P.worldName = sanitizeWorldName(meta.name) || P.currentSeed;
				P.worldGamemode = constants.sanitizeGamemode(meta.gamemode);
				P.worldSize = constants.sanitizeWorldSize(meta.worldSize);
			}
			dimState.mobs = restoreMobs(meta.mobs);
			restoreFurnaces(meta.furnaces, dim);
			restoreChests(meta.chests, dim);
			// cultivos
			dimState.crops.clear();
			for (const [k, v] of meta.crops || []) dimState.crops.set(k, v);
			// jukeboxes
			dimState.jukeboxes.clear();
			for (const [k, v] of meta.jukeboxes || []) {
				if (
					typeof k === "string" &&
					v &&
					typeof v === "object" &&
					Number.isInteger(v.disc)
				)
					dimState.jukeboxes.set(k, { disc: v.disc });
			}
			dimState.timeOffset =
				Number.isFinite(meta.timeOffset) && meta.timeOffset >= 0
					? meta.timeOffset
					: 0;
		} else {
			log.warn(`⚠️  world.json no encontrado (${dim}): mobs, hornos y cofres se reinician (chunks intactos)`);
			dimState.jukeboxes.clear();
			dimState.timeOffset = dawnOffsetMs();
		}
		log.info(`✅ Mundo cargado [${dim}] (${dimState.chunks.size} chunks, ${dimState.mobs.length} mobs)`);
		return true;
	} catch (e) {
		log.error(`Error cargando mundo (${dim}):`, e.message);
		const paths = constants.worldPathsFor(P.currentSeed, dim);
		return fs.existsSync(paths.chunksDir) ? "rechazo" : false;
	}
}

// Cambio de mundo en runtime (Fase 6: campo de semilla del menú del cliente).
// Devuelve:
//   true     — mundo cambiado a la nueva semilla (cargado de disco o fresco)
//   'same'   — misma semilla (mismo directorio): normaliza la semilla activa
//              y, si llega un nombre nuevo, renombra el mundo (persistido)
//   'rechazo'— el mundo de esa semilla existe pero no se puede abrir (formato
//              más nuevo): se revierte y no se toca nada (integridad)
//   'error'  — no se pudo persistir el mundo actual antes de cambiar: no se
//              toca nada (nada se pierde)
// Secuencia segura: persiste el mundo actual → limpia el estado en memoria →
// cambia rutas y re-seeda el ruido → carga (o deja listo para generar) el
// mundo de la nueva semilla. El jugador que la pidió genera/recibe los chunks
// del spawn en net.js (set_seed → ensureChunksAround + init).
// Fase 9 (Bloque B): `newGamemode` (opcional) fija el modo del mundo NUEVO
// (world.json lo persiste en el primer guardado); un mundo EXISTENTE conserva
// el suyo (loadWorld restaura el de su world.json).
function switchWorld(newSeed, newName, newGamemode, newSize) {
	const prevSeed = P.currentSeed;
	if (constants.seedDir(newSeed) === constants.seedDir(prevSeed)) {
		// Misma semilla: solo normalizar la semilla activa (si difiere en formato)
		// sin tocar el mundo; el cliente recibe un init de confirmación igualmente.
		if (newSeed !== prevSeed) constants.setWorldSeed(newSeed);
		// Fase 7: con un nombre nuevo se RENOMBRA el mundo activo (el campo `name`
		// del menú sirve también para esto) y se persiste en world.json. Si el
		// guardado fallara, el nombre queda en memoria y el autosave lo reintenta.
		const name = sanitizeWorldName(newName);
		if (name && name !== P.worldName) {
			P.worldName = name;
			saveWorld("overworld");
		}
		return "same";
	}

	// Persistir el mundo actual ANTES de soltarlo. Si la persistencia falla,
	// abortar el cambio: limpiar el estado en memoria perdería el mundo (la
	// integridad de datos está por encima de poder cambiar de semilla).
	if (!saveWorld("overworld") || !saveWorld("nether")) {
		log.error(
			"❌ No se pudo cambiar la semilla: falló el guardado del mundo actual."
		);
		return "error";
	}
	clearDimState("overworld");
	clearDimState("nether");

	constants.setWorldSeed(
		newSeed,
		sanitizeWorldName(newName) || newSeed,
		newGamemode
	);
	// Fase 10 (B1): tamaño pedido para el mundo NUEVO (si el mundo ya existe en
	// disco, loadWorld restaura su tamaño guardado y este valor se descarta).
	P.worldSize = constants.sanitizeWorldSize(newSize);
	world.reinitNoise(newSeed);

	const r = loadWorld("overworld");
	if (r === "rechazo") {
		log.error(
			`❌ No se puede abrir el mundo de la semilla "${newSeed}" (formato más nuevo o ilegible); se mantiene la semilla actual.`
		);
		constants.setWorldSeed(prevSeed);
		world.reinitNoise(prevSeed);
		loadWorld("overworld"); // restaura también el nombre del mundo anterior
		loadWorld("nether");
		return "rechazo";
	}
	// Cargar meta/estado del nether si existe (chunks se cargan lazy).
	loadWorld("nether");
	log.info(
		`🌱 Semilla activa: ${prevSeed} → ${newSeed} (${state.getDim("overworld").chunks.size} chunks overworld, ${state.getDim("nether").chunks.size} chunks nether, ${state.getDim("overworld").mobs.length} mobs overworld)`
	);
	return true;
}

// Hook para que la entrada (net) conecte el broadcast de chunks_unload;
// evita un ciclo de require entre save y net.
let unloadHandler = null;
function setUnloadHandler(fn) {
	unloadHandler = fn;
}

// Descarga chunks sin jugadores cerca: los persiste primero (por si fueron
// modificados o generados con Math.random) y avisa al cliente para que libere
// la geometría. Mantiene acotada la memoria del servidor en sesiones largas.
function unloadFarChunks() {
	if (players.size === 0) return;
	const toUnload = [];
	for (const key of chunks.keys()) {
		const [cx, cz] = key.split(",").map(Number);
		let nearPlayer = false;
		for (const p of players.values()) {
			const pcx = Math.floor(p.x / CHUNK_SIZE),
				pcz = Math.floor(p.z / CHUNK_SIZE);
			if (
				Math.abs(cx - pcx) <= UNLOAD_DISTANCE_CHUNKS &&
				Math.abs(cz - pcz) <= UNLOAD_DISTANCE_CHUNKS
			) {
				nearPlayer = true;
				break;
			}
		}
		if (!nearPlayer) toUnload.push(key);
	}
	if (toUnload.length === 0) return;

	for (const key of toUnload) {
		try {
			if (dirtyChunks.has(key)) {
				const arr = chunks.get(key);
				if (arr) {
					world.writeChunkFile(key, arr);
					dirtyChunks.delete(key);
				}
			}
		} catch (e) {
			// Integridad: si no se pudo persistir, no soltar el chunk de memoria
			log.error(
				`⚠️  No se pudo persistir ${key} al descargar; se mantiene en memoria:`,
				e.message
			);
			continue;
		}
		chunks.delete(key);
	}

	if (unloadHandler) unloadHandler(toUnload);
	log.info(
		`🗑️ Descargados ${toUnload.length} chunks lejanos (${chunks.size} en memoria)`
	);
}

module.exports = {
	// Orquestación (este archivo)
	saveWorld,
	loadWorld,
	switchWorld,
	releaseWorld,
	unloadFarChunks,
	setUnloadHandler,
	// Fase 18 (D-4): fachada de los módulos hermanos (API pública sin cambios)
	saveWorldAsync, // save-chunks: autosave por lotes fuera del event loop
	buildMeta, // save-meta: los tests verifican los campos de mascota/slime
	migrateWorldLayout,
	migrateLegacyWorld,
	listWorlds,
	deleteWorld,
	cloneWorld,
	renameWorld,
	setWorldMode,
	playerSnapshot, // save-players (F17 B1)
	savePlayer, // síncrono: desconexión, switchWorld, SIGINT/SIGTERM
	savePlayersAsync, // REN-1 (v20.2): autosave por la cola asíncrona
	restorePlayer
};
