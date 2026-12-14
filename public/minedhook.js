// ============================================================
// HOOK DE BLOQUE RECIÉN MINADO (Fase 23, ex-input.js): registro invertible
// del aviso B7. game-input.js registra su onBlockMined (setOnBlockMined)
// al cargarse; network.js lo invoca (notifyBlockMined) al llegar un
// block_update a AIR. Hoja sin dependencias: antes network.js importaba
// onBlockMined de input.js (que re-exportaba de game-input.js) y eso
// cerraba el ciclo input>game-input>player>network (madge). input.js
// re-exporta estas dos funciones como fachada.
// ============================================================
let blockMinedHook = null;

export function setOnBlockMined(fn) {
	blockMinedHook = fn;
}

export function notifyBlockMined(x, y, z) {
	if (blockMinedHook) blockMinedHook(x, y, z);
}
