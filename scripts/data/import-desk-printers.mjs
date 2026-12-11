// Converts the desk printer file (snake case, one source per record) into our PrinterModelRecord files.
// Usage: node scripts/data/import-desk-printers.mjs <desk.json> [accessedDate]
// Writes data/printers/<brand-slug>.json. Missing stays missing. Nothing is defaulted.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const input = process.argv[2];
const accessed = process.argv[3] || '2026-12-10';
if (!input) { console.error('usage: import-desk-printers.mjs desk.json [date]'); process.exit(1); }

// Only these query keys survive. Everything else is tracking, session, affiliate or personal data.
const KEEP = new Set(['title', 'oldid']);
export function cleanUrl(u) {
  const url = new URL(u);
  url.hostname = url.hostname.toLowerCase();
  const keep = [...url.searchParams.entries()].filter(([k]) => KEEP.has(k));
  url.search = '';
  for (const [k, v] of keep) url.searchParams.append(k, v);
  url.hash = '';
  return url.toString();
}
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const desk = JSON.parse(readFileSync(input, 'utf8'));
const byBrand = new Map();
for (const d of desk) {
  const src = cleanUrl(d.source_url);
  const fact = (value) => ({ value, sourceUrl: src, accessed });
  const facts = {};
  const bv = d.build_volume_mm;
  if (bv && bv.x && bv.y && bv.z) facts.buildVolumeMm = fact({ x: bv.x, y: bv.y, z: bv.z });
  if (d.max_nozzle_c != null) facts.hotendMaxC = fact(d.max_nozzle_c);
  if (d.max_bed_c != null) facts.bedMaxC = fact(d.max_bed_c);
  if (d.nozzle_mm_default != null) facts.nozzleDefaultMm = fact(d.nozzle_mm_default);
  if (d.enclosure && d.enclosure !== 'unknown') facts.enclosure = fact(d.enclosure);
  if (Array.isArray(d.materials) && d.materials.length) facts.makerMaterials = fact(d.materials);
  const rec = {
    id: d.id, brand: d.brand, model: d.model, revisionOf: null, revisionNote: null, technology: 'fdm',
    reviewer: 'desk agents, imported by Claude', reviewedOn: accessed,
    ...(d.notes ? { deskNotes: [d.notes] } : {}),
    facts,
  };
  const key = slug(d.brand);
  if (!byBrand.has(key)) byBrand.set(key, []);
  byBrand.get(key).push(rec);
}
const out = join(root, 'data/printers');
mkdirSync(out, { recursive: true });
let n = 0;
for (const [k, list] of byBrand) { writeFileSync(join(out, `${k}.json`), JSON.stringify(list, null, 2) + '\n'); n += list.length; }
console.log(`wrote ${n} records in ${byBrand.size} brand files`);
