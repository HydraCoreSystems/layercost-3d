// Recipe Book. A recipe is a material and printer pairing that has worked for this shop.
// Built only from recorded outcomes. Nothing is invented, and no setting is stored that the
// person did not record.
import type { OutcomeEntry, OutcomeResult } from '../perks/perks';

export interface Recipe {
  key: string;
  material: string;
  printerLabel: string | null;
  worked: number;
  total: number;
  lastWorkedIso: string | null;
  avgGrams: number | null;
  avgSeconds: number | null;
  /** The most common failure for this pairing, if any. */
  commonProblem: OutcomeResult | null;
  /** Changes the person said they tried next, newest first, deduplicated. */
  tried: string[];
}

const norm = (s: string | null) => (s ? s.trim().toUpperCase() : '');

export function buildRecipes(outcomes: OutcomeEntry[], minWorked = 1): Recipe[] {
  const groups = new Map<string, OutcomeEntry[]>();
  for (const o of outcomes) {
    if (!o.material) continue;
    const key = `${norm(o.material)}|${norm(o.printerLabel)}`;
    groups.set(key, [...(groups.get(key) ?? []), o]);
  }
  const out: Recipe[] = [];
  for (const [key, list] of groups) {
    const worked = list.filter((o) => o.result === 'worked');
    if (worked.length < minWorked) continue;
    const mean = (xs: (number | null)[]) => {
      const v = xs.filter((x): x is number => x !== null);
      return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
    };
    const fails = list.filter((o) => o.result !== 'worked');
    const counts = new Map<OutcomeResult, number>();
    for (const f of fails) counts.set(f.result, (counts.get(f.result) ?? 0) + 1);
    let common: OutcomeResult | null = null, best = 0;
    for (const [r, n] of counts) if (n > best) { common = r; best = n; }
    const sorted = [...list].sort((a, b) => b.atIso.localeCompare(a.atIso));
    const tried = [...new Set(sorted.map((o) => o.nextChange?.trim()).filter((x): x is string => Boolean(x)))];
    out.push({
      key, material: list[0].material!.trim(), printerLabel: list[0].printerLabel ?? null,
      worked: worked.length, total: list.length,
      lastWorkedIso: [...worked].sort((a, b) => b.atIso.localeCompare(a.atIso))[0].atIso,
      avgGrams: mean(worked.map((o) => o.grams)), avgSeconds: mean(worked.map((o) => o.seconds)),
      commonProblem: common, tried,
    });
  }
  return out.sort((a, b) => b.worked - a.worked || (b.lastWorkedIso ?? '').localeCompare(a.lastWorkedIso ?? ''));
}
