import type { MembershipTier } from '../store/useLayerCostStore';

/**
 * Pure tier gate rules. No React, no store access, no native modules, so the rules can be
 * tested in Node and read in one place. Screens ask canUse() and show the upgrade prompt;
 * they never compare tier strings themselves.
 */

export type Feature =
  // Free
  | 'singleFilamentCalculator'
  | 'onePrinterProfile'
  | 'basicMarkup'
  // Pro (lifetime unlock or Studio Pass)
  | 'amsBatchOptimizer'
  | 'slicerImport'
  | 'allMarketplacePresets'
  | 'threeTierPricing'
  // Studio Pass only
  | 'spoolDepletion'
  | 'taxProfitLedger'
  | 'lowFilamentWarnings'
  | 'aiListingCopywriter'
  // Rich core. The line for each can move: change the table below, nothing else.
  | 'decisionReceipt'
  | 'printerLibrary'
  | 'geometryCheck'
  | 'variantCompare'
  | 'recipeBook'
  | 'shopMemoryHistory'
  | 'planBoard'
  | 'rescuePath'
  | 'printerConnectors';

export const FEATURE_MIN_TIER: Record<Feature, MembershipTier> = {
  singleFilamentCalculator: 'free',
  onePrinterProfile: 'free',
  basicMarkup: 'free',

  amsBatchOptimizer: 'pro',
  slicerImport: 'pro',
  allMarketplacePresets: 'pro',
  threeTierPricing: 'pro',

  spoolDepletion: 'studio',
  taxProfitLedger: 'studio',
  lowFilamentWarnings: 'studio',
  aiListingCopywriter: 'studio',

  // Rich core, placed from the design brief: free keeps the common answer and the geometry core,
  // Pro keeps comparison, memory and planning depth, Studio keeps living connectors.
  // The Studio trial opens every row, because it lifts the whole plan to Studio.
  decisionReceipt: 'free',
  printerLibrary: 'free',
  geometryCheck: 'free',
  variantCompare: 'pro',
  recipeBook: 'pro',
  shopMemoryHistory: 'pro',
  planBoard: 'pro',
  rescuePath: 'pro',
  printerConnectors: 'studio',
};

/**
 * Open decision for the owner, not enforced yet: the brief lists "unlimited catalog and
 * PDF exports" under Pro but does not say what Free gets. Until a free catalog cap and a
 * free PDF export rule are chosen, catalog saves and PDF exports stay open to every tier.
 */

const TIER_RANK: Record<MembershipTier, number> = { free: 0, pro: 1, studio: 2 };

export function tierAtLeast(tier: MembershipTier, minimum: MembershipTier): boolean {
  return TIER_RANK[tier] >= TIER_RANK[minimum];
}

export function canUse(tier: MembershipTier, feature: Feature): boolean {
  return tierAtLeast(tier, FEATURE_MIN_TIER[feature]);
}

export function requiredTierFor(feature: Feature): MembershipTier {
  return FEATURE_MIN_TIER[feature];
}

export const FREE_LIMITS = {
  filamentSlots: 1,
  printerProfiles: 1,
} as const;

export function maxFilamentSlots(tier: MembershipTier): number {
  return canUse(tier, 'amsBatchOptimizer') ? Number.POSITIVE_INFINITY : FREE_LIMITS.filamentSlots;
}

export function canAddFilamentSlot(tier: MembershipTier, currentSlotCount: number): boolean {
  return currentSlotCount < maxFilamentSlots(tier);
}

/** Adding a printer profile. Existing printers are never removed when a plan lapses. */
export function canAddPrinterProfile(tier: MembershipTier, currentPrinterCount: number): boolean {
  if (tier !== 'free') return true;
  return currentPrinterCount < FREE_LIMITS.printerProfiles;
}

/** Free users price with a plain cash sale. Every other fee preset needs Pro. */
export const FREE_MARKETPLACE_PRESET_ID = 'cash';

export function canUseMarketplacePreset(tier: MembershipTier, presetId: string): boolean {
  return canUse(tier, 'allMarketplacePresets') || presetId === FREE_MARKETPLACE_PRESET_ID;
}

/** Plate quantity above one is the batch optimizer. */
export function canUsePlateQuantity(tier: MembershipTier, quantity: number): boolean {
  return quantity <= 1 || canUse(tier, 'amsBatchOptimizer');
}

export function upgradeMessage(feature: Feature): { title: string; body: string } {
  const need = requiredTierFor(feature);
  if (need === 'studio') {
    return {
      title: 'Studio Pass Feature',
      body: 'This feature is part of LayerCost Studio Pass. Open the plans screen to see the current price, subscribe or restore a purchase.',
    };
  }
  return {
    title: 'LayerCost Pro Feature',
    body: 'This feature is included with LayerCost Pro and with Studio Pass. Open the plans screen to see the current price, buy or restore a purchase.',
  };
}

export interface QuoteTierPolicy {
  tier: MembershipTier;
  slotLimit?: number;
}

export function quoteTierReasons(
  quote: { filamentSlots: unknown[]; plateQuantity: number },
  policy: QuoteTierPolicy
): string[] {
  const { tier, slotLimit = FREE_LIMITS.filamentSlots } = policy;
  const limit = Math.max(maxFilamentSlots(tier), slotLimit);
  const reasons: string[] = [];
  if (quote.filamentSlots.length > limit) {
    reasons.push(`This job uses ${quote.filamentSlots.length} filament slots. Your plan allows ${limit}. Upgrade or remove slots to price it`);
  }
  if (!canUsePlateQuantity(tier, quote.plateQuantity)) {
    reasons.push(`This job uses ${quote.plateQuantity} units per plate. Upgrade or set the plate to one unit to price it`);
  }
  return reasons;
}

export function canEditQuoteFees(tier: MembershipTier, quote: { marketplaceId: string }): boolean {
  return canUseMarketplacePreset(tier, quote.marketplaceId);
}

/** Cash is the fallback channel. All production inputs stay intact. */
export function quoteWithAvailableChannel<T extends { marketplaceId: string }>(tier: MembershipTier, quote: T): T {
  return canEditQuoteFees(tier, quote)
    ? quote
    : { ...quote, marketplaceId: FREE_MARKETPLACE_PRESET_ID, feeOverride: null, etsyOffsiteAdsEnabled: false };
}

/**
 * The plan one quote is priced under. The first imported job gets Pro depth whatever the plan,
 * once. Every other quote uses the effective plan.
 */
export function tierForQuote(effective: MembershipTier, isFreeJob: boolean): MembershipTier {
  return isFreeJob && effective === 'free' ? 'pro' : effective;
}
