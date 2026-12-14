// @ts-check
"use strict";

// ============================================================
// CONFIGURACIÓN Y CONSTANTES COMPARTIDAS DEL SERVIDOR (FACHADA)
// Split por dominio (Fase 23, refactor con fachada intacta — mismo
// patrón que world.js/mobs.js en la F18): la lógica vive en
//   constants-world.js       mundo, rutas, guardado, tamaños, OPS
//   constants-ids.js         IDs B/I y predicados de bloque/ítem base
//   constants-blocks.js      solidez, combustible, comida
//   constants-mining.js      durezas, velocidad y cosecha
//   constants-gear.js        durabilidad, armadura, arco y daño
//   constants-progression.js XP, drops de menas, cría, catálogos
//   constants-mobs.js        colores y conjuntos de especies
// Este módulo solo re-exporta TODO lo anterior (124 símbolos) más los
// aliases de compatibilidad derivados de worldPaths. No añadir lógica
// aquí: va a su módulo de dominio. No romper esta fachada (la importan
// ~todo el servidor y los tests de sincronía unit-sync/audit-fase5).
// ============================================================
const world = require("./constants-world.js");
const ids = require("./constants-ids.js");
const blocks = require("./constants-blocks.js");
const mining = require("./constants-mining.js");
const gear = require("./constants-gear.js");
const progression = require("./constants-progression.js");
const mobs = require("./constants-mobs.js");

module.exports = {
	...world,
	...ids,
	...blocks,
	...mining,
	...gear,
	...progression,
	...mobs,
	// Aliases de compatibilidad (snapshot inicial; la fuente de verdad es worldPaths)
	WORLD_DIR: world.worldPaths.worldDir,
	CHUNKS_DIR: world.worldPaths.chunksDir,
	LEGACY_FILE: world.worldPaths.legacyFile,
	META_FILE: world.worldPaths.metaFile
};
