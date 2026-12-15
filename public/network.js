// @ts-check
// ============================================================
// RED: MANEJO DE MENSAJES DEL SERVIDOR
// ============================================================

import {
	playCrack,
	playDisc,
	playHit,
	playMobDeath,
	playNote,
	playSplash,
	playTntExplode,
	playTntFuse,
	setMusicBiome,
	stopDisc
} from "./audio.js"; // Fase 21.5 (D6): discos y note block
import { setStoredName, socket } from "./connection.js";
import { GLOWSTONE, LANTERN, SHROOMLIGHT, TORCH } from "./constants.js";
import { initDayNight } from "./daynight.js";
import { clearDoorStates, setDoorOpen } from "./doorstate.js"; // Fase 23: estado de puertas (hoja)
import { reloadItemIcons } from "./itemicons.js"; // Fase 19 (E): hot-reload del atlas de iconos
// Fase 17 (B7): minar con el clic presionado — al romperse el bloque en
// mina, input.js reinicia la mina sobre el siguiente bloque apuntado.
// Fase 23: hook INVERTIDO — game-input.js registra onBlockMined en la hoja
// minedhook.js (setOnBlockMined) y aquí solo se invoca; importar input.js
// cerraba el ciclo input>game-input>player>network (madge).
import { notifyBlockMined } from "./minedhook.js";
import {
	flashMob,
	mobMeshes,
	removeMob,
	removeRemotePlayer,
	clearRemotePlayers,
	renameRemotePlayer,
	spawnHearts,
	spawnRemotePlayer,
	triggerMobAttack, // Fase 19.6 (F): animación de ataque al recibir daño de mob
	updateArrows,
	updateMobs,
	updateRemotePlayer,
	updateRemotePlayerSkin // Fase 17: skins en vivo (player_skin)
} from "./mobs.js";
import { spawnBlockBreak, spawnBlockPlace } from "./particles.js"; // Fase 7: partículas
import { applyKnockback, teleport } from "./player.js"; // applyKnockback: F20 B3 (TNT)
import { camera } from "./scene.js";
import { applyStoredSettings } from "./settings.js";
import {
	addChatLine,
	applyArmor,
	applyBundleState, // Fase 21.5 (F4): mochila
	applyChestState,
	applyCraftingGrid,
	applyFood,
	applyFurnaceState,
	applyGamemode,
	applyHealth,
	applyInventory,
	applyXp,
	closePanels,
	flashMessage,
	onSeedRejected,
	onWorldDeleted,
	onWorldLoaded,
	renderRecipeBook,
	renderWorldsList,
	repaintIcons, // Fase 19 (E): repintado tras recargar el atlas de iconos
	setCreativeCatalog, // Fase 10 (D4): catálogo del picker creativo
	showDeathScreen, // Fase 10 (B2): pantalla de muerte con causa
	showMenu // Fase 17 (A5): modo menú (sin mundo activo)
} from "./ui.js";
import {
	hasTorchNear, // Fase 14 (M4): luz de antorcha stale al cambiar bloques sólidos
	hideCrackIfAt,
	hotReloadTextures,
	clearAllWorld,
	loadChunkData,
	rebuildAffectedChunks,
	rebuildAround,
	setClientBlock,
	setCrackStage,
	unloadChunks
} from "./world.js";

let playerId = null;
let playerName = "";

// Fase 22.3 (R1, CL-1 parcial): reset local al CAER la conexión (antes solo
// el `init` de la reconexión repoblaba estado). Sin esto, al volver a
// conectar quedaban abiertos paneles/mochila cuyo servidor ya no conoce y
// puertas con su estado local stale (la física las seguía tratando como
// abiertas hasta un door_state nuevo). closePanels cierra inventario/picker/
// horno/cofre/bundle/libro; el send() que hace toggleBundleUI(false) es
// no-op con el socket cerrado (send() filtra por readyState).
socket.addEventListener("close", () => {
	clearDoorStates(); // Fase 23: el Map vive en doorstate.js
	closePanels();
});
// Fase 13 (L2): el estado de puertas vive en doorstate.js (hoja) — este
// módulo escribe con setDoorOpen/clearDoorStates y player.js lee isDoorOpen
// de ahí; sin el ciclo player↔network.

// Fase 10 (A2): llamarada del jugador (quemadura residual de lava). El
// servidor la manda con `fire_state` cuando cambia; el init la replica al
// reconectar. Se pinta con un overlay CSS (viñeta naranja parpadeante).
const fireOverlay = document.getElementById("fire-overlay");
function setFire(on) {
	if (fireOverlay) fireOverlay.classList.toggle("hidden", !on);
}
setFire(false); // por defecto: sin llamas hasta que el servidor diga lo contrario
// Fase 21.5 (D2): veneno del Bogged — viñeta verde mientras dure. El
// servidor la manda con `poison_state` cuando cambia; el init la replica.
const poisonOverlay = document.getElementById("poison-overlay");
function setPoison(on) {
	if (poisonOverlay) poisonOverlay.classList.toggle("hidden", !on);
}
setPoison(false);
// Fase 7: nombre visible del jugador local (fuente de verdad: el servidor).
export function getPlayerName() {
	return playerName;
}

socket.addEventListener("message", (/** @type {MessageEvent} */ e) => {
	// CL-3 (C6): robustez del cliente — ni un mensaje no-JSON ni un JSON válido
	// pero mal formado (null, 42, "texto", sin `event`) debe tumbar el listener
	// del socket. El despacho completo va dentro del try (antes solo el
	// JSON.parse lo estaba; el destructuring y cada case quedaban fuera y un
	// TypeError no capturado rompía la sesión de red del cliente).
	try {
		const parsed = JSON.parse(e.data);
		if (typeof parsed !== "object" || parsed === null) return;
		const { event, data } = parsed;
		switch (event) {
			case "init": {
				// Fase 21.6 (D2): parar el disco que pudiera seguir sonando.
				stopDisc();
				// Fase 24 (A3): init también se usa como dimension_change. Si ya había
				// sesión activa, limpiamos mundo/entidades antes de cargar la nueva dim.
				const reinit = !!playerId;
				// Fase 21.6 (D2): reconexión/reinit para el disco que pudiera
				// seguir sonando de la sesión anterior (setInterval huérfano).
				if (reinit) {
					clearAllWorld();
					clearRemotePlayers();
					clearDoorStates();
				}
				playerId = data.playerId;
				playerName = data.name || playerName;
				setStoredName(playerName);
				camera.position.set(data.spawnX, data.spawnY, data.spawnZ);
				loadChunkData(data.chunkData);
				applyInventory(data.inventory);
				applyArmor(data.armor); // Fase 7: armadura equipada
				applyHealth(data.health, data.maxHealth, data.absorption);
				applyXp(data.xp || 0, data.level || 0, data.xpInto, data.xpToNext); // Fase 9 (C): barra con la curva MC
				applyFood(data.food, data.saturation);
				updateMobs(data.mobs || []);
				updateArrows(data.arrows || []); // Fase 9 (D): flechas vivas del esqueleto
				// Fase 9 (Bloque B): modo de juego del mundo (survival/creative) — lo
				// refleja el HUD y habilita el vuelo/creativo.
				applyGamemode(data.gamemode);
				// Fase 10 (D4): catálogo del picker creativo (tecla E en creative).
				setCreativeCatalog(data.creativeCatalog);
				setFire(!!data.burning); // Fase 10 (A2): reconectando ardiendo
				setPoison(!!data.poisoned); // Fase 21.5 (D2): reconectando envenenado
				initDayNight(data.dayTime, data.moonTime); // Fase 8 (B8): + fase lunar
				for (const p of data.otherPlayers || [])
					spawnRemotePlayer(p.id, p.x, p.y, p.z, p.name, p.skin);
				// Fase 6: cerrar la pantalla de carga (esperando el init de la semilla
				// pedida si se cambió de mundo desde el menú)
				onWorldLoaded(data.seed);
				// Fase 7: aplicar los ajustes guardados (distancia de render) ahora que
				// el mundo está cargado; el servidor reenvía los chunks del radio pedido
				applyStoredSettings();
				break;
			}
			case "chunks_add":
				loadChunkData(data.chunkData);
				break;
			case "chunks_unload":
				unloadChunks(data.keys);
				break;
			case "worlds_list":
				renderWorldsList(data.worlds || []);
				break; // Fase 7: menú de mundos
			case "menu_state":
				// Fase 17 (A1/A5/C1): el servidor está (o volvió) al MODO MENÚ sin
				// mundo activo — mostrar el menú con la lista de mundos en vez de
				// entrar al juego. Llega al conectar sin SEED y tras leave_world.
				showMenu(data.worlds || []);
				break;
			case "world_clone_result":
				// Fase 17 (A3): resultado del clonado de un mundo (ok + lista nueva).
				if (data.worlds) renderWorldsList(data.worlds);
				flashMessage(
					data.ok
						? `📋 Mundo clonado como «${data.seed}».`
						: "🌍 No se pudo clonar el mundo."
				);
				break;
			case "world_delete_result":
				// Fase 9 (Bloque B): resultado del borrado de un mundo (ok + lista nueva).
				if (data.worlds) renderWorldsList(data.worlds);
				onWorldDeleted(data.ok, data.reason);
				break;
			case "recipe_book":
				// Fase 9 (Bloque F): tablas de recetas para el libro (crafteo + horno).
				renderRecipeBook(data);
				break;
			case "block_update": {
				// Una antorcha colocada/rota cambia la luz de su radio (antorcha
				// 7, linterna 8 — F22.3 L1): el radio cruza las fronteras de chunk,
				// así que hay que re-hornear el vecindario 3x3
				// (rebuildAround) y no solo el chunk + los vecinos pegados al borde
				// (rebuildAffectedChunks). Sin esto la luz se cortaría en los bordes.
				// Fase 14 (M4): un bloque NO-antorcha sólido también altera la luz si
				// hay una antorcha a ≤LIGHT_RADIUS (la BFS la propaga a través de la
				// celda, incluso cruzando un borde de chunk → el vecino queda stale).
				// Solo en ese caso se re-hornea el vec3; si no hay antorchas cerca,
				// rebuildAffectedChunks (más barato) basta.
				const prev = setClientBlock(data.x, data.y, data.z, data.block);
				if (
					prev === TORCH ||
					data.block === TORCH ||
					// Fase 21.5 (B2): la linterna es otra fuente de luz puntual.
					prev === LANTERN ||
					data.block === LANTERN ||
					// Fase 24 (C1): piedra luminosa y hongo luminoso también emiten luz.
					prev === GLOWSTONE ||
					data.block === GLOWSTONE ||
					prev === SHROOMLIGHT ||
					data.block === SHROOMLIGHT ||
					hasTorchNear(data.x, data.y, data.z)
				)
					rebuildAround(data.x, data.z);
				else rebuildAffectedChunks(data.x, data.z);
				hideCrackIfAt(data.x, data.y, data.z); // el bloque en mina se rompió
				// Fase 17 (B7): si el bloque que se estaba minando acaba de romperse
				// y el clic sigue presionado, input.js empieza a minar el siguiente.
				if (data.block === 0) notifyBlockMined(data.x, data.y, data.z);
				// Fase 7: partículas — romper (sólido → aire) o colocar (aire → bloque).
				if (prev !== 0 && data.block === 0)
					spawnBlockBreak(data.x, data.y, data.z, prev);
				else if (prev === 0 && data.block !== 0)
					spawnBlockPlace(data.x, data.y, data.z, data.block);
				break;
			}
			case "block_break_progress":
				setCrackStage(data.stage, data.x, data.y, data.z);
				break; // Fase 6: grietas de rotura
			case "player_join":
				spawnRemotePlayer(
					data.id,
					data.x,
					data.y,
					data.z,
					data.name,
					data.skin
				);
				break;
			case "player_skin":
				// Fase 17: cambio de skin en vivo — reconstruye el humanoide remoto.
				updateRemotePlayerSkin(data.id, data.skin);
				break;
			case "player_move":
				updateRemotePlayer(data.id, data.x, data.y, data.z, data.yaw);
				break;
			case "player_rename":
				renameRemotePlayer(data.id, data.name);
				break; // Fase 7: cambio de nombre en vivo
			case "player_leave":
				removeRemotePlayer(data.id);
				break;
			case "mobs_update":
				updateMobs(data);
				break;
			case "arrows_update":
				// Fase 9 (Bloque D): flechas del esqueleto — el servidor hace broadcast
				// de las flechas vivas; el cliente reemplaza las suyas por las nuevas.
				// Fase 21.5 (A1): también viajan aquí los bobbers de pesca (kind
				// "bobber").
				updateArrows(data || []);
				break;
			case "fishing_catch":
				// Fase 21.5 (A1): el servidor confirmó una captura al recoger la
				// línea (ítem + categoría) — el pop del anzuelo al salir del agua.
				playSplash();
				break;
			case "biome_update":
				// Fase 19.5 (A1): bioma real del jugador (el servidor lo calcula
				// con getBiome y lo envía al cruzar de bioma) → la música cambia
				// de paleta. El evento es nuevo y retrocompatible (un servidor
				// viejo nunca lo envía; el cliente sin handler lo ignora).
				setMusicBiome(data.biome);
				break;
			case "server_metrics":
				// Fase 7: métricas del tick del servidor (media de 1s) para la
				// auditoría y el HUD F3: window.__mcServerTickMs / __mcChunkGenMs.
				window.__mcServerTickMs = data.tickMs;
				window.__mcChunkGenMs = data.chunkGenMs;
				break;
			case "mob_death":
				// Fase 18 (C-9): sonido de muerte por tipo — el mesh aún existe
				// (el tipo viaja en userData.mobType), así que se lee antes de
				// eliminar el mob.
				playMobDeath(mobMeshes.get(data.id)?.userData?.mobType);
				removeMob(data.id);
				break;
			case "mob_hit":
				// Fase 8 (B10): feedback del golpe — flash de daño + sonido.
				// Fase 18 (C-9): el golpe varía por el arma del atacante (tool).
				flashMob(data.id);
				playHit(data.tool);
				break;
			case "mob_breed":
				spawnHearts(data.x, data.y, data.z);
				break;
			case "tame_ok": {
				// Fase 12 (H3): feedback de la doma — corazones sobre el mob recién
				// domado más un mensaje. Antes caía en el default y el único indicio
				// era el collar rojo que llegaba después por ownerId.
				const tamed = mobMeshes.get(data.id);
				if (tamed)
					spawnHearts(tamed.position.x, tamed.position.y + 1, tamed.position.z);
				flashMessage(
					data.type === "cat" ? "🐱 ¡Ocelote domado!" : "🐺 ¡Lobo domado!"
				);
				break;
			}
			case "damage_debug": {
				// Fase 8 (B2): telemetría de daño — cola circular de las últimas 20
				// entradas (diagnóstico de la pérdida de vida sin causa). El F3
				// (debug.js) muestra la última; se puede activar el detalle desde la
				// consola con window.__mcDamageDebug = true.
				if (!window.__mcLastDamage) window.__mcLastDamage = [];
				window.__mcLastDamage.push(data);
				if (window.__mcLastDamage.length > 20) window.__mcLastDamage.shift();
				// Fase 19.6 (F): si el daño viene de un mob hacia mi jugador, ese
				// mob ejecuta su gesto de ataque (adelanta los brazos) — feedback
				// visual de que el golpe "se ve" en el atacante.
				if (data.source === "mob" && data.meta?.mobId)
					triggerMobAttack(data.meta.mobId);
				break;
			}
			case "knockback": {
				// Fase 20 B3 (TNT): impulso del servidor → física local del jugador.
				const { vx, vy, vz } = data || {};
				if (Number.isFinite(vx) && Number.isFinite(vy) && Number.isFinite(vz))
					applyKnockback(vx, vy, vz);
				break;
			}
			case "teleport":
				teleport(data.x, data.y, data.z);
				break;
			case "fire_state":
				// Fase 10 (A2): cambio del estado de quemadura (lava).
				setFire(!!data.on);
				break;
			case "poison_state":
				// Fase 21.5 (D2): veneno del Bogged (viñeta verde).
				setPoison(!!data.on);
				break;
			case "player_die":
				// Fase 7: lostInventory distingue la pérdida según gamemode (survival
				// pierde el inventario al morir; creative lo conserva).
				if (data.id === playerId) {
					// Fase 21.6 (D2): la muerte del jugador local también para el
					// disco — el respawn puede ser lejos del jukebox que sonaba.
					stopDisc();
					flashMessage(
						data.lostInventory
							? "💀 Has muerto — inventario perdido, reapareciendo..."
							: "💀 Has muerto — reapareciendo..."
					);
					// Fase 10 (B2): pantalla de muerte con la causa (mob/fall/lava/...).
					showDeathScreen(data.cause);
					// S1 (Fase 22.3): morir cierra paneles abiertos (mochila/cofre/
					// horno/picker) — el servidor los resetea; sin esto quedaba UI
					// zombie tras el respawn.
					closePanels();
				}
				break;
			case "inventory_update":
				applyInventory(data.inventory);
				applyArmor(data.armor);
				break;
			case "sleep_ok":
				flashMessage(
					"🌙 Dormiste: amaneció y fijaste tu punto de reaparición."
				);
				break; // Fase 7
			case "sleep_rejected":
				flashMessage("🌙 Solo puedes dormir de noche.");
				break; // Fase 7
			case "health_update":
				applyHealth(data.health, data.maxHealth, data.absorption);
				break;
			case "xp_update":
				// Fase 9 (Bloque C): xpInto/xpToNext llegan del servidor (curva MC
				// no lineal) — la barra pinta el progreso real dentro del nivel.
				applyXp(data.xp, data.level, data.xpInto, data.xpToNext);
				break;
			case "level_up":
				flashMessage(`⬆️ ¡Subiste al nivel ${data.level}!`);
				applyXp(data.xp, data.level);
				break;
			case "tool_broke": {
				playCrack();
				flashMessage("💥 ¡Tu herramienta se rompió!");
				break;
			}
			case "food_update": {
				if (data.food === 0)
					flashMessage("🍗 ¡Estás hambriento! Busca comida.");
				applyFood(data.food, data.saturation);
				break;
			}
			case "eat_rejected":
				flashMessage("😋 ¡No tienes hambre!");
				break;
			case "crafting_grid_update":
				applyCraftingGrid(data.grid, data.success);
				break;
			case "furnace_state":
				applyFurnaceState(data);
				break;
			case "chest_state":
				applyChestState(data);
				break; // Fase 6: slots del cofre abierto
			case "bundle_state":
				applyBundleState(data);
				break; // Fase 21.5 (F4): slots de la mochila
			case "jukebox_state": {
				// Fase 21.5 (D6): el jukebox en (x,y,z) tiene o no tiene disco.
				if (data.disc && data.disc > 0) playDisc(data.disc);
				else stopDisc();
				break;
			}
			case "note_play": {
				// Fase 21.5 (D6): note block emite un sonido con el pitch dado.
				playNote(data.note);
				break;
			}
			case "door_state":
				// Fase 13 (L2): apertura/cierre de una puerta/portón — el estado
				// afecta a la colisión local (solidAt). La puerta ocupa 2 celdas:
				// el estado aplica a la inferior (la que manda el servidor) y a la
				// superior (se comprueba al clicar/atravesar cualquiera de las dos).
				setDoorOpen(data.x, data.y, data.z, !!data.open);
				setDoorOpen(data.x, data.y + 1, data.z, !!data.open);
				break;
			case "tnt_fuse": {
				// Fase 10 (D2/F2): mecha encendida — sonido de chisporroteo y un
				// fogonazo de partículas en el bloque (feedback del "clic derecho").
				playTntFuse();
				spawnBlockPlace(data.x, data.y, data.z);
				break;
			}
			case "tnt_explode": {
				// Fase 10 (D2/F2): explosión — boom grave + ráfaga de partículas
				// (la geometría ya la actualizan los block updates del cráter).
				playTntExplode();
				spawnBlockBreak(data.x, data.y, data.z);
				break;
			}
			case "time_set":
				// Fase 6: /time set re-sincroniza el ciclo visual; Fase 8 (B8):
				// también la fase lunar (el servidor manda moonTime en el mismo evento).
				initDayNight(data.dayTime, data.moonTime);
				break;
			case "seed_rejected":
				onSeedRejected(data.reason);
				break; // Fase 6: el servidor no pudo cambiar de semilla
			case "textures_reload": {
				// Fase 6: hot-reload del atlas (sin recargar la página); Fase 19
				// (E): el atlas de ICONOS también se recarga en caliente y se
				// repintan los slots visibles (hotbar + paneles abiertos).
				hotReloadTextures();
				reloadItemIcons();
				repaintIcons();
				flashMessage("🔄 Atlas de texturas recargado");
				break;
			}
			case "chat":
				addChatLine(data.id === playerName ? "Tú" : data.id, data.message);
				break;
			default:
				// CL-3 (C6): eventos desconocidos se loguean y se ignoran (un
				// servidor más nuevo puede mandar eventos que este cliente no
				// conoce; antes se rompía el switch en silencio).
				// biome-ignore lint/suspicious/noConsole: log de recuperación del cliente
				console.warn(`[ws] evento desconocido: ${event}`);
		}
	} catch {
		// biome-ignore lint/suspicious/noConsole: log de recuperación del cliente
		console.warn("[ws] mensaje WS ignorado:", String(e.data).slice(0, 80));
	}
});
