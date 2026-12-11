// Quality filtered snapshot of the Open Filament Database (MIT).
// Usage: node scripts/data/build-filaments.mjs /path/to/open-filament-database
// Keeps only filaments with a density, a sane print temperature range and at least one spool size.
// Counts of kept and dropped, with reasons, are written into the file and shown in the app.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = process.argv[2];
if (!root || !existsSync(join(root, 'data'))) { console.error('Give the checkout path.'); process.exit(1); }
const out = join(dirname(fileURLToPath(import.meta.url)), '../../src/library/filaments.generated.json');
const dirs = (p) => readdirSync(p).filter((n) => statSync(join(p, n)).isDirectory());
// Long dash characters become a plain hyphen, because the app never shows them.
const read = (p) => JSON.parse(readFileSync(p, 'utf8').replace(/[\u2013\u2014]/g, '-'));
const git = (...a) => execFileSync('git', ['-C', root, ...a], { encoding: 'utf8' }).trim();

const drops = { noDensity: 0, badDensity: 0, noTemps: 0, badTemps: 0, noSizes: 0 };
let raw = 0;
const rows = [];
const brandNames = {};
for (const b of dirs(join(root, 'data'))) {
  const bp = join(root, 'data', b, 'brand.json');
  if (!existsSync(bp)) continue;
  brandNames[b] = read(bp).name ?? b;
  for (const m of dirs(join(root, 'data', b))) {
    if (!existsSync(join(root, 'data', b, m, 'material.json'))) continue;
    for (const fl of dirs(join(root, 'data', b, m))) {
      const fp = join(root, 'data', b, m, fl, 'filament.json');
      if (!existsSync(fp)) continue;
      raw++;
      const f = read(fp);
      const d = f.density;
      if (d === undefined || d === null) { drops.noDensity++; continue; }
      if (!(d >= 0.8 && d <= 2.5)) { drops.badDensity++; continue; }
      const lo = f.min_print_temperature, hi = f.max_print_temperature;
      if (lo == null || hi == null) { drops.noTemps++; continue; }
      if (!(lo >= 100 && hi <= 500 && lo <= hi)) { drops.badTemps++; continue; }
      const sp = join(root, 'data', b, m, fl, 'sizes.json');
      const vdirs = dirs(join(root, 'data', b, m, fl));
      const sizes = new Set(), diam = new Set();
      for (const v of vdirs) {
        const p = join(root, 'data', b, m, fl, v, 'sizes.json');
        if (existsSync(p)) for (const s of read(p)) { if (s.filament_weight > 0) sizes.add(s.filament_weight); if (s.diameter) diam.add(s.diameter); }
      }
      if (existsSync(sp)) for (const s of read(sp)) { if (s.filament_weight > 0) sizes.add(s.filament_weight); if (s.diameter) diam.add(s.diameter); }
      if (sizes.size === 0) { drops.noSizes++; continue; }
      rows.push({
        brand: brandNames[b], material: m, name: f.name, densityGcm3: d,
        printC: [lo, hi], bedC: f.min_bed_temperature != null && f.max_bed_temperature != null ? [f.min_bed_temperature, f.max_bed_temperature] : null,
        weightsG: [...sizes].sort((x, y) => x - y), diametersMm: [...diam].sort(), colors: vdirs.length,
      });
    }
  }
}
rows.sort((a, b) => a.brand.localeCompare(b.brand) || a.material.localeCompare(b.material) || a.name.localeCompare(b.name));
const pack = {
  source: 'Open Filament Database', url: 'https://github.com/SimplyPrint/open-filament-database', license: 'MIT',
  licenseFileSha256: createHash('sha256').update(readFileSync(join(root, 'LICENSE'))).digest('hex'),
  commit: git('rev-parse', 'HEAD'), commitDate: git('show', '-s', '--format=%cI', 'HEAD'),
  counts: { rawFilaments: raw, kept: rows.length, dropped: drops },
  brands: new Set(rows.map((r) => r.brand)).size,
  rows,
};
writeFileSync(out, JSON.stringify(pack) + '\n');
const lic = readFileSync(join(root, 'LICENSE'), 'utf8');
writeFileSync(join(dirname(out), 'ofd-LICENSE.txt'), lic);
writeFileSync(join(dirname(out), 'ofdLicense.ts'), '// Generated from ofd-LICENSE.txt by build-filaments.mjs. Do not edit.\nexport const OFD_LICENSE_TEXT = ' + JSON.stringify(lic) + ';\n');
console.log(JSON.stringify({ ...pack, rows: undefined }, null, 1));
