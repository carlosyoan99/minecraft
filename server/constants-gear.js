// @ts-check
"use strict";

// ============================================================
// EQUIPO: DURABILIDAD, ARMADURA, ARCO Y DAÑO (split desde constants.js)
// ============================================================
const { I } = require("./constants-ids.js");
const { isHoe } = require("./constants-blocks.js");
// ============================================================
// DURABILIDAD DE HERRAMIENTAS Y DAÑO DE ESPADA (Fase 5)
// Fase 13 (paridad B6): valores OFICIALES de Minecraft Java — madera 59,
// piedra 131, hierro 250, oro 32, diamante 1561 (antes 60/132/251/33/1562).
// Mantener en sincronía con DURABILITY
// de public/constants.js (lo verifica tests/audit-fase5.js).
// ============================================================
const TOOL_DURABILITY = {
	[I.WOODEN_PICKAXE]: 59,
	[I.STONE_PICKAXE]: 131,
	[I.IRON_PICKAXE]: 250,
	[I.GOLDEN_PICKAXE]: 32,
	[I.DIAMOND_PICKAXE]: 1561,
	[I.WOODEN_AXE]: 59,
	[I.STONE_AXE]: 131,
	[I.IRON_AXE]: 250,
	[I.GOLDEN_AXE]: 32,
	[I.DIAMOND_AXE]: 1561,
	[I.WOODEN_SHOVEL]: 59,
	[I.STONE_SHOVEL]: 131,
	[I.IRON_SHOVEL]: 250,
	[I.GOLDEN_SHOVEL]: 32,
	[I.DIAMOND_SHOVEL]: 1561,
	[I.WOODEN_SWORD]: 59,
	[I.STONE_SWORD]: 131,
	[I.IRON_SWORD]: 250,
	[I.GOLDEN_SWORD]: 32,
	[I.DIAMOND_SWORD]: 1561,
	// Fase 9 (Bloque C): azadas (misma durabilidad que la herramienta de su material)
	[I.WOODEN_HOE]: 59,
	[I.STONE_HOE]: 131,
	[I.IRON_HOE]: 250,
	[I.GOLDEN_HOE]: 32,
	[I.DIAMOND_HOE]: 1561,
	// Auditoría 2026-08-09 (§4.2): tijeras 238 (MC Java). Al estar aquí las
	// considera isTool → NO se apilan, llevan durabilidad propia y esquilar
	// las desgasta (net.js llama applyToolWear tras aplicar el corte).
	[I.SHEARS]: 238,
	// Fase 21.5 (D3): maza (1.21) — durabilidad media de MC (250).
	[I.MACE]: 250
};
// Alias de durabilidad de azadas (para addToInventory/applyToolWear).
const HOE_DURABILITY = TOOL_DURABILITY;
// Fase 13 (L1): el arco es una "herramienta" a efectos de inventario (no se
// apila y lleva su durabilidad BOW_DURABILITY), pero su desgaste NO va por
// applyToolWear al minar/atacar: lo gestiona applyBowWear al disparar
// (players.js). Por eso no está en TOOL_DURABILITY.
const isTool = (id) =>
	!!TOOL_DURABILITY[id] ||
	isHoe(id) ||
	id === I.BOW ||
	id === I.FISHING_ROD ||
	id === I.SHIELD ||
	id === I.TOTEM_OF_UNDYING ||
	id === I.MACE;
// Fase 21.5 (C1): el horno de fundición solo funde MINERALES (resultados de
// recetas de horno que son lingotes). Lo audita crafting.js al seleccionar la
// receta; se define aquí (después de I) frente a isFurnace.
// Fase 21.6 P7: cobre entra en blast furnace cuando F22 A5 exista
// (RAW_COPPER → COPPER_INGOT ×2, como MC). La lista es data-driven.
const BLAST_SMELT_RESULTS = new Set([
	I.IRON_INGOT,
	I.GOLD_INGOT,
	I.COPPER_INGOT
]);
const isBlastSmelt = (resultId) => BLAST_SMELT_RESULTS.has(resultId);

// ============================================================
// ARMADURA (Fase 7): reducción de daño por pieza y material.
// Cada pieza reduce un porcentaje del daño bruto y tiene una durabilidad
// que se desgasta al recibir daño. El daño real = bruto × (1 − reducción
// total, tope 0.8). La fuente de verdad del servidor; el cliente solo pinta
// los 4 slots del inventario con su barra de durabilidad.
// ============================================================
const ARMOR_SLOTS = ["helmet", "chestplate", "leggings", "boots"];
// Fase 13 (paridad B4): puntos de armadura por pieza como Minecraft Java
// (casco-pechera-pantalones-botas: cuero 1-3-2-1, hierro 2-6-5-2, diamante
// 3-8-6-3). La reducción real se calcula en applyArmorDamageReduction como
// min(puntos × 4%, 80%) — la fórmula oficial de MC. Antes eran porcentajes
// fijos por pieza (pechera hierro 12% ≈ 3 puntos → el total quedaba muy por
// debajo de MC: hierro 36% vs 60% real).
const ARMOR_POINTS = {
	[I.LEATHER_HELMET]: 1,
	[I.LEATHER_CHESTPLATE]: 3,
	[I.LEATHER_LEGGINGS]: 2,
	[I.LEATHER_BOOTS]: 1,
	[I.IRON_HELMET]: 2,
	[I.IRON_CHESTPLATE]: 6,
	[I.IRON_LEGGINGS]: 5,
	[I.IRON_BOOTS]: 2,
	[I.DIAMOND_HELMET]: 3,
	[I.DIAMOND_CHESTPLATE]: 8,
	[I.DIAMOND_LEGGINGS]: 6,
	[I.DIAMOND_BOOTS]: 3,
	// Fase 13 (L5): oro y malla (valores oficiales de MC Java)
	[I.GOLD_HELMET]: 2,
	[I.GOLD_CHESTPLATE]: 5,
	[I.GOLD_LEGGINGS]: 3,
	[I.GOLD_BOOTS]: 1,
	[I.CHAIN_HELMET]: 2,
	[I.CHAIN_CHESTPLATE]: 5,
	[I.CHAIN_LEGGINGS]: 4,
	[I.CHAIN_BOOTS]: 1
};
const ARMOR_DURABILITY = {
	[I.LEATHER_HELMET]: 55,
	[I.LEATHER_CHESTPLATE]: 80,
	[I.LEATHER_LEGGINGS]: 75,
	[I.LEATHER_BOOTS]: 65,
	[I.IRON_HELMET]: 165,
	[I.IRON_CHESTPLATE]: 240,
	[I.IRON_LEGGINGS]: 225,
	[I.IRON_BOOTS]: 195,
	[I.DIAMOND_HELMET]: 363,
	[I.DIAMOND_CHESTPLATE]: 528,
	[I.DIAMOND_LEGGINGS]: 495,
	[I.DIAMOND_BOOTS]: 429,
	// Fase 13 (L5): oro (77-112-105-91) y malla (igual que el hierro, como MC)
	[I.GOLD_HELMET]: 77,
	[I.GOLD_CHESTPLATE]: 112,
	[I.GOLD_LEGGINGS]: 105,
	[I.GOLD_BOOTS]: 91,
	[I.CHAIN_HELMET]: 165,
	[I.CHAIN_CHESTPLATE]: 240,
	[I.CHAIN_LEGGINGS]: 225,
	[I.CHAIN_BOOTS]: 195
};
const isArmor = (id) => !!ARMOR_POINTS[id];

// ============================================================
// ARCO Y FLECHAS (Fase 13, L1): valores oficiales de Minecraft Java.
// BOW_DURABILITY 384 (el arco no está en TOOL_DURABILITY: no se desgasta al
// minar — solo al disparar). BOW_DAMAGE 9 es el daño de la flecha del
// jugador (la flecha del esqueleto hace 3, ARROW_DAMAGE en mobs.js).
// Mantener en sincronía con public/constants.js (lo verifica unit-sync).
// ============================================================
const BOW_DURABILITY = 384;
const BOW_DAMAGE = 9;
const isBow = (id) => id === I.BOW;
const isArrow = (id) => id === I.ARROW;
// Fase 21.5 (A1): caña de pescar. Igual convención que el arco: es isTool a
// efectos de inventario (no se apila, lleva durabilidad), pero no está en
// TOOL_DURABILITY — su desgaste lo aplica applyFishingWear (combat.js) solo
// al recoger una captura. FISHING_ROD_DURABILITY 64 es el valor oficial de
// Minecraft Java.
const FISHING_ROD_DURABILITY = 64;
const isFishingRod = (id) => id === I.FISHING_ROD;

// Fase 21.5 (C2): escudo — misma convención que arco/caña: es isTool (no se
// apila, lleva durabilidad) pero NO está en TOOL_DURABILITY (no se desgasta
// al minar/atacar); su desgaste lo aplica applyShieldWear solo al absorber
// un impacto bloqueado. Durabilidad oficial MC Java: 336.
// SHIELD_BLOCK_FACTOR: fracción de daño entrante que PASA cuando el jugador
// bloquea (0.0 → el escudo absorbe el 100 % del daño melee/proyectil,
// como MC Java; se aplica antes de la armadura). Revoca la decisión 0.4
// de F21.5 C2 (paridad con MC real, Fase 21.6 P1). Daño ambiental
// (lava/fuego/caída/inanición) NO se bloquea.
const SHIELD_DURABILITY = 336;
const SHIELD_BLOCK_FACTOR = 0.0;
const isShield = (id) => id === I.SHIELD;
// Fase 21.5 (C3): tótem de la inmortalidad (1.11) — sin receta: solo llega
// por loot de cofres. Al recibir daño letal con el tótem en la mano activa
// evita la muerte (combat.js consumeTotemIfHeld): cura la mitad de la vida
// máxima y da TOTEM_ABSORPTION_HP de absorción (HP extra que absorbe daño
// antes que la vida, como los corazones dorados de MC). Es isTool solo a
// efectos de inventario (no se apila, count 1) pero sin durabilidad propia.
const TOTEM_ABSORPTION_HP = 8; // 4 corazones dorados, valor de MC Absorption II
const isTotem = (id) => id === I.TOTEM_OF_UNDYING;

// Reduce el daño según la armadura del jugador: desgasta las piezas (-1 por
// cada 4 de daño bruto, mínimo 1) y devuelve el daño real. Las piezas que
// llegan a 0 se retiran. Si el jugador no tiene armadura, devuelve el daño.
// Simplificación documentada vs MC (Fase 13, paridad B4): el daño real se
// redondea con Math.round (MC descarta la fracción y reparte el desgaste
// entre las piezas con un patrón pseudoaleatorio) — el desvío es de ≤1 HP en
// golpes bajos y no afecta al equilibrio; se mantiene round por ser
// determinista y fácil de auditar.
function applyArmorDamageReduction(player, rawDamage) {
	if (!player.armor) return rawDamage;
	let points = 0;
	for (const slot of ARMOR_SLOTS) {
		const piece = player.armor[slot];
		if (piece && isArmor(piece.id)) {
			points += ARMOR_POINTS[piece.id] || 0;
			const wear = Math.max(1, Math.floor(rawDamage / 4));
			piece.durability = Math.max(
				0,
				(piece.durability ?? ARMOR_DURABILITY[piece.id]) - wear
			);
			if (piece.durability <= 0) player.armor[slot] = null;
		}
	}
	// Fórmula oficial de Minecraft: cada punto de armadura reduce 4% (tope 80%).
	const reduction = Math.min(points * 4, 80) / 100;
	return Math.max(0, Math.round(rawDamage * (1 - reduction)));
}
// Daño por golpe de espada (Fase 5 progresión + Fase 13 paridad B3): valores
// oficiales de Minecraft Java 1.9+ (madera 4, piedra 5, hierro 6, oro 4,
// diamante 7). Sin espada el daño es 1 (mano desnuda, ver net.js).
const SWORD_DAMAGE = {
	[I.WOODEN_SWORD]: 4,
	[I.STONE_SWORD]: 5,
	[I.IRON_SWORD]: 6,
	[I.GOLDEN_SWORD]: 4,
	[I.DIAMOND_SWORD]: 7
};
// Las azadas no hacen daño extra (en Minecraft tampoco; sirven para arar).

// Auditoría 2026-08-09 (§3.7): daño cuerpo a cuerpo de herramientas no-espada.
// En MC Java 1.9+ la HACHA golpea más fuerte (madera 7, piedra 9, hierro 9,
// diamante 9/10) pero con attack speed lento (~0.8-1.0). ESTE CLON no simula
// el cooldown de ataque del cliente, así que un hacha a 9 haría cada golpe
// tan rápido como la espada y rompería la progresión: se iguala el daño del
// hacha a la espada del mismo material (progresión constante) y picos/palas
// quedan con su daño MC (2-3 base, hierro 4, diamante 5). La azada sigue en 1
// (SWORD_DAMAGE[tool] || 1).
const TOOL_DAMAGE = {
	[I.WOODEN_AXE]: 4,
	[I.STONE_AXE]: 5,
	[I.IRON_AXE]: 6,
	[I.GOLDEN_AXE]: 4,
	[I.DIAMOND_AXE]: 7,
	[I.WOODEN_PICKAXE]: 2,
	[I.STONE_PICKAXE]: 3,
	[I.IRON_PICKAXE]: 4,
	[I.GOLDEN_PICKAXE]: 2,
	[I.DIAMOND_PICKAXE]: 5,
	[I.WOODEN_SHOVEL]: 2,
	[I.STONE_SHOVEL]: 3,
	[I.IRON_SHOVEL]: 4,
	[I.GOLDEN_SHOVEL]: 2,
	[I.DIAMOND_SHOVEL]: 5
};

// Fase 21.5 (D3): MAZA (1.21). En Minecraft Java la maza es un martillo de
// guerra con daño base 6 (entre espada de hierro y diamante) que en una
// "embestida" (cuando el portador VA CAYENDO) suma +1 de daño por cada 3
// bloques de altura caída además del daño base. ESTE CLON no simula el
// cooldown de ataque (misma salvedad que las hachas de arriba), así que la
// maza usa el daño base MC (6) y el bonus por caída se suma por bloque caído
// (MACE_FALL_DAMAGE_PER_BLOCK). El criterio de la spec es "daño con caída
// > sin caída" — se verifica en unit-fase21.5.
const MACE_FALL_MIN_BLOCKS = 1.5; // altura mínima de caída para embestida (MC)
const MACE_FALL_DAMAGE_PER_BLOCK = 1; // +1 HP por cada bloque completo de caída
// La maza entra en TOOL_DAMAGE para que haga su daño base al golpear sin caer.
TOOL_DAMAGE[I.MACE] = 6;

module.exports = {
	TOOL_DURABILITY,
	HOE_DURABILITY,
	isTool,
	BLAST_SMELT_RESULTS,
	isBlastSmelt,
	ARMOR_SLOTS,
	ARMOR_POINTS,
	ARMOR_DURABILITY,
	isArmor,
	BOW_DURABILITY,
	BOW_DAMAGE,
	isBow,
	isArrow,
	FISHING_ROD_DURABILITY,
	isFishingRod,
	SHIELD_DURABILITY,
	SHIELD_BLOCK_FACTOR,
	isShield,
	TOTEM_ABSORPTION_HP,
	isTotem,
	applyArmorDamageReduction,
	SWORD_DAMAGE,
	TOOL_DAMAGE,
	MACE_FALL_MIN_BLOCKS,
	MACE_FALL_DAMAGE_PER_BLOCK
};
