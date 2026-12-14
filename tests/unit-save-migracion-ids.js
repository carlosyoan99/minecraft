"use strict";
// ============================================================
// GUARDIA DE INTEGRIDAD DE GUARDADO (Fase 1/15)
// Tolerancia ante datos corruptos/futuros y presencia de API de
// persistencia. El round-trip completo ya lo cubre unit-persistencia;
// aquí se fijan invariantes de resiliencia. No toca F23.
// ============================================================
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { Reporter } = require("./helpers.js");
const constants = require("../server/constants.js");

const r = new Reporter();

const save = require("../server/save.js");
const world = require("../server/world.js");

// 1) API esperada existe (regresión por refactor)
for (const name of ["saveWorld", "loadWorld"]) {
	r.check(`save exporta ${name}`, typeof save[name] === "function");
}
for (const name of ["getChunk", "getBlock", "setBlock"]) {
	r.check(`world exporta ${name}`, typeof world[name] === "function");
}

// 2) world.json con schemaVersion futuro no tumba loadWorld
{
	const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "mc-ids-"));
	constants.worldPaths.worldRoot = path.join(TMP, "worldroot");
	constants.worldPaths.worldDir = path.join(TMP, "world");
	constants.worldPaths.chunksDir = path.join(TMP, "world", "chunks");
	constants.worldPaths.metaFile = path.join(TMP, "world", "world.json");
	fs.mkdirSync(constants.worldPaths.chunksDir, { recursive: true });
	fs.writeFileSync(constants.worldPaths.metaFile, JSON.stringify({ schemaVersion: 999999, seed: "test-ids", chests: {}, furnaces: {} }));
	let ok = true;
	try { save.loadWorld(); } catch (_e) { ok = false; }
	r.check("loadWorld con schemaVersion futuro no tumba proceso", ok);
}

// 3) world.json corrupto no tumba loadWorld
{
	const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "mc-ids-"));
	constants.worldPaths.worldRoot = path.join(TMP, "worldroot");
	constants.worldPaths.worldDir = path.join(TMP, "world");
	constants.worldPaths.chunksDir = path.join(TMP, "world", "chunks");
	constants.worldPaths.metaFile = path.join(TMP, "world", "world.json");
	fs.mkdirSync(constants.worldPaths.chunksDir, { recursive: true });
	fs.writeFileSync(constants.worldPaths.metaFile, "{no json");
	let ok = true;
	try { save.loadWorld(); } catch (_e) { ok = false; }
	r.check("loadWorld con world.json corrupto no tumba proceso", ok);
}

// 4) chunk corrupto no tumba getChunk
{
	const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "mc-ids-"));
	constants.worldPaths.worldRoot = path.join(TMP, "worldroot");
	constants.worldPaths.worldDir = path.join(TMP, "world");
	constants.worldPaths.chunksDir = path.join(TMP, "world", "chunks");
	constants.worldPaths.metaFile = path.join(TMP, "world", "world.json");
	fs.mkdirSync(constants.worldPaths.chunksDir, { recursive: true });
	fs.writeFileSync(path.join(constants.worldPaths.chunksDir, "9_9.json"), "corrupto");
	// reset estado de chunks para forzar lectura
	const P = require("../server/state.js");
	P.chunks.clear();
	world.setDiskLoader(null);
	let ok = true;
	try { world.getChunk(9, 9); } catch (_e) { ok = false; }
	r.check("getChunk con chunk corrupto no tumba proceso", ok);
}

r.done();
