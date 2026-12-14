// ============================================================
// ESTADO LOCAL DE PUERTAS (Fase 23, ex-network.js): qué puertas están
// abiertas según los door_state del servidor. Hoja sin dependencias:
// network.js escribe (setDoorOpen/clearDoorStates) y player.js lee
// (isDoorOpen para la colisión). Antes vivía en network.js y player.js
// importaba de ahí, cerrando el ciclo player↔network (madge).
// Efímero, como el servidor: no se persiste.
// ============================================================
const doorStates = new Map();

export function isDoorOpen(x, y, z) {
	return !!doorStates.get(`${x},${y},${z}`);
}

export function setDoorOpen(x, y, z, open) {
	if (open) doorStates.set(`${x},${y},${z}`, true);
	else doorStates.delete(`${x},${y},${z}`);
}

export function clearDoorStates() {
	doorStates.clear();
}
