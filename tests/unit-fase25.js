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

r.done();