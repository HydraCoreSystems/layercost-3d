// Printer choice for setup and the Garage. Pure, so every library model is provably reachable.
import { ALL_PRINTERS, searchPrinters, brandList } from './index';
import type { PrinterModelRecord } from './printerRecord';
import type { PrinterProfile } from '../engine/pricingEngine';

/** Printers many people own, shown first when the search box is empty. Only ids that exist are used. */
const COMMON = [
  'bambu-a1', 'bambu-a1-mini', 'bambu-p1s', 'bambu-x1-carbon', 'bambu-p1p', 'bambu-h2d',
  'prusa-mk4s', 'prusa-core-one', 'creality-k1', 'creality-k1c', 'creality-ender-3-v3',
  'elegoo-neptune-4-pro', 'anycubic-kobra-2', 'sovol-sv08', 'qidi-plus4', 'flashforge-adventurer-5m',
];
export const commonIds = (): string[] => COMMON.filter((id) => ALL_PRINTERS.some((r) => r.id === id));

export interface PickerQuery { query: string; brand: string | null; }

/** Matches by words in any order, filtered by brand. With no query and no brand, common printers come first. */
export function listPrinters({ query, brand }: PickerQuery): PrinterModelRecord[] {
  let list = searchPrinters(query);
  if (brand) list = list.filter((r) => r.brand === brand);
  if (!query.trim() && !brand) {
    const common = new Set(commonIds());
    const first = commonIds().map((id) => list.find((r) => r.id === id)!).filter(Boolean);
    return [...first, ...list.filter((r) => !common.has(r.id))];
  }
  return list;
}
export { brandList };

export const PRINTER_NUMBER_FIELDS = ['powerWatts', 'purchasePrice', 'lifespanHours', 'maintenancePerHour'] as const;
export const PRINTER_FIELD_LABEL: Record<(typeof PRINTER_NUMBER_FIELDS)[number], string> = {
  powerWatts: 'average watts', purchasePrice: 'price paid', lifespanHours: 'hours of life', maintenancePerHour: 'maintenance per hour',
};

/** A cost profile from a library record. Names only. The four cost numbers are not known, so they are unset. */
export function profileFromLibrary(r: PrinterModelRecord): PrinterProfile {
  return {
    id: `lib-${r.id}`, libraryId: r.id, name: `${r.brand} ${r.model}`, brand: r.brand,
    powerWatts: 0, purchasePrice: 0, lifespanHours: 0, maintenancePerHour: 0, unset: [...PRINTER_NUMBER_FIELDS],
  };
}

/** A printer that is not in the library. Same rule: the numbers are the person's to enter. */
export function customProfile(name: string, brand: string, now: number = Date.now()): PrinterProfile | null {
  const n = name.trim();
  if (!n) return null;
  return {
    id: `printer-${now}`, name: n, brand: brand.trim() || 'Custom',
    powerWatts: 0, purchasePrice: 0, lifespanHours: 0, maintenancePerHour: 0, unset: [...PRINTER_NUMBER_FIELDS],
  };
}

/** Saves the numbers the person typed. A field stays unset until it holds a real entry. */
export function withEnteredNumbers(p: PrinterProfile, typed: Partial<Record<(typeof PRINTER_NUMBER_FIELDS)[number], string>>): PrinterProfile {
  const next: PrinterProfile = { ...p };
  const unset = new Set(p.unset ?? []);
  for (const k of PRINTER_NUMBER_FIELDS) {
    const raw = typed[k];
    if (raw === undefined || raw.trim() === '') continue;
    const v = parseFloat(raw.replace(',', '.'));
    const ok = k === 'lifespanHours' || k === 'powerWatts' ? v > 0 : v >= 0;
    if (!Number.isFinite(v) || !ok) continue;
    next[k] = v;
    unset.delete(k);
  }
  next.unset = unset.size ? [...unset] : undefined;
  return next;
}

/** Adds printers by id and never drops one. Sample starters that were never edited are replaced when real choices are made. */
export function mergePrinters(existing: PrinterProfile[], added: PrinterProfile[], samples: PrinterProfile[]): PrinterProfile[] {
  if (added.length === 0) return existing;
  const isUntouchedSample = (p: PrinterProfile) => samples.some((s) => JSON.stringify(s) === JSON.stringify(p));
  const kept = existing.filter((p) => !isUntouchedSample(p));
  const have = new Set(kept.map((p) => p.id));
  return [...kept, ...added.filter((p) => !have.has(p.id))];
}
