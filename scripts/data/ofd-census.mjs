// Pins and counts a local checkout of the Open Filament Database (MIT).
// Usage: node scripts/data/ofd-census.mjs /path/to/open-filament-database > data/ofd-census.json
// Counts come from the checkout itself, never from memory. The commit hash is read from git.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const root = process.argv[2];
if (!root || !existsSync(join(root, 'data'))) {
  console.error('Give the path to an open-filament-database checkout.');
  process.exit(1);
}
const dirs = (p) => readdirSync(p).filter((n) => statSync(join(p, n)).isDirectory());
const git = (...a) => execFileSync('git', ['-C', root, ...a], { encoding: 'utf8' }).trim();

let brands = 0, materials = 0, filaments = 0, variants = 0, sizes = 0;
const brandNames = [];
for (const b of dirs(join(root, 'data'))) {
  if (!existsSync(join(root, 'data', b, 'brand.json'))) continue;
  brands++;
  brandNames.push(b);
  for (const m of dirs(join(root, 'data', b))) {
    if (!existsSync(join(root, 'data', b, m, 'material.json'))) continue;
    materials++;
    for (const f of dirs(join(root, 'data', b, m))) {
      const fj = join(root, 'data', b, m, f, 'filament.json');
      if (!existsSync(fj)) continue;
      filaments++;
      for (const v of dirs(join(root, 'data', b, m, f))) {
        const vj = join(root, 'data', b, m, f, v, 'variant.json');
        if (!existsSync(vj)) continue;
        variants++;
        const sj = join(root, 'data', b, m, f, v, 'sizes.json');
        try {
          const j = JSON.parse(readFileSync(sj, 'utf8'));
          if (Array.isArray(j)) sizes += j.length;
        } catch { /* missing or unreadable sizes counts as zero sizes for that variant */ }
      }
    }
  }
}
const license = readFileSync(join(root, 'LICENSE'), 'utf8');
const out = {
  source: 'Open Filament Database',
  url: 'https://github.com/SimplyPrint/open-filament-database',
  license: 'MIT',
  licenseFileSha256: createHash('sha256').update(license).digest('hex'),
  commit: git('rev-parse', 'HEAD'),
  commitDate: git('log', '-1', '--format=%cI'),
  counts: { brands, materials, filaments, variants, sizes },
  note: 'Raw checkout counts before any quality filter. The app ships only a filtered snapshot and states its own counts.',
};
console.log(JSON.stringify(out, null, 2));
