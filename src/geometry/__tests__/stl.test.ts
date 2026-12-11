import { describe, it, expect } from 'vitest';
import { parseStl, analyze } from '../stl';

// SYNTHETIC cube generated here, not a real model file.
function cubeAscii(s: number, z0 = 0): string {
  const v = (x: number, y: number, z: number) => `vertex ${x * s} ${y * s} ${z * s + z0}`;
  const q = (a: number[], b: number[], c: number[], d: number[]) =>
    `facet normal 0 0 0\nouter loop\n${v(a[0], a[1], a[2])}\n${v(b[0], b[1], b[2])}\n${v(c[0], c[1], c[2])}\nendloop\nendfacet\nfacet normal 0 0 0\nouter loop\n${v(a[0], a[1], a[2])}\n${v(c[0], c[1], c[2])}\n${v(d[0], d[1], d[2])}\nendloop\nendfacet\n`;
  return 'solid c\n' + [
    q([0,0,0],[0,1,0],[1,1,0],[1,0,0]), // bottom, normal down
    q([0,0,1],[1,0,1],[1,1,1],[0,1,1]), // top
    q([0,0,0],[1,0,0],[1,0,1],[0,0,1]),
    q([1,0,0],[1,1,0],[1,1,1],[1,0,1]),
    q([1,1,0],[0,1,0],[0,1,1],[1,1,1]),
    q([0,1,0],[0,0,0],[0,0,1],[0,1,1]),
  ].join('') + 'endsolid c\n';
}
const enc = (s: string) => new TextEncoder().encode(s);

describe('stl geometry', () => {
  it('measures a 20 mm cube', () => {
    const f = analyze(parseStl(enc(cubeAscii(20)))!);
    expect(f.triangleCount).toBe(12);
    expect(f.boundsMm.x).toBeCloseTo(20);
    expect(f.closed).toBe(true);
    expect(f.volumeMm3).toBeCloseTo(8000, 3);
  });
  it('does not count faces on the bed as overhangs', () => {
    expect(analyze(parseStl(enc(cubeAscii(20)))!).overhangShare).toBe(0);
  });
  it('counts a floating down face as an overhang', () => {
    // Raise a cube then add nothing: bottom face sits on the lowest z so still on bed. Use a mesh with one triangle high up facing down.
    const f = analyze({ tris: Float64Array.from([0,0,0, 1,0,0, 0,1,0,  0,0,5, 0,1,5, 1,0,5]) });
    expect(f.overhangShare).toBeGreaterThan(0.4);
    expect(f.closed).toBe(false);
    expect(f.volumeMm3).toBeNull();
  });
  it('reads binary STL', () => {
    const tri = [0,0,0, 1,0,0, 0,1,0];
    const b = new Uint8Array(84 + 50); const dv = new DataView(b.buffer);
    dv.setUint32(80, 1, true);
    tri.forEach((x, i) => dv.setFloat32(84 + 12 + i * 4, x, true));
    expect(parseStl(b)!.tris.length).toBe(9);
  });
  it('refuses junk', () => { expect(parseStl(enc('hello'))).toBeNull(); });
});
