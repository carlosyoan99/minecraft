"use strict";
// ============================================================
// AUDITORÍA DE LA FASE 24 — Nether Update (primera dimensión)
//
// Comprobaciones independientes (no repetir unit-fase24, que fija el
// contrato fino): IDs ≤ 255 y sin colisiones, presupuesto de generación
// del Nether, presencia real de lava/netherrack en muchos chunks, ausencia
// de agua, determinismo, aislamiento por dimensión (contenedores),
// portal (tryActivatePortalAt, buildPortal), escala 8:1, SCHEMA_VERSION 6.
//
// Uso: node tests/audit-fase24.js   (lo lanza `node tests/run.js --audit`)
// ============================================================
const world = require("../server/world.js");
const state = require("../server/state.js");
const constants = require("../server/constants.js");
const dimensions = require("../server/dimensions.js");
const { ItemStack } = require("../server/items.js");

const { B, I, CHUNK_SIZE, WORLD_HEIGHT, WORLD_MIN_Y, WORLD_MAX_Y, SCHEMA_VERSION } = constants;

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
check("ningún bloque pasa de 255 (chunk Uint8Array)", maxB <= 255, `max=${maxB}`);
const todos = [...Object.values(B), ...Object.values(I)];
const colisiones = todos.filter((v, i) => todos.indexOf(v) !== i);
check("sin IDs duplicados entre bloques e ítems", colisiones.length === 0);
check("OBSIDIAN y PORTAL existen", B.OBSIDIAN != null && B.PORTAL != null);

// ------------------------------------------------------------
// 2. Presupuesto de generación del Nether (radio 2 = 25 chunks)
// ------------------------------------------------------------
console.log("\n2. Generación del Nether");
state.getDim("nether").chunks.clear();
const tiempos = [];
for (let cx = -2; cx <= 2; cx++)
	for (let cz = -2; cz <= 2; cz++) {
		const t0 = performance.now();
		world.generateChunk(cx, cz, "nether");
		tiempos.push(performance.now() - t0);
	}
tiempos.sort((a, b) => a - b);
const mediana = tiempos[Math.floor(tiempos.length / 2)];
const p95 = tiempos[Math.floor(tiempos.length * 0.95)];
info(`mediana ${mediana.toFixed(1)} ms/chunk, p95 ${p95.toFixed(1)} ms`);
check("mediana de generación nether < 80 ms/chunk", mediana < 80);

// ------------------------------------------------------------
// 3. Bedrock piso/techo, netherrack, lava, sin agua
// ------------------------------------------------------------
console.log("\n3. Terreno del Nether");
state.getDim("nether").chunks.clear();
world.getChunk(0, 0, "nether");
let bedFloor = 0, bedCeil = 0, netherrack = 0, lava = 0, water = 0;
for (let x = 0; x < CHUNK_SIZE; x++)
	for (let z = 0; z < CHUNK_SIZE; z++) {
		const b0 = world.getBlock(x, WORLD_MIN_Y, z, "nether");
		const b1 = world.getBlock(x, WORLD_MAX_Y, z, "nether");
		if (b0 === B.BEDROCK) bedFloor++;
		if (b1 === B.BEDROCK) bedCeil++;
		for (let y = WORLD_MIN_Y + 2; y <= WORLD_MAX_Y - 2; y++) {
			const b = world.getBlock(x, y, z, "nether");
			if (b === B.NETHERRACK) netherrack++;
			else if (b === B.LAVA) lava++;
			else if (b === B.WATER) water++;
		}
	}
info(`bedFloor ${bedFloor}, bedCeil ${bedCeil}, netherrack ${netherrack}, lava ${lava}, water ${water}`);
check("bedrock piso completo", bedFloor === CHUNK_SIZE * CHUNK_SIZE);
check("bedrock techo completo", bedCeil === CHUNK_SIZE * CHUNK_SIZE);
check("hay netherrack (>1000)", netherrack > 1000);
check("hay lava en el nether", lava > 0);
check("sin agua en el nether", water === 0);

// ------------------------------------------------------------
// 4. Determinismo
// ------------------------------------------------------------
console.log("\n4. Determinismo");
state.getDim("nether").chunks.clear();
const a = [];
const b = [];
for (let y = WORLD_MIN_Y; y <= WORLD_MAX_Y; y++) a.push(world.getBlock(5, y, 7, "nether"));
state.getDim("nether").chunks.clear();
for (let y = WORLD_MIN_Y; y <= WORLD_MAX_Y; y++) b.push(world.getBlock(5, y, 7, "nether"));
check("nether determinista (misma columna)", JSON.stringify(a) === JSON.stringify(b));

// ------------------------------------------------------------
// 5. Aislamiento por dimensión (contenedores separados)
// ------------------------------------------------------------
console.log("\n5. Aislamiento por dimensión");
const ow = state.getDim("overworld");
const ne = state.getDim("nether");
check("contenedores distintos", ow !== ne);
check("chunks distintos", ow.chunks !== ne.chunks);
check("mobs distintos", ow.mobs !== ne.mobs);
check("dirtyChunks distintos", ow.dirtyChunks !== ne.dirtyChunks);
check("furnaces distintos", ow.furnaces !== ne.furnaces);
check("chests distintos", ow.chests !== ne.chests);

// ------------------------------------------------------------
// 6. Overworld intacto (no bedrock forzado en techo)
// ------------------------------------------------------------
console.log("\n6. Overworld intacto");
state.getDim("overworld").chunks.clear();
world.getChunk(0, 0, "overworld");
check("overworld bedrock en el piso", world.getBlock(0, WORLD_MIN_Y, 0, "overworld") === B.BEDROCK);
check("overworld techo no es bedrock forzado", world.getBlock(0, WORLD_MAX_Y, 0, "overworld") !== B.BEDROCK);

// ------------------------------------------------------------
// 7. Escala 8:1
// ------------------------------------------------------------
console.log("\n7. Escala de coordenadas");
check("overworld->nether: 80 -> 10", dimensions.scaleCoord(80, "overworld") === 10);
check("nether->overworld: 10 -> 80", dimensions.scaleCoord(10, "nether") === 80);
check("targetDim overworld -> nether", dimensions.targetDim("overworld") === "nether");
check("targetDim nether -> overworld", dimensions.targetDim("nether") === "overworld");

// ------------------------------------------------------------
// 8. Portal: tryActivatePortalAt crea interior PORTAL al completar marco
// ------------------------------------------------------------
console.log("\n8. Portal");
state.getDim("overworld").chunks.clear();
world.setDiskLoader(() => null);
// Marco 4x5 en (0..3, 10..14, z=0), hueco interior (1..2, 11..13)
for (let dx = 0; dx < 4; dx++)
	for (let dy = 0; dy < 5; dy++) {
		const edge = dx === 0 || dx === 3 || dy === 0 || dy === 4;
		if (edge) world.setBlock(dx, 10 + dy, 0, B.OBSIDIAN, "overworld");
	}
const activated = dimensions.tryActivatePortalAt(1, 11, 0, "overworld");
check("tryActivatePortalAt activa el portal", activated === true);
check("interior (1,11,0) es PORTAL", world.getBlock(1, 11, 0, "overworld") === B.PORTAL);
check("interior (2,12,0) es PORTAL", world.getBlock(2, 12, 0, "overworld") === B.PORTAL);

// ------------------------------------------------------------
// 9. enterDimension rechaza si no está en portal
// ------------------------------------------------------------
console.log("\n9. Validación enterDimension");
state.getDim("overworld").chunks.clear();
state.getDim("nether").chunks.clear();
world.setDiskLoader(() => null);
const p = { id: "audit-p", name: "Audit", x: 0.5, y: 10, z: 0.5, dimension: "overworld", positions: {} };
const noPortal = dimensions.enterDimension(p);
check("enterDimension rechaza sin portal (not_in_portal)", noPortal.ok === false && noPortal.reason === "not_in_portal");

// ------------------------------------------------------------
// 10. SCHEMA_VERSION intacto
// ------------------------------------------------------------
console.log("\n10. Schema");
check("SCHEMA_VERSION sigue en 6", SCHEMA_VERSION === 6);

console.log(`\n${checks.filter((c) => c.ok).length} OK, ${checks.filter((c) => !c.ok).length} FAIL`);
process.exit(checks.some((c) => !c.ok) ? 1 : 0);
