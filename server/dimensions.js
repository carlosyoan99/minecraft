// @ts-check
"use strict";

const constants = require("./constants.js");
const { B, CHUNK_SIZE, WORLD_MIN_Y, WORLD_MAX_Y } = constants;
const state = require("./state.js");
const world = /** @type {any} */ (require("./world.js"));

const PORTAL_COOLDOWN_MS = 4000;

function isPortalBlock(wx, wy, wz, dim) {
	return world.getBlock(Math.floor(wx), Math.floor(wy), Math.floor(wz), dim) === B.PORTAL;
}

function playerInPortal(p) {
	const dim = p.dimension || "overworld";
	// comprobar pies y cabeza
	return isPortalBlock(p.x, p.y, p.z, dim) || isPortalBlock(p.x, p.y + 1, p.z, dim);
}

function scaleCoord(v, fromDim) {
	// overworld -> nether divide 8; nether -> overworld multiply 8
	if (fromDim === "overworld") return Math.round(v / 8);
	return Math.round(v * 8);
}

function targetDim(dim) {
	// Fase 25: end <-> overworld. El portal del End se gestiona por separado
	// (bloque dedicado); aquí, por defecto, overworld -> nether (F24).
	if (dim === "nether" || dim === "end") return "overworld";
	return "nether";
}

function findSafeY(dim, x, z) {
	// busca desde arriba hacia abajo un sitio con 2 bloques de aire y suelo sólido
	for (let y = WORLD_MAX_Y - 2; y > WORLD_MIN_Y + 2; y--) {
		const below = world.getBlock(x, y - 1, z, dim);
		const a1 = world.getBlock(x, y, z, dim);
		const a2 = world.getBlock(x, y + 1, z, dim);
		if (below !== B.AIR && below !== B.LAVA && below !== B.WATER && below !== B.PORTAL && below !== B.BEDROCK && a1 === B.AIR && a2 === B.AIR) {
			return y;
		}
		// nether: accept netherrack-like solids including bedrock only if not top/bottom edge
		if (below !== B.AIR && below !== B.LAVA && below !== B.PORTAL && a1 === B.AIR && a2 === B.AIR && y > WORLD_MIN_Y + 5 && y < WORLD_MAX_Y - 5) {
			return y;
		}
	}
	return 70;
}

function ensurePlatform(dim, x, y, z) {
	// pequeña plataforma segura 3x3 + espacio de aire
	for (let dx = -1; dx <= 1; dx++) {
		for (let dz = -1; dz <= 1; dz++) {
			const below = world.getBlock(x + dx, y - 1, z + dz, dim);
			if (below === B.AIR || below === B.LAVA || below === B.WATER) {
				world.setBlock(x + dx, y - 1, z + dz, dim === "nether" ? B.NETHERRACK : B.OBSIDIAN, dim);
			}
			for (let dy = 0; dy < 3; dy++) {
				const b = world.getBlock(x + dx, y + dy, z + dz, dim);
				if (b !== B.AIR && b !== B.PORTAL) world.setBlock(x + dx, y + dy, z + dz, B.AIR, dim);
			}
		}
	}
}

function buildPortal(dim, x, y, z) {
	// Marco 4x5 (ancho 4, alto 5) en plano X/Y, z constante
	const baseY = y;
	for (let dx = 0; dx < 4; dx++) {
		for (let dy = 0; dy < 5; dy++) {
			const wx = x + dx;
			const wy = baseY + dy;
			const edge = dx === 0 || dx === 3 || dy === 0 || dy === 4;
			world.setBlock(wx, wy, z, edge ? B.OBSIDIAN : B.PORTAL, dim);
		}
	}
}

function findPortalNear(dim, x, y, z, radius) {
	// Búsqueda simple en volumen acotado (radio en bloques). Busca un bloque PORTAL.
	const yMin = Math.max(WORLD_MIN_Y + 2, y - 32);
	const yMax = Math.min(WORLD_MAX_Y - 2, y + 32);
	for (let r = 0; r <= radius; r++) {
		for (let dx = -r; dx <= r; dx++) {
			for (let dz = -r; dz <= r; dz++) {
				if (Math.max(Math.abs(dx), Math.abs(dz)) !== r && r !== 0) continue;
				for (let wy = yMin; wy <= yMax; wy++) {
					if (world.getBlock(x + dx, wy, z + dz, dim) === B.PORTAL) {
						return { x: x + dx + 0.5, y: wy, z: z + dz + 0.5 };
					}
				}
			}
		}
	}
	return null;
}

function ensureDimensionGeneratedAround(dim, x, z, radius = 2) {
	const cx = Math.floor(x / CHUNK_SIZE);
	const cz = Math.floor(z / CHUNK_SIZE);
	for (let dx = -radius; dx <= radius; dx++) {
		for (let dz = -radius; dz <= radius; dz++) {
			world.getChunk(cx + dx, cz + dz, dim);
		}
	}
}

function enterDimension(player, ctx) {
	const now = Date.now();
	if ((player._portalCooldownUntil || 0) > now) return { ok: false, reason: "cooldown" };
	const fromDim = player.dimension || "overworld";
	if (!playerInPortal(player)) return { ok: false, reason: "not_in_portal" };
	const toDim = targetDim(fromDim);

	const targetX = scaleCoord(Math.floor(player.x), fromDim);
	const targetZ = scaleCoord(Math.floor(player.z), fromDim);
	const approxY = Math.max(WORLD_MIN_Y + 10, Math.min(WORLD_MAX_Y - 10, Math.floor(player.y)));

	ensureDimensionGeneratedAround(toDim, targetX, targetZ, 2);

	const radius = toDim === "nether" ? 16 : 128;
	let dest = findPortalNear(toDim, targetX, approxY, targetZ, radius);
	if (!dest) {
		const safeY = findSafeY(toDim, targetX, targetZ);
		ensurePlatform(toDim, targetX, safeY, targetZ);
		buildPortal(toDim, targetX - 1, safeY, targetZ);
		dest = { x: targetX + 0.5, y: safeY + 1, z: targetZ + 0.5 };
	} else {
		// ubicar en espacio libre junto al portal
		dest = { x: dest.x, y: dest.y, z: dest.z + 1.5 };
		const safeY = findSafeY(toDim, Math.floor(dest.x), Math.floor(dest.z));
		if (Math.abs(safeY - dest.y) > 8) dest.y = safeY;
	}

	// guardar posición de origen
	player.positions = player.positions || {};
	player.positions[fromDim] = { x: player.x, y: player.y, z: player.z, yaw: player.yaw, pitch: player.pitch };

	player.dimension = toDim;
	player.x = dest.x;
	player.y = dest.y;
	player.z = dest.z;
	player._portalCooldownUntil = now + PORTAL_COOLDOWN_MS;

	// asegurar chunks alrededor del destino
	ensureDimensionGeneratedAround(toDim, player.x, player.z, 2);
	return { ok: true, fromDim, toDim };
}

function isFrameBlock(id) {
	return id === B.OBSIDIAN;
}

function tryActivatePortalAt(wx, wy, wz, dim = "overworld") {
	// intentar ambas orientaciones (eje X y eje Z)
	for (const axis of ["x","z"]) {
		// buscar esquina inferior izquierda posible del interior (2x3 interior, marco 4x5)
		for (let ox = -3; ox <= 0; ox++) {
			for (let oy = -4; oy <= 0; oy++) {
				const baseX = axis === "x" ? wx + ox : wx;
				const baseY = wy + oy;
				const baseZ = axis === "z" ? wz + ox : wz;
				let ok = true;
				let interior = [];
				for (let dx = 0; dx < 4 && ok; dx++) {
					for (let dy = 0; dy < 5 && ok; dy++) {
						const bx = axis === "x" ? baseX + dx : baseX;
						const by = baseY + dy;
						const bz = axis === "z" ? baseZ + dx : baseZ;
						const edge = dx === 0 || dx === 3 || dy === 0 || dy === 4;
						const b = world.getBlock(bx, by, bz, dim);
						if (edge) {
							if (!isFrameBlock(b)) ok = false;
						} else {
							if (b !== B.AIR && b !== B.PORTAL) ok = false;
							interior.push([bx, by, bz]);
						}
					}
				}
				if (ok && interior.length === 6) {
					for (const [px, py, pz] of interior) world.setBlock(px, py, pz, B.PORTAL, dim);
					return true;
				}
			}
		}
	}
	return false;
}

module.exports = {
	PORTAL_COOLDOWN_MS,
	playerInPortal,
	enterDimension,
	targetDim,
	scaleCoord,
	findPortalNear,
	buildPortal,
	ensureDimensionGeneratedAround,
	findSafeY,
	tryActivatePortalAt,
};
