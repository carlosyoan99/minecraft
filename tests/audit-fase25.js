"use strict";
const constants = require("../server/constants.js");
const state = require("../server/state.js");

let ok = 0, fail = 0;
function check(name, cond) {
	if (cond) { console.log("  ✓ " + name); ok++; }
	else { console.log("  ✗ " + name); fail++; }
}
console.log("\n1. Dimensiones F25");
check("DIMENSIONS incluye end", constants.DIMENSIONS.has("end"));
check("normalizeDimension end", constants.normalizeDimension("end") === "end");
const en = state.getDim("end");
check("getDim end devuelve contenedor", !!en);
check("end chunks aislados", en.chunks !== state.getDim("overworld").chunks);
console.log(`\n${ok} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);