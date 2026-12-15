import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildCursiveSignature } from '../lib/cursiveStrokes';
import { sound } from '../lib/sound';

interface SignatureFooterProps {
  userName: string;
}

const QUILL_SIZE = 104;
// Exact nib tip inside the 120x120 quill SVG is at (11, 110)
const NIB_OFFSET_X = (11 / 120) * QUILL_SIZE;
const NIB_OFFSET_Y = (110 / 120) * QUILL_SIZE;

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export const SignatureFooter: React.FC<SignatureFooterProps> = ({ userName }) => {
  const displayName = userName.trim() || 'You';
  const signature = useMemo(() => buildCursiveSignature(displayName), [displayName]);

  const [isWriting, setIsWriting] = useState(false);
  const [hasSigned, setHasSigned] = useState(false);
  const [speed, setSpeed] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('etch_sign_speed'));
      if (!Number.isNaN(saved) && saved >= 0.5 && saved <= 2.5) {
        return Math.round(saved * 4) / 4;
      }
    } catch {
      // ignore
    }
    return 1.0;
  });

  useEffect(() => {
    try {
      localStorage.setItem('etch_sign_speed', String(speed));
    } catch {
      // ignore
    }
  }, [speed]);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const strokeRefs = useRef<(SVGPathElement | null)[]>([]);
  const flourishRef = useRef<SVGPathElement | null>(null);
  const quillWrapRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const runIdRef = useRef<number>(0);

  // Convert SVG viewBox coordinate (x, y) into pixel coordinates inside the signature container
  const toLocalPx = useCallback(
    (svgX: number, svgY: number) => {
      const svg = svgRef.current;
      if (!svg) return { px: 0, py: 0 };
      const rect = svg.getBoundingClientRect();
      return {
        px: (svgX / signature.width) * rect.width,
        py: (svgY / signature.height) * rect.height,
      };
    },
    [signature.width, signature.height]
  );

  // Position the quill so its exact nib tip touches SVG coordinate (svgX, svgY)
  const placeQuillAt = useCallback(
    (svgX: number, svgY: number, tiltDeg = 0, liftY = 0) => {
      const wrap = quillWrapRef.current;
      if (!wrap) return;
      const { px, py } = toLocalPx(svgX, svgY);
      const tx = px - NIB_OFFSET_X;
      const ty = py - NIB_OFFSET_Y + liftY;
      wrap.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) rotate(${tiltDeg.toFixed(1)}deg)`;
    },
    [toLocalPx]
  );

  const resetInk = useCallback(() => {
    strokeRefs.current.forEach((el) => {
      if (!el) return;
      const len = el.getTotalLength();
      el.style.strokeDasharray = `${len}`;
      el.style.strokeDashoffset = `${len}`;
      el.style.opacity = '0';
    });
    if (flourishRef.current) {
      const len = flourishRef.current.getTotalLength();
      flourishRef.current.style.strokeDasharray = `${len}`;
      flourishRef.current.style.strokeDashoffset = `${len}`;
      flourishRef.current.style.opacity = '0';
    }
  }, []);

  const restPos = useMemo(
    () => ({ x: signature.width + 6, y: 74 }),
    [signature.width]
  );

  // Initialize resting quill pose & hidden ink paths
  useEffect(() => {
    resetInk();
    placeQuillAt(restPos.x, restPos.y, 4, 0);
    setHasSigned(false);
    setIsWriting(false);

    const onResize = () => {
      if (!isWriting) {
        placeQuillAt(restPos.x, restPos.y, 4, 0);
      }
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, resetInk, placeQuillAt, restPos]);

  const startWriting = useCallback((speedOverride?: number) => {
    const activeSpeed = speedOverride ?? speed;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const myRun = ++runIdRef.current;
    resetInk();
    setIsWriting(true);
    setHasSigned(false);

    // Collect every real SVG path element + measured length
    const segments: {
      el: SVGPathElement;
      len: number;
      startPt: DOMPoint;
      endPt: DOMPoint;
      durationMs: number;
      liftMs: number;
      isDot: boolean;
    }[] = [];

    signature.strokes.forEach((s, idx) => {
      const el = strokeRefs.current[idx];
      if (!el) return;
      const len = Math.max(1, el.getTotalLength());
      const startPt = el.getPointAtLength(0);
      const endPt = el.getPointAtLength(len);
      // Natural writing speed scaled by user speed multiplier
      const baseDur = s.isDot ? 70 : Math.min(360, Math.max(120, len * 3.1));
      const baseLift = idx === 0 ? 220 : s.liftMs ?? 24;
      segments.push({
        el,
        len,
        startPt,
        endPt,
        durationMs: baseDur / activeSpeed,
        liftMs: baseLift / activeSpeed,
        isDot: Boolean(s.isDot),
      });
    });

    if (flourishRef.current) {
      const fEl = flourishRef.current;
      const len = Math.max(1, fEl.getTotalLength());
      segments.push({
        el: fEl,
        len,
        startPt: fEl.getPointAtLength(0),
        endPt: fEl.getPointAtLength(len),
        durationMs: Math.min(460, Math.max(260, len * 1.9)) / activeSpeed,
        liftMs: 110 / activeSpeed,
        isDot: false,
      });
    }

    if (segments.length === 0) return;

    // Build sequential timeline: [lift/move to start] -> [draw stroke] -> ... -> [settle to rest]
    type Phase =
      | {
          kind: 'move';
          fromX: number;
          fromY: number;
          toX: number;
          toY: number;
          startMs: number;
          endMs: number;
          arcHeight: number;
        }
      | {
          kind: 'draw';
          el: SVGPathElement;
          len: number;
          isDot: boolean;
          startMs: number;
          endMs: number;
        };

    const phases: Phase[] = [];
    let tCursor = 0;
    let prevX = restPos.x;
    let prevY = restPos.y;

    segments.forEach((seg, idx) => {
      const dist = Math.hypot(seg.startPt.x - prevX, seg.startPt.y - prevY);
      const moveDur =
        idx === 0
          ? 250 / activeSpeed
          : Math.min(180 / activeSpeed, Math.max(seg.liftMs, (dist * 0.85) / activeSpeed));

      if (moveDur > 8 && dist > 1.5) {
        phases.push({
          kind: 'move',
          fromX: prevX,
          fromY: prevY,
          toX: seg.startPt.x,
          toY: seg.startPt.y,
          startMs: tCursor,
          endMs: tCursor + moveDur,
          arcHeight: idx === 0 ? 18 : Math.min(14, Math.max(4, dist * 0.14)),
        });
        tCursor += moveDur;
      }

      phases.push({
        kind: 'draw',
        el: seg.el,
        len: seg.len,
        isDot: seg.isDot,
        startMs: tCursor,
        endMs: tCursor + seg.durationMs,
      });
      tCursor += seg.durationMs;

      prevX = seg.endPt.x;
      prevY = seg.endPt.y;
    });

    // Final settle back to resting spot right after signature
    const settleDur = 240 / activeSpeed;
    phases.push({
      kind: 'move',
      fromX: prevX,
      fromY: prevY,
      toX: restPos.x,
      toY: restPos.y,
      startMs: tCursor,
      endMs: tCursor + settleDur,
      arcHeight: 8,
    });
    const totalDuration = tCursor + settleDur;

    const startTime = performance.now();

    const tick = (now: number) => {
      if (runIdRef.current !== myRun) return;
      const elapsed = now - startTime;

      // Mark any completed draw phases fully drawn
      for (const p of phases) {
        if (p.kind === 'draw' && elapsed >= p.endMs) {
          p.el.style.opacity = '1';
          p.el.style.strokeDashoffset = '0';
        }
      }

      const activePhase = phases.find((p) => elapsed >= p.startMs && elapsed < p.endMs);

      if (activePhase) {
        const rawT = (elapsed - activePhase.startMs) / Math.max(1, activePhase.endMs - activePhase.startMs);
        const t = Math.min(1, Math.max(0, rawT));

        if (activePhase.kind === 'move') {
          const e = easeInOutCubic(t);
          const curX = activePhase.fromX + (activePhase.toX - activePhase.fromX) * e;
          const curY = activePhase.fromY + (activePhase.toY - activePhase.fromY) * e;
          const lift = -Math.sin(t * Math.PI) * activePhase.arcHeight;
          const tilt = -4 + Math.sin(t * Math.PI) * 10;
          placeQuillAt(curX, curY, tilt, lift);
        } else {
          // Ink flows directly out of the nib tip along the exact Bezier stroke
          const eased = activePhase.isDot ? t : t;
          const dist = eased * activePhase.len;
          activePhase.el.style.opacity = '1';
          activePhase.el.style.strokeDashoffset = `${Math.max(0, activePhase.len - dist)}`;

          const pt = activePhase.el.getPointAtLength(dist);
          const ahead = activePhase.el.getPointAtLength(Math.min(activePhase.len, dist + 3));
          const vx = ahead.x - pt.x;
          const vy = ahead.y - pt.y;
          // Subtle wrist angle response to stroke direction
          const tilt = Math.max(-18, Math.min(4, -9 + vx * 1.4 - vy * 0.9));
          placeQuillAt(pt.x, pt.y, tilt, 0);
        }
      }

      if (elapsed < totalDuration) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        placeQuillAt(restPos.x, restPos.y, 4, 0);
        setIsWriting(false);
        setHasSigned(true);
        rafRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [signature, resetInk, placeQuillAt, restPos, speed]);

  const handleMouseEnter = () => {
    startWriting();
  };

  const handleClick = () => {
    startWriting();
  };

  const displayWidthPx = Math.min(340, Math.max(170, signature.width * 1.12));

  return (
    <footer className="mt-16 pt-10 pb-8 border-t border-[var(--border-hairline)]/60 flex flex-col items-center justify-center select-none">
      <button
        type="button"
        onMouseEnter={handleMouseEnter}
        onClick={handleClick}
        aria-label={`Write ${displayName}'s signature`}
        className="group relative inline-flex items-center px-6 py-4 rounded-3xl cursor-pointer focus:outline-none"
      >
        {/* Signature Canvas Container (extra right space for resting feather quill) */}
        <div
          className="relative"
          style={{
            width: `${displayWidthPx}px`,
            marginRight: '86px',
          }}
        >
          <svg
            ref={svgRef}
            viewBox={`0 0 ${signature.width} ${signature.height}`}
            fill="none"
            className="w-full h-auto overflow-visible block"
            aria-hidden="true"
          >
            {/* Faint archival pencil watermark of the user's real cursive paths */}
            <g
              stroke="var(--text-muted)"
              strokeOpacity="0.22"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {signature.strokes.map((s, idx) => (
                <path key={`guide-${idx}`} d={s.d} />
              ))}
              <path d={signature.flourishD} strokeOpacity="0.16" strokeWidth="1.4" />
            </g>

            {/* Live Ink Strokes — drawn directly from the quill nib tip */}
            <g
              stroke="var(--text-primary)"
              strokeWidth="2.35"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {signature.strokes.map((s, idx) => (
                <path
                  key={`ink-${idx}`}
                  ref={(el) => {
                    strokeRefs.current[idx] = el;
                  }}
                  d={s.d}
                  style={{ opacity: 0 }}
                />
              ))}
            </g>

            {/* Calligraphic Golden Ink Flourish */}
            <path
              ref={flourishRef}
              d={signature.flourishD}
              stroke="var(--accent-warm)"
              strokeWidth="1.75"
              strokeLinecap="round"
              style={{ opacity: 0 }}
            />
          </svg>

          {/* Big Feather Quill Pen — nib tip mathematically locked to SVG stroke tip */}
          <div
            ref={quillWrapRef}
            className="pointer-events-none absolute top-0 left-0 will-change-transform"
            style={{
              width: `${QUILL_SIZE}px`,
              height: `${QUILL_SIZE}px`,
              transformOrigin: `${NIB_OFFSET_X}px ${NIB_OFFSET_Y}px`,
            }}
          >
            <svg
              viewBox="0 0 120 120"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="w-full h-full drop-shadow-[0_6px_14px_rgba(0,0,0,0.14)] dark:drop-shadow-[0_8px_18px_rgba(0,0,0,0.48)]"
              aria-hidden="true"
            >
              {/* Outer Feather Plume Silhouette */}
              <path
                d="M21 97 C 28 74, 42 52, 62 31 C 76 17, 94 9, 111 7 C 108 24, 100 41, 88 55 L 77 57 L 84 62 C 74 72, 63 80, 50 86 L 44 82 L 45 89 C 37 93, 29 96, 21 97 Z"
                fill="var(--bg-elevated)"
                stroke="var(--text-primary)"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />

              {/* Warm Inner Feather Shading */}
              <path
                d="M27 92 C 35 72, 50 51, 69 32 C 82 20, 96 13, 108 10 C 102 27, 90 46, 72 64 C 57 78, 41 87, 27 92 Z"
                fill="var(--accent-warm)"
                fillOpacity="0.14"
              />

              {/* Upper Feather Barb Lines */}
              <path
                d="M52 55 C 50 45, 53 37, 60 32 M64 43 C 64 33, 69 25, 76 20 M77 31 C 79 23, 85 17, 93 13 M40 70 C 37 61, 40 53, 46 47"
                stroke="var(--text-secondary)"
                strokeOpacity="0.45"
                strokeWidth="1.15"
                strokeLinecap="round"
              />

              {/* Lower Feather Barb Lines */}
              <path
                d="M57 59 C 67 59, 75 56, 82 50 M46 71 C 55 72, 64 69, 71 64 M36 82 C 44 83, 51 81, 57 77"
                stroke="var(--text-secondary)"
                strokeOpacity="0.4"
                strokeWidth="1.15"
                strokeLinecap="round"
              />

              {/* Central Feather Shaft (Rachis) */}
              <path
                d="M107 11 C 85 28, 56 56, 20 98"
                stroke="var(--text-primary)"
                strokeWidth="1.8"
                strokeLinecap="round"
              />

              {/* Metallic Nib */}
              <path
                d="M19 94 L 26 101 L 11 110 L 19 94 Z"
                fill="var(--accent-warm)"
                stroke="var(--text-primary)"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />

              {/* Nib Slit & Breather Hole */}
              <path
                d="M11 110 L 20 100"
                stroke="var(--bg-page)"
                strokeWidth="1"
                strokeLinecap="round"
              />
              <circle cx="20.5" cy="99.5" r="1.4" fill="var(--bg-page)" />

              {/* Live ink glint at nib tip while writing */}
              {isWriting && (
                <circle cx="10.5" cy="110.5" r="2" fill="var(--accent-warm)" opacity="0.9" />
              )}
            </svg>
          </div>
        </div>
      </button>

      <p className="font-mono-meta text-[10px] uppercase tracking-[0.2em] text-[var(--text-muted)]/65 -mt-1">
        {isWriting ? (
          'Signing…'
        ) : hasSigned ? (
          <>
            <span className="hidden sm:inline">Hover to sign again</span>
            <span className="sm:hidden">Tap to sign again</span>
          </>
        ) : (
          <>
            <span className="hidden sm:inline">Hover to sign</span>
            <span className="sm:hidden">Tap to sign</span>
          </>
        )}
      </p>

      {/* Stepped Writing Speed Slider with discrete detents */}
      <div className="mt-3 flex items-center gap-2.5 px-3 py-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)]/70">
        <span className="font-mono-meta text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
          Speed
        </span>
        <div className="relative flex items-center w-28">
          {/* Subtle discrete detent tick marks */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-[5px] flex items-center justify-between"
          >
            {[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5].map((tick) => (
              <span
                key={tick}
                className={`w-px rounded-full ${
                  tick === 1 ? 'h-2.5 bg-[var(--text-muted)]/70' : 'h-1.5 bg-[var(--border-strong)]'
                }`}
              />
            ))}
          </div>
          <input
            type="range"
            min={0.5}
            max={2.5}
            step={0.25}
            value={speed}
            onChange={(e) => {
              const next = Number(e.target.value);
              if (next !== speed) {
                sound.tick(440 + next * 90);
                setSpeed(next);
              }
            }}
            onPointerUp={(e) => startWriting(Number((e.target as HTMLInputElement).value))}
            onKeyUp={(e) => startWriting(Number((e.target as HTMLInputElement).value))}
            aria-label="Signature animation speed"
            className="mac-slider relative z-10 w-full"
          />
        </div>
        <button
          type="button"
          onClick={() => {
            sound.tick(530);
            setSpeed(1.0);
            startWriting(1.0);
          }}
          title="Click to reset to 1x"
          className="font-mono-meta text-[10px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] tabular-nums w-9 text-right cursor-pointer"
        >
          {Number(speed.toFixed(2))}×
        </button>
      </div>
    </footer>
  );
};
