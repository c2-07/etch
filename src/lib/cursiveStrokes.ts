// Flowing Spencerian / copperplate single-stroke cursive calligraphy engine.
// Coordinate system before italic slant:
//   cap/ascender y=14, x-height top y=41, baseline y=64, descender y=88.
// Every connected lowercase glyph enters at (0, 56) and exits at (advance, 56)
// so consecutive letters merge into one unbroken ribbon of ink!

export interface CursiveStroke {
  d: string;
  isDot?: boolean;
  liftMs?: number;
}

interface GlyphPath {
  d: string;
  /** True if this stroke starts at (0, 56) and can seamlessly continue the previous stroke */
  connectsIn?: boolean;
  /** True if this stroke ends at (advance, 56) so the next letter can attach without lifting */
  connectsOut?: boolean;
  isDot?: boolean;
}

interface GlyphDef {
  advance: number;
  paths: GlyphPath[];
}

const SLANT_FACTOR = 0.28; // ~16° authentic cursive forward lean
const BASELINE_Y = 64;

const GLYPHS: Record<string, GlyphDef> = {
  // ---- FLOWING CONNECTED LOWERCASE (entry 0,56 -> exit advance,56) ----
  a: {
    advance: 28,
    paths: [
      {
        connectsIn: true,
        connectsOut: true,
        d: 'M 0 56 C 5 49, 13 39, 20 43 C 14 38, 5 44, 5 55 C 5 64, 14 66, 20 55 C 22 50, 23 45, 24 42 C 22 52, 20 62, 23 64 C 25 65, 27 60, 28 56',
      },
    ],
  },
  b: {
    advance: 26,
    paths: [
      {
        connectsIn: true,
        connectsOut: true,
        d: 'M 0 56 C 7 44, 18 22, 16 14 C 14 9, 8 18, 7 40 C 6 56, 8 65, 15 64 C 22 63, 25 53, 22 47 C 19 43, 15 47, 17 53 C 19 57, 23 57, 26 56',
      },
    ],
  },
  c: {
    advance: 23,
    paths: [
      {
        connectsIn: true,
        connectsOut: true,
        d: 'M 0 56 C 6 48, 13 39, 19 44 C 14 38, 5 44, 5 55 C 5 64, 15 66, 23 56',
      },
    ],
  },
  d: {
    advance: 29,
    paths: [
      {
        connectsIn: true,
        connectsOut: true,
        d: 'M 0 56 C 6 48, 13 39, 20 43 C 14 38, 5 44, 5 55 C 5 64, 14 66, 20 55 C 23 45, 27 22, 27 14 C 25 25, 21 51, 23 62 C 24 66, 27 61, 29 56',
      },
    ],
  },
  e: {
    advance: 22,
    paths: [
      {
        connectsIn: true,
        connectsOut: true,
        d: 'M 0 56 C 7 53, 16 47, 16 42 C 16 38, 10 39, 6 47 C 3 54, 5 64, 14 64 C 18 64, 20 60, 22 56',
      },
    ],
  },
  f: {
    advance: 23,
    paths: [
      {
        connectsIn: true,
        connectsOut: true,
        d: 'M 0 56 C 7 43, 19 20, 17 13 C 15 9, 10 17, 10 40 C 10 62, 10 82, 5 87 C 2 89, 1 80, 7 70 C 12 63, 18 59, 23 56',
      },
    ],
  },
  g: {
    advance: 28,
    paths: [
      {
        connectsIn: true,
        connectsOut: true,
        d: 'M 0 56 C 5 49, 13 39, 20 43 C 14 38, 5 44, 5 55 C 5 63, 14 65, 20 55 C 22 49, 23 45, 24 42 C 22 56, 20 77, 13 86 C 8 91, 3 85, 8 75 C 13 67, 21 61, 28 56',
      },
    ],
  },
  h: {
    advance: 28,
    paths: [
      {
        connectsIn: true,
        connectsOut: true,
        d: 'M 0 56 C 7 43, 17 21, 15 13 C 12 9, 8 18, 7 42 L 6 64 C 9 53, 14 42, 20 42 C 24 42, 21 55, 22 62 C 23 65, 26 61, 28 56',
      },
    ],
  },
  i: {
    advance: 15,
    paths: [
      {
        connectsIn: true,
        connectsOut: true,
        d: 'M 0 56 C 4 51, 7 45, 9 41 C 7 50, 6 60, 9 63 C 11 65, 13 60, 15 56',
      },
      { d: 'M 10 29 L 11 30', isDot: true },
    ],
  },
  j: {
    advance: 17,
    paths: [
      {
        connectsIn: true,
        connectsOut: true,
        d: 'M 0 56 C 5 50, 9 45, 11 41 C 10 56, 9 76, 4 86 C 1 91, -3 84, 2 75 C 6 68, 12 61, 17 56',
      },
      { d: 'M 12 29 L 13 30', isDot: true },
    ],
  },
  k: {
    advance: 26,
    paths: [
      {
        connectsIn: true,
        connectsOut: true,
        d: 'M 0 56 C 7 43, 17 21, 15 13 C 12 9, 8 18, 7 42 L 6 64 C 9 53, 17 41, 21 44 C 23 46, 15 52, 11 54 C 16 56, 19 63, 22 64 C 24 64, 25 60, 26 56',
      },
    ],
  },
  l: {
    advance: 17,
    paths: [
      {
        connectsIn: true,
        connectsOut: true,
        d: 'M 0 56 C 7 43, 16 21, 14 13 C 12 9, 7 18, 6 42 C 5 56, 7 64, 12 64 C 15 64, 16 60, 17 56',
      },
    ],
  },
  m: {
    advance: 39,
    paths: [
      {
        connectsIn: true,
        connectsOut: true,
        d: 'M 0 56 C 3 48, 7 41, 10 41 C 13 41, 10 54, 10 63 C 13 52, 17 41, 22 41 C 25 41, 22 54, 22 63 C 25 52, 29 41, 33 41 C 36 41, 33 55, 34 62 C 35 65, 37 60, 39 56',
      },
    ],
  },
  n: {
    advance: 28,
    paths: [
      {
        connectsIn: true,
        connectsOut: true,
        d: 'M 0 56 C 4 48, 8 41, 11 41 C 14 41, 11 54, 11 63 C 14 52, 18 41, 23 41 C 26 41, 23 55, 24 62 C 25 65, 27 60, 28 56',
      },
    ],
  },
  o: {
    advance: 25,
    paths: [
      {
        connectsIn: true,
        connectsOut: true,
        d: 'M 0 56 C 5 48, 12 40, 18 43 C 13 38, 5 44, 5 55 C 5 64, 14 66, 19 58 C 23 52, 22 45, 17 44 C 15 48, 19 55, 25 56',
      },
    ],
  },
  p: {
    advance: 27,
    paths: [
      {
        connectsIn: true,
        connectsOut: true,
        d: 'M 0 56 C 4 49, 8 43, 10 39 L 6 85 C 8 68, 10 49, 15 43 C 20 38, 25 44, 23 54 C 21 62, 14 65, 10 60 C 15 64, 22 62, 27 56',
      },
    ],
  },
  q: {
    advance: 28,
    paths: [
      {
        connectsIn: true,
        connectsOut: true,
        d: 'M 0 56 C 5 48, 13 39, 20 43 C 14 38, 5 44, 5 55 C 5 64, 14 65, 20 55 C 22 49, 23 45, 24 42 L 19 86 C 19 78, 24 66, 28 56',
      },
    ],
  },
  r: {
    advance: 22,
    paths: [
      {
        connectsIn: true,
        connectsOut: true,
        // Authentic looped cursive 'r' with delicate shoulder dip
        d: 'M 0 56 C 5 48, 10 40, 11 38 C 9 43, 14 45, 18 42 C 15 51, 14 61, 17 64 C 19 65, 21 60, 22 56',
      },
    ],
  },
  s: {
    advance: 22,
    paths: [
      {
        connectsIn: true,
        connectsOut: true,
        d: 'M 0 56 C 6 49, 12 42, 14 39 C 16 45, 20 52, 18 59 C 16 65, 9 66, 6 61 C 10 64, 17 62, 22 56',
      },
    ],
  },
  t: {
    advance: 20,
    paths: [
      {
        connectsIn: true,
        connectsOut: true,
        d: 'M 0 56 C 6 45, 12 28, 14 16 C 12 32, 9 53, 12 63 C 14 65, 17 61, 20 56',
      },
      { d: 'M 4 33 C 11 31, 17 30, 23 29' },
    ],
  },
  u: {
    advance: 27,
    paths: [
      {
        connectsIn: true,
        connectsOut: true,
        d: 'M 0 56 C 4 50, 7 44, 9 41 C 7 51, 6 62, 11 64 C 16 65, 20 55, 23 42 C 21 52, 20 61, 23 64 C 25 65, 26 60, 27 56',
      },
    ],
  },
  v: {
    advance: 25,
    paths: [
      {
        connectsIn: true,
        connectsOut: true,
        // Graceful cursive 'v' with curved cradle and delicate exit hook
        d: 'M 0 56 C 4 47, 7 41, 10 41 C 12 48, 10 61, 14 64 C 18 66, 22 54, 24 42 C 21 48, 22 55, 25 56',
      },
    ],
  },
  w: {
    advance: 36,
    paths: [
      {
        connectsIn: true,
        connectsOut: true,
        d: 'M 0 56 C 4 47, 7 41, 9 41 C 9 52, 8 62, 12 64 C 16 65, 19 54, 21 42 C 21 52, 20 62, 24 64 C 28 65, 32 54, 34 42 C 32 49, 33 55, 36 56',
      },
    ],
  },
  x: {
    advance: 24,
    paths: [
      {
        connectsIn: true,
        connectsOut: true,
        d: 'M 0 56 C 4 46, 9 41, 12 45 C 15 51, 18 62, 21 64 C 22 64, 23 60, 24 56',
      },
      { d: 'M 20 41 C 14 49, 8 58, 3 64' },
    ],
  },
  y: {
    advance: 27,
    paths: [
      {
        connectsIn: true,
        connectsOut: true,
        d: 'M 0 56 C 4 48, 7 42, 9 41 C 8 51, 8 62, 13 64 C 18 65, 21 55, 24 42 C 22 57, 19 77, 12 87 C 8 91, 3 85, 8 75 C 13 67, 20 61, 27 56',
      },
    ],
  },
  z: {
    advance: 24,
    paths: [
      {
        connectsIn: true,
        connectsOut: true,
        d: 'M 0 56 C 5 46, 13 40, 18 42 C 14 49, 9 56, 6 61 C 12 59, 19 63, 16 77 C 13 86, 6 89, 5 82 C 5 74, 14 64, 24 56',
      },
    ],
  },

  // ---- CALLIGRAPHIC FLOURISHED CAPITALS ----
  A: {
    advance: 38,
    paths: [
      {
        connectsOut: true,
        // Sweeping cursive capital A with low entrance curl & curved apex
        d: 'M -2 57 C -2 65, 6 66, 11 57 C 17 44, 22 25, 25 13 C 26 27, 27 48, 31 62 C 33 66, 36 61, 38 56',
      },
      { d: 'M 6 47 C 15 44, 26 42, 36 41' },
    ],
  },
  B: {
    advance: 34,
    paths: [
      {
        d: 'M 8 19 C 10 34, 8 51, 5 64',
      },
      {
        connectsOut: true,
        d: 'M 1 25 C 10 11, 28 11, 29 24 C 30 34, 19 39, 10 40 C 22 40, 31 46, 29 57 C 27 66, 13 66, 6 61 C 15 65, 26 63, 34 56',
      },
    ],
  },
  C: {
    advance: 32,
    paths: [
      {
        connectsOut: true,
        d: 'M 29 24 C 27 12, 13 12, 6 28 C 0 43, 3 63, 18 64 C 24 64, 29 60, 32 56',
      },
    ],
  },
  D: {
    advance: 36,
    paths: [
      {
        d: 'M 14 15 C 12 32, 9 51, 5 64 C 19 66, 33 55, 33 35 C 33 18, 20 11, 4 21 C 0 24, 2 29, 7 28',
      },
    ],
  },
  E: {
    advance: 30,
    paths: [
      {
        connectsOut: true,
        d: 'M 27 21 C 24 12, 11 14, 8 26 C 7 34, 14 39, 21 38 C 11 40, 3 49, 5 59 C 7 66, 20 65, 30 56',
      },
    ],
  },
  F: {
    advance: 30,
    paths: [
      { d: 'M 3 22 C 13 13, 25 13, 33 16 C 28 19, 23 18, 19 18 C 16 34, 12 52, 7 64 C 4 66, 1 63, 4 59' },
      { d: 'M 8 41 C 15 39, 22 39, 27 38' },
    ],
  },
  G: {
    advance: 36,
    paths: [
      {
        connectsOut: true,
        // Single unbroken copperplate cursive G (zero internal M jumps!)
        d: 'M 30 22 C 26 11, 12 13, 6 29 C 0 44, 4 63, 18 64 C 25 64, 30 55, 30 46 C 25 46, 20 47, 17 48 C 22 47, 27 47, 30 48 C 28 57, 29 64, 36 56',
      },
    ],
  },
  H: {
    advance: 38,
    paths: [
      { d: 'M 4 20 C 9 14, 13 15, 12 24 C 10 38, 8 52, 4 64' },
      {
        connectsOut: true,
        d: 'M 31 15 C 28 32, 26 50, 26 62 C 28 66, 34 61, 38 56',
      },
      { d: 'M 6 41 C 16 39, 25 38, 33 37' },
    ],
  },
  I: {
    advance: 25,
    paths: [
      {
        connectsOut: true,
        d: 'M 5 21 C 13 13, 21 13, 23 18 C 19 32, 14 50, 9 63 C 5 66, 1 62, 5 59 C 11 64, 18 62, 25 56',
      },
    ],
  },
  J: {
    advance: 28,
    paths: [
      {
        connectsOut: true,
        d: 'M 8 20 C 15 13, 23 13, 26 17 C 22 36, 18 65, 11 81 C 7 89, 0 85, 4 76 C 8 68, 18 62, 28 56',
      },
    ],
  },
  K: {
    advance: 34,
    paths: [
      { d: 'M 5 19 C 10 14, 13 16, 12 24 C 10 38, 7 52, 4 64' },
      {
        connectsOut: true,
        d: 'M 31 15 C 23 27, 15 36, 9 42 C 17 46, 22 57, 28 63 C 30 65, 32 61, 34 56',
      },
    ],
  },
  L: {
    advance: 30,
    paths: [
      {
        connectsOut: true,
        d: 'M 10 24 C 15 14, 22 12, 21 19 C 18 34, 11 52, 4 63 C 10 58, 20 65, 30 56',
      },
    ],
  },
  M: {
    advance: 46,
    paths: [
      {
        connectsOut: true,
        d: 'M 0 58 C 1 65, 6 64, 9 54 C 13 40, 16 24, 19 14 C 19 29, 19 46, 20 57 C 26 42, 31 25, 37 14 C 37 30, 36 50, 39 62 C 41 66, 44 61, 46 56',
      },
    ],
  },
  N: {
    advance: 38,
    paths: [
      {
        d: 'M 0 58 C 1 65, 6 64, 9 54 C 13 40, 16 24, 18 14 C 21 31, 24 49, 27 63 C 31 46, 35 28, 38 14',
      },
    ],
  },
  O: {
    advance: 34,
    paths: [
      {
        d: 'M 24 15 C 12 13, 3 28, 4 47 C 5 63, 17 67, 26 57 C 33 47, 34 27, 26 17 C 22 13, 17 18, 22 25',
      },
    ],
  },
  P: {
    advance: 32,
    paths: [
      { d: 'M 13 16 C 10 33, 7 50, 4 64' },
      { d: 'M 2 24 C 13 11, 31 13, 31 27 C 31 40, 19 45, 9 43' },
    ],
  },
  Q: {
    advance: 36,
    paths: [
      {
        d: 'M 24 15 C 12 13, 3 28, 4 47 C 5 63, 17 67, 26 57 C 33 47, 34 27, 26 17',
      },
      {
        connectsOut: true,
        d: 'M 19 53 C 24 59, 30 65, 36 56',
      },
    ],
  },
  R: {
    advance: 34,
    paths: [
      { d: 'M 13 16 C 10 33, 7 50, 4 64' },
      {
        connectsOut: true,
        d: 'M 2 24 C 13 11, 30 13, 30 26 C 30 37, 19 42, 10 42 C 18 45, 23 56, 28 63 C 30 65, 32 61, 34 56',
      },
    ],
  },
  S: {
    advance: 32,
    paths: [
      {
        connectsOut: true,
        d: 'M 28 22 C 26 12, 14 12, 10 23 C 7 33, 25 40, 26 52 C 27 63, 13 67, 4 61 C 9 65, 22 64, 32 56',
      },
    ],
  },
  T: {
    advance: 32,
    paths: [
      { d: 'M 2 21 C 12 13, 24 13, 34 16' },
      { d: 'M 19 17 C 16 34, 12 53, 7 64 C 4 66, 1 62, 4 59' },
    ],
  },
  U: {
    advance: 36,
    paths: [
      {
        connectsOut: true,
        d: 'M 5 21 C 9 15, 12 17, 11 26 C 9 43, 8 60, 16 64 C 23 66, 29 46, 33 17 C 30 35, 29 52, 31 62 C 33 65, 35 61, 36 56',
      },
    ],
  },
  V: {
    advance: 34,
    paths: [
      {
        d: 'M 4 21 C 8 15, 10 18, 12 31 C 14 44, 16 56, 18 64 C 24 49, 29 31, 34 15',
      },
    ],
  },
  W: {
    advance: 46,
    paths: [
      {
        d: 'M 3 21 C 6 16, 8 19, 10 33 C 12 45, 13 56, 15 64 C 19 49, 23 34, 26 21 C 28 36, 30 52, 33 64 C 38 48, 42 31, 46 15',
      },
    ],
  },
  X: {
    advance: 32,
    paths: [
      { d: 'M 6 17 C 14 33, 22 49, 30 63' },
      { d: 'M 30 16 C 21 33, 12 49, 4 64' },
    ],
  },
  Y: {
    advance: 34,
    paths: [
      {
        connectsOut: true,
        d: 'M 5 21 C 9 16, 11 24, 12 34 C 14 43, 18 45, 23 41 C 28 35, 31 24, 33 16 C 29 38, 24 68, 16 85 C 12 91, 6 85, 11 76 C 16 68, 24 62, 34 56',
      },
    ],
  },
  Z: {
    advance: 32,
    paths: [
      {
        connectsOut: true,
        d: 'M 5 21 C 14 14, 24 14, 30 17 C 22 33, 12 49, 5 63 C 13 59, 22 63, 32 56',
      },
    ],
  },
  '.': {
    advance: 12,
    paths: [{ d: 'M 5 62 L 6 63', isDot: true }],
  },
  '-': {
    advance: 18,
    paths: [{ d: 'M 3 50 C 8 49, 12 49, 16 49' }],
  },
};

function transformPath(d: string, dx: number, stripInitialMove: boolean): string {
  const tokens = d.match(/[a-zA-Z]|-?\d*\.?\d+/g);
  if (!tokens) return d;

  const out: string[] = [];
  let cmd = '';
  let i = 0;

  while (i < tokens.length) {
    const tok = tokens[i];
    if (/^[a-zA-Z]$/.test(tok)) {
      cmd = tok;
      i++;
      if (stripInitialMove && out.length === 0 && cmd === 'M') {
        // Skip the initial 'M x y' since we are continuing seamlessly from the previous letter!
        i += 2;
        continue;
      }
      out.push(cmd);
      continue;
    }

    // Consume (x, y) pairs for absolute path commands and apply copperplate italic slant + X offset
    if (cmd === 'M' || cmd === 'L' || cmd === 'C' || cmd === 'Q' || cmd === 'S' || cmd === 'T') {
      const x = parseFloat(tok);
      const y = parseFloat(tokens[i + 1]);
      const slantedX = x + dx + (BASELINE_Y - y) * SLANT_FACTOR;
      out.push(Number(slantedX.toFixed(1)).toString(), Number(y.toFixed(1)).toString());
      i += 2;
    } else {
      out.push(tok);
      i++;
    }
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
  let cursorX = 20;
  let prevConnectedOut = false;
  let afterSpace = false;

  // Hold secondary strokes (crossbars on A/t, dots on i/j) to draw right after the word finishes,
  // just like real cursive handwriting!
  let pendingWordAccents: CursiveStroke[] = [];

  const flushAccents = () => {
    if (pendingWordAccents.length > 0) {
      strokes.push(...pendingWordAccents);
      pendingWordAccents = [];
    }
  };

  for (let i = 0; i < name.length; i++) {
    const ch = name[i];
    if (ch === ' ') {
      flushAccents();
      cursorX += 20;
      prevConnectedOut = false;
      afterSpace = true;
      continue;
    }

    const glyph = GLYPHS[ch] || GLYPHS[ch.toLowerCase()];
    if (!glyph) {
      flushAccents();
      cursorX += 14;
      prevConnectedOut = false;
      continue;
    }

    glyph.paths.forEach((p, pIdx) => {
      if (pIdx === 0) {
        const shouldJoin = prevConnectedOut && Boolean(p.connectsIn) && strokes.length > 0;
        const transformed = transformPath(p.d, cursorX, shouldJoin);

        if (shouldJoin) {
          // Append directly onto the active continuous cursive ribbon!
          strokes[strokes.length - 1].d += ` ${transformed}`;
        } else {
          strokes.push({
            d: transformed,
            isDot: p.isDot,
            liftMs: afterSpace ? 95 : i === 0 ? 0 : 45,
          });
        }
        prevConnectedOut = Boolean(p.connectsOut);
      } else {
        // Crossbars and i/j dots are written smoothly right after finishing the word
        pendingWordAccents.push({
          d: transformPath(p.d, cursorX, false),
          isDot: p.isDot,
          liftMs: 65,
        });
      }
    });

    cursorX += glyph.advance;
    afterSpace = false;
  }

  flushAccents();

  const totalWidth = Math.max(155, cursorX + 26);
  // Flowing calligraphic underline flourish with gentle organic sweep
  const flourishD = `M 14 78 C ${Math.round(totalWidth * 0.34)} 85, ${Math.round(
    totalWidth * 0.72
  )} 70, ${totalWidth - 8} 74`;

  return {
    strokes,
    flourishD,
    width: totalWidth,
    height: 100,
  };
}
