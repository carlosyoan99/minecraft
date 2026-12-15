// @ts-check
"use strict";

// ============================================================
// GUARDADO ASÍNCRONO (C1, REN-1/SV-4 — extraído en Fase 18, D-4)
// Cola por lotes con setImmediate. Fase 24 (A1): soporta dimensión
// (overworld/nether) con cola/estado independiente por dimensión.
// ============================================================
const fs = require("node:fs");
const log = require("./log.js");
const constants = require("./constants.js");
/** @type {any} state — imported from unchecked module */
const state = require("./state.js");
/** @type {any} */
const world = require("./world.js");
const { buildMeta } = require("./save-meta.js");

const SAVE_BATCH_SIZE = 6; // chunks por lote (~6-15 ms de escritura por iteración)
const asyncSavingByDim = new Map();

function pathsFor(dim) {
	return constants.worldPathsFor(constants.worldPaths.currentSeed, dim);
}

// Programa el guardado asíncrono de los chunks sucios. Idempotente por dim.
function saveWorldAsync(dim = "overworld") {
	const P = constants.worldPaths;
	if (!P.currentSeed) return;
	if (asyncSavingByDim.get(dim)) return;
	const dimState = state.getDim(dim);
	const paths = pathsFor(dim);
	if (!dimState.dirtyChunks.size && fs.existsSync(paths.metaFile)) return; // nada que guardar
	asyncSavingByDim.set(dim, true);
	let written = 0;
	const processBatch = () => {
		let n = 0;
		for (const key of dimState.dirtyChunks) {
			const arr = dimState.chunks.get(key);
			if (!arr) {
				dimState.dirtyChunks.delete(key);
				continue;
			}
			try {
				world.writeChunkFile(key, arr, dim);
				dimState.dirtyChunks.delete(key);
				written++;
			} catch (e) {
				log.error(`Error escribiendo chunk ${key} (${dim}, se reintentará):`, e.message);
				asyncSavingByDim.set(dim, false);
				return;
			}
			if (++n >= SAVE_BATCH_SIZE) break;
		}
		if (dimState.dirtyChunks.size) {
			setImmediate(processBatch);
			return;
		}
		asyncSavingByDim.set(dim, false);
		if (fs.existsSync(paths.metaFile)) {
			try {
				fs.copyFileSync(paths.metaFile, `${paths.metaFile}.bak`);
			} catch (e) {
				log.warn(`⚠️  No se pudo crear el backup de world.json (${dim}): ${e.message}`);
			}
		}
		try {
			world.atomicWrite(paths.metaFile, JSON.stringify(buildMeta(dim), null, 2));
		} catch (e) {
			log.error(`Error escribiendo world.json (${dim}):`, e.message);
		}
		log.info(`💾 Mundo guardado [${dim}] (${written} chunks escritos, ${dimState.chunks.size} en memoria, ${dimState.mobs.length} mobs)`);
	};
	try {
		if (!fs.existsSync(paths.worldDir)) fs.mkdirSync(paths.worldDir, { recursive: true });
		if (!fs.existsSync(paths.chunksDir)) fs.mkdirSync(paths.chunksDir, { recursive: true });
	} catch (e) {
		asyncSavingByDim.set(dim, false);
		log.error(`Error creando directorios de guardado (${dim}):`, e.message);
		return;
	}
	setImmediate(processBatch);
}

module.exports = {
	saveWorldAsync,
	SAVE_BATCH_SIZE
};
