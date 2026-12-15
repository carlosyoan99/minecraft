// @ts-check
"use strict";

// ============================================================
// RED: HTTP + WebSocket, handler de conexión y bucle principal
// ============================================================
const express = require("express");
const log = require("./log.js"); // Fase 19.5 (E2): niveles uniformes
const _http = require("node:http");
const WebSocket = require("ws");
const path = require("node:path");
const { v4: uuidv4 } = require("uuid");
const constants = require("./constants.js");
const { MAX_CONNECTIONS, MAX_MSG_RATE, MAX_ACTION_RATE, MAX_MSG_BYTES } =
	constants;
/** @type {any} state — imported from unchecked module */
const state = require("./state.js");
/** @type {any} — World prototype methods added dynamically (not inferred by tsc) */
const world = require("./world.js");
const save = require("./save.js");
/** @type {any} — Player class with Object.assign constructor (not inferred) */
const playerHelpers = require("./players.js");
const commands = require("./commands.js");
const fishing = require("./fishing.js"); // Fase 21.5 (A1): pesca
// F20 v20.2: rate-limit por conexión en módulo puro (ventanas consecutivas —
// una ráfaga tras un bloqueo del event loop no se confunde con un flood).
const { createRateLimit } = require("./ratelimit.js");
// Fase 18 (D-1): el relleno progresivo (chunkFill) lo consume el mainLoop de
// timers.js; aquí solo se re-exporta lo que los handlers del switch necesitan.
const worldSession = require("./world-session.js"); // Fase 18 (D-1): sesión de mundos
// Fase 18 (D-1): el bucle principal, la trampa del templo y el arranque
// (mainLoop/tickTempleTraps/getServerMetrics/start) viven en timers.js; se
// re-exportan aquí como fachada (server.js llama a net.start(); los tests
// usan net.mainLoop/net.getServerMetrics/net.tickTempleTraps). Los hooks de
// broadcast/worldTime/broadcastMining se inyectan al final del cargue
// (después de definir esas funciones) para romper el ciclo net↔timers.
const timers = require("./timers.js");
// Fase 18 (D-1): handlers de juego del switch extraídos a actions.js (hoja:
// requiere state/world/crafting/... y recibe los broadcast inyectados).
const actions = require("./actions.js");
// Fase 23: defaults de jugador, payload de init y handlers
// move/settings/block_action extraídos (hojas; ver sus cabeceras).
const netPlayer = require("./net-player.js");
const netInit = require("./net-init.js");
const netHandlers = require("./net-handlers.js");
const dimensions = require("./dimensions.js");

// Reloj del mundo ajustable (/time set): el día/noche, el ambiente y la IA
// de mobs siguen al mismo reloj (worldTime), así que el comando afecta a todo.
const worldTime = () => commands.worldTime(state);

// Fase 23: los destructure de constantes que solo usaban los handlers
// extraídos (move/block_action) y el payload de init viven ahora en
// net-handlers.js/net-init.js/net-player.js; aquí quedan los del switch.

// Distancia máxima (bloques) a la que se ven las grietas de rotura de otro
// jugador: la misma que el alcance de interacción (7), como en Minecraft el
// progreso de rotura es visible para cualquiera que pueda minar ese bloque.
const CRACK_VIEW_DISTANCE = 7;

// Fase 14 (M5/C5): radio (chunks, Chebyshev) del área que se genera y
// serializa en el `init` de una conexión. Antes se generaban los ~169 chunks
// del radio de render completo y se serializaban en un único mensaje (~2.7 MB)
// por conexión. Ahora solo se preparan los chunks inmediatos al spawn y el
// resto del radio se rellena progresivamente en mainLoop (chunks_add por
// lotes), sin bloquear la conexión ni las demás tareas del bucle.
const INIT_CHUNK_RADIUS = 2;

function broadcast(event, data, exceptId = null, dim = null) {
	const msg = JSON.stringify({ event, data });
	for (const p of state.players.values()) {
		if (p.id === exceptId) continue;
		if (dim && (p.dimension || "overworld") !== dim) continue;
		if (p.ws.readyState === WebSocket.OPEN) p.ws.send(msg);
	}
}

// Broadcast a los jugadores que están a `maxDist` bloques de un punto del
// mundo (los demás no deberían ver ese bloque de cerca). Se usa para la
// animación de rotura sincronizada: el progreso de la mina llega a todos los
// que pueden ver el bloque, no solo al minero.
function broadcastNear(x, y, z, event, data, maxDist = CRACK_VIEW_DISTANCE, dim = null) {
	const msg = JSON.stringify({ event, data });
	for (const p of state.players.values()) {
		if (p.ws.readyState !== WebSocket.OPEN) continue;
		if (dim && (p.dimension || "overworld") !== dim) continue;
		if (Math.hypot(x - p.x, y - p.y, z - p.z) > maxDist) continue;
		p.ws.send(msg);
	}
}

// sendFn de minería (mining.js lo llama como (player, event, data)): en vez
// de enviar solo al minero, hace broadcast de las grietas a todos los que
// vean el bloque (el parámetro player se ignora: el propio minero también
// queda dentro del radio). tool_broke es específico del minero (slot de su
// inventario): se envía SOLO a él. Fix de regresión (Fase 7, animación de
// rotura): antes este sendFn descartaba todo lo que no fuera
// block_break_progress y el jugador nunca recibía tool_broke (ni el
// feedback de rotura en el cliente ni el e2e-durabilidad).
function broadcastMining(player, event, data) {
	if (event === "block_break_progress") {
		if (
			typeof data?.x !== "number" ||
			typeof data?.y !== "number" ||
			typeof data?.z !== "number"
		)
			return;
		broadcastNear(data.x, data.y, data.z, event, data, CRACK_VIEW_DISTANCE, player?.dimension || null);
		return;
	}
	if (event === "tool_broke" && player?.ws?.readyState === 1) {
		player.ws.send(JSON.stringify({ event, data }));
	}
}

// Estado inicial completo para un jugador (init). Se reenvía tras un cambio
// de semilla (set_seed) para que el cliente reciba el mundo del seed elegido.
// Fase 23: el payload lo construye net-init.buildInitData; este wrapper
// conserva el nombre/firma que world-session.js recibe inyectado.
function sendInit(p) {
	p.ws.send(JSON.stringify({ event: "init", data: netInit.buildInitData(p) }));
}

// Fase 17 (A5): al cargar un mundo (join_world / set_seed con mundo nuevo) el
// jugador entra en él de cero: spawn, salud, comida, XP, inventario
// (creativo completo o survival vacío → restaurado en B1) y limpieza del
// estado de sesión (caída, vuelo, cofres/hornos abiertos). El inventario no
// viaja entre mundos; la restauración de B1 aplica al MUNDO activo.
function enterWorld(player) {
	const spawn = world.findSpawn(0, 0);
	player.x = spawn.x;
	player.y = spawn.y;
	player.z = spawn.z;
	player.health = 20;
	player.maxHealth = 20;
	player.xp = 0;
	player.level = 0;
	player.food = 20;
	player.saturation = 20;
	// Fase 9 (Bloque B/C): el modo del mundo nuevo aplica al jugador. En
	// creative el inventario se resetea y se entrega el creativo completo (no
	// se persiste); en survival, vacío (restaurado por B1 si ya jugó antes).
	player.gamemode = constants.worldPaths.worldGamemode;
	player.flying = false;
	player.inventory = netPlayer.initialInventory(player.gamemode);
	player.craftingGrid = new Array(9).fill(null);
	player.openFurnace = null;
	player.openChest = null;
	player.fallFromY = null; // la caída no viaja entre mundos
	player.lastGroundY = null;
	player.fallVy = 0;
	player.vyObs = 0;
	player.airTimeMs = 0;
	player.speedSamples = []; // Fase 16 (C3): sin muestras de la posición previa
	// Fase 17 (B1): en survival, restaurar el inventario/posición guardados
	// del jugador en ESTE mundo (el inventario de cero es solo la primera vez).
	if (player.gamemode !== "creative") save.restorePlayer(player);
	// Fase 14 (M5/C5): generar solo el radio INMEDIATO al spawn (igual que el
	// arranque clásico); el resto se rellena progresivamente en mainLoop
	// (chunks_add por lotes). ensureChunksAround es idempotente.
	world.ensureChunksAround(player.x, player.z, INIT_CHUNK_RADIUS);
}

const app = express();
// SEC-4 (auditoría 2026-08-11, F16-05): cabecera de seguridad mínima en el
// estático — `X-Content-Type-Options: nosniff` evita que el navegador
// interprete un `.js`/`.css` servido con el tipo equivocado. Desde la Fase
// 19.6 Three.js se sirve LOCAL (public/vendor/) — el riesgo del CDN externo
// (unpkg sin SRI) desapareció; el CSP queda diferido (el importmap inline
// exige `script-src 'unsafe-inline'` y el juego es localhost/LAN sin
// autenticación). Decisiones en docs/spec/fase18-spec.md §8.
// H5: si existe el build de Vite (public-ts/), se sirve el cliente
// migrado a TypeScript; si no, se mantiene el cliente vanilla (public/).
const fs = require("node:fs");
const CLIENT_DIR = fs.existsSync(path.join(__dirname, "..", "public-ts", "index.html"))
	? path.join(__dirname, "..", "public-ts")
	: path.join(__dirname, "..", "public");
app.use(
	express.static(CLIENT_DIR, {
		setHeaders(res) {
			res.setHeader("X-Content-Type-Options", "nosniff");
		}
	})
);

// ============================================================
// NOMBRE DE JUGADOR (Fase 7)
// El servidor es la fuente de verdad del nombre: se recibe con `?name=` en
// la URL del WebSocket (el cliente lo lee de localStorage antes de conectar)
// o con el evento `set_name`. Se sanea: sin caracteres de control, recortado
// y con máximo de 16 caracteres. Nombre por defecto: "Jugador-XXXX".
// ============================================================
function sanitizeName(raw) {
	if (typeof raw !== "string") return null;
	const name = raw
		// biome-ignore lint/suspicious/noControlCharactersInRegex: saneo intencional de caracteres de control (0x00-0x1f y DEL) del nombre
		.replace(/[\u0000-\u001f\u007f]/g, "")
		.trim()
		.slice(0, 16);
	return name || null;
}

function nameFromRequest(req) {
	try {
		const u = new URL(req.url, "http://localhost");
		return sanitizeName(u.searchParams.get("name"));
	} catch {
		return null;
	}
}

// Skin del jugador (Fase 17): llega en la URL del WebSocket (?skin=), como el
// nombre. Se valida contra la lista oficial (PLAYER_SKINS); cualquier otra
// cosa (o ausencia) devuelve null y el cliente queda con el default "steve".
// Es preferencia del CLIENTE (persistida en localStorage): no se persiste en
// los mundos ni en el jugador guardado.
function skinFromRequest(req) {
	try {
		const u = new URL(req.url, "http://localhost");
		const s = u.searchParams.get("skin");
		return constants.PLAYER_SKINS.includes(s) ? s : null;
	} catch {
		return null;
	}
}

function handleConnection(ws, req) {
	// Auditoría 2026-08-09 (§3.1): el rate-limit de mensajes solo aplica a
	// conexiones reales (las que llegan con request HTTP de upgrade). Los
	// sockets fake de los tests unitarios llaman a handleConnection sin req y
	// reutilizan un mismo objeto para decenas de mensajes en milisegundos (no
	// son un flood real); exigir req evita que las pruebas disparen el límite.
	const realSocket = !!req;
	// Sprint 4: en conexiones reales, codificar los frames salientes a binario
	// (msgpack). Las conexiones fake de los tests quedan en JSON (sus FakeWS
	// esperan texto), así que los unitarios siguen en verde.
	if (realSocket) {
		const wsCodec = require("./ws-codec.js");
		const origSend = ws.send.bind(ws);
		ws.send = (data) => {
			if (typeof data === "string") {
				try {
					const obj = JSON.parse(data);
					return origSend(wsCodec.pack(obj));
				} catch {
					/* no es JSON: enviar tal cual */
				}
			}
			return origSend(data);
		};
	}
	// Auditoría 2026-08-09 (§3.1): tope de conexiones simultáneas. Cada
	// conexión dispara ensureChunksAround + sendInit (~25 chunks) y entra en
	// todos los broadcasts; sin tope, un atacante abriendo cientos de sockets
	// agota memoria/CPU.
	if (realSocket && state.players.size >= MAX_CONNECTIONS) {
		try {
			ws.close(1013, "server lleno"); // 1013 = try again later
		} catch {
			/* ya cerrado */
		}
		return;
	}
	const playerId = uuidv4();
	// Fase 17 (B2): heartbeat — el cliente (navegador) responde al pong
	// automáticamente; si no llega, el intervalo del heartbeat lo termina.
	ws.isAlive = true;
	ws.on("pong", () => {
		ws.isAlive = true;
	});
	// Fase 17 (A1): MODO MENÚ. Sin mundo activo (currentSeed null — el
	// servidor arrancó sin SEED o liberó el mundo), el jugador entra al MENÚ
	// (menu_state) y no al mundo: sin spawn, sin chunks y sin init.
	// `join_world` carga el mundo elegido (switchWorld + init). Con mundo ya
	// activo el flujo es el clásico: spawn + init.
	const menuMode = !constants.worldPaths.currentSeed;
	let spawn;
	if (menuMode) {
		spawn = { x: 0, y: 0, z: 0 };
	} else {
		// Spawn sobre tierra firme: si (0,0) es un lago, findSpawn busca la
		// columna firme más cercana para que el jugador no aparezca nadando
		// (Fase 4).
		spawn = world.findSpawn(0, 0);
		// Fase 14 (M5/C5): generar solo el radio INMEDIATO al spawn en lugar
		// del radio de render completo. El resto se rellena progresivamente en
		// mainLoop (chunks_add por lotes); ensureChunksAround es idempotente.
		world.ensureChunksAround(spawn.x, spawn.z, INIT_CHUNK_RADIUS);
	}
	const spawnX = spawn.x,
		spawnY = spawn.y,
		spawnZ = spawn.z;
	// Fase 7 (auditoría): operador — cualquiera en la lista OPS (env var
	// OPS="Nombre1,Nombre2"). Permiso para /tp /give /time /gamemode /reload
	// /op (ver commands.js).
	// Auditoría 2026-08-15 (M4): el "PRIMER jugador conectado es OP" es una
	// carrera de privilegios — el primer extraño en conectar tras un reinicio
	// quedaba con poderes. Solo se mantiene ese fallback (host) cuando el
	// admin NO configuró OPS explícito (LAN/E2E sin lista); con OPS definida,
	// nada de "primero conectado": solo la lista manda.
	const playerName = nameFromRequest(req) || `Jugador-${playerId.slice(0, 4)}`;
	// Auditoría 2026-08-15 (M3): SUPLANTACIÓN por nombre. Un segundo socket con
	// el MISMO nombre entraba en línea y restorePlayer le devolvía el inventario
	// guardado del nombre (dos jugadores sobre el mismo archivo). Se rechaza la
	// conexión nueva si el nombre ya está en línea (insensible a mayúsculas).
	// En modo menú aún no hay identidad mundial compartida (cada jugador elige
	// mundo en join_world): el duplicado se permite ahí (no restaura inventario
	// hasta ese momento) y se comprueba de verdad al enlazar el nombre.
	for (const q of state.players.values()) {
		if (q.name && q.name.toLowerCase() === playerName.toLowerCase()) {
			try {
				ws.close(4001, "nombre en uso"); // 4001 = policy (definido por app)
			} catch {
				/* fake de test sin close: basta con no registrar */
			}
			return;
		}
	}
	// Fase 17: skin del jugador (preferencia del cliente; la valida la lista
	// oficial — ver skinFromRequest).
	const playerSkin = skinFromRequest(req) || "steve";
	const hostIsOp = constants.OPS.size === 0 && state.players.size === 0;
	const player = playerHelpers.createPlayer(
		netPlayer.playerDefaults({
			id: playerId,
			ws,
			name: playerName,
			skin: playerSkin,
			isOp: hostIsOp || constants.OPS.has(playerName.toLowerCase()),
			x: spawnX,
			y: spawnY,
			z: spawnZ
		})
	);
	state.players.set(playerId, player);
	// Fase 17 (A1): el jugador del menú aún no está en ningún mundo (no recibe
	// init ni entra en los bucles de juego hasta join_world).
	if (menuMode) player.inMenu = true;
	// Fase 14 (M2, fix de revisión): al entrar un jugador NUEVO, el snapshot de
	// mobs debe llegarle aunque nada haya cambiado desde el último mobs_update
	// (el broadcast es condicional). Resetear el último JSON fuerza el envío en
	// el próximo tick a todos, incluido el recién llegado (el init no incluye
	// los mobs; el cliente los recibe por mobs_update). La variable vive en
	// timers.js (mainLoop); aquí se resetea vía la fachada (Fase 18, D-1).
	timers.resetMobsDirty();
	// Fase 12 (Bloque D): al conectar, las mascotas persistidas reconocen a su
	// dueño por NOMBRE (los IDs de jugador son por sesión; el ownerId guardado
	// es de una sesión anterior y ya no vale). Si el ownerName del mob coincide
	// con este jugador, se re-vincula el ownerId de la sesión actual para que
	// lo siga y ataque con él. Guarda anti-homónimos: si la mascota ya tiene un
	// ownerId de un jugador CONECTADO (mismo nombre en dos sesiones a la vez),
	// no se la arrebata al primero.
	// Fase 12 (Bloque D): el nombre es la identidad persistida de la mascota
	// (ownerId es solo de sesión). Al conectar se re-vinculan las mascotas cuyo
	// ownerName coincide con el jugador, SIEMPRE QUE su ownerId actual no
	// pertenezca a un jugador conectado (dos jugadores conectados con el mismo
	// nombre: el segundo no le arrebata la mascota al primero). Decisión de
	// diseño documentada: si el dueño legítimo está desconectado y conecta un
	// homónimo, este se queda con la mascota (no hay unicidad de nombres en el
	// wire; es la misma regla que un mundo compartido sin autenticación). En
	// modo menú no hay mobs (no se ha cargado ningún mundo).
	if (!menuMode) {
		for (const m of state.mobs) {
			if (
				m.alive &&
				m.ownerName &&
				m.ownerName === player.name &&
				!state.players.has(m.ownerId)
			) {
				m.ownerId = playerId;
			}
		}
		// Fase 9 (Bloque C): en un mundo CREATIVO el inventario no se persiste —
		// se resetea al entrar y se entrega el inventario creativo completo
		// (decisión del usuario). El survival restaura el inventario guardado.
		if (player.gamemode === "creative") {
			player.inventory = netPlayer.creativeInventory();
		}
		// Fase 17 (B1): restaurar el estado persistido del jugador (survival)
		// por nombre — inventario, salud/comida, XP y posición.
		if (player.gamemode !== "creative") save.restorePlayer(player);
	}
	log.info(
		`🟢 Jugador conectado: ${player.name} (${state.players.size} en línea)`
	);

	if (menuMode) {
		// Fase 17 (A1/A5): estado del menú — la lista de mundos guardados para
		// que el cliente pinte la pantalla de mundos (reproducir/crear/...).
		ws.send(
			JSON.stringify({
				event: "menu_state",
				data: { worlds: save.listWorlds() }
			})
		);
	} else {
		sendInit(player);
		broadcast(
			"player_join",
			{
				id: playerId,
				name: player.name,
				x: spawnX,
				y: spawnY,
				z: spawnZ,
				skin: player.skin || "steve" // Fase 17
			},
			playerId
		);
	}

	// Rate-limits por conexión (F20 v20.2): un contador para el tope global
	// de mensajes y otro para el tope de acciones. Estado propio en el cierre
	// del handler (el socket se comparte con los tests fake, que no deben
	// arrastrar ventanas entre conexiones).
	const msgRate = createRateLimit(MAX_MSG_RATE);
	const actionRate = createRateLimit(MAX_ACTION_RATE);
	ws.on("message", (raw) => {
		// Auditoría 2026-08-15 (Notas del usuario): tope de tamaño del JSON
		// por mensaje (MAX_MSG_BYTES, 64 KiB). `maxPayload` del WS limita el
		// FRAME entero (1 MiB), pero un cliente hostil podía enviar frames
		// pequeños con un JSON gigante y saturar el parse sin tocar el
		// rate-limit por-ventana. Los mensajes legítimos son de ~100 B-2 KiB;
		// el descarte es silencioso para el emisor (misma política que la
		// guardia de forma) y no muta estado ni inventario.
		if (raw.length > MAX_MSG_BYTES) {
			log.warn(
				`[net] mensaje de ${raw.length} B descartado (tope ${MAX_MSG_BYTES})`
			);
			return;
		}
		let msg;
		try {
			const wsCodec = require("./ws-codec.js");
			msg = wsCodec.decode(raw);
		} catch {
			return;
		}
		// Auditoría 2026-08-09 (§1.1): guardia de forma. Un evento sin `data`
		// (o con `data: null`) reventaba el destructuring del handler con un
		// TypeError que, al no haber uncaughtException, tiraba el servidor
		// entero (DoS sin autenticar). También lensa contra mensajes como
		// `{"event":null}` o arrays.
		if (
			!msg ||
			typeof msg !== "object" ||
			typeof msg.event !== "string" ||
			typeof msg.data !== "object" ||
			!msg.data ||
			Array.isArray(msg.data)
		)
			return;
		const { event, data } = msg;
		const p = state.players.get(playerId);
		if (!p) return;

		// CL-4: keepalive del cliente — cualquier mensaje entrante demuestra que
		// la conexión está viva. Resetear isAlive evita que el heartbeat del
		// servidor (timers.js) termine la conexión cuando el navegador throttlea
		// los pong de WebSocket en pestañas de fondo.
		ws.isAlive = true;

		// Auditoría 2026-08-09 (§3.1): rate-limit por conexión (solo sockets
		// reales — los fakes de los tests reutilizan el mismo objeto con decenas
		// de mensajes en milisegundos y no son un flood). El juego normal emite
		// ~20 mensajes/s (moves) con picos al chatear/minear; más de 30/s
		// sostenidos es flood (bots o cliente roto) y se corta la conexión.
		// F20 v20.2 (bug de Notas del usuario): el cierre exige superar el
		// límite en ventanas CONSECUTIVAS — una ráfaga legítima tras un
		// bloqueo síncrono del event loop (carga de mundo en join_world) ya no
		// se confunde con un flood (ver server/ratelimit.js).
		if (realSocket) {
			if (msgRate.hit()) {
				try {
					ws.rateLimited = true;
					ws.close(1008, "demasiados mensajes"); // 1008 = policy violation
				} catch {
					/* ya cerrado */
				}
				return;
			}
			// Auditoría 2026-08-15 (B2): rate-limit POR ACCIÓN. El tope global
			// de MAX_MSG_RATE lo agota casi solo `move` (~20/s de juego normal),
			// así que antes un cliente hostil podía disparar hasta 30
			// block_action/chest_action/interact/chat por segundo sin tocar el
			// límite. Este contador SEPARADO pesa solo los eventos de mutación
			// del mundo/inventario/chat: más de MAX_ACTION_RATE por segundo
			// sostenido es flood de acciones y se corta. `move` y `tick` no
			// cuentan (el rate global ya los cubre). Mismo criterio de ventanas
			// consecutivas que el global.
			if (
				event !== "move" &&
				event !== "tick" &&
				event !== "textures_reload" // del lado del SERVIDOR (reload)
			) {
				if (actionRate.hit()) {
					try {
						ws.rateLimited = true;
						ws.close(1008, "demasiadas acciones"); // 1008 = policy violation
					} catch {
						/* ya cerrado */
					}
					return;
				}
			}
		}

		try {
			switch (event) {
				case "move": {
					// Fase 23: handler extraído a net-handlers.js (fachada intacta).
					netHandlers.handleMove(p, ws, data, playerId);
					break;
				}

				case "set_name": {
					// Fase 7: cambiar el nombre visible (desde el menú/ajustes). Se sanea y
					// se propaga a todos los clientes con player_rename (tags flotantes).
					// Auditoría 2026-08-15 (M3): renombrar a un nombre YA en línea se
					// rechaza (un homónimo activo permitiría suplantarlo en el chat y a
					// las mascotas); renombrarse a SÍ mismo está permitido.
					const name = sanitizeName(data?.name);
					if (!name) break;
					let taken = false;
					for (const q of state.players.values()) {
						if (
							q.id !== playerId &&
							q.name.toLowerCase() === name.toLowerCase()
						) {
							taken = true;
							break;
						}
					}
					if (taken) break;
					p.name = name;
					broadcast("player_rename", { id: playerId, name });
					break;
				}

				case "set_skin": {
					// Fase 17: cambio de skin (selector del menú). Preferencia del
					// cliente; el servidor solo la valida contra la lista oficial y
					// la propaga a los demás en vivo (player_skin → el cliente
					// reconstruye el humanoide remoto con el atlas nuevo).
					const skin = typeof data?.skin === "string" ? data.skin : "";
					if (!constants.PLAYER_SKINS.includes(skin)) break;
					if (p.skin === skin) break;
					p.skin = skin;
					broadcast("player_skin", { id: playerId, skin });
					break;
				}

				case "settings": {
					// Fase 23: handler extraído a net-handlers.js (fachada intacta).
					netHandlers.handleSettings(p, data);
					break;
				}

				// Auditoría 2026-08-15 (CL-6): telemetría de errores del cliente para
				// monitorización (mirror de window.__mcClientErrors). Solo se LOGUEA;
				// nunca se cierra el socket ni se responde (el cliente no espera nada).
				case "client_errors": {
					const errs = Array.isArray(data?.errors)
						? data.errors.slice(0, 5)
						: [];
					for (const e of errs) {
						if (e && typeof e.text === "string" && e.text.length <= 500)
							log.warn(`[cliente:${playerId}] ${e.text.slice(0, 500)}`);
					}
					break;
				}

				case "block_action": {
					// Fase 23: handler extraído a net-handlers.js (fachada intacta).
					netHandlers.handleBlockAction(p, data, playerId);
					break;
				}

				case "craft": {
					// Fase 18 (D-1): handler extraído a actions.js (crafteo 3x3).
					actions.handleCraft(p, ws, data);
					break;
				}

				case "grid_set": {
					actions.handleGridSet(p, ws, data);
					break;
				}

				case "grid_clear": {
					actions.handleGridClear(p, ws);
					break;
				}

				case "grid_return": {
					// Fase 19 (D1): devolver una celda del grid al inventario
					actions.handleGridReturn(p, ws, data);
					break;
				}

				case "inventory_swap": {
					// Fase 19 (D1): intercambiar dos slots del inventario (drag)
					actions.handleInventorySwap(p, ws, data);
					break;
				}

				case "furnace_open": {
					actions.handleFurnaceOpen(p, ws, data, playerId);
					break;
				}

				case "chest_open": {
					actions.handleChestOpen(p, ws, data);
					break;
				}
				case "chest_action": {
					actions.handleChestAction(p, ws, data);
					break;
				}

				// Fase 21.5 (F4): mochila (Bundle) — abrir y operar.
				case "bundle_open": {
					actions.handleBundleOpen(p, ws);
					break;
				}
				case "bundle_action": {
					actions.handleBundleAction(p, ws, data);
					break;
				}

				// Fase 21.5 (D6): jukebox — clic derecho para insertar/extraer disco.
				case "jukebox_interact": {
					actions.handleJukeboxInteract(p, ws, data);
					break;
				}
				// Fase 21.5 (D6): note block — clic derecho emite un sonido.
				case "note_block_click": {
					actions.handleNoteBlockClick(p, ws, data);
					break;
				}

				case "furnace_action": {
					actions.handleFurnaceAction(p, ws, data, playerId);
					break;
				}

				case "worlds_list": {
					// Fase 7: el menú de mundos pide la lista de mundos guardados. El
					// servidor responde al MISMO socket (no broadcast): es info de menú.
					ws.send(
						JSON.stringify({
							event: "worlds_list",
							data: { worlds: save.listWorlds() }
						})
					);
					break;
				}

				case "recipe_book": {
					// Fase 9 (Bloque F): todas las recetas (crafteo + horno), sin
					// desbloqueo progresivo. Fase 18 (D-1): actions.handleRecipeBook.
					actions.handleRecipeBook(ws);
					break;
				}
				case "enter_dimension": {
					// Fase 24 (A3/E2): cambio de dimensión por portal (validado server-side)
					if (p.inMenu) break;
					const result = dimensions.enterDimension(p);
					if (!result.ok) break;
					sendInit(p);
					break;
				}

				case "join_world": {
					// Fase 17 (A1/A5) + Fase 18 (D-1): elegir/crear el mundo activo
					// desde el menú (módulo server/world-session.js — cuota
					// anti-spam, switchWorld y confirmación con init).
					worldSession.handleJoinWorld(
						{ state, save, world, constants, enterWorld, sendInit, broadcast },
						p,
						ws,
						data,
						playerId
					);
					break;
				}

				case "set_seed": {
					// Fase 6 + Fase 18 (D-1): cambiar la semilla del mundo activo
					// (módulo server/world-session.js).
					worldSession.handleSetSeed(
						{ state, save, constants, enterWorld, sendInit },
						p,
						ws,
						data
					);
					break;
				}

				case "inventory_select": {
					if (
						typeof data.slot === "number" &&
						data.slot >= 0 &&
						data.slot < 9
					) {
						p.selectedSlot = data.slot;
						// Fase 21.6 (B2): cambiar de slot suelta el bloqueo del
						// escudo en el servidor — antes el flag persistía y un
						// cliente conservaba la mitigación sin escudo en mano
						// (combat.js además reválida la mano en cada impacto).
						p.blocking = false;
					}
					break;
				}

				case "till": {
					// Fase 9 (Bloque C): arar con la azada. Fase 18 (D-1): actions.
					actions.handleTill(p, ws, data);
					break;
				}

				case "plant": {
					actions.handlePlant(p, data);
					break;
				}

				case "creative_pick": {
					actions.handleCreativePick(p, data);
					break;
				}

				case "creative_fly": {
					actions.handleCreativeFly(p, data);
					break;
				}

				case "world_delete": {
					// Fase 9/17 (A3) + Fase 18 (D-1): borrar un mundo (solo
					// operadores — toca disco; módulo server/world-session.js).
					worldSession.handleWorldDelete({ save }, p, ws, data);
					break;
				}

				case "world_clone": {
					// Fase 17 (A3) + Fase 18 (D-1): clonar un mundo (solo operadores).
					worldSession.handleWorldClone({ save }, p, ws, data);
					break;
				}

				case "world_rename": {
					// Fase 17 (A3) + Fase 18 (D-1): renombrar un mundo (solo op).
					worldSession.handleWorldRename({ save }, p, ws, data);
					break;
				}

				case "world_gamemode": {
					// Fase 17 (A3) + Fase 18 (D-1): modo de juego de un mundo (solo op).
					worldSession.handleWorldGamemode({ save }, p, ws, data);
					break;
				}

				// Fase 17 (C1) + Fase 18 (D-1): volver al menú principal desde la
				// pausa (módulo server/world-session.js — persiste el estado, libera
				// el mundo si es el último y envía menu_state).
				case "leave_world": {
					worldSession.handleLeaveWorld(
						{ state, save, broadcast, constants },
						p,
						ws,
						playerId
					);
					break;
				}

				case "equip_armor": {
					actions.handleEquipArmor(p, data);
					break;
				}

				case "unequip_armor": {
					actions.handleUnequipArmor(p, data);
					break;
				}

				case "bucket_use": {
					actions.handleBucketUse(p, data);
					break;
				}

				case "door_use": {
					actions.handleDoorUse(p, data);
					break;
				}

				case "sleep": {
					actions.handleSleep(p, ws, data);
					break;
				}

				case "eat": {
					actions.handleEat(p, ws);
					break;
				}

				case "feed_mob": {
					actions.handleFeedMob(p, data);
					break;
				}

				case "shear_mob": {
					actions.handleShearMob(p, data);
					break;
				}

				case "milk_cow": {
					// Fase 21 (C1): ordeñar la vaca con el cubo vacío → leche
					actions.handleMilkCow(p, data);
					break;
				}

				case "bonemeal": {
					actions.handleBonemeal(p, data);
					break;
				}

				case "chat": {
					actions.handleChat(p, data);
					break;
				}

				case "tame_mob": {
					actions.handleTameMob(p, data);
					break;
				}

				case "sit_pet": {
					actions.handleSitPet(p, data);
					break;
				}

				case "throw_trident": {
					actions.handleThrowTrident(p);
					break;
				}

				case "shoot_bow": {
					actions.handleShootBow(p, ws);
					break;
				}

				case "fishing": {
					// Fase 21.5 (A1): clic derecho con la caña → lanzar/recoger.
					actions.handleFishing(p, ws);
					break;
				}

				case "throw_wind_charge": {
					// Fase 21.5 (D5): clic derecho con la carga de viento →
					// lanzar el proyectil que empuja (kind "wind").
					actions.handleThrowWindCharge(p);
					break;
				}

				case "honey_bottle": {
					// Fase 21.5 (B4): botella de vidrio sobre la colmena → miel.
					actions.handleHoneyBottle(p, data);
					break;
				}

				case "attack_mob": {
					actions.handleAttackMob(p, ws, data);
					break;
				}

				case "shield_block": {
					// Fase 21.5 (C2): escudo — el cliente mantiene el clic derecho
					// con el escudo en la mano. Validar que de verdad lo lleva.
					actions.handleShieldBlock(p, data);
					break;
				}
			}
		} catch (err) {
			// Auditoría 2026-08-09 (§1.1): ningún error lógico interno de un
			// mensaje puede derribar el proceso. Se registra y se ignora el
			// mensaje; el siguiente reintenta normal.
			log.error(`[net] error en handler de mensaje de ${playerId}:`, err);
		}
	});

	ws.on("close", (code, reason) => {
		const leaver = state.players.get(playerId);
		// Diagnóstico de desconexión (bug usuario #2): heartbeat, cierre
		// limpio del cliente, error de socket, etc. Código 1006 = abnormal
		// closure (típico de terminate() del heartbeat sin close frame).
		const reasonStr = reason?.toString() || "";
		const killSource = ws.killedByHeartbeat
			? "heartbeat"
			: code === 1000
				? "cliente"
				: code === 1006
					? "anómalo"
					: "otro";
		log.info(
			`🔴 Jugador desconectado: ${leaver ? leaver.name : playerId} ` +
				`(${state.players.size} en línea) ` +
				`code=${code} reason=${reasonStr || "(vacío)"} causa=${killSource}`
		);
		// Si se desconecta a mitad de una mina, el bloque NO cambia (no llega
		// block_update), así que los demás jugadores que veían las grietas se
		// quedarían con el crack colgado: enviar stage -1 a los del radio.
		if (leaver?.mining) {
			const { x, y, z } = leaver.mining;
			broadcastNear(x, y, z, "block_break_progress", { x, y, z, stage: -1 });
		}
		// Fase 17 (B1): persistir el estado del jugador al desconectar (el
		// autosave ya lo va guardando; este cierre garantiza el último estado).
		if (leaver && !leaver.inMenu) save.savePlayer(leaver);
		// Fase 16 (C5/REN-2): al desconectar, dejar de mirar el horno abierto
		// (el índice de watchers no debe acumular jugadores que ya no están).
		if (leaver?.openFurnace) {
			const watchers = state.openFurnaceWatchers.get(leaver.openFurnace);
			if (watchers) {
				watchers.delete(playerId);
				if (watchers.size === 0)
					state.openFurnaceWatchers.delete(leaver.openFurnace);
			}
		}
		// Fase 21.5 (A1): al desconectar se retira su línea de pesca activa
		// (el bobber no debe quedar flotando sin dueño).
		if (leaver) fishing.removePlayerBobbers(playerId);
		state.players.delete(playerId);
		broadcast("player_leave", { id: playerId });
		// Fase 17 (A1/C1): en modo menú, al quedarse el servidor sin jugadores
		// se libera el mundo activo y se vuelve al menú (el próximo jugador
		// elige/crea mundo de nuevo).
		if (constants.MENU_MODE && state.players.size === 0) save.releaseWorld();
	});

	// Auditoría 2026-08-15 (F7): el error de socket antes eran silencioso
	// (vacío). Se loguea sin romper la desconexión normal (el close handler
	// sigue limpiando al jugador). Un socket roto genera un 'error' justo
	// antes del 'close'; no es un error lógico del servidor.
	ws.on("error", (err) => {
		log.warn(`[net] socket de ${playerId} con error: ${err.message}`);
	});
}

// ============================================================
// FASE 18 (D-1): BUCLE PRINCIPAL Y ARRANQUE EXTRAÍDOS A timers.js
// El bucle (mainLoop), la trampa del templo (tickTempleTraps), las métricas
// (getServerMetrics) y el arranque (start) viven en server/timers.js. Aquí
// solo se cablean los hooks (broadcast/worldTime/broadcastMining) y se
// re-exporta la fachada para no cambiar ni server.js (net.start()) ni los
// tests (net.mainLoop/net.getServerMetrics/net.tickTempleTraps).
// ============================================================
timers.setWorldTimeFn(worldTime);
timers.setBroadcastFn(broadcast);
timers.setBroadcastMiningFn(broadcastMining);
// Mismos hooks para actions.js (handlers de juego).
actions.setWorldTimeFn(worldTime);
actions.setBroadcastFn(broadcast);
actions.setBroadcastNearFn(broadcastNear);
// Mismos hooks para los módulos extraídos en la Fase 23.
netInit.setWorldTimeFn(worldTime);
netHandlers.setBroadcastFn(broadcast);
netHandlers.setBroadcastMiningFn(broadcastMining);

// handleConnection y mainLoop se exportan para tests unitarios (unit-red.js usa
// un ws fake para ejercitar los handlers; unit-metricas.js mide el tick).
module.exports = {
	broadcast,
	broadcastNear,
	handleConnection,
	mainLoop: timers.mainLoop,
	tickTempleTraps: timers.tickTempleTraps,
	tickPyramidTraps: timers.tickPyramidTraps,
	getServerMetrics: timers.getServerMetrics,
	// server.js llama a net.start(): el arranque vive en timers.js y recibe
	// handleConnection + app (estático Express) desde aquí.
	start: () => timers.start(handleConnection, app)
};
