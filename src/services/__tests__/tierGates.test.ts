import { describe, it, expect } from 'vitest';
import {
  FEATURE_MIN_TIER,
  FREE_MARKETPLACE_PRESET_ID,
  canAddFilamentSlot,
  canAddPrinterProfile,
  canUse,
  canUseMarketplacePreset,
  canUsePlateQuantity,
  canEditQuoteFees,
  quoteTierReasons,
  quoteWithAvailableChannel,
  tierForQuote,
  requiredTierFor,
  tierAtLeast,
  type Feature,
} from '../tierGates';
import { MARKETPLACE_PRESETS } from '../../engine/marketplaceFees';
import type { MembershipTier } from '../../store/useLayerCostStore';

const FREE_FEATURES: Feature[] = ['singleFilamentCalculator', 'onePrinterProfile', 'basicMarkup', 'decisionReceipt', 'printerLibrary', 'geometryCheck'];
const PRO_FEATURES: Feature[] = ['amsBatchOptimizer', 'slicerImport', 'allMarketplacePresets', 'threeTierPricing', 'variantCompare', 'recipeBook', 'shopMemoryHistory', 'planBoard', 'rescuePath'];
const STUDIO_FEATURES: Feature[] = ['spoolDepletion', 'taxProfitLedger', 'lowFilamentWarnings', 'aiListingCopywriter', 'printerConnectors'];

describe('tier ordering', () => {
  it('ranks free below pro below studio', () => {
    expect(tierAtLeast('free', 'free')).toBe(true);
    expect(tierAtLeast('free', 'pro')).toBe(false);
    expect(tierAtLeast('pro', 'pro')).toBe(true);
    expect(tierAtLeast('pro', 'studio')).toBe(false);
    expect(tierAtLeast('studio', 'pro')).toBe(true);
  });
});

describe('feature gates', () => {
  it('opens the free features on every tier', () => {
    for (const tier of ['free', 'pro', 'studio'] as MembershipTier[]) {
      for (const f of FREE_FEATURES) expect(canUse(tier, f), `${tier} ${f}`).toBe(true);
    }
  });

  it('keeps Pro features closed on free and open on pro and studio', () => {
    for (const f of PRO_FEATURES) {
      expect(canUse('free', f), f).toBe(false);
      expect(canUse('pro', f), f).toBe(true);
      expect(canUse('studio', f), f).toBe(true);
      expect(requiredTierFor(f)).toBe('pro');
    }
  });

  it('keeps Studio Pass features closed on free and on the lifetime Pro unlock', () => {
    for (const f of STUDIO_FEATURES) {
      expect(canUse('free', f), f).toBe(false);
      expect(canUse('pro', f), f).toBe(false);
      expect(canUse('studio', f), f).toBe(true);
      expect(requiredTierFor(f)).toBe('studio');
    }
  });

  it('assigns every feature to exactly one list above', () => {
    const listed = [...FREE_FEATURES, ...PRO_FEATURES, ...STUDIO_FEATURES].sort();
    expect(Object.keys(FEATURE_MIN_TIER).sort()).toEqual(listed);
  });
});

describe('limits', () => {
  it('allows one filament slot on free and any number on pro', () => {
    expect(canAddFilamentSlot('free', 0)).toBe(true);
    expect(canAddFilamentSlot('free', 1)).toBe(false);
    expect(canAddFilamentSlot('pro', 4)).toBe(true);
    expect(canAddFilamentSlot('studio', 4)).toBe(true);
  });

  it('allows one printer profile on free and unlimited on paid tiers', () => {
    expect(canAddPrinterProfile('free', 0)).toBe(true);
    expect(canAddPrinterProfile('free', 1)).toBe(false);
    expect(canAddPrinterProfile('free', 5)).toBe(false);
    expect(canAddPrinterProfile('pro', 5)).toBe(true);
    expect(canAddPrinterProfile('studio', 5)).toBe(true);
  });

  it('limits free to a solo print and unlocks batches on pro', () => {
    expect(canUsePlateQuantity('free', 1)).toBe(true);
    expect(canUsePlateQuantity('free', 2)).toBe(false);
    expect(canUsePlateQuantity('pro', 16)).toBe(true);
  });

  it('limits free to the cash preset and opens every preset on pro', () => {
    expect(canUseMarketplacePreset('free', FREE_MARKETPLACE_PRESET_ID)).toBe(true);
    const others = MARKETPLACE_PRESETS.filter((m) => m.id !== FREE_MARKETPLACE_PRESET_ID);
    expect(others.length).toBeGreaterThan(0);
    for (const m of others) {
      expect(canUseMarketplacePreset('free', m.id), m.id).toBe(false);
      expect(canUseMarketplacePreset('pro', m.id), m.id).toBe(true);
    }
    expect(MARKETPLACE_PRESETS.some((m) => m.id === FREE_MARKETPLACE_PRESET_ID)).toBe(true);
  });
});

describe('quote channel policy', () => {
  it('disables fee editing only when the saved channel is substituted', () => {
    const quote = { marketplaceId: 'etsy' };
    expect(canEditQuoteFees('free', quote)).toBe(false);
    expect(quoteWithAvailableChannel('free', quote).marketplaceId).toBe(FREE_MARKETPLACE_PRESET_ID);
    expect(canEditQuoteFees('free', { marketplaceId: FREE_MARKETPLACE_PRESET_ID })).toBe(true);
    expect(canEditQuoteFees('pro', quote)).toBe(true);
    expect(quoteWithAvailableChannel('pro', quote)).toBe(quote);
  });
});

describe('trial, earned slots and the free first job', () => {
  const quote = {
    filamentSlots: [1, 2, 3].map((n) => ({ purgeGramsPerPlate: n * 10 })),
    plateQuantity: 4,
    marketplaceId: 'etsy',
  };
  it('the Studio trial opens every feature, rich core included', () => {
    for (const f of Object.keys(FEATURE_MIN_TIER) as Feature[]) expect(canUse('studio', f), f).toBe(true);
  });
  it('earned slots lift the free slot limit without changing purge or batch quantity', () => {
    expect(quoteTierReasons(quote, { tier: 'free' })).toHaveLength(2);
    expect(quoteTierReasons(quote, { tier: 'free', slotLimit: 3 })).toHaveLength(1);
    expect(quoteTierReasons({ ...quote, plateQuantity: 1 }, { tier: 'free', slotLimit: 3 })).toEqual([]);
    expect(quoteTierReasons(quote, { tier: 'pro' })).toEqual([]);
    const q = quoteWithAvailableChannel('free', quote);
    expect(q.filamentSlots.map((s) => s.purgeGramsPerPlate)).toEqual([10, 20, 30]);
    expect(q.plateQuantity).toBe(4);
    expect(q.marketplaceId).toBe('cash');
    expect(quote.marketplaceId).toBe('etsy');
  });
  it('the free job is priced as Pro depth once, and paid plans are unchanged', () => {
    expect(tierForQuote('free', true)).toBe('pro');
    expect(tierForQuote('free', false)).toBe('free');
    expect(tierForQuote('studio', true)).toBe('studio');
    expect(canUse(tierForQuote('free', true), 'taxProfitLedger')).toBe(false);
  });
});
