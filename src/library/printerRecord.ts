/**
 * Printer library record and strict census.
 *
 * One record is one distinct base model. Color packages, regional bundles and nozzle variants
 * never add a record. A hardware revision is a separate record only when capability differs,
 * and then `revisionOf` names the base record and `revisionNote` says how it differs.
 *
 * Every fact carries its own source link and access date. A fact with no source is missing,
 * and missing is shown as missing. Nothing here is copied from a slicer profile library or from
 * another app's compiled table. Records are built from the maker's own pages and manuals.
 */

export type Enclosure = 'open' | 'enclosed' | 'enclosed_heated' | 'optional';

export interface SourcedFact<T> {
  value: T;
  /** Maker page, manual or spec sheet. https only. */
  sourceUrl: string;
  /** Day the source was read, YYYY-MM-DD. */
  accessed: string;
}

export interface PrinterModelRecord {
  id: string; // lowercase slug: brand-model[-revision]
  brand: string;
  model: string;
  /** Plain text name only. No logos, no official or certified wording. */
  revisionOf: string | null;
  revisionNote: string | null;
  technology: 'fdm';
  /** Who checked the record, and when. */
  reviewer: string;
  reviewedOn: string;
  /** Plain notes the maker page supports, such as delta round bed or dual nozzle volumes. */
  notes?: string[];
  facts: {
    buildVolumeMm?: SourcedFact<{ x: number; y: number; z: number }>;
    hotendMaxC?: SourcedFact<number>;
    bedMaxC?: SourcedFact<number>;
    nozzleDiametersMm?: SourcedFact<number[]>;
    /** The nozzle the maker ships by default. A different fact from the list of sizes the maker supports. */
    nozzleDefaultMm?: SourcedFact<number>;
    nozzleMaterial?: SourcedFact<string>;
    enclosure?: SourcedFact<Enclosure>;
    /** Materials the maker states this printer supports, as the maker wrote them. */
    makerMaterials?: SourcedFact<string[]>;
    multicolorSlots?: SourcedFact<number>;
    directDrive?: SourcedFact<boolean>;
    plateTypes?: SourcedFact<string[]>;
    maxPrintSpeedMmS?: SourcedFact<number>;
    filtration?: SourcedFact<boolean>;
  };
}

export const CORE_FIELDS = ['buildVolumeMm', 'hotendMaxC', 'bedMaxC', 'nozzleDiametersMm', 'enclosure', 'makerMaterials'] as const;

export interface Problem {
  id: string;
  code: string;
  detail: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const SLUG = /^[a-z0-9]+(-[a-z0-9.]+)*$/;
/** Sources that are slicer profile libraries or another app's compiled table are not allowed. */
const BANNED_SOURCE =
  /(github\.com|githubusercontent\.com|gitlab\.com)\/[^/]+\/(OrcaSlicer|BambuStudio|PrusaSlicer|CuraEngine|Cura|SuperSlicer|CrealityPrint|ElegooSlicer|QIDIStudio|Slic3r)\b|apps\.apple\.com|play\.google\.com|printerstudio|simplyprint\.io\/.*printers/i;

function checkFact(id: string, key: string, f: SourcedFact<unknown> | undefined, out: Problem[]) {
  if (!f) return;
  if (!/^https:\/\/[^\s]+$/.test(f.sourceUrl || '')) out.push({ id, code: 'source_not_https', detail: key });
  else if (BANNED_SOURCE.test(f.sourceUrl)) out.push({ id, code: 'source_banned', detail: `${key}: ${f.sourceUrl}` });
  if (!DATE.test(f.accessed || '')) out.push({ id, code: 'accessed_bad_date', detail: key });
}

const between = (n: unknown, lo: number, hi: number) => typeof n === 'number' && Number.isFinite(n) && n >= lo && n <= hi;

export function validatePrinterRecord(r: PrinterModelRecord): Problem[] {
  const p: Problem[] = [];
  const id = r?.id || '(no id)';
  if (!r || typeof r !== 'object') return [{ id, code: 'not_object', detail: '' }];
  if (!SLUG.test(r.id || '')) p.push({ id, code: 'bad_id', detail: String(r.id) });
  if (!r.brand?.trim()) p.push({ id, code: 'no_brand', detail: '' });
  if (!r.model?.trim()) p.push({ id, code: 'no_model', detail: '' });
  if (r.technology !== 'fdm') p.push({ id, code: 'not_fdm', detail: String(r.technology) });
  if (!r.reviewer?.trim()) p.push({ id, code: 'no_reviewer', detail: '' });
  if (!DATE.test(r.reviewedOn || '')) p.push({ id, code: 'bad_review_date', detail: String(r.reviewedOn) });
  if (r.revisionOf && !r.revisionNote?.trim()) p.push({ id, code: 'revision_needs_note', detail: '' });
  if (/\b(official|authorized|authorised|certified)\b/i.test(`${r.brand} ${r.model}`)) p.push({ id, code: 'endorsement_wording', detail: '' });

  const f = r.facts || {};
  for (const [k, v] of Object.entries(f)) checkFact(id, k, v as SourcedFact<unknown>, p);
  const bv = f.buildVolumeMm?.value;
  if (f.buildVolumeMm && !(bv && between(bv.x, 30, 2000) && between(bv.y, 30, 2000) && between(bv.z, 30, 2000)))
    p.push({ id, code: 'build_volume_out_of_range', detail: JSON.stringify(bv) });
  if (f.hotendMaxC && !between(f.hotendMaxC.value, 180, 500)) p.push({ id, code: 'hotend_out_of_range', detail: String(f.hotendMaxC.value) });
  if (f.bedMaxC && !between(f.bedMaxC.value, 0, 250)) p.push({ id, code: 'bed_out_of_range', detail: String(f.bedMaxC.value) });
  if (f.nozzleDiametersMm && !(Array.isArray(f.nozzleDiametersMm.value) && f.nozzleDiametersMm.value.length > 0 && f.nozzleDiametersMm.value.every((n) => between(n, 0.1, 2.0))))
    p.push({ id, code: 'nozzle_out_of_range', detail: JSON.stringify(f.nozzleDiametersMm.value) });
  if (f.enclosure && !['open', 'enclosed', 'enclosed_heated', 'optional'].includes(f.enclosure.value)) p.push({ id, code: 'bad_enclosure', detail: String(f.enclosure.value) });
  if (f.nozzleDefaultMm && !between(f.nozzleDefaultMm.value, 0.1, 2.0)) p.push({ id, code: 'default_nozzle_out_of_range', detail: String(f.nozzleDefaultMm.value) });
  if (f.hotendMaxC && f.bedMaxC && f.bedMaxC.value > f.hotendMaxC.value) p.push({ id, code: 'bed_hotter_than_hotend', detail: '' });
  if (f.multicolorSlots && !between(f.multicolorSlots.value, 1, 32)) p.push({ id, code: 'slots_out_of_range', detail: String(f.multicolorSlots.value) });
  if (f.makerMaterials && !(Array.isArray(f.makerMaterials.value) && f.makerMaterials.value.length > 0)) p.push({ id, code: 'empty_materials', detail: '' });
  return p;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export interface Census {
  records: number;
  /** Distinct base models. Revisions with a revisionOf do not add to this. */
  models: number;
  brands: number;
  brandNames: string[];
  withAllCoreFields: number;
  corePercent: number;
  missingByField: Record<string, number>;
  problems: Problem[];
  duplicates: string[];
}

/** Strict count. A record with any validation problem is counted as a problem, not as coverage. */
export function censusPrinters(records: PrinterModelRecord[]): Census {
  const problems: Problem[] = [];
  const duplicates: string[] = [];
  const seenKey = new Map<string, string>();
  const seenId = new Set<string>();
  const good: PrinterModelRecord[] = [];
  for (const r of records) {
    const pr = validatePrinterRecord(r);
    if (seenId.has(r.id)) pr.push({ id: r.id, code: 'duplicate_id', detail: '' });
    seenId.add(r.id);
    const key = `${norm(r.brand)}|${norm(r.model)}`;
    if (!r.revisionOf) {
      if (seenKey.has(key)) {
        duplicates.push(`${r.id} duplicates ${seenKey.get(key)}`);
        pr.push({ id: r.id, code: 'duplicate_model', detail: seenKey.get(key) as string });
      } else seenKey.set(key, r.id);
    }
    problems.push(...pr);
    if (pr.length === 0) good.push(r);
  }
  const baseIds = new Set(good.filter((r) => !r.revisionOf).map((r) => r.id));
  const orphan = good.filter((r) => r.revisionOf && !baseIds.has(r.revisionOf));
  for (const o of orphan) problems.push({ id: o.id, code: 'revision_base_missing', detail: o.revisionOf as string });
  const base = good.filter((r) => !r.revisionOf);
  const brands = new Set(base.map((r) => norm(r.brand)));
  const missingByField: Record<string, number> = {};
  for (const k of CORE_FIELDS) missingByField[k] = base.filter((r) => !(r.facts as any)[k]).length;
  const withAll = base.filter((r) => CORE_FIELDS.every((k) => (r.facts as any)[k])).length;
  return {
    records: records.length,
    models: base.length,
    brands: brands.size,
    brandNames: [...brands].sort(),
    withAllCoreFields: withAll,
    corePercent: base.length ? Number(((withAll / base.length) * 100).toFixed(1)) : 0,
    missingByField,
    problems,
    duplicates,
  };
}

/** True when the strict launch targets are met. Never rounds up. */
export function meetsLaunchTargets(c: Census, minModels = 100, minBrands = 25, minCorePercent = 95): boolean {
  return c.models >= minModels && c.brands >= minBrands && c.corePercent >= minCorePercent && c.problems.length === 0;
}
