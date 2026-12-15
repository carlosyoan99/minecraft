const { decodeWs } = require("./ws-decode.js");
"use strict";
// E2E de dimensiones (Fase 24): flujo completo por WebSocket:
//   1) Conectar, recibir init (overworld), obtener semilla.
//   2) /give obsidiana, construir un marco 4x5, que activa el PORTAL interior.
//   3) /tp sobre el portal, enviar enter_dimension, recibir init del Nether
//      (dimension === "nether") y comprobar que el spawn está escalado 8:1.
//   4) Volver a enviar enter_dimension desde el Nether y recibir init del
//      overworld.
//
// Requiere un servidor vivo: WS_URL (por defecto ws://localhost:3998).
const WebSocket = require("ws");
const path = require("node:path");
const URL = process.env.WS_URL || "ws://localhost:3998";

const results = [];
let finished = false;
const t0 = Date.now();
function check(name, ok, _info) {
	results.push({ name, ok });
	if (!ok && _info) console.error(`  info: ${_info}`);
}
function finish(exitCode) {
	if (finished) return;
	finished = true;
	clearTimeout(timer);
	if (results.length) {
		console.error(
			`E2E dimensiones: ${results.filter((r) => r.ok === false).length}/${results.length} checks FAIL`
		);
		for (const r of results) if (!r.ok) console.error(`  FAIL ${r.name}`);
	}
	const fails = results.filter((r) => r.ok === false).length;
	process.exit(exitCode !== undefined ? exitCode : fails ? 1 : 0);
}
const timer = setTimeout(() => {
	console.error(
		`⏰ TIMEOUT E2E dimensiones (${Math.round((Date.now() - t0) / 1000)}s)`
	);
	for (const r of results) console.error(`  ${r.ok ? "OK" : "FAIL"} ${r.name}`);
	finish(1);
}, 120000);

function send(event, data) {
	ws.send(JSON.stringify({ event, data }));
}
function waitEvent(name, ms) {
	return new Promise((resolve) => {
		const t = setTimeout(() => resolve(null), ms || 20000);
		const onMsg = (raw) => {
			let m;
			try {
				m = decodeWs(raw);
			} catch {
				return;
			}
			if (m.event === name) {
				clearTimeout(t);
				ws.off("message", onMsg);
				resolve(m);
			}
		};
		ws.on("message", onMsg);
	});
}
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

let world = null;
let seed = null;
let groundY = 0;
const FX = 20;
const FZ = 20;

const ws = new WebSocket(URL);
ws.on("error", () => finish(1));

ws.on("open", async () => {
	// 1) init
	const init = await waitEvent("init", 30000);
	check(
		"recibe init inicial (overworld)",
		!!init && init.data.dimension === "overworld",
		init ? JSON.stringify(init.data).slice(0, 120) : "sin init"
	);
	if (!init) return finish(1);
	seed = init.data.seed;
	world = require(path.join(__dirname, "..", "server", "world.js"));
	world.reinitNoise(seed);
	groundY = world.getHeight(FX, FZ);
	check("groundY calculado", Number.isFinite(groundY));

	// 2) modo creative no necesario; pedir obsidiana (id 67) en survival
	send("chat", { message: "/give 67 64" });
	await delay(800);
	send("inventory_select", { slot: 0 });
	await delay(200);

	// 3) tp cerca del marco
	send("chat", { message: `/tp ${FX} ${groundY + 1} ${FZ}` });
	await waitEvent("teleport", 15000);
	await delay(500);

	// 4) construir marco 4x5 (solo borde)
	for (let dx = 0; dx < 4; dx++) {
		for (let dy = 0; dy < 5; dy++) {
			const edge = dx === 0 || dx === 3 || dy === 0 || dy === 4;
			if (!edge) continue;
			send("block_action", {
				action: "place",
				x: FX + dx,
				y: groundY + 1 + dy,
				z: FZ,
				itemId: 67
			});
			await delay(80);
		}
	}
	await delay(1000);

	// 5) tp sobre el portal interior (1, groundY+2, 0 relativo)
	send("chat", { message: `/tp ${FX + 1} ${groundY + 2} ${FZ}` });
	await waitEvent("teleport", 15000);
	await delay(500);

	// 6) enter_dimension -> init nether
	send("enter_dimension", {});
	const initNether = await waitEvent("init", 30000);
	check(
		"init del Nether tras enter_dimension",
		!!initNether && initNether.data.dimension === "nether",
		initNether ? JSON.stringify(initNether.data).slice(0, 120) : "sin init"
	);
	if (initNether) {
		const x = initNether.data.spawnX;
		const z = initNether.data.spawnZ;
		// escala 8:1: el spawn del nether ~ round(20/8)=2 o 3
		check(
			"spawn del nether escalado (x ~ 2-3)",
			Math.abs(x) <= 5,
			`x=${x}`
		);
		check(
			"spawn del nether escalado (z ~ 2-3)",
			Math.abs(z) <= 5,
			`z=${z}`
		);
	}

	// 7) volver al overworld
	await delay(4500); // cooldown portal
	send("enter_dimension", {});
	const initOw = await waitEvent("init", 30000);
	check(
		"vuelta al overworld tras enter_dimension",
		!!initOw && initOw.data.dimension === "overworld",
		initOw ? initOw.data.dimension : "sin init"
	);

	ws.close();
	finish(results.some((r) => !r.ok) ? 1 : 0);
});

ws.on("message", () => {});