// Settings rule records and Decision Receipt types. Every number a receipt shows
// comes from a rule record with a linked source, a policy rule, or the person's own file.
// No language model output ever reaches this layer.

export type RuleKind = 'sourced' | 'policy';

export interface RuleRecord {
  id: string;
  version: number;
  kind: RuleKind;
  scope: string; // what the rule is about, plain words
  publisher: string; // empty for policy rules
  url: string; // empty for policy rules
  sourceDate: string | null; // publication date if the page states one
  accessed: string; // ISO date the page was read
  claim: string; // our own paraphrase, never copied wording
  confidence: 'official' | 'maker' | 'policy';
  lastVerified: string; // ISO date
  expires: string; // ISO date; expired sourced rules downgrade to "check your profile"
}

export interface BriefInput {
  nozzleMm: number | null;
  layerHeightMm: number | null; // what the person has now, if known
  material: string | null; // e.g. PLA, PETG, ABS
  useText: string; // free text of what the part is for
  /** Chosen on screen. 'safety' always refuses. */
  useClass?: 'display' | 'light' | 'load' | 'safety';
  thicknessMm: number | null; // for top and bottom layers
  machine: {
    enclosed: boolean | null;
    hotendMaxC: number | null;
    nozzleHardened: boolean | null;
  };
  spoolRangeC: { min: number; max: number } | null;
  today: string; // ISO date, injected so tests are stable
}

export interface DecisionLine {
  setting: string;
  value: string | null; // null means we did not choose a value
  why: string;
  ruleIds: string[];
  capped: string | null; // the limit that capped it
  test: string | null; // how to test it
}

export interface DecisionReceipt {
  refused: { reason: string } | null;
  lines: DecisionLine[];
  warnings: string[];
  untouched: string[]; // always listed
  rulesUsed: RuleRecord[];
  downgraded: string[]; // rule ids that expired
}
