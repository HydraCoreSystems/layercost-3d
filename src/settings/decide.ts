import { ruleById } from './rules';
import type { BriefInput, DecisionLine, DecisionReceipt, RuleRecord } from './types';

// Words that make us refuse. Matched on whole words, case folded.
const REFUSE: { re: RegExp; label: string }[] = [
  { re: /\b(load[- ]?bearing|structural|safety|safety[- ]critical)\b/i, label: 'a part where failure can hurt someone' },
  { re: /\b(medical|implant|surgical|prosthe\w*|splint|brace)\b/i, label: 'a medical use' },
  { re: /\b(food|drink|mouth|bottle|baby|utensil|cutting board|food[- ]safe)\b/i, label: 'food contact' },
  { re: /\b(pressure|pressurized|gas line|fuel|hydraulic|pneumatic|water pipe)\b/i, label: 'a pressure or fluid line' },
  { re: /\b(car|vehicle|automotive|motorcycle|brake|steering|airbag|drone|aircraft)\b/i, label: 'a vehicle part' },
  { re: /\b(climbing|carabiner|harness|rappel|rope anchor|helmet)\b/i, label: 'climbing or fall protection' },
  { re: /\b(child|toddler|infant|crib|car seat)\b.*\b(safety|seat|lock|restraint)\b|\b(child[- ]?proof|child safety)\b/i, label: 'child safety' },
  { re: /\b(mains|live wire|high voltage|electrical enclosure|breaker|outlet|fuse box)\b/i, label: 'an electrical enclosure' },
  { re: /\b(resin|sla|msla|dlp|lcd print)\b/i, label: 'resin printing, which this app does not cover' },
];

const UNTOUCHED = [
  'Print speed, acceleration and jerk',
  'Retraction length and speed',
  'Pressure advance and flow ratio',
  'Fan curves',
  'Bed temperature',
  'Any slicer profile you already trust',
];

export interface LayerWindow { lo: number | null; hi: number; ruleIds: string[]; capped: string }

/** The layer height window for a nozzle from the sourced rules still in date. Null when none apply. */
export function layerWindow(nozzleMm: number, today: string): LayerWindow | null {
  const live = (id: string) => {
    const r = ruleById(id);
    return r && !(r.kind === 'sourced' && r.expires < today) ? r : null;
  };
  const prusa = live('layer-prusa-80');
  const bambu = live('layer-bambu-20-70');
  let hi: number | null = null;
  let capped = '';
  const ruleIds: string[] = [];
  if (prusa) { hi = 0.8 * nozzleMm; capped = `Prusa limit of 80 percent of ${nozzleMm} mm`; ruleIds.push(prusa.id); }
  if (bambu) {
    const b = 0.7 * nozzleMm;
    ruleIds.push(bambu.id);
    if (hi === null || b < hi) { hi = b; capped = `Bambu range top of 70 percent of ${nozzleMm} mm`; }
  }
  if (hi === null) return null;
  return { lo: bambu ? 0.2 * nozzleMm : null, hi, ruleIds, capped };
}

export function decide(input: BriefInput): DecisionReceipt {
  const used = new Map<string, RuleRecord>();
  const downgraded: string[] = [];
  const use = (id: string): RuleRecord | null => {
    const r = ruleById(id);
    if (!r) return null;
    if (r.kind === 'sourced' && r.expires < input.today) {
      if (!downgraded.includes(id)) downgraded.push(id);
      return null;
    }
    used.set(id, r);
    return r;
  };

  for (const g of REFUSE) {
    if (g.re.test(input.useText)) {
      use('refuse-safety');
      return {
        refused: { reason: `LayerCost will not choose settings for ${g.label}. Use the maker guidance for the material and have a qualified person approve the part.` },
        lines: [], warnings: [], untouched: UNTOUCHED, rulesUsed: [...used.values()], downgraded,
      };
    }
  }

  const lines: DecisionLine[] = [];
  const warnings: string[] = [];
  const mat = (input.material || '').toUpperCase();

  // Layer height window from the sourced rules, intersected.
  let lh: DecisionLine;
  if (input.nozzleMm && input.nozzleMm > 0) {
    const prusa = use('layer-prusa-80');
    const bambu = use('layer-bambu-20-70');
    const lo = bambu ? 0.2 * input.nozzleMm : null;
    let hi: number | null = null;
    const ids: string[] = [];
    let capped: string | null = null;
    if (prusa) { hi = 0.8 * input.nozzleMm; ids.push(prusa.id); capped = `Prusa limit of 80 percent of ${input.nozzleMm} mm`; }
    if (bambu) {
      const bhi = 0.7 * input.nozzleMm;
      ids.push(bambu.id);
      if (hi === null || bhi < hi) { hi = bhi; capped = `Bambu range top of 70 percent of ${input.nozzleMm} mm`; }
    }
    if (hi === null) {
      lh = { setting: 'Layer height', value: null, why: 'The layer height rules are out of date, so check your slicer profile.', ruleIds: [], capped: null, test: null };
    } else {
      const r = (n: number) => Math.round(n * 100) / 100;
      lh = {
        setting: 'Layer height window',
        value: `${lo !== null ? r(lo) : '?'} to ${r(hi)} mm`,
        why: 'Layers much taller than this window bond poorly, and much shorter ones add time without a gain you can see.',
        ruleIds: ids, capped,
        test: 'Print a small calibration part at the top and bottom of the window and compare.',
      };
      if (input.layerHeightMm && input.layerHeightMm > hi + 1e-9) {
        warnings.push(`Your layer height ${input.layerHeightMm} mm is above the ${r(hi)} mm limit for a ${input.nozzleMm} mm nozzle.`);
      }
    }
  } else {
    lh = { setting: 'Layer height window', value: null, why: 'Nozzle diameter is not known, so no window was chosen.', ruleIds: [], capped: null, test: null };
  }
  lines.push(lh);

  // Temperature range: label range capped by hotend limit.
  if (input.spoolRangeC) {
    const { min, max } = input.spoolRangeC;
    const cap = input.machine.hotendMaxC;
    use('range-label-cap');
    const top = cap !== null && cap < max ? cap : max;
    const wasCapped = cap !== null && cap < max;
    if (top < min) {
      lines.push({ setting: 'Nozzle temperature range', value: null, why: 'The printer hotend limit is below the spool label range. This pair does not work.', ruleIds: ['range-label-cap'], capped: `Hotend limit ${cap} C`, test: null });
      warnings.push('This printer cannot reach the temperature on the spool label.');
    } else {
      lines.push({
        setting: 'Nozzle temperature range', value: `${min} to ${top} C`,
        why: 'Taken from the spool label, not from a general chart.',
        ruleIds: ['range-label-cap'], capped: wasCapped ? `Hotend limit ${cap} C` : null,
        test: 'Print a temperature tower inside this range.',
      });
    }
  } else {
    use('range-label-cap');
    lines.push({ setting: 'Nozzle temperature range', value: null, why: 'No spool label range is on file, so use your slicer filament profile.', ruleIds: ['range-label-cap'], capped: null, test: null });
  }

  // Top and bottom layers.
  if (input.thicknessMm && input.layerHeightMm) {
    use('layers-from-thickness');
    const n = Math.ceil(input.thicknessMm / input.layerHeightMm - 1e-9);
    lines.push({ setting: 'Top and bottom layers', value: String(n), why: `${input.thicknessMm} mm of skin at ${input.layerHeightMm} mm layers.`, ruleIds: ['layers-from-thickness'], capped: null, test: 'Check the first sliced preview for gaps in the top surface.' });
  }

  // Gates.
  if (['ABS', 'ASA'].includes(mat)) {
    const r = use('abs-asa-enclosure');
    if (r && input.machine.enclosed === false) warnings.push('ABS and ASA warp on an open frame printer. The maker source recommends an enclosed one. Ventilate the room.');
    else if (r && input.machine.enclosed === null) warnings.push('ABS and ASA prefer an enclosed printer. Enclosure is not on file for this machine. Ventilate the room.');
  }
  if (/(CF|GF|CARBON|GLASS)/.test(mat)) {
    const r = use('cf-hardened-nozzle');
    if (r && input.machine.nozzleHardened !== true) warnings.push(input.machine.nozzleHardened === false ? 'This filament is fiber filled and your nozzle is soft. It will wear out quickly.' : 'This filament is fiber filled. A hardened nozzle is needed and yours is not confirmed.');
  }
  if (mat === 'PLA' && /(car|dash|sun|outdoor|window|heater|hot)/i.test(input.useText)) {
    const r = use('pla-heat');
    if (r) warnings.push('PLA can soften in warm places, so a car, sunny window or outdoor spot may deform it.');
  }

  return { refused: null, lines, warnings, untouched: UNTOUCHED, rulesUsed: [...used.values()], downgraded };
}
