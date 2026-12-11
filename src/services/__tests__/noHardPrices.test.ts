import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

// No plan price may be written in the app. Electricity rates and marketplace fee text are not plan prices.
const files = [
  'src/services/iapService.ts', 'src/services/tierGates.ts', 'src/services/EntitlementProvider.tsx', 'src/perks/perks.ts',
  'app/(tabs)/_layout.tsx', 'app/(tabs)/studio.tsx', 'app/(tabs)/index.tsx', 'app/(tabs)/catalog.tsx', 'app/(tabs)/garage.tsx', 'app/(tabs)/settings.tsx',
  ...readdirSync('app/tools').map((f) => join('app/tools', f)),
];
const PLAN_NUMBERS = /\$ ?(8\.99|14\.99|3\.99|29\.99|2\.50|2\.49)|\b(8\.99|14\.99|29\.99)\b/;

describe('plan prices', () => {
  for (const f of files) {
    it(`${f} writes no plan price`, () => {
      const lines = readFileSync(f, 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\/\*|\*)/.test(l));
      expect(lines.filter((l) => PLAN_NUMBERS.test(l))).toEqual([]);
    });
  }
  it('plan cards read the live store price and show no dollar fallback', () => {
    const t = readFileSync('app/(tabs)/_layout.tsx', 'utf8');
    expect(t).toContain('storePrices[p.productId]?.displayPrice');
  });
});
