// @ts-check
"use strict";

// ============================================================
// MINERÍA: DUREZAS, VELOCIDAD Y COSECHA (split desde constants.js)
// ============================================================
const { B, I } = require("./constants-ids.js");
const { ORE_TIER, PICKAXE_TIER } = require("./constants-progression.js");
const {
	isPickaxe,
	isAxe,
	isShovel,
	isSword
} = require("./constants-blocks.js");
const { isConcrete, isConcretePowder } = require("./constants-ids.js");
// ============================================================
// MINERÍA FINA (Fase 6): dureza por bloque y velocidad según
// herramienta. Tiempo de rotura = BLOCK_HARDNESS / miningSpeed
// (a mano o con herramienta equivocada: x1 → lento). Drop
// condicional estilo Minecraft: piedra/minerales solo sueltan
// drop con pico; el resto siempre. Fuente de verdad del servidor;
// el cliente solo pinta las grietas (block_break_progress).
// ============================================================
// Dureza en SEGUNDOS rompiendo a mano.
// Durezas estilo Minecraft (segundos a mano; Fase 9, Bloque C: ajustadas a MC
// — la espada NO mina y cada categoría usa su herramienta).
const BLOCK_HARDNESS = {
	[B.WHEAT]: 0.05, // los cultivos se rompen al instante
	[B.TALL_GRASS]: 0.05,
	[B.POPPY]: 0.05,
	[B.DANDELION]: 0.05,
	[B.TORCH]: 0.1,
	// Fase 21.5 (B2): la linterna se rompe al instante como la antorcha.
	[B.LANTERN]: 0.1,
	[B.BED]: 0.2,
	[B.OAK_LEAVES]: 0.2,
	[B.BIRCH_LEAVES]: 0.2,
	[B.SPRUCE_LEAVES]: 0.2,
	[B.JUNGLE_LEAVES]: 0.2, // Fase 11 (Bloque B)
	[B.VINES]: 0.05, // Fase 11 (Bloque B): las lianas se rompen al instante
	// Fase 21.5 (B3): el bambú se rompe al instante (planta); los tablones de
	// bambú dureza de madera; el andamio es ligero y se rompe al instante.
	[B.BAMBOO]: 0.05,
	[B.BAMBOO_PLANKS]: 2.0,
	[B.SCAFFOLDING]: 0.05,
	[B.GLASS]: 0.3,
	[B.SNOW]: 0.2,
	[B.SAND]: 0.5,
	[B.GRAVEL]: 0.6, // Fase 10 (D1) + Fase 13 (paridad B5): MC dureza 0.6 (antes 0.4)
	[B.TNT]: 0.05, // Fase 10 (D2): se rompe al instante (como en MC)
	[B.GRASS]: 0.6,
	[B.DIRT]: 0.5, // Fase 13 (paridad B5): MC dureza 0.5 (antes 0.75)
	[B.FARMLAND]: 0.6,
	[B.WOOL]: 0.8,
	[B.RED_WOOL]: 0.8,
	[B.YELLOW_WOOL]: 0.8,
	[B.WHITE_WOOL]: 0.8,
	[B.BLACK_WOOL]: 0.8,
	[B.BROWN_WOOL]: 0.8,
	[B.GRAY_WOOL]: 0.8,
	// Fase 21.5 (C4): camas de colores — misma dureza que la cama base.
	[B.BED_WHITE]: 0.2,
	[B.BED_ORANGE]: 0.2,
	[B.BED_MAGENTA]: 0.2,
	[B.BED_LIGHT_BLUE]: 0.2,
	[B.BED_YELLOW]: 0.2,
	[B.BED_LIME]: 0.2,
	[B.BED_PINK]: 0.2,
	[B.BED_GRAY]: 0.2,
	[B.BED_LIGHT_GRAY]: 0.2,
	[B.BED_CYAN]: 0.2,
	[B.BED_PURPLE]: 0.2,
	[B.BED_BLUE]: 0.2,
	[B.BED_BROWN]: 0.2,
	[B.BED_GREEN]: 0.2,
	[B.BED_RED]: 0.2,
	[B.BED_BLACK]: 0.2,
	// Fase 21.5 (C1): horno de fundición — misma dureza que el horno (3.5)
	[B.BLAST_FURNACE]: 3.5,
	// Fase 21.5 (E3): bloques decorativos — se rompen al instante (como plantas)
	[B.FIREFLY_BUSH]: 0.05,
	[B.LEAF_LITTER]: 0.05,
	[B.WILDFLOWERS]: 0.05,
	[B.BUSH]: 0.05,
	[B.SHORT_DRY_GRASS]: 0.05,
	[B.TALL_DRY_GRASS]: 0.05,
	[B.CACTUS_FLOWER]: 0.05,
	[B.PLANKS]: 2.0,
	[B.OAK_LOG]: 2.0,
	[B.BIRCH_LOG]: 2.0,
	[B.SPRUCE_LOG]: 2.0,
	[B.JUNGLE_LOG]: 2.0, // Fase 11 (Bloque B)
	[B.CRAFTING_TABLE]: 2.5,
	[B.CHEST]: 2.5,
	[B.FURNACE]: 3.5,
	[B.STONE]: 1.5,
	[B.COBBLESTONE]: 2.0,
	[B.MOSSY_COBBLESTONE]: 2.0,
	// Fase 21.5 (B1): granito/diorita/andesita y pulidas — dureza de piedra
	// (1.5) como MC; sueltan el bloque a sí mismos con pico.
	[B.GRANITE]: 1.5,
	[B.DIORITE]: 1.5,
	[B.ANDESITE]: 1.5,
	[B.POLISHED_GRANITE]: 1.5,
	[B.POLISHED_DIORITE]: 1.5,
	[B.POLISHED_ANDESITE]: 1.5,
	[B.COAL_ORE]: 3.0,
	[B.IRON_ORE]: 3.0,
	[B.GOLD_ORE]: 3.0,
	[B.REDSTONE_ORE]: 3.0,
	[B.EMERALD_ORE]: 3.0,
	[B.DIAMOND_ORE]: 3.0,
	// Fase 22 (A3): deepslate — dureza 3.0 (MC), pico de piedra+ para minar.
	[B.DEEPSLATE]: 3.0,
	// Fase 22 (A5): mena de cobre — dureza 3.0 (como otras menas).
	[B.COPPER_ORE]: 3.0,
	// Fase 22 (C1): sculk — blando como MC (0.6 a mano); la vena aún menos.
	[B.SCULK]: 0.6,
	[B.SCULK_VEIN]: 0.2,
	// Fase 23 (A4): tuff y calcita — decorativos subterráneos.
	[B.TUFF]: 1.5,
	[B.CALCITE]: 0.75,
	// Fase 23 (A1): Lush Caves
	[B.MOSS_BLOCK]: 0.6,
	// Fase 24 (Nether)
	[B.OBSIDIAN]: 50,
	[B.PORTAL]: -1,
	[B.NETHERRACK]: 0.4,
	[B.SOUL_SAND]: 0.5,
	[B.SOUL_SOIL]: 0.5,
	[B.GLOWSTONE]: 0.3,
	[B.NETHER_BRICKS]: 2.0,
	[B.MAGMA_BLOCK]: 0.5,
	[B.BASALT]: 1.25,
	[B.BLACKSTONE]: 1.5,
	[B.CRIMSON_NYLIUM]: 0.4,
	[B.WARPED_NYLIUM]: 0.4,
	[B.CRIMSON_FUNGUS]: 0,
	[B.WARPED_FUNGUS]: 0,
	[B.CRIMSON_ROOTS]: 0,
	[B.WARPED_ROOTS]: 0,
	[B.SHROOMLIGHT]: 1.0,
	[B.NETHER_WART_BLOCK]: 1.0,
	[B.WARPED_WART_BLOCK]: 1.0,
	[B.GLOW_BERRIES]: 0.1,
	[B.AZALEA]: 0.1,
	// Fase 13 (L2/L3): durezas estilo MC — puertas 3 (madera) / 5 (hierro),
	// escaleras 2 (madera) / 2 (piedra), losas 2, vallas 2, portón 2.
	[B.OAK_DOOR]: 3.0,
	[B.IRON_DOOR]: 5.0,
	[B.OAK_STAIRS]: 2.0,
	[B.STONE_STAIRS]: 2.0,
	[B.OAK_SLAB]: 2.0,
	[B.STONE_SLAB]: 2.0,
	[B.OAK_FENCE]: 2.0,
	[B.OAK_FENCE_GATE]: 2.0,
	// Fase 21.5 (B3): bambú 0.05 (instante), tablones de bambú 2.0 (madera),
	// andamio 0.05 (instante).
	[B.BAMBOO]: 0.05,
	[B.BAMBOO_PLANKS]: 2.0,
	[B.SCAFFOLDING]: 0.05,
	// Fase 21.5 (B4): colmenas y bloque de miel — dureza 1.5 (madera en MC;
	// simplificación):
	[B.BEE_NEST]: 1.5,
	[B.BEE_HIVE]: 1.5,
	[B.HONEY_BLOCK]: 1.5,
	// Fase 21.5 (B5): coral y algas — se rompen al instante (plantas).
	[B.CORAL_FAN]: 0.05,
	[B.KELP]: 0.05,
	[B.SEAGRASS]: 0.05,
	// Fase 21.5 (C5): concreto sólido (1.8, MC) y polvo (0.5, como arena).
	// El polvo cae con gravedad y se convierte en concreto al tocar agua.
	[B.CONCRETE_WHITE]: 1.8,
	[B.CONCRETE_ORANGE]: 1.8,
	[B.CONCRETE_MAGENTA]: 1.8,
	[B.CONCRETE_LIGHT_BLUE]: 1.8,
	[B.CONCRETE_YELLOW]: 1.8,
	[B.CONCRETE_LIME]: 1.8,
	[B.CONCRETE_PINK]: 1.8,
	[B.CONCRETE_GRAY]: 1.8,
	[B.CONCRETE_LIGHT_GRAY]: 1.8,
	[B.CONCRETE_CYAN]: 1.8,
	[B.CONCRETE_PURPLE]: 1.8,
	[B.CONCRETE_BLUE]: 1.8,
	[B.CONCRETE_BROWN]: 1.8,
	[B.CONCRETE_GREEN]: 1.8,
	[B.CONCRETE_RED]: 1.8,
	[B.CONCRETE_BLACK]: 1.8,
	[B.CONCRETE_POWDER_WHITE]: 0.5,
	[B.CONCRETE_POWDER_ORANGE]: 0.5,
	[B.CONCRETE_POWDER_MAGENTA]: 0.5,
	[B.CONCRETE_POWDER_LIGHT_BLUE]: 0.5,
	[B.CONCRETE_POWDER_YELLOW]: 0.5,
	[B.CONCRETE_POWDER_LIME]: 0.5,
	[B.CONCRETE_POWDER_PINK]: 0.5,
	[B.CONCRETE_POWDER_GRAY]: 0.5,
	[B.CONCRETE_POWDER_LIGHT_GRAY]: 0.5,
	[B.CONCRETE_POWDER_CYAN]: 0.5,
	[B.CONCRETE_POWDER_PURPLE]: 0.5,
	[B.CONCRETE_POWDER_BLUE]: 0.5,
	[B.CONCRETE_POWDER_BROWN]: 0.5,
	[B.CONCRETE_POWDER_GREEN]: 0.5,
	[B.CONCRETE_POWDER_RED]: 0.5,
	[B.CONCRETE_POWDER_BLACK]: 0.5,
	// Fase 21.5 (F1): Pale Garden — tronco y tablones (2.0, como roble),
	// musgo bloque (0.1, suave como tierra), musgo planta (0.05, al instante),
	// hojas (0.2, como hojas normales), corazón crujiente (2.0, madera dura).
	[B.PALE_OAK_LOG]: 2.0,
	[B.PALE_OAK_LEAVES]: 0.2,
	[B.PALE_OAK_PLANKS]: 2.0,
	[B.PALE_MOSS_BLOCK]: 0.1,
	[B.PALE_MOSS]: 0.05,
	[B.CREAKING_HEART]: 2.0,
	// Fase 21.5 (D4): familia de cobre y tuff — durezas estilo MC (cobre 3.0,
	// tuff 1.5). Las escaleras/losas/puerta de cobre comparten la dureza del
	// bloque base; la puerta de cobre es metálica (5.0, como la de hierro).
	[B.COPPER_BLOCK]: 3.0,
	[B.COPPER_STAIRS]: 3.0,
	[B.COPPER_SLAB]: 3.0,
	[B.COPPER_DOOR]: 5.0,
	[B.TUFF]: 1.5,
	[B.POLISHED_TUFF]: 1.5,
	[B.TUFF_BRICKS]: 1.5,
	// Fase 21.5 (D6): jukebox (2.0, como cofre), pintura (0, como planta),
	// note block (0.5, como arena — se rompe fácil).
	[B.JUKEBOX]: 2.0,
	[B.PAINTING]: 0,
	[B.NOTE_BLOCK]: 0.5,
	// Fase 21.5 (D1): el núcleo pesado es un tesoro de piedra densa (dureza
	// alta, se mina con pico para dropear el ítem de la maza — D3).
	[B.HEAVY_CORE]: 15.0,
	// Fase 22 (B1): amatista — bloque sólido (dureza 1.5 como piedra suave;
	// MC: deepslate 3.0, amatista 1.5). Cluster no tiene dureza (se rompe
	// con la mano, como una planta).
	[B.AMETHYST_BLOCK]: 1.5,
	// El VAULT decorativo se rompe con la mano (dureza baja, como la
	// piedra blanda — la cámara no se destruye con pico).
	[B.VAULT]: 1.5
};
// Velocidad por material (multiplicador sobre la dureza): madera 2x,
// piedra 4x, hierro 6x, oro 12x (rápida pero frágil), diamante 8x.
const TOOL_TIER_SPEED = {
	[I.WOODEN_PICKAXE]: 2,
	[I.STONE_PICKAXE]: 4,
	[I.IRON_PICKAXE]: 6,
	[I.GOLDEN_PICKAXE]: 12,
	[I.DIAMOND_PICKAXE]: 8,
	[I.WOODEN_AXE]: 2,
	[I.STONE_AXE]: 4,
	[I.IRON_AXE]: 6,
	[I.GOLDEN_AXE]: 12,
	[I.DIAMOND_AXE]: 8,
	[I.WOODEN_SHOVEL]: 2,
	[I.STONE_SHOVEL]: 4,
	[I.IRON_SHOVEL]: 6,
	[I.GOLDEN_SHOVEL]: 12,
	[I.DIAMOND_SHOVEL]: 8
};
// La espada NO mina (Fase 9, Bloque C): no tiene tier en TOOL_TIER_SPEED y
// miningSpeed le devuelve 1; además no cosecha nada (canHarvest false).
// Herramienta correcta por categoría de bloque.
const CATEGORY_TOOL = {
	stone: "pickaxe",
	ore: "pickaxe",
	wood: "axe",
	dirt: "shovel",
	sand: "shovel",
	snow: "shovel"
};
const BLOCK_CATEGORY = {
	[B.STONE]: "stone",
	[B.DEEPSLATE]: "stone",
	[B.COBBLESTONE]: "stone",
	[B.MOSSY_COBBLESTONE]: "stone",
	// Fase 21.5 (B1): las piedras pulidas se minan con pico (categoría stone)
	[B.GRANITE]: "stone",
	[B.DIORITE]: "stone",
	[B.ANDESITE]: "stone",
	[B.POLISHED_GRANITE]: "stone",
	[B.POLISHED_DIORITE]: "stone",
	[B.POLISHED_ANDESITE]: "stone",
	[B.COAL_ORE]: "ore",
	[B.IRON_ORE]: "ore",
	[B.GOLD_ORE]: "ore",
	[B.DIAMOND_ORE]: "ore",
	[B.REDSTONE_ORE]: "ore",
	[B.EMERALD_ORE]: "ore",
	[B.OAK_LOG]: "wood",
	[B.BIRCH_LOG]: "wood",
	[B.SPRUCE_LOG]: "wood",
	[B.JUNGLE_LOG]: "wood", // Fase 11 (Bloque B)
	[B.GRASS]: "dirt",
	[B.DIRT]: "dirt",
	[B.FARMLAND]: "dirt",
	[B.SAND]: "sand",
	[B.SNOW]: "snow",
	// Fase 13 (L2/L3): las puertas se rompen mejor con hacha (madera) o pico
	// (hierro); simplificado: hacha para las de madera, pico para hierro.
	[B.OAK_DOOR]: "wood",
	[B.IRON_DOOR]: "stone",
	[B.OAK_STAIRS]: "wood",
	[B.STONE_STAIRS]: "stone",
	[B.OAK_SLAB]: "wood",
	[B.STONE_SLAB]: "stone",
	[B.OAK_FENCE]: "wood",
	[B.OAK_FENCE_GATE]: "wood",
	// Fase 21.5 (B3): tablones de bambú se minan con hacha (categoría wood).
	// El bambú y el andamio no tienen categoría (se rompen a mano, como las
	// plantas → la espada no cosecha, el resto sí).
	[B.BAMBOO_PLANKS]: "wood",
	// Fase 21.5 (C5): concreto sólido → pico (stone), polvo → pala (sand, como arena).
	[B.CONCRETE_WHITE]: "stone",
	[B.CONCRETE_ORANGE]: "stone",
	[B.CONCRETE_MAGENTA]: "stone",
	[B.CONCRETE_LIGHT_BLUE]: "stone",
	[B.CONCRETE_YELLOW]: "stone",
	[B.CONCRETE_LIME]: "stone",
	[B.CONCRETE_PINK]: "stone",
	[B.CONCRETE_GRAY]: "stone",
	[B.CONCRETE_LIGHT_GRAY]: "stone",
	[B.CONCRETE_CYAN]: "stone",
	[B.CONCRETE_PURPLE]: "stone",
	[B.CONCRETE_BLUE]: "stone",
	[B.CONCRETE_BROWN]: "stone",
	[B.CONCRETE_GREEN]: "stone",
	[B.CONCRETE_RED]: "stone",
	[B.CONCRETE_BLACK]: "stone",
	[B.CONCRETE_POWDER_WHITE]: "sand",
	[B.CONCRETE_POWDER_ORANGE]: "sand",
	[B.CONCRETE_POWDER_MAGENTA]: "sand",
	[B.CONCRETE_POWDER_LIGHT_BLUE]: "sand",
	[B.CONCRETE_POWDER_YELLOW]: "sand",
	[B.CONCRETE_POWDER_LIME]: "sand",
	[B.CONCRETE_POWDER_PINK]: "sand",
	[B.CONCRETE_POWDER_GRAY]: "sand",
	[B.CONCRETE_POWDER_LIGHT_GRAY]: "sand",
	[B.CONCRETE_POWDER_CYAN]: "sand",
	[B.CONCRETE_POWDER_PURPLE]: "sand",
	[B.CONCRETE_POWDER_BLUE]: "sand",
	[B.CONCRETE_POWDER_BROWN]: "sand",
	[B.CONCRETE_POWDER_GREEN]: "sand",
	[B.CONCRETE_POWDER_RED]: "sand",
	[B.CONCRETE_POWDER_BLACK]: "sand",
	// Fase 21.5 (F1): Pale Garden — roble pálido y musgo.
	[B.PALE_OAK_LOG]: "wood",
	[B.PALE_OAK_LEAVES]: null,
	[B.PALE_OAK_PLANKS]: "wood",
	[B.PALE_MOSS_BLOCK]: "dirt",
	[B.PALE_MOSS]: null,
	[B.CREAKING_HEART]: "wood",
	[B.COPPER_BLOCK]: "stone",
	[B.COPPER_STAIRS]: "stone",
	[B.COPPER_SLAB]: "stone",
	[B.COPPER_DOOR]: "stone",
	[B.TUFF]: "stone",
	[B.POLISHED_TUFF]: "stone",
	[B.TUFF_BRICKS]: "stone",
	// Fase 21.5 (D6): jukebox (madera, como cofre), pintura (null, mano),
	// note block (madera, como tambor).
	[B.JUKEBOX]: "wood",
	[B.PAINTING]: null,
	[B.NOTE_BLOCK]: "wood",
	// Fase 21.5 (D1): el núcleo pesado es piedra densa — pico (stone).
	[B.HEAVY_CORE]: "stone",
	// Fase 22 (B1): amatista bloque → pico (stone); cluster → mano.
	[B.AMETHYST_BLOCK]: "stone",
	// Fase 22 (C1): sculk suena húmedo/esponjoso — material dirt (el más
	// cercano del mapa actual); la vena igual.
	[B.SCULK]: "dirt",
	[B.SCULK_VEIN]: "dirt",
	// Fase 23 (A4): tuff y calcita — roca, requieren pico.
	[B.TUFF]: "stone",
	[B.CALCITE]: "stone",
	// Fase 23 (A1): Lush Caves
	[B.MOSS_BLOCK]: "dirt",
	[B.OBSIDIAN]: "stone",
	[B.NETHERRACK]: "stone",
	[B.SOUL_SAND]: "dirt",
	[B.SOUL_SOIL]: "dirt",
	[B.GLOWSTONE]: "stone",
	[B.NETHER_BRICKS]: "stone",
	[B.MAGMA_BLOCK]: "stone",
	[B.BASALT]: "stone",
	[B.BLACKSTONE]: "stone",
	[B.CRIMSON_NYLIUM]: "stone",
	[B.WARPED_NYLIUM]: "stone",
	[B.SHROOMLIGHT]: "wood",
	[B.NETHER_WART_BLOCK]: "wood",
	[B.WARPED_WART_BLOCK]: "wood",
	[B.GLOW_BERRIES]: null,
	[B.AZALEA]: null
};
const toolCategoryOf = (id) =>
	isPickaxe(id)
		? "pickaxe"
		: isAxe(id)
			? "axe"
			: isShovel(id)
				? "shovel"
				: null;
// Velocidad efectiva (x1 con la mano o la herramienta equivocada: lento).
function miningSpeed(tool, block) {
	const tier = TOOL_TIER_SPEED[tool];
	if (!tier) return 1;
	const cat = BLOCK_CATEGORY[block];
	if (!cat || CATEGORY_TOOL[cat] !== toolCategoryOf(tool)) return 1;
	return tier;
}
// Segundos que tarda en romperse el bloque con esa herramienta.
function breakSeconds(tool, block) {
	return (BLOCK_HARDNESS[block] ?? 0.6) / miningSpeed(tool, block);
}
// ¿Suelta drop con la herramienta/mano actual? (piedra/minerales: solo pico)
// Fase 9 (Bloque C): la ESPADA no cosecha NADA (en Minecraft rompe bloques
// pero no sueltan item) — el resto de herramientas cosechan lo suyo.
// Fase 14 (Bloque B): los minerales además exigen un TIER mínimo de pico
// (PICKAXE_TIER vs ORE_TIER): minerales de hierro/oro → pico de piedra,
// redstone/diamante/esmeralda → pico de hierro.
function canHarvest(tool, block) {
	if (isSword(tool)) return false;
	if (
		block === B.STONE ||
		block === B.COBBLESTONE ||
		block === B.MOSSY_COBBLESTONE ||
		// Fase 21.5 (B1): granito/diorita/andesita y pulidas se minan con pico
		// (como la piedra; sueltan el bloque a sí mismos en players.js).
		block === B.GRANITE ||
		block === B.DIORITE ||
		block === B.ANDESITE ||
		block === B.POLISHED_GRANITE ||
		block === B.POLISHED_DIORITE ||
		block === B.POLISHED_ANDESITE ||
		// Fase 21.5 (B4): el bloque de miel se mina con pico (como la piedra).
		block === B.HONEY_BLOCK ||
		// Fase 21.5 (C1): horno y horno de fundición requieren pico.
		block === B.FURNACE ||
		block === B.BLAST_FURNACE ||
		// Fase 21.5 (C5): concreto sólido requiere pico (categoría stone).
		isConcrete(block) ||
		// Fase 21.5 (D4): familia de cobre y tuff — bloques de piedra/metal
		// que requieren pico para soltar el bloque a sí mismos.
		block === B.COPPER_BLOCK ||
		block === B.COPPER_STAIRS ||
		block === B.COPPER_SLAB ||
		block === B.COPPER_DOOR ||
		block === B.TUFF ||
		block === B.POLISHED_TUFF ||
		block === B.TUFF_BRICKS ||
		// Fase 21.5 (D1): el núcleo pesado (tesoro de las Trial Chambers) se
		// mina con pico y suelta el ítem 181 (ingrediente de la maza, D3).
		block === B.HEAVY_CORE
	)
		return isPickaxe(tool);
	if (isConcretePowder(block)) return true; // polvo de concreto: como arena (mano/pala)
	if (ORE_TIER[block] !== undefined) {
		if (!isPickaxe(tool)) return false;
		return (PICKAXE_TIER[tool] ?? 0) >= ORE_TIER[block];
	}
	if (block === B.GLASS) return false; // el vidrio no suelta item sin Silk Touch (simplificado)
	return true;
}

module.exports = {
	BLOCK_HARDNESS,
	TOOL_TIER_SPEED,
	miningSpeed,
	breakSeconds,
	canHarvest
};
