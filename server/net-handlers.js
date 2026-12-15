// @ts-check
"use strict";

// ============================================================
// HANDLERS DE MENSAJES (refactor Fase 23 desde net.js): los cases `move`,
// `settings` y `block_action` del switch de handleConnection viven aquí
// como funciones puras de handler (p, ws/data). net.js conserva el switch
// y delega; los `return` tempranos del case son ahora `return` de la
// función (nada seguía tras el switch salvo el catch: equivalente).
// broadcast/broadcastMining llegan inyectados (setBroadcastFn y
// setBroadcastMiningFn), mismo patrón que actions.js.
// ============================================================
const WebSocket = require("ws");
const constants = require("./constants.js");
const { B, NOT_MINEABLE, isSolidBlock } = constants;
/** @type {any} state — imported from unchecked module */
const state = require("./state.js");
/** @type {any} — World prototype methods added dynamically (not inferred by tsc) */
const world = require("./world.js");
/** @type {any} — Player class with Object.assign constructor (not inferred) */
const playerHelpers = require("./players.js");
const mining = require("./mining.js");
const dimensions = require("./dimensions.js");
const tnt = require("./tnt.js"); // Fase 10 (D2)
const anticheat = require("./anticheat.js");
const { validCoords } = anticheat;

/** @type {(event: string, data?: any, exceptId?: string|null) => void} */
let broadcast = () => {};
/** @type {(event: string, data?: any, exceptId?: string|null) => void} */
let broadcastMining = () => {};
function setBroadcastFn(fn) {
	broadcast = fn;
}
function setBroadcastMiningFn(fn) {
	broadcastMining = fn;
}

// Tamaño del lote de relleno (chunks por tick y jugador): con TICK_MS=50
// (20 Hz) son ~6×20=120 chunks/s, el radio completo (169) se completa en ~1.5 s.
const CHUNK_FILL_PER_TICK = 6;

// C6-REN-3 (auditoría 2026-08-11): envía una lista de claves de chunk en
// LOTES de CHUNK_FILL_PER_TICK repartidos con setImmediate, en vez de un único
// `chunks_add` gigante (hasta ~441 chunks = ~7,2M de números al ampliar
// renderDistance a 10) que congelaba el event loop del servidor y la
// reconstrucción del cliente (Uint8Array.from + escaneo de antorchas por chunk).
// Cada mensaje es pequeño, el socket se procesa entre lotes y, si se cierra a
// mitad, el envío se aborta sin lanzar.
function sendChunksFragmented(ws, keys) {
	if (ws.readyState !== WebSocket.OPEN || !keys.length) return;
	const DATA = {};
	for (const key of keys.slice(0, CHUNK_FILL_PER_TICK))
		if (state.chunks.has(key)) DATA[key] = Array.from(state.chunks.get(key));
	if (Object.keys(DATA).length) {
		try {
			ws.send(
				JSON.stringify({ event: "chunks_add", data: { chunkData: DATA } })
			);
		} catch {
			return; // socket cerrado a mitad del envío en lote
		}
	}
	const rest = keys.slice(CHUNK_FILL_PER_TICK);
	if (rest.length) setImmediate(() => sendChunksFragmented(ws, rest));
}

// Fase 21.5 (B3): ¿el andamio colocado en (x,y,z) queda bajo los pies del
// jugador (la celda que ocupa)? Si es la misma celda donde se colocó, al
// colocarlo "desde dentro" el jugador se sube encima (escalar el andamio).
function placeLifts(p, x, y, z) {
	return (
		Math.floor(p.x) === x && Math.floor(p.y) === y && Math.floor(p.z) === z
	);
}

function handleMove(p, ws, data, playerId) {
	// Fase 18 (D-1): toda la validación del move (coords, void, bordes,
	// sólidos, parábola del salto/hover y ventana de velocidad) vive en
	// server/anticheat.js. Devuelve null si el move se rechazó (el
	// teleport de corrección ya se envió) o los valores aceptados.
	const res = anticheat.handleMove(p, ws, data, {
		world,
		constants,
		isSolidBlock,
		respawnPlayer: (pl, cause) => playerHelpers.respawnPlayer(pl, cause)
	});
	if (!res) return; // move rechazado (teleport enviado por anticheat)
	const { x, y, z, cx, cz, yaw, pitch, vyObs, nowMs } = res;
	// Fase 10 (B1): se asignan las coordenadas YA sujetas a los bordes
	// (cx/cz calculados antes del anti-cheat).
	// Fase 16 (C3): registrar la muestra horizontal del move aceptado
	// (distancia desde la última posición aceptada) para la ventana de
	// velocidad. Se empuja ANTES de sobrescribir p.x/p.z.
	p.speedSamples.push({
		t: nowMs,
		dist: Math.hypot(cx - p.x, cz - p.z)
	});
	if (p.speedSamples.length > 100) p.speedSamples.shift();
	p.x = cx;
	p.y = y;
	p.z = cz;
	p.yaw = yaw || 0;
	p.pitch = pitch || 0;
	p.lastMoveTime = nowMs;
	// Fase 7: daño por caída — el servidor infiere el suelo desde el
	// mundo y aplica el daño al aterrizar (el agua lo anula; en creative
	// lo descarta damagePlayer). Fase 8: además usa la velocidad vertical
	// observada (vyObs) para detectar descensos acelerados que la
	// trayectoria posicional no reflejaría (un cliente que baja "sin
	// daño" reportando alturas falsas).
	playerHelpers.applyFallDamage(p, vyObs);
	// P1 (auditoría 2026-08-15): ya no se genera la frontera de forma
	// síncrona aquí (world.ensureChunksAround(cx,cz,2) generaba hasta
	// ~25 chunks por salto de chunk y congelaba el event loop de todos
	// los jugadores). La generación progresiva de chunk-fill.js
	// (fillForPlayers, un lote CHUNK_FILL_PER_TICK por tick, anillos
	// Chebyshev desde el jugador) cubre todo el radio de render,
	// frontera incluida, sin picos bloqueantes.
	broadcast(
		"player_move",
		{ id: playerId, name: p.name, x, y, z, yaw: p.yaw, pitch: p.pitch },
		playerId
	);
}

function handleSettings(p, data) {
	// Fase 7: ajustes que afectan al servidor. Por ahora solo la distancia
	// de render (2..10 chunks). P1 (auditoría 2026-08-15): al cambiarla NO
	// se generan los chunks nuevos de golpe (world.ensureChunksAround con
	// r=10 eran hasta 441 chunks síncronos que congelaban el event loop);
	// los que falten los genera progresivamente fillForPlayers (chunk-fill).
	// Aquí solo se REENVÍA lo YA cacheado en estado. P3 (misma auditoría):
	// al AMPLIAR solo se reenvía la CORONA (anillo prevRd+1..clamped: los
	// chunks que el cliente descartó al reducir); al reducir se mantiene el
	// reenvío fragmentado del radio completo (C6-REN-3).
	const rd = data?.renderDistance;
	if (typeof rd === "number" && Number.isFinite(rd)) {
		const clamped = Math.min(10, Math.max(2, Math.round(rd)));
		if (clamped !== p.renderDistance) {
			const prevRd = p.renderDistance;
			p.renderDistance = clamped;
			const pcx = Math.floor(p.x / constants.CHUNK_SIZE),
				pcz = Math.floor(p.z / constants.CHUNK_SIZE);
			// Ampliar → solo la corona (distancia Chebyshev > prevRd);
			// reducir/igual → todo el radio nuevo fragmentado.
			const lo = clamped > prevRd ? prevRd + 1 : 0;
			const keys = [];
			for (let x = pcx - clamped; x <= pcx + clamped; x++) {
				for (let z = pcz - clamped; z <= pcz + clamped; z++) {
					if (Math.max(Math.abs(x - pcx), Math.abs(z - pcz)) < lo) continue;
					const key = `${x},${z}`;
					if (state.chunks.has(key)) keys.push(key);
				}
			}
			sendChunksFragmented(p.ws, keys);
		}
	}
}

function handleBlockAction(p, data, playerId) {
	const { action, x, y, z, itemId } = data;
	// C2 (SV-3/SEC-3): solo las acciones CON coordenadas las validan;
	// `break_cancel` no lleva x/y/z y no debe quedar bloqueado por el
	// guard (regresión: el cooldown del guard rompía la cancelación).
	if (action === "break" || action === "place" || action === "ignite") {
		if (!validCoords(x, y, z)) return;
		if (Math.hypot(x - p.x, y - p.y, z - p.z) > 7) return;
	}
	// Fase 10 (D2): clic derecho sobre un TNT enciende la mecha.
	if (action === "ignite") {
		tnt.ignite(x, y, z);
		return;
	}
	if (action === "break") {
		const block = world.getBlock(x, y, z, p.dimension || "overworld");
		// Fase 9 (Bloque C): en creative se pueden romper también el agua y
		// la lava (colocadas desde el inventario creativo); en survival siguen
		// siendo irrompibles sin cubo.
		if (NOT_MINEABLE.has(block) && p.gamemode !== "creative") return;
		// Creative (/gamemode creative): minería INSTANTÁNEA como en
		// Minecraft — el bloque se rompe al momento, sin sesión de
		// progreso ni grietas, y sin desgaste de herramienta ni drops
		// (finishMining con opts.creative). Se cancela cualquier sesión
		// previa para que el cliente oculte sus grietas.
		if (p.gamemode === "creative") {
			mining.cancelMining(p, broadcastMining);
			playerHelpers.finishMining(p, x, y, z, block, { creative: true });
			return;
		}
		// Fase 6 (minería fina): iniciar/continuar la sesión de rotura. El
		// bloque NO se rompe al instante: el progreso avanza en el bucle
		// principal (dureza del bloque / velocidad de la herramienta) y al
		// completarse se rompe con drop condicional. Repetir break sobre el
		// mismo bloque continúa la mina (no reinicia el progreso).
		if (p.mining && p.mining.x === x && p.mining.y === y && p.mining.z === z)
			return;
		mining.startMining(p, x, y, z, block);
	} else if (action === "break_cancel") {
		mining.cancelMining(p, broadcastMining);
	} else if (action === "place") {
		if (world.getBlock(x, y, z, p.dimension || "overworld") !== B.AIR) return;
		const slot = p.inventory[p.selectedSlot];
		if (!slot || slot.id !== itemId || slot.count < 1) return;
		// Fase 9 (Bloque C): el agua y la lava solo se colocan en creative
		// (en survival no hay cubo; el /give las rechaza igualmente).
		if ((itemId === B.WATER || itemId === B.LAVA) && p.gamemode !== "creative")
			return;
		// Fase 24 (E3): agua no colocable en Nether.
		if (itemId === B.WATER && (p.dimension || "overworld") === "nether") {
			return;
		}
		// Antorchas: necesitan un bloque sólido adyacente (soporte), como en
		// Minecraft — no se pueden colocar flotando en el aire. El agua y
		// otra antorcha no dan soporte (isSolidBlock las excluye).
		// Fase 21.5 (B2): la linterna usa el mismo soporte (cuelga del techo
		// o se apoya en el suelo/una pared; sin cadena).
		if (
			(itemId === B.TORCH || itemId === B.LANTERN) &&
			!world.torchSupported(x, y, z)
		)
			return;
		// Fase 13 (L2): puertas y portones ocupan 2 celdas de alto — se
		// colocan solo si hay hueco arriba (y + 1 libre) y necesitan un
		// bloque de apoyo debajo (no flotar).
		if (constants.isDoor(itemId)) {
			if (world.getBlock(x, y + 1, z) !== B.AIR) return;
			if (!isSolidBlock(world.getBlock(x, y - 1, z, p.dimension || "overworld"))) return;
			// F16-04 (auditoría 2026-08-11): solo se consume el ítem si la
			// colocación REALMENTE se hizo — setBlock devuelve false fuera de
			// rango (y+1 > +63 en el tope del mundo) y antes el ítem se
			// restaba igual (un cliente en el límite perdía el bloque sin
			// colocarlo). Si solo cabe la mitad inferior, se deshace.
			const bottom = world.setBlock(x, y, z, itemId, p.dimension || "overworld");
			const top = world.setBlock(x, y + 1, z, itemId, p.dimension || "overworld");
			if (bottom && top) {
				playerHelpers.removeFromInventory(p, itemId, 1);
				playerHelpers.sendInventory(p);
			} else if (bottom) {
				world.setBlock(x, y, z, B.AIR, p.dimension || "overworld");
			}
			return;
		}
		// F16-04 (auditoría 2026-08-11): solo se consume el ítem si
		// world.setBlock devolvió true (false = wy fuera de −64..63 o
		// wx/wz fuera de los bordes). Antes el ítem se restaba igual: un
		// cliente en el límite del mundo perdía el bloque sin colocarlo.
		if (world.setBlock(x, y, z, itemId, p.dimension || "overworld")) {
			playerHelpers.removeFromInventory(p, itemId, 1);
			playerHelpers.sendInventory(p);
			// Fase 24 (E1): activar portal al completar marco de obsidiana.
			if (itemId === B.OBSIDIAN) {
				dimensions.tryActivatePortalAt(x, y, z, p.dimension || "overworld");
			}
			// Fase 21.5 (B3): al colocar un andamio donde está el
			// jugador (bajo sus pies), se le sube un bloque — única
			// forma de escalar el andamio (es un bloque no sólido; el
			// cliente lo predice igual). Como en Minecraft simplificado.
			if (itemId === B.SCAFFOLDING && placeLifts(p, x, y, z)) {
				p.y += 1;
				broadcast(
					"player_move",
					{
						id: playerId,
						name: p.name,
						x: p.x,
						y: p.y,
						z: p.z,
						yaw: p.yaw,
						pitch: p.pitch
					},
					playerId
				);
			}
		}
	}
}

module.exports = {
	handleMove,
	handleSettings,
	handleBlockAction,
	setBroadcastFn,
	setBroadcastMiningFn
};
