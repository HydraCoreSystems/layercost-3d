// Rescue Path. After a print goes wrong, offer ONE changed setting backed by a sourced rule,
// or say plainly that no sourced change exists. Never a pile of changes, never a guess.
import { layerWindow } from '../settings/decide';
import { ruleById } from '../settings/rules';
import type { OutcomeResult } from '../perks/perks';
import type { RuleRecord } from '../settings/types';

export interface RescueInput {
  result: OutcomeResult;
  material: string | null;
  layerHeightMm: number | null;
  nozzleMm: number | null;
  enclosed: boolean | null;
  nozzleHardened: boolean | null;
  useText: string;
  today: string;
}

export interface RescueChange { setting: string; from: string | null; to: string; why: string; ruleIds: string[] }
export interface RescuePlan {
  change: RescueChange | null;
  /** Said when there is no sourced change. */
  noChangeText: string | null;
  rules: RuleRecord[];
  retest: string;
}

/** Layer steps scale with the nozzle: 20 to 80 percent of its diameter, in tenths. */
export function layerSteps(nozzleMm: number): number[] {
  return [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8].map((f) => Math.round(f * nozzleMm * 100) / 100);
}
/** Results that have a sourced answer here. The others can still be recorded in Shop Memory. */
export const RESCUABLE: OutcomeResult[] = ['too_slow', 'warped', 'broke'];
const RETEST = 'Change only this one setting, slice again, import the new file, and LayerCost reprices from the real grams and time. Print a small test first, then record how it went.';
const RETEST_NONE = 'Nothing is suggested, so there is nothing to retest. If you change something in your slicer, slice again, import the new file and record how it went.';

export function rescue(i: RescueInput): RescuePlan {
  const plan = rescueRaw(i);
  // A change whose rule is out of date is dropped. A change is never shown without its live source.
  if (plan.change && plan.rules.length === 0) {
    return { change: null, noChangeText: 'The rule behind the usual change is out of date, so LayerCost will not suggest it. Check the maker guidance.', rules: [], retest: RETEST_NONE };
  }
  return plan;
}

function rescueRaw(i: RescueInput): RescuePlan {
  const mat = (i.material || '').toUpperCase();
  const rules = (ids: string[]) => ids.map((id) => ruleById(id)).filter((r): r is RuleRecord => Boolean(r) && !(r!.kind === 'sourced' && r!.expires < i.today));
  const none = (text: string): RescuePlan => ({ change: null, noChangeText: text, rules: [], retest: RETEST_NONE });

  if (i.result === 'worked') return none('It worked. Nothing to change.');

  if (i.result === 'too_slow') {
    if (!i.nozzleMm || !i.layerHeightMm) return none('Layer height or nozzle size is not known, so no change was chosen. Import the sliced file first.');
    const w = layerWindow(i.nozzleMm, i.today);
    if (!w) return none('The layer height rules are out of date. Check your slicer profile.');
    const next = layerSteps(i.nozzleMm).find((s) => s > i.layerHeightMm! + 1e-9 && s <= w.hi + 1e-9);
    if (next === undefined) return none(`Layer height ${i.layerHeightMm} mm is already at the top of the window for a ${i.nozzleMm} mm nozzle. No sourced change makes it faster.`);
    return {
      change: { setting: 'Layer height', from: `${i.layerHeightMm} mm`, to: `${next} mm`, why: `Taller layers print faster and ${next} mm stays inside the ${w.capped}.`, ruleIds: w.ruleIds },
      noChangeText: null, rules: rules(w.ruleIds), retest: RETEST,
    };
  }

  if (i.result === 'warped' && (mat === 'ABS' || mat === 'ASA') && i.enclosed === null) {
    return none('ABS and ASA warping often comes from an open frame, but enclosure is not known for this printer. Say whether it is enclosed and try again.');
  }
  if (i.result === 'warped' && (mat === 'ABS' || mat === 'ASA') && i.enclosed === false) {
    return {
      change: { setting: 'Enclosure', from: 'Open frame', to: 'Print inside an enclosure', why: 'The maker source recommends an enclosed printer for ABS and ASA because warping rises without a warm chamber.', ruleIds: ['abs-asa-enclosure'] },
      noChangeText: null, rules: rules(['abs-asa-enclosure']), retest: RETEST,
    };
  }

  if (i.result === 'broke' && /(CF|GF|CARBON|GLASS)/.test(mat) && i.nozzleHardened !== true) {
    return {
      change: { setting: 'Nozzle', from: i.nozzleHardened === false ? 'Soft nozzle' : 'Not confirmed', to: 'Hardened steel nozzle', why: 'Fiber filled filament wears soft nozzles quickly, which starves the print.', ruleIds: ['cf-hardened-nozzle'] },
      noChangeText: null, rules: rules(['cf-hardened-nozzle']), retest: RETEST,
    };
  }

  if (i.result === 'broke' && mat === 'PLA' && /\b(car interior|dashboard|dash|sun|sunny|outdoor|outdoors|window|heater|hot|oven|engine bay)\b/i.test(i.useText)) {
    return {
      change: { setting: 'Material', from: 'PLA', to: 'A filament with a higher heat rating', why: 'PLA can soften in warm places. The maker source names other materials for higher heat. Check the heat rating on the filament you pick.', ruleIds: ['pla-heat'] },
      noChangeText: null, rules: rules(['pla-heat']), retest: RETEST,
    };
  }

  return none('No sourced change fits this yet, so LayerCost will not guess. Record what you change in your slicer and how it went, and the note stays in your Shop Memory.');
}
