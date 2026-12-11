import { strFromU8, unzipSync } from 'fflate';
import type { FileKind, ReceiptField, ReceiptSlot, SliceReceipt } from '../records/types';

/** Size limits. A file over a limit is refused with a plain reason, never half read. */
const MAX_GRAMS = 200_000;
const MAX_SECONDS = 60 * 86_400;
export const LIMITS = {
  gcodeBytes: 80 * 1024 * 1024,
  archiveBytes: 200 * 1024 * 1024,
  /** Largest single archive entry we will inflate. Only named entries are ever inflated. */
  entryBytes: 20 * 1024 * 1024,
  lineChars: 4000,
  headChars: 120_000,
  tailChars: 600_000,
};

export type ReceiptRefusal =
  | 'too_large'
  | 'empty'
  | 'not_an_archive'
  | 'corrupt_archive'
  | 'not_sliced'
  | 'no_usable_numbers'
  | 'wrong_type';

export const REFUSAL_TEXT: Record<ReceiptRefusal, string> = {
  too_large: 'That file is too large to read on a phone.',
  empty: 'That file is empty.',
  not_an_archive: 'That .3mf file is not a readable archive.',
  corrupt_archive: 'That .3mf file is damaged and could not be read.',
  not_sliced: 'That .3mf has no slice results LayerCost can read. It reads Bambu Studio and OrcaSlicer sliced files. For other slicers, export .gcode instead.',
  no_usable_numbers: 'That file carries no filament weight or print time that LayerCost could read.',
  wrong_type: 'LayerCost reads sliced .3mf files from Bambu Studio and OrcaSlicer, and .gcode files from OrcaSlicer, PrusaSlicer and Cura. Other file types, including .bgcode and PrusaSlicer .3mf, are not supported yet.',
};

export type ReceiptResult = { ok: true; receipt: SliceReceipt } | { ok: false; reason: ReceiptRefusal };

export const MAX_SLOTS = 16;
const RANGES: Record<string, [number, number, string]> = {
  layerHeightMm: [0.01, 2, 'layer height'], firstLayerHeightMm: [0.01, 3, 'first layer height'],
  nozzleDiameterMm: [0.1, 2, 'nozzle diameter'], wallLoops: [0, 50, 'wall loops'], infillPercent: [0, 100, 'infill percent'],
};
/** Values outside a believable range are left unavailable, with a note. Never half used. */
function finishReceipt(r: SliceReceipt): SliceReceipt {
  for (const [k, [lo, hi, label]] of Object.entries(RANGES)) {
    const f = (r.settings as any)[k] as ReceiptField<number>;
    if (f.value !== null && (f.value < lo || f.value > hi)) {
      (r.settings as any)[k] = { value: null, provenance: 'unavailable' };
      r.unavailable.push(label);
      r.notes.push(`The ${label} in the file (${f.value}) is outside the believable range, so it was not used.`);
    }
  }
  const tot = r.totalGrams.value;
  const purge = r.purgeGrams.value;
  if (purge !== null && (purge < 0 || purge > MAX_GRAMS || (tot !== null && purge > tot))) {
    r.purgeGrams = { value: null, provenance: 'unavailable' };
    r.notes.push('The wipe tower weight in the file is more than the total, so it was not used.');
    if (r.modelGrams.provenance === 'inferred') r.modelGrams = { value: null, provenance: 'unavailable' };
  }
  return r;
}
const na = <T,>(): ReceiptField<T> => ({ value: null, provenance: 'unavailable' });
const read = <T,>(value: T, source: string): ReceiptField<T> => ({ value, provenance: 'read', source });
const inferred = <T,>(value: T, source: string): ReceiptField<T> => ({ value, provenance: 'inferred', source });

/** Keeps a file name only: no folders, no address, no control characters, short. */
export function safeFileName(raw: string): string {
  const base = (raw || 'file').split(/[\\/]/).pop() || 'file';
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, '').replace(/[a-z]+:\/\/\S*/gi, '').trim();
  return (cleaned || 'file').slice(0, 80);
}

/** Free text from a file (a printer name, say) is kept only if it carries no address, path or credential. */
export function safeLabel(raw: string | undefined, max = 60): string | null {
  if (!raw) return null;
  const v = raw.replace(/[\u0000-\u001f\u007f]/g, '').replace(/^["']|["']$/g, '').trim();
  if (!v) return null;
  if (/[a-z][a-z0-9+.-]*:\/\//i.test(v)) return null;
  if (/\b\d{1,3}(\.\d{1,3}){3}\b/.test(v)) return null;
  if (/[\\/]/.test(v) || /@/.test(v) || /(password|passwd|token|secret|api[_ -]?key)/i.test(v)) return null;
  return v.slice(0, max);
}

const num = (raw: string | undefined): number | null => {
  if (raw === undefined) return null;
  const n = Number(raw.trim().replace(/%$/, ''));
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const firstOfList = (raw: string): string => raw.split(/[;,]/)[0].trim();

/** "1d 2h 3m 4s", "1h 5m", "36m 12s" to seconds. Null when nothing readable. */
export function durationToSeconds(raw: string): number | null {
  let total = 0;
  let found = false;
  for (const m of raw.matchAll(/(\d+(?:\.\d+)?)\s*(d|h|m|s)\b/gi)) {
    found = true;
    const n = parseFloat(m[1]);
    const u = m[2].toLowerCase();
    total += u === 'd' ? n * 86400 : u === 'h' ? n * 3600 : u === 'm' ? n * 60 : n;
  }
  return found ? Math.round(total) : null;
}

function normHex(raw: string | undefined): string | null {
  const m = (raw || '').trim().match(/^#?([0-9a-f]{6})(?:[0-9a-f]{2})?$/i);
  return m ? `#${m[1].toUpperCase()}` : null;
}

function newId(prefix: string, now: Date): string {
  return `${prefix}-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function emptyReceipt(kind: FileKind, name: string, bytes: number, now: Date): SliceReceipt {
  return {
    id: newId('rcpt', now),
    createdIso: now.toISOString(),
    file: { kind, name: safeFileName(name), bytes },
    slicer: { name: na(), version: na() },
    printer: na(),
    printSeconds: na(),
    plateObjects: na(),
    slots: [],
    modelGrams: na(),
    supportGrams: na(),
    purgeGrams: na(),
    totalGrams: na(),
    settings: {
      layerHeightMm: na(), firstLayerHeightMm: na(), nozzleDiameterMm: na(),
      wallLoops: na(), infillPercent: na(), supportsOn: na(),
    },
    unavailable: [],
    notes: [],
  };
}

const SLICER_NAMES: Array<[RegExp, string]> = [
  [/Snapmaker[_ ]?Orca/i, 'Snapmaker Orca'],
  [/OrcaSlicer/i, 'OrcaSlicer'],
  [/Bambu[_ ]?Studio/i, 'Bambu Studio'],
  [/PrusaSlicer/i, 'PrusaSlicer'],
  [/SuperSlicer/i, 'SuperSlicer'],
  [/Cura_SteamEngine|UltiMaker Cura|\bCura\b/i, 'UltiMaker Cura'],
  [/Creality[_ ]?Print/i, 'Creality Print'],
  [/Elegoo[_ ]?Slicer/i, 'ElegooSlicer'],
  [/QIDI[_ ]?Studio/i, 'QIDI Studio'],
];

function detectSlicer(headText: string): { name: string; version: string | null } | null {
  for (const raw of headText.split(/\r?\n/).slice(0, 80)) {
    if (!raw.startsWith(';') || raw.length > LIMITS.lineChars) continue;
    const m = raw.match(/^;\s*(?:generated (?:by|with)\s+)?([A-Za-z_ ]*?(?:Orca|Bambu|Prusa|Super|Cura|Creality|Elegoo|QIDI)[A-Za-z_ ]*?)\s+v?(\d[\w.+-]*)/i);
    if (m) {
      for (const [re, label] of SLICER_NAMES) if (re.test(m[1])) return { name: label, version: m[2].slice(0, 24) };
    }
  }
  return null;
}

/** First part and last part of a big text file: that is where slicers put their numbers. */
export function headAndTail(text: string): string {
  const max = LIMITS.headChars + LIMITS.tailChars;
  if (text.length <= max) return text;
  return `${text.slice(0, LIMITS.headChars)}\n${text.slice(text.length - LIMITS.tailChars)}`;
}

export function receiptFromGcode(text: string, fileName: string, bytes: number, now: Date = new Date()): ReceiptResult {
  if (bytes > LIMITS.gcodeBytes) return { ok: false, reason: 'too_large' };
  if (!text.trim()) return { ok: false, reason: 'empty' };
  const r = emptyReceipt('gcode', fileName, bytes, now);
  const scan = headAndTail(text);

  const slicer = detectSlicer(scan);
  if (slicer) {
    r.slicer.name = read(slicer.name, 'file header');
    if (slicer.version) r.slicer.version = read(slicer.version, 'file header');
  }

  const cfg = new Map<string, string>();
  let grams: (number | null)[] = [];
  let totalG: number | null = null;
  let purgeG: number | null = null;
  let seconds: number | null = null;
  let curaSeconds: number | null = null;
  let modelSeconds: number | null = null;
  let curaMeters: number | null = null;
  let types: string[] = [];
  let colours: string[] = [];

  for (const line of scan.split(/\r?\n/)) {
    if (line.length > LIMITS.lineChars || line.charCodeAt(0) !== 59) continue; // ';'
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^;\s*(?:total\s+)?filament used \[g\]\s*[=:]\s*(.+)$/i))) {
      // Position matters: a bad value keeps its slot as unknown, so later grams never shift forward.
      const list = m[1].split(',').map((v) => { const n = num(v); return n !== null && n >= 0 && n <= MAX_GRAMS ? n : null; });
      if (/^;\s*total/i.test(line)) totalG = list[0] ?? totalG;
      else grams = list;
    } else if ((m = line.match(/^;\s*total filament (?:weight|used) \[g\]\s*[=:]\s*([\d.]+)/i))) {
      totalG = num(m[1]) ?? totalG;
    } else if ((m = line.match(/^;\s*total filament used for wipe tower \[g\]\s*[=:]\s*([\d.]+)/i))) {
      purgeG = num(m[1]);
    } else if ((m = line.match(/(?:estimated printing time \(normal mode\)|total estimated time)\s*[=:]\s*([^;]+)/i))) {
      const s = durationToSeconds(m[1]);
      if (s !== null) seconds = s;
    } else if ((m = line.match(/^;\s*model printing time\s*[=:]\s*([^;]+)/i))) {
      const s = durationToSeconds(m[1]);
      if (s !== null && seconds === null) modelSeconds = s;
    } else if ((m = line.match(/^;TIME:(\d+)/))) {
      curaSeconds = parseInt(m[1], 10);
    } else if ((m = line.match(/^;Filament used:\s*([\d.]+)m/i))) {
      curaMeters = num(m[1]);
    } else if ((m = line.match(/^;\s*filament_type\s*=\s*(.+)$/i))) {
      types = m[1].split(';').map((s) => s.replace(/["']/g, '').trim());
    } else if ((m = line.match(/^;\s*filament_colou?r\s*=\s*(.+)$/i))) {
      colours = m[1].split(/[;,]/).map((s) => s.replace(/["']/g, '').trim());
    } else if ((m = line.match(/^;\s*([a-z_]+)\s*=\s*(.*)$/i))) {
      cfg.set(m[1].toLowerCase(), m[2].trim());
    } else if ((m = line.match(/^;Layer height:\s*([\d.]+)/i))) {
      cfg.set('layer_height', m[1]);
    }
  }
  if (seconds === null && modelSeconds !== null) seconds = modelSeconds;
  if (seconds === null && curaSeconds !== null) seconds = curaSeconds;

  if (seconds !== null && seconds > MAX_SECONDS) { seconds = null; r.notes.push('The print time in the file is beyond 60 days, so it was not used.'); }
  if (seconds !== null && seconds > 0) r.printSeconds = read(seconds, 'slicer time estimate');
  else r.unavailable.push('print time');

  if (totalG !== null && (totalG < 0 || totalG > MAX_GRAMS)) totalG = null;
  if (totalG === null && grams.length && grams.every((g) => g !== null)) totalG = Number((grams as number[]).reduce((a, b) => a + b, 0).toFixed(2));
  if (totalG !== null && totalG > 0) r.totalGrams = read(Number(totalG.toFixed(2)), 'slicer filament total');
  if (grams.length > MAX_SLOTS) { grams = grams.slice(0, MAX_SLOTS); r.notes.push(`The file lists more than ${MAX_SLOTS} filaments. Only the first ${MAX_SLOTS} were read.`); }
  if (grams.length) {
    r.slots = grams.map((g, i): ReceiptSlot => ({
      slot: i + 1,
      material: types[i] ? read(types[i].slice(0, 20), 'file config') : na(),
      colorHex: normHex(colours[i]) ? read(normHex(colours[i]) as string, 'file config') : na(),
      grams: g === null ? na() : read(Number(g.toFixed(2)), 'slicer filament list'),
    }));
  } else if (r.totalGrams.value !== null) {
    r.slots = [{
      slot: 1,
      material: types[0] ? read(types[0].slice(0, 20), 'file config') : na(),
      colorHex: normHex(colours[0]) ? read(normHex(colours[0]) as string, 'file config') : na(),
      grams: read(r.totalGrams.value, 'slicer filament total'),
    }];
  }
  if (r.totalGrams.value === null) {
    r.unavailable.push('filament grams');
    if (curaMeters !== null) r.notes.push('This file lists filament length, not weight. LayerCost does not convert length to grams without a spool density you confirm.');
  }

  if (purgeG !== null) {
    r.purgeGrams = read(Number(purgeG.toFixed(2)), 'slicer wipe tower total');
    if (r.totalGrams.value !== null) {
      r.modelGrams = inferred(Number(Math.max(0, r.totalGrams.value - purgeG).toFixed(2)), 'total minus wipe tower');
      r.notes.push('Model grams include any support material, because the file does not split support from model.');
    }
  } else {
    r.unavailable.push('purge grams');
  }
  r.unavailable.push('support grams');
  r.unavailable.push('plate quantity');

  const pick = (...keys: string[]): string | undefined => {
    for (const k of keys) if (cfg.has(k)) return cfg.get(k);
    return undefined;
  };
  const setNum = (target: keyof SliceReceipt['settings'], raw: string | undefined, label: string, pct = false) => {
    const v = num(raw ? firstOfList(raw) : undefined);
    if (v !== null) (r.settings as any)[target] = read(v, label);
    else r.unavailable.push(label);
    return v;
  };
  setNum('layerHeightMm', pick('layer_height'), 'layer height');
  setNum('firstLayerHeightMm', pick('first_layer_height', 'initial_layer_print_height'), 'first layer height');
  setNum('nozzleDiameterMm', pick('nozzle_diameter'), 'nozzle diameter');
  setNum('wallLoops', pick('perimeters', 'wall_loops'), 'wall loops');
  setNum('infillPercent', pick('fill_density', 'sparse_infill_density'), 'infill percent');
  const sup = pick('support_material', 'enable_support');
  if (sup !== undefined && /^[01]$/.test(sup)) r.settings.supportsOn = read(sup === '1', 'file config');
  else r.unavailable.push('supports on or off');

  const printer = safeLabel(pick('printer_model') || pick('printer_settings_id'));
  if (printer) r.printer = read(printer, 'file config');
  else r.unavailable.push('printer name');

  if (r.totalGrams.value === null && r.printSeconds.value === null && !r.slots.some((x) => x.grams.value !== null)) return { ok: false, reason: 'no_usable_numbers' };
  return { ok: true, receipt: finishReceipt(r) };
}

/** Archive entries LayerCost is willing to inflate. Everything else stays compressed and unread. */
const WANTED = new Set(['metadata/slice_info.config', 'metadata/project_settings.config']);

/** Attributes of one XML tag in any order, keys lowercased. */
function attrs(tag: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of tag.matchAll(/([A-Za-z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) out.set(m[1].toLowerCase(), m[2] ?? m[3] ?? '');
  return out;
}

/** Sanity limits. A value outside them is treated as not read, never used. */

export function receiptFrom3mf(bytes: Uint8Array, fileName: string, now: Date = new Date()): ReceiptResult {
  if (bytes.length > LIMITS.archiveBytes) return { ok: false, reason: 'too_large' };
  if (bytes.length === 0) return { ok: false, reason: 'empty' };
  if (!(bytes[0] === 0x50 && bytes[1] === 0x4b)) return { ok: false, reason: 'not_an_archive' };
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, { filter: (f) => WANTED.has(f.name.toLowerCase()) && f.originalSize <= LIMITS.entryBytes });
  } catch {
    return { ok: false, reason: 'corrupt_archive' };
  }
  const infoKey = Object.keys(files).find((k) => k.toLowerCase() === 'metadata/slice_info.config');
  const info = infoKey ? files[infoKey] : undefined;
  if (!info) return { ok: false, reason: 'not_sliced' };

  const r = emptyReceipt('3mf', fileName, bytes.length, now);
  const xml = strFromU8(info);

  let client: string | undefined, ver: string | undefined;
  for (const m of xml.matchAll(/<[A-Za-z_]+\b[^>]*\bkey\s*=[^>]*>/gi)) {
    const a = attrs(m[0]);
    if (a.get('key')?.toLowerCase() === 'x-bbl-client-type') client = a.get('value');
    if (a.get('key')?.toLowerCase() === 'x-bbl-client-version') ver = a.get('value');
  }
  if (client || ver) {
    const nm = /orca/i.test(client || '') ? 'OrcaSlicer' : 'Bambu Studio';
    r.slicer.name = inferred(nm, 'slice_info header');
    const v = /^[\w.+-]{1,24}$/.test(ver || '') ? (ver as string) : null;
    if (v) r.slicer.version = read(v, 'slice_info header');
  }

  const plates = [...xml.matchAll(/<plate>([\s\S]*?)<\/plate>/gi)].map((m) => m[1]);
  const plate = plates[0] ?? xml;
  if (plates.length > 1) {
    r.notes.push(`This file holds ${plates.length} plates. The receipt reads plate 1 only. Export one plate to read another.`);
  }
  const meta = (key: string): string | undefined => {
    for (const m of plate.matchAll(/<[A-Za-z_]+\b[^>]*\bkey\s*=[^>]*>/gi)) {
      const a = attrs(m[0]);
      if (a.get('key')?.toLowerCase() === key.toLowerCase()) return a.get('value');
    }
    return undefined;
  };

  const pred = num(meta('prediction'));
  if (pred !== null && pred > 0 && pred <= MAX_SECONDS) r.printSeconds = read(Math.round(pred), 'slice_info.config');
  else r.unavailable.push('print time');

  const objs = [...plate.matchAll(/<object\s[^>]*?>/gi)].filter((m) => !/skipped="true"/i.test(m[0])).length;
  if (objs > 0) r.plateObjects = read(objs, 'slice_info.config');
  else r.unavailable.push('plate quantity');

  let sum = 0;
  let position = 0;
  let allValid = true;
  for (const m of plate.matchAll(/<filament\b[^>]*>/gi)) {
    position += 1;
    if (position > MAX_SLOTS) { r.notes.push(`The file lists more than ${MAX_SLOTS} filaments. Only the first ${MAX_SLOTS} were read.`); break; }
    const a = attrs(m[0]);
    const g = num(a.get('used_g'));
    const good = g !== null && g > 0 && g <= MAX_GRAMS;
    const idN = parseInt(a.get('id') ?? '', 10);
    const hex = normHex(a.get('color'));
    const type = a.get('type');
    if (!good) {
      allValid = false;
      r.notes.push(`Filament entry ${position} had a weight that could not be used. Its grams are unknown, so nothing is priced until you enter them.`);
    } else sum += g as number;
    r.slots.push({
      // The slicer's own filament number is kept, so slots stay matched to the slicer.
      slot: Number.isFinite(idN) && idN > 0 ? idN : position,
      material: type ? read(type.slice(0, 20), 'slice_info.config') : na(),
      colorHex: hex ? read(hex, 'slice_info.config') : na(),
      grams: good ? read(Number((g as number).toFixed(2)), 'slice_info.config') : na(),
    });
  }
  if (sum > 0 && allValid && sum <= MAX_GRAMS) r.totalGrams = read(Number(sum.toFixed(2)), 'slice_info.config filament list');
  else if (!allValid || sum > MAX_GRAMS) r.unavailable.push('filament grams');
  else {
    const w = num(meta('weight'));
    if (w !== null && w > 0 && w <= MAX_GRAMS) r.totalGrams = read(Number(w.toFixed(2)), 'slice_info.config weight');
    else r.unavailable.push('filament grams');
  }
  r.unavailable.push('purge grams', 'support grams');
  if (r.slots.length > 1) {
    r.notes.push('A multicolor file does not report purge in this archive. LayerCost does not estimate it. Enter the flush grams from your slicer preview, or leave purge blank.');
  }

  const noz = num(meta('nozzle_diameters'));
  if (noz !== null) r.settings.nozzleDiameterMm = read(noz, 'slice_info.config');
  else r.unavailable.push('nozzle diameter');

  // Settings from project_settings.config: JSON with string values, read where present.
  const proj = files['Metadata/project_settings.config'];
  if (proj) {
    try {
      const j = JSON.parse(strFromU8(proj)) as Record<string, unknown>;
      const pnum = (k: string) => {
        const v = j[k];
        return typeof v === 'string' || typeof v === 'number' ? num(String(v)) : null;
      };
      const lh = pnum('layer_height');
      if (lh !== null) r.settings.layerHeightMm = read(lh, 'project_settings.config');
      const fl = pnum('initial_layer_print_height');
      if (fl !== null) r.settings.firstLayerHeightMm = read(fl, 'project_settings.config');
      const wl = pnum('wall_loops');
      if (wl !== null) r.settings.wallLoops = read(wl, 'project_settings.config');
      const inf = pnum('sparse_infill_density');
      if (inf !== null) r.settings.infillPercent = read(inf, 'project_settings.config');
      if (typeof j.enable_support === 'string' && /^[01]$/.test(j.enable_support)) r.settings.supportsOn = read(j.enable_support === '1', 'project_settings.config');
      const pr = safeLabel(typeof j.printer_model === 'string' ? j.printer_model : typeof j.printer_settings_id === 'string' ? j.printer_settings_id : undefined);
      if (pr) r.printer = read(pr, 'project_settings.config');
    } catch {
      r.notes.push('The project settings in this file could not be read.');
    }
  }
  if (r.settings.layerHeightMm.value === null) r.unavailable.push('layer height');
  if (r.settings.firstLayerHeightMm.value === null) r.unavailable.push('first layer height');
  if (r.settings.wallLoops.value === null) r.unavailable.push('wall loops');
  if (r.settings.infillPercent.value === null) r.unavailable.push('infill percent');
  if (r.settings.supportsOn.value === null) r.unavailable.push('supports on or off');
  if (r.printer.value === null) r.unavailable.push('printer name');

  if (r.totalGrams.value === null && r.printSeconds.value === null && !r.slots.some((x) => x.grams.value !== null)) return { ok: false, reason: 'no_usable_numbers' };
  return { ok: true, receipt: finishReceipt(r) };
}

/** Routes by extension. Anything else is refused. */
export function receiptFromFile(bytes: Uint8Array, fileName: string, now: Date = new Date()): ReceiptResult {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.3mf')) return receiptFrom3mf(bytes, fileName, now);
  if (/\.(gcode|gco|g)$/.test(lower)) {
    if (bytes.length > LIMITS.gcodeBytes) return { ok: false, reason: 'too_large' };
    return receiptFromGcode(new TextDecoder().decode(bytes), fileName, bytes.length, now);
  }
  return { ok: false, reason: 'wrong_type' };
}

/** What the existing quote needs, with the basis said plainly. Never invents a number. */
export function quoteNumbersFromReceipt(r: SliceReceipt): {
  modelGrams: number | null;
  supportGrams: number | null;
  purgeGrams: number | null;
  printSeconds: number | null;
  basis: string;
} {
  const purge = r.purgeGrams.value;
  const model = r.modelGrams.value ?? r.totalGrams.value;
  const basis = r.modelGrams.value !== null
    ? 'Model grams are the slicer total minus the wipe tower. Support is not separated.'
    : r.totalGrams.value !== null
      ? 'Grams are the slicer total. The file does not split model, support, and purge.'
      : 'The file has no filament weight.';
  return { modelGrams: model, supportGrams: null, purgeGrams: purge, printSeconds: r.printSeconds.value, basis };
}

/** Profit per printer hour. Null when the time is unknown, never a divide by zero. */
export function profitPerPrinterHour(netProfitForPlate: number, printSeconds: number | null): number | null {
  if (!printSeconds || printSeconds <= 0 || !Number.isFinite(netProfitForPlate)) return null;
  return Number((netProfitForPlate / (printSeconds / 3600)).toFixed(2));
}
