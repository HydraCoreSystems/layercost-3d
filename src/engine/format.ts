/** 5400 seconds is "1 h 30 min". Rounds to the minute first, so it never reads "1 h 60 min". */
export function hm(seconds: number): string {
  const total = Math.max(0, Math.round(seconds / 60));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}
/** +$1.23 or -$1.23. A loss never shows a plus sign. */
export function signedMoney(n: number): string {
  return `${n < 0 ? '-' : '+'}$${Math.abs(n).toFixed(2)}`;
}

/** Escapes text from the person's own records before it goes into HTML. */
export function esc(v: unknown): string {
  return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Price per kilogram for a spool of any size, or null when the weight is missing. */
export const spoolPerKg = (price: number, weightGrams: number): number | null =>
  weightGrams > 0 && Number.isFinite(price) ? (price / weightGrams) * 1000 : null;

/** A charged price rounded UP to the cent, so the number shown is never below what the math needs. */
export const ceilCent = (n: number): number => (Number.isFinite(n) ? Math.ceil(n * 100 - 1e-7) / 100 : n);
