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

const STEPS = [0.08, 0.12, 0.16, 0.2, 0.24, 0.28, 0.32];
const RETEST = 'Change only this one setting, slice again, import the new file, and LayerCost reprices from the real grams and time. Print a small test first, then record how it went.';

export function rescue(i: RescueInput): RescuePlan {
  const mat = (i.material || '').toUpperCase();
  const rules = (ids: string[]) => ids.map((id) => ruleById(id)).filter((r): r is RuleRecord => Boolean(r) && !(r!.kind === 'sourced' && r!.expires < i.today));
  const none = (text: string): RescuePlan => ({ change: null, noChangeText: text, rules: [], retest: RETEST });

  if (i.result === 'worked') return none('It worked. Nothing to change.');

  if (i.result === 'too_slow') {
    if (!i.nozzleMm || !i.layerHeightMm) return none('Layer height or nozzle size is not known, so no change was chosen. Import the sliced file first.');
    const w = layerWindow(i.nozzleMm, i.today);
    if (!w) return none('The layer height rules are out of date. Check your slicer profile.');
    const next = STEPS.find((s) => s > i.layerHeightMm! + 1e-9 && s <= w.hi + 1e-9);
    if (next === undefined) return none(`Layer height ${i.layerHeightMm} mm is already at the top of the window for a ${i.nozzleMm} mm nozzle. No sourced change makes it faster.`);
    return {
      change: { setting: 'Layer height', from: `${i.layerHeightMm} mm`, to: `${next} mm`, why: `Taller layers print faster and ${next} mm stays inside the ${w.capped}.`, ruleIds: w.ruleIds },
      noChangeText: null, rules: rules(w.ruleIds), retest: RETEST,
    };
  }

  if (i.result === 'warped' && (mat === 'ABS' || mat === 'ASA') && i.enclosed !== true) {
    return {
      change: { setting: 'Enclosure', from: i.enclosed === false ? 'Open frame' : 'Not known', to: 'Print inside an enclosure', why: 'The maker source recommends an enclosed printer for ABS and ASA because warping rises without a warm chamber.', ruleIds: ['abs-asa-enclosure'] },
      noChangeText: null, rules: rules(['abs-asa-enclosure']), retest: RETEST,
    };
  }

  if (i.result === 'broke' && /(CF|GF|CARBON|GLASS)/.test(mat) && i.nozzleHardened !== true) {
    return {
      change: { setting: 'Nozzle', from: i.nozzleHardened === false ? 'Soft nozzle' : 'Not confirmed', to: 'Hardened steel nozzle', why: 'Fiber filled filament wears soft nozzles quickly, which starves the print.', ruleIds: ['cf-hardened-nozzle'] },
      noChangeText: null, rules: rules(['cf-hardened-nozzle']), retest: RETEST,
    };
  }

  if (i.result === 'broke' && mat === 'PLA' && /(car|dash|sun|outdoor|window|heater|hot)/i.test(i.useText)) {
    return {
      change: { setting: 'Material', from: 'PLA', to: 'PETG', why: 'PLA can soften in warm places. The maker source points to PETG and other materials for higher heat.', ruleIds: ['pla-heat'] },
      noChangeText: null, rules: rules(['pla-heat']), retest: RETEST,
    };
  }

  return none('No sourced change fits this yet, so LayerCost will not guess. Record what you change in your slicer and how it went, and the note stays in your Shop Memory.');
}
