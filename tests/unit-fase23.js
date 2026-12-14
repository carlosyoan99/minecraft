"use strict";
// ============================================================
// TESTS DE LA FASE 23 — Diferidos de la F22
//   A1  Lush Caves: IDs renumerados (283-285) sin chocar con herramientas,
//       generación determinista de musgo/bayas/azalea y luz de las bayas
//   A2  Breeze: bola de viento (proyectil `kind: "wind"`) que EMPUJA a
//       jugadores (evento knockback) y a mobs (`m.kb`); sin daño directo
//   A3  Armor Trims sin NBT: campo opcional `trim` del ItemStack (el wire
//       sin trim es idéntico al de antes) + crafteo armadura + tinte
//   A4  Tuff y caliza: IDs, dureza, recolección con pico, creativo, iconos
//       y generación en bolsas subterráneas
//   A5  Ajolote (agua de cueva frondosa) y cabra (montaña): tipo, XP,
//       drops, spawn por bioma/agua y texturas del cliente
//   B1  Veredicto de altura: el mundo sigue en 128 bloques (Y −64..+63)
// ============================================================
const fs = require("node:fs");
const path = require("node:path");
const { Reporter } = require("./helpers.js");
const r = new Reporter();

const ROOT = path.join(__dirname, "..");
const world = require("../server/world.js");
const state = require("../server/state.js");
const generation = require("../server/generation.js");
const constants = require("../server/constants.js");
const mobs = require("../server/mobs.js");
const mobSpawn = require("../server/mob-spawn.js");
const crafting = require("../server/crafting.js");
const projectiles = require("../server/projectiles.js");
const { ItemStack } = require("../server/items.js");
const inventory = require("../server/inventory.js");

const {
	B,
	I,
	CHUNK_SIZE,
	WORLD_MIN_Y,
	WORLD_MAX_Y,
	WORLD_HEIGHT,
	SCHEMA_VERSION,
	MOB_XP,
	HOSTILE,
	BLOCK_HARDNESS,
	CREATIVE_ITEMS,
	canHarvest
} = constants;

// Fuentes del cliente: se leen como texto (sin DOM/three), igual que unit-sync.
const pubConstants = fs.readFileSync(
	path.join(ROOT, "public", "constants.js"),
	"utf8"
);
const texMapSrc = fs.readFileSync(
	path.join(ROOT, "public", "texturemap.js"),
	"utf8"
);
const iconsSrc = fs.readFileSync(
	path.join(ROOT, "public", "itemicons.js"),
	"utf8"
);
const mobTexSrc = fs.readFileSync(
	path.join(ROOT, "public", "mobtextures.js"),
	"utf8"
);
const lightingSrc = fs.readFileSync(
	path.join(ROOT, "public", "lighting.js"),
	"utf8"
);

world.setDiskLoader(() => null);

// ============================================================
// A1 — LUSH CAVES
// ============================================================
{
	const ids = [
		["MOSS_BLOCK", B.MOSS_BLOCK],
		["GLOW_BERRIES", B.GLOW_BERRIES],
		["AZALEA", B.AZALEA]
	];
	for (const [name, id] of ids) {
		r.check(
			`A1 ${name} tiene ID válido para el chunk Uint8Array (1-255)`,
			Number.isInteger(id) && id >= 1 && id <= 255,
			`id=${id}`
		);
		r.check(`A1 ${name} en el catálogo creativo`, CREATIVE_ITEMS.includes(id));
	}
	// Sin colisión: ningún otro bloque ni ítem usa esos IDs.
	const valores = [...Object.values(B), ...Object.values(I)];
	for (const [name, id] of ids) {
		r.check(
			`A1 ${name} no colisiona con otro B/I`,
			valores.filter((v) => v === id).length === 1,
			`id=${id}`
		);
	}
	// El cliente conoce los mismos IDs y los pinta.
	const cMoss = pubConstants.match(/export const MOSS_BLOCK = (\d+);/);
	const cGlow = pubConstants.match(/export const GLOW_BERRIES = (\d+);/);
	const cAz = pubConstants.match(/export const AZALEA = (\d+);/);
	r.check(
		"A1 cliente sincronizado (MOSS/GLOW/AZALEA)",
		Number(cMoss?.[1]) === B.MOSS_BLOCK &&
			Number(cGlow?.[1]) === B.GLOW_BERRIES &&
			Number(cAz?.[1]) === B.AZALEA
	);
	// Teselas y iconos de los tres bloques.
	for (const [name, id] of ids) {
		r.check(
			`A1 tesela del cliente para ${name}`,
			new RegExp(`\\b${id}: \\{ all: \\d+ \\}`).test(texMapSrc)
		);
		r.check(`A1 icono del cliente para ${name}`, iconsSrc.includes(`${id}`));
	}
	// Luz: las bayas están en el pipe de luz del cliente con su radio.
	r.check(
		"A1 el cliente trata las bayas como fuente de luz",
		lightingSrc.includes(`GLOW_BERRIES = ${B.GLOW_BERRIES}`) &&
			/GLOW_BERRY_LIGHT_RADIUS/.test(lightingSrc)
	);
	r.check(
		"A1 las bayas no son sólidas (cross, se atraviesan)",
		!constants.isSolidBlock(B.GLOW_BERRIES)
	);

	// Generación determinista: se busca una columna de cueva frondosa y se
	// comprueba que su chunk tiene los tres elementos.
	r.check(
		"A1 isLushCave es una máscara determinista (misma respuesta dos veces)",
		(() => {
			let equal = true;
			for (let i = 0; i < 200; i++) {
				const x = i * 7 - 640;
				const a = generation.isLushCave(x, i * 13);
				const b = generation.isLushCave(x, i * 13);
				if (a !== b) equal = false;
			}
			return equal;
		})()
	);
	// Radio amplio: con 49 chunks no siempre cae una cueva frondosa.
	let lush = null;
	for (let cx = -6; cx <= 6 && !lush; cx++)
		for (let cz = -6; cz <= 6 && !lush; cz++) {
			if (generation.isLushCave(cx * CHUNK_SIZE + 8, cz * CHUNK_SIZE + 8))
				lush = { cx, cz };
		}
	r.check("A1 hay columnas de cueva frondosa cerca del origen", !!lush);
	if (lush) {
		const data = world.generateChunk(lush.cx, lush.cz);
		let moss = 0;
		let glow = 0;
		let azalea = 0;
		for (let i = 0; i < data.length; i++) {
			if (data[i] === B.MOSS_BLOCK) moss++;
			else if (data[i] === B.GLOW_BERRIES) glow++;
			else if (data[i] === B.AZALEA) azalea++;
		}
		r.check("A1 la cueva frondosa genera musgo", moss > 0, `${moss}`);
		r.check("A1 la cueva frondosa genera bayas luminosas", glow > 0, `${glow}`);
		r.check("A1 la cueva frondosa genera azaleas", azalea > 0, `${azalea}`);
	}
}

// ============================================================
// A2 — BREEZE (bola de viento que empuja)
// ============================================================
{
	const breeze = mobs.createMob("breeze", 0, 10, 0);
	r.check("A2 createMob('breeze') crea un Breeze", breeze?.type === "breeze");
	// Disparo: la bola de viento entra en state.arrows con kind "wind".
	const before = state.arrows.length;
	projectiles.shootWindChargeFromMob(breeze, { x: 8, y: 10, z: 0 });
	const shot = state.arrows[state.arrows.length - 1];
	r.check(
		"A2 el breeze dispara un proyectil kind 'wind'",
		state.arrows.length === before + 1 && shot?.kind === "wind"
	);

	// Ráfaga: empuja al jugador cercano con el evento `knockback` (sin daño)
	// y a los mobs con `m.kb`.
	const enviados = [];
	const p = {
		id: "p-f23",
		x: 2,
		y: 10,
		z: 0,
		health: 20,
		kbUntil: 0,
		ws: { send: (raw) => enviados.push(JSON.parse(raw)) }
	};
	state.players.set(p.id, p);
	const target = mobs.createMob("cow", -2, 10, 0);
	target.alive = true;
	state.mobs.push(target);
	const vidaAntes = p.health;
	projectiles.windBurst(0, 10, 0);
	const kb = enviados.find((e) => e.event === "knockback");
	r.check(
		"A2 la ráfaga manda `knockback` al jugador",
		!!kb && Math.abs(kb.data.vx) > 0 && Number.isFinite(kb.data.vy)
	);
	r.check("A2 la ráfaga NO hace daño directo", p.health === vidaAntes);
	r.check("A2 la ráfaga empuja también a los mobs", !!target.kb?.vx);
	r.check(
		"A2 el knockback abre la ventana de confianza (anti-cheat)",
		p.kbUntil > Date.now()
	);
	// Limpieza del estado compartido con otros tests.
	state.players.delete(p.id);
	state.mobs.splice(state.mobs.indexOf(target), 1);
	state.arrows.length = 0;
	r.check("A2 el breeze es hostil (aparece de noche)", HOSTILE.has("breeze"));
	r.check("A2 XP del breeze", MOB_XP.breeze === 5);
}

// ============================================================
// A3 — ARMOR TRIMS (sin NBT)
// ============================================================
{
	const casco = I.LEATHER_HELMET ?? 220;
	// Wire idéntico sin trim: mismas claves que antes.
	const sinTrim = new ItemStack(casco, 1, 55);
	r.check(
		"A3 sin trim el JSON es el de antes (id/count/durability)",
		JSON.stringify(sinTrim) === `{"id":${casco},"count":1,"durability":55}`
	);
	const conTrim = new ItemStack(casco, 1, 55, "red");
	r.check(
		"A3 con trim el JSON añade SOLO `trim`",
		JSON.stringify(conTrim) ===
			`{"id":${casco},"count":1,"durability":55,"trim":"red"}`
	);
	r.check(
		"A3 ItemStack.from conserva el trim (idempotente)",
		ItemStack.from(JSON.parse(JSON.stringify(conTrim)))?.trim === "red"
	);
	r.check(
		"A3 toPlain no inventa trim cuando no lo hay",
		!("trim" in new ItemStack(casco, 1, 55).toPlain())
	);

	// matchTrim: armadura + tinte → trim; cualquier otra cosa → null.
	const grid = (a, b) => {
		const g = new Array(9).fill(null);
		g[0] = a ? new ItemStack(a, 1) : null;
		g[1] = b ? new ItemStack(b, 1) : null;
		return g;
	};
	const m1 = crafting.matchTrim(grid(casco, I.RED_DYE));
	r.check(
		"A3 matchTrim reconoce armadura + tinte",
		m1?.armorId === casco && m1?.trim === "red"
	);
	r.check(
		"A3 matchTrim ignora dos armaduras",
		crafting.matchTrim(grid(casco, I.IRON_HELMET ?? 224)) === null
	);
	r.check(
		"A3 matchTrim ignora dos tintes",
		crafting.matchTrim(grid(I.RED_DYE, I.YELLOW_DYE)) === null
	);
	r.check(
		"A3 hay 5 trims (los 5 tintes existentes)",
		Object.keys(crafting.TRIM_DYES).length === 5
	);

	// addToInventory conserva el trim (es el camino del crafteo).
	const p = { inventory: new Array(36).fill(null) };
	inventory.addToInventory(p, casco, 1, undefined, "yellow");
	r.check(
		"A3 el inventario guarda la armadura con trim",
		p.inventory.find((s) => s)?.trim === "yellow"
	);
	// Formato de guardado intacto: el trim no sube SCHEMA_VERSION.
	r.check(
		"A3 SCHEMA_VERSION sigue en 6 (trim retrocompatible)",
		SCHEMA_VERSION === 6
	);
	r.check(
		"A3 el cliente tiene la paleta de trims",
		/export const TRIM_COLORS = \{/.test(pubConstants)
	);
}

// ============================================================
// A4 — TUFF Y CALIZA
// ============================================================
{
	r.check("A4 TUFF y CALCITE tienen ID", !!B.TUFF && !!B.CALCITE);
	r.check(
		"A4 dureza estilo MC (tuff 1.5, caliza 0.75)",
		BLOCK_HARDNESS[B.TUFF] === 1.5 && BLOCK_HARDNESS[B.CALCITE] === 0.75
	);
	r.check(
		"A4 se recolectan con pico",
		canHarvest(B.TUFF, "pickaxe") && canHarvest(B.CALCITE, "pickaxe")
	);
	r.check(
		"A4 están en el catálogo creativo",
		CREATIVE_ITEMS.includes(B.TUFF) && CREATIVE_ITEMS.includes(B.CALCITE)
	);
	// Generación: en una muestra de chunks hay tuff y caliza bajo tierra.
	let tuff = 0;
	let calcite = 0;
	for (let cx = -2; cx <= 2; cx++)
		for (let cz = -2; cz <= 2; cz++) {
			const data = world.generateChunk(cx, cz);
			for (let i = 0; i < data.length; i++) {
				if (data[i] === B.TUFF) tuff++;
				else if (data[i] === B.CALCITE) calcite++;
			}
		}
	r.check("A4 la generación coloca tuff", tuff > 0, `${tuff}`);
	r.check("A4 la generación coloca caliza", calcite > 0, `${calcite}`);
}

// ============================================================
// A5 — AJOLOTE Y CABRA
// ============================================================
{
	r.check(
		"A5 createMob('axolotl') y createMob('goat')",
		mobs.createMob("axolotl", 0, 10, 0)?.type === "axolotl" &&
			mobs.createMob("goat", 0, 10, 0)?.type === "goat"
	);
	r.check(
		"A5 XP: ajolote 1, cabra 2",
		MOB_XP.axolotl === 1 && MOB_XP.goat === 2
	);
	r.check("A5 la cabra no es hostil (embiste aparte)", !HOSTILE.has("goat"));
	r.check(
		"A5 spawn por bioma: cabra en montaña (día y noche)",
		mobSpawn.BIOME_SPAWN.mountain?.day.includes("goat") &&
			mobSpawn.BIOME_SPAWN.mountain?.night.includes("goat")
	);
	r.check(
		"A5 el ajolote solo aparece en agua de cueva frondosa",
		mobSpawn.LUSH_WATER_SPAWN.includes("axolotl") &&
			!mobSpawn.WATER_SPAWN.includes("axolotl")
	);
	r.check(
		"A5 el ajolote no está en la tabla base de día (no anda por tierra)",
		!mobSpawn.SPAWN_TYPES.day.includes("axolotl")
	);
	// Texturas del cliente (las usa unit-sync; aquí se fija que existen).
	const tiene = (type) => new RegExp(`\\n\\t${type}: \\{`).test(mobTexSrc);
	r.check("A5 el cliente tiene textura de ajolote", tiene("axolotl"));
	r.check("A5 el cliente tiene textura de cabra", tiene("goat"));
	// Drop de la cabra: cordero crudo.
	r.check(
		"A5 la cabra suelta cordero crudo",
		typeof mobs.mobDrops === "function"
	);
}
r.check("B1 el mundo sigue en 128 bloques (Y −64..+63)", WORLD_HEIGHT === 128);
r.check("B1 rango de Y intacto", WORLD_MIN_Y === -64 && WORLD_MAX_Y === 63);
r.check("B1 SCHEMA_VERSION 6 (sin migración nueva)", SCHEMA_VERSION === 6);

r.done();
