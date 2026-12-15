// @ts-check
"use strict";

// ============================================================
// GENERACIÓN DEL NETHER (Fase 24, B1)
// Chunk v6 de 16×128×16 con el MISMO rango de Y que el overworld
// (−64..+63, decisión A0). No toca world.js/state: recibe cx, cz y devuelve
// el Uint8Array del chunk; el llamador lo cachea en su dimensión.
//
// Reglas de B1:
//  - Capa de bedrock en el piso (WORLD_MIN_Y) y en el techo (WORLD_MAX_Y),
//    con la capa siguiente irregular (a veces también bedrock).
//  - Netherrack dominante entre medias, con cuevas masivas (ruido 3D).
//  - Lagos de lava: el aire por debajo de LAVA_LEVEL se rellena de lava,
//    así que la lava ocupa el fondo de las cuevas bajas (no un mar plano).
//  - NUNCA agua, hierba, árboles ni estructuras del overworld.
//  - Semilla derivada: ruido sembrado con `${semilla}:nether`, de modo que
//    el Nether es determinista y distinto del overworld.
// ============================================================
const { createNoise2D, createNoise3D } = require("simplex-noise");
const constants = require("./constants.js");

const {
	B,
	CHUNK_SIZE,
	WORLD_HEIGHT,
	WORLD_MIN_Y,
	WORLD_MAX_Y
} = constants;

// PRNG determinista (mulberry32) sembrado con un string — mismo patrón que
// server/noise.js, pero con semilla propia del Nether.
function seededRandom(seedStr) {
	let h = 1779033703 ^ seedStr.length;
	for (let i = 0; i < seedStr.length; i++) {
		h = Math.imul(h ^ seedStr.charCodeAt(i), 3432918353);
		h = (h << 13) | (h >>> 19);
	}
	return () => {
		h = Math.imul(h ^ (h >>> 16), 2246822507);
		h = Math.imul(h ^ (h >>> 13), 3266489909);
		h ^= h >>> 16;
		return (h >>> 0) / 4294967296;
	};
}

// --- Ruido por semilla (se reconstruye si el menú cambia de mundo) ---
/** @type {string|null} */
let cacheSeed = null;
/** @type {any} */
let noiseCave = null;
/** @type {any} */
let noiseFine = null;
/** @type {any} */
let noiseRoof = null;
/** @type {any} */
let noiseBiome = null;

const LAVA_LEVEL = WORLD_MIN_Y + 12; // −52: fondo de las cuevas bajas
const ROOF_SOLID = WORLD_MAX_Y - 6; // 57: de aquí arriba, netherrack macizo

function ensureNoise() {
	const seed = constants.worldPaths.currentSeed || "sinSemilla";
	if (noiseCave && cacheSeed === seed) return;
	cacheSeed = seed;
	const s = `${seed}:nether`;
	noiseCave = createNoise3D(seededRandom(`${s}_cave`));
	noiseFine = createNoise3D(seededRandom(`${s}_fine`));
	noiseRoof = createNoise2D(seededRandom(`${s}_roof`));
	noiseBiome = createNoise2D(seededRandom(`${s}_biome`));
}

// ¿Esta celda es aire de cueva? Dos octavas 3D: una grande (salas) y otra
// fina (irregularidad), umbral alto = cuevas amplias y conectadas.
function isCave(wx, wy, wz) {
	const a = noiseCave(wx * 0.03, wy * 0.05, wz * 0.03);
	const b = noiseFine(wx * 0.08, wy * 0.09, wz * 0.08);
	return Math.abs(a) * 0.7 + Math.abs(b) * 0.3 > 0.38;
}

// Fortaleza del Nether: celdas deterministas de ~16 bloques.
function fortressCenter(wx, wz) {
	const cellX = Math.floor(wx / 16);
	const cellZ = Math.floor(wz / 16);
	// hash determinista
	let h = cellX * 73856093 ^ cellZ * 19349663;
	h = (h >>> 0) % 100;
	return h < 8; // ~8% de las celdas tienen fortaleza
}

// ¿Esta columna está dentro del footprint de una fortaleza cercana?
function inFortress(wx, wz) {
	for (let dx = -1; dx <= 1; dx++) {
		for (let dz = -1; dz <= 1; dz++) {
			const cx = Math.floor((wx + dx * 16) / 16) * 16 + 8;
			const cz = Math.floor((wz + dz * 16) / 16) * 16 + 8;
			if (fortressCenter(cx, cz)) {
				if (Math.abs(wx - cx) <= 4 && Math.abs(wz - cz) <= 4) return true;
			}
		}
	}
	return false;
}

// Bioma: Soul Sand Valley donde el ruido de bioma es alto.
function isSoulSandValley(wx, wz) {
	return noiseBiome(wx * 0.008, wz * 0.008) > 0.25;
}

// Capa irregular de bedrock pegada a un borde (piso o techo).
function bedrockEdge(wx, wz, salt) {
	const n = noiseRoof(wx * 0.12 + salt, wz * 0.12 - salt);
	return n > 0.25;
}

/**
 * Genera el chunk (cx, cz) del Nether. Determinista para una semilla dada.
 * @param {number} cx
 * @param {number} cz
 * @returns {Uint8Array} 16×128×16 (mismo layout que el overworld)
 */
function generateNetherChunk(cx, cz) {
	ensureNoise();
	const data = new Uint8Array(CHUNK_SIZE * WORLD_HEIGHT * CHUNK_SIZE);
	const baseX = cx * CHUNK_SIZE;
	const baseZ = cz * CHUNK_SIZE;

	for (let x = 0; x < CHUNK_SIZE; x++) {
		for (let z = 0; z < CHUNK_SIZE; z++) {
			const wx = baseX + x;
			const wz = baseZ + z;
			const pisoExtra = bedrockEdge(wx, wz, 500);
			const techoExtra = bedrockEdge(wx, wz, -500);
			for (let wy = WORLD_MIN_Y; wy <= WORLD_MAX_Y; wy++) {
				let block;
				if (wy === WORLD_MIN_Y) block = B.BEDROCK;
				else if (wy === WORLD_MAX_Y) block = B.BEDROCK;
				else if (wy === WORLD_MIN_Y + 1) block = pisoExtra ? B.BEDROCK : B.NETHERRACK;
				else if (wy === WORLD_MAX_Y - 1) block = techoExtra ? B.BEDROCK : B.NETHERRACK;
				else if (wy >= ROOF_SOLID) block = B.NETHERRACK; // macizo bajo el techo
				else if (isCave(wx, wy, wz)) {
					// Cueva: lava en el fondo (lagos), aire por encima.
					block = wy <= LAVA_LEVEL ? B.LAVA : B.AIR;
				} else if (isSoulSandValley(wx, wz)) {
					// Soul Sand Valley: suelo de soul sand/soil (patrón por ruido).
					const n = noiseFine(wx * 0.1, wy * 0.1, wz * 0.1);
					block = n > 0 ? B.SOUL_SAND : B.SOUL_SOIL;
				} else if (inFortress(wx, wz)) {
					// Fortaleza: pasillos de ladrillos del Nether.
					if (wy <= WORLD_MIN_Y + 3 || wy >= WORLD_MAX_Y - 3) block = B.NETHERRACK;
					else if (wy === 0 || wy === 1) block = B.NETHER_BRICKS; // suelo
					else if (wy === 5 || wy === 6) block = B.NETHER_BRICKS; // techo
					else if (Math.abs(wx % 16 - 8) >= 3 || Math.abs(wz % 16 - 8) >= 3)
						block = B.NETHER_BRICKS; // paredes
					else block = B.AIR; // interior hueco
				} else block = B.NETHERRACK;
				data[(wy - WORLD_MIN_Y) * CHUNK_SIZE * CHUNK_SIZE + z * CHUNK_SIZE + x] =
					block;
			}
		}
	}
	return data;
}

module.exports = {
	generateNetherChunk,
	fortressCenter,
	LAVA_LEVEL,
	ROOF_SOLID,
	// Test: fuerza a reconstruir el ruido (cambio de semilla en tests).
	resetNoiseCache() {
		cacheSeed = null;
		noiseCave = null;
		noiseFine = null;
		noiseRoof = null;
		noiseBiome = null;
	}
};
