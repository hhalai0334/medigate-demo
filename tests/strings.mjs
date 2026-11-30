// Lists interface text that has no French translation yet. Usage: node tests/strings.mjs [--all]
import { readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';
import { tokenizer } from 'acorn';
import { fr } from '../src/core/fr.js';
const FILES = ['ui/kit.jsx', 'apps/visitor.jsx', 'apps/desktop.jsx', 'apps/staff.jsx', 'apps/hospital.jsx', 'apps/hospital-config.jsx', 'apps/platform.jsx', 'apps/lab.jsx', 'core/engine.js', 'core/seed.js'];
const SKIP = /^(Arrow|Escape|Tab$|America\/|LG4|R-|TERM-|AC$|SN-|COR-|MediGate$|Error|Unknown command|Not (available|found)$)|^M[\d ]|https?:|^[A-Z]{3} \d|^PERMIT:|^otpauth/;
const out = new Map();
for (const f of FILES) {
  const src = transformSync(readFileSync(new URL('../src/' + f, import.meta.url), 'utf8'), { loader: 'jsx', charset: 'utf8' }).code;
  for (const tok of tokenizer(src, { ecmaVersion: 2023, sourceType: 'module' })) {
    if (tok.type.label !== 'string') continue; const s = tok.value;
    if (!/^([A-Z+{]|ch\.|req\.|msg\.)/.test(s) || SKIP.test(s) || !/[a-z]{2}/.test(s) || out.has(s)) continue;
    out.set(s, f);
  }
}
const miss = [...out].filter(([s]) => !(s in fr));
if (process.argv.includes('--all')) miss.forEach(([s, f]) => console.log(`${f.split('/').pop()}\t${s}`));
const by = {}; for (const [, f] of miss) by[f] = (by[f] || 0) + 1;
console.error(`${out.size - miss.length}/${out.size} translated`, by);
