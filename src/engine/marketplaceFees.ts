import { PrintQuoteInput, UnitCostBreakdown } from './pricingEngine';
import { ceilCent } from './format';

export interface MarketplacePreset {
  id: string;
  name: string;
  shortName: string;
  description: string;
  /** Commission rate applied to item price (e.g. 0.08 = 8%) */
  commissionRate: number;
  /** Payment processing rate applied to total collected (item + shipping) (e.g. 0.029 = 2.9%) */
  processingRate: number;
  /** Fixed fee per transaction in $ (e.g. 0.30) */
  fixedFee: number;
  /** Fixed listing renewal fee in $ (e.g. 0.20 on Etsy) */
  listingFee: number;
  /** Optional extra rate when Offsite Ads apply (e.g. 0.15 on Etsy) */
  offsiteAdsRate?: number;
}

/** The presets are starting rates typed in by LayerCost. Marketplaces change fees, so each quote can override them. */
export const FEE_PRESET_NOTE = 'Starting rates entered by LayerCost in December 2026. They are not read from a marketplace. Check your own fee page and edit the rates for this job if they differ.';

export interface FeeOverride { commissionRate: number; processingRate: number; fixedFee: number; listingFee: number }

/** The preset with the person's own rates laid over it, when they typed any. */
export function presetForQuote(input: { marketplaceId: string; feeOverride?: FeeOverride | null }): MarketplacePreset {
  const base = getMarketplacePreset(input.marketplaceId);
  const o = input.feeOverride;
  if (!o) return base;
  const ok = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
  return { ...base, commissionRate: ok(o.commissionRate) ? o.commissionRate : base.commissionRate, processingRate: ok(o.processingRate) ? o.processingRate : base.processingRate, fixedFee: ok(o.fixedFee) ? o.fixedFee : base.fixedFee, listingFee: ok(o.listingFee) ? o.listingFee : base.listingFee };
}

export const MARKETPLACE_PRESETS: MarketplacePreset[] = [
  {
    id: 'etsy',
    name: 'Etsy Marketplace',
    shortName: 'Etsy',
    description: '6.5% transaction + 3% + $0.25 processing + $0.20 listing fee',
    commissionRate: 0.065,
    processingRate: 0.03,
    fixedFee: 0.25,
    listingFee: 0.2,
    offsiteAdsRate: 0.15,
  },
  {
    id: 'whatnot',
    name: 'Whatnot Live Auction',
    shortName: 'Whatnot',
    description: '8.0% category commission + 2.9% + $0.30 payment processing',
    commissionRate: 0.08,
    processingRate: 0.029,
    fixedFee: 0.3,
    listingFee: 0,
  },
  {
    id: 'palmstreet',
    name: 'PalmStreet Live / Purge',
    shortName: 'PalmStreet',
    description: '6.0% platform fee + 2.9% + $0.30 payment processing',
    commissionRate: 0.06,
    processingRate: 0.029,
    fixedFee: 0.3,
    listingFee: 0,
  },
  {
    id: 'tiktok',
    name: 'TikTok Shop',
    shortName: 'TikTok Shop',
    description: '6.0% referral fee (includes payment processing)',
    commissionRate: 0.06,
    processingRate: 0,
    fixedFee: 0,
    listingFee: 0,
  },
  {
    id: 'ebay',
    name: 'eBay Store',
    shortName: 'eBay',
    description: '13.25% final value fee + $0.30 per order',
    commissionRate: 0.1325,
    processingRate: 0,
    fixedFee: 0.3,
    listingFee: 0,
  },
  {
    id: 'shopify',
    name: 'Shopify / Web Store',
    shortName: 'Shopify',
    description: '2.9% + $0.30 online card processing',
    commissionRate: 0,
    processingRate: 0.029,
    fixedFee: 0.3,
    listingFee: 0,
  },
  {
    id: 'square',
    name: 'Craft Show (Square Tap)',
    shortName: 'Craft Booth',
    description: '2.6% + $0.15 in-person tap-to-pay',
    commissionRate: 0,
    processingRate: 0.026,
    fixedFee: 0.15,
    listingFee: 0,
  },
  {
    id: 'cash',
    name: 'Direct Cash / Venmo / Zelle',
    shortName: 'Cash / Direct',
    description: '0% platform fees',
    commissionRate: 0,
    processingRate: 0,
    fixedFee: 0,
    listingFee: 0,
  },
];

export interface FeeEvaluation {
  listingPrice: number;
  shippingCharged: number;
  shippingActualCost: number;
  shippingNetDiff: number;
  platformCommissionFee: number;
  paymentProcessingFee: number;
  fixedAndListingFees: number;
  offsiteAdsFee: number;
  totalPlatformFees: number;
  netPayoutAfterFees: number;
  trueUnitCost: number;
  hardOutOfPocketCost: number;
  netProfit: number;
  profitOverHardCost: number;
  netMarginPercent: number;
  roiPercent: number;
  effectiveHourlyProfitPerPrintHour: number;
  effectiveHourlyWageForHandsOn: number;
}

export interface ThreeTierPricingResult {
  marketplace: MarketplacePreset;
  /** Tier 1: Break-Even / Live Auction Minimum Floor */
  breakEvenPrice: number;
  /** Whole-dollar minimum live auction starting bid that never loses money */
  auctionFloorWholeDollar: number;
  /** Hard-cost cash floor (covers filament, electricity, wear, BOM, packaging, fees — before owner labor) */
  hardCashFloorPrice: number;

  /** Tier 2: Wholesale B2B Price (Direct to shops) */
  wholesalePrice: number;
  wholesaleNetProfit: number;
  wholesaleMarginPercent: number;
  /** Plain notes about how the prices were reached, shown next to them. Nothing is changed silently. */
  priceNotes: string[];
  /** True when the fee rates add up to 95 percent or more of the price, so no price can cover them. */
  feesImpossible: boolean;

  /** Tier 3: Recommended Retail / Marketplace Listing Price */
  retailEvaluation: FeeEvaluation;
  /** Suggested psychological retail price (e.g. rounded to .99 or whole dollar) */
  suggestedRoundedRetailPrice: number;

  /** Batch plate totals (for plateQuantity units) */
  plateTotalRevenue: number;
  plateTotalCost: number;
  plateTotalFees: number;
  plateTotalNetProfit: number;
}

export function getMarketplacePreset(id: string): MarketplacePreset {
  return MARKETPLACE_PRESETS.find((m) => m.id === id) || MARKETPLACE_PRESETS[0];
}

export function evaluateListingPrice(
  listingPrice: number,
  unit: UnitCostBreakdown,
  input: PrintQuoteInput,
  marketplace: MarketplacePreset
): FeeEvaluation {
  const safePrice = Math.max(0, listingPrice);
  const shippingCharged = Math.max(0, input.shippingChargedToBuyer || 0);
  const shippingActualCost = Math.max(0, input.shippingActualCost || 0);
  const totalCollectedFromBuyer = safePrice + shippingCharged;

  const offsiteRate =
    marketplace.id === 'etsy' && input.etsyOffsiteAdsEnabled
      ? marketplace.offsiteAdsRate || 0
      : 0;

  // On Etsy/eBay/TikTok, commission & offsite ads apply to total collected (item + shipping)
  const commissionAppliesToShipping =
    marketplace.id === 'etsy' || marketplace.id === 'ebay' || marketplace.id === 'tiktok';

  const commissionBase = commissionAppliesToShipping ? totalCollectedFromBuyer : safePrice;
  const platformCommissionFee = commissionBase * marketplace.commissionRate;
  const offsiteAdsFee = commissionBase * offsiteRate;
  const paymentProcessingFee = totalCollectedFromBuyer * marketplace.processingRate;
  const fixedAndListingFees =
    safePrice > 0 ? marketplace.fixedFee + marketplace.listingFee : 0;

  const totalPlatformFees =
    platformCommissionFee + offsiteAdsFee + paymentProcessingFee + fixedAndListingFees;

  const shippingNetDiff = shippingCharged - shippingActualCost;
  const netPayoutAfterFees = safePrice + shippingNetDiff - totalPlatformFees;

  const netProfit = netPayoutAfterFees - unit.trueUnitCost;
  const profitOverHardCost = netPayoutAfterFees - unit.hardOutOfPocketCost;

  const netMarginPercent = safePrice > 0 ? (netProfit / safePrice) * 100 : 0;
  const roiPercent = unit.trueUnitCost > 0 ? (netProfit / unit.trueUnitCost) * 100 : 0;

  const effectiveHourlyProfitPerPrintHour =
    unit.printHoursPerUnitEffective > 0 ? netProfit / unit.printHoursPerUnitEffective : 0;

  const handsOnMinutesPerUnit =
    (Math.max(0, input.prepMinutesPerPlate || 0) / Math.max(1, unit.batchSize)) +
    Math.max(0, input.postProcessMinutesPerUnit || 0);
  const handsOnHours = handsOnMinutesPerUnit / 60;
  // Total earnings to owner = built-in labor pay + net profit above true cost
  const totalOwnerEarnings = unit.totalLaborCost + netProfit;
  const effectiveHourlyWageForHandsOn =
    handsOnHours > 0 ? totalOwnerEarnings / handsOnHours : totalOwnerEarnings;

  return {
    listingPrice: safePrice,
    shippingCharged,
    shippingActualCost,
    shippingNetDiff,
    platformCommissionFee,
    paymentProcessingFee,
    fixedAndListingFees,
    offsiteAdsFee,
    totalPlatformFees,
    netPayoutAfterFees,
    trueUnitCost: unit.trueUnitCost,
    hardOutOfPocketCost: unit.hardOutOfPocketCost,
    netProfit,
    profitOverHardCost,
    netMarginPercent,
    roiPercent,
    effectiveHourlyProfitPerPrintHour,
    effectiveHourlyWageForHandsOn,
  };
}

/**
 * Solves for the exact listing price needed to achieve `targetNetProfit` after all marketplace fees and shipping.
 */
export function solvePriceForTargetNetProfit(
  targetNetProfit: number,
  baseCostToCover: number,
  input: PrintQuoteInput,
  marketplace: MarketplacePreset
): number {
  const shippingCharged = Math.max(0, input.shippingChargedToBuyer || 0);
  const shippingActualCost = Math.max(0, input.shippingActualCost || 0);
  const offsiteRate =
    marketplace.id === 'etsy' && input.etsyOffsiteAdsEnabled
      ? marketplace.offsiteAdsRate || 0
      : 0;

  const commissionAppliesToShipping =
    marketplace.id === 'etsy' || marketplace.id === 'ebay' || marketplace.id === 'tiktok';

  const rateOnItem =
    marketplace.commissionRate + offsiteRate + marketplace.processingRate;
  const rateOnShipping = commissionAppliesToShipping
    ? marketplace.commissionRate + offsiteRate + marketplace.processingRate
    : marketplace.processingRate;

  const fixedFees = marketplace.fixedFee + marketplace.listingFee;
  // Fees of 95 percent or more leave nothing to solve for. The caller says so.
  if (1 - rateOnItem <= 0.05) return Number.POSITIVE_INFINITY;
  const denominator = 1 - rateOnItem;

  const numerator =
    targetNetProfit +
    baseCostToCover +
    fixedFees +
    shippingActualCost -
    shippingCharged * (1 - rateOnShipping);

  return Math.max(0, numerator / denominator);
}

/**
 * Solves for the exact listing price needed to achieve `targetMarginPercent` (Net Profit / Listing Price).
 */
export function solvePriceForTargetMargin(
  targetMarginPercent: number,
  baseCostToCover: number,
  input: PrintQuoteInput,
  marketplace: MarketplacePreset
): number {
  const shippingCharged = Math.max(0, input.shippingChargedToBuyer || 0);
  const shippingActualCost = Math.max(0, input.shippingActualCost || 0);
  const offsiteRate =
    marketplace.id === 'etsy' && input.etsyOffsiteAdsEnabled
      ? marketplace.offsiteAdsRate || 0
      : 0;

  const commissionAppliesToShipping =
    marketplace.id === 'etsy' || marketplace.id === 'ebay' || marketplace.id === 'tiktok';

  const rateOnItem =
    marketplace.commissionRate + offsiteRate + marketplace.processingRate;
  const rateOnShipping = commissionAppliesToShipping
    ? marketplace.commissionRate + offsiteRate + marketplace.processingRate
    : marketplace.processingRate;

  const margin = Math.max(0, targetMarginPercent / 100);
  const fixedFees = marketplace.fixedFee + marketplace.listingFee;
  const denominator = 1 - rateOnItem - margin;
  // A margin that fees alone make impossible has no price. The caller says so.
  if (denominator <= 0.01) return Number.POSITIVE_INFINITY;

  const numerator =
    baseCostToCover + fixedFees + shippingActualCost - shippingCharged * (1 - rateOnShipping);

  return Math.max(0, numerator / denominator);
}

export function calculateThreeTierPricing(
  unit: UnitCostBreakdown,
  input: PrintQuoteInput
): ThreeTierPricingResult {
  const marketplace = presetForQuote(input as any);

  const priceNotes: string[] = [];
  // Tier 1: Break-Even Floor (0 net profit above trueUnitCost)
  const rawBreakEven = solvePriceForTargetNetProfit(0, unit.trueUnitCost, input, marketplace);
  const feesImpossible = !Number.isFinite(rawBreakEven);
  if (feesImpossible) priceNotes.push(`The ${marketplace.shortName} fee rates add up to 95 percent or more of the price, so no price can cover them. The prices below are cost only and must not be used. Check the fee rates.`);
  const breakEvenPrice = ceilCent(feesImpossible ? unit.trueUnitCost : rawBreakEven);
  const hardRaw = solvePriceForTargetNetProfit(0, unit.hardOutOfPocketCost, input, marketplace);
  const hardCashFloorPrice = ceilCent(Number.isFinite(hardRaw) ? hardRaw : unit.hardOutOfPocketCost);
  const auctionFloorWholeDollar = Math.max(1, Math.ceil(breakEvenPrice));
  if ((input.shippingChargedToBuyer || 0) > 0 || (input.shippingActualCost || 0) > 0) {
    priceNotes.push('Shipping you charge counts as money in, and the label you pay counts as money out. Marketplace fees apply to shipping on Etsy, eBay and TikTok only.');
  }

  // Tier 2: Wholesale Price (B2B direct multiplier)
  const wholesaleOk = Number.isFinite(input.wholesaleMultiplier) && input.wholesaleMultiplier > 0;
  const wholesaleMult = wholesaleOk ? input.wholesaleMultiplier : 2.0;
  if (!wholesaleOk) priceNotes.push('The wholesale multiplier was not a usable number, so 2.0 was used.');
  if (wholesaleMult < 1) priceNotes.push('The wholesale multiplier is below 1, so wholesale is under your cost.');
  priceNotes.push('Wholesale is your cost times the multiplier. It includes no marketplace fees and no shipping.');
  const wholesalePrice = ceilCent(unit.trueUnitCost * wholesaleMult);
  const wholesaleNetProfit = wholesalePrice - unit.trueUnitCost;
  const wholesaleMarginPercent =
    wholesalePrice > 0 ? (wholesaleNetProfit / wholesalePrice) * 100 : 0;

  // Tier 3: Retail / Marketplace Price based on selected pricing mode
  let targetRetailPrice = 0;
  switch (input.pricingMode) {
    case 'targetProfit': {
      targetRetailPrice = solvePriceForTargetNetProfit(
        Math.max(0, input.targetNetProfitPerUnit || 0),
        unit.trueUnitCost,
        input,
        marketplace
      );
      break;
    }
    case 'targetMargin': {
      const m = Number.isFinite(input.targetMarginPercent) ? input.targetMarginPercent : 50;
      if (!Number.isFinite(input.targetMarginPercent)) priceNotes.push('No target margin was set, so 50 percent was used.');
      const solved = solvePriceForTargetMargin(Math.max(0, m), unit.trueUnitCost, input, marketplace);
      if (!Number.isFinite(solved)) {
        priceNotes.push(`A ${m} percent margin cannot be reached after ${marketplace.shortName} fees. The price shown is break even. Lower the margin.`);
        targetRetailPrice = breakEvenPrice;
      } else {
        targetRetailPrice = solved;
      }
      break;
    }
    case 'customPrice': {
      targetRetailPrice = Math.max(0, input.customRetailPrice || 0);
      break;
    }
    case 'multiplier':
    default: {
      const retailOk = Number.isFinite(input.retailMultiplier) && input.retailMultiplier > 0;
      const retailMult = retailOk ? input.retailMultiplier : 3.2;
      if (!retailOk) priceNotes.push('The retail multiplier was not a usable number, so 3.2 was used.');
      if (retailMult < 1) priceNotes.push('The retail multiplier is below 1, so the price is under your cost.');
      priceNotes.push('Multiplier mode sets net profit after fees to your cost times (multiplier minus 1). The listing price adds the fees on top, so it lands above cost times the multiplier.');
      const desiredPreFeeProfit = unit.trueUnitCost * (retailMult - 1);
      targetRetailPrice = solvePriceForTargetNetProfit(
        desiredPreFeeProfit,
        unit.trueUnitCost,
        input,
        marketplace
      );
      break;
    }
  }

  if (!Number.isFinite(targetRetailPrice)) targetRetailPrice = breakEvenPrice;
  targetRetailPrice = ceilCent(targetRetailPrice);
  const retailEvaluation = evaluateListingPrice(
    targetRetailPrice,
    unit,
    input,
    marketplace
  );

  // Round up to the next .99 at or above the target, never below it.
  let suggestedRoundedRetailPrice = targetRetailPrice > 1 ? Math.floor(targetRetailPrice) + 0.99 : Math.ceil(targetRetailPrice * 100) / 100;
  if (suggestedRoundedRetailPrice < targetRetailPrice) suggestedRoundedRetailPrice += 1;
  // Never lower it again. A price at or above the target is the only safe rounding.

  const batchQty = Math.max(1, unit.batchSize);
  const plateTotalRevenue = retailEvaluation.listingPrice * batchQty;
  const plateTotalCost = unit.trueUnitCost * batchQty;
  const plateTotalFees = retailEvaluation.totalPlatformFees * batchQty;
  const plateTotalNetProfit = retailEvaluation.netProfit * batchQty;

  return {
    marketplace,
    breakEvenPrice,
    auctionFloorWholeDollar,
    hardCashFloorPrice,
    wholesalePrice,
    wholesaleNetProfit,
    wholesaleMarginPercent,
    priceNotes,
    feesImpossible,
    retailEvaluation,
    suggestedRoundedRetailPrice,
    plateTotalRevenue,
    plateTotalCost,
    plateTotalFees,
    plateTotalNetProfit,
  };
}

