"use strict";
// ============================================================
// GUARDIA DE IDs INMUTABLES (server/public)
// Verifica que los IDs numéricos de bloques (B) e ítems (I) no
// se reasignen ni colisionen. Protege contra regresiones como
// reutilizar un ID de una fase cerrada para otro bloque.
// No depende de F23: valida invariantes estructurales y anclas
// históricas de fases cerradas 0-22.3.
// ============================================================
const { Reporter } = require("./helpers.js");
const c = require("../server/constants.js");

const r = new Reporter();

function checkUnique(map, label) {
	const seen = new Map(); // id -> name
	const dups = [];
	for (const [name, id] of Object.entries(map)) {
		if (seen.has(id)) dups.push(`${name}=${id} duplica ${seen.get(id)}`);
		else seen.set(id, name);
	}
	r.check(`${label}: sin IDs duplicados`, dups.length === 0, dups.join(", "));
}

function checkInts(map, label, max) {
	const bad = [];
	for (const [name, id] of Object.entries(map)) {
		if (!Number.isInteger(id) || id < 0 || id > max) bad.push(`${name}=${id}`);
	}
	r.check(`${label}: IDs enteros en rango 0..${max}`, bad.length === 0, bad.join(", "));
}

// 1) Unicidad y rango
checkUnique(c.B, "B (bloques)");
checkUnique(c.I, "I (ítems)");
// Los IDs de bloque se serializan en chunks (Uint8Array en partes del pipeline) y
// deben caber en 0..255. Los ítems comparten espacio numérico con bloques en algunos
// flujos pero se guardan como enteros; se permite >255 si ya existe, pero se vigila.
checkInts(c.B, "B (bloques)", 255);
{
	const bad = [];
	for (const [name, id] of Object.entries(c.I)) {
		if (!Number.isInteger(id) || id < 0) bad.push(`${name}=${id}`);
	}
	r.check("I (ítems): IDs enteros no negativos", bad.length === 0, bad.join(", "));
}

// 2) Anclas históricas (fases cerradas 0-22.3). Si cambian, hay reasignación.
// Valores verificados contra server/constants.js (fuente de verdad actual).
const ANCHORS_B = {
	AIR: 0,
	DIRT: 1,
	GRASS: 2,
	STONE: 3,
	SAND: 6,
	PLANKS: 7,
	COAL_ORE: 9,
	IRON_ORE: 10,
	GOLD_ORE: 11,
	DIAMOND_ORE: 12,
	CRAFTING_TABLE: 15,
	FURNACE: 16,
	GLASS: 17,
	BEDROCK: 19,
	WATER: 20,
	SNOW: 21,
	CHEST: 22,
	TORCH: 23,
	BED: 24,
	LAVA: 25,
	FARMLAND: 26,
	WHEAT: 27,
	TNT: 40,
	DEEPSLATE: 192,
	COPPER_ORE: 193,
	AMETHYST_BLOCK: 194,
	AMETHYST_CLUSTER: 195
};
for (const [name, id] of Object.entries(ANCHORS_B)) {
	r.check(`ancla B.${name}===${id}`, c.B[name] === id, `actual=${c.B[name]}`);
}

const ANCHORS_I = {
	STICK: 100,
	COAL: 101,
	EMERALD: 106,
	BEEF: 107,
	BREAD: 133,
	STONE_PICKAXE: 201,
	IRON_PICKAXE: 202,
	DIAMOND_PICKAXE: 204,
	IRON_SWORD: 217,
	DIAMOND_SWORD: 219,
	TRIDENT: 245,
	BOW: 247,
	ARROW: 248,
	SHIELD: 265,
	WIND_CHARGE: 270,
	MACE: 272
};
for (const [name, id] of Object.entries(ANCHORS_I)) {
	r.check(`ancla I.${name}===${id}`, c.I[name] === id, `actual=${c.I[name]}`);
}

// 3) Ningún nombre de B/I contiene espacios raros y todo valor es finito
for (const [label, map] of [["B", c.B], ["I", c.I]]) {
	for (const [name, id] of Object.entries(map)) {
		r.check(`${label}.${name} nombre válido`, /^[A-Z0-9_]+$/.test(name), name);
		r.check(`${label}.${name} id finito`, Number.isFinite(id), String(id));
	}
}

// 4) Sin colisión nombre->id entre mapas que comparten espacio de items en wire
// (B e I son mapas distintos por diseño; solo verificamos que no haya NaN/negativos).
r.check("B tiene AIR en 0", c.B.AIR === 0);
r.check("I no define AIR", !("AIR" in c.I));

r.done();
