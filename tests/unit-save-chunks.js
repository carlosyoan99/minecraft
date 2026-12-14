"use strict";
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { Reporter } = require("./helpers.js");
const constants = require("../server/constants.js");
const P = require("../server/state.js");
const world = require("../server/world.js");
const save = require("../server/save.js");
const r = new Reporter();

// API
r.check("save.saveWorld es función", typeof save.saveWorld === "function");
r.check("save.loadWorld es función", typeof save.loadWorld === "function");

// corrupto no tumba
{
	const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "mc-ch-"));
	constants.worldPaths.worldRoot = path.join(TMP, "worldroot");
	constants.worldPaths.worldDir = path.join(TMP, "world");
	constants.worldPaths.chunksDir = path.join(TMP, "world", "chunks");
	constants.worldPaths.metaFile = path.join(TMP, "world", "world.json");
	fs.mkdirSync(constants.worldPaths.chunksDir, { recursive: true });
	fs.writeFileSync(path.join(constants.worldPaths.chunksDir, "bad_0.json"), "{corrupto");
	P.chunks.clear(); P.dirtyChunks.clear(); world.setDiskLoader(null);
	let ok = true; try { save.loadWorld(); } catch (_e) { ok = false; }
	r.check("loadWorld tolera chunk corrupto", ok);
}
{
	const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "mc-ch-"));
	constants.worldPaths.worldRoot = path.join(TMP, "worldroot");
	constants.worldPaths.worldDir = path.join(TMP, "world");
	constants.worldPaths.chunksDir = path.join(TMP, "world", "chunks");
	constants.worldPaths.metaFile = path.join(TMP, "world", "world.json");
	fs.mkdirSync(constants.worldPaths.chunksDir, { recursive: true });
	fs.writeFileSync(constants.worldPaths.metaFile, "{corrupto");
	let ok = true; try { save.loadWorld(); } catch (_e) { ok = false; }
	r.check("loadWorld tolera world.json corrupto", ok);
}

r.done();
