"use strict";
const { Reporter } = require("./helpers.js");
const timers = require("../server/timers.js");
const r = new Reporter();

r.check("timers exporta start", typeof timers.start === "function");
r.check("timers exporta setWorldTimeFn", typeof timers.setWorldTimeFn === "function");
r.check("timers exporta setBroadcastFn", typeof timers.setBroadcastFn === "function");
r.check("timers exporta setBroadcastMiningFn", typeof timers.setBroadcastMiningFn === "function");
r.done();
