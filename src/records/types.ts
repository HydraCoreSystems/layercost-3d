/**
 * LayerCost record shapes (schema version 1).
 *
 * Rules that every record follows:
 * 1. Unknown is null. A missing capability is never stored as zero.
 * 2. A value that came from somewhere carries a provenance word so the screen can say
 *    where it came from. LayerCost never fills a gap silently.
 * 3. Records hold the person's own shop facts. Nothing here is copied from another app.
 */

export type Provenance =
  | 'read' // read directly from a file or label
  | 'inferred' // worked out by LayerCost from something that was read
  | 'person' // typed or confirmed by the person
  | 'maker' // from the maker's own published specification
  | 'assumption' // a named assumption the person can edit
  | 'unavailable'; // the source did not carry it

export interface SourcedNumber {
  value: number | null;
  provenance: Provenance;
  /** Plain words, for example "slice_info.config" or "spool label". Never a path or address. */
  source?: string;
}

export interface SourceRef {
  publisher: string;
  url?: string;
  accessedIso: string;
  note?: string;
}

export type EnclosureClass = 'open' | 'enclosed' | 'enclosed_heated' | 'unknown';

/** The actual printer in the room. Printer facts stay separate from LayerCost advice. */
export interface MachineRecord {
  id: string;
  /** Links to the existing cost profile so quotes keep working. */
  printerProfileId: string | null;
  name: string;
  brand: string | null;
  model: string | null;
  buildVolumeMm: { x: number; y: number; z: number } | null;
  nozzleDiameterMm: number | null;
  nozzleMaterial: string | null;
  enclosure: EnclosureClass;
  hotendMaxC: number | null;
  bedMaxC: number | null;
  plateType: string | null;
  multicolorSlots: number | null;
  slicerName: string | null;
  slicerVersion: string | null;
  serviceNotes: string | null;
  /** App recorded print hours only. Never a guess. */
  recordedPrintHours: number | null;
  sources: SourceRef[];
  updatedIso: string;
}

export interface DryingEntry {
  dateIso: string;
  hours: number | null;
  tempC: number | null;
  note?: string;
}

export interface WeightEntry {
  dateIso: string;
  grams: number;
  how: 'weighed' | 'slice' | 'typed';
}

export interface SpoolOutcome {
  dateIso: string;
  jobId: string | null;
  result: 'worked' | 'broke' | 'warped' | 'ugly_top' | 'too_slow' | 'other';
  note?: string;
}

/** The actual spool. Links to the existing inventory row so deduction keeps working. */
export interface SpoolRecord {
  id: string;
  spoolId: string | null;
  maker: string | null;
  product: string | null;
  material: string | null;
  diameterMm: number | null;
  labelTempMinC: number | null;
  labelTempMaxC: number | null;
  emptySpoolGrams: number | null;
  storage: string | null;
  drying: DryingEntry[];
  weights: WeightEntry[];
  outcomes: SpoolOutcome[];
  sources: SourceRef[];
  updatedIso: string;
}

export type PartUse = 'display' | 'fit_test' | 'everyday' | 'flexible' | 'outdoor' | 'heat_exposed' | 'sellable';
export type StrengthNeed = 'looks_matter' | 'normal_handling' | 'takes_a_beating' | 'bends_on_purpose';
export type PrintPriority = 'quality' | 'balanced' | 'speed' | 'lowest_cost';

/** What the part is and must do. A brief starts with the job, never with a settings table. */
export interface PrintBrief {
  id: string;
  partName: string;
  use: PartUse | null;
  strength: StrengthNeed | null;
  loadDirection: string | null;
  environment: string | null;
  finish: string | null;
  priority: PrintPriority | null;
  quantity: number | null;
  deadlineIso: string | null;
  machineId: string | null;
  spoolRecordId: string | null;
  createdIso: string;
}

export type FileKind = 'gcode' | '3mf' | 'slicer_text' | 'manual';

export interface ReceiptField<T> {
  value: T | null;
  provenance: Provenance;
  source?: string;
}

export interface ReceiptSlot {
  slot: number;
  material: ReceiptField<string>;
  colorHex: ReceiptField<string>;
  grams: ReceiptField<number>;
}

/**
 * The sliced file becomes truth. Every number says whether it was read directly,
 * inferred, or is unavailable. The settings block lists only values read from the file.
 */
export interface SliceReceipt {
  id: string;
  createdIso: string;
  file: { kind: FileKind; name: string; bytes: number };
  slicer: { name: ReceiptField<string>; version: ReceiptField<string> };
  printer: ReceiptField<string>;
  printSeconds: ReceiptField<number>;
  plateObjects: ReceiptField<number>;
  slots: ReceiptSlot[];
  modelGrams: ReceiptField<number>;
  supportGrams: ReceiptField<number>;
  purgeGrams: ReceiptField<number>;
  totalGrams: ReceiptField<number>;
  settings: {
    layerHeightMm: ReceiptField<number>;
    firstLayerHeightMm: ReceiptField<number>;
    nozzleDiameterMm: ReceiptField<number>;
    wallLoops: ReceiptField<number>;
    infillPercent: ReceiptField<number>;
    supportsOn: ReceiptField<boolean>;
  };
  /** Plain list of what the file did not carry. */
  unavailable: string[];
  /** Plain list of values LayerCost refused to guess. */
  notes: string[];
}

export type LedgerKind = 'planned' | 'sliced' | 'observed' | 'imported' | 'inferred' | 'confirmed';

/**
 * One job ledger. Marking a plate done never records a sale: revenue stays null until
 * the person records a real sale on purpose.
 */
export interface JobLedgerEntry {
  id: string;
  dateIso: string;
  kind: LedgerKind;
  receiptId: string | null;
  machineId: string | null;
  spoolRecordId: string | null;
  plates: number | null;
  gramsObserved: number | null;
  revenue: number | null;
  note?: string;
}

/** Source ledger entry for any pinned data snapshot shipped inside the app. */
export interface DataSourceEntry {
  id: string;
  publisher: string;
  url: string;
  license: string;
  version: string;
  sha256: string;
  accessedIso: string;
  creditText: string;
}

export interface ExtensionRecords {
  machines: MachineRecord[];
  spoolRecords: SpoolRecord[];
  briefs: PrintBrief[];
  sliceReceipts: SliceReceipt[];
  jobLedger: JobLedgerEntry[];
}
