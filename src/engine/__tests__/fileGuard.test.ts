import { describe, it, expect } from 'vitest';
import { sizeRefusal, backupSizeRefusal } from '../fileGuard';
describe('picker size guard', () => {
  it('refuses oversize before reading', () => {
    expect(sizeRefusal('big.gcode', 500 * 1048576, 'slice')).toMatch(/MB/);
    expect(sizeRefusal('big.stl', 500 * 1048576, 'stl')).toMatch(/MB/);
    expect(sizeRefusal('a.gcode', 0, 'slice')).toMatch(/empty/);
  });
  it('lets normal sizes through and refuses unknown or negative ones', () => {
    expect(sizeRefusal('a.gcode', 5 * 1048576, 'slice')).toBeNull();
    expect(sizeRefusal('a.3mf', undefined, 'slice')).toMatch(/could not tell/);
    expect(sizeRefusal('a.stl', null, 'stl')).toMatch(/could not tell/);
    expect(sizeRefusal('a.3mf', -5, 'slice')).toMatch(/could not tell/);
    expect(backupSizeRefusal(-1)).toMatch(/could not tell/);
  });
});
