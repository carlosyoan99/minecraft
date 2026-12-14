// ============================================================
// INPUT (Fase 18, D-8): DESPACHADOR entre modos.
// El input del juego (teclado WASD/hotbar/paneles, ratón minar/atacar/
// colocar, raycast y telemetría) vive en game-input.js; la pausa/menú
// (Escape) en menu-input.js; los controles táctiles en touch.js. Este
// archivo los importa (los listeners se registran al importar) y re-exporta
// la fachada que usan network.js (onBlockMined) — mismo API que el input.js
// monolítico.
// ============================================================
import "./game-input.js";
import "./menu-input.js";
import "./touch.js";

// Fase 23: hook de "bloque recién minado" (B7). El registro vive en la HOJA
// minedhook.js: game-input.js registra (setOnBlockMined) y network.js invoca
// (notifyBlockMined) sin pasar por este despachador ni por game-input (rompe
// el ciclo input>game-input>player>network de madge). Aquí solo se re-exporta
// por compatibilidad con quien importe la fachada.
export { notifyBlockMined, setOnBlockMined } from "./minedhook.js";
