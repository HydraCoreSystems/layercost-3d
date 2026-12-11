import type { RuleRecord } from './types';

// Sourced rules. Claim text is our own paraphrase. Each row links the official page.
export const RULES: RuleRecord[] = [
  {
    id: 'layer-prusa-80',
    version: 1,
    kind: 'sourced',
    scope: 'Layer height upper limit against nozzle diameter',
    publisher: 'Prusa Research Knowledge Base',
    url: 'https://help.prusa3d.com/article/layer-height_1748',
    sourceDate: null,
    accessed: '2026-12-10',
    claim: 'Prusa advises keeping layer height under 80 percent of the nozzle diameter.',
    confidence: 'official',
    lastVerified: '2026-12-10',
    expires: '2027-12-10',
  },
  {
    id: 'layer-bambu-20-70',
    version: 1,
    kind: 'sourced',
    scope: 'Layer height range against nozzle diameter',
    publisher: 'Bambu Lab Wiki',
    url: 'https://wiki.bambulab.com/en/software/bambu-studio/layer-height',
    sourceDate: null,
    accessed: '2026-12-10',
    claim: 'Bambu describes a reasonable layer height as 20 to 70 percent of the nozzle diameter.',
    confidence: 'maker',
    lastVerified: '2026-12-10',
    expires: '2027-12-10',
  },
  {
    id: 'cf-hardened-nozzle',
    version: 1,
    kind: 'sourced',
    scope: 'Fiber filled filament needs a hardened nozzle',
    publisher: 'Bambu Lab Wiki',
    url: 'https://wiki.bambulab.com/en/general/filament-guide-material-table',
    sourceDate: null,
    accessed: '2026-12-10',
    claim: 'Brass and plain stainless nozzles wear quickly on carbon or glass fiber filled filament. Bambu marks these materials as needing a hardened steel nozzle.',
    confidence: 'maker',
    lastVerified: '2026-12-10',
    expires: '2027-12-10',
  },
  {
    id: 'abs-asa-enclosure',
    version: 1,
    kind: 'sourced',
    scope: 'ABS and ASA prefer an enclosed printer',
    publisher: 'Bambu Lab Wiki',
    url: 'https://wiki.bambulab.com/en/general/filament-guide-material-table',
    sourceDate: null,
    accessed: '2026-12-10',
    claim: 'Bambu recommends an enclosed printer for ABS and ASA and marks open frame printers as not recommended, because warping and shedding rise without a warm chamber.',
    confidence: 'maker',
    lastVerified: '2026-12-10',
    expires: '2027-12-10',
  },
  {
    id: 'pla-heat',
    version: 1,
    kind: 'sourced',
    scope: 'PLA softens in warm places',
    publisher: 'Bambu Lab Wiki',
    url: 'https://wiki.bambulab.com/en/general/filament-guide-material-table',
    sourceDate: null,
    accessed: '2026-12-10',
    claim: 'Bambu does not recommend PLA for places near 50 C or hotter, since it can slowly soften.',
    confidence: 'maker',
    lastVerified: '2026-12-10',
    expires: '2027-12-10',
  },
];

// Policy rules need no outside source. They are decisions about what this app will and will not do.
export const POLICY: RuleRecord[] = [
  policy('refuse-safety', 'Refused uses', 'LayerCost does not advise on parts where failure can hurt someone.'),
  policy('range-label-cap', 'Temperature range', 'A suggested range is the spool label range, capped by the printer hotend limit. With no label we say use your slicer filament profile.'),
  policy('layers-from-thickness', 'Top and bottom layers', 'Layer count is the wanted skin thickness divided by layer height, rounded up. It is arithmetic, not a profile claim.'),
];

function policy(id: string, scope: string, claim: string): RuleRecord {
  return {
    id, version: 1, kind: 'policy', scope, publisher: '', url: '', sourceDate: null,
    accessed: '2026-12-10', claim, confidence: 'policy', lastVerified: '2026-12-10', expires: '2099-01-01',
  };
}

export const ALL_RULES: RuleRecord[] = [...RULES, ...POLICY];
export function ruleById(id: string): RuleRecord | undefined { return ALL_RULES.find((r) => r.id === id); }
