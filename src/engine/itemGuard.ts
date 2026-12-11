// One guard for every place that shows a price or records a job: calculator, catalog,
// finish a plate, record a sale. No first printer or first spool is ever substituted.
import type { PrintQuoteInput, PrinterProfile, FilamentSpool } from './pricingEngine';
import { pendingFor, pendingText, type PendingCode } from './importSeam';
import { calculateThreeTierPricing, getMarketplacePreset, type ThreeTierPricingResult } from './marketplaceFees';
import { analyzePrintQuote, type FullPricingAnalysis, type UnitCostBreakdown } from './pricingEngine';

export interface ItemCheck {
  printer: PrinterProfile | null;
  pending: PendingCode[];
  ready: boolean;
  reasons: string[];
}

export function checkItem(q: PrintQuoteInput, printers: PrinterProfile[], spools: FilamentSpool[]): ItemCheck {
  const printer = printers.find((p) => p.id === q.printerId) ?? null;
  const pending = pendingFor(q, printers, spools);
  return { printer, pending, ready: pending.length === 0 && printer !== null, reasons: pending.map(pendingText) };
}

/** The auction floor for a named room, using that room's own fees and not the item's saved channel. */
export type AuctionRoom = 'whatnot' | 'palmstreet';
export const AUCTION_ROOM_NAME: Record<AuctionRoom, string> = { whatnot: 'Whatnot', palmstreet: 'PalmStreet' };

export function auctionFloorFor(unit: UnitCostBreakdown, q: PrintQuoteInput, room: AuctionRoom) {
  const asRoom = { ...q, marketplaceId: room, feeOverride: null } as PrintQuoteInput;
  const p = calculateThreeTierPricing(unit, asRoom);
  return { room, roomName: getMarketplacePreset(room).shortName, floor: p.auctionFloorWholeDollar, breakEven: p.breakEvenPrice };
}

export interface PricedItem {
  check: ItemCheck;
  /** Present only when the item is ready. A pending item has no computed money anywhere. */
  analysis: FullPricingAnalysis | null;
  pricing: ThreeTierPricingResult | null;
  /** The reasons shown in place of money. Empty when ready. */
  reasons: string[];
}

/** The one door to computed money. Studio, catalog, PDF and listing copy all go through it. */
export function priceItem(q: PrintQuoteInput, printers: PrinterProfile[], spools: FilamentSpool[]): PricedItem {
  const check = checkItem(q, printers, spools);
  if (!check.ready || !check.printer) return { check, analysis: null, pricing: null, reasons: check.reasons.length ? check.reasons : ['Choose the printer for this job'] };
  const analysis = analyzePrintQuote(q, check.printer, spools);
  const pricing = calculateThreeTierPricing(analysis.activeUnit, q);
  if (pricing.feesImpossible) return { check: { ...check, ready: false }, analysis: null, pricing: null, reasons: ['The fee rates add up to 95 percent or more, so no price can cover them. Check the fee rates'] };
  return { check, analysis, pricing, reasons: [] };
}
