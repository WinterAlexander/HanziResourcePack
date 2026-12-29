import { describe, expect, it } from 'vitest';

import { FONT_CHOICES, fontName, isFontChoice, resolveFont } from './font';

describe('font selection', () => {
  it('offers the current, classic, serif, and handwritten styles for every script', () => {
    for (const script of ['simplified', 'traditional', 'japanese'] as const) {
      expect(FONT_CHOICES[script].map((option) => option.value)).toEqual([
        'sans',
        'classic',
        'serif',
        'handwriting',
      ]);
    }
    expect(isFontChoice('sans')).toBe(true);
    expect(isFontChoice('unknown')).toBe(false);
  });

  it('uses region-specific Noto Sans fonts for each language', () => {
    const simplified = resolveFont('simplified', 'sans').family;
    const traditional = resolveFont('traditional', 'sans').family;
    const japanese = resolveFont('japanese', 'sans').family;
    expect(simplified).toContain('"Noto Sans SC Variable"');
    expect(simplified).not.toContain('"Noto Sans TC Variable"');
    expect(simplified).not.toContain('"Noto Sans JP Variable"');
    expect(traditional).toContain('"Noto Sans TC Variable"');
    expect(traditional).not.toContain('"Noto Sans SC Variable"');
    expect(traditional).not.toContain('"Noto Sans JP Variable"');
    expect(japanese).toContain('"Noto Sans JP Variable"');
    expect(japanese).not.toContain('"Noto Sans SC Variable"');
    expect(japanese).not.toContain('"Noto Sans TC Variable"');
  });

  it('uses region-specific serif and handwritten fonts', () => {
    expect(resolveFont('simplified', 'serif').family).toContain('"Noto Serif SC Variable"');
    expect(resolveFont('traditional', 'serif').family).toContain('"Noto Serif TC Variable"');
    expect(resolveFont('japanese', 'serif').family).toContain('"Noto Serif JP Variable"');
    expect(resolveFont('simplified', 'handwriting').family).toContain('"LXGW WenKai"');
    expect(resolveFont('traditional', 'handwriting').family).toContain('"Iansui"');
    expect(resolveFont('japanese', 'handwriting').family).toContain('"Klee One"');
    expect(resolveFont('simplified', 'handwriting').hanziWeight).toBe(500);
    expect(resolveFont('traditional', 'handwriting').hanziWeight).toBe(400);
    expect(resolveFont('japanese', 'handwriting').hanziWeight).toBe(600);
    expect(fontName('simplified', 'sans')).toBe('Noto Sans SC');
    expect(fontName('traditional', 'handwriting')).toBe('Iansui');
    expect(fontName('japanese', 'handwriting')).toBe('Klee One');
  });

  it('keeps the classic Arial style with region-correct CJK fallback', () => {
    const simplified = resolveFont('simplified', 'classic');
    const traditional = resolveFont('traditional', 'classic');
    expect(simplified.family).toContain('"Arial"');
    expect(simplified.family).toContain('"Arimo Variable"');
    expect(simplified.family).toContain('"Noto Sans SC Variable"');
    expect(simplified.family).not.toContain('"Noto Sans TC Variable"');
    expect(traditional.family).toContain('"Noto Sans TC Variable"');
    expect(traditional.family).not.toContain('"Noto Sans SC Variable"');
    expect(simplified.loads).toContainEqual({
      family: 'Arimo Variable',
      weights: [700, 400],
    });
    expect(simplified.loads).toContainEqual({
      family: 'Noto Sans SC Variable',
      weights: [700, 400],
    });
  });
});
