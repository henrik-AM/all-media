/* lib/rueckweg.ts für Node laden — die echte Datei, keine Nachbildung. */
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const quelle = fs.readFileSync(path.join(__dirname, '../lib/rueckweg.ts'), 'utf8');
const m = { exports: {} };
new Function('module', 'exports', ts.transpileModule(quelle, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText)(m, m.exports);
module.exports = m.exports;
