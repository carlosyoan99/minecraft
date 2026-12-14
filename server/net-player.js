// @ts-check
"use strict";

// ============================================================
// DEFAULTS DE JUGADOR (refactor Fase 23 desde net.js): fábrica de valores
// iniciales del jugador y del inventario creativo. net.js conserva
// handleConnection/enterWorld y solo delega aquí; las FORMAS son idénticas
// a las literales originales (arrays de null y objetos planos {id, count}
// del inventario creativo: el wire/guardado no distingue ItemStack aquí
// porque así se enviaba antes).
// ============================================================
const constants = require("./constants.js");
const { VIEW_DISTANCE_CHUNKS, SPAWN_GRACE_MS } = constants;

// Valores por defecto de un jugador recién conectado. `o` solo trae la
// identidad y el spawn (id, ws, name, skin, isOp, x, y, z); el resto es
// fijo por mundo tal y como estaba inline en handleConnection.
function playerDefaults(o) {
	return {
		id: o.id,
		ws: o.ws,
		name: o.name, // Fase 7: nombre visible
		skin: o.skin, // Fase 17: skin (Steve por defecto)
		isOp: o.isOp,
		x: o.x,
		y: o.y,
		z: o.z,
		yaw: 0,
		pitch: 0,
		health: 20,
		maxHealth: 20,
		// B2 (Fase 8): gracia inicial al entrar (30s sin daño de mobs; la zona
		// segura del spawn en mobs.js es la otra mitad del fix).
		spawnGraceUntil: Date.now() + SPAWN_GRACE_MS,
		xp: 0,
		level: 0, // Fase 5: experiencia simple / niveles
		// Fase 9 (Bloque B): modo de juego FIJO por mundo — el jugador entra con
		// el modo del mundo activo (survival/creative). /gamemode solo lo cambia
		// en runtime (sin persistir): al reconectar vuelve el modo del mundo.
		gamemode: constants.worldPaths.worldGamemode,
		// Fase 9 (Bloque C): vuelo creativo (doble espacio). Solo se usa en
		// creative; el servidor lo conoce para no penalizar el ascenso sostenido.
		flying: false,
		food: 20,
		saturation: 20,
		foodAccum: 0,
		regenAccum: 0,
		starveAccum: 0,
		lastMoveTime: 0,
		renderDistance: VIEW_DISTANCE_CHUNKS, // Fase 7: ajustable por el cliente (settings)
		inventory: new Array(36).fill(null),
		selectedSlot: 0,
		craftingGrid: new Array(9).fill(null),
		openFurnace: null,
		openChest: null, // Fase 6: cofre abierto ("x,y,z"), para mover items entre él y el inventario
		// Fase 21.5 (F4): mochila (Bundle) — 9 slots de inventario portátil.
		bundle: new Array(9).fill(null),
		openBundle: false, // true cuando el jugador tiene la UI de la mochila abierta
		mining: null, // Fase 6: sesión de minería activa (progreso en el bucle principal)
		// Fase 7: armadura equipada (4 slots; cada pieza con su durabilidad) y
		// punto de reaparición fijado al dormir en una cama (no se persisten: el
		// estado del jugador se reinicia al reconectar, como el inventario).
		armor: { helmet: null, chestplate: null, leggings: null, boots: null },
		respawnPoint: null,
		// Fase 7: caída en curso (pico alcanzado y último suelo firme) para el
		// daño por caída (applyFallDamage en players.js).
		fallFromY: null,
		lastGroundY: null,
		// Fase 8 (mejora anti-cheat): velocidad vertical observada en el último
		// move (dy/dt con dt mínimo de 50ms), tiempo acumulado en el aire y
		// velocidad de descenso más rápida de la caída en curso (fallVy). El
		// anti-cheat de vuelo valida el ascenso contra la parábola del salto y
		// el daño de caída por velocidad usa fallVy.
		vyObs: 0, // diagnóstico (última velocidad vertical observada, no se consume)
		airTimeMs: 0,
		fallVy: 0,
		// Fase 16 (C3, SEC-1): ventana deslizante de velocidad horizontal — pares
		// {t, dist} de los movimientos ACEPTADOS (distancia horizontal desde la
		// posición anterior). El límite por-move (1.2 bloques) no cazaba ráfagas
		// sostenidas de ~0.8 bloques a 20/s; esta ventana mide bloques/s reales.
		speedSamples: []
	};
}

// Inventario creativo completo: 36 slots rotando el catálogo, count 64.
function creativeInventory() {
	return new Array(36).fill(null).map((_, i) => ({
		id: constants.CREATIVE_ITEMS[i % constants.CREATIVE_ITEMS.length],
		count: 64
	}));
}

// Inventario inicial al entrar en un mundo (enterWorld): completo en
// creative; vacío (a restaurar por save.restorePlayer) en survival.
function initialInventory(gamemode) {
	return gamemode === "creative"
		? creativeInventory()
		: new Array(36).fill(null);
}

module.exports = { playerDefaults, creativeInventory, initialInventory };
