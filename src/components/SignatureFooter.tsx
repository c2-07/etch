import React, { useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { MAC_EASE } from '../lib/motion';

interface SignatureFooterProps {
  userName: string;
}

export const SignatureFooter: React.FC<SignatureFooterProps> = ({ userName }) => {
  const [active, setActive] = useState(false);
  const [playKey, setPlayKey] = useState(0);
  const [nameWidth, setNameWidth] = useState(140);
  const nameRef = useRef<HTMLSpanElement>(null);

  const displayName = userName.trim() || 'You';

  useLayoutEffect(() => {
    const el = nameRef.current;
    if (!el) return;
    const update = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 0) setNameWidth(w);
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [displayName]);

  const handleMouseEnter = () => {
    setActive(true);
    setPlayKey((k) => k + 1);
  };

  const handleMouseLeave = () => {
    setActive(false);
  };

  const handleClick = () => {
    // On mobile/touch (or click on desktop), replay or toggle the cursive writing
    setActive(true);
    setPlayKey((k) => k + 1);
  };

  const writeDuration = Math.min(1.85, Math.max(1.05, displayName.length * 0.11));

  return (
    <footer className="mt-16 pt-10 pb-8 border-t border-[var(--border-hairline)]/60 flex flex-col items-center justify-center select-none">
      <button
        type="button"
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onClick={handleClick}
        aria-label={`Sign as ${displayName}`}
        className="group relative inline-flex items-end gap-1 px-6 py-4 rounded-3xl cursor-pointer focus:outline-none"
      >
        {/* Signature Name + Flourish */}
        <div className="relative flex flex-col items-start">
          <div className="relative leading-none">
            {/* Subtle resting watermark of user's name */}
            <span
              ref={nameRef}
              className="font-signature block text-[3.25rem] sm:text-[4.25rem] leading-[1.05] text-[var(--text-muted)]/28 whitespace-nowrap pr-2"
            >
              {displayName}
            </span>

            {/* Live Ink Reveal Layer (written smoothly in cursive left -> right) */}
            {active && (
              <motion.span
                key={`ink-${playKey}`}
                aria-hidden="true"
                initial={{ clipPath: 'inset(0 100% 0 0)' }}
                animate={{ clipPath: 'inset(0 0% 0 0)' }}
                transition={{
                  duration: writeDuration,
                  ease: [0.25, 0.46, 0.45, 0.94],
                }}
                className="font-signature absolute inset-0 text-[3.25rem] sm:text-[4.25rem] leading-[1.05] text-[var(--text-primary)] whitespace-nowrap pr-2 pointer-events-none"
              >
                {displayName}
              </motion.span>
            )}
          </div>

          {/* Calligraphic ink underline flourish */}
          <svg
            viewBox="0 0 220 18"
            fill="none"
            className="w-full h-3.5 -mt-1.5 overflow-visible pointer-events-none"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {/* Faint guide line */}
            <path
              d="M4 12 C 62 15, 148 5, 214 9"
              stroke="var(--border-hairline)"
              strokeWidth="1.2"
              strokeLinecap="round"
              opacity="0.55"
            />
            {active && (
              <motion.path
                key={`flourish-${playKey}`}
                d="M4 12 C 62 15, 148 5, 214 9"
                stroke="var(--accent-warm)"
                strokeWidth="1.6"
                strokeLinecap="round"
                initial={{ pathLength: 0, opacity: 0.9 }}
                animate={{ pathLength: 1, opacity: 0.85 }}
                transition={{
                  delay: writeDuration * 0.72,
                  duration: 0.55,
                  ease: MAC_EASE,
                }}
              />
            )}
          </svg>
        </div>

        {/* Big Detailed Feather Quill Pen Art positioned right after the user's name */}
        <motion.div
          key={`quill-${playKey}-${active ? 'on' : 'off'}`}
          initial={
            active
              ? { x: -nameWidth + 6, y: 2, rotate: -14 }
              : { x: 0, y: 0, rotate: 0 }
          }
          animate={
            active
              ? {
                  x: 0,
                  y: [2, -4, 2, -3, 1, -2, 0],
                  rotate: [-14, -8, -16, -7, -13, -6, 0],
                }
              : { x: 0, y: 0, rotate: 0 }
          }
          transition={
            active
              ? {
                  x: { duration: writeDuration, ease: [0.25, 0.46, 0.45, 0.94] },
                  y: { duration: writeDuration, ease: 'easeInOut' },
                  rotate: { duration: writeDuration, ease: 'easeInOut' },
                }
              : { duration: 0.45, ease: MAC_EASE }
          }
          style={{ transformOrigin: '10% 90%' }}
          className="relative -ml-2 mb-2 shrink-0 pointer-events-none"
        >
          <svg
            viewBox="0 0 120 120"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="w-24 h-24 sm:w-28 sm:h-28 drop-shadow-[0_6px_14px_rgba(0,0,0,0.12)] dark:drop-shadow-[0_8px_18px_rgba(0,0,0,0.45)]"
            aria-hidden="true"
          >
            {/* Outer Feather Plume Silhouette with delicate organic notches */}
            <path
              d="M21 97 C 28 74, 42 52, 62 31 C 76 17, 94 9, 111 7 C 108 24, 100 41, 88 55 L 77 57 L 84 62 C 74 72, 63 80, 50 86 L 44 82 L 45 89 C 37 93, 29 96, 21 97 Z"
              fill="var(--bg-elevated)"
              stroke="var(--text-primary)"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />

            {/* Warm translucent inner feather shading */}
            <path
              d="M27 92 C 35 72, 50 51, 69 32 C 82 20, 96 13, 108 10 C 102 27, 90 46, 72 64 C 57 78, 41 87, 27 92 Z"
              fill="var(--accent-warm)"
              fillOpacity="0.14"
            />

            {/* Delicate upper feather barb lines */}
            <path
              d="M52 55 C 50 45, 53 37, 60 32 M64 43 C 64 33, 69 25, 76 20 M77 31 C 79 23, 85 17, 93 13 M40 70 C 37 61, 40 53, 46 47"
              stroke="var(--text-secondary)"
              strokeOpacity="0.45"
              strokeWidth="1.15"
              strokeLinecap="round"
            />

            {/* Delicate lower feather barb lines */}
            <path
              d="M57 59 C 67 59, 75 56, 82 50 M46 71 C 55 72, 64 69, 71 64 M36 82 C 44 83, 51 81, 57 77"
              stroke="var(--text-secondary)"
              strokeOpacity="0.4"
              strokeWidth="1.15"
              strokeLinecap="round"
            />

            {/* Central Feather Shaft (Rachis) running down into the nib */}
            <path
              d="M107 11 C 85 28, 56 56, 20 98"
              stroke="var(--text-primary)"
              strokeWidth="1.8"
              strokeLinecap="round"
            />

            {/* Metallic Nib Collar */}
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

            {/* Tiny fresh ink drop at nib tip when actively signing */}
            <motion.circle
              cx="9.5"
              cy="111.5"
              r="1.8"
              fill="var(--accent-warm)"
              animate={{ opacity: active ? [0.2, 1, 0.5] : 0, scale: active ? [0.8, 1.15, 0.9] : 0.6 }}
              transition={{ duration: 0.8, repeat: active ? Infinity : 0 }}
            />
          </svg>
        </motion.div>
      </button>

      <p className="font-mono-meta text-[10px] uppercase tracking-[0.2em] text-[var(--text-muted)]/70 mt-1">
        <span className="hidden sm:inline">Hover to sign</span>
        <span className="sm:hidden">Tap to sign</span>
      </p>
    </footer>
  );
};
