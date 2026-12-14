// @ts-check
"use strict";

// ============================================================
// EXPERIENCIA, DROPS DE MENAS, CRÍA Y CATÁLOGOS CREATIVOS
// (split por dominio desde constants.js; fachada intacta allí).
// ============================================================
const { B, I } = require("./constants-ids.js");
// ============================================================
// EXPERIENCIA Y NIVELES (Fase 5 simple + Fase 9 curva MC + Fase 13 paridad)
// XP por matar mobs y por minar minerales. La salud máxima es SIEMPRE 20
// (paridad B1: en Minecraft real el nivel NO da vida; eso era de mods). La
// XP se conserva al morir (simplificado documentado).
// Fase 13 (paridad B2): curva de coste por nivel OFICIAL de Minecraft Java
// por tramos — 2L+7 (niveles 0-15), 5L−38 (16-30), 9L−158 (31+):
// 7, 9, 11, 13, 15... 37, 42, 47... 112, 121... El coste total a nivel 30
// es 1.395 XP (la aproximación lineal anterior 7+3.5L daba mucho menos).
// XP_PER_LEVEL se mantiene exportado por compatibilidad con
// tests/audit-fase5 (paridad con el cliente) aunque la lógica ya no lo use.
// ============================================================
const XP_PER_LEVEL = 100; // retrocompat: paridad auditada, sin uso en la lógica actual
// XP necesaria para pasar del nivel `level` al siguiente (curva MC).
function xpToNext(level) {
	if (level < 16) return 2 * level + 7;
	if (level < 31) return 5 * level - 38;
	return 9 * level - 158;
}
// Nivel alcanzado con `xp` total acumulada (recorre la curva; barato: niveles
// pequeños en la práctica).
function levelFromXp(xp) {
	let level = 0;
	let rest = Math.max(0, xp | 0);
	while (rest >= xpToNext(level)) {
		rest -= xpToNext(level);
		level++;
	}
	return level;
}
// XP acumulada dentro del nivel actual (para la barra de progreso del HUD).
function xpIntoLevel(xp, level) {
	let rest = Math.max(0, xp | 0);
	for (let l = 0; l < level; l++) rest -= xpToNext(l);
	return Math.max(0, rest);
}
const MOB_XP = {
	zombie: 5,
	creeper: 5,
	skeleton: 5, // Fase 14 (Bloque B): 5 (era 7)
	enderman: 5, // Fase 14 (Bloque B): 5 (era 9)
	spider: 5, // Fase 14 (Bloque B): 5 (era 7)
	// Fase 16 (D6): wolf y slime los sobrescribe mobXp() (mobs.js) — la tabla
	// de aquí es solo el fallback si se elimina ese caso especial, y debe
	// reflejar la media real para no inducir regresiones:
	wolf: 2, // D6: suelta 1-3 aleatorio (2 = media del fallback)
	cow: 3,
	pig: 3,
	chicken: 2,
	sheep: 3,
	rabbit: 2,
	bee: 1, // Fase 9 (Bloque F): pasivo volador (versión simplificada)
	// Fase 12 (Bloque A): XP de los mobs por bioma
	slime: 1, // por tamaño (grande 4, mediano 2, pequeño 1) — lo aplica mobXp()
	ocelot: 2,
	cat: 2,
	drowned: 5,
	// Fase 21.5 (D2): Bogged — 5 XP al morir, como el esqueleto.
	bogged: 5,
	// Fase 22 (D1): rana — pasivo pequeño, 1 XP como el bee.
	frog: 1,
	// Fase 23 (A2/A5): breeze (hostil), ajolote y cabra (pasivos).
	breeze: 5,
	axolotl: 1,
	goat: 2
};
const ORE_XP = {
	[B.COAL_ORE]: 1,
	[B.IRON_ORE]: 2,
	[B.GOLD_ORE]: 3,
	[B.DIAMOND_ORE]: 5,
	[B.REDSTONE_ORE]: 1,
	[B.EMERALD_ORE]: 5
};
// Fase 14 (Bloque B) + Fase 20 B3: QUÉ suelta cada mineral al minarlo
// (paridad 1.17). El bloque de mena EN SÍ no es un ítem utilizable: el clon
// no dropea "bloques de mena" (no hay ítem del bloque ni recetas para él).
// F20: hierro/oro sueltan el CRUDO (RAW_IRON/RAW_GOLD) y el horno lo funde a
// lingote (paridad MC real restaurada — decisión del usuario 2026-08-16);
// carbón/diamante/redstone/esmeralda se dropean directos (MC no los funde).
const ORE_DROP = {
	[B.COAL_ORE]: I.COAL,
	[B.IRON_ORE]: I.RAW_IRON,
	[B.GOLD_ORE]: I.RAW_GOLD,
	[B.COPPER_ORE]: I.RAW_COPPER, // Fase 22 (A4/A5): cobre suelta el raw
	[B.DIAMOND_ORE]: I.DIAMOND,
	[B.REDSTONE_ORE]: I.REDSTONE,
	[B.EMERALD_ORE]: I.EMERALD,
	// Fase 22 (B1): cluster de amatista suelta 1-4 shards (se maneja
	// con random en players.js usando CLUSTER_SHARD_RANGE).
	[B.AMETHYST_CLUSTER]: I.AMETHYST_SHARD
};
// Fase 14 (Bloque B): nivel de pico mínimo necesario por mineral (paridad MC
// simplificada): hierro/oro → pico de piedra, redstone/diamante/esmeralda →
// pico de hierro. El carbón vale con cualquier pico. F22 A3 reutiliza esta
// tabla para exigir pico de piedra+ en deepslate.
const ORE_TIER = {
	[B.DEEPSLATE]: 2,
	[B.COAL_ORE]: 1,
	[B.IRON_ORE]: 2,
	[B.GOLD_ORE]: 2,
	[B.COPPER_ORE]: 2, // Fase 22 (A5): pico de piedra+ (como hierro/oro)
	[B.REDSTONE_ORE]: 3,
	[B.DIAMOND_ORE]: 3,
	[B.EMERALD_ORE]: 3
};
// Fase 14 (Bloque B): tier de cosecha por pico (estilo Minecraft — madera 1,
// piedra 2, hierro 3, oro 1, diamante 4). El pico de oro cosecha como el de
// madera (curiosidad oficial: es "rápido pero ligero").
const PICKAXE_TIER = {
	[I.WOODEN_PICKAXE]: 1,
	[I.STONE_PICKAXE]: 2,
	[I.IRON_PICKAXE]: 3,
	[I.GOLDEN_PICKAXE]: 1,
	[I.DIAMOND_PICKAXE]: 4
};

// ============================================================
// CRÍA DE ANIMALES (qué ítem alimenta a cada pasivo, estilo Minecraft)
// ============================================================
const BREED_FOOD = {
	cow: I.WHEAT,
	sheep: I.WHEAT,
	pig: I.CARROT,
	chicken: I.SEEDS,
	rabbit: I.CARROT,
	// Fase 22 (D1): la rana se cría con bola de slime (MC real) — come
	// slimes pequeños y el slimeball acelera la cría.
	frog: I.SLIME_BALL
};

// ============================================================
// INVENTARIO CREATIVO (Fase 9, Bloque C): lista completa de bloques e
// ítems seleccionables en un mundo creativo. No se persiste: al entrar a un
// mundo creativo el inventario se resetea y se entrega esta lista (36 slots:
// bloques y materiales básicos); el resto se coge con el picker
// (creative_pick → slot seleccionado). Fuente de verdad para validar
// creative_pick en net.js.
// ============================================================
const CREATIVE_ITEMS = [
	// Bloques colocables
	B.GRASS,
	B.DIRT,
	B.STONE,
	B.COBBLESTONE,
	B.SAND,
	B.PLANKS,
	B.OAK_LOG,
	B.OAK_LEAVES,
	B.SNOW,
	B.WOOL,
	B.GLASS,
	B.CRAFTING_TABLE,
	B.FURNACE,
	B.CHEST,
	B.TORCH,
	B.BED,
	B.WATER,
	B.LAVA,
	// Fase 10 (D1/D2): grava (con gravedad) y TNT
	B.GRAVEL,
	B.TNT,
	// Fase 11 (Bloque B): bloques de los biomas nuevos
	B.JUNGLE_LOG,
	B.JUNGLE_LEAVES,
	B.VINES,
	// Fase 13 (L2/L3): puertas, escaleras, losas, vallas y portón
	B.OAK_DOOR,
	B.IRON_DOOR,
	B.OAK_STAIRS,
	B.STONE_STAIRS,
	B.OAK_SLAB,
	B.STONE_SLAB,
	B.OAK_FENCE,
	B.OAK_FENCE_GATE,
	// Fase 21.5 (B1): piedra pulida (granito, diorita, andesita y pulidas)
	B.GRANITE,
	B.DIORITE,
	B.ANDESITE,
	B.POLISHED_GRANITE,
	B.POLISHED_DIORITE,
	B.POLISHED_ANDESITE,
	// Fase 21.5 (B2): linterna
	B.LANTERN,
	// Fase 21.5 (B3): bambú, tablones de bambú y andamio
	B.BAMBOO,
	B.BAMBOO_PLANKS,
	B.SCAFFOLDING,
	// Fase 21.5 (B4): colmenas y bloque de miel
	B.BEE_NEST,
	B.BEE_HIVE,
	B.HONEY_BLOCK,
	// Fase 21.5 (B5): coral y algas
	B.CORAL_FAN,
	B.KELP,
	B.SEAGRASS,
	// Minerales y materiales
	B.COAL_ORE,
	B.IRON_ORE,
	B.GOLD_ORE,
	B.DIAMOND_ORE,
	B.REDSTONE_ORE,
	B.EMERALD_ORE,
	I.COAL,
	I.CHARCOAL, // Fase 18 (C-4): carbón vegetal en el creativo
	I.IRON_INGOT,
	I.GOLD_INGOT,
	I.DIAMOND,
	I.REDSTONE,
	I.EMERALD,
	// Materiales de crafteo
	I.STICK,
	I.STRING,
	I.LEATHER,
	I.WHEAT,
	I.CARROT,
	// Fase 18 (C-3): patata y patata al horno en el creativo
	I.POTATO,
	I.BAKED_POTATO,
	I.SEEDS,
	// Fase 11 (C): tijeras (esquilar ovejas)
	I.SHEARS,
	// Fase 12 (Bloque A): ítems nuevos en el inventario creativo
	I.TRIDENT,
	// Fase 13 (L5): armadura de oro y malla + compás
	I.GOLD_HELMET,
	I.GOLD_CHESTPLATE,
	I.GOLD_LEGGINGS,
	I.GOLD_BOOTS,
	I.CHAIN_HELMET,
	I.CHAIN_CHESTPLATE,
	I.CHAIN_LEGGINGS,
	I.CHAIN_BOOTS,
	I.COMPASS,
	I.SLIME_BALL,
	// Fase 13 (L1/L4): arco, flechas, materiales y cubos en el creativo
	I.BOW,
	I.ARROW,
	I.FLINT,
	I.FEATHER,
	I.BUCKET,
	I.WATER_BUCKET,
	// Fase 21 (C1): leche (ordeñar la vaca) y huevo (pone la gallina)
	I.MILK,
	I.EGG,
	I.LAVA_BUCKET,
	// Fase 21.5 (B4): botellas (vidrio y miel)
	I.GLASS_BOTTLE,
	I.HONEY_BOTTLE,
	// Fase 21.5 (C1/C4/C5): horno de fundición, camas de colores y concreto
	B.BLAST_FURNACE,
	B.BED_WHITE,
	B.BED_ORANGE,
	B.BED_MAGENTA,
	B.BED_LIGHT_BLUE,
	B.BED_YELLOW,
	B.BED_LIME,
	B.BED_PINK,
	B.BED_GRAY,
	B.BED_LIGHT_GRAY,
	B.BED_CYAN,
	B.BED_PURPLE,
	B.BED_BLUE,
	B.BED_BROWN,
	B.BED_GREEN,
	B.BED_RED,
	B.BED_BLACK,
	...Object.values(B).filter(
		(v) => v >= B.CONCRETE_WHITE && v <= B.CONCRETE_BLACK
	), // 16 concreto
	...Object.values(B).filter(
		(v) => v >= B.CONCRETE_POWDER_WHITE && v <= B.CONCRETE_POWDER_BLACK
	), // 16 polvo de concreto
	// Fase 21.5 (E2/E3): lanas nuevas y bloques decorativos 1.21.5
	B.GRAY_WOOL,
	B.BLACK_WOOL,
	B.BROWN_WOOL,
	B.FIREFLY_BUSH,
	B.LEAF_LITTER,
	B.WILDFLOWERS,
	B.BUSH,
	B.SHORT_DRY_GRASS,
	B.TALL_DRY_GRASS,
	B.CACTUS_FLOWER,
	// Fase 21.5 (D1/D3): Trial Chambers — bóveda decorativa y núcleo pesado
	B.VAULT,
	B.HEAVY_CORE,
	// Fase 21.5 (F1/F3): Pale Garden y Corazón Crujiente
	B.PALE_OAK_LOG,
	B.PALE_OAK_LEAVES,
	B.PALE_OAK_PLANKS,
	B.PALE_MOSS_BLOCK,
	B.PALE_MOSS,
	B.CREAKING_HEART,
	// Fase 21.5 (D4): familia de cobre y tuff (1.21)
	B.COPPER_BLOCK,
	B.COPPER_STAIRS,
	B.COPPER_SLAB,
	B.COPPER_DOOR,
	B.TUFF,
	B.CALCITE,
	B.POLISHED_TUFF,
	B.TUFF_BRICKS,
	// Fase 23 (A1): Lush Caves
	B.MOSS_BLOCK,
	B.GLOW_BERRIES,
	B.AZALEA
];
// Todos los ítems/armas/herramientas del juego (para el picker creativo).
const ALL_TOOLS_AND_ARMOR = [
	...Object.values(I).filter((v) => v >= 200 && v <= 239), // herramientas + armadura (incl. oro/malla, Fase 13 L5)
	...Object.values(I).filter((v) => v >= 240 && v <= 244), // azadas (Fase 9, Bloque C)
	I.FISHING_ROD, // Fase 21.5 (A1): caña de pescar en el picker creativo
	I.SHIELD, // Fase 21.5 (C2): escudo (no se apila, lleva durabilidad propia)
	I.TOTEM_OF_UNDYING, // Fase 21.5 (C3): tótem de la inmortalidad (no se apila)
	I.MACE // Fase 21.5 (D3): maza — arma de Trial Chambers, no se apila
];

module.exports = {
	XP_PER_LEVEL,
	xpToNext,
	levelFromXp,
	xpIntoLevel,
	MOB_XP,
	ORE_XP,
	ORE_DROP,
	ORE_TIER,
	PICKAXE_TIER,
	BREED_FOOD,
	CREATIVE_ITEMS,
	ALL_TOOLS_AND_ARMOR
};
