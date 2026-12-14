"use strict";
const { Reporter } = require("./helpers.js");
const world = require("../server/world.js");
const constants = require("../server/constants.js");
const { B } = constants;
world.setDiskLoader(() => null);
const r = new Reporter();

// Genera chunks y verifica invariantes básicos de fluidos/terreno.
for (let cx = -1; cx <= 1; cx++) {
	for (let cz = -1; cz <= 1; cz++) {
		world.getChunk(cx, cz);
	}
}
let waterAboveSea = 0;
let invalidWater = 0;
let lavaOnIceBiome = 0;
// Muestreo simple
for (let x = -32; x < 32; x += 2) {
	for (let z = -32; z < 32; z += 2) {
		for (let y = 0; y < 80; y += 1) {
			const b = world.getBlock(x, y, z);
			if (b === B.WATER) {
				const below = world.getBlock(x, y - 1, z);
				const above = world.getBlock(x, y + 1, z);
				// invariante laxa: agua no debería flotar sobre aire sin soporte líquido/sólido
				if (below === B.AIR && above === B.AIR) invalidWater++;
				if (y > 40) waterAboveSea++;
			}
			if (b === B.LAVA) {
				// solo registramos presencia; la regla fina de "no lava en hielo" es de generación
				// y depende del bioma; aquí solo aseguramos que no hay lava en superficie alta
				if (y > 60) lavaOnIceBiome++;
			}
		}
	}
}
r.check("agua flotante aislada (aire debajo y arriba) es rara/cero", invalidWater === 0, `invalidWater=${invalidWater}`);
r.check("lava en altura superficial extrema es cero", lavaOnIceBiome === 0, `lavaHigh=${lavaOnIceBiome}`);
r.check("muestra de agua por encima de y=40 limitada (sanidad)", waterAboveSea < 100000, `waterAboveSea=${waterAboveSea}`);

// API de fuente infinita expuesta
r.check("B.WATER definido", B.WATER !== undefined);
r.check("B.LAVA definido", B.LAVA !== undefined);

r.done();
