"use strict";
const constants = require("../server/constants.js");
const state = require("../server/state.js");

let ok = 0, fail = 0;
function check(name, cond) {
	if (cond) { console.log("  ✓ " + name); ok++; }
	else { console.log("  ✗ " + name); fail++; }
}
const world = require("../server/world.js");
const endGen = require("../server/end-gen.js");
world.setDiskLoader(() => null);
state.getDim("end").chunks.clear();
endGen.resetNoiseCache();
const worldPaths = constants.worldPaths;
worldPaths.currentSeed = "miSemilla2026";
worldPaths.worldDir = "/tmp/wf25";

console.log("\n1. Dimensiones F25");
check("DIMENSIONS incluye end", constants.DIMENSIONS.has("end"));
check("normalizeDimension end", constants.normalizeDimension("end") === "end");
const en = state.getDim("end");
check("getDim end devuelve contenedor", !!en);
check("end chunks aislados", en.chunks !== state.getDim("overworld").chunks);

console.log("\n2. Generación End");
const { CHUNK_SIZE, WORLD_MIN_Y, WORLD_MAX_Y } = constants;
world.getChunk(0, 0, "end");
let endstone = 0, air = 0, obs = 0;
for (let x = 0; x < CHUNK_SIZE; x++)
	for (let z = 0; z < CHUNK_SIZE; z++)
		for (let y = WORLD_MIN_Y; y <= WORLD_MAX_Y; y++) {
			const b = world.getBlock(x, y, z, "end");
			if (b === constants.B.END_STONE) endstone++;
			if (b === constants.B.AIR) air++;
			if (b === constants.B.OBSIDIAN) obs++;
		}
check("hay end stone en el End", endstone > 0, `endstone=${endstone}`);
check("hay vacío (void) en el End", air > 0, `air=${air}`);

console.log(`\n${ok} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);