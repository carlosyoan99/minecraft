// ============================================================
// GLOBALES DE DIAGNÓSTICO DEL CLIENTE (Fase 22.2, Bloque C)
// Declaración de los ganchos `window.__mc*` que el cliente expone
// para el HUD F3 (public/debug.js) y auditorías por consola.
//
// Solo anotación: este archivo NO se carga en runtime (el cliente
// sigue sin build step; tsc lo usa únicamente para verificar).
// Se amplía con cada global nuevo que introduzca un módulo.
// ============================================================

interface Window {
	/** ms medios de tick del servidor (evento server_metrics, Fase 7). */
	__mcServerTickMs?: number;
	/** ms medios de generación de chunks en el servidor (server_metrics). */
	__mcChunkGenMs?: number;
	/** Telemetría de daño (damage_debug): cola circular de las últimas 20 entradas. */
	__mcLastDamage?: unknown[];
}
