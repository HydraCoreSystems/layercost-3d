import bundle from './printers.generated.json';
import type { PrinterModelRecord, SourcedFact } from './printerRecord';
import type { EnclosureClass, MachineRecord } from '../records/types';

export const PRINTER_DATA_DATE: string = (bundle as { dataDate: string }).dataDate;
export const ALL_PRINTERS: PrinterModelRecord[] = (bundle as { records: PrinterModelRecord[] }).records;

export const NON_AFFILIATION_NOTICE =
  'Brand and model names are shown as plain text so you can find your printer. LayerCost is not affiliated with, endorsed by or sponsored by any printer maker. Facts come from each maker\'s own pages and are linked.';

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function searchPrinters(query: string, list: PrinterModelRecord[] = ALL_PRINTERS): PrinterModelRecord[] {
  const q = norm(query);
  if (!q) return list;
  const words = q.split(' ');
  return list.filter((r) => {
    const hay = norm(`${r.brand} ${r.model}`);
    return words.every((w) => hay.includes(w));
  });
}

export function printerById(id: string): PrinterModelRecord | undefined {
  return ALL_PRINTERS.find((r) => r.id === id);
}

export function brandList(): string[] {
  return [...new Set(ALL_PRINTERS.map((r) => r.brand))].sort();
}

export interface FactLine { label: string; value: string | null; sourceUrl: string | null }

/** Every line the detail screen shows. A fact the maker pages did not state shows value null. */
export function factLines(r: PrinterModelRecord): FactLine[] {
  const line = <T,>(label: string, f: SourcedFact<T> | undefined, show: (v: T) => string): FactLine => ({
    label, value: f ? show(f.value) : null, sourceUrl: f ? f.sourceUrl : null,
  });
  const f = r.facts;
  const enc: Record<string, string> = { open: 'Open frame', enclosed: 'Enclosed', enclosed_heated: 'Enclosed, heated chamber', optional: 'Enclosure available as an option' };
  return [
    line('Build volume', f.buildVolumeMm, (v) => `${v.x} x ${v.y} x ${v.z} mm`),
    line('Hotend maximum', f.hotendMaxC, (v) => `${v} C`),
    line('Bed maximum', f.bedMaxC, (v) => `${v} C`),
    line('Default nozzle', f.nozzleDefaultMm, (v) => `${v} mm`),
    line('Nozzle sizes', f.nozzleDiametersMm, (v) => v.map((n) => `${n}`).join(', ') + ' mm'),
    line('Enclosure', f.enclosure, (v) => enc[v] ?? v),
    line('Maker materials', f.makerMaterials, (v) => v.join(', ')),
  ];
}

const ENCLOSURE_TO_CLASS: Record<string, EnclosureClass> = { open: 'open', enclosed: 'enclosed', enclosed_heated: 'enclosed_heated' };

/** A Machine Record seeded from a library record. Unknown stays null or unknown, never a default. */
export function machineFromLibrary(r: PrinterModelRecord, now: Date = new Date()): MachineRecord {
  const f = r.facts;
  const seen = new Map<string, string>();
  for (const fact of Object.values(f)) if (fact) seen.set((fact as SourcedFact<unknown>).sourceUrl, (fact as SourcedFact<unknown>).accessed);
  return {
    id: `mach-${r.id}`,
    printerProfileId: null,
    name: `${r.brand} ${r.model}`,
    brand: r.brand,
    model: r.model,
    buildVolumeMm: f.buildVolumeMm?.value ?? null,
    nozzleDiameterMm: f.nozzleDefaultMm?.value ?? null,
    nozzleMaterial: f.nozzleMaterial?.value ?? null,
    enclosure: f.enclosure ? ENCLOSURE_TO_CLASS[f.enclosure.value] ?? 'unknown' : 'unknown',
    hotendMaxC: f.hotendMaxC?.value ?? null,
    bedMaxC: f.bedMaxC?.value ?? null,
    plateType: null,
    multicolorSlots: f.multicolorSlots?.value ?? null,
    slicerName: null,
    slicerVersion: null,
    serviceNotes: null,
    recordedPrintHours: null,
    sources: [...seen].map(([url, accessed]) => ({ publisher: `${r.brand} maker page`, url, accessedIso: accessed })),
    updatedIso: now.toISOString(),
  };
}
