// Moonraker local read client. Reads only. No commands, no pause, no cancel, no upload.
// Host is a local address the person typed. The key, if any, comes from secure storage and is passed in.
// Everything returned is labeled as read from the printer. Missing means null, never zero.

export interface ActualJob {
  filename: string | null;
  status: string | null; // completed, cancelled, error, in_progress
  startedAt: number | null; // unix seconds
  printSeconds: number | null;
  totalSeconds: number | null;
  filamentMm: number | null;
  source: 'read from printer';
}

export type Fetcher = (url: string, init?: { headers?: Record<string, string> }) => Promise<{ ok: boolean; status: number; json(): Promise<any> }>;

const octet = '(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';
const LOCAL = new RegExp(`^(localhost|127\\.${octet}\\.${octet}\\.${octet}|10\\.${octet}\\.${octet}\\.${octet}|192\\.168\\.${octet}\\.${octet}|172\\.(?:1[6-9]|2\\d|3[01])\\.${octet}\\.${octet}|[a-z0-9-]+\\.local)(:\\d{1,5})?$`, 'i');

/** True when the person typed an https address. LayerCost connects over plain HTTP anyway, and the screen must say so. */
export const typedHttps = (host: string): boolean => /^\s*https:\/\//i.test(host);

export function localBase(host: string): string | null {
  const h = host.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  if (!LOCAL.test(h)) return null;
  const port = h.match(/:(\d{1,5})$/)?.[1];
  if (port !== undefined && !(Number(port) >= 1 && Number(port) <= 65535)) return null;
  return `http://${h}`;
}

export const REQUEST_TIMEOUT_MS = 8000;

/** Rejects after the timeout so a printer that never answers cannot hang the screen. */
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

export async function readHistory(host: string, fetcher: Fetcher, apiKey?: string, limit = 50): Promise<{ ok: true; jobs: ActualJob[] } | { ok: false; reason: string }> {
  const base = localBase(host);
  if (!base) return { ok: false, reason: 'LayerCost only talks to printers on your own network. Use an address like 192.168.1.20 or printer.local.' };
  const headers: Record<string, string> = apiKey ? { 'X-Api-Key': apiKey } : {};
  // With no port typed, try the address as given, then Moonraker's usual port 7125.
  const hasPort = /:\d+$/.test(base);
  const candidates = hasPort ? [base] : [base, `${base}:7125`];
  let res: Awaited<ReturnType<Fetcher>> | null = null;
  for (const b of candidates) {
    try { res = await withTimeout(fetcher(`${b}/server/history/list?limit=${limit}&order=desc`, { headers }), REQUEST_TIMEOUT_MS); if (res.ok || res.status === 401 || res.status === 403) break; }
    catch { res = null; }
  }
  if (!res) return { ok: false, reason: hasPort ? 'The printer did not answer in time. Check the address and that this phone is on the same network.' : 'The printer did not answer in time. Check the address and that this phone is on the same network. Moonraker usually listens on port 7125, so you can type it as 192.168.1.20:7125.' };
  if (res.status === 401 || res.status === 403) return { ok: false, reason: 'The printer wants an API key.' };
  if (!res.ok) return { ok: false, reason: `The printer answered with status ${res.status}.` };
  let body: any;
  try { body = await res.json(); } catch { return { ok: false, reason: 'The printer reply was not readable.' }; }
  const list = body?.result?.jobs;
  if (!Array.isArray(list)) return { ok: false, reason: 'The printer reply did not look like a Moonraker history.' };
  const num = (v: unknown) => (typeof v === 'number' && isFinite(v) && v >= 0 ? v : null);
  const jobs: ActualJob[] = list.map((j: any) => ({
    filename: typeof j?.filename === 'string' ? j.filename.split('/').pop()!.slice(0, 120) : null,
    status: typeof j?.status === 'string' ? j.status : null,
    startedAt: num(j?.start_time),
    printSeconds: num(j?.print_duration),
    totalSeconds: num(j?.total_duration),
    filamentMm: num(j?.filament_used),
    source: 'read from printer',
  }));
  return { ok: true, jobs };
}

// Grams from filament length. Needs diameter and density. Returns null when either is unknown.
export function gramsFromMm(mm: number | null, diameterMm: number | null, densityGcm3: number | null): number | null {
  if (mm === null || !(diameterMm && diameterMm > 0) || !(densityGcm3 && densityGcm3 > 0)) return null;
  const r = diameterMm / 20; // cm radius
  return Math.PI * r * r * (mm / 10) * densityGcm3;
}
