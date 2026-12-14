"use strict";
const { Reporter } = require("./helpers.js");
const fs = require("node:fs");
const path = require("node:path");
const r = new Reporter();

const serverPath = path.join(__dirname, "..", "server", "server.js");
const rootServer = path.join(__dirname, "..", "server.js");
r.check("existe server/server.js", fs.existsSync(serverPath));
r.check("existe server.js raíz", fs.existsSync(rootServer));

const src = fs.readFileSync(serverPath, "utf8");
r.check("server/server.js menciona modo menú/SEED", src.includes("SEED") || src.includes("menu"));
r.check("server/server.js maneja SIGTERM o SIGINT", src.includes("SIGTERM") || src.includes("SIGINT"));

r.done();
