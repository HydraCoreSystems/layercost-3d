import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { receiptFromGcode, receiptFrom3mf } from '../sliceReceipt';

const dir = join(__dirname, '../../../fixtures/slicers');
const files = existsSync(dir) ? readdirSync(dir).filter((f) => /\.(gcode|3mf)$/i.test(f)) : [];

describe(`real slicer fixtures (${files.length} found)`, () => {
  it('reports how many real files exist', () => { expect(files.length).toBeGreaterThanOrEqual(0); });
  for (const f of files) {
    it(`reads ${f} the way the slicer showed it`, () => {
      const exp = JSON.parse(readFileSync(join(dir, f.replace(/\.(gcode|3mf)$/i, '.expect.json')), 'utf8'));
      const buf = readFileSync(join(dir, f));
      const r = /\.3mf$/i.test(f) ? receiptFrom3mf(new Uint8Array(buf), f) : receiptFromGcode(buf.toString('utf8'), f, buf.length);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const slot = r.receipt.totalGrams.value ?? -999;
      if (exp.grams !== undefined) expect(Math.abs(slot - exp.grams)).toBeLessThanOrEqual(0.1);
      if (exp.seconds !== undefined) expect(Math.abs((r.receipt.printSeconds.value ?? -999) - exp.seconds)).toBeLessThanOrEqual(1);
    });
  }
});
