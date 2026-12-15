// @ts-check
"use strict";

const { createNoise2D } = require("simplex-noise");
const constants = require("./constants.js");

const { B, CHUNK_SIZE, WORLD_HEIGHT, WORLD_MIN_Y, WORLD_MAX_Y } = constants;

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

let cacheSeed = null;
let noiseIsland = null;
let noiseHeight = null;

function ensureNoise() {
	const seed = constants.worldPaths.currentSeed || "sinSemilla";
	if (noiseIsland && cacheSeed === seed) return;
	cacheSeed = seed;
	const s = `${seed}:end`;
	noiseIsland = createNoise2D(seededRandom(`${s}_island`));
	noiseHeight = createNoise2D(seededRandom(`${s}_height`));
}

function isIsland(wx, wz) {
	ensureNoise();
	const n = noiseIsland(wx * 0.02, wz * 0.02);
	return n > 0.35;
}

function islandTop(wx, wz) {
	ensureNoise();
	const n = noiseHeight(wx * 0.05, wz * 0.05);
	return Math.round(WORLD_MIN_Y + 20 + n * 15);
}

// Isla principal en el centro (0,0): radio ~24 bloques.
function isMainIsland(wx, wz) {
	const d = Math.sqrt(wx * wx + wz * wz);
	return d <= 24;
}

function isPillar(wx, wz) {
	// Pilares de obsidiana decorativos en la isla principal (patrón fijo).
	if (!isMainIsland(wx, wz)) return false;
	// rejilla de pilares
	const gx = Math.round(wx / 8);
	const gz = Math.round(wz / 8);
	if (gx === 0 && gz === 0) return false;
	const h = (gx * 73856093 ^ gz * 19349663) >>> 0;
	return h % 7 === 0;
}

function generateEndChunk(cx, cz) {
	ensureNoise();
	const data = new Uint8Array(CHUNK_SIZE * WORLD_HEIGHT * CHUNK_SIZE);
	const baseX = cx * CHUNK_SIZE;
	const baseZ = cz * CHUNK_SIZE;

	for (let x = 0; x < CHUNK_SIZE; x++) {
		for (let z = 0; z < CHUNK_SIZE; z++) {
			const wx = baseX + x;
			const wz = baseZ + z;
			const main = isMainIsland(wx, wz);
			const island = main || isIsland(wx, wz);
			if (!island) continue;
			const top = main ? (WORLD_MIN_Y + 10) : islandTop(wx, wz);
			const thickness = main ? 6 : 3;
			for (let dy = 0; dy < thickness; dy++) {
				const wy = top - dy;
				if (wy < WORLD_MIN_Y || wy > WORLD_MAX_Y) continue;
				data[(wy - WORLD_MIN_Y) * CHUNK_SIZE * CHUNK_SIZE + z * CHUNK_SIZE + x] =
					B.END_STONE;
			}
			// Pilares de obsidiana en la isla principal
			if (main && isPillar(wx, wz)) {
				for (let py = top + 1; py <= top + 8; py++) {
					if (py < WORLD_MIN_Y || py > WORLD_MAX_Y) continue;
					data[(py - WORLD_MIN_Y) * CHUNK_SIZE * CHUNK_SIZE + z * CHUNK_SIZE + x] =
						B.OBSIDIAN;
				}
			}
		}
	}
	return data;
}

module.exports = {
	generateEndChunk,
	resetNoiseCache() {
		cacheSeed = null;
		noiseIsland = null;
		noiseHeight = null;
	}
};