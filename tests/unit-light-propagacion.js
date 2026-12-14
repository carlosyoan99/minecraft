"use strict";
const { Reporter, loaderESM } = require("./helpers.js");
const r = new Reporter();

(async () => {
	const light = await loaderESM("public/lighting.js");
	r.check("lighting exporta función", typeof light === "object" && light !== null);
	// API esperada (nombres pueden variar)
	const hasAny = ["computeLight","bakeChunkLight","getLight","propagateLight","LIGHT_RADIUS"].some(k => k in light);
	r.check("lighting expone API de luz", hasAny, `keys=${Object.keys(light).slice(0,10).join(",")}`);
	r.done();
})();
