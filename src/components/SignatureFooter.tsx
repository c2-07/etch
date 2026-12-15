import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useMotionValue, useSpring } from 'framer-motion';
import { buildCursiveSignature } from '../lib/cursiveStrokes';

interface SignatureFooterProps {
  userName: string;
}

const SIGN_SPEED = 0.75;
// Extra SVG viewBox room on the right so the resting feather quill lives inside the exact same SVG coordinate space
const QUILL_PAD_RIGHT = 96;
const QUILL_PAD_TOP = 18;

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export const SignatureFooter: React.FC<SignatureFooterProps> = ({ userName }) => {
  const displayName = userName.trim() || 'You';
  const signature = useMemo(() => buildCursiveSignature(displayName), [displayName]);

  const [isWriting, setIsWriting] = useState(false);
  const [hasSigned, setHasSigned] = useState(false);
  const [isPenHovered, setIsPenHovered] = useState(false);

  const strokeRefs = useRef<(SVGPathElement | null)[]>([]);
  const flourishRef = useRef<SVGPathElement | null>(null);
  const quillGroupRef = useRef<SVGGElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const runIdRef = useRef<number>(0);

  // Magnetic hover spring offset in SVG units (immediately zeroed via .jump(0) on click so it never drifts nib!)
  const rawMagX = useMotionValue(0);
  const rawMagY = useMotionValue(0);
  const rawMagRotate = useMotionValue(0);
  const magX = useSpring(rawMagX, { stiffness: 220, damping: 20, mass: 0.6 });
  const magY = useSpring(rawMagY, { stiffness: 220, damping: 20, mass: 0.6 });
  const magRotate = useSpring(rawMagRotate, { stiffness: 220, damping: 20, mass: 0.6 });

  const resetMagnetSmooth = useCallback(() => {
    rawMagX.set(0);
    rawMagY.set(0);
    rawMagRotate.set(0);
  }, [rawMagX, rawMagY, rawMagRotate]);

  const snapMagnetZero = useCallback(() => {
    rawMagX.jump(0);
    rawMagY.jump(0);
    rawMagRotate.jump(0);
    magX.jump(0);
    magY.jump(0);
    magRotate.jump(0);
  }, [rawMagX, rawMagY, rawMagRotate, magX, magY, magRotate]);

  const restPos = useMemo(
    () => ({ x: signature.width + 6, y: 74 }),
    [signature.width]
  );

  // Place the quill nib tip directly at exact SVG coordinate (svgX, svgY) — 0.00px possible desync!
  const placeQuillAt = useCallback((svgX: number, svgY: number, tiltDeg = 4, liftY = 0) => {
    const g = quillGroupRef.current;
    if (!g) return;
    g.setAttribute(
      'transform',
      `translate(${svgX.toFixed(2)}, ${(svgY + liftY).toFixed(2)}) rotate(${tiltDeg.toFixed(2)})`
    );
  }, []);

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

  // Initialize resting pose & hidden ink paths on name change
  useEffect(() => {
    resetInk();
    placeQuillAt(restPos.x, restPos.y, 4, 0);
    snapMagnetZero();
    setIsWriting(false);
    setHasSigned(false);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [signature, resetInk, placeQuillAt, snapMagnetZero, restPos]);

  const startWriting = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const myRun = ++runIdRef.current;
    snapMagnetZero();
    setIsPenHovered(false);
    resetInk();
    setIsWriting(true);
    setHasSigned(false);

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
      // Constant linear velocity across every stroke so nib and ink speed are 100% uniform
      const baseDur = s.isDot ? 75 : Math.max(120, len * 2.65);
      const baseLift = idx === 0 ? 220 : s.liftMs ?? 24;
      segments.push({
        el,
        len,
        startPt,
        endPt,
        durationMs: baseDur / SIGN_SPEED,
        liftMs: baseLift / SIGN_SPEED,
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
        durationMs: Math.max(240, len * 1.9) / SIGN_SPEED,
        liftMs: 110 / SIGN_SPEED,
        isDot: false,
      });
    }

    if (segments.length === 0) return;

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
          ? 240 / SIGN_SPEED
          : Math.min(180 / SIGN_SPEED, Math.max(seg.liftMs, (dist * 0.85) / SIGN_SPEED));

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

    const settleDur = 230 / SIGN_SPEED;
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

      // Keep completed strokes cleanly locked to 100% drawn
      for (const p of phases) {
        if (p.kind === 'draw' && elapsed >= p.endMs) {
          p.el.style.opacity = '1';
          p.el.style.strokeDashoffset = '0';
        }
      }

      const activePhase = phases.find((p) => elapsed >= p.startMs && elapsed < p.endMs);

      if (activePhase) {
        const rawT =
          (elapsed - activePhase.startMs) / Math.max(1, activePhase.endMs - activePhase.startMs);
        const t = Math.min(1, Math.max(0, rawT));

        if (activePhase.kind === 'move') {
          const e = easeInOutCubic(t);
          const curX = activePhase.fromX + (activePhase.toX - activePhase.fromX) * e;
          const curY = activePhase.fromY + (activePhase.toY - activePhase.fromY) * e;
          const lift = -Math.sin(t * Math.PI) * activePhase.arcHeight;
          const tilt = -4 + Math.sin(t * Math.PI) * 10;
          placeQuillAt(curX, curY, tilt, lift);
        } else {
          const dist = t * activePhase.len;
          activePhase.el.style.opacity = '1';
          activePhase.el.style.strokeDashoffset = `${Math.max(0, activePhase.len - dist)}`;

          const pt = activePhase.el.getPointAtLength(dist);
          const ahead = activePhase.el.getPointAtLength(Math.min(activePhase.len, dist + 2.5));
          const vx = ahead.x - pt.x;
          const vy = ahead.y - pt.y;
          const tilt = Math.max(-16, Math.min(4, -8 + vx * 1.4 - vy * 0.9));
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
  }, [signature, resetInk, snapMagnetZero, placeQuillAt, restPos]);

  const handlePenMouseMove = (e: React.MouseEvent<SVGGElement>) => {
    if (isWriting) return;
    setIsPenHovered(true);
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    rawMagX.set(Math.max(-18, Math.min(18, dx * 0.28)));
    rawMagY.set(Math.max(-14, Math.min(14, dy * 0.28 - 4)));
    rawMagRotate.set(Math.max(-14, Math.min(10, dx * 0.14 - 5)));
  };

  const handlePenMouseLeave = () => {
    setIsPenHovered(false);
    resetMagnetSmooth();
  };

  const totalVbWidth = signature.width + QUILL_PAD_RIGHT;
  const totalVbHeight = signature.height + QUILL_PAD_TOP;
  const renderWidthPx = Math.min(440, Math.max(260, totalVbWidth * 1.1));

  return (
    <footer className="mt-16 pt-10 pb-8 border-t border-[var(--border-hairline)]/60 flex flex-col items-center justify-center select-none">
      <div
        className="relative px-4 py-2"
        style={{ width: `${renderWidthPx}px`, maxWidth: '100%' }}
      >
        <svg
          viewBox={`0 ${-QUILL_PAD_TOP} ${totalVbWidth} ${totalVbHeight}`}
          fill="none"
          className="w-full h-auto overflow-visible block"
          role="img"
          aria-label={`${displayName} signature`}
        >
          {/* Dimmed archival watermark of the signature when not yet signed */}
          <g
            stroke="var(--text-muted)"
            strokeOpacity={hasSigned || isWriting ? 0.14 : 0.24}
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {signature.strokes.map((s, idx) => (
              <path key={`guide-${idx}`} d={s.d} />
            ))}
            <path d={signature.flourishD} strokeOpacity="0.16" strokeWidth="1.25" />
          </g>

          {/* Live Ink Strokes — exact same SVG space as the quill nib! */}
          <g
            stroke="var(--text-primary)"
            strokeWidth="2"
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
          />

          {/* Feather Quill Pen living INSIDE the exact same SVG coordinate system (nib tip at local 0,0) */}
          <g
            ref={quillGroupRef}
            transform={`translate(${restPos.x}, ${restPos.y}) rotate(4)`}
            onClick={isWriting ? undefined : startWriting}
            onMouseMove={handlePenMouseMove}
            onMouseLeave={handlePenMouseLeave}
            role="button"
            tabIndex={0}
            aria-label={`Sign as ${displayName}`}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && !isWriting) {
                e.preventDefault();
                startWriting();
              }
            }}
            className={`outline-none transition-[opacity,filter] duration-300 ${
              isWriting ? 'pointer-events-none' : 'cursor-pointer'
            } ${
              hasSigned || isWriting || isPenHovered
                ? 'opacity-100 saturate-100'
                : 'opacity-45 saturate-50'
            }`}
          >
            <motion.g
              style={{
                x: isWriting ? 0 : magX,
                y: isWriting ? 0 : magY,
                rotate: isWriting ? 0 : magRotate,
              }}
            >
              {/* Generous invisible hit area around the feather quill */}
              <rect x="-12" y="-98" width="106" height="108" fill="transparent" />

              {/* Scale 0.86 & translate (-11, -110) places exact nib tip (11, 110) right at (0, 0)! */}
              <g transform="scale(0.86) translate(-11, -110)">
                <path
                  d="M21 97 C 28 74, 42 52, 62 31 C 76 17, 94 9, 111 7 C 108 24, 100 41, 88 55 L 77 57 L 84 62 C 74 72, 63 80, 50 86 L 44 82 L 45 89 C 37 93, 29 96, 21 97 Z"
                  fill="var(--bg-elevated)"
                  stroke="var(--text-primary)"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
                <path
                  d="M27 92 C 35 72, 50 51, 69 32 C 82 20, 96 13, 108 10 C 102 27, 90 46, 72 64 C 57 78, 41 87, 27 92 Z"
                  fill="var(--accent-warm)"
                  fillOpacity="0.14"
                />
                <path
                  d="M52 55 C 50 45, 53 37, 60 32 M64 43 C 64 33, 69 25, 76 20 M77 31 C 79 23, 85 17, 93 13 M40 70 C 37 61, 40 53, 46 47"
                  stroke="var(--text-secondary)"
                  strokeOpacity="0.45"
                  strokeWidth="1.15"
                  strokeLinecap="round"
                />
                <path
                  d="M57 59 C 67 59, 75 56, 82 50 M46 71 C 55 72, 64 69, 71 64 M36 82 C 44 83, 51 81, 57 77"
                  stroke="var(--text-secondary)"
                  strokeOpacity="0.4"
                  strokeWidth="1.15"
                  strokeLinecap="round"
                />
                <path
                  d="M107 11 C 85 28, 56 56, 20 98"
                  stroke="var(--text-primary)"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
                <path
                  d="M19 94 L 26 101 L 11 110 L 19 94 Z"
                  fill="var(--accent-warm)"
                  stroke="var(--text-primary)"
                  strokeWidth="1.4"
                  strokeLinejoin="round"
                />
                <path
                  d="M11 110 L 20 100"
                  stroke="var(--bg-page)"
                  strokeWidth="1"
                  strokeLinecap="round"
                />
                <circle cx="20.5" cy="99.5" r="1.4" fill="var(--bg-page)" />
                {isWriting && (
                  <circle cx="11" cy="110" r="2.1" fill="var(--accent-warm)" opacity="0.95" />
                )}
              </g>
            </motion.g>
          </g>
        </svg>
      </div>
    </footer>
  );
};
