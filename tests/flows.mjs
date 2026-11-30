// Runs every flow check against the shared mock backend. Exit code 1 if any check fails.
import { runAll } from '../src/core/scenarios.js';
const res = runAll(); let checks = 0, bad = 0;
for (const r of res) {
  console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.id}  ${r.group.padEnd(9)} ${r.title}  (${r.steps.length} checks)`);
  for (const s of r.steps) { checks++; if (!s.pass) { bad++; console.log('        x ' + s.text + '  got: ' + s.got); } }
}
console.log(`\n${res.filter((r) => r.pass).length}/${res.length} flows, ${checks - bad}/${checks} checks passed`);
process.exit(bad ? 1 : 0);
