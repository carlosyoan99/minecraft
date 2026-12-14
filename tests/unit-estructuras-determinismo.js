"use strict";
const { Reporter } = require("./helpers.js");
const world = require("../server/world.js");
const structures = require("../server/structures.js");
world.setDiskLoader(() => null);
const r = new Reporter();

function sig() {
	// firma simple de algunos chunks generados (determinista por seed en constants)
	const keys = ["0,0","1,0","0,1","-1,-1"];
	return keys.map(k => {
		const [cx,cz]=k.split(",").map(Number);
		const c = world.getChunk(cx,cz);
		// muestrear algunos bloques
		let s = 0;
		for (let i=0;i<16;i++) { const v = c.get ? c.get(i,0,i) : 0; s = (s*31 + (v||0)) >>> 0; }
		return `${k}:${s}`;
	}).join("|");
}

const a = sig();
const b = sig();
r.check("generación/estructuras deterministas en misma ejecución", a === b, `a=${a} b=${b}`);
r.check("structures exporta API", typeof structures === "object" && structures !== null);
r.done();
