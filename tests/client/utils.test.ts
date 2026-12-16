import { describe, it, expect } from 'vitest';
import { EXAMPLE_PROMPTS, formatIncidentTimestamp } from '../../src/lib/constants';
import { buildCursiveSignature } from '../../src/lib/cursiveStrokes';

describe('src/lib/constants', () => {
  it('exports non-empty example prompts', () => {
    expect(EXAMPLE_PROMPTS.length).toBeGreaterThan(0);
    for (const prompt of EXAMPLE_PROMPTS) {
      expect(prompt.trim().length).toBeGreaterThan(5);
    }
  });

  it('formats ISO timestamps and date-only strings', () => {
    expect(formatIncidentTimestamp('')).toBe('');

    const fullIso = formatIncidentTimestamp('2026-11-04T16:12:00.000Z');
    expect(fullIso).toContain('2026');
    expect(fullIso).toContain('·');

    const dateOnly = formatIncidentTimestamp('2026-11-04');
    expect(dateOnly).toBe('Nov 4, 2026');

    expect(formatIncidentTimestamp('invalid')).toBe('invalid');
  });
});

describe('src/lib/cursiveStrokes', () => {
  it('builds connected strokes and flourish for names', () => {
    const sig = buildCursiveSignature('Aarav');
    expect(sig.strokes.length).toBeGreaterThan(0);
    expect(sig.flourishD.startsWith('M ')).toBe(true);
    expect(sig.width).toBeGreaterThanOrEqual(155);
    expect(sig.height).toBe(100);
  });

  it('falls back to "You" for empty names and handles spaces & unknown chars', () => {
    const emptySig = buildCursiveSignature('');
    const youSig = buildCursiveSignature('You');
    expect(emptySig).toEqual(youSig);

    const multiWord = buildCursiveSignature('Maya Lin 99!');
    expect(multiWord.strokes.length).toBeGreaterThan(1);
    expect(multiWord.width).toBeGreaterThan(youSig.width);
  });

  it('emits dot strokes for dotted letters like i and j', () => {
    const sig = buildCursiveSignature('Jiji');
    expect(sig.strokes.some((s) => s.isDot)).toBe(true);
  });
});
