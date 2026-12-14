"use strict";
// ============================================================
// GUARDIAS DE SESIÓN DE MUNDO (F17/F18)
// No toca F23.
// ============================================================
const { Reporter } = require("./helpers.js");
const wsmod = require("../server/world-session.js");

const r = new Reporter();

for (const name of [
	"handleJoinWorld",
	"handleSetSeed",
	"handleWorldDelete",
	"handleWorldClone",
	"handleWorldRename",
	"handleWorldGamemode",
	"handleLeaveWorld"
]) {
	r.check(`world-session exporta ${name}`, typeof wsmod[name] === "function");
}

r.check("cooldownRejected exportado (opcional)", wsmod.cooldownRejected === undefined || typeof wsmod.cooldownRejected === "function");

r.done();
