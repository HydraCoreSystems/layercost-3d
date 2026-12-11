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

const LOCAL = /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|[a-z0-9-]+\.local)(:\d{1,5})?$/i;

export function localBase(host: string): string | null {
  const h = host.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  return LOCAL.test(h) ? `http://${h}` : null;
}

export async function readHistory(host: string, fetcher: Fetcher, apiKey?: string, limit = 50): Promise<{ ok: true; jobs: ActualJob[] } | { ok: false; reason: string }> {
  const base = localBase(host);
  if (!base) return { ok: false, reason: 'LayerCost only talks to printers on your own network. Use an address like 192.168.1.20 or printer.local.' };
  const headers: Record<string, string> = apiKey ? { 'X-Api-Key': apiKey } : {};
  let res;
  try { res = await fetcher(`${base}/server/history/list?limit=${limit}&order=desc`, { headers }); }
  catch { return { ok: false, reason: 'The printer did not answer. Check the address and that this phone is on the same network.' }; }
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
  if (mm === null || !diameterMm || !densityGcm3) return null;
  const r = diameterMm / 20; // cm radius
  return Math.PI * r * r * (mm / 10) * densityGcm3;
}
