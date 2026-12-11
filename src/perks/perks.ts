// Trial, free first job, earned slots, second job compare, outcomes memory.
// Pure rules. No React, no store, no clock: callers pass `now`.
// Nothing here changes the verified plan tier. The trial sits beside it, never inside it,
// and a backup never carries it.

import type { MembershipTier } from '../store/useLayerCostStore';
import type { SliceReceipt } from '../records/types';

/**
 * Every number the owner may still move lives here. Marked PHIL where Phil has not ruled.
 * Copy that shows a trial length must read it from this table, never type its own.
 */
export const PERK_CONFIG = {
  /** Phil ruled 30 days. A store run trial is used where the store offers one; this local one covers the rest. */
  studioTrialDays: 30,
  /** Free plan filament slots, from the shipped free line. */
  freeSlots: 1,
  /** Phil ruled: earned slots stop at 5 slots in total. */
  slotCeiling: 5,
  /** Real outcomes on distinct imported jobs needed for each earned slot. */
  outcomesPerSlot: 1,
} as const;

export type OutcomeResult = 'worked' | 'broke' | 'warped' | 'ugly_top' | 'supports_fought' | 'too_slow';
export const OUTCOME_LABEL: Record<OutcomeResult, string> = {
  worked: 'Worked',
  broke: 'Broke',
  warped: 'Warped',
  ugly_top: 'Ugly top',
  supports_fought: 'Supports fought me',
  too_slow: 'Too slow',
};

/** Shop Memory entry. Lives in the shop data and in backups. */
export interface OutcomeEntry {
  id: string;
  /** The Slice Receipt this print came from. Null when the print had no imported file. */
  receiptId: string | null;
  atIso: string;
  result: OutcomeResult;
  /** The one changed setting the person tried next, in their words. Null when none. */
  nextChange: string | null;
  /** Copied from the receipt at the time, so the memory survives a trimmed receipt list. */
  material: string | null;
  printerLabel: string | null;
  grams: number | null;
  seconds: number | null;
}

/** Device local. Never in a backup, never restored from one. */
export interface PerkState {
  trialStartedIso: string | null;
  /** The one receipt that got the free first job. */
  freeJobReceiptId: string | null;
  /** The second job compare is free once. */
  freeCompareUsed: boolean;
}

export const emptyPerks = (): PerkState => ({ trialStartedIso: null, freeJobReceiptId: null, freeCompareUsed: false });

export function readPerks(v: unknown): PerkState {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const iso = (x: unknown) => (typeof x === 'string' && !Number.isNaN(Date.parse(x)) ? x : null);
  return {
    trialStartedIso: iso(o.trialStartedIso),
    freeJobReceiptId: typeof o.freeJobReceiptId === 'string' && o.freeJobReceiptId ? o.freeJobReceiptId : null,
    freeCompareUsed: o.freeCompareUsed === true,
  };
}

// ---- Trial ----------------------------------------------------------------------------------

export type TrialStatus =
  | { state: 'never' }
  | { state: 'active'; endsIso: string; daysLeft: number }
  | { state: 'ended'; endedIso: string };

const DAY = 86_400_000;

export function trialStatus(p: PerkState, now: Date, days: number = PERK_CONFIG.studioTrialDays): TrialStatus {
  if (!p.trialStartedIso) return { state: 'never' };
  const start = Date.parse(p.trialStartedIso);
  // A clock set back before the start never extends a trial: treat it as the start moment.
  const used = Math.max(0, now.getTime() - start);
  const end = start + days * DAY;
  if (used >= days * DAY) return { state: 'ended', endedIso: new Date(end).toISOString() };
  return { state: 'active', endsIso: new Date(end).toISOString(), daysLeft: Math.max(1, Math.ceil((days * DAY - used) / DAY)) };
}

/** One trial per device. Starting again changes nothing. */
export function startTrial(p: PerkState, now: Date): PerkState {
  return p.trialStartedIso ? p : { ...p, trialStartedIso: now.toISOString() };
}

/** The plan the gates should read. The trial lifts Free to Studio and never lowers a paid plan. */
export function effectiveTier(verified: MembershipTier, p: PerkState, now: Date): MembershipTier {
  if (verified === 'studio') return 'studio';
  return trialStatus(p, now).state === 'active' ? 'studio' : verified;
}

// ---- Earned slots ----------------------------------------------------------------------------

/** Outcomes on distinct, real imported jobs. A second outcome on the same job earns nothing. */
export function earnedSlotCount(outcomes: OutcomeEntry[]): number {
  const jobs = new Set(outcomes.filter((o) => o.receiptId).map((o) => o.receiptId as string));
  const earned = Math.floor(jobs.size / PERK_CONFIG.outcomesPerSlot);
  return Math.min(earned, PERK_CONFIG.slotCeiling - PERK_CONFIG.freeSlots);
}

/** Free plan slot limit with earned slots. A paid or trial plan has no limit here. */
export function freePlanSlotLimit(outcomes: OutcomeEntry[]): number {
  return Math.min(PERK_CONFIG.slotCeiling, PERK_CONFIG.freeSlots + earnedSlotCount(outcomes));
}

/** How many more real jobs it takes to earn the next slot. Null at the ceiling. */
export function jobsToNextSlot(outcomes: OutcomeEntry[]): number | null {
  if (freePlanSlotLimit(outcomes) >= PERK_CONFIG.slotCeiling) return null;
  const jobs = new Set(outcomes.filter((o) => o.receiptId).map((o) => o.receiptId as string)).size;
  return PERK_CONFIG.outcomesPerSlot - (jobs % PERK_CONFIG.outcomesPerSlot);
}

// ---- Free first job ---------------------------------------------------------------------------

/** True when this receipt may be imported and priced with every feature, whatever the plan. */
export function isFreeJob(p: PerkState, receiptId: string | null | undefined): boolean {
  return Boolean(receiptId) && p.freeJobReceiptId === receiptId;
}

/** The first import on a device claims the free job. Later imports do not. */
export function claimFreeJob(p: PerkState, receiptId: string): PerkState {
  return p.freeJobReceiptId ? p : { ...p, freeJobReceiptId: receiptId };
}

export function freeJobAvailable(p: PerkState): boolean {
  return p.freeJobReceiptId === null;
}

// ---- Second job compare ------------------------------------------------------------------------

export interface CompareSide {
  receiptId: string;
  name: string;
  grams: number | null;
  seconds: number | null;
  layerHeightMm: number | null;
  infillPercent: number | null;
}
export interface CompareRow { label: string; a: string; b: string; delta: string | null }
export interface Comparison { rows: CompareRow[]; note: string }

const side = (r: SliceReceipt): CompareSide => ({
  receiptId: r.id,
  name: r.file.name,
  grams: r.totalGrams.value,
  seconds: r.printSeconds.value,
  layerHeightMm: r.settings.layerHeightMm.value,
  infillPercent: r.settings.infillPercent.value,
});

const pct = (a: number, b: number) => (a === 0 ? null : `${b >= a ? '+' : ''}${(((b - a) / a) * 100).toFixed(0)}%`);
const dur = (s: number | null) => (s === null ? 'not in the file' : `${Math.floor(s / 3600)}h ${Math.round((s % 3600) / 60)}m`);

/**
 * Compares two real slices in grams and hours. Only numbers the files carried appear.
 * A missing number shows as missing and produces no change figure. No money here: price
 * comes from the quote engine, so a comparison never invents a cost.
 */
export function compareReceipts(first: SliceReceipt, second: SliceReceipt): Comparison {
  const a = side(first);
  const b = side(second);
  const rows: CompareRow[] = [
    { label: 'Filament', a: a.grams === null ? 'not in the file' : `${a.grams.toFixed(1)} g`, b: b.grams === null ? 'not in the file' : `${b.grams.toFixed(1)} g`, delta: a.grams !== null && b.grams !== null ? pct(a.grams, b.grams) : null },
    { label: 'Print time', a: dur(a.seconds), b: dur(b.seconds), delta: a.seconds !== null && b.seconds !== null ? pct(a.seconds, b.seconds) : null },
    { label: 'Layer height', a: a.layerHeightMm === null ? 'not in the file' : `${a.layerHeightMm} mm`, b: b.layerHeightMm === null ? 'not in the file' : `${b.layerHeightMm} mm`, delta: null },
    { label: 'Infill', a: a.infillPercent === null ? 'not in the file' : `${a.infillPercent}%`, b: b.infillPercent === null ? 'not in the file' : `${b.infillPercent}%`, delta: null },
  ];
  return { rows, note: 'Both numbers come from your own sliced files. Print the one you pick and record how it went.' };
}

export function canCompareFree(p: PerkState): boolean {
  return !p.freeCompareUsed;
}

// ---- Outcomes memory ---------------------------------------------------------------------------

export function newOutcome(receipt: SliceReceipt | null, result: OutcomeResult, nextChange: string | null, now: Date, jobKey?: string): OutcomeEntry {
  const slotMaterial = receipt?.slots.find((s) => s.material.value)?.material.value ?? null;
  return {
    // One entry per job. Choosing a different result for the same job replaces the old one.
    id: receipt?.id ? `out-${receipt.id}` : jobKey ? `out-${jobKey}` : `out-${now.getTime().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
    receiptId: receipt?.id ?? null,
    atIso: now.toISOString(),
    result,
    nextChange: nextChange?.trim() ? nextChange.trim().slice(0, 200) : null,
    material: slotMaterial,
    printerLabel: receipt?.printer.value ?? null,
    grams: receipt?.totalGrams.value ?? null,
    seconds: receipt?.printSeconds.value ?? null,
  };
}

/** What happened before with this material on this printer. Newest first. */
export function memoryFor(outcomes: OutcomeEntry[], material: string | null, printerLabel: string | null, limit = 5): OutcomeEntry[] {
  const m = material?.toUpperCase() ?? null;
  const p = printerLabel?.toLowerCase() ?? null;
  return outcomes
    .filter((o) => (m && o.material ? o.material.toUpperCase() === m : false) || (p && o.printerLabel ? o.printerLabel.toLowerCase() === p : false))
    .sort((x, y) => y.atIso.localeCompare(x.atIso))
    .slice(0, limit);
}
