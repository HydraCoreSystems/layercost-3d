// Follow up research pass, 2026-12-10. Each patch cites the maker page that states the value.
// AI at build time only: a person can open every link. Anything a page did not state stays missing or is dropped.
// Run after import-desk-printers.mjs: node scripts/data/followups-2026-12-10.mjs
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '../../data/printers');
const D = '2026-12-10';
const f = (value, sourceUrl) => ({ value, sourceUrl, accessed: D });

const A1_SPEC = 'https://bambulab.com/en/a1/tech-specs';
const P1P = 'https://us.store.bambulab.com/products/p1p';
const X1C = 'https://public-cdn.bambulab.com/store/X1-Carbon%20tech%20specs.pdf';
const X1E = 'https://cdn1.bambulab.com/x1e/spec/X1E%20Spec(EN).pdf';
const K1K1MAX = 'https://store.creality.com/uk/blogs/tutorial/creality-k1-vs-k1-max';
const PRUSA_C1 = 'https://www.prusa3d.com/en/product/prusa-core-one/';
const MINI_SPECS = 'https://www.prusa3d.com/3d-printers/994-original-prusa-mini.html';
const MINI_PAGE = 'https://www.prusa3d.com/en/product/original-prusa-mini-3';
const N4_MANUAL = "https://download.elegoo.com/06%20FDM%20Printer/02%20ELEGOO%20Neptune%20Series%20Files/Neptune%204/3.%20User%27s%20Guide/1.User%20Manual/NEPTUNE%204%20%20User%20Manual-English-V1.7.pdf";

const patches = [
  { id: 'bambu-a1', set: {
      hotendMaxC: f(300, A1_SPEC), bedMaxC: f(100, A1_SPEC), buildVolumeMm: f({ x: 256, y: 256, z: 256 }, A1_SPEC),
      nozzleDefaultMm: f(0.4, A1_SPEC), nozzleDiametersMm: f([0.2, 0.4, 0.6, 0.8], A1_SPEC),
      enclosure: f('open', 'https://bambulab.com/en/support/buying-guide/a1') } },
  { id: 'bambu-p1p', note: 'Desk source was the P1S page. Rebuilt from the P1P page. The page does not say open frame outright, so enclosure is dropped.',
    set: { buildVolumeMm: f({ x: 256, y: 256, z: 256 }, P1P), hotendMaxC: f(300, P1P), bedMaxC: f(100, P1P), nozzleDefaultMm: f(0.4, P1P),
      makerMaterials: f(['PLA', 'PETG', 'TPU', 'PVA', 'PET', 'PA', 'PC', 'ABS', 'ASA'], P1P) },
    drop: ['enclosure'] },
  { id: 'bambu-x1-carbon', set: { nozzleDiametersMm: f([0.2, 0.4, 0.6, 0.8], X1C) } },
  { id: 'bambu-x1e', set: {
      hotendMaxC: f(320, X1E), nozzleDefaultMm: f(0.4, X1E), nozzleDiametersMm: f([0.2, 0.4, 0.6, 0.8], X1E),
      enclosure: f('enclosed_heated', X1E),
      makerMaterials: f(['PLA', 'PETG', 'TPU', 'PVA', 'BVOH', 'ABS', 'ASA', 'PC', 'PA', 'PET'], X1E) } },
  { id: 'creality-k1', set: { enclosure: f('enclosed', K1K1MAX) } },
  { id: 'creality-k1-max', set: { enclosure: f('enclosed', K1K1MAX) } },
  { id: 'prusa-core-one', note: 'Desk source was the MK4S page. Build volume and enclosure rebuilt from the maker CORE One page. Nozzle and bed temperatures were not shown by a maker page in this pass, so they are dropped.',
    set: { buildVolumeMm: f({ x: 250, y: 220, z: 270 }, PRUSA_C1), enclosure: f('enclosed_heated', PRUSA_C1) },
    drop: ['hotendMaxC', 'bedMaxC', 'nozzleDefaultMm'] },
  { id: 'prusa-mini-plus', note: 'Desk source was the MK3S page. Rebuilt from the maker MINI+ pages.',
    set: { buildVolumeMm: f({ x: 180, y: 180, z: 180 }, MINI_PAGE), hotendMaxC: f(280, MINI_SPECS), bedMaxC: f(100, MINI_SPECS) },
    drop: ['nozzleDefaultMm'] },
  { id: 'elegoo-neptune-4', set: { nozzleDefaultMm: f(0.4, N4_MANUAL), hotendMaxC: f(300, N4_MANUAL), bedMaxC: f(110, N4_MANUAL) } },
];

const log = [];
const files = readdirSync(dir).filter((x) => x.endsWith('.json'));
const byId = new Map();
for (const file of files) {
  const list = JSON.parse(readFileSync(join(dir, file), 'utf8'));
  for (const r of list) byId.set(r.id, { file, list, r });
}
for (const p of patches) {
  const hit = byId.get(p.id);
  if (!hit) { console.error('missing record', p.id); process.exit(1); }
  Object.assign(hit.r.facts, p.set || {});
  for (const k of p.drop || []) delete hit.r.facts[k];
  hit.r.reviewer = 'desk agents, imported by Claude, follow up by Claude';
  if (p.note) log.push(`- ${p.id}: ${p.note}`);
}
const touched = new Set(patches.map((p) => byId.get(p.id).file));
for (const file of touched) writeFileSync(join(dir, file), JSON.stringify(byId.get(patches.find((p) => byId.get(p.id).file === file).id).list, null, 2) + '\n');
writeFileSync(join(dir, '../../docs/rich-core/PRINTER_FOLLOWUP_2026-12-10.md'), `# Printer follow up corrections, 2026-12-10\n\n${log.join('\n')}\n`);
console.log(`patched ${patches.length} records in ${touched.size} files`);
