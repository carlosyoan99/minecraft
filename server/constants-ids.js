// @ts-check
"use strict";

// ============================================================
// IDs DE BLOQUES E ÍTEMS (fuente de verdad; sincronizar con public/constants.js)
// Parte de constants.js (split por dominio, fachada intacta en constants.js).
// ============================================================
// ============================================================
// BLOQUES E ÍTEMS (fuente de verdad de IDs; sincronizar con public/constants.js)
// ============================================================
const B = {
	AIR: 0,
	DIRT: 1,
	GRASS: 2,
	STONE: 3,
	OAK_LOG: 4,
	OAK_LEAVES: 5,
	SAND: 6,
	PLANKS: 7,
	COBBLESTONE: 8,
	COAL_ORE: 9,
	IRON_ORE: 10,
	GOLD_ORE: 11,
	DIAMOND_ORE: 12,
	REDSTONE_ORE: 13,
	EMERALD_ORE: 14,
	CRAFTING_TABLE: 15,
	FURNACE: 16,
	GLASS: 17,
	WOOL: 18,
	BEDROCK: 19,
	WATER: 20, // no sólido: se puede nadar (Fase 4)
	SNOW: 21, // superficie de tundra y cumbres de montaña (Fase 4)
	CHEST: 22, // bloque de almacenamiento con inventario propio (27 slots, Fase 6)
	TORCH: 23, // no sólido: se atraviesa; iluminación dinámica por bloque (Fase 6)
	BED: 24, // no sólido: se atraviesa; clic derecho de noche para dormir (Fase 7)
	LAVA: 25, // no sólido como el agua: pozos de lava decorativos en superficie (Fase 7)
	// Fase 9 (Bloque C/F): cultivos y materiales nuevos
	FARMLAND: 26, // tierra arada con azada (no se coloca a mano)
	WHEAT: 27, // cultivo de trigo (no sólido; crece por estado en state.crops)
	// Fase 9 (Bloque F): variedad de árboles (abedul y pino)
	BIRCH_LOG: 28,
	BIRCH_LEAVES: 29,
	SPRUCE_LOG: 30,
	SPRUCE_LEAVES: 31,
	// Fase 9 (Bloque F): estructuras y decoración
	MOSSY_COBBLESTONE: 32, // piedra de musgo (estructuras decorativas)
	TALL_GRASS: 33, // hierba alta (no sólida, decorativa)
	POPPY: 34, // amapola (no sólida; drop de tinte rojo)
	DANDELION: 35, // diente de león (no sólido; drop de tinte amarillo)
	// Fase 9 (Bloque F): lana tintada (ítems tintables con los tintes
	// disponibles: rojo de la amapola, amarillo del diente de león, blanco de
	// la harina de hueso — verde/azul quedan fuera por no tener fuente de tinte).
	RED_WOOL: 36,
	YELLOW_WOOL: 37,
	WHITE_WOOL: 38,
	// Fase 10 (D1/D2): bloques con gravedad y explosivo
	GRAVEL: 39, // cae si no tiene soporte (como la arena)
	TNT: 40, // explota al activarse (clic derecho o reacción en cadena)
	// Fase 11 (Bloque B): bloques de los biomas nuevos — jungla y pantano
	JUNGLE_LOG: 41, // tronco de jungla (árboles de jungla)
	JUNGLE_LEAVES: 42, // hojas de jungla
	VINES: 43, // liana (no sólida, decorativa; cuelga de las copas)
	// Fase 13 (L2/L3): puertas, escaleras, losas y vallas (paridad MC)
	OAK_DOOR: 48, // puerta de madera (se abre con clic derecho; 2 celdas de alto)
	IRON_DOOR: 49, // puerta de hierro (solo clic derecho)
	OAK_STAIRS: 50, // escaleras de madera (colisión por forma: 2 escalones)
	STONE_STAIRS: 51, // escaleras de piedra
	OAK_SLAB: 60, // losa de madera (media caja: se puede estar encima y pasar por debajo no)
	STONE_SLAB: 61, // losa de piedra
	OAK_FENCE: 70, // valla de madera (colisión central + laterales, se ve a través)
	OAK_FENCE_GATE: 71, // portón de valla (se abre/cierra como una puerta)
	// Fase 21.5 (D2): coral de los arrecifes de océano cálido (bloque sólido
	// generado en el lecho del océano cálido; se mina a mano y se dropea a sí
	// mismo). B5 añadirá el abanico de coral (CORAL_FAN), el kelp y el pasto
	// marino — este ID queda reservado para el bloque base del arrecife.
	CORAL_BLOCK: 72,
	// Fase 21.5 (B1): piedra pulida (1.8) — granito, diorita y andesita con
	// sus variantes pulidas. Se generan en VETAS subterráneas (hash 2D, como
	// los minerales) y sueltan el bloque a sí mismos al minar con pico.
	GRANITE: 73, // granito: motas claras sobre rosa (vetas amplias)
	DIORITE: 74, // diorita: sal y pimienta gris/blanca (vetas amplias)
	ANDESITE: 75, // andesita: gris apagado (vetas amplias)
	POLISHED_GRANITE: 76, // pulido: granito con bordes regulares (crafteo 2×2)
	POLISHED_DIORITE: 77, // pulido de diorita
	POLISHED_ANDESITE: 78, // pulido de andesita
	// Fase 21.5 (B2): linterna (1.14) — emisora de luz como la antorcha;
	// cuelga del techo o se apoya en el suelo (soporte = vecino sólido, como
	// la antorcha). Sin cadena (simplificado). Crafteo: 4 lingotes + antorcha.
	LANTERN: 79,
	// Fase 21.5 (B3): bambú (1.14) — planta alta que crece estáticamente
	// hasta 12 bloques en la jungla; el ítem y el bloque comparten este ID
	// (se coloca como un tallo, se dropea a sí mismo). Con él se craftean
	// tablones y andamios.
	BAMBOO: 80,
	BAMBOO_PLANKS: 81, // tablones de bambú (crafteo 2×2 de bambú)
	SCAFFOLDING: 82, // andamio — no sólido, escalable por encima
	// Fase 21.5 (B4): colmenas y miel — BEE_NEST se genera en los troncos de
	// los árboles (abedul/bosque) de forma estática; BEE_HIVE se craftea.
	// Clic derecho con una botella de vidrio llena una HONEY_BOTTLE (comida
	// 6/1.2); el HONEY_BLOCK (crafteo 4 botellas) reduce el daño de caída.
	BEE_NEST: 83,
	BEE_HIVE: 84,
	HONEY_BLOCK: 85,
	// Fase 21.5 (B5): coral y algas (1.13) — CORAL_BLOCK (72) ya existe de la
	// D2 (arrecife); aquí el ABANICO de coral (sobre el bloque del arrecife),
	// el KELP (planta alta que crece hacia arriba en el agua, 2-6 bloques) y
	// el pasto marino SEAGRASS (mata baja del lecho). Los tres son plantas NO
	// sólidas que viven bajo el agua (se rompen al instante y se dropean a sí
	// mismas; sin decoloración fuera del agua — estático, como la D2).
	CORAL_FAN: 86,
	KELP: 87,
	SEAGRASS: 88,
	// Fase 21.5 (E2): lana negra y marrón para ovejas de biomas fríos/cálidos
	BLACK_WOOL: 89,
	BROWN_WOOL: 90,
	// Fase 21.5 (E2): lana gris para ovejas de montaña (rango libre 15-17)
	GRAY_WOOL: 66,
	// Fase 21.5 (C4): 16 camas de colores (1.12) — rango 44-59 (huecos
	// libres entre puertas/escaleras y losas). Mismo comportamiento que la
	// cama base (BED=24, dormir/respawn), distintos IDs/teselas.
	BED_WHITE: 44,
	BED_ORANGE: 45,
	BED_MAGENTA: 46,
	BED_LIGHT_BLUE: 47,
	BED_YELLOW: 52,
	BED_LIME: 53,
	BED_PINK: 54,
	BED_GRAY: 55,
	BED_LIGHT_GRAY: 56,
	BED_CYAN: 57,
	BED_PURPLE: 58,
	BED_BLUE: 59,
	BED_BROWN: 62,
	BED_GREEN: 63,
	BED_RED: 64,
	BED_BLACK: 65,
	// Fase 21.5 (C1): horno de fundición (1.14) — funde minerales ×2
	BLAST_FURNACE: 91,
	// Fase 21.5 (E3): bloques decorativos 1.21.5
	FIREFLY_BUSH: 92, // arbusto de luciérnagas (luz suave opcional)
	LEAF_LITTER: 93, // hojarasca
	WILDFLOWERS: 94, // flores silvestres
	BUSH: 95, // arbusto genérico
	SHORT_DRY_GRASS: 96, // hierba seca corta
	TALL_DRY_GRASS: 97, // hierba seca alta
	CACTUS_FLOWER: 98, // flor de cactus
	// ============================================================
	// Fase 21.5 (C5): CONCRETO (1.12) — 16 colores sólidos (142-157) y
	// 16 polvos (158-173). El polvo cae con gravedad (física arena/grava) y al
	// tocar agua se convierte en concreto sólido. Orden MC de los colores.
	// NOTA: los IDs evitan el rango de los ítems (100-277): el namespace de
	// bloques/ítems es COMPARTIDO (un ídem en mano se coloca como bloque), así
	// que el concreto no puede reutilizar 100-131 (palo, carbón, lingotes...).
	// ============================================================
	CONCRETE_WHITE: 142,
	CONCRETE_ORANGE: 143,
	CONCRETE_MAGENTA: 144,
	CONCRETE_LIGHT_BLUE: 145,
	CONCRETE_YELLOW: 146,
	CONCRETE_LIME: 147,
	CONCRETE_PINK: 148,
	CONCRETE_GRAY: 149,
	CONCRETE_LIGHT_GRAY: 150,
	CONCRETE_CYAN: 151,
	CONCRETE_PURPLE: 152,
	CONCRETE_BLUE: 153,
	CONCRETE_BROWN: 154,
	CONCRETE_GREEN: 155,
	CONCRETE_RED: 156,
	CONCRETE_BLACK: 157,
	CONCRETE_POWDER_WHITE: 158,
	CONCRETE_POWDER_ORANGE: 159,
	CONCRETE_POWDER_MAGENTA: 160,
	CONCRETE_POWDER_LIGHT_BLUE: 161,
	CONCRETE_POWDER_YELLOW: 162,
	CONCRETE_POWDER_LIME: 163,
	CONCRETE_POWDER_PINK: 164,
	CONCRETE_POWDER_GRAY: 165,
	CONCRETE_POWDER_LIGHT_GRAY: 166,
	CONCRETE_POWDER_CYAN: 167,
	CONCRETE_POWDER_PURPLE: 168,
	CONCRETE_POWDER_BLUE: 169,
	CONCRETE_POWDER_BROWN: 170,
	CONCRETE_POWDER_GREEN: 171,
	CONCRETE_POWDER_RED: 172,
	CONCRETE_POWDER_BLACK: 173,
	// ============================================================
	// Fase 21.5 (D1/D5): Trial Chambers (1.21) — bóveda decorativa
	// (tesoro único, sin llave), de piso de la estructura.
	// ============================================================
	VAULT: 174,
	// Fase 21.5 (F2/F3): Creaking Heart (1.22) — vincula al Creaking.
	CREAKING_HEART: 175,
	// Fase 21.5 (F1): Pale Garden (1.22) — roble pálido y musgo claro.
	PALE_OAK_LOG: 176,
	PALE_OAK_LEAVES: 177,
	PALE_OAK_PLANKS: 178,
	PALE_MOSS_BLOCK: 179,
	PALE_MOSS: 180, // alfombra de musgo pálido (como la hierba alta)
	// Fase 21.5 (D3): núcleo pesado (de Trial Chambers, elemento de la maza).
	HEAVY_CORE: 181,
	// ============================================================
	// Fase 21.5 (D4): familia de cobre y tuff (1.21). Sobre ellos se craftean
	// las variantes (escaleras/losas/puerta de cobre, tuff pulido/ladrillo).
	// COPPER_BLOCK y TUFF son bloques base DECORATIVOS (entran por creative;
	// la obtención por minería llega con F22 A5 / F23 A4: mena de cobre y
	// generación de tuff subterráneo — coordinado en TODO.md, no duplicar).
	// Sin oxidación por tiempo (simplificado).
	// ============================================================
	COPPER_BLOCK: 182,
	COPPER_STAIRS: 183,
	COPPER_SLAB: 184,
	COPPER_DOOR: 185, // metálica: solo clic derecho (como la de hierro)
	// TUFF: su ID canónico es el de la Fase 23 (198, más abajo) — el 186 de
	// la F21.5 era una entrada muerta que TS1117 delataba. No reintroducir.
	POLISHED_TUFF: 187,
	TUFF_BRICKS: 188,
	// Fase 21.5 (D6): bloques decorativos/auditivos.
	JUKEBOX: 189, // bloque musical: clic derecho con disco para reproducir
	PAINTING: 190, // cuadro decorativo en pared (wall-mounted)
	NOTE_BLOCK: 191, // bloque de notas: clic derecho emite un sonido
	// ============================================================
	// Fase 22 (A3): deepslate — piedra profunda bajo Y=0.
	// ============================================================
	DEEPSLATE: 192,
	// Fase 22 (A5): mena de cobre — distribución por altura ~Y 0..16.
	COPPER_ORE: 193,
	// ============================================================
	// Fase 22 (B1): bloques de amatista — la geoda se mantiene en F21;
	// aquí solo se definen los IDs que la F21 reusa.
	// ============================================================
	AMETHYST_BLOCK: 194,
	// AMETHYST_CLUSTER: crece dentro de las geodas; rompible con pico → shards.
	// No es sólida (se atraviesa, como una planta).
	AMETHYST_CLUSTER: 195,
	// ============================================================
	// Fase 22 (C1): Deep Dark — sculk en las capas profundas (Y < −40).
	// Propagación básica al morir un mob sobre sculk (server/sculk.js);
	// SIN Warden/shrikers/ciudad antigua ni crecimiento propio (Won't).
	// ============================================================
	SCULK: 196,
	SCULK_VEIN: 197,
	// ============================================================
	// Fase 23 (A4): bloques decorativos subterráneos (1.21).
	// ============================================================
	TUFF: 198, // ID canónico (única definición; ver nota en la F21.5)
	CALCITE: 199,
	// ============================================================
	// Fase 25 (A2): bloques del End (IDs libres ≤255: 99, 186).
	// ============================================================
	END_STONE: 99,
	END_STONE_BRICKS: 186,
	// ============================================================
	// Fase 23 (A1): Lush Caves — musgo, bayas luminosas y azalea. IDs 123-125:
	// el 200/201 chocaba con las herramientas (pico de madera 200 / piedra 201)
	// y el picker pintaba picos en vez de bloques. Deben ser ≤ 255: los chunks
	// se guardan en Uint8Array (un id mayor se truncaría).
	// ============================================================
	MOSS_BLOCK: 123,
	GLOW_BERRIES: 124,
	AZALEA: 125,
	// ============================================================
	// Fase 24 (Nether): bloques base. IDs en huecos libres (<200, no colisionan
	// con IDs de ítems ni con bloques existentes). No reutilizar IDs cerrados.
	// ============================================================
	OBSIDIAN: 67,
	PORTAL: 68,
	NETHERRACK: 69,
	SOUL_SAND: 115,
	SOUL_SOIL: 116,
	GLOWSTONE: 117,
	NETHER_BRICKS: 118,
	MAGMA_BLOCK: 119,
	BASALT: 120,
	BLACKSTONE: 121,
	CRIMSON_NYLIUM: 122,
	WARPED_NYLIUM: 126,
	CRIMSON_FUNGUS: 127,
	WARPED_FUNGUS: 128,
	CRIMSON_ROOTS: 129,
	WARPED_ROOTS: 130,
	SHROOMLIGHT: 131,
	NETHER_WART_BLOCK: 132,
	WARPED_WART_BLOCK: 133
};

// Fase 21.5 (C4): 16 camas de colores + la cama base (24) comparten
// comportamiento (dormir/respawn). isBed identifica todas.
const BED_SET = new Set([
	B.BED,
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
	B.BED_BLACK
]);
const isBed = (id) => BED_SET.has(id);
// Mapeo cama de color → ID del tinte correspondiente para crafteo.
// No lo usamos server-side directamente (las recetas en recetas.json lo
// manejan), pero sirve para referencia y tests.
const BED_COLOR_IDS = [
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
	B.BED_BLACK
];

// Fase 21.5 (C1): horno y horno de fundición comparten el mismo handler de
// apertura (furnace_open). isFurnace identifica ambos.
const isFurnace = (id) => id === B.FURNACE || id === B.BLAST_FURNACE;

// Bloques con gravedad (Fase 10, D1): caen si el bloque de debajo no es
// sólido (arena y grava). El servidor es la fuente de verdad: world.settleColumn
// los mueve al setBlock y broadcast con block_update.
// Fase 21.5 (C5): el polvo de concreto (158-173) cae igual que la arena.
const GRAVITY_BLOCKS = new Set([B.SAND, B.GRAVEL]);
// Fase 21.5 (C5): polvo de concreto → concreto sólido del mismo color
// (conversión al tocar agua). Indexado por ID de bloque del polvo.
const CONCRETE_POWDER_BLOCKS = [];
for (let i = 0; i < 16; i++) {
	const powder = B.CONCRETE_POWDER_WHITE + i;
	CONCRETE_POWDER_BLOCKS.push(powder);
	GRAVITY_BLOCKS.add(powder);
}
const CONCRETE_SOLID_FOR_POWDER = {};
for (let i = 0; i < 16; i++) {
	CONCRETE_SOLID_FOR_POWDER[B.CONCRETE_POWDER_WHITE + i] = B.CONCRETE_WHITE + i;
}
const isConcretePowder = (id) =>
	id >= B.CONCRETE_POWDER_WHITE && id <= B.CONCRETE_POWDER_BLACK;
const isConcrete = (id) => id >= B.CONCRETE_WHITE && id <= B.CONCRETE_BLACK;

// Fase 10 (D2): TNT — mecha, radio del cráter y daño por explosión.
const TNT_FUSE_MS = 1600; // ~1.6s de mecha (chisporroteo) antes de explotar
const TNT_RADIUS = 3; // radio del cráter en bloques
const TNT_DAMAGE = 12; // daño máximo (centro de la explosión)
const I = {
	STICK: 100,
	COAL: 101,
	IRON_INGOT: 102,
	GOLD_INGOT: 103,
	DIAMOND: 104,
	REDSTONE: 105,
	EMERALD: 106,
	BEEF: 107,
	PORKCHOP: 108,
	CHICKEN: 109,
	MUTTON: 110, // comida cruda (se cocina en el horno)
	COOKED_BEEF: 111,
	COOKED_PORKCHOP: 112,
	COOKED_CHICKEN: 113,
	COOKED_MUTTON: 114, // comida cocinada
	WHEAT: 283,
	CARROT: 284,
	SEEDS: 285, // comida de cría de animales (se obtiene de la hierba)
	RABBIT: 286,
	COOKED_RABBIT: 287, // conejo crudo (Fase 5: nuevo pasivo) y asado
	STRING: 288, // hilo: drop de la araña (Fase 5)
	// Fase 18 (C-3): patata y patata al horno son ítems (289/290)
	POTATO: 289, // patata cruda — comestible (1 hambre), se cocina al horno
	BAKED_POTATO: 290, // patata al horno — 5 hambre (MC)
	LEATHER: 291, // cuero: drop de la vaca y el conejo, material de la armadura de cuero (Fase 7)
	// Fase 9 (Bloque F): comida y materiales nuevos
	BREAD: 292, // pan: 3 trigo → 1 pan
	COD: 134, // pescado crudo (drop del pescado/cofre de loot)
	COOKED_COD: 135, // pescado cocinado (horno)
	BONE: 136, // hueso: drop del esqueleto (→ harina de hueso)
	RED_DYE: 137, // tinte rojo (de la amapola)
	YELLOW_DYE: 138, // tinte amarillo (del diente de león)
	BONE_MEAL: 139, // harina de hueso (de hueso) — tinte blanco
	HONEY: 140, // miel: botín de cofres de loot (versión simplificada de las abejas)
	SHEARS: 141, // tijeras (Fase 11, C): esquilan ovejas (lana sin matar)
	// Armadura (Fase 7): casco, pechera, pantalones y botas × 3 materiales
	LEATHER_HELMET: 220,
	LEATHER_CHESTPLATE: 221,
	LEATHER_LEGGINGS: 222,
	LEATHER_BOOTS: 223,
	IRON_HELMET: 224,
	IRON_CHESTPLATE: 225,
	IRON_LEGGINGS: 226,
	IRON_BOOTS: 227,
	DIAMOND_HELMET: 228,
	DIAMOND_CHESTPLATE: 229,
	DIAMOND_LEGGINGS: 230,
	DIAMOND_BOOTS: 231,
	// Fase 13 (L5): armadura de oro (232-235) y de malla (236-239) — mismas
	// formas que el resto de materiales. Oro: puntos/durabilidad de MC Java
	// (2-5-3-1 / 77-112-105-91). Malla: puntos de MC (2-5-4-1) y durabilidad
	// de hierro. Como en Minecraft, la malla NO tiene receta de crafteo (se
	// obtiene de drops/cofres); los ítems quedan para creative/commands.
	GOLD_HELMET: 232,
	GOLD_CHESTPLATE: 233,
	GOLD_LEGGINGS: 234,
	GOLD_BOOTS: 235,
	CHAIN_HELMET: 236,
	CHAIN_CHESTPLATE: 237,
	CHAIN_LEGGINGS: 238,
	CHAIN_BOOTS: 239,
	WOODEN_PICKAXE: 200,
	STONE_PICKAXE: 201,
	IRON_PICKAXE: 202,
	GOLDEN_PICKAXE: 203,
	DIAMOND_PICKAXE: 204,
	WOODEN_AXE: 205,
	STONE_AXE: 206,
	IRON_AXE: 207,
	GOLDEN_AXE: 208,
	DIAMOND_AXE: 209,
	WOODEN_SHOVEL: 210,
	STONE_SHOVEL: 211,
	IRON_SHOVEL: 212,
	GOLDEN_SHOVEL: 213,
	DIAMOND_SHOVEL: 214,
	WOODEN_SWORD: 215,
	STONE_SWORD: 216,
	IRON_SWORD: 217,
	GOLDEN_SWORD: 218,
	DIAMOND_SWORD: 219,
	// Fase 9 (Bloque C): azadas (240-244) — convierten tierra/césped en tierra
	// arada para plantar cultivos. Misma durabilidad que el resto por material.
	WOODEN_HOE: 240,
	STONE_HOE: 241,
	IRON_HOE: 242,
	GOLDEN_HOE: 243,
	DIAMOND_HOE: 244,
	// Fase 12 (Bloque A): ítems nuevos de los mobs por bioma.
	// TRIDENT: arma arrojadiza (no crafteable) — drop del ahogado (~15%) y
	// usable por el jugador (clic derecho lanza; al impactar o agotar su vida
	// se puede recoger del suelo). No coloca bloque ni se craftea.
	TRIDENT: 245,
	// SLIME_BALL: material del slime — drop de los slimes pequeños (0-1). Sin
	// recetas en esta fase (material de colección, como el hilo de la araña).
	SLIME_BALL: 246,
	// Fase 13 (L1): arco y flechas del jugador (paridad MC). El arco es una
	// herramienta con durabilidad propia (384, no se apila) que dispara
	// flechas (daño 9) consumiendo ARROW; las flechas impactadas/expiradas
	// vuelven al inventario (recogibles, como el tridente). FLINT cae de la
	// grava (~10%) y FEATHER del pollo — materiales de la receta de flechas.
	BOW: 247,
	ARROW: 248,
	// Fase 13 (L4): cubo de líquidos — recoger agua/lava de una fuente y
	// verterla donde se mira (clic derecho). El cubo vacío es reutilizable:
	// recoger devuelve WATER_BUCKET/LAVA_BUCKET y verter devuelve BUCKET.
	BUCKET: 249,
	WATER_BUCKET: 250,
	LAVA_BUCKET: 251,
	FLINT: 252,
	FEATHER: 253,
	// Fase 13 (L5): compás — crafteable (4 lingotes de hierro + redstone) como
	// en MC. Ítem de colección sin mecánica propia (sin brújula funcional).
	COMPASS: 254,
	// Fase 16 (D2): carne podrida (drop del zombi) y pólvora (drop del creeper
	// y material del TNT) — paridad con Minecraft.
	ROTTEN_FLESH: 255,
	GUNPOWDER: 256,
	// Fase 18 (C-4): carbón vegetal — 1 tronco → 1 CHARCOAL (horno), como en
	// MC. El COAL (101) sigue saliendo SOLO de la mena; el CHARCOAL es ítem
	// distinto (paridad tabla #9).
	CHARCOAL: 257,
	// Fase 20 B3 (paridad MC real del fundido): la mena de hierro/oro se mina
	// como RAW_IRON/RAW_GOLD (crudo) y se funde en el horno → lingote (como
	// Minecraft desde 1.17). Coal/diamante/redstone/esmeralda siguen saliendo
	// directos (MC no los funde). Sincronizados en ambos constants + iconos.
	RAW_IRON: 258,
	RAW_GOLD: 259,
	// Fase 21 (C1): leche (ordeñar la vaca con un cubo) y huevo (lo pone la
	// gallina periódicamente). Ninguno es comida ni crafteable — la leche se
	// obtiene ordeñando (consume el cubo vacío y lo devuelve lleno de leche)
	// y el huevo es botín de la gallina. El huevo lanzable (1/8 pollito) y
	// beberse la leche quedan para tandas posteriores de la Fase 21.
	MILK: 260,
	EGG: 261,
	// Fase 21.5 (A1): caña de pescar — herramienta con durabilidad propia que
	// no se desgasta al minar/atacar (solo al recoger un pez). No está en
	// TOOL_DURABILITY a propósito (misma convención que el arco): su desgaste
	// lo gestiona applyFishingWear (combat.js) al recoger la captura.
	FISHING_ROD: 262,
	// Fase 21.5 (B4): botella de vidrio (crafteo 3 vidrio → 3) y botella de
	// miel (clic derecho con la botella sobre una colmena; comida 6/1.2).
	GLASS_BOTTLE: 263,
	// Botella de miel (colmena, comida 6/1.2).
	HONEY_BOTTLE: 264,
	// Fase 21.5 (C2): escudo (1.9) — sin off-hand: se lleva en la mano activa
	// y mantiene el clic derecho para bloquear (reduce el daño entrante de
	// mobs y proyectiles; desgasta solo al bloquear un impacto real).
	// Durabilidad oficial MC: 336. Crafteo: 1 lingote + 6 tablones.
	SHIELD: 265,
	// Fase 21.5 (E2): tintes adicionales para lana de oveja por bioma
	BLACK_DYE: 266,
	BROWN_DYE: 267,
	GRAY_DYE: 268,
	// Fase 21.5 (C3): tótem de la inmortalidad (1.11) — al recibir daño letal
	// con el tótem en la mano activa evita la muerte, cura mitad de la vida y
	// da absorción, y se consume. Sin receta: solo llega por loot de cofres.
	TOTEM_OF_UNDYING: 269,
	// ============================================================
	// Fase 21.5 (D5): ítems de Trial Chambers y Breeze (1.21)
	// ============================================================
	// Carga de viento: proyectil lanzable que empuja (reusar knockback).
	WIND_CHARGE: 270,
	// Vara del Breeze: drop del Breeze (F23); aquí entra como loot de Trial
	// Chambers y componente de la maza (coordinación: F23 A2 la reutiliza).
	BREEZE_ROD: 271,
	// Maza (1.21): daño escala con la altura de caída. Receta = core + rod.
	MACE: 272,
	// Mapa de exploración de Trial Chambers: brújula hacia la cámara cercana.
	TRIAL_EXPLORER_MAP: 273,
	// Fase 21.5 (F4): mochila (Bundle, 1.22) — cofre portátil.
	BUNDLE: 274,
	// Fase 21.5 (D6): disco de música (sustituye la música ambiental mientras
	// suena) y pintura (cuadro decorativo colocable).
	MUSIC_DISC_CAT: 275,
	MUSIC_DISC_13: 276,
	PAINTING: 277,
	// ============================================================
	// Fase 22 (A4): minerales en bruto — se funden en el horno.
	// ============================================================
	RAW_COPPER: 278,
	// Fase 22 (A5): lingote de cobre — resultado de fundir RAW_COPPER.
	COPPER_INGOT: 279,
	// ============================================================
	// Fase 22 (B1): shard de amatista — drop del cluster (romper con pico).
	// ============================================================
	AMETHYST_SHARD: 280,
	// ============================================================
	// Fase 22 (B2): catalejo — zoom al sostenerlo con clic derecho.
	// ============================================================
	SPYGLASS: 281,
	// ============================================================
	// Fase 22.3 (L1): nugget de hierro — receta fiel de la linterna
	// (MC: 8 nuggets + antorcha; el lingote rinde 9 nuggets).
	// ============================================================
	IRON_NUGGET: 282
};

module.exports = {
	B,
	BED_SET,
	isBed,
	BED_COLOR_IDS,
	isFurnace,
	GRAVITY_BLOCKS,
	CONCRETE_POWDER_BLOCKS,
	CONCRETE_SOLID_FOR_POWDER,
	isConcretePowder,
	isConcrete,
	TNT_FUSE_MS,
	TNT_RADIUS,
	TNT_DAMAGE,
	I
};
