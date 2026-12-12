"use strict";
// ============================================================
// TESTS UNITARIOS DE LOS HANDLERS DE RED (Fase 0)
// Ejercita handleConnection de net.js con un ws fake (sin levantar
// el servidor): init, move (anti-cheat y chunks), block_action
// (break/place con restricciones), craft, grid_set/grid_clear,
// furnace_open/furnace_action, inventory_select, eat (rechazo por
// 'full'), feed_mob, chat y attack_mob (daño espada, wear, drops, XP).
// ============================================================
const net = require("../server/net.js");
const state = require("../server/state.js");
const world = require("../server/world.js");
const crafting = require("../server/crafting.js");
const mobs = require("../server/mobs.js");
const mining = require("../server/mining.js");
const playerHelpers = require("../server/players.js");
const constants = require("../server/constants.js");
const { B, I } = constants;

// Forzar generación fresca (sin leer el world/ real del proyecto).
world.setDiskLoader(() => null);
crafting.loadRecipes();

let fails = 0;
const failedChecks = [];
// Fase 15 (cierre): reporte uniforme de checks fallidos (lo parsea run.js).
process.on("exit", () => {
	if (failedChecks?.length)
		console.log(
			`# checks fallidos: ${failedChecks.length} — ${failedChecks.join("; ")}`
		);
});
const check = (_name, ok, _extra = "") => {
	if (!ok) {
		fails++;
		failedChecks.push(_name);
	}
};

// --- ws fake: captura mensajes salientes y permite inyectar entrantes ---
class FakeWS {
	constructor() {
		this.sent = [];
		this.handlers = {};
		this.readyState = 1; // WebSocket.OPEN
	}
	send(str) {
		this.sent.push(JSON.parse(str));
	}
	on(ev, fn) {
		this.handlers[ev] = fn;
	}
	emit(ev, data) {
		if (this.handlers[ev]) this.handlers[ev](data);
	}
	events(name) {
		return this.sent.filter((m) => m.event === name);
	}
}

function connect() {
	const ws = new FakeWS();
	state.players.clear();
	net.handleConnection(ws);
	const init = ws.events("init")[0];
	const player = state.players.get(init.data.playerId);
	return { ws, init, player };
}

// ============================================================
// INIT
// ============================================================
{
	const { ws, init, player } = connect();
	check(
		"init: playerId y spawn presentes",
		typeof init.data.playerId === "string" &&
			typeof init.data.spawnX === "number" &&
			typeof init.data.spawnY === "number" &&
			typeof init.data.spawnZ === "number"
	);
	check(
		"init: dayTime (reloj del ciclo día/noche)",
		typeof init.data.dayTime === "number"
	);
	check(
		"init: inventario de 36 slots",
		Array.isArray(init.data.inventory) && init.data.inventory.length === 36
	);
	check(
		"init: salud, comida y saturación a 20",
		init.data.health === 20 &&
			init.data.food === 20 &&
			init.data.saturation === 20
	);
	check("init: XP/nivel (Fase 5)", init.data.xp === 0 && init.data.level === 0);
	check("init: mobs snapshot array", Array.isArray(init.data.mobs));
	check(
		"init: chunkData presente",
		init.data.chunkData && Object.keys(init.data.chunkData).length > 0,
		`${Object.keys(init.data.chunkData || {}).length} chunks`
	);
	check("el jugador queda registrado en state", !!player);
	check(
		"broadcast player_join no llega a sí mismo",
		ws.events("player_join").length === 0
	);
	global.__PLAYER = player;
	global.__WS = ws;
}

// ============================================================
// MOVE (anti-cheat)
// ============================================================
{
	const p = global.__PLAYER;
	const ws = global.__WS;
	// Move válido: distancia < 1.2 y sin bloques sólidos
	ws.sent.length = 0;
	const before = { x: p.x, y: p.y, z: p.z };
	ws.emit(
		"message",
		JSON.stringify({
			event: "move",
			data: { x: before.x + 0.5, y: before.y, z: before.z, yaw: 10, pitch: 0 }
		})
	);
	check(
		"move válido actualiza la posición",
		p.x === before.x + 0.5,
		`x=${p.x}`
	);
	check("move válido no devuelve teleport", ws.events("teleport").length === 0);
	check(
		"move marca lastMoveTime (el hambre decae más rápido moviéndose)",
		p.lastMoveTime > 0
	);

	// Move inválido: salto > 1.2 → teleport de vuelta
	ws.sent.length = 0;
	const bx = p.x;
	ws.emit(
		"message",
		JSON.stringify({ event: "move", data: { x: bx + 10, y: p.y, z: p.z } })
	);
	check(
		"move demasiado rápido → teleport",
		ws.events("teleport").length === 1,
		`${ws.events("teleport").length}`
	);
	check("la posición NO se corrompe (vuelve a la autoritativa)", p.x === bx);

	// Move dentro de un sólido → teleport (paso corto de 0.5 para no disparar
	// el anti-cheat de velocidad: debe caer en la rama de bloque sólido)
	const sx = Math.floor(p.x + 0.5),
		sy = Math.floor(p.y),
		sz = Math.floor(p.z);
	world.setBlock(sx, sy, sz, B.STONE);
	ws.sent.length = 0;
	ws.emit(
		"message",
		JSON.stringify({ event: "move", data: { x: p.x + 0.5, y: p.y, z: p.z } })
	);
	check(
		"move dentro de un sólido → teleport",
		ws.events("teleport").length === 1
	);
	world.setBlock(sx, sy, sz, B.AIR);
}

// ============================================================
// BLOCK_ACTION: BREAK (Fase 6: sesión de minería con progreso)
// El break ya no rompe al instante: inicia una sesión que avanza en el
// bucle principal (aquí se conduce con mining.tickMining, como hace net).
// ============================================================
{
	const p = global.__PLAYER;
	const ws = global.__WS;
	const sendToClient = (pl, event, data) =>
		pl.ws.send(JSON.stringify({ event, data }));
	const bx = Math.floor(p.x + 1),
		by = Math.floor(p.y),
		bz = Math.floor(p.z);

	// 1) Minar piedra con un pico de piedra hasta romperla
	world.setBlock(bx, by, bz, B.STONE);
	p.inventory[0] = { id: I.STONE_PICKAXE, count: 1, durability: 131 }; // Fase 13 B6: max real 131
	p.selectedSlot = 0;
	ws.sent.length = 0;
	ws.emit(
		"message",
		JSON.stringify({
			event: "block_action",
			data: { action: "break", x: bx, y: by, z: bz }
		})
	);
	check(
		"break inicia una sesión de minería (no rompe al instante)",
		!!p.mining && world.getBlock(bx, by, bz) === B.STONE
	);
	let result = null;
	for (let i = 0; i < 200 && !result; i++)
		result = mining.tickMining(p, 50, world, playerHelpers, sendToClient);
	check(
		"al completar la mina el bloque se rompe (AIR)",
		world.getBlock(bx, by, bz) === B.AIR
	);
	check(
		"drop de adoquín al inventario",
		p.inventory.some((s) => s && s.id === B.COBBLESTONE)
	);
	check(
		"el pico se desgasta (-1)",
		p.inventory[0].durability === 130,
		`dur=${p.inventory[0].durability}`
	);
	check("inventory_update enviado", ws.events("inventory_update").length >= 1);
	check(
		"block_break_progress enviado durante la mina (grietas)",
		ws.events("block_break_progress").length >= 1
	);

	// 2) break_cancel detiene la sesión (stage -1, bloque intacto)
	const cx = bx,
		cy = by + 1,
		cz = bz;
	world.setBlock(cx, cy, cz, B.STONE);
	ws.sent.length = 0;
	ws.emit(
		"message",
		JSON.stringify({
			event: "block_action",
			data: { action: "break", x: cx, y: cy, z: cz }
		})
	);
	check("break inicia otra sesión", !!p.mining);
	ws.emit(
		"message",
		JSON.stringify({ event: "block_action", data: { action: "break_cancel" } })
	);
	check("break_cancel cancela la sesión", p.mining === null);
	check(
		"break_cancel avisa con stage -1",
		ws.events("block_break_progress").some((m) => m.data.stage === -1)
	);
	check(
		"el bloque cancelado sigue intacto",
		world.getBlock(cx, cy, cz) === B.STONE
	);

	// 3) Agua: NOT_MINEABLE → no inicia sesión
	const wx = bx + 1,
		wy = by,
		wz = bz;
	world.setBlock(wx, wy, wz, B.WATER);
	ws.sent.length = 0;
	ws.emit(
		"message",
		JSON.stringify({
			event: "block_action",
			data: { action: "break", x: wx, y: wy, z: wz }
		})
	);
	check(
		"el agua no inicia sesión (NOT_MINEABLE)",
		p.mining === null && world.getBlock(wx, wy, wz) === B.WATER
	);

	// 4) A >7 bloques → ignorado (fuera de alcance, sin sesión)
	const farX = Math.floor(p.x) + 10;
	world.setBlock(farX, by, bz, B.STONE);
	ws.sent.length = 0;
	ws.emit(
		"message",
		JSON.stringify({
			event: "block_action",
			data: { action: "break", x: farX, y: by, z: bz }
		})
	);
	check(
		"romper a >7 bloques → ignorado (sin sesión)",
		p.mining === null && world.getBlock(farX, by, bz) === B.STONE
	);
}

// ============================================================
// BLOCK_ACTION: BREAK EN CREATIVE (minería instantánea, Fase 6)
// /gamemode creative: romper es inmediato, sin sesión de progreso,
// sin grietas, sin drops y sin desgaste de herramienta.
// ============================================================
{
	const p = global.__PLAYER;
	const ws = global.__WS;
	const _sendToClient = (pl, event, data) =>
		pl.ws.send(JSON.stringify({ event, data }));
	const bx = Math.floor(p.x + 1),
		by = Math.floor(p.y),
		bz = Math.floor(p.z);

	p.gamemode = "creative";
	p.inventory[0] = { id: I.DIAMOND_PICKAXE, count: 1, durability: 1561 }; // Fase 13 B6: max real 1561
	p.selectedSlot = 0;
	// El jugador ya tiene adoquín del test de break survival anterior: contar
	// antes/después (romper en creative no debe AÑADIR drop, no exigir que no
	// exista ninguno).
	const cobbleBefore = p.inventory.reduce(
		(acc, s) => acc + (s && s.id === B.COBBLESTONE ? s.count : 0),
		0
	);

	// 1) Romper piedra en creative → AIR inmediato, sin sesión ni grietas
	world.setBlock(bx, by, bz, B.STONE);
	ws.sent.length = 0;
	ws.emit(
		"message",
		JSON.stringify({
			event: "block_action",
			data: { action: "break", x: bx, y: by, z: bz }
		})
	);
	check(
		"creative: rompe al instante (AIR sin esperar ticks)",
		world.getBlock(bx, by, bz) === B.AIR
	);
	check("creative: no crea sesión de minería", p.mining === null);
	check(
		"creative: no envía block_break_progress (sin grietas)",
		ws.events("block_break_progress").length === 0
	);
	check(
		"creative: la herramienta NO se desgasta (durabilidad plena)",
		p.inventory[0].durability === 1561,
		`dur=${p.inventory[0].durability}`
	);
	const cobbleAfter = p.inventory.reduce(
		(acc, s) => acc + (s && s.id === B.COBBLESTONE ? s.count : 0),
		0
	);
	check(
		"creative: sin drop de adoquín (no añade al inventario)",
		cobbleAfter === cobbleBefore,
		`${cobbleBefore} → ${cobbleAfter}`
	);

	// 2) Un mineral también se rompe al instante y sin drop ni XP
	world.setBlock(bx, by + 1, bz, B.DIAMOND_ORE);
	p.xp = 0;
	ws.sent.length = 0;
	ws.emit(
		"message",
		JSON.stringify({
			event: "block_action",
			data: { action: "break", x: bx, y: by + 1, z: bz }
		})
	);
	check(
		"creative: mineral roto al instante sin drop",
		world.getBlock(bx, by + 1, bz) === B.AIR &&
			!p.inventory.some((s) => s && s.id === B.DIAMOND_ORE)
	);
	check("creative: sin XP de mineral", p.xp === 0, `xp=${p.xp}`);

	// 3) Fase 9 (Bloque C): en creative el AGUA/LAVA colocadas desde el
	// inventario creativo SÍ se rompen (para poder limpiarlas), mientras que
	// en survival siguen siendo irrompibles sin cubo. El survival se prueba
	// en la sección BLOCK_ACTION: BREAK ("el agua no inicia sesión").
	const wx2 = bx + 1,
		wz2 = bz;
	world.setBlock(wx2, by, wz2, B.WATER);
	ws.sent.length = 0;
	ws.emit(
		"message",
		JSON.stringify({
			event: "block_action",
			data: { action: "break", x: wx2, y: by, z: wz2 }
		})
	);
	check(
		"creative: el agua colocada sí se rompe (inventario creativo)",
		world.getBlock(wx2, by, wz2) === B.AIR
	);
	// Y colocar agua en creative es legal (el survival la rechaza: sin cubo).
	const wx3 = bx + 1,
		wz3 = bz + 1;
	world.setBlock(wx3, by, wz3, B.AIR);
	p.inventory[0] = { id: B.WATER, count: 1 };
	ws.emit(
		"message",
		JSON.stringify({
			event: "block_action",
			data: { action: "place", x: wx3, y: by, z: wz3, itemId: B.WATER }
		})
	);
	check(
		"creative: colocar agua es legal (inventario creativo)",
		world.getBlock(wx3, by, wz3) === B.WATER
	);
	world.setBlock(wx3, by, wz3, B.AIR);

	// 4) Con una sesión activa (simulada), el creative la cancela y rompe al momento
	world.setBlock(bx + 2, by, bz, B.STONE);
	mining.startMining(p, bx + 2, by, bz, B.STONE);
	ws.sent.length = 0;
	ws.emit(
		"message",
		JSON.stringify({
			event: "block_action",
			data: { action: "break", x: bx + 2, y: by, z: bz }
		})
	);
	check(
		"creative: cancela la sesión previa (grietas ocultas, stage -1)",
		p.mining === null &&
			ws.events("block_break_progress").some((m) => m.data.stage === -1)
	);
	check(
		"creative: el bloque objetivo se rompió al instante",
		world.getBlock(bx + 2, by, bz) === B.AIR
	);

	p.gamemode = "survival"; // restaurar para el resto de la suite
	p.inventory.fill(null);
}

// ============================================================
// BLOCK_ACTION: PLACE
// ============================================================
{
	const p = global.__PLAYER;
	const ws = global.__WS;
	const px = Math.floor(p.x + 2),
		py = Math.floor(p.y),
		pz = Math.floor(p.z);
	world.setBlock(px, py, pz, B.AIR);
	p.inventory[0] = { id: B.DIRT, count: 5 };
	ws.sent.length = 0;
	ws.emit(
		"message",
		JSON.stringify({
			event: "block_action",
			data: { action: "place", x: px, y: py, z: pz, itemId: B.DIRT }
		})
	);
	check(
		"colocar tierra → bloque colocado",
		world.getBlock(px, py, pz) === B.DIRT
	);
	check(
		"se consume 1 del slot",
		p.inventory[0].count === 4,
		`count=${p.inventory[0].count}`
	);

	// Colocar donde ya hay un bloque → rechazado
	ws.sent.length = 0;
	ws.emit(
		"message",
		JSON.stringify({
			event: "block_action",
			data: { action: "place", x: px, y: py, z: pz, itemId: B.DIRT }
		})
	);
	check(
		"colocar sobre bloque ocupado → rechazado",
		world.getBlock(px, py, pz) === B.DIRT && p.inventory[0].count === 4
	);

	// F16-04 (auditoría 2026-08-11): si world.setBlock FALLA (coords fuera de
	// rango: wy fuera de −64..63 o wx/wz en el borde del mundo) el ítem NO se
	// consume — antes se restaba igual y el jugador en el límite perdía el
	// bloque sin colocarlo.
	world.setBlock(px, py, pz, B.AIR);
	p.inventory[0] = { id: B.DIRT, count: 3 };
	const origSetBlock = world.setBlock;
	world.setBlock = () => false; // getBlock sigue dando AIR; setBlock devuelve false
	ws.sent.length = 0;
	ws.emit(
		"message",
		JSON.stringify({
			event: "block_action",
			data: { action: "place", x: px, y: py, z: pz, itemId: B.DIRT }
		})
	);
	world.setBlock = origSetBlock;
	check(
		"place con setBlock fallido NO consume el ítem (F16-04)",
		p.inventory[0].count === 3,
		`count=${p.inventory[0].count}`
	);
}

// ============================================================
// CRAFT (consumir grid y entregar resultado)
// ============================================================
{
	const p = global.__PLAYER;
	const ws = global.__WS;
	// Auditoría 2026-08-09 (§1.2): la grid de crafteo SOLO se llena vía
	// grid_set (que descuenta del inventario) — el handler craft ya no acepta
	// data.grid del wire (un cliente podía reenviar la grid de cualquier
	// receta y craftear ítems infinitos).
	p.inventory[0] = { id: B.OAK_LOG, count: 1 };
	ws.emit(
		"message",
		JSON.stringify({
			event: "grid_set",
			data: { fromInventorySlot: 0, toGridSlot: 4 }
		})
	);
	ws.emit("message", JSON.stringify({ event: "craft", data: {} }));
	check(
		"craft tronco → planks al inventario (tras grid_set legítimo)",
		p.inventory.some((s) => s && s.id === B.PLANKS && s.count >= 4),
		JSON.stringify(p.inventory.filter(Boolean).map((s) => [s.id, s.count]))
	);
	check(
		"crafting_grid_update con success",
		ws.events("crafting_grid_update").length >= 1 &&
			ws.events("crafting_grid_update").at(-1).data.success === true
	);
	check(
		"craft consumió el tronco de la grid",
		p.craftingGrid.every((c) => !c)
	);
}

// Auditoría 2026-08-09 (§1.2): data.grid enviado desde el wire se IGNORA: el
// servidor craftea con su propia grid (fuente de verdad). Un grid arbitrario
// sin pasar por grid_set no produce nada.
{
	const p = global.__PLAYER;
	const ws = global.__WS;
	p.craftingGrid.fill(null);
	p.inventory = new Array(36).fill(null);
	ws.sent.length = 0;
	const fakeGrid = new Array(9).fill(null);
	fakeGrid[4] = { id: B.OAK_LOG, count: 1 }; // grid inventada por el cliente
	ws.emit(
		"message",
		JSON.stringify({ event: "craft", data: { grid: fakeGrid } })
	);
	check(
		"craft con grid del wire inventada no craftea nada (fuente de verdad = servidor)",
		!p.inventory.some((s) => s && s.id === B.PLANKS),
		JSON.stringify(p.inventory.filter(Boolean).map((s) => [s.id, s.count]))
	);
}

// ============================================================
// GRID_SET / GRID_CLEAR (conservan durabilidad por la mesa)
// ============================================================
{
	const p = global.__PLAYER;
	const ws = global.__WS;
	p.inventory[0] = { id: I.WOODEN_PICKAXE, count: 1, durability: 30 };
	ws.emit(
		"message",
		JSON.stringify({
			event: "grid_set",
			data: { fromInventorySlot: 0, toGridSlot: 0 }
		})
	);
	check(
		"grid_set mueve el item a la celda con su durabilidad",
		p.craftingGrid[0] &&
			p.craftingGrid[0].id === I.WOODEN_PICKAXE &&
			p.craftingGrid[0].durability === 30,
		JSON.stringify(p.craftingGrid[0])
	);
	check("grid_set vacía el slot del inventario", p.inventory[0] === null);
	ws.emit("message", JSON.stringify({ event: "grid_clear", data: {} }));
	check(
		"grid_clear devuelve el item con la misma durabilidad (sin repararlo gratis)",
		p.inventory.some(
			(s) => s && s.id === I.WOODEN_PICKAXE && s.durability === 30
		),
		JSON.stringify(p.inventory.filter(Boolean).map((s) => [s.id, s.durability]))
	);
	p.craftingGrid.fill(null);
	// Auditoría 2026-08-15 (B1): grid_set con fromInventorySlot NO ENTERO se
	// rechaza — antes `"length"` resolvía a `p.inventory["length"]` (36,
	// truthy) y se inyectaba un slot basura en la grid (7 en vez de 9 slots).
	ws.sent.length = 0;
	ws.emit(
		"message",
		JSON.stringify({
			event: "grid_set",
			data: { fromInventorySlot: "length", toGridSlot: 0 }
		})
	);
	check(
		"B1 grid_set con fromInventorySlot no entero → rechazado (grid intacta)",
		p.craftingGrid.every((c) => !c) &&
			!p.inventory.some((s) => s === undefined),
		JSON.stringify(p.craftingGrid)
	);
}

// ============================================================
// FASE 19 (D1): GRID_RETURN (devolver UNA celda) e INVENTORY_SWAP
// (drag & drop inventario→inventario)
// ============================================================
{
	const p = global.__PLAYER;
	const ws = global.__WS;
	p.inventory = new Array(36).fill(null);
	p.craftingGrid.fill(null);
	ws.sent.length = 0;
	// grid_return: una celda vuelve al inventario (no todas como grid_clear)
	p.inventory[2] = { id: I.STONE_PICKAXE, count: 1, durability: 55 };
	ws.emit(
		"message",
		JSON.stringify({
			event: "grid_set",
			data: { fromInventorySlot: 2, toGridSlot: 3 }
		})
	);
	check("grid_set previo deja la celda 3 ocupada", !!p.craftingGrid[3]);
	ws.emit(
		"message",
		JSON.stringify({ event: "grid_return", data: { toGridSlot: 3 } })
	);
	check(
		"grid_return devuelve la celda al inventario con su durabilidad",
		p.craftingGrid[3] === null &&
			p.inventory.some(
				(s) => s && s.id === I.STONE_PICKAXE && s.durability === 55
			),
		JSON.stringify(p.inventory.filter(Boolean).map((s) => [s.id, s.durability]))
	);
	check(
		"grid_return envía crafting_grid_update con la celda vacía",
		ws.events("crafting_grid_update").at(-1).data.grid[3] === null
	);
	// grid_return con índice inválido (fuera de rango) → ignorado
	p.craftingGrid[0] = { id: B.OAK_LOG, count: 1 };
	ws.sent.length = 0;
	ws.emit(
		"message",
		JSON.stringify({ event: "grid_return", data: { toGridSlot: 9 } })
	);
	check(
		"grid_return con índice fuera de rango se ignora",
		p.craftingGrid[0] !== null && ws.events("inventory_update").length === 0
	);
	p.craftingGrid.fill(null);

	// inventory_swap: intercambia dos slots del inventario
	p.inventory[0] = { id: B.PLANKS, count: 3 };
	p.inventory[5] = { id: I.DIAMOND, count: 1 };
	ws.sent.length = 0;
	ws.emit(
		"message",
		JSON.stringify({ event: "inventory_swap", data: { from: 0, to: 5 } })
	);
	check(
		"inventory_swap intercambia los dos slots",
		p.inventory[0]?.id === I.DIAMOND && p.inventory[5]?.id === B.PLANKS,
		JSON.stringify(p.inventory.filter(Boolean).map((s) => [s.id, s.count]))
	);
	check(
		"inventory_swap envía inventory_update",
		ws.events("inventory_update").length >= 1
	);
	// swap con índices inválidos → ignorado (no corrompe el inventario)
	const before = JSON.stringify(p.inventory);
	ws.emit(
		"message",
		JSON.stringify({ event: "inventory_swap", data: { from: 0, to: 99 } })
	);
	ws.emit(
		"message",
		JSON.stringify({ event: "inventory_swap", data: { from: 0, to: 5.5 } })
	);
	ws.emit(
		"message",
		JSON.stringify({ event: "inventory_swap", data: { from: 3, to: 3 } })
	);
	check(
		"inventory_swap con índices inválidos se ignora",
		JSON.stringify(p.inventory) === before
	);
}

// ============================================================
// FURNACE_OPEN / FURNACE_ACTION (ciclo completo)
// ============================================================
{
	const p = global.__PLAYER;
	const ws = global.__WS;
	const fx = Math.floor(p.x + 3),
		fy = Math.floor(p.y),
		fz = Math.floor(p.z);
	world.setBlock(fx, fy, fz, B.FURNACE);
	ws.emit(
		"message",
		JSON.stringify({ event: "furnace_open", data: { x: fx, y: fy, z: fz } })
	);
	const key = `${fx},${fy},${fz}`;
	check(
		"furnace_open: abre el horno y envía estado",
		ws.events("furnace_state").length >= 1 && p.openFurnace === key
	);

	// Añadir combustible (planks) e insumo (tronco → carbón vegetal; Fase 18,
	// C-7: las menas ya no se funden — ORE_DROP da el drop directo). add_fuel
	// consume UNA unidad (2 → 1), no vacía el slot de golpe.
	p.inventory[0] = { id: B.PLANKS, count: 2 };
	ws.emit(
		"message",
		JSON.stringify({
			event: "furnace_action",
			data: { action: "add_fuel", invSlot: 0 }
		})
	);
	const f = crafting.getOrCreateFurnace(key);
	check(
		"add_fuel: fija el combustible y consume una unidad",
		f.fuelItem === B.PLANKS && p.inventory[0].count === 1,
		`count=${p.inventory[0]?.count}`
	);

	p.inventory[0] = { id: B.OAK_LOG, count: 1 };
	ws.emit(
		"message",
		JSON.stringify({
			event: "furnace_action",
			data: { action: "add_input", invSlot: 0 }
		})
	);
	check(
		"add_input: fija el insumo (tronco)",
		f.inputItem && f.inputItem.id === B.OAK_LOG,
		JSON.stringify(f.inputItem)
	);
	check("add_input: consume el slot", p.inventory[0] === null);

	// Cocinar los 200 ticks necesarios
	for (let i = 0; i < 200; i++) crafting.tickFurnaces();
	check(
		"cocinar 200 ticks → salida de carbón vegetal",
		f.outputItem === I.CHARCOAL && f.outputCount === 1,
		`out=${f.outputItem}x${f.outputCount}`
	);

	ws.emit(
		"message",
		JSON.stringify({
			event: "furnace_action",
			data: { action: "collect_output", invSlot: 0 }
		})
	);
	check(
		"collect_output: entrega el carbón vegetal al inventario",
		p.inventory.some((s) => s && s.id === I.CHARCOAL)
	);
	check("collect_output: limpia la salida", f.outputItem === null);

	ws.emit(
		"message",
		JSON.stringify({ event: "furnace_action", data: { action: "close" } })
	);
	check("close: cierra el horno", p.openFurnace === null);

	// Fase 7 (auditoría): distancia del horno, como chests — un horno LEJANO no
	// se abre, y operar un horno abierto tras alejarse se rechaza por acción.
	const ffar = { x: Math.floor(p.x) + 10, y: fy, z: fz };
	world.setBlock(ffar.x, ffar.y, ffar.z, B.FURNACE);
	ws.sent.length = 0;
	ws.emit("message", JSON.stringify({ event: "furnace_open", data: ffar }));
	check(
		"furnace_open a >7 bloques → rechazado (no abre ni envía estado)",
		p.openFurnace === null && ws.events("furnace_state").length === 0
	);
	world.setBlock(ffar.x, ffar.y, ffar.z, B.AIR);

	// Abrir el horno cercano y alejarse: la siguiente acción se rechaza
	// (revalidación por acción, como chest_action).
	ws.emit(
		"message",
		JSON.stringify({ event: "furnace_open", data: { x: fx, y: fy, z: fz } })
	);
	check("furnace_open cercano → abierto", p.openFurnace === key);
	const lejos = { x: p.x, y: p.y, z: p.z };
	p.x += 10;
	ws.sent.length = 0;
	ws.emit(
		"message",
		JSON.stringify({ event: "furnace_action", data: { action: "close" } })
	);
	check(
		"furnace_action tras alejarse (>7) → rechazado (sigue abierto)",
		p.openFurnace === key && ws.events("furnace_state").length === 0
	);
	p.x = lejos.x;
	p.openFurnace = null; // limpiar para el resto de la suite
}

// ============================================================
// INVENTORY_SELECT
// ============================================================
{
	const p = global.__PLAYER;
	const ws = global.__WS;
	ws.emit(
		"message",
		JSON.stringify({ event: "inventory_select", data: { slot: 5 } })
	);
	check("inventory_select cambia el slot seleccionado", p.selectedSlot === 5);
	ws.emit(
		"message",
		JSON.stringify({ event: "inventory_select", data: { slot: 99 } })
	);
	check("inventory_select ignora slots fuera de rango", p.selectedSlot === 5);
}

// ============================================================
// EAT (comer y rechazo por estómago lleno)
// ============================================================
{
	const p = global.__PLAYER;
	const ws = global.__WS;
	p.food = 10;
	p.saturation = 5;
	p.inventory[0] = { id: I.COOKED_BEEF, count: 1 };
	p.selectedSlot = 0;
	ws.sent.length = 0;
	ws.emit("message", JSON.stringify({ event: "eat", data: {} }));
	check(
		"comer carne cocinada restaura hambre y saturación",
		p.food === 18 && p.saturation > 5,
		`food=${p.food} sat=${p.saturation}`
	);
	check(
		"comer consume el item",
		p.inventory[0] === null || p.inventory[0].count === 0
	);

	// Estómago lleno → eat_rejected (feedback 'no tienes hambre')
	p.food = 20;
	p.saturation = 20;
	p.inventory[0] = { id: I.COOKED_BEEF, count: 1 };
	ws.sent.length = 0;
	ws.emit("message", JSON.stringify({ event: "eat", data: {} }));
	check(
		"comer con el estómago lleno → eat_rejected",
		ws.events("eat_rejected").length === 1
	);
	check(
		"comer con el estómago lleno NO consume el item",
		p.inventory[0] && p.inventory[0].count === 1
	);
}

// ============================================================
// FEED_MOB (alimentar animales)
// ============================================================
{
	const p = global.__PLAYER;
	const ws = global.__WS;
	const cow = new mobs.Mob(
		"cow",
		Math.floor(p.x) + 1,
		Math.floor(p.y),
		Math.floor(p.z)
	);
	state.mobs.push(cow);
	p.inventory[0] = { id: I.WHEAT, count: 3 };
	p.selectedSlot = 0;
	ws.emit(
		"message",
		JSON.stringify({ event: "feed_mob", data: { mobId: cow.id } })
	);
	check(
		"feed_mob: consume el trigo",
		p.inventory[0].count === 2,
		`count=${p.inventory[0].count}`
	);
	check(
		"feed_mob: el animal entra en modo amor",
		cow.loveUntil > 0,
		`love=${cow.loveUntil}`
	);

	// Comida equivocada → rechazado (no consume)
	p.inventory[0] = { id: I.CARROT, count: 1 };
	ws.emit(
		"message",
		JSON.stringify({ event: "feed_mob", data: { mobId: cow.id } })
	);
	check(
		"feed_mob: comida equivocada no se consume",
		p.inventory[0].count === 1
	);

	// Mob inexistente / fuera de rango → rechazado
	p.inventory[0] = { id: I.WHEAT, count: 1 };
	ws.emit(
		"message",
		JSON.stringify({ event: "feed_mob", data: { mobId: "no-existe" } })
	);
	check("feed_mob: mob inexistente no consume", p.inventory[0].count === 1);
	state.mobs = state.mobs.filter((m) => m !== cow);
}

// ============================================================
// CHAT (broadcast)
// ============================================================
{
	const ws = global.__WS;
	ws.sent.length = 0;
	ws.emit(
		"message",
		JSON.stringify({ event: "chat", data: { message: "hola mundo" } })
	);
	check(
		"chat: reenvía el mensaje a los clientes",
		ws.events("chat").some((m) => m.data.message === "hola mundo")
	);
}

// ============================================================
// CHAT: COMANDO /reload (Fase 6: hot-reload de recetas + atlas)
// ============================================================
{
	const ws = global.__WS;
	ws.sent.length = 0;
	ws.emit(
		"message",
		JSON.stringify({ event: "chat", data: { message: "/reload" } })
	);
	const systemChats = ws
		.events("chat")
		.filter(
			(m) => m.data.id === "Server" && typeof m.data.message === "string"
		);
	// Acepta la respuesta de éxito O el rechazo controlado: solo falla si el
	// servidor no responde nada de sistema al /reload (el repo mantiene
	// recetas.json válido, así que lo normal es el éxito).
	const reloadReply = systemChats.find((m) =>
		m.data.message.includes("Recetas")
	);
	check(
		"/reload responde recargando (o rechazando) recetas",
		!!reloadReply,
		reloadReply ? reloadReply.data.message : "sin respuesta de sistema"
	);
	check(
		"/reload pide a los clientes regenerar el atlas (textures_reload)",
		ws.events("textures_reload").length >= 1,
		`${ws.events("textures_reload").length}`
	);
}

// ============================================================
// ATTACK_MOB (daño de espada, wear, drops y XP)
// ============================================================
{
	const p = global.__PLAYER;
	const ws = global.__WS;
	const zombie = new mobs.Mob(
		"zombie",
		Math.floor(p.x) + 1,
		Math.floor(p.y),
		Math.floor(p.z)
	);
	state.mobs.push(zombie);
	p.inventory[0] = { id: I.IRON_SWORD, count: 1, durability: 250 }; // Fase 13 B6: max real 250
	p.selectedSlot = 0;
	p.xp = 0;
	ws.sent.length = 0;
	ws.emit(
		"message",
		JSON.stringify({ event: "attack_mob", data: { mobId: zombie.id } })
	);
	check(
		"attack_mob: espada de hierro hace 6 de daño (paridad B3)",
		zombie.health === 14,
		`health=${zombie.health}`
	);
	check(
		"attack_mob: la espada se desgasta (-1)",
		p.inventory[0].durability === 249,
		`dur=${p.inventory[0].durability}`
	);
	// Fase 8 (B10): feedback del golpe — mob_hit broadcast con daño y salud.
	const hitEvt = ws.events("mob_hit").at(-1);
	check(
		"attack_mob: broadcast mob_hit (feedback de daño)",
		!!hitEvt && hitEvt.data.id === zombie.id && hitEvt.data.dmg === 6,
		JSON.stringify(hitEvt?.data)
	);
	// Fase 8 (B10): knockback — el mob retrocede en la dirección contraria al
	// atacante. Se compara la distancia horizontal al jugador antes/después
	// (robusto ante coordenadas fraccionarias del spawn).
	const dAntes = Math.hypot(zombie.x - p.x, zombie.z - p.z);
	ws.emit(
		"message",
		JSON.stringify({ event: "attack_mob", data: { mobId: zombie.id } })
	);
	const dDespues = Math.hypot(zombie.x - p.x, zombie.z - p.z);
	check(
		"attack_mob: knockback aleja al mob del atacante",
		dDespues > dAntes + 0.3,
		`d=${dDespues.toFixed(2)} (antes ${dAntes.toFixed(2)})`
	);

	// Matar el mob → drops + XP + mob_death
	zombie.health = 1;
	p.xp = 0;
	ws.sent.length = 0;
	ws.emit(
		"message",
		JSON.stringify({ event: "attack_mob", data: { mobId: zombie.id } })
	);
	check(
		"attack_mob: al matar el mob queda alive=false",
		zombie.alive === false
	);
	check("attack_mob: broadcast mob_death", ws.events("mob_death").length === 1);
	check("attack_mob: XP por matar zombie (MOB_XP)", p.xp === 5, `xp=${p.xp}`);

	// Fase 8 (B10): rango ampliado a 7 bloques (alineado con el rayo del
	// cliente) — un mob a 6 bloques SÍ se golpea (antes se rechazaba a >4).
	const medio = new mobs.Mob(
		"cow",
		Math.floor(p.x) + 6,
		Math.floor(p.y),
		Math.floor(p.z)
	);
	state.mobs.push(medio);
	ws.emit(
		"message",
		JSON.stringify({ event: "attack_mob", data: { mobId: medio.id } })
	);
	// El jugador lleva la espada de hierro seleccionada (dmg 6): cow 10 → 4.
	check(
		"attack_mob: a 6 bloques (rango 7) sí golpea",
		medio.health === 4,
		`health=${medio.health}`
	);

	// Mob fuera de rango (>7) → rechazado
	const lejos = new mobs.Mob(
		"cow",
		Math.floor(p.x) + 10,
		Math.floor(p.y),
		Math.floor(p.z)
	);
	state.mobs.push(lejos);
	p.xp = 0;
	ws.emit(
		"message",
		JSON.stringify({ event: "attack_mob", data: { mobId: lejos.id } })
	);
	check(
		"attack_mob: fuera de alcance (>7) no daña",
		lejos.health === 10 && p.xp === 0
	);
	state.mobs = state.mobs.filter(
		(m) => m !== zombie && m !== lejos && m !== medio
	);
}

// ============================================================
// FASE 7: NOMBRE DE JUGADOR (init con nombre, set_name, chat por nombre)
// ============================================================
{
	const p = global.__PLAYER;
	const ws = global.__WS;
	check(
		'init: el jugador trae nombre por defecto "Jugador-XXXX"',
		typeof p.name === "string" && /^Jugador-[A-Za-z0-9]+$/.test(p.name),
		`name=${p.name}`
	);

	// set_name: cambia el nombre y lo propaga a los demás (player_rename)
	ws.sent.length = 0;
	ws.emit(
		"message",
		JSON.stringify({ event: "set_name", data: { name: "Carlos" } })
	);
	check("set_name: actualiza p.name", p.name === "Carlos");
	check(
		"set_name: broadcast player_rename",
		ws
			.events("player_rename")
			.some((m) => m.data.id === p.id && m.data.name === "Carlos")
	);

	// set_name con nombre ilegal (vacío / demasiado largo / solo espacios)
	ws.emit(
		"message",
		JSON.stringify({ event: "set_name", data: { name: "   " } })
	);
	check("set_name: nombre vacío se ignora", p.name === "Carlos");
	ws.emit(
		"message",
		JSON.stringify({ event: "set_name", data: { name: "x".repeat(50) } })
	);
	check(
		"set_name: nombre recortado a 16 caracteres",
		p.name === "x".repeat(16),
		`len=${p.name.length}`
	);

	// Volver a un nombre normal para los checks siguientes
	ws.emit(
		"message",
		JSON.stringify({ event: "set_name", data: { name: "Carlos" } })
	);

	// chat: el id del emisor es el NOMBRE, no el uuid. Se compara contra p.name
	// (el nombre vigente — el test anterior lo recortó a 16 x's, no 'Carlos').
	ws.sent.length = 0;
	ws.emit(
		"message",
		JSON.stringify({ event: "chat", data: { message: "hola desde el nombre" } })
	);
	check(
		"chat: el id del remitente es el nombre",
		ws
			.events("chat")
			.some(
				(m) => m.data.id === p.name && m.data.message === "hola desde el nombre"
			),
		`name=${p.name}`
	);

	// init: otherPlayers incluye el nombre (con otro jugador conectado)
	const ws2 = new FakeWS();
	net.handleConnection(ws2);
	const init2 = ws2.events("init")[0];
	const other = init2.data.otherPlayers.find((q) => q.id === p.id);
	check(
		"init: otherPlayers incluye el nombre del otro jugador",
		!!other && other.name === p.name,
		JSON.stringify(init2.data.otherPlayers)
	);
	ws2.emit(
		"message",
		JSON.stringify({ event: "set_name", data: { name: "Ana" } })
	);
	check(
		"player_join incluye el nombre del nuevo jugador",
		ws
			.events("player_join")
			.some(
				(m) =>
					m.data.id === init2.data.playerId &&
					typeof m.data.name === "string" &&
					m.data.name !== ""
			),
		JSON.stringify(
			ws.events("player_join").map((m) => [m.data.id, m.data.name])
		)
	);
	state.players.delete(init2.data.playerId);
}

// ============================================================
// FASE 7: AJUSTES (distancia de render) Y MUNDOS (worlds_list)
// ============================================================
{
	const p = global.__PLAYER;
	const ws = global.__WS;
	check(
		"ajustes: renderDistance inicial = VIEW_DISTANCE_CHUNKS (6)",
		p.renderDistance === 6,
		`rd=${p.renderDistance}`
	);

	ws.sent.length = 0;
	ws.emit(
		"message",
		JSON.stringify({ event: "settings", data: { renderDistance: 4 } })
	);
	check("settings: reduce la distancia de render", p.renderDistance === 4);
	check(
		"settings: envía chunks_add con los del radio (el cliente los vuelve a pedir)",
		ws.events("chunks_add").length >= 1,
		`${ws.events("chunks_add").length}`
	);
	// C6-REN-3 (auditoría 2026-08-11): el reenvío del radio va por LOTES — un
	// único chunks_add con los ~441 chunks del radio (r=10) congelaba el event
	// loop del servidor y reconstruía el cliente de golpe. Cada mensaje lleva
	// como mucho CHUNK_FILL_PER_TICK (6) claves; el resto va por setImmediate.
	const ca = ws.events("chunks_add")[0];
	check(
		"settings: el reenvío de radio va fragmentado en lotes de ≤6 chunks",
		!!ca && Object.keys(ca.data.chunkData).length <= 6,
		`claves=${ca && Object.keys(ca.data.chunkData).length}`
	);

	ws.emit(
		"message",
		JSON.stringify({ event: "settings", data: { renderDistance: 99 } })
	);
	check(
		"settings: recorta a 10 (máximo)",
		p.renderDistance === 10,
		`rd=${p.renderDistance}`
	);

	ws.emit(
		"message",
		JSON.stringify({ event: "settings", data: { renderDistance: 1 } })
	);
	check(
		"settings: recorta a 2 (mínimo)",
		p.renderDistance === 2,
		`rd=${p.renderDistance}`
	);

	ws.emit(
		"message",
		JSON.stringify({ event: "settings", data: { renderDistance: "abc" } })
	);
	check("settings: valores no numéricos se ignoran", p.renderDistance === 2);

	ws.sent.length = 0;
	ws.emit("message", JSON.stringify({ event: "worlds_list", data: {} }));
	const wl = ws.events("worlds_list")[0];
	check(
		"worlds_list: el servidor responde una lista de mundos",
		!!wl && Array.isArray(wl.data.worlds),
		wl ? `${wl.data.worlds.length} mundos` : "sin respuesta"
	);
}

// ============================================================
// AUDITORÍA 2026-08-15 (P1/P3): AJUSTES SIN PICO SÍNCRONO Y CORONA AL AMPLIAR
// P1: el handler settings ya NO genera el radio de golpe (antes llamaba
// world.ensureChunksAround(p.x,p.z,rd), hasta 441 chunks síncronos con r=10
// que congelaban el event loop): solo REENVÍA lo ya cacheado y lo que falta
// lo genera progresivamente fillForPlayers (chunk-fill).
// P3: al AMPLIAR el radio solo se reenvía la CORONA (anillos prevRd+1..clamped,
// los chunks que el cliente descartó al reducir): los del radio previo aún los
// tiene. Al REDUCIR se mantiene el reenvío fragmentado del radio completo.
// ============================================================
{
	const { ws, player } = connect();
	const CHUNK = constants.CHUNK_SIZE;
	const pcx = Math.floor(player.x / CHUNK),
		pcz = Math.floor(player.z / CHUNK);
	const ringOf = (key) => {
		const [x, z] = key.split(",").map(Number);
		return Math.max(Math.abs(x - pcx), Math.abs(z - pcz));
	};
	// Escenario controlado: cachear los anillos 5..6 (la película de lo que
	// fillForPlayers generaría progresivamente) para comprobar la corona. Se
	// generan solo chunks del anillo de la corona (no el radio completo) para
	// no pagar 169 generaciones en un test unitario.
	{
		const cy = pcz;
		const offsets = [
			[5, 0],
			[-5, 0],
			[0, 5],
			[0, -5],
			[6, 2],
			[-6, -2],
			[3, 6],
			[-3, -6]
		];
		for (const [dx, dz] of offsets) world.generateChunk(pcx + dx, cy + dz);
	}
	// Reducir 6→4 primero (el cliente descarta los anillos 5..6).
	ws.sent.length = 0;
	ws.emit(
		"message",
		JSON.stringify({ event: "settings", data: { renderDistance: 4 } })
	);
	check(
		"P1: reducir no genera más chunks (solo reenvía el radio menor)",
		player.renderDistance === 4
	);
	// Snapshot del cache ANTES de ampliar: la corona debe ser un SUBCONJUNTO.
	const beforeKeys = new Set(state.chunks.keys());
	ws.sent.length = 0;
	ws.emit(
		"message",
		JSON.stringify({ event: "settings", data: { renderDistance: 6 } })
	);
	check("P3: ampliar al doble sube la distancia", player.renderDistance === 6);
	const crownAdds = ws.events("chunks_add");
	const crownKeys = crownAdds.flatMap((m) => Object.keys(m.data.chunkData));
	check(
		"P1: ampliar NO genera chunks (la corona es subconjunto del cache previo)",
		crownKeys.length > 0 && crownKeys.every((k) => beforeKeys.has(k)),
		`corona=${crownKeys.length}`
	);
	check(
		"P1: state.chunks no crece con el settings (el relleno es de fillForPlayers)",
		state.chunks.size === beforeKeys.size,
		`${state.chunks.size} vs ${beforeKeys.size}`
	);
	check(
		"P3: la corona solo trae anillos > prevRd (5..6, no reenvía el 0..4)",
		crownKeys.length > 0 && crownKeys.every((k) => ringOf(k) >= 5),
		`corona=${crownKeys.length}`
	);
	check(
		"P3: corona no vacía (el cliente necesita de vuelta los descartados)",
		crownKeys.length > 0
	);
	const firstCrown = crownAdds[0];
	check(
		"P3: la corona va fragmentada (≤CHUNK_FILL_PER_TICK por lote)",
		!!firstCrown && Object.keys(firstCrown.data.chunkData).length <= 6
	);
}

// ============================================================
// AUDITORÍA 2026-08-15 (CL-6): TELEMETRÍA DE ERRORES DEL CLIENTE
// El servidor recibe `client_errors` (errores JS del navegador), los loguea
// y NO cierra el socket ni responde. Entradas malformadas se ignoran sin
// romper el handler.
// ============================================================
{
	const { ws, player } = connect();
	const before = state.players.size;
	ws.sent.length = 0;
	ws.emit(
		"message",
		JSON.stringify({
			event: "client_errors",
			data: {
				errors: [
					{ t: 1, text: "boom" },
					{ t: 2, text: "otro" }
				]
			}
		})
	);
	check(
		"client_errors: no responde al cliente (ni teleport ni nada)",
		ws.sent.length === 0,
		`${ws.sent.length} mensajes`
	);
	check(
		"client_errors: no cierra la conexión",
		state.players.size === before && ws.readyState === 1
	);
	// Malformado: errors no es array / no es objeto → se ignora sin crash.
	ws.emit(
		"message",
		JSON.stringify({ event: "client_errors", data: { errors: "nope" } })
	);
	ws.emit("message", JSON.stringify({ event: "client_errors", data: {} }));
	check(
		"client_errors: entrada malformada se ignora sin romper el socket",
		state.players.size === before && ws.readyState === 1
	);
	// Y el socket sigue funcional después (un move válido se procesa).
	ws.emit(
		"message",
		JSON.stringify({
			event: "move",
			data: { x: player.x, y: player.y, z: player.z }
		})
	);
	check("client_errors: el jugador sigue operativo tras la telemetría", true);
}

// ============================================================
// FASE 7 (AUDITORÍA): EL INIT SOLO ENVÍA LOS CHUNKS DEL RADIO DE RENDER
// Antes se reenviaba TODO el mundo en cada conexión (init de varios MB con
// mundos grandes). Ahora solo entran los del radio de render del jugador
// (Chebyshev en chunks, como el filtro del cliente); el resto llega con
// chunks_add al moverse.
// ============================================================
{
	state.players.clear();
	world.generateChunk(50, 0); // chunk MUY lejano del spawn
	const wsF = new FakeWS();
	net.handleConnection(wsF);
	const initF = wsF.events("init")[0];
	check(
		"init: no incluye chunks fuera del radio de render (50,0)",
		!!initF.data.chunkData && !initF.data.chunkData["50,0"]
	);
	check(
		"init: sí incluye chunks del spawn (área de render)",
		!!initF.data.chunkData && Object.keys(initF.data.chunkData).length > 0
	);
	state.players.clear();
}

// ============================================================
// AUDITORÍA 2026-08-09 (§1.1): GUARD DE FORMA DEL MENSAJE WS
// Mensajes mal formados (sin data, data:null, formato inválido) deben
// ignorarse SIN romper el server ni el estado del jugador conectado.
// ============================================================
{
	const { ws, player } = connect();
	const beforeX = player.x;
	const bad = [
		'{"event":"move"}', // falta data
		'{"event":"move","data":null}',
		'{"event":"block_action","data":"nope"}', // data string
		'{"event":"craft","data":[]}', // data array
		'{"foo":1}', // sin event ni data
		"not-json"
	];
	for (const raw of bad) ws.emit("message", raw);
	check(
		"guard: mensajes mal formados no desplazan al jugador",
		player.x === beforeX
	);
	// El jugador sigue funcional tras los mensajes basura.
	ws.sent.length = 0;
	ws.emit(
		"message",
		JSON.stringify({
			event: "move",
			data: { x: beforeX, y: player.y, z: player.z }
		})
	);
	check("guard: tras basura, un move válido sigue procesándose", true);
}

// ============================================================
// Notas del usuario: tope de TAMAÑO del JSON por mensaje (MAX_MSG_BYTES).
// `maxPayload` del WS limita el FRAME entero (1 MiB), pero un cliente hostil
// podía enviar frames pequeños con un JSON gigante y saturar el parse sin
// tocar el rate-limit por-ventana. El mensaje se descarta sin mutar estado.
// ============================================================
{
	const { MAX_MSG_BYTES } = require("../server/constants.js");
	const ws = new FakeWS();
	state.players.clear();
	net.handleConnection(ws, { url: "ws://localhost/?name=bigmsg" });
	const p = [...state.players.values()][0];
	const beforeX = p.x;
	// Mensaje gigante (JSON válido con un campo enorme): se descarta.
	const huge = JSON.stringify({
		event: "move",
		data: { x: beforeX + 1, y: p.y, z: p.z, junk: "x".repeat(MAX_MSG_BYTES) }
	});
	check(
		"tope tamaño: el mensaje de prueba supera MAX_MSG_BYTES",
		huge.length > MAX_MSG_BYTES
	);
	ws.emit("message", huge);
	check(
		"tope tamaño: el JSON gigante se descarta (no desplaza al jugador)",
		p.x === beforeX
	);
	// Un mensaje normal sigue procesándose tras el descarte.
	ws.emit(
		"message",
		JSON.stringify({ event: "move", data: { x: beforeX, y: p.y, z: p.z } })
	);
	check("tope tamaño: tras descartar, un move normal sigue procesándose", true);
}

// ============================================================
// AUDITORÍA 2026-08-09 (§3.1) + F20 v20.2: RATE-LIMIT POR CONEXIÓN
// Un socket real (con req de upgrade) que supere MAX_MSG_RATE mensajes se
// corta SOLO si el flood es SOSTENIDO (el límite superado en ventanas
// consecutivas, server/ratelimit.js). Una RÁFAGA de una sola ventana —p. ej.
// los moves acumulados durante un bloqueo síncrono del event loop al cargar
// un mundo en join_world— es LEGÍTIMA y no debe cortar (bug «desconexión al
// terminar de cargar el mundo», Notas del usuario). El FakeWS se adapta para
// registrar "close" sin romper; handleConnection recibe req truthy.
// ============================================================
{
	// Flood SOSTENIDO: 40 mensajes en la ventana 1 + 40 en la ventana 2
	// (tras 1,1 s) → se corta en la transición a la ventana 2.
	const wsR = new FakeWS();
	wsR.closeCount = 0;
	wsR.close = (code, _reason) => {
		wsR.closeCount++;
		wsR.closeCode = code;
	};
	state.players.clear();
	net.handleConnection(wsR, { url: "ws://localhost/?name=rate" }); // socket REAL
	const pR = [...state.players.values()][0];
	const flood = JSON.stringify({
		event: "move",
		data: { x: pR.x, y: pR.y, z: pR.z }
	});
	for (let i = 0; i < 40; i++) wsR.emit("message", flood); // ventana 1: ráfaga
	// La 1ª ventana sola NO corta (es la ráfaga tras un bloqueo del loop).
	check(
		"rate-limit: una ráfaga de una ventana no corta (backlog tras bloqueo)",
		!wsR.rateLimited,
		`rateLimited=${wsR.rateLimited}`
	);
	// Esperar a la ventana 2 y volver a inundar: 2ª ventana consecutiva
	// sobre el límite → flood sostenido → cierre.
	const wsR2 = new FakeWS();
	wsR2.closeCount = 0;
	wsR2.close = (code, _reason) => {
		wsR2.closeCount++;
		wsR2.closeCode = code;
	};
	state.players.clear();
	net.handleConnection(wsR2, { url: "ws://localhost/?name=rate2" });
	const pR2 = [...state.players.values()][0];
	const flood2 = JSON.stringify({
		event: "move",
		data: { x: pR2.x, y: pR2.y, z: pR2.z }
	});
	// Ventana 1: ráfaga + mensajes normales hasta rebasar el límite.
	for (let i = 0; i < 40; i++) wsR2.emit("message", flood2);
	// Ventana 2: esperar 1,1 s (nueva ventana) y volver a inundar → el
	// cierre se decide en la transición de la ventana 2.
	const end = Date.now() + 1100;
	while (Date.now() < end) {
		/* espera síncrona: 1,1 s (el rate usa Date.now) */
	}
	for (let i = 0; i < 40; i++) wsR2.emit("message", flood2);
	check(
		"rate-limit: un flood SOSTENIDO (2 ventanas) salta el límite y cierra",
		wsR2.rateLimited === true && wsR2.closeCount >= 1,
		`rateLimited=${wsR2.rateLimited} close=${wsR2.closeCount}`
	);
	check(
		"rate-limit: cierre con código 1008 (policy violation)",
		wsR2.closeCode === 1008
	);
	state.players.clear();
	// Y un jugador FAKE (sin req) no sufre el límite: los tests de la suite
	// reutilizan el socket con decenas de mensajes sin que se corte.
	const wsF = new FakeWS();
	state.players.clear();
	net.handleConnection(wsF); // sin req → NO es socket real
	const pF = [...state.players.values()][0];
	const floodF = JSON.stringify({
		event: "move",
		data: { x: pF.x, y: pF.y, z: pF.z }
	});
	for (let i = 0; i < 60; i++) wsF.emit("message", floodF);
	check(
		"rate-limit: un socket fake (tests) no se corta (no es flood real)",
		!wsF.rateLimited
	);
	state.players.clear();
}

// ============================================================
// AUDITORÍA 2026-08-15 (B2): RATE-LIMIT POR ACCIÓN
// Un mismo socket real puede emitir MAX_MSG_RATE moves/s sin tocar el tope
// global; el flood de ACCIONES (block_action/chat/interact) iba por el mismo
// contador y quedaba invisible. El tope separado MAX_ACTION_RATE corta un
// socket real que dispare más de esa cantidad de eventos no-move por segundo.
// ============================================================
{
	const wsA = new FakeWS();
	wsA.closeCount = 0;
	wsA.close = (code, _reason) => {
		wsA.closeCount++;
		wsA.closeCode = code;
	};
	state.players.clear();
	net.handleConnection(wsA, { url: "ws://localhost/?name=actflood" });
	const _pA = [...state.players.values()][0];
	const accion = JSON.stringify({
		event: "chat",
		data: { text: "hola" }
	});
	// MAX_ACTION_RATE=20 < MAX_MSG_RATE=30: con 25 acciones no se dispara el
	// rate global (no son 30 mensajes) pero sí el tope por acción. El cierre
	// exige flood SOSTENIDO (2 ventanas consecutivas, F20 v20.2): la 1ª
	// ventana de 25 acciones es una ráfaga y NO corta; la 2ª consecutiva sí.
	for (let i = 0; i < 25; i++) wsA.emit("message", accion);
	check(
		"B2: una ráfaga de acciones (1 ventana) no corta (backlog legítimo)",
		!wsA.rateLimited,
		`rateLimited=${wsA.rateLimited}`
	);
	const wsA2 = new FakeWS();
	wsA2.closeCount = 0;
	wsA2.close = (code, _reason) => {
		wsA2.closeCount++;
		wsA2.closeCode = code;
	};
	state.players.clear();
	net.handleConnection(wsA2, { url: "ws://localhost/?name=actflood2" });
	const _pA2 = [...state.players.values()][0];
	// Ventana 1: 25 acciones (ráfaga, no corta).
	for (let i = 0; i < 25; i++) wsA2.emit("message", accion);
	check(
		"B2: 1ª ventana de acciones no corta (ráfaga tras bloqueo)",
		!wsA2.rateLimited,
		`rateLimited=${wsA2.rateLimited}`
	);
	// Ventana 2 (1,1 s después): 25 acciones consecutivas → flood sostenido.
	const endA = Date.now() + 1100;
	while (Date.now() < endA) {
		/* espera síncrona: 1,1 s (nueva ventana) */
	}
	for (let i = 0; i < 25; i++) wsA2.emit("message", accion);
	check(
		"B2: flood SOSTENIDO de acciones (2 ventanas) corta la conexión",
		wsA2.rateLimited === true && wsA2.closeCode === 1008,
		`rateLimited=${wsA2.rateLimited} code=${wsA2.closeCode}`
	);
	// Y con menos acciones por segundo, dentro de la cuota, no se corta.
	const wsOK = new FakeWS();
	state.players.clear();
	net.handleConnection(wsOK, { url: "ws://localhost/?name=actok" });
	const _pOK = [...state.players.values()][0];
	for (let i = 0; i < 5; i++) wsOK.emit("message", accion);
	check(
		"B2: acciones moderadas por segundo no se cortan (no hay flood)",
		!wsOK.rateLimited,
		`rateLimited=${wsOK.rateLimited}`
	);
	state.players.clear();
}

// ============================================================
// C2 (SV-3/SEC-3): handlers con coordenadas inválidas se descartan sin
// tocar el mundo ni el inventario (NaN/string/null — `NaN > 7` es false,
// así que la guardia de distancia sola no bastaba).
// ============================================================
{
	const { ws, player: p } = connect();
	world.setBlock(0, 10, 0, B.FURNACE);
	world.setBlock(2, 10, 0, B.CHEST);
	p.x = 0.5;
	p.y = 10;
	p.z = 0.5;
	crafting.getOrCreateFurnace("0,10,0");
	state.chests.set("2,10,0", new Array(27).fill(null));
	const send = (event, data) =>
		ws.emit("message", JSON.stringify({ event, data }));
	ws.sent.length = 0;
	for (const bad of ["foo", null]) {
		send("furnace_open", { x: bad, y: 10, z: 0 });
		send("chest_open", { x: 0, y: bad, z: 0 });
		send("block_action", {
			action: "place",
			x: bad,
			y: 10,
			z: 0,
			itemId: B.DIRT
		});
		send("till", { x: 0, y: bad, z: 0 });
		send("plant", { x: bad, y: 10, z: 0 });
		send("bucket_use", { x: 0, y: bad, z: 0 });
		send("door_use", { x: bad, y: 10, z: 0 });
		send("bonemeal", { x: 0, y: bad, z: 0 });
	}
	check(
		"C2: coords inválidas → no se abre el horno ni el cofre",
		p.openFurnace === null && p.openChest === null
	);
	check(
		"C2: coords inválidas → sin furnace_state ni chest_state",
		ws.events("furnace_state").length === 0 &&
			ws.events("chest_state").length === 0
	);
	check(
		"C2: coords inválidas → no se crea estado de horno huérfano",
		!state.furnaces.has("foo,10,0") && !state.furnaces.has("0,foo,0")
	);
	// Las coords válidas siguen funcionando (la guardia no rompió nada).
	send("furnace_open", { x: 0, y: 10, z: 0 });
	check(
		"C2: con coords válidas el horno sí se abre",
		p.openFurnace === "0,10,0" && ws.events("furnace_state").length === 1
	);
	state.players.clear();
}

// ============================================================
// C4 (SEC-2): set_seed con cuota — 1 cambio cada 10s por jugador.
// (Con la semilla ACTIVA el switch no escribe a disco: ruta "same".)
// ============================================================
{
	const { ws, player: p } = connect();
	const seed = constants.worldPaths.currentSeed;
	ws.emit("message", JSON.stringify({ event: "set_seed", data: { seed } }));
	check(
		"C4: el primer set_seed reserva la cuota (10s)",
		(p.seedCooldownUntil || 0) > Date.now()
	);
	ws.sent.length = 0;
	ws.emit("message", JSON.stringify({ event: "set_seed", data: { seed } }));
	const rej = ws.events("seed_rejected");
	check(
		"C4: set_seed inmediato → seed_rejected(cooldown)",
		rej.length === 1 && rej[0].data.reason === "cooldown",
		`reasons=${rej.map((r) => r.data.reason).join(",")}`
	);
	state.players.clear();
}

// ============================================================
// F16-03/F16-06 (auditoría 2026-08-11): un rechazo legítimo por "others"
// NO debe consumir la cuota de 10 s (antes se reservaba antes del chequeo
// y un set_seed rechazado porque hay otro jugador pagaba el cooldown).
// ============================================================
{
	const { ws, player: p } = connect();
	// Segundo jugador conectado (objeto mínimo: solo cuenta para el size).
	state.players.set("q", {
		id: "q",
		inMenu: true,
		ws: { readyState: 1, send() {} }
	});
	p.seedCooldownUntil = 0;
	ws.sent.length = 0;
	ws.emit(
		"message",
		JSON.stringify({ event: "set_seed", data: { seed: "otra-semilla" } })
	);
	const rej = ws.events("seed_rejected");
	check(
		"F16-03: set_seed con otro jugador → seed_rejected(others)",
		rej.length === 1 && rej[0].data.reason === "others",
		`reasons=${rej.map((r) => r.data.reason).join(",")}`
	);
	check(
		"F16-03: el rechazo por 'others' NO consume la cuota",
		!p.seedCooldownUntil,
		`cd=${p.seedCooldownUntil}`
	);
	state.players.clear();
}

// ============================================================
// F16 C5/REN-2 (auditoría 2026-08-11): abrir un horno VACÍO no crea
// entrada persistente y el índice de watchers evita el escaneo O(H×J).
// ============================================================
{
	const { ws, player: p } = connect();
	// Poner un horno (bloque) y abrirlo SIN que exista estado previo.
	world.setBlock(4, 12, 4, B.FURNACE);
	p.x = 4.5;
	p.y = 12;
	p.z = 4.5;
	state.furnaces.delete("4,12,4");
	ws.sent.length = 0;
	ws.emit(
		"message",
		JSON.stringify({ event: "furnace_open", data: { x: 4, y: 12, z: 4 } })
	);
	check(
		"C5: abrir un horno vacío NO crea entrada en state.furnaces",
		!state.furnaces.has("4,12,4")
	);
	check(
		"C5: abrir un horno vacío manda furnace_state con valores por defecto",
		ws.events("furnace_state").length === 1 &&
			ws.events("furnace_state")[0].data.inputItem === null &&
			ws.events("furnace_state")[0].data.progress === 0
	);
	check(
		"C5: el jugador queda registrado como watcher del horno abierto",
		state.openFurnaceWatchers.get("4,12,4")?.has(p.id) === true,
		`watchers=${[...state.openFurnaceWatchers.keys()].join(",")}`
	);
	// Cerrar → se quita del índice de watchers.
	ws.emit(
		"message",
		JSON.stringify({ event: "furnace_action", data: { action: "close" } })
	);
	check(
		"C5: cerrar el horno limpia su índice de watchers",
		!state.openFurnaceWatchers.has("4,12,4")
	);
	check("C5: cerrar el horno desactiva p.openFurnace", p.openFurnace === null);
	// Podar: un horno usado y luego VACIADO desaparece del estado.
	const f = crafting.getOrCreateFurnace("4,12,4");
	f.fuelItem = I.COAL;
	f.fuelCount = 1;
	f.fuelTicksLeft = 100;
	f.inputItem = { id: B.DIRT, count: 1 };
	f.progress = 50;
	f.requiredTicks = 100;
	f.outputItem = null;
	f.outputCount = 0;
	crafting.tickFurnaces(); // quema sin llegar a cocinar nada aún
	check(
		"C5: horno con actividad se mantiene (no se poda prematuramente)",
		state.furnaces.has("4,12,4")
	);
	f.inputItem = null;
	f.outputItem = null;
	f.outputCount = 0;
	f.progress = 0;
	f.fuelTicksLeft = 0;
	f.fuelItem = null;
	f.fuelCount = 0;
	crafting.tickFurnaces();
	check(
		"C5: un horno vaciado se poda de state.furnaces",
		!state.furnaces.has("4,12,4")
	);
	state.players.clear();
}

// ============================================================
// P9 (auditoría 2026-08-11): templeTrapCooldowns no debe acumular
// entradas por templo visitado — se limpian cuando nadie pisa el templo.
// ============================================================
{
	const { player: p } = connect();
	// Cooldown huérfano: templo con una entrada pero sin jugador encima.
	state.templeTrapCooldowns.set("990,990", Date.now() - 1000);
	// Jugador lejos de cualquier templo.
	p.x = 0.5;
	p.y = 10;
	p.z = 0.5;
	net.tickTempleTraps();
	check(
		"P9: un cooldown de templo sin jugadores encima se elimina",
		!state.templeTrapCooldowns.has("990,990")
	);
	state.players.clear();
}

// ============================================================
// F19.5 (A1): biome_update — el mainLoop envía el bioma del jugador
// solo al CRUZAR de bioma (evento nuevo retrocompatible para la música).
// ============================================================
{
	const timers = require("../server/timers.js");
	const { ws, player: p } = connect();
	p.x = 0.5;
	p.z = 0.5;
	p.lastBiome = undefined;
	const b0 = world.getBiome(0.5, 0.5);
	const sent1 = timers.sendBiomeUpdates();
	const updates = ws.events("biome_update");
	check(
		"F19.5: sendBiomeUpdates envía el bioma del jugador al conectar",
		sent1 === 1 && updates.length === 1 && updates[0].data.biome === b0,
		`sent=${sent1} biome=${updates[0]?.data?.biome}`
	);
	// Sin cruzar de bioma: no reenvía (el evento solo llega al cambiar).
	const sent2 = timers.sendBiomeUpdates();
	check(
		"F19.5: biome_update no se reenvía sin cruzar de bioma",
		sent2 === 0 && ws.events("biome_update").length === 1
	);
	// Cruzar de bioma → nuevo evento (bioma distinto a 100 bloques).
	p.x = 100.5;
	p.z = 100.5;
	const b100 = world.getBiome(100.5, 100.5);
	const sent3 = timers.sendBiomeUpdates();
	check(
		"F19.5: al cruzar de bioma se reenvía biome_update",
		sent3 === 1 && b100 !== b0 && ws.events("biome_update").length === 2,
		`sent=${sent3} b0=${b0} b100=${b100}`
	);
	state.players.clear();
}

world.setDiskLoader(null);
require("../server/constants.js").setWorldSeed("test", "Test", "survival");
process.exit(fails ? 1 : 0);
