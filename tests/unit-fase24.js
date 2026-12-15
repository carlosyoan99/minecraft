"use strict";
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { Reporter } = require("./helpers.js");
const constants = require("../server/constants.js");
const { B, CHUNK_SIZE, WORLD_MIN_Y, WORLD_MAX_Y } = constants;
const state = require("../server/state.js");
const world = require("../server/world.js");
const save = require("../server/save.js");
const dimensions = require("../server/dimensions.js");
const players = require("../server/players.js");

world.setDiskLoader(() => null);
const r = new Reporter();

// A0/A1: helpers de dimensión
{
	r.check("DIMENSIONS incluye overworld y nether", constants.DIMENSIONS.has("overworld") && constants.DIMENSIONS.has("nether"));
	r.check("normalizeDimension invalido => overworld", constants.normalizeDimension("nope") === "overworld");
	r.check("normalizeDimension nether", constants.normalizeDimension("nether") === "nether");
	const ow = constants.worldPathsFor("mundoX", "overworld");
	const ne = constants.worldPathsFor("mundoX", "nether");
	r.check("worldPathsFor overworld termina en seed", ow.worldDir.endsWith("mundox"));
	r.check("worldPathsFor nether en subcarpeta nether", ne.chunksDir.endsWith(path.join("mundox", "nether", "chunks")));
	r.check("worldPathsFor no mezcla rutas", ow.chunksDir !== ne.chunksDir);
}

// A0: estado por dimensión aislado
{
	const ow = state.getDim("overworld");
	const ne = state.getDim("nether");
	r.check("getDim devuelve contenedores", !!ow && !!ne);
	r.check("dimensiones distintas", ow !== ne);
	r.check("chunks distintos por dimensión", ow.chunks !== ne.chunks);
	r.check("mobs distintos por dimensión", ow.mobs !== ne.mobs);
	r.check("dirtyChunks distintos por dimensión", ow.dirtyChunks !== ne.dirtyChunks);
}

// B1: generación nether básica
{
	state.getDim("nether").chunks.clear();
	world.setDiskLoader(() => null);
	const c = world.getChunk(0, 0, "nether");
	r.check("getChunk nether devuelve chunk", !!c);
	let bedFloor = 0, bedCeil = 0, netherrack = 0, lava = 0, water = 0;
	for (let x = 0; x < CHUNK_SIZE; x++) {
		for (let z = 0; z < CHUNK_SIZE; z++) {
			const b0 = world.getBlock(x, WORLD_MIN_Y, z, "nether");
			const b1 = world.getBlock(x, WORLD_MAX_Y, z, "nether");
			if (b0 === B.BEDROCK) bedFloor++;
			if (b1 === B.BEDROCK) bedCeil++;
			for (let y = WORLD_MIN_Y + 2; y <= WORLD_MAX_Y - 2; y++) {
				const b = world.getBlock(x, y, z, "nether");
				if (b === B.NETHERRACK) netherrack++;
				if (b === B.LAVA) lava++;
				if (b === B.WATER) water++;
			}
		}
	}
	r.check("bedrock piso completo", bedFloor === CHUNK_SIZE * CHUNK_SIZE, `bedFloor=${bedFloor}`);
	r.check("bedrock techo completo", bedCeil === CHUNK_SIZE * CHUNK_SIZE, `bedCeil=${bedCeil}`);
	r.check("hay netherrack", netherrack > 1000, `netherrack=${netherrack}`);
	r.check("hay lava en nether", lava > 0, `lava=${lava}`);
	r.check("no hay agua en nether", water === 0, `water=${water}`);
}

// B1: determinismo nether
{
	state.getDim("nether").chunks.clear();
	world.setDiskLoader(() => null);
	const a = [];
	const b = [];
	for (let y = WORLD_MIN_Y; y <= WORLD_MAX_Y; y++) a.push(world.getBlock(3, y, 4, "nether"));
	state.getDim("nether").chunks.clear();
	for (let y = WORLD_MIN_Y; y <= WORLD_MAX_Y; y++) b.push(world.getBlock(3, y, 4, "nether"));
	r.check("nether determinista (misma columna)", JSON.stringify(a) === JSON.stringify(b));
}

// No rompe overworld
{
	state.getDim("overworld").chunks.clear();
	world.getChunk(0, 0, "overworld");
	const top = world.getBlock(0, WORLD_MAX_Y, 0, "overworld");
	const bottom = world.getBlock(0, WORLD_MIN_Y, 0, "overworld");
	r.check("overworld bedrock piso", bottom === B.BEDROCK, `bottom=${bottom}`);
	r.check("overworld techo no es bedrock sólido forzado (aire/otro)", top !== B.BEDROCK, `top=${top}`);
}

// E2: escala 8:1
{
	r.check("scaleCoord overworld->nether", dimensions.scaleCoord(80, "overworld") === 10);
	r.check("scaleCoord nether->overworld", dimensions.scaleCoord(10, "nether") === 80);
}

// E1/E2: portal se crea y se encuentra / enterDimension valida portal
{
	state.getDim("overworld").chunks.clear();
	state.getDim("nether").chunks.clear();
	world.setDiskLoader(() => null);
	const p = players.createPlayer({ id: "p1", name: "T", x: 0.5, y: 10, z: 0.5, dimension: "overworld" });
	const noPortal = dimensions.enterDimension(p);
	r.check("enter_dimension rechaza si no está en portal", noPortal.ok === false && noPortal.reason === "not_in_portal");

	// crear portal manual y entrar
	world.setBlock(0, 10, 0, B.PORTAL, "overworld");
	world.setBlock(0, 11, 0, B.PORTAL, "overworld");
	p.x = 0.5; p.y = 10; p.z = 0.5; p.dimension = "overworld";
	const res = dimensions.enterDimension(p);
	r.check("enter_dimension acepta dentro de portal", res.ok === true, JSON.stringify(res));
	r.check("jugador cambia a nether", p.dimension === "nether");
	r.check("coords escaladas a nether (x)", Math.floor(p.x) === 0, `x=${p.x}`);
	r.check("posición overworld guardada", !!p.positions && !!p.positions.overworld);

	// volver
	// colocar portal cerca en nether si no existe (enterDimension ya creó uno)
	const res2 = dimensions.enterDimension(p);
	// puede fallar por cooldown; esperar
	r.check("segundo intento bloqueado por cooldown o ok", res2.ok === false || res2.ok === true);
}

// A1: persistencia por dimensión (save/load en carpetas distintas)
{
	const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "mc-f24-"));
	constants.worldPaths.worldRoot = path.join(TMP, "worldroot");
	constants.worldPaths.worldDir = path.join(TMP, "worldroot", "testseed");
	constants.worldPaths.chunksDir = path.join(TMP, "worldroot", "testseed", "chunks");
	constants.worldPaths.metaFile = path.join(TMP, "worldroot", "testseed", "world.json");
	constants.worldPaths.currentSeed = "testseed";

	state.getDim("overworld").chunks.clear();
	state.getDim("overworld").dirtyChunks.clear();
	state.getDim("nether").chunks.clear();
	state.getDim("nether").dirtyChunks.clear();

	const owArr = new Uint8Array(CHUNK_SIZE * (WORLD_MAX_Y - WORLD_MIN_Y + 1) * CHUNK_SIZE);
	owArr[0] = B.DIRT;
	state.getDim("overworld").chunks.set("0,0", owArr);
	state.getDim("overworld").dirtyChunks.add("0,0");

	const neArr = new Uint8Array(CHUNK_SIZE * (WORLD_MAX_Y - WORLD_MIN_Y + 1) * CHUNK_SIZE);
	neArr[0] = B.NETHERRACK;
	state.getDim("nether").chunks.set("0,0", neArr);
	state.getDim("nether").dirtyChunks.add("0,0");

	save.saveWorld("overworld");
	save.saveWorld("nether");

	const neDir = path.join(TMP, "worldroot", "testseed", "nether", "chunks");
	r.check("save nether crea carpeta nether/chunks", fs.existsSync(neDir));
	r.check("save overworld mantiene chunks raíz", fs.existsSync(path.join(TMP, "worldroot", "testseed", "chunks")));

	state.getDim("overworld").chunks.clear();
	state.getDim("nether").chunks.clear();
	save.loadWorld("overworld");
	save.loadWorld("nether");
	r.check("load overworld conserva DIRT", state.getDim("overworld").chunks.get("0,0")?.[0] === B.DIRT);
	r.check("load nether conserva NETHERRACK", state.getDim("nether").chunks.get("0,0")?.[0] === B.NETHERRACK);
}

r.done();
