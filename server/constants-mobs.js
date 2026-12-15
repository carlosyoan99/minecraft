// @ts-check
"use strict";

// ============================================================
// MOBS: COLORES Y CONJUNTOS DE ESPECIES (split desde constants.js)
// ============================================================
// ============================================================
// MOBS
// ============================================================
const MOB_COLORS = {
	zombie: 0x3a8f3a,
	creeper: 0x0ecc0e,
	skeleton: 0xcfcfcf,
	enderman: 0x2a0a3a,
	spider: 0x3b3b3b,
	wolf: 0x8a8a8a, // Fase 5: nuevos hostiles
	cow: 0x6b4226,
	pig: 0xf0a8b8,
	chicken: 0xf2e08a,
	sheep: 0xf5f5f0,
	rabbit: 0xd9c8a8, // Fase 5: nuevo pasivo
	// Fase 12 (Bloque A): mobs por bioma — slime (verde gel), ocelote (naranja
	// atigrado), gato (gris tuxedo) y ahogado (verde-azulado de no-muerto).
	slime: 0x7ac74f,
	ocelot: 0xe8a03c,
	cat: 0x9a9a9a,
	drowned: 0x4a8f6f,
	// Fase 21.5 (F2): creaking — humanoid de madera pálida.
	creaking: 0x8a7a5a,
	// Fase 21.5 (D2): Bogged — esqueleto de pantano, huesos gris-verdosos
	// (fallback de color; la textura musgosa vive en mobtextures.js).
	bogged: 0x8f9a6a,
	// Fase 22 (D1): rana — verde oliva oscuro (MOB_TEXTURES cliente pinta su
	// modelo procedural; MOB_COLORS es el fallback planar).
	frog: 0x5a7a2a,
	breeze: 0xb0e0e6,
	axolotl: 0xe8a0c8,
	goat: 0x8a7a6a,
	// Fase 24 (Nether)
	zombified_piglin: 0x8a6a4a,
	ghast: 0xf0f0f0,
	blaze: 0xf0a030,
	magma_cube: 0xa04a2a
};
const HOSTILE = new Set([
	"zombie",
	"creeper",
	"skeleton",
	"enderman",
	"spider",
	"wolf",
	"slime",
	"drowned",
	"creaking",
	"bogged",
	"breeze",
	"zombified_piglin",
	"ghast",
	"blaze",
	"magma_cube"
	// Fase 23 (A5): la cabra NO es hostil — es pasiva y solo embiste cuando
	// el jugador se le acerca (su tick propio decide el ataque).
]);
// Mobs que se queman con el sol de día (Fase 6: IA hostil más fiel): solo
// los no-muertos clásicos arden al exponerse a la luz del día sin techo
// encima. Fase 9 (Bloque D): como en Minecraft, SOLO el zombi arde — el
// esqueleto no (mantiene distancia y dispara flechas). El creeper tampoco
// arde, ni la araña, el enderman (se teletransporta al exponerse, out of
// scope) ni el lobo.
const BURNS_IN_SUN = new Set(["zombie"]);

module.exports = {
	MOB_COLORS,
	HOSTILE,
	BURNS_IN_SUN
};
