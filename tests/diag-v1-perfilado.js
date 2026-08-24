"use strict";
// ============================================================
// DIAG-V1 (Fase 22.3): PERFILADO EN VIVO — informe para la spec
// Mide, contra un servidor real desechable:
//   1. /locate bioma: ms de ida y vuelta (cold cache + warm cache)
//   2. arrows_update bytes/s con 4 jugadores pescando a la vez
//   3. Granja de hornos: tickMs del servidor antes/durante (server_metrics)
//
// Uso: node tests/diag-v1-perfilado.js
// No forma parte de la suite: es un instrumento de auditoría (V1).
// ============================================================
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const WebSocket = require("ws");

const ROOT = path.join(__dirname, "..");
const PORT = 3995;
const SEED = "v1perfilado";
const URL_WS = `ws://localhost:${PORT}`;

const I_WATER = 20;
const I_FURNACE = 16;
const I_SAND = 6;
const I_PLANKS = 7;
const I_ROD = 262;

function sleep(ms) {
	return new Promise((r) => setTimeout(r, ms));
}
function httpOk(url) {
	return new Promise((resolve) => {
		const req = http.get(url, { timeout: 1500 }, (res) => {
			res.resume();
			resolve(res.statusCode === 200);
		});
		req.on("error", () => resolve(false));
		req.on("timeout", () => {
			req.destroy();
			resolve(false);
		});
	});
}

// Cliente WS con captura de frames (bytes + parseo único).
class Client {
	constructor(name) {
		this.name = name;
		this.frames = [];
		this.ws = new WebSocket(URL_WS);
		this.init = null;
		this.chatQueue = [];
		this.bytesByEvent = new Map();
		this.ws.on("message", (raw) => {
			let m;
			try {
				m = JSON.parse(raw);
			} catch {
				return;
			}
			const arr = this.bytesByEvent.get(m.event) || [];
			this.bytesByEvent.set(m.event, arr);
			arr.push(raw.length);
			if (m.event === "init") this.init = m.data;
			if (m.event === "chat") {
				this.chatQueue.push(m.data?.message || "");
			}
		});
		this.opened = new Promise((res, rej) => {
			this.ws.on("open", res);
			this.ws.on("error", rej);
		});
	}
	send(event, data) {
		this.ws.send(JSON.stringify({ event, data }));
	}
	waitChat(pred, timeoutMs = 8000) {
		return new Promise((resolve) => {
			const t0 = Date.now();
			const iv = setInterval(() => {
				const i = this.chatQueue.findIndex(pred);
				if (i !== -1) {
					clearInterval(iv);
					const [msg] = this.chatQueue.splice(i, 1);
					resolve(msg);
				} else if (Date.now() - t0 > timeoutMs) {
					clearInterval(iv);
					resolve(null);
				}
			}, 30);
		});
	}
}

// Espera el init del cliente (la generación del spawn puede tardar ~4 s).
async function waitInit(client, timeoutMs = 20000) {
	const t0 = Date.now();
	while (!client.init && Date.now() - t0 < timeoutMs) await sleep(150);
	return client.init;
}

async function main() {
	const server = spawn(process.execPath, ["server.js"], {
		cwd: ROOT,
		env: { ...process.env, PORT: String(PORT), SEED },
		stdio: "ignore"
	});
	try {
		let up = false;
		for (let i = 0; i < 120 && !up; i++) {
			up = await httpOk(`http://localhost:${PORT}/`);
			if (!up) await sleep(250);
		}
		if (!up) throw new Error("servidor no arrancó");
		await sleep(1200); // margen para que el mundo cargue

		const c1 = new Client("v1host");
		await c1.opened;
		if (!(await waitInit(c1))) throw new Error("sin init");
		const sx = Math.floor(c1.init.spawnX);
		const sy = Math.floor(c1.init.spawnY);
		const sz = Math.floor(c1.init.spawnZ);

		// ------------------------------------------------------
		// 1) /locate bioma — RTT en ms (15 muestras secuenciales)
		// ------------------------------------------------------
		const rtts = [];
		for (let k = 0; k < 15; k++) {
			const t0 = Date.now();
			c1.send("chat", { message: "/locate desert" });
			const reply = await c1.waitChat((m) => /desert|desierto/i.test(m), 10000);
			rtts.push({ ms: Date.now() - t0, reply: (reply || "").slice(0, 60) });
			await sleep(120);
		}
		const sorted = rtts.map((r) => r.ms).sort((a, b) => a - b);
		console.log("\n=== V1.1 /locate bioma desert (ms RTT) ===");
		console.log(
			`muestras=${rtts.length} min=${sorted[0]} mediana=${sorted[Math.floor(sorted.length / 2)]} p95=${sorted[Math.ceil(sorted.length * 0.95) - 1]} max=${sorted[sorted.length - 1]}`
		);
		console.log(`primera respuesta: ${rtts[0].reply}`);

		// OP + creativo para construir sin drops.
		c1.send("chat", { message: "/gamemode creative" });
		await sleep(400);
		c1.send("chat", { message: `/give ${I_ROD} 1` });
		await sleep(300);

		// Piscina 3x2 de agua delante del spawn (creative: romper+colocar).
		for (let dx = 3; dx <= 5; dx++)
			for (let dz = -1; dz <= 1; dz++) {
				c1.send("block_action", {
					action: "place",
					x: sx + dx,
					y: sy,
					z: sz + dz,
					itemId: I_WATER
				});
			}
		await sleep(600);

		// ------------------------------------------------------
		// 2) arrows_update bytes/s con 4 pescando (3 cañas + observador)
		// ------------------------------------------------------
		const fishers = [c1];
		for (let i = 0; i < 2; i++) {
			const c = new Client(`v1p${i}`);
			await c.opened;
			fishers.push(c);
		}
		for (const f of fishers) await waitInit(f);
		// Los pescadores 2-3 no son host: el host los hace OP y cada uno se
		// da caña (slot 0) + tablones (slot 1, combustible) + arena (slot 2,
		// input de horno) en ese orden.
		for (const f of fishers) {
			if (f !== c1) c1.send("chat", { message: `/op ${f.init.name}` });
		}
		await sleep(400);
		for (const f of fishers) {
			if (f !== c1) {
				f.send("chat", { message: `/give ${I_ROD} 1` });
				f.send("chat", { message: `/give ${I_PLANKS} 64` });
				f.send("chat", { message: `/give ${I_SAND} 64` });
			}
		}
		await sleep(500);
		// Lanzar: yaw hacia la piscina (-Z), pitch descendente.
		for (let i = 0; i < fishers.length; i++) {
			fishers[i].send("player_move", {
				x: sx + (i - 1) * 0.8,
				y: sy,
				z: sz,
				yaw: 0,
				pitch: -0.55
			});
		}
		await sleep(250);
		const obs = new Client("v1obs");
		await obs.opened;
		await waitInit(obs);
		for (const f of fishers) f.send("fishing", {});
		await sleep(1500); // vuelo del bobber hasta el agua

		const WINDOW_MS = 15000;
		obs.bytesByEvent.set("arrows_update", []);
		const t0 = Date.now();
		while (Date.now() - t0 < WINDOW_MS) await sleep(250);
		const frames = obs.bytesByEvent.get("arrows_update") || [];
		const totalB = frames.reduce((s, b) => s + b, 0);
		console.log("\n=== V1.2 arrows_update con 3 líneas pescando ===");
		console.log(
			`ventana=${WINDOW_MS / 1000}s frames=${frames.length} total=${totalB} B → ${(totalB / (WINDOW_MS / 1000)).toFixed(1)} B/s (${(frames.length / (WINDOW_MS / 1000)).toFixed(2)} msg/s)`
		);

		// ------------------------------------------------------
		// 3) Granja de hornos — tickMs antes/durante (server_metrics)
		// ------------------------------------------------------
		// Recolector dedicado de tickMs (parseo por evento).
		let tickLog = [];
		const onMetrics = (raw) => {
			try {
				const m = JSON.parse(raw);
				if (m.event === "server_metrics")
					tickLog.push({ t: Date.now(), tickMs: m.data?.tickMs ?? 0 });
			} catch {}
		};
		obs.ws.on("message", onMetrics);

		// Baseline 10 s sin carga extra.
		tickLog = [];
		const base0 = Date.now();
		while (Date.now() - base0 < 10000) await sleep(250);
		const baseline = [...tickLog];

		// Muro de 30 hornos cargados (arena + tablones) alrededor del spawn.
		const furnaces = [];
		for (let dz = 4; dz <= 6 && furnaces.length < 30; dz++)
			for (let dx = -5; dx <= 5 && furnaces.length < 30; dx++) {
				const fx = sx + dx,
					fy = sy,
					fz = sz + dz;
				c1.send("block_action", {
					action: "place",
					x: fx,
					y: fy,
					z: fz,
					itemId: I_FURNACE
				});
				furnaces.push([fx, fy, fz]);
			}
		await sleep(800);
		for (const f of fishers) {
			f.send("chat", { message: `/give ${I_PLANKS} 64` });
			f.send("chat", { message: `/give ${I_SAND} 64` });
		}
		await sleep(500);
		// Repartir hornos entre los pescadores (cada uno abre y carga los suyos).
		furnaces.forEach(([fx, fy, fz], idx) => {
			const who = fishers[idx % fishers.length];
			who.send("furnace_open", { x: fx, y: fy, z: fz });
		});
		await sleep(400);
		furnaces.forEach(([fx, fy, fz], idx) => {
			const who = fishers[idx % fishers.length];
			who.send("furnace_action", {
				x: fx,
				y: fy,
				z: fz,
				action: "add_fuel",
				invSlot: 1
			});
			who.send("furnace_action", {
				x: fx,
				y: fy,
				z: fz,
				action: "add_input",
				invSlot: 2
			});
		});
		const load0 = Date.now();
		while (Date.now() - load0 < 20000) await sleep(250);
		const load = [...tickLog];
		obs.ws.off("message", onMetrics);

		const pct = (arr, q) =>
			arr.map((s) => s.tickMs).sort((a, b) => a - b)[
				Math.floor(arr.length * q)
			] ?? 0;
		console.log("\n=== V1.3 granja de hornos (30 hornos activos) ===");
		console.log(
			`baseline : n=${baseline.length} tickMs mediana=${pct(baseline, 0.5).toFixed(2)} p95=${pct(baseline, 0.95).toFixed(2)} max=${Math.max(...baseline.map((s) => s.tickMs), 0).toFixed(2)}`
		);
		console.log(
			`con carga: n=${load.length} tickMs mediana=${pct(load, 0.5).toFixed(2)} p95=${pct(load, 0.95).toFixed(2)} max=${Math.max(...load.map((s) => s.tickMs), 0).toFixed(2)}`
		);

		console.log("\nV1 PERFILADO: OK (números arriba para la spec)");
	} catch (e) {
		console.error("V1 PERFILADO: error:", e.message);
		process.exitCode = 1;
	} finally {
		server.kill();
		try {
			fs.rmSync(path.join(ROOT, "world", SEED), {
				recursive: true,
				force: true
			});
		} catch {}
		process.exit(process.exitCode || 0);
	}
}

main();
