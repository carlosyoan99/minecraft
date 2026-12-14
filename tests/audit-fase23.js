"use strict";
// ============================================================
// AUDITORÍA DE LA FASE 23 — Diferidos de la F22
//
// Comprobaciones independientes (no repetir unit-fase23, que fija el
// contrato fino): presupuesto de generación, presencia real de las cuevas
// frondosas y de tuff/caliza en muchos chunks, seguridad de IDs respecto
// al Uint8Array del chunk, empuje del breeze y retrocompatibilidad del
// campo `trim`.
//
// Uso: node tests/audit-fase23.js   (lo lanza `node tests/run.js --audit`)
// ============================================================
const world = require("../server/world.js");
const state = require("../server/state.js");
const generation = require("../server/generation.js");
const constants = require("../server/constants.js");
const mobs = require("../server/mobs.js");
const projectiles = require("../server/projectiles.js");
const { ItemStack } = require("../server/items.js");

const { B, I, CHUNK_SIZE, WORLD_HEIGHT, WORLD_MIN_Y, SCHEMA_VERSION } =
	constants;

const checks = [];
function check(name, ok, extra = "") {
	checks.push({ name, ok: !!ok, extra });
	if (ok) console.log(`  ✓ ${name}`);
	else console.log(`  ✗ ${name} ${extra}`);
}
function info(msg) {
	console.log(`  · ${msg}`);
}

world.setDiskLoader(() => null);

// ------------------------------------------------------------
// 1. IDs seguros para el chunk (Uint8Array) y sin colisiones
// ------------------------------------------------------------
console.log("\n1. IDs de bloque");
const maxB = Math.max(...Object.values(B));
check(
	"ningún bloque pasa de 255 (chunk Uint8Array)",
	maxB <= 255,
	`max=${maxB}`
);
const todos = [...Object.values(B), ...Object.values(I)];
const colisiones = todos.filter((v, i) => todos.indexOf(v) !== i);
check("sin IDs duplicados entre bloques e ítems", colisiones.length === 0);

// ------------------------------------------------------------
// 2. Presupuesto de generación (radio 2 = 25 chunks)
// ------------------------------------------------------------
console.log("\n2. Generación");
const tiempos = [];
for (let cx = -2; cx <= 2; cx++)
	for (let cz = -2; cz <= 2; cz++) {
		const t0 = performance.now();
		world.generateChunk(cx, cz);
		tiempos.push(performance.now() - t0);
	}
tiempos.sort((a, b) => a - b);
const mediana = tiempos[Math.floor(tiempos.length / 2)];
const p95 = tiempos[Math.floor(tiempos.length * 0.95)];
info(`mediana ${mediana.toFixed(1)} ms/chunk, p95 ${p95.toFixed(1)} ms`);
check("mediana de generación < 60 ms/chunk", mediana < 60);

// ------------------------------------------------------------
// 3. Lush Caves presentes y decoradas (radio 5 = 121 chunks)
// ------------------------------------------------------------
console.log("\n3. Cuevas frondosas");
let conMusgo = 0;
let conBayas = 0;
let conAzalea = 0;
for (let cx = -5; cx <= 5; cx++)
	for (let cz = -5; cz <= 5; cz++) {
		const data = state.chunks.get(`${cx},${cz}`) || world.generateChunk(cx, cz);
		let moss = false;
		let glow = false;
		let az = false;
		for (let i = 0; i < data.length; i++) {
			if (data[i] === B.MOSS_BLOCK) moss = true;
			else if (data[i] === B.GLOW_BERRIES) glow = true;
			else if (data[i] === B.AZALEA) az = true;
		}
		if (moss) conMusgo++;
		if (glow) conBayas++;
		if (az) conAzalea++;
	}
info(
	`chunks con musgo: ${conMusgo}, con bayas: ${conBayas}, con azalea: ${conAzalea} (de 121)`
);
check("las cuevas frondosas generan musgo", conMusgo > 0);
check("las cuevas frondosas generan bayas luminosas", conBayas > 0);
check("las cuevas frondosas generan azaleas", conAzalea > 0);
const lushA = generation.isLushCave(120, -240);
const lushB = generation.isLushCave(120, -240);
check("la máscara es determinista (dos lecturas iguales)", lushA === lushB);

// ------------------------------------------------------------
// 4. Tuff y caliza: densidad razonable y solo bajo tierra
// ------------------------------------------------------------
console.log("\n4. Tuff y caliza");
let tuff = 0;
let calcite = 0;
let sobreSuperficie = 0;
for (let cx = -5; cx <= 5; cx++)
	for (let cz = -5; cz <= 5; cz++) {
		const data = state.chunks.get(`${cx},${cz}`) || world.generateChunk(cx, cz);
		for (let x = 0; x < CHUNK_SIZE; x++)
			for (let z = 0; z < CHUNK_SIZE; z++)
				for (let ly = 0; ly < WORLD_HEIGHT; ly++) {
					const v = data[(ly * CHUNK_SIZE + z) * CHUNK_SIZE + x];
					const wy = ly + WORLD_MIN_Y;
					if (v === B.TUFF) {
						tuff++;
						if (wy > 30) sobreSuperficie++;
					} else if (v === B.CALCITE) {
						calcite++;
						if (wy > 30) sobreSuperficie++;
					}
				}
	}
const total = 121 * CHUNK_SIZE * CHUNK_SIZE * WORLD_HEIGHT;
info(
	`tuff ${((tuff / total) * 100).toFixed(3)} %, caliza ${((calcite / total) * 100).toFixed(3)} %`
);
check("hay tuff en el subsuelo", tuff > 0);
check("hay caliza en el subsuelo", calcite > 0);
check(
	"tuff/caliza no afloran en la superficie alta (Y > 30)",
	sobreSuperficie === 0,
	`${sobreSuperficie} bloques`
);

// ------------------------------------------------------------
// 5. Breeze: la bola de viento empuja sin dañar
// ------------------------------------------------------------
console.log("\n5. Breeze");
state.arrows.length = 0;
const breeze = mobs.createMob("breeze", 0, 10, 0);
projectiles.shootWindChargeFromMob(breeze, { x: 6, y: 10, z: 0 });
check(
	"el breeze dispara un proyectil de viento",
	state.arrows.length === 1 && state.arrows[0].kind === "wind"
);
const enviados = [];
const p = {
	id: "p-audit",
	x: -2,
	y: 10,
	z: 0,
	health: 20,
	kbUntil: 0,
	ws: { send: (raw) => enviados.push(JSON.parse(raw)) }
};
state.players.set(p.id, p);
projectiles.windBurst(0, 10, 0);
const kb = enviados.filter((e) => e.event === "knockback");
check("la ráfaga empuja al jugador (1 evento knockback)", kb.length === 1);
check("la ráfaga no hace daño", p.health === 20);
state.players.delete(p.id);
state.arrows.length = 0;

// ------------------------------------------------------------
// 6. Armor Trims: el campo es opcional (wire y guardado intactos)
// ------------------------------------------------------------
console.log("\n6. Armor Trims");
const armadura = I.IRON_CHESTPLATE ?? 225;
const sin = new ItemStack(armadura, 1, 200);
const con = new ItemStack(armadura, 1, 200, "gray");
check(
	"sin trim el JSON tiene 3 claves",
	Object.keys(JSON.parse(JSON.stringify(sin))).length === 3
);
check(
	"con trim el JSON añade solo `trim`",
	Object.keys(JSON.parse(JSON.stringify(con))).length === 4
);
check(
	"round-trip por JSON conserva el trim",
	ItemStack.from(JSON.parse(JSON.stringify(con))).trim === "gray"
);
check("SCHEMA_VERSION sigue en 6 (sin migración)", SCHEMA_VERSION === 6);

console.log(
	`\n${checks.filter((c) => c.ok).length} OK, ${checks.filter((c) => !c.ok).length} FAIL`
);
process.exit(checks.some((c) => !c.ok) ? 1 : 0);
