// @ts-check
"use strict";

// ============================================================
// PREDICADOS DE BLOQUES E ÍTEMS, COMBUSTIBLE Y COMIDA
// (split por dominio desde constants.js; fachada intacta allí).
// ============================================================
const { B, I, isBed } = require("./constants-ids.js");
const NOT_MINEABLE = new Set([B.AIR, B.BEDROCK, B.WATER, B.LAVA, B.PORTAL]); // agua/lava no se pueden romper a mano (sin cubo); portal no minable
// Bloques NO sólidos (Fase 9): cultivos, hierba alta y flores se atraviesan
// y se rompen al instante (como plantas).
const NON_SOLID_PLANTS = new Set([
	B.WHEAT,
	B.TALL_GRASS,
	B.POPPY,
	B.DANDELION,
	B.VINES, // Fase 11 (Bloque B): las lianas cuelgan y se atraviesan (como las plantas)
	// Fase 21.5 (B3): el bambú es una planta alta (se atraviesa) y el andamio
	// un bloque no sólido (se sube por dentro, como en MC simplificado).
	B.BAMBOO,
	B.SCAFFOLDING,
	// Fase 21.5 (B5): coral y algas — plantas subacuáticas (se atraviesan y
	// nadan sobre ellas, como las demás plantas).
	B.CORAL_FAN,
	B.KELP,
	B.SEAGRASS,
	// Fase 21.5 (E3): bloques decorativos — todos no sólidos (cross-quad)
	B.FIREFLY_BUSH,
	B.LEAF_LITTER,
	B.WILDFLOWERS,
	B.BUSH,
	B.SHORT_DRY_GRASS,
	B.TALL_DRY_GRASS,
	B.CACTUS_FLOWER,
	// Fase 21.5 (F1): alfombra de musgo pálido (cross, como la hierba alta).
	B.PALE_MOSS,
	// Fase 21.5 (D6): la pintura es un bloque decorativo en pared (se atraviesa).
	B.PAINTING,
	// Fase 22 (B1): el cluster de amatista es un cristal que crece dentro de
	// las geodas — no es sólido (se atraviesa como una planta, MC).
	B.AMETHYST_CLUSTER,
	// Fase 23 (A1): las bayas luminosas y la azalea son vegetación de Lush
	// Caves (cross-quad: se atraviesan y se rompen al instante).
	B.GLOW_BERRIES,
	B.AZALEA,
	// Fase 24 (Nether): vegetación no sólida
	B.CRIMSON_FUNGUS,
	B.WARPED_FUNGUS,
	B.CRIMSON_ROOTS,
	B.WARPED_ROOTS
]);
// Sólido para física/validación: el agua no es sólida (se nada en ella), la
// antorcha/cama tampoco (se atraviesan) y las plantas (Fase 9) tampoco.
// Fase 13 (L2/L3): bloques con COLISIÓN POR FORMA (la física consulta la
// forma real, no la celda completa):
//  - losa: sólida solo en la mitad inferior de la celda (media caja);
//  - escalera: sólida solo en el escalón inferior (el superior se sube);
//  - valla: sólida en la celda (no se atraviesa) aunque visualmente se vea
//    a través (como en MC).
//  - puerta/portón: la SOLIDEZ depende del estado (cerrada sólida, abierta
//    no) — lo resuelve world.isSolidAt/state.doors, no esta función pura.
const SHAPED_SOLIDS = new Set([
	B.OAK_SLAB,
	B.STONE_SLAB,
	B.OAK_STAIRS,
	B.STONE_STAIRS,
	// Fase 21.5 (D4): losas y escaleras de cobre — misma colisión por forma
	// que las de madera/piedra (media caja / escalón).
	B.COPPER_SLAB,
	B.COPPER_STAIRS
]);
const isSolidBlock = (id) =>
	id !== B.AIR &&
	id !== B.WATER &&
	id !== B.LAVA &&
	id !== B.TORCH &&
	// Fase 21.5 (B2): la linterna no es sólida (se atraviesa, como la antorcha).
	id !== B.LANTERN &&
	// Fase 24: portal no sólido (se atraviesa para teletransporte)
	id !== B.PORTAL &&
	// Fase 21.5 (C4): las 16 camas de colores + la cama base no son sólidas
	// (isSolidBlock se define antes que isBed; solo se invoca en runtime).
	!isBed(id) &&
	!NON_SOLID_PLANTS.has(id);
// Fase 13 (L2/L3): puertas y portones (el estado de apertura decide la
// solidez; ver state.doors y world.isSolidAt).
const isDoor = (id) =>
	id === B.OAK_DOOR ||
	id === B.IRON_DOOR ||
	id === B.OAK_FENCE_GATE ||
	id === B.COPPER_DOOR; // Fase 21.5 (D4): puerta de cobre (metálica)
const FUEL_ITEMS = new Set([
	B.OAK_LOG,
	B.BIRCH_LOG,
	B.SPRUCE_LOG,
	B.JUNGLE_LOG,
	B.PLANKS,
	I.COAL, // Fase 14 (Bloque B): el carbón también arde
	// Fase 18 (C-4): el carbón vegetal arde igual que el carbón (1600 t, MC)
	I.CHARCOAL,
	I.STICK
]);
// Fase 16 (D1): ticks de fundido por unidad de combustible (paridad MC). El
// horno consume la unidad real (fuelCount) y se apaga al agotar sus ticks.
const FUEL_TICKS = {
	[B.OAK_LOG]: 300,
	[B.BIRCH_LOG]: 300,
	[B.SPRUCE_LOG]: 300,
	[B.JUNGLE_LOG]: 300,
	[B.PLANKS]: 300,
	[I.COAL]: 1600, // un carbón funde 8 ítems de 200 ticks
	[I.CHARCOAL]: 1600, // Fase 18 (C-4): carbón vegetal, mismo poder que el carbón
	[I.STICK]: 100
};

// ============================================================
// COMIDA (valores de hambre y saturación por ítem, escala 0-20)
// La cocinada restaura más que la cruda, como en Minecraft.
// ============================================================
const FOOD_VALUES = {
	[I.BEEF]: { food: 3, saturation: 1.8 },
	[I.PORKCHOP]: { food: 3, saturation: 1.8 },
	[I.CHICKEN]: { food: 2, saturation: 1.2 },
	[I.MUTTON]: { food: 2, saturation: 1.2 },
	[I.COOKED_BEEF]: { food: 8, saturation: 12.8 },
	[I.COOKED_PORKCHOP]: { food: 8, saturation: 12.8 },
	[I.COOKED_CHICKEN]: { food: 6, saturation: 7.2 },
	[I.COOKED_MUTTON]: { food: 6, saturation: 9.6 },
	[I.RABBIT]: { food: 3, saturation: 1.8 },
	// Fase 14 (Bloque B): conejo asado 5/6 (antes 8/12.8, igualaba al bistec).
	[I.COOKED_RABBIT]: { food: 5, saturation: 6 },
	// Fase 9 (Bloque F): pan y pescado (crudo/cocinado), valores estilo MC
	[I.BREAD]: { food: 5, saturation: 6 },
	[I.COD]: { food: 2, saturation: 0.4 },
	[I.COOKED_COD]: { food: 5, saturation: 6 },
	// Fase 18 (C-3): zanahoria y patata ahora son COMIDA (antes solo cría/
	// creativo). Valores MC Java: zanahoria 3/3,6, patata 1/0,6, patata al
	// horno 5/6 (paridad tabla #8).
	[I.CARROT]: { food: 3, saturation: 3.6 },
	[I.POTATO]: { food: 1, saturation: 0.6 },
	[I.BAKED_POTATO]: { food: 5, saturation: 6 },
	// Fase 21.5 (B4): botella de miel 6/1.2 (paridad MC Java).
	[I.HONEY_BOTTLE]: { food: 6, saturation: 2.4 } // Fase 21.6 P4: MC real
};
const isFood = (id) => !!FOOD_VALUES[id];
const isPickaxe = (id) => id >= 200 && id <= 204;
const isAxe = (id) => id >= 205 && id <= 209;
const isShovel = (id) => id >= 210 && id <= 214;
const isSword = (id) => id >= 215 && id <= 219;
const isHoe = (id) => id >= 240 && id <= 244;

const isBucket = (id) =>
	id === I.BUCKET || id === I.WATER_BUCKET || id === I.LAVA_BUCKET;

module.exports = {
	NOT_MINEABLE,
	NON_SOLID_PLANTS,
	SHAPED_SOLIDS,
	isSolidBlock,
	isDoor,
	FUEL_ITEMS,
	FUEL_TICKS,
	FOOD_VALUES,
	isFood,
	isPickaxe,
	isAxe,
	isShovel,
	isSword,
	isHoe,
	isBucket
};
