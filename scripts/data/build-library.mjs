// Merges data/printers/*.json into the one bundled file the app reads.
// Run after import and follow up: node scripts/data/build-library.mjs
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const dir = join(root, 'data/printers');
const all = readdirSync(dir).filter((f) => f.endsWith('.json')).sort()
  .flatMap((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));
all.sort((a, b) => a.brand.localeCompare(b.brand) || a.model.localeCompare(b.model));
// Desk working notes stay out of the app until a person reviews them.
const out = all.map(({ deskNotes, ...rest }) => rest);
writeFileSync(join(root, 'src/library/printers.generated.json'), JSON.stringify({ dataDate: '2026-12-10', records: out }) + '\n');
console.log(`bundled ${out.length} records`);
