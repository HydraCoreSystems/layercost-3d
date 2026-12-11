// Second maker page pass, 2026-12-10. Run after followups-2026-12-10.mjs, then library:build.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = join(dirname(fileURLToPath(import.meta.url)), '../../data/printers');
const f = (value, sourceUrl) => ({ value, sourceUrl, accessed: '2026-12-10' });
const SIZES = [0.2, 0.4, 0.6, 0.8];
const P1S = 'https://us.store.bambulab.com/products/p1s';
const patches = [
  { id: 'bambu-p1s', set: { nozzleDiametersMm: f(SIZES, 'https://wiki.bambulab.com/en/p1/manual/unboxing-p1s_combo') } },
  { id: 'bambu-p1p', set: { nozzleDiametersMm: f(SIZES, P1S), enclosure: f('open', P1S) } },
  { id: 'bambu-a1-mini', set: { nozzleDiametersMm: f(SIZES, 'https://bambulab.com/en/a1-mini/tech-specs') } },
  { id: 'bambu-h2d', set: { nozzleDiametersMm: f(SIZES, 'https://bambulab.com/en-us/h2d/tech-specs') } },
  { id: 'bambu-h2s', set: { nozzleDiametersMm: f(SIZES, 'https://bambulab.com/en-us/h2s/tech-specs') } },
  { id: 'bambu-p2s', set: { nozzleDiametersMm: f(SIZES, 'https://bambulab.com/en/p2s/specs') } },
];
const files = readdirSync(dir).filter((x) => x.endsWith('.json'));
const byId = new Map();
for (const file of files) { const list = JSON.parse(readFileSync(join(dir, file), 'utf8')); for (const r of list) byId.set(r.id, { file, list, r }); }
const touched = new Set();
for (const p of patches) {
  const hit = byId.get(p.id);
  if (!hit) { console.error('missing', p.id); process.exit(1); }
  Object.assign(hit.r.facts, p.set);
  touched.add(hit.file);
}
for (const file of touched) {
  const any = patches.find((p) => byId.get(p.id).file === file);
  writeFileSync(join(dir, file), JSON.stringify(byId.get(any.id).list, null, 2) + '\n');
}
console.log(`patched ${patches.length} records`);
