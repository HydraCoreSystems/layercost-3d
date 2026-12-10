/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { APP_STORE_PRODUCTS, FREE_PLAN, PRODUCT_IDS, TERMS_OF_USE_TEXT, resolveTier, tierForProductId } from '../iapService';
import { FEATURE_MIN_TIER, canUse, type Feature } from '../tierGates';

const ALL = Object.keys(FEATURE_MIN_TIER) as Feature[];
const unlocked = (ids: string[]) => ALL.filter((f) => canUse(resolveTier(ids), f)).sort();
const need = (t: 'free' | 'pro' | 'studio') => ALL.filter((f) => FEATURE_MIN_TIER[f] === t);

describe('product to tier to feature matrix', () => {
  const pro = [...need('free'), ...need('pro')].sort();
  const studio = [...need('free'), ...need('pro'), ...need('studio')].sort();
  it('no purchase is free', () => expect(unlocked([])).toEqual(need('free').sort()));
  it('Pro lifetime unlocks free plus Pro features only', () => {
    expect(tierForProductId(PRODUCT_IDS.proLifetime)).toBe('pro');
    expect(unlocked([PRODUCT_IDS.proLifetime])).toEqual(pro);
  });
  it('Studio monthly and annual each unlock everything', () => {
    expect(unlocked([PRODUCT_IDS.studioMonthly])).toEqual(studio);
    expect(unlocked([PRODUCT_IDS.studioAnnual])).toEqual(studio);
  });
  it('Pro plus Studio resolves to Studio, and lapse of Studio falls back to Pro', () => {
    expect(resolveTier([PRODUCT_IDS.proLifetime, PRODUCT_IDS.studioMonthly])).toBe('studio');
    expect(resolveTier([PRODUCT_IDS.proLifetime])).toBe('pro');
  });
  it('keeps the offer: Pro $8.99, Studio $3.99 or $29.99', () => {
    const p = (id: string) => APP_STORE_PRODUCTS.find((x) => x.productId === id)!.priceString;
    expect(p(PRODUCT_IDS.proLifetime)).toBe('$8.99');
    expect(p(PRODUCT_IDS.studioMonthly)).toBe('$3.99 / month');
    expect(p(PRODUCT_IDS.studioAnnual)).toBe('$29.99 / year');
  });
});

describe('copy truth', () => {
  const shown = [
    JSON.stringify(FREE_PLAN),
    JSON.stringify(APP_STORE_PRODUCTS),
    TERMS_OF_USE_TEXT,
    ...['app/(tabs)/studio.tsx', 'app/(tabs)/index.tsx', 'app/(tabs)/_layout.tsx'].map((f) =>
      readFileSync(f, 'utf8')
        .replace(/forStore\((['`])(?:(?!\1).)*\1/g, 'forStore(')
        .split('\n')
        .filter((l) => !/^\s*(\/\/|\/\*|\*|\{\/\*)/.test(l))
        .join('\n')
    ),
  ].join('\n');
  it('does not call local templates AI or the profit log a tax ledger', () => {
    expect(shown).not.toMatch(/\bAI (Etsy|Marketplace|listing|Listing)/);
    expect(shown).not.toMatch(/Unlimited AI/);
    expect(shown).not.toMatch(/[Tt]ax (&|and)? ?(Net )?(Profit )?[Ll]edger|tax ledger/);
  });
  it('does not claim scanning or the old $2.49 figure', () => {
    expect(shown).not.toMatch(/Scan Slicer Screen|Slicer Screen Reader|Live Text camera|Google Lens/);
    expect(shown).not.toContain('2.49');
    expect(shown).toContain('$2.50/mo effective');
  });
  it('lists PDF price sheets as free and not under Pro or Studio', () => {
    expect(FREE_PLAN.features.join(' ')).toMatch(/PDF price sheets/);
    for (const p of APP_STORE_PRODUCTS) expect(JSON.stringify(p)).not.toMatch(/PDF/);
  });
});
