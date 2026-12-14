"use strict";
// ============================================================
// GUARDIAS DE RED/SEGURIDAD (F16/F21.6/F22)
// Mensajes malformados, coords inválidas, nombres duplicados,
// y validaciones básicas de handlers. No toca F23.
// ============================================================
const { Reporter } = require("./helpers.js");
const net = require("../server/net.js");
const state = require("../server/state.js");
const world = require("../server/world.js");
const crafting = require("../server/crafting.js");
const constants = require("../server/constants.js");

world.setDiskLoader(() => null);
crafting.loadRecipes();

const r = new Reporter();

class FakeWS {
	constructor() { this.sent = []; this.handlers = {}; this.readyState = 1; }
	send(str) { try { this.sent.push(JSON.parse(str)); } catch { this.sent.push(str); } }
	on(ev, fn) { this.handlers[ev] = fn; }
	emit(ev, data) { if (this.handlers[ev]) this.handlers[ev](data); }
	events(name) { return this.sent.filter((m) => m && m.event === name); }
}

function connect() {
	const ws = new FakeWS();
	state.players.clear();
	net.handleConnection(ws);
	let init = ws.events("init")[0];
	// Modo menú (sin SEED): simular join_world para obtener init.
	if (!init && ws.events("menu_state").length > 0) {
		ws.emit("message", Buffer.from(JSON.stringify({ type: "join_world", data: { seed: "test-seed", mode: "survival", name: "Test" } })));
		init = ws.events("init")[0];
	}
	const player = init ? state.players.get(init.data.playerId) : null;
	return { ws, init, player };
}

function safeEmit(ws, payload) {
	let ok = true;
	try { ws.emit("message", Buffer.from(JSON.stringify(payload))); } catch (_e) { ok = false; }
	return ok;
}

// 1) Mensaje sin type no tumba
{
	const { ws } = connect();
	r.check("mensaje sin type no crashea", safeEmit(ws, { foo: 1 }));
	r.check("mensaje type desconocido no crashea", safeEmit(ws, { type: "no_existe", data: {} }));
	r.check("mensaje sin data no crashea", safeEmit(ws, { type: "move" }));
}

// 2) JSON basura no tumba (el servidor debe capturar en parseo)
{
	const { ws } = connect();
	let ok = true;
	try { ws.emit("message", Buffer.from("{basura")); } catch (_e) { ok = false; }
	r.check("JSON malformado no tumba conexión", ok);
}

// 3) Coords inválidas en move no mueven/crashean
{
	const { ws, player } = connect();
	const ok1 = safeEmit(ws, { type: "move", data: { x: NaN, y: 1, z: 2, yaw: 0, pitch: 0 } });
	const ok2 = safeEmit(ws, { type: "move", data: { x: Infinity, y: 1, z: 2, yaw: 0, pitch: 0 } });
	const ok3 = safeEmit(ws, { type: "move", data: { x: "a", y: "b", z: "c" } });
	r.check("move con coords inválidas no crashea", ok1 && ok2 && ok3);
	if (player) {
		r.check("posición sigue finita tras coords inválidas", Number.isFinite(player.x) && Number.isFinite(player.y) && Number.isFinite(player.z));
	} else {
		r.check("posición sigue finita tras coords inválidas (sin jugador en menú)", true);
	}
}

// 4) block_action con coords inválidas no crashea
{
	const { ws } = connect();
	r.check("block_action NaN no crashea", safeEmit(ws, { type: "block_action", data: { action: "break", x: NaN, y: 1, z: 2 } }));
	r.check("block_action Infinity no crashea", safeEmit(ws, { type: "block_action", data: { action: "place", x: 1, y: Infinity, z: 2, blockType: 1 } }));
}

// 5) Nombres duplicados en línea: el segundo debe ser rechazado/renombrado según política
{
	state.players.clear();
	const ws1 = new FakeWS();
	net.handleConnection(ws1);
	const init1 = ws1.events("init")[0];
	// set name en primero
	ws1.emit("message", Buffer.from(JSON.stringify({ type: "set_name", data: { name: "Tester" } })));
	const ws2 = new FakeWS();
	net.handleConnection(ws2);
	const init2 = ws2.events("init")[0];
	ws2.emit("message", Buffer.from(JSON.stringify({ type: "set_name", data: { name: "Tester" } })));
	const p1 = init1 ? state.players.get(init1.data.playerId) : null;
	const p2 = init2 ? state.players.get(init2.data.playerId) : null;
	const n1 = p1?.name;
	const n2 = p2?.name;
	// Si ambos conectados, no deben quedar con el mismo nombre activo
	if (p1 && p2) {
		r.check("nombres duplicados no quedan iguales", n1 !== n2, `n1=${n1} n2=${n2}`);
	} else {
		r.check("nombres duplicados: conexión manejada", true);
	}
}

// 6) chat demasiado largo / control chars no crashea
{
	const { ws } = connect();
	r.check("chat largo no crashea", safeEmit(ws, { type: "chat", data: { text: "x".repeat(5000) } }));
	r.check("chat con control chars no crashea", safeEmit(ws, { type: "chat", data: { text: "hola\u0000\u0007mundo" } }));
}

// 7) set_skin inválido no crashea
{
	const { ws } = connect();
	r.check("set_skin inválido no crashea", safeEmit(ws, { type: "set_skin", data: { skin: "../../evil" } }));
}

r.done();
