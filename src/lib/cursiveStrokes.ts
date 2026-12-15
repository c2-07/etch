// Single-stroke calligraphic cursive font engine for live nib-tracked ink writing.
// Coordinate system: cap/ascender y=14, x-height top y=40, baseline y=64, descender y=86.
// Lowercase glyphs enter and exit near y=56 so consecutive letters connect fluidly.

export interface CursiveStroke {
  d: string;
  /** Optional tiny dot rendered as a quick dab (e.g. i, j, .) */
  isDot?: boolean;
  /** Pause before starting this stroke (ms) — e.g. lifting pen to cross t or start next word */
  liftMs?: number;
}

interface GlyphDef {
  advance: number;
  /** Array of relative SVG path strings in glyph-local coordinates (0..advance, 0..95) */
  paths: { d: string; isDot?: boolean }[];
}

const GLYPHS: Record<string, GlyphDef> = {
  // ---- LOWERCASE ----
  a: {
    advance: 30,
    paths: [
      {
        d: 'M 22 44 C 18 37, 7 39, 5 52 C 3 63, 12 67, 19 59 C 22 55, 24 48, 25 42 C 23 52, 22 61, 25 64 C 27 65, 29 61, 31 56',
      },
    ],
  },
  b: {
    advance: 28,
    paths: [
      {
        d: 'M 2 56 C 11 43, 21 24, 18 14 C 15 10, 10 20, 9 42 C 8 56, 10 65, 17 64 C 24 63, 28 53, 24 46 C 21 42, 16 46, 18 52 C 20 56, 25 57, 29 55',
      },
    ],
  },
  c: {
    advance: 24,
    paths: [
      {
        d: 'M 22 44 C 17 37, 6 41, 5 53 C 4 64, 15 67, 25 56',
      },
    ],
  },
  d: {
    advance: 31,
    paths: [
      {
        d: 'M 22 44 C 17 37, 6 40, 5 52 C 4 64, 13 67, 20 57 C 24 47, 28 24, 30 14 C 27 26, 23 50, 24 62 C 25 66, 28 63, 32 56',
      },
    ],
  },
  e: {
    advance: 24,
    paths: [
      {
        d: 'M 1 56 C 9 54, 19 48, 19 43 C 19 39, 12 39, 8 46 C 4 53, 6 64, 15 64 C 20 64, 23 60, 25 56',
      },
    ],
  },
  f: {
    advance: 24,
    paths: [
      {
        d: 'M 2 56 C 10 42, 22 22, 20 14 C 18 10, 13 18, 12 40 C 11 62, 10 82, 6 86 C 3 88, 2 80, 8 71 C 13 64, 19 59, 25 55',
      },
    ],
  },
  g: {
    advance: 30,
    paths: [
      {
        d: 'M 23 44 C 18 37, 7 40, 5 52 C 4 62, 13 65, 20 57 C 23 52, 25 46, 26 42 C 24 55, 21 76, 14 85 C 9 90, 4 85, 9 76 C 14 68, 23 61, 31 56',
      },
    ],
  },
  h: {
    advance: 30,
    paths: [
      {
        d: 'M 1 56 C 9 44, 19 24, 16 14 C 13 10, 9 20, 8 42 L 6 64 C 9 54, 15 43, 21 43 C 25 43, 23 55, 23 62 C 24 65, 28 62, 31 56',
      },
    ],
  },
  i: {
    advance: 16,
    paths: [
      {
        d: 'M 1 56 C 5 51, 8 46, 10 41 C 8 50, 7 59, 9 63 C 11 65, 14 61, 17 56',
      },
      { d: 'M 11 30 L 12 31', isDot: true },
    ],
  },
  j: {
    advance: 18,
    paths: [
      {
        d: 'M 2 56 C 7 50, 11 45, 13 41 C 11 55, 9 75, 5 85 C 2 90, -2 84, 3 76 C 7 69, 13 62, 19 56',
      },
      { d: 'M 14 30 L 15 31', isDot: true },
    ],
  },
  k: {
    advance: 28,
    paths: [
      {
        d: 'M 1 56 C 9 43, 19 23, 16 14 C 13 10, 9 20, 8 42 L 6 64 C 9 54, 18 42, 22 44 C 24 46, 16 53, 12 54 C 17 56, 21 63, 25 64 C 27 64, 28 60, 30 56',
      },
    ],
  },
  l: {
    advance: 18,
    paths: [
      {
        d: 'M 1 56 C 9 43, 17 24, 15 14 C 13 10, 8 20, 7 42 C 6 56, 8 64, 13 64 C 16 64, 18 60, 19 56',
      },
    ],
  },
  m: {
    advance: 42,
    paths: [
      {
        d: 'M 1 56 C 4 49, 8 42, 11 42 C 14 42, 12 54, 11 63 C 14 53, 19 42, 24 42 C 27 42, 25 54, 24 63 C 27 53, 32 42, 36 42 C 39 42, 37 55, 37 62 C 38 65, 41 61, 43 56',
      },
    ],
  },
  n: {
    advance: 30,
    paths: [
      {
        d: 'M 1 56 C 5 49, 9 42, 12 42 C 15 42, 13 54, 12 63 C 15 53, 20 42, 25 42 C 28 42, 26 55, 26 62 C 27 65, 29 61, 31 56',
      },
    ],
  },
  o: {
    advance: 26,
    paths: [
      {
        d: 'M 20 44 C 15 38, 6 42, 5 53 C 4 63, 14 66, 20 59 C 24 54, 24 46, 19 44 C 17 47, 21 53, 27 54',
      },
    ],
  },
  p: {
    advance: 28,
    paths: [
      {
        d: 'M 1 56 C 6 49, 10 43, 12 40 L 6 84 C 8 69, 11 50, 16 44 C 21 39, 27 44, 25 54 C 23 62, 15 65, 11 61 C 16 64, 23 62, 29 56',
      },
    ],
  },
  q: {
    advance: 30,
    paths: [
      {
        d: 'M 22 44 C 17 37, 6 41, 5 53 C 4 63, 13 65, 20 57 C 23 51, 25 45, 26 42 L 19 85 C 19 79, 25 66, 31 56',
      },
    ],
  },
  r: {
    advance: 24,
    paths: [
      {
        d: 'M 1 56 C 6 49, 10 43, 12 40 C 13 43, 17 44, 21 43 C 18 50, 17 59, 19 63 C 21 65, 23 61, 25 56',
      },
    ],
  },
  s: {
    advance: 23,
    paths: [
      {
        d: 'M 1 56 C 7 50, 13 43, 15 40 C 17 46, 22 52, 20 59 C 18 65, 10 66, 7 62 C 11 64, 18 62, 24 56',
      },
    ],
  },
  t: {
    advance: 21,
    paths: [
      {
        d: 'M 1 56 C 7 46, 13 30, 16 18 C 13 33, 10 52, 12 62 C 13 65, 18 62, 22 56',
      },
      { d: 'M 6 35 C 12 34, 18 33, 23 32' },
    ],
  },
  u: {
    advance: 29,
    paths: [
      {
        d: 'M 1 56 C 5 50, 8 45, 10 41 C 8 51, 7 62, 12 64 C 17 65, 22 55, 25 42 C 23 52, 22 61, 25 64 C 27 65, 29 61, 30 56',
      },
    ],
  },
  v: {
    advance: 27,
    paths: [
      {
        d: 'M 1 56 C 5 49, 8 43, 11 42 C 12 49, 12 61, 15 64 C 19 65, 24 54, 26 43 C 25 49, 26 53, 29 53',
      },
    ],
  },
  w: {
    advance: 38,
    paths: [
      {
        d: 'M 1 56 C 5 49, 8 44, 10 42 C 9 52, 9 62, 13 64 C 17 65, 21 55, 23 44 C 22 53, 22 62, 26 64 C 30 65, 34 55, 36 43 C 35 49, 36 53, 39 53',
      },
    ],
  },
  x: {
    advance: 26,
    paths: [
      {
        d: 'M 2 45 C 8 42, 14 54, 20 63 C 22 65, 24 61, 27 56',
      },
      { d: 'M 22 42 C 16 50, 10 58, 4 64' },
    ],
  },
  y: {
    advance: 29,
    paths: [
      {
        d: 'M 1 56 C 5 49, 8 44, 10 42 C 9 52, 9 62, 14 64 C 19 65, 23 55, 26 42 C 24 56, 20 77, 13 86 C 9 90, 4 85, 9 76 C 14 68, 22 62, 30 56',
      },
    ],
  },
  z: {
    advance: 26,
    paths: [
      {
        d: 'M 2 48 C 8 42, 17 41, 21 43 C 16 50, 10 57, 7 62 C 13 60, 21 63, 18 76 C 15 85, 8 88, 7 82 C 7 75, 16 65, 27 56',
      },
    ],
  },

  // ---- UPPERCASE ----
  A: {
    advance: 40,
    paths: [
      {
        d: 'M 2 64 C 12 48, 22 26, 29 13 C 30 28, 30 48, 34 62 C 36 65, 38 61, 41 56',
      },
      { d: 'M 8 49 C 18 46, 29 44, 38 43' },
    ],
  },
  B: {
    advance: 36,
    paths: [
      {
        d: 'M 12 16 L 6 64 M 4 22 C 14 13, 30 13, 31 24 C 32 33, 21 38, 12 39 C 24 39, 34 45, 32 56 C 30 65, 16 66, 7 62',
      },
    ],
  },
  C: {
    advance: 34,
    paths: [
      {
        d: 'M 32 23 C 28 13, 14 14, 7 29 C 1 43, 4 63, 19 64 C 26 64, 31 60, 35 56',
      },
    ],
  },
  D: {
    advance: 38,
    paths: [
      {
        d: 'M 14 16 C 12 32, 9 50, 6 64 C 19 65, 34 55, 35 36 C 36 20, 24 12, 8 18',
      },
    ],
  },
  E: {
    advance: 32,
    paths: [
      {
        d: 'M 30 21 C 25 13, 11 15, 9 27 C 8 34, 15 39, 23 38 C 12 40, 4 49, 6 58 C 8 66, 22 65, 33 56',
      },
    ],
  },
  F: {
    advance: 32,
    paths: [
      {
        d: 'M 6 20 C 16 15, 27 14, 34 15 M 20 17 C 16 33, 12 52, 8 64',
      },
      { d: 'M 10 41 C 17 40, 24 39, 29 39' },
    ],
  },
  G: {
    advance: 38,
    paths: [
      {
        d: 'M 33 22 C 28 12, 13 14, 6 30 C 1 44, 5 63, 19 64 C 28 64, 33 55, 33 45 C 28 45, 22 46, 18 47 M 33 48 C 31 58, 32 64, 39 56',
      },
    ],
  },
  H: {
    advance: 40,
    paths: [
      { d: 'M 14 15 C 11 32, 8 49, 5 64' },
      { d: 'M 33 15 C 30 32, 27 49, 26 63 C 29 65, 35 61, 40 56' },
      { d: 'M 8 41 C 17 40, 26 39, 34 38' },
    ],
  },
  I: {
    advance: 26,
    paths: [
      {
        d: 'M 6 20 C 14 15, 22 14, 25 17 C 21 31, 16 49, 11 63 C 6 65, 2 62, 6 59 C 12 63, 19 62, 26 56',
      },
    ],
  },
  J: {
    advance: 30,
    paths: [
      {
        d: 'M 10 19 C 17 15, 25 14, 28 16 C 24 34, 19 62, 13 78 C 9 86, 2 84, 5 76 C 9 69, 19 62, 30 56',
      },
    ],
  },
  K: {
    advance: 36,
    paths: [
      { d: 'M 14 15 C 11 32, 8 49, 5 64' },
      {
        d: 'M 33 16 C 25 27, 17 36, 10 42 C 18 46, 24 57, 30 63 C 33 65, 35 61, 37 56',
      },
    ],
  },
  L: {
    advance: 32,
    paths: [
      {
        d: 'M 20 15 C 16 32, 10 51, 5 63 C 12 59, 22 65, 33 56',
      },
    ],
  },
  M: {
    advance: 48,
    paths: [
      {
        d: 'M 3 64 C 9 47, 14 28, 19 14 C 20 29, 20 45, 21 56 C 27 42, 33 26, 39 14 C 39 30, 38 49, 41 62 C 43 65, 46 61, 49 56',
      },
    ],
  },
  N: {
    advance: 40,
    paths: [
      {
        d: 'M 4 64 C 9 47, 14 28, 18 14 C 22 31, 25 48, 28 63 C 32 47, 36 29, 40 15',
      },
    ],
  },
  O: {
    advance: 36,
    paths: [
      {
        d: 'M 25 15 C 13 14, 3 29, 4 47 C 5 62, 17 67, 27 57 C 35 48, 36 28, 28 18 C 24 14, 19 18, 23 24',
      },
    ],
  },
  P: {
    advance: 34,
    paths: [
      {
        d: 'M 14 16 C 11 32, 8 49, 5 64 M 5 22 C 16 12, 33 14, 33 28 C 33 40, 21 45, 11 43',
      },
    ],
  },
  Q: {
    advance: 38,
    paths: [
      {
        d: 'M 25 15 C 13 14, 3 29, 4 47 C 5 62, 17 67, 27 57 C 35 48, 36 28, 28 18',
      },
      { d: 'M 20 53 C 25 58, 31 64, 38 61' },
    ],
  },
  R: {
    advance: 36,
    paths: [
      {
        d: 'M 14 16 C 11 32, 8 49, 5 64 M 5 22 C 16 12, 32 14, 32 27 C 32 37, 21 42, 12 42 C 20 45, 25 56, 30 63 C 33 65, 35 61, 37 56',
      },
    ],
  },
  S: {
    advance: 34,
    paths: [
      {
        d: 'M 30 22 C 28 13, 15 13, 11 23 C 8 33, 27 40, 28 52 C 29 63, 15 67, 6 61 C 10 64, 24 64, 34 56',
      },
    ],
  },
  T: {
    advance: 34,
    paths: [
      { d: 'M 4 19 C 14 14, 26 14, 35 16' },
      { d: 'M 21 17 C 17 34, 13 52, 9 64' },
    ],
  },
  U: {
    advance: 38,
    paths: [
      {
        d: 'M 12 16 C 9 35, 7 58, 16 63 C 24 66, 31 46, 35 17 C 32 35, 31 52, 33 62 C 35 65, 37 61, 39 56',
      },
    ],
  },
  V: {
    advance: 36,
    paths: [
      {
        d: 'M 9 16 C 12 34, 15 53, 19 64 C 25 49, 31 31, 36 15',
      },
    ],
  },
  W: {
    advance: 48,
    paths: [
      {
        d: 'M 6 16 C 9 35, 12 53, 15 64 C 20 49, 24 34, 27 22 C 29 36, 31 52, 34 64 C 39 48, 44 31, 48 15',
      },
    ],
  },
  X: {
    advance: 34,
    paths: [
      { d: 'M 8 17 C 16 33, 24 49, 32 63' },
      { d: 'M 32 16 C 23 33, 14 49, 5 64' },
    ],
  },
  Y: {
    advance: 36,
    paths: [
      {
        d: 'M 9 17 C 11 33, 14 44, 20 44 C 26 44, 31 31, 34 16 C 30 38, 25 68, 17 84 C 13 90, 7 85, 12 76 C 17 68, 26 62, 36 56',
      },
    ],
  },
  Z: {
    advance: 34,
    paths: [
      {
        d: 'M 7 20 C 16 15, 26 15, 32 17 C 24 33, 14 49, 6 63 C 14 60, 24 62, 34 56',
      },
    ],
  },
  '.': {
    advance: 12,
    paths: [{ d: 'M 5 62 L 6 63', isDot: true }],
  },
  '-': {
    advance: 20,
    paths: [{ d: 'M 4 50 C 9 49, 13 49, 17 49' }],
  },
};

function offsetPathX(d: string, dx: number): string {
  // Tokenize SVG path commands and numbers, shifting every X coordinate by dx
  const tokens = d.match(/[a-zA-Z]|-?\d*\.?\d+/g);
  if (!tokens) return d;

  const out: string[] = [];
  let cmd = '';
  let coordIdx = 0;

  for (const tok of tokens) {
    if (/^[a-zA-Z]$/.test(tok)) {
      cmd = tok;
      coordIdx = 0;
      out.push(tok);
      continue;
    }

    const num = parseFloat(tok);
    const isAbsolute = cmd === cmd.toUpperCase();

    if (isAbsolute && (cmd === 'M' || cmd === 'L' || cmd === 'C' || cmd === 'Q' || cmd === 'S' || cmd === 'T')) {
      const shifted = coordIdx % 2 === 0 ? num + dx : num;
      out.push(Number(shifted.toFixed(1)).toString());
    } else if (isAbsolute && cmd === 'H') {
      out.push(Number((num + dx).toFixed(1)).toString());
    } else {
      out.push(tok);
    }
    coordIdx++;
  }

  return out.join(' ');
}

export interface BuiltSignature {
  strokes: CursiveStroke[];
  flourishD: string;
  width: number;
  height: number;
}

export function buildCursiveSignature(rawName: string): BuiltSignature {
  const name = (rawName || 'You').trim();
  const strokes: CursiveStroke[] = [];
  let cursorX = 14;
  let afterSpace = false;

  for (let i = 0; i < name.length; i++) {
    const ch = name[i];
    if (ch === ' ') {
      cursorX += 20;
      afterSpace = true;
      continue;
    }

    const glyph = GLYPHS[ch] || GLYPHS[ch.toLowerCase()];
    if (!glyph) {
      cursorX += 14;
      continue;
    }

    glyph.paths.forEach((p, pIdx) => {
      strokes.push({
        d: offsetPathX(p.d, cursorX),
        isDot: p.isDot,
        liftMs: pIdx > 0 ? 70 : afterSpace ? 90 : i === 0 ? 0 : 18,
      });
    });

    cursorX += glyph.advance;
    afterSpace = false;
  }

  const totalWidth = Math.max(140, cursorX + 18);
  // Graceful calligraphic underline sweep from left to right
  const flourishD = `M 12 78 C ${Math.round(totalWidth * 0.34)} 83, ${Math.round(
    totalWidth * 0.72
  )} 71, ${totalWidth - 10} 75`;

  return {
    strokes,
    flourishD,
    width: totalWidth,
    height: 98,
  };
}
