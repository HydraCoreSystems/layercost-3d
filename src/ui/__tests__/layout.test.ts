import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
const root = join(__dirname, '..', '..', '..');
const layout = readFileSync(join(root, 'app/(tabs)/_layout.tsx'), 'utf8');

describe('words stay inside their space', () => {
  it('tab names are short enough to fit five tabs at a Pixel width', () => {
    const titles = [...layout.matchAll(/^\s+title: '([^']+)',/gm)].map((m) => m[1]);
    expect(titles.length).toBeGreaterThanOrEqual(5);
    for (const t of titles) expect(t.length).toBeLessThanOrEqual(10);
  });
  it('tab labels do not scale with system text', () => { expect(layout).toContain('tabBarAllowFontScaling: false'); });
  it('theme choices stack in the setup card instead of a fixed row', () => {
    const step3 = layout.slice(layout.indexOf('wizStep === 3 &&'));
    expect(step3.slice(0, 900)).not.toMatch(/flexDirection: 'row'/);
  });
  it('the setup card scrolls its body and keeps its header and buttons fixed', () => {
    expect(layout).toContain("maxHeight: '94%'");
    expect(layout).toMatch(/<ScrollView style=\{\{ flexShrink: 1 \}\}/);
  });
  it('large system text is capped for every Text and TextInput', () => {
    const d = readFileSync(join(root, 'src/ui/textDefaults.ts'), 'utf8');
    expect(d).toMatch(/MAX_FONT_SCALE = 1\.3/);
    expect(readFileSync(join(root, 'app/_layout.tsx'), 'utf8')).toContain("textDefaults");
  });
  it('the picker has no fixed pixel widths', () => {
    const p = readFileSync(join(root, 'src/ui/PrinterPicker.tsx'), 'utf8');
    expect(p).not.toMatch(/\bwidth: \d/);
  });
});
