"use strict";
const { Reporter } = require("./helpers.js");
const constants = require("../server/constants.js");
const state = require("../server/state.js");
const players = require("../server/players.js");

const r = new Reporter();

// A3 (infra): tercera dimensión registrada
{
	r.check("DIMENSIONS incluye end", constants.DIMENSIONS.has("end"));
	r.check("normalizeDimension end", constants.normalizeDimension("end") === "end");
	const en = constants.worldPathsFor("mundoX", "end");
	r.check("worldPathsFor end en subcarpeta end", en.chunksDir.endsWith(require("node:path").join("mundox", "end", "chunks")));
	const ow = constants.worldPathsFor("mundoX", "overworld");
	r.check("worldPathsFor end distinto de overworld", ow.chunksDir !== en.chunksDir);
}

// state por dimensión
{
	const en = state.getDim("end");
	const ow = state.getDim("overworld");
	r.check("getDim end devuelve contenedor", !!en);
	r.check("end distinto de overworld", en !== ow);
	r.check("chunks distintos por dimensión", en.chunks !== ow.chunks);
}

// players: positions.end retrocompatible
{
	const p = players.createPlayer({ id: "e1", name: "T", x: 1, y: 2, z: 3, dimension: "end" });
	r.check("player dimension end", p.dimension === "end");
	r.check("positions.end inicializado", p.positions.end === null || typeof p.positions.end === "object");
	const p2 = players.createPlayer({ id: "e2", name: "T2", x: 1, y: 2, z: 3 });
	r.check("player sin dimension => overworld", p2.dimension === "overworld");
	r.check("positions.end null por defecto", p2.positions.end === null);
}

// A1: generación End básica
{
	const constants = require("../server/constants.js");
	const world = require("../server/world.js");
	const state = require("../server/state.js");
	const endGen = require("../server/end-gen.js");
	world.setDiskLoader(() => null);
	state.getDim("end").chunks.clear();
	endGen.resetNoiseCache();
	const { CHUNK_SIZE, WORLD_MIN_Y, WORLD_MAX_Y, B } = constants;
	const c = world.getChunk(0, 0, "end");
	r.check("getChunk end devuelve chunk", !!c);
	let endstone = 0, air = 0;
	for (let x = 0; x < CHUNK_SIZE; x++)
		for (let z = 0; z < CHUNK_SIZE; z++)
			for (let y = WORLD_MIN_Y; y <= WORLD_MAX_Y; y++) {
				const b = world.getBlock(x, y, z, "end");
				if (b === B.END_STONE) endstone++;
				if (b === B.AIR) air++;
			}
	r.check("hay end stone en el End", endstone > 0, `endstone=${endstone}`);
	r.check("hay vacío (void) en el End", air > 0, `air=${air}`);

	// determinismo
	state.getDim("end").chunks.clear();
	const a = [];
	for (let y = WORLD_MIN_Y; y <= WORLD_MAX_Y; y++) a.push(world.getBlock(3, y, 4, "end"));
	state.getDim("end").chunks.clear();
	const b2 = [];
	for (let y = WORLD_MIN_Y; y <= WORLD_MAX_Y; y++) b2.push(world.getBlock(3, y, 4, "end"));
	r.check("End determinista (misma columna)", JSON.stringify(a) === JSON.stringify(b2));

	// no rompe overworld
	state.getDim("overworld").chunks.clear();
	world.getChunk(0, 0, "overworld");
	const bottom = world.getBlock(0, WORLD_MIN_Y, 0, "overworld");
	r.check("overworld bedrock piso intacto", bottom === B.BEDROCK, `bottom=${bottom}`);
}

r.done();