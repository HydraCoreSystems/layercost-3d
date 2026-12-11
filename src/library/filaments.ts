import pack from './filaments.generated.json';

export interface FilamentRow {
  brand: string; material: string; name: string; densityGcm3: number;
  printC: [number, number]; bedC: [number, number] | null; weightsG: number[]; diametersMm: number[]; colors: number;
}
export const FILAMENT_PACK = pack as unknown as {
  source: string; url: string; license: string; licenseFileSha256: string; commit: string; commitDate: string;
  counts: { rawFilaments: number; kept: number; dropped: Record<string, number> }; brands: number; rows: FilamentRow[];
};
export const FILAMENT_ROWS: FilamentRow[] = FILAMENT_PACK.rows;

export const DROP_REASON_TEXT: Record<string, string> = {
  noDensity: 'no density listed', badDensity: 'density outside 0.8 to 2.5 g per cm3', noTemps: 'no print temperature range',
  badTemps: 'print temperature range not believable', noSizes: 'no spool size listed',
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export function searchFilaments(q: string, rows: FilamentRow[] = FILAMENT_ROWS): FilamentRow[] {
  const words = norm(q).split(' ').filter(Boolean);
  if (!words.length) return rows;
  return rows.filter((r) => { const h = norm(`${r.brand} ${r.material} ${r.name}`); return words.every((w) => h.includes(w)); });
}
