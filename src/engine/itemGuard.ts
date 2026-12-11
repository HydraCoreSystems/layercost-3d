// One guard for every place that shows a price or records a job: calculator, catalog,
// finish a plate, record a sale. No first printer or first spool is ever substituted.
import type { PrintQuoteInput, PrinterProfile, FilamentSpool } from './pricingEngine';
import { pendingFor, pendingText, type PendingCode } from './importSeam';
import { calculateThreeTierPricing, getMarketplacePreset } from './marketplaceFees';
import type { UnitCostBreakdown } from './pricingEngine';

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
