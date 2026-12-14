"use strict";
const { Reporter } = require("./helpers.js");
const commands = require("../server/commands.js");
const { executeCommand } = commands;
const P = require("../server/state.js");
const world = require("../server/world.js");
const crafting = require("../server/crafting.js");
world.setDiskLoader(() => null);
crafting.loadRecipes();

const r = new Reporter();

function mkWs(){ return { readyState:1, sent:[], send(m){ this.sent.push(m); } }; }
function mkPlayer(overrides = {}) {
	return {
		id: "p1", name: "Tester", x: 0, y: 80, z: 0, yaw: 0, pitch: 0,
		health: 20, hunger: 20, saturation: 20, gamemode: "survival",
		isOp: false, inventory: Array(36).fill(null), hotbar: 0,
		armor: { head: null, chest: null, legs: null, feet: null },
		dead: false, world: "test", ws: mkWs(),
		...overrides,
	};
}

function ctxFor(p) {
	return {
		world,
		players: P.players,
		state: P,
		broadcast: () => {},
		broadcastPlayers: () => {},
		send: () => {},
		save: { saveWorld: () => {}, savePlayers: () => {} },
	};
}

// 1) no-op no puede usar /give
{
	const p = mkPlayer({ isOp: false, gamemode: "survival" });
	P.players.clear(); P.players.set(p.id, p);
	const before = JSON.stringify(p.inventory);
	executeCommand(p, "/give @s stone 1", ctxFor(p));
	r.check("/give rechazado para no-op (inventario sin cambio)", JSON.stringify(p.inventory) === before);
}

// 2) op puede usar /give (no crashea y el comando se acepta)
{
	const p = mkPlayer({ isOp: true, gamemode: "creative" });
	P.players.clear(); P.players.set(p.id, p);
	let ok = true;
	try { executeCommand(p, "/give @s stone 1", ctxFor(p)); } catch (_e) { ok = false; }
	r.check("/give ejecutado por op no crashea", ok);
}

// 3) /time set por no-op rechazado
{
	const p = mkPlayer({ isOp: false });
	P.players.clear(); P.players.set(p.id, p);
	const before = P.timeOfDay;
	executeCommand(p, "/time set day", ctxFor(p));
	r.check("/time set rechazado para no-op", P.timeOfDay === before);
}

// 4) /gamemode por no-op rechazado
{
	const p = mkPlayer({ isOp: false, gamemode: "survival" });
	P.players.clear(); P.players.set(p.id, p);
	executeCommand(p, "/gamemode creative", ctxFor(p));
	r.check("/gamemode rechazado para no-op", p.gamemode === "survival");
}

// 5) comando desconocido no crashea
{
	const p = mkPlayer({ isOp: false });
	P.players.clear(); P.players.set(p.id, p);
	let ok = true; try { executeCommand(p, "/noexiste foo", ctxFor(p)); } catch (_e) { ok = false; }
	r.check("comando desconocido no crashea", ok);
}

r.done();
