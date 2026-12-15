// @ts-check
"use strict";

// ============================================================
// INIT DE CONEXIÓN (refactor Fase 23 desde net.js): payload del evento
// `init`. buildInitData construye el objeto `data` SIN enviarlo; net.js
// conserva sendInit(p) como wrapper fino (lo inyecta en world-session) y
// serializa { event: "init", data } — mismo orden de campos y mismo wire.
// Sin estado propio: lee state/constants en cada llamada, como la función
// inline original. El reloj del mundo llega inyectado (setWorldTimeFn),
// mismo patrón que actions.js/timers.js.
// ============================================================
const constants = require("./constants.js");
const { xpToNext, xpIntoLevel } = constants;
/** @type {any} state — imported from unchecked module */
const state = require("./state.js");
const commands = require("./commands.js");
const mobs = require("./mobs.js");
const fishing = require("./fishing.js"); // Fase 21.5 (A1): pesca

/** @type {() => number} */
let getWorldTime = () => 0;
function setWorldTimeFn(/** @type {() => number} */ fn) {
	getWorldTime = fn;
}

function buildInitData(p) {
	const dim =
		p.dimension === "nether"
			? "nether"
			: p.dimension === "end"
				? "end"
				: "overworld";
	const dimState = state.getDim(dim);
	const chunkData = {};
	// Fase 7 (auditoría): solo los chunks dentro del radio de render del
	// jugador (Chebyshev en chunks, como el filtro del cliente en world.js).
	// Antes se enviaba TODO el mundo en cada conexión: con 795 chunks son
	// ~13 MB de JSON por jugador, y crece con el mundo y con los jugadores.
	// Los chunks que faltan llegan con chunks_add al moverse (move handler).
	const pcx = Math.floor(p.x / constants.CHUNK_SIZE),
		pcz = Math.floor(p.z / constants.CHUNK_SIZE);
	for (const [key, data] of dimState.chunks) {
		const [cx, cz] = key.split(",").map(Number);
		if (
			Math.abs(cx - pcx) <= p.renderDistance &&
			Math.abs(cz - pcz) <= p.renderDistance
		)
			chunkData[key] = Array.from(data);
	}
	return {
		playerId: p.id,
		name: p.name,
		dimension: dim,
		chunkData,
		spawnX: p.x,
		spawnY: p.y,
		spawnZ: p.z,
		dayTime: getWorldTime(), // reloj del servidor: el cliente extrapola el ciclo visual
		// Fase 8 (B8): reloj de la luna (ciclo de 8 días) con el offset de
		// semilla ya aplicado — el cliente lo extrapola igual que el día.
		moonTime: commands.moonTime(state),
		mobs: (dimState.mobs || []).filter((m) => m.alive).map(mobs.mobSnapshot),
		// Fase 9 (Bloque D): flechas vivas del esqueleto (para que el cliente
		// las dibuje desde el primer frame, no solo tras el primer broadcast).
		// Fase 21.5 (A1): también los bobbers de pesca (kind "bobber").
		arrows: [
			...(dimState.arrows || []).map(mobs.arrowSnapshot),
			...(dimState.bobbers || []).map(fishing.bobberSnapshot)
		],
		inventory: p.inventory,
		armor: p.armor, // Fase 7: 4 slots (casco, pechera, pantalones, botas)
		health: p.health,
		maxHealth: p.maxHealth,
		// Fase 21.5 (C3): absorción del tótem (corazones dorados del HUD).
		absorption: p.absorption || 0,
		xp: p.xp,
		level: p.level, // Fase 5
		// Fase 9 (Bloque C): progreso DENTRO del nivel (curva MC no
		// lineal) para la barra de XP del HUD — el cliente la pinta con
		// xpInto/xpToNext en vez de la curva lineal antigua.
		xpInto: xpIntoLevel(p.xp, p.level || 0),
		xpToNext: xpToNext(p.level || 0),
		food: p.food,
		saturation: p.saturation,
		// Fase 10 (A2): quemadura residual de lava — el cliente pinta la
		// llamarada si el jugador reconecta ardiendo.
		burning: (p.fireUntil || 0) > Date.now(),
		// Fase 21.5 (D2): veneno del Bogged — el HUD lo replica al
		// reconectar si seguía envenenado.
		poisoned: (p.poisonUntil || 0) > Date.now(),
		seed: constants.worldPaths.currentSeed, // Fase 6: semilla activa del mundo
		// Fase 9 (Bloque B): modo de juego del MUNDO (fijo por mundo). El
		// cliente lo usa para el HUD, el inventario creativo y el vuelo.
		gamemode: p.gamemode,
		// Fase 10 (B1): tamaño del mundo (bloques por lado) para el menú.
		worldSize: constants.worldPaths.worldSize,
		// Fase 10 (D4): catálogo completo del picker creativo (bloques,
		// ítems, herramientas y armadura) — el cliente lo dibuja al pulsar E
		// en un mundo creative y valida que lo pedido esté en el catálogo.
		creativeCatalog: [
			...constants.CREATIVE_ITEMS,
			...constants.ALL_TOOLS_AND_ARMOR
		].filter((id, i, a) => a.indexOf(id) === i), // sin duplicados
		otherPlayers: Array.from(state.players.values())
			.filter((q) => q.id !== p.id)
			.map((q) => ({
				id: q.id,
				name: q.name,
				x: q.x,
				y: q.y,
				z: q.z,
				skin: q.skin || "steve" // Fase 17: skin del jugador remoto
			}))
	};
}

module.exports = { buildInitData, setWorldTimeFn };
