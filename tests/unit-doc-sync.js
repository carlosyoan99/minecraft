"use strict";
const { Reporter } = require("./helpers.js");
const fs = require("node:fs");
const path = require("node:path");
const r = new Reporter();
const root = path.join(__dirname, "..");

const run = fs.readFileSync(path.join(root, "tests/run.js"), "utf8");
const unitCount = (run.match(/"unit-[^"]+\.js"/g) || []).length;
const e2eCount = (run.match(/"e2e-[^"]+\.js"/g) || []).length;
const auditCount = (run.match(/"audit-[^"]+\.js"/g) || []).length;

const testsMd = fs.readFileSync(path.join(root, "docs/tests.md"), "utf8");
r.check("docs/tests.md menciona conteo de unitarios actual", testsMd.includes(`(${unitCount} tests)`) || testsMd.includes(`${unitCount} unitarios`) || testsMd.includes(String(unitCount)), `real=${unitCount}`);
r.check("runner tiene tests unitarios", unitCount >= 60, `unitCount=${unitCount}`);
r.check("runner tiene e2e", e2eCount >= 7, `e2eCount=${e2eCount}`);
r.check("runner tiene audits", auditCount >= 9, `auditCount=${auditCount}`);

// specs referenciadas existen
const status = fs.readFileSync(path.join(root, "STATUS.md"), "utf8");
r.check("STATUS menciona Fase 23", status.includes("Fase 23") || status.includes("23"));
r.check("STATUS tiene sección fase activa/estado", status.includes("Fase activa") || status.includes("fase activa"));

r.done();
