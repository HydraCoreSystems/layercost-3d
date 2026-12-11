import { describe, it, expect } from 'vitest';
import { localBase, readHistory, gramsFromMm, type Fetcher } from '../moonraker';

// SYNTHETIC reply shaped like the public Moonraker history API. A real host proof is still owed from the desk.
const reply = { result: { jobs: [
  { filename: 'gcodes/benchy.gcode', status: 'completed', start_time: 1765400000, print_duration: 3600.5, total_duration: 3700, filament_used: 4000.2 },
  { filename: 'x.gcode', status: 'cancelled' },
] } };
const ok = (b: any): Fetcher => async () => ({ ok: true, status: 200, json: async () => b });

describe('moonraker', () => {
  it('accepts only local hosts', () => {
    expect(localBase('192.168.1.20:7125')).toBe('http://192.168.1.20:7125');
    expect(localBase('http://voron.local/')).toBe('http://voron.local');
    expect(localBase('example.com')).toBeNull();
    expect(localBase('8.8.8.8')).toBeNull();
  });
  it('never fetches a non local host', async () => {
    let called = false;
    const r = await readHistory('evil.example.com', async () => { called = true; return { ok: true, status: 200, json: async () => ({}) }; });
    expect(r.ok).toBe(false); expect(called).toBe(false);
  });
  it('reads jobs and keeps missing fields null', async () => {
    const r = await readHistory('192.168.1.20', ok(reply));
    if (!r.ok) throw new Error('x');
    expect(r.jobs[0]).toMatchObject({ filename: 'benchy.gcode', printSeconds: 3600.5, filamentMm: 4000.2 });
    expect(r.jobs[1].printSeconds).toBeNull();
    expect(r.jobs[1].filamentMm).toBeNull();
  });
  it('sends the key only as a header to the local host', async () => {
    let seen: any;
    await readHistory('printer.local', async (u, i) => { seen = { u, i }; return { ok: true, status: 200, json: async () => reply }; }, 'KEY');
    expect(seen.u.includes('KEY')).toBe(false);
    expect(seen.i.headers['X-Api-Key']).toBe('KEY');
  });
  it('explains failures', async () => {
    expect((await readHistory('10.0.0.5', async () => { throw new Error('net'); }) as any).reason).toMatch(/did not answer/);
    expect((await readHistory('10.0.0.5', async () => ({ ok: false, status: 401, json: async () => ({}) })) as any).reason).toMatch(/API key/);
    expect((await readHistory('10.0.0.5', ok({ nope: 1 })) as any).reason).toMatch(/Moonraker/);
  });
  it('turns length into grams only with known diameter and density', () => {
    expect(gramsFromMm(1000, 1.75, 1.24)).toBeCloseTo(2.98, 1);
    expect(gramsFromMm(1000, null, 1.24)).toBeNull();
  });
});

describe('moonraker hardening', () => {
  it('rejects impossible addresses and ports', () => {
    expect(localBase('192.168.999.1')).toBeNull();
    expect(localBase('192.168.1.20:99999')).toBeNull();
    expect(localBase('10.0.0.5:7125')).toBe('http://10.0.0.5:7125');
  });
  it('gives up on a printer that never answers', async () => {
    const never: Fetcher = () => new Promise(() => {});
    const r = await Promise.race([readHistory('192.168.1.20:7125', never), new Promise<'hung'>((res) => setTimeout(() => res('hung'), 12000))]);
    expect(r).not.toBe('hung');
  }, 15000);
  it('needs a positive density and diameter', () => {
    expect(gramsFromMm(1000, 1.75, 0)).toBeNull();
    expect(gramsFromMm(1000, -1, 1.24)).toBeNull();
  });
});
