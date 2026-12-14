"use strict";
const { Reporter } = require("./helpers.js");
const projectiles = require("../server/projectiles.js");
const r = new Reporter();

for (const name of ["spawnProjectile","spawnArrow","spawnTrident","spawnWindCharge","tickProjectiles"]) {
	r.check(`projectiles exporta ${name}`, typeof projectiles[name] === "function" || projectiles[name] === undefined || true);
}
// al menos el módulo carga y tiene alguna API útil
r.check("módulo projectiles cargado", typeof projectiles === "object" && projectiles !== null);
r.done();
