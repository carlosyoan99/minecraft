// @ts-check
"use strict";

// ============================================================
// ESTADO COMPARTIDO DEL MUNDO
// Los Maps/Set se mutan en el sitio; `mobs` se reasigna (filtros en el
// bucle principal y al cargar), así que SIEMPRE acceder vía state.mobs.
//
// Fase 24 (A0/A1): estado por dimensión. `overworld`, `nether` y `end`
// (Fase 25) tienen contenedores separados (chunks/mobs/hornos/cofres/etc.)
// para que dos jugadores puedan estar en dimensiones distintas sin mezclar
// estado. Las exportaciones top-level apuntan a la dimensión overworld para
// compatibilidad con código existente; el código nuevo debe usar getDim(dim).
// ============================================================

function makeDimState() {
	return {
		chunks: new Map(), // "cx,cz" -> Uint8Array
		dirtyChunks: new Set(), // claves "cx,cz" pendientes de escribir
		furnaces: new Map(), // "x,y,z" -> furnace state
		openFurnaceWatchers: new Map(), // "x,y,z" -> Set<playerId>
		chests: new Map(), // "x,y,z" -> slots
		crops: new Map(), // "x,y,z" -> crop state
		mobs: [],
		arrows: [],
		bobbers: [],
		doors: new Map(),
		jukeboxes: new Map(),
		templeTrapCooldowns: new Map(),
		pyramidTrapCooldowns: new Map(),
		timeOffset: 0, // ms, desplazamiento del reloj (Fase 6/10)
	};
}

/** @type {Record<string, ReturnType<typeof makeDimState>>} */
const dimensions = {
	overworld: makeDimState(),
};

function getDim(dim = "overworld") {
	const key =
		dim === "nether" ? "nether" : dim === "end" ? "end" : "overworld";
	if (!dimensions[key]) dimensions[key] = makeDimState();
	return dimensions[key];
}

const overworld = dimensions.overworld;

// Jugadores son globales (no por dimensión): llevan su propia `dimension`.
const players = new Map(); // id -> player

// Telemetría global.
const damageLog = [];

const state = {
	// API dimensión (Fase 24)
	dimensions,
	getDim,
	makeDimState,
	// Globales
	players,
	damageLog,
	// Aliases overworld (compat). Los Maps/Sets se mutan en sitio; mobs/timeOffset
	// se reasignan, por eso usan getters/setters.
	get chunks() { return overworld.chunks; },
	set chunks(v) { overworld.chunks = v; },
	get dirtyChunks() { return overworld.dirtyChunks; },
	set dirtyChunks(v) { overworld.dirtyChunks = v; },
	get furnaces() { return overworld.furnaces; },
	set furnaces(v) { overworld.furnaces = v; },
	get openFurnaceWatchers() { return overworld.openFurnaceWatchers; },
	set openFurnaceWatchers(v) { overworld.openFurnaceWatchers = v; },
	get chests() { return overworld.chests; },
	set chests(v) { overworld.chests = v; },
	get crops() { return overworld.crops; },
	set crops(v) { overworld.crops = v; },
	get mobs() { return overworld.mobs; },
	set mobs(v) { overworld.mobs = v; },
	get arrows() { return overworld.arrows; },
	set arrows(v) { overworld.arrows = v; },
	get bobbers() { return overworld.bobbers; },
	set bobbers(v) { overworld.bobbers = v; },
	get doors() { return overworld.doors; },
	set doors(v) { overworld.doors = v; },
	get jukeboxes() { return overworld.jukeboxes; },
	set jukeboxes(v) { overworld.jukeboxes = v; },
	get templeTrapCooldowns() { return overworld.templeTrapCooldowns; },
	set templeTrapCooldowns(v) { overworld.templeTrapCooldowns = v; },
	get pyramidTrapCooldowns() { return overworld.pyramidTrapCooldowns; },
	set pyramidTrapCooldowns(v) { overworld.pyramidTrapCooldowns = v; },
	get timeOffset() { return overworld.timeOffset; },
	set timeOffset(v) { overworld.timeOffset = v; },
};

module.exports = state;
