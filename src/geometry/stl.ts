// STL reader and plain geometry facts. Pure arithmetic on triangles. Units are assumed millimeters,
// and the result says so. Nothing here estimates strength.

export interface Mesh { tris: Float64Array } // 9 numbers per triangle

export interface GeometryFacts {
  triangleCount: number;
  boundsMm: { x: number; y: number; z: number };
  volumeMm3: number | null; // null when the mesh is not closed
  closed: boolean;
  overhangShare: number; // share of surface area facing down steeper than the threshold
  overhangAngleDeg: number;
  footprintMm: [number, number];
  unitsNote: string;
  /** Plain warning when the mesh is open, empty or has non finite numbers. Null when nothing to say. */
  meshWarning: string | null;
}

export type FitResult = 'fits' | 'too_big' | 'unknown';
/** Footprint and height against a build volume in mm. Orientation is not changed, only turned flat on the plate. */
export function checkFit(bounds: { x: number; y: number; z: number }, volume: { x: number; y: number; z: number } | null): FitResult {
  if (!volume || !(volume.x > 0) || !(volume.y > 0) || !(volume.z > 0)) return 'unknown';
  const a = Math.max(bounds.x, bounds.y), b = Math.min(bounds.x, bounds.y);
  const va = Math.max(volume.x, volume.y), vb = Math.min(volume.x, volume.y);
  return a <= va && b <= vb && bounds.z <= volume.z ? 'fits' : 'too_big';
}

export function parseStl(buf: Uint8Array): Mesh | null {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (buf.byteLength >= 84) {
    const n = dv.getUint32(80, true);
    if (84 + n * 50 === buf.byteLength && n > 0) {
      const t = new Float64Array(n * 9);
      for (let i = 0; i < n; i++) {
        const o = 84 + i * 50 + 12;
        for (let k = 0; k < 9; k++) t[i * 9 + k] = dv.getFloat32(o + k * 4, true);
      }
      return allFinite(t) ? { tris: t } : null;
    }
  }
  const text = new TextDecoder().decode(buf);
  if (!/^\s*solid/i.test(text)) return null;
  const nums: number[] = [];
  const re = /vertex\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) nums.push(+m[1], +m[2], +m[3]);
  if (nums.length === 0 || nums.length % 9) return null;
  const arr = Float64Array.from(nums);
  return allFinite(arr) ? { tris: arr } : null;
}

function allFinite(a: Float64Array): boolean {
  for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false;
  return true;
}

export function analyze(mesh: Mesh, overhangAngleDeg = 45): GeometryFacts {
  const t = mesh.tris; const n = t.length / 9;
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let vol = 0, area = 0, down = 0;
  const edges = new Map<string, number>();
  const key = (i: number) => `${t[i].toFixed(4)},${t[i + 1].toFixed(4)},${t[i + 2].toFixed(4)}`;
  const cosLimit = -Math.cos((overhangAngleDeg * Math.PI) / 180);
  // First pass: the lowest point of the whole model, so triangle order never changes the answer.
  for (let i = 0; i < n; i++) {
    const o = i * 9;
    for (let k = 0; k < 3; k++) {
      const x = t[o + k * 3], y = t[o + k * 3 + 1], z = t[o + k * 3 + 2];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
  }
  for (let i = 0; i < n; i++) {
    const o = i * 9;
    const ax = t[o], ay = t[o + 1], az = t[o + 2], bx = t[o + 3], by = t[o + 4], bz = t[o + 5], cx = t[o + 6], cy = t[o + 7], cz = t[o + 8];
    vol += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz); const a = len / 2;
    area += a;
    if (len > 0 && nz / len < cosLimit && Math.max(az, bz, cz) > minZ + 1e-6) down += a; // faces lying on the bed are not overhangs
    for (let k = 0; k < 3; k++) {
      const p = key(o + k * 3), q = key(o + ((k + 1) % 3) * 3);
      const e = p < q ? `${p}|${q}` : `${q}|${p}`;
      edges.set(e, (edges.get(e) ?? 0) + 1);
    }
  }
  let closed = true;
  for (const c of edges.values()) if (c !== 2) { closed = false; break; }
  return {
    triangleCount: n,
    boundsMm: { x: maxX - minX, y: maxY - minY, z: maxZ - minZ },
    volumeMm3: closed ? Math.abs(vol) : null,
    closed,
    overhangShare: area > 0 ? down / area : 0,
    overhangAngleDeg,
    footprintMm: [maxX - minX, maxY - minY],
    meshWarning: closed ? null : 'This mesh has open or shared edges, so volume is not given and the overhang share is approximate.',
    unitsNote: 'Read as millimeters. STL files carry no units, so check the size matches what you expect.',
  };
}
