// Rows for the master price sheet. Pure, so the same guard that protects the screens can be tested.
import type { FilamentSpool, PrinterProfile, PrintQuoteInput } from './pricingEngine';
import type { QuoteTierPolicy } from '../services/tierGates';
import { priceItem, auctionFloorFor } from './itemGuard';

export interface SheetRow {
  name: string; sku: string; batchSize: number; gramsPerUnit: number;
  trueCost: number; floor: number; floorRoom: string; wholesale: number;
  retail: number; retailChannel: string; net: number; margin: number; notes: string[];
}
export interface SheetSkip { name: string; reasons: string[] }

/** Ready items become rows. Items that are not ready are skipped with their reasons, never priced. */
export function sheetRows(
  items: PrintQuoteInput[], printers: PrinterProfile[], spools: FilamentSpool[],
  policyFor?: (q: PrintQuoteInput) => QuoteTierPolicy
): { rows: SheetRow[]; skipped: SheetSkip[] } {
  const rows: SheetRow[] = [];
  const skipped: SheetSkip[] = [];
  for (const raw of items) {
    const p = priceItem(raw, printers, spools, policyFor?.(raw));
    if (!p.analysis || !p.pricing) { skipped.push({ name: raw.productName || 'Unnamed product', reasons: p.reasons }); continue; }
    const u = p.analysis.activeUnit;
    const room = auctionFloorFor(u, p.quote, 'whatnot');
    rows.push({
      name: raw.productName, sku: raw.sku ?? '', batchSize: u.batchSize, gramsPerUnit: u.totalGramsPerUnit,
      trueCost: u.trueUnitCost, floor: room.floor, floorRoom: room.roomName, wholesale: p.pricing.wholesalePrice,
      retail: p.pricing.retailEvaluation.listingPrice, retailChannel: p.pricing.marketplace.shortName,
      net: p.pricing.retailEvaluation.netProfit, margin: p.pricing.retailEvaluation.netMarginPercent,
      notes: p.pricing.priceNotes,
    });
  }
  return { rows, skipped };
}
