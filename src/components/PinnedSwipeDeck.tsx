import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  motion,
  AnimatePresence,
  useMotionValue,
  useTransform,
  type PanInfo,
} from 'framer-motion';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Pin,
  PinOff,
  Plus,
  RotateCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type { Entry } from '../types';
import {
  CATEGORY_META,
  NEUTRAL_ACCENT,
  formatIncidentTimestamp,
} from '../lib/constants';
import { sound } from '../lib/sound';
import { MAC_EASE, MAC_FLIP, MAC_SPRING_SMOOTH } from '../lib/motion';

interface PinnedSwipeDeckProps {
  entries: Entry[];
  maxWidthPx?: number;
  onUnpin: (entry: Entry) => Promise<void>;
  onOpenComposer: () => void;
  onJumpToVault: () => void;
}

const SWIPE_OFFSET_THRESHOLD = 90;
const SWIPE_VELOCITY_THRESHOLD = 400;

const cardVariants = {
  enter: (dir: number) => ({
    opacity: 0.35,
    x: dir === 1 ? 0 : -150,
    y: dir === 1 ? 10 : 0,
    scale: dir === 1 ? 0.96 : 0.975,
    rotate: dir === 1 ? 0 : -4,
    zIndex: 10,
  }),
  center: {
    opacity: 1,
    x: 0,
    y: 0,
    scale: 1,
    rotate: 0,
    zIndex: 20,
    transition: MAC_SPRING_SMOOTH,
  },
  exit: (dir: number) => ({
    opacity: 0,
    x: -dir * 300,
    y: 0,
    rotate: -dir * 9,
    scale: 0.96,
    zIndex: 30,
    transition: { duration: 0.34, ease: MAC_EASE },
  }),
};

interface AutoFitQuoteProps {
  text: string;
}

const AutoFitQuote: React.FC<AutoFitQuoteProps> = ({ text }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLParagraphElement>(null);

  const fitText = useCallback(() => {
    const container = containerRef.current;
    const el = textRef.current;
    if (!container || !el) return;

    const maxFont =
      text.length <= 42 ? 44 : text.length <= 80 ? 38 : text.length <= 135 ? 32 : 26;
    const minFont = 18;
    const availHeight = container.clientHeight;
    if (availHeight <= 0) return;

    let size = maxFont;
    el.style.fontSize = `${size}px`;

    while (el.scrollHeight > availHeight && size > minFont) {
      size -= 2;
      el.style.fontSize = `${size}px`;
    }
  }, [text]);

  useLayoutEffect(() => {
    fitText();
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => fitText());
    ro.observe(container);
    return () => ro.disconnect();
  }, [fitText]);

  return (
    <div ref={containerRef} className="flex-1 min-h-0 my-4 flex items-center overflow-hidden">
      <p
        ref={textRef}
        className="relative pl-[0.38em] font-serif-editorial leading-[1.15] text-[var(--text-primary)] w-full break-words"
      >
        <span aria-hidden="true" className="absolute left-0 top-0 select-none">
          “
        </span>
        {text}”
      </p>
    </div>
  );
};

interface SwipeCardProps {
  entry: Entry;
  canSwipe: boolean;
  direction: 1 | -1;
  onSwipe: (dir: 1 | -1) => void;
  onUnpin: (entry: Entry) => Promise<void>;
}

const SwipeCard: React.FC<SwipeCardProps> = ({
  entry,
  canSwipe,
  direction,
  onSwipe,
  onUnpin,
}) => {
  const [flipped, setFlipped] = useState(false);

  // Isolated motion values per card instance so exiting cards never mutate entering cards
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-260, 0, 260], [-9, 0, 9]);

  const cat = entry.category ? CATEGORY_META[entry.category] : null;
  const topBorderClass = cat ? cat.topBorder : NEUTRAL_ACCENT.topBorder;

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (!canSwipe) return;
    if (
      info.offset.x < -SWIPE_OFFSET_THRESHOLD ||
      info.velocity.x < -SWIPE_VELOCITY_THRESHOLD
    ) {
      onSwipe(1);
    } else if (
      info.offset.x > SWIPE_OFFSET_THRESHOLD ||
      info.velocity.x > SWIPE_VELOCITY_THRESHOLD
    ) {
      onSwipe(-1);
    }
  };

  return (
    <motion.div
      custom={direction}
      variants={cardVariants}
      initial="enter"
      animate="center"
      exit="exit"
      style={{ x, rotate }}
      drag={canSwipe && !flipped ? 'x' : false}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.82}
      dragTransition={{ bounceStiffness: 260, bounceDamping: 32 }}
      onDragEnd={handleDragEnd}
      whileDrag={{ cursor: 'grabbing' }}
      className={`perspective-1200 absolute inset-0 ${
        canSwipe && !flipped ? 'cursor-grab' : ''
      }`}
    >
      <motion.div
        animate={{ rotateY: flipped ? 180 : 0 }}
        transition={MAC_FLIP}
        className="preserve-3d relative w-full h-full"
      >
        {/* FRONT FACE */}
        <div
          className={`backface-hidden absolute inset-0 surface-float rounded-3xl p-7 sm:p-9 flex flex-col justify-between border-t-4 select-none ${topBorderClass}`}
        >
          <div className="flex items-center justify-between gap-2">
            {cat ? (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${cat.pillClass}`}
              >
                {entry.category === 'boundary' ? (
                  <ShieldAlert className="h-3.5 w-3.5" />
                ) : (
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: cat.dotColor }}
                  />
                )}
                {cat.label}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-mono-meta text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                <Pin className="h-3 w-3 text-[var(--accent-warm)]" /> Pinned
              </span>
            )}

            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => {
                sound.tick(360);
                onUnpin(entry);
              }}
              className="inline-flex items-center gap-1 rounded-full border border-transparent hover:border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
              title="Unpin from Home (keeps it in your Vault)"
            >
              <PinOff className="h-3.5 w-3.5" />
              <span>Unpin</span>
            </button>
          </div>

          <AutoFitQuote text={entry.statement} />

          <div className="pt-4 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3 shrink-0">
            {entry.incidents.length > 0 ? (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => {
                  sound.flip();
                  setFlipped(true);
                }}
                className="inline-flex items-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/80 px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-warm)] transition-colors cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent-warm)]" />
                Read incident
                {entry.incidents.length > 1 ? `s (${entry.incidents.length})` : ''}
                <RotateCw className="h-3 w-3 opacity-60" />
              </button>
            ) : (
              <span className="text-xs text-[var(--text-muted)] italic">
                No incident attached
              </span>
            )}

            <span className="font-mono-meta text-[11px] text-[var(--text-muted)]">
              {formatIncidentTimestamp(entry.created_at)}
            </span>
          </div>
        </div>

        {/* BACK FACE: Attached Incidents */}
        <div className="backface-hidden rotate-y-180 absolute inset-0 surface-float rounded-3xl p-7 sm:p-8 flex flex-col justify-between overflow-hidden">
          <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-[var(--border-hairline)] shrink-0">
            <span className="font-mono-meta text-xs uppercase tracking-wider text-[var(--accent-warm)]">
              Why you wrote this
            </span>
            <button
              type="button"
              onClick={() => {
                sound.flip();
                setFlipped(false);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <RotateCw className="h-3.5 w-3.5" /> Back
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto py-4 pr-1">
            {entry.incidents.map((inc, idx) => {
              const isLast = idx === entry.incidents.length - 1;
              return (
                <div key={inc.id} className={`relative pl-7 ${isLast ? 'pb-1' : 'pb-5'}`}>
                  <span
                    aria-hidden="true"
                    className={`absolute left-[9.25px] top-[14px] w-[1.5px] ${
                      isLast
                        ? 'bottom-1 bg-gradient-to-b from-[var(--border-strong)] to-transparent'
                        : 'bottom-[-2px] bg-[var(--border-strong)]'
                    }`}
                  />
                  <span
                    aria-hidden="true"
                    className="absolute left-[5px] top-[3px] h-2.5 w-2.5 rounded-full ring-4 ring-[var(--bg-elevated)] bg-amber-500"
                  />

                  <div className="flex items-center gap-1.5 text-[11px] font-mono-meta text-[var(--text-muted)]">
                    <Clock className="h-3 w-3" />
                    <span>{formatIncidentTimestamp(inc.happened_on)}</span>
                  </div>
                  {inc.title && (
                    <h4 className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                      {inc.title}
                    </h4>
                  )}
                  <p className="mt-1 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                    {inc.story}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="pt-3.5 border-t border-[var(--border-hairline)] flex items-center justify-between shrink-0 gap-3">
            <span className="text-xs text-[var(--text-muted)] italic truncate">
              “{entry.statement}”
            </span>
            <button
              type="button"
              onClick={() => {
                sound.flip();
                setFlipped(false);
              }}
              className="rounded-full border border-[var(--border-strong)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-warm)] transition-colors cursor-pointer shrink-0"
            >
              Flip back
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};

export const PinnedSwipeDeck: React.FC<PinnedSwipeDeckProps> = ({
  entries,
  maxWidthPx = 576,
  onUnpin,
  onOpenComposer,
  onJumpToVault,
}) => {
  const pinned = entries.filter((e) => e.is_pinned);
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);

  const deckMaxWidth = maxWidthPx;
  const deckHeight = Math.round(Math.min(420, Math.max(340, 320 + (maxWidthPx - 360) * 0.28)));

  const safeIndex = pinned.length > 0 ? index % pinned.length : 0;
  const current = pinned[safeIndex] || null;
  const nextCard = pinned.length > 1 ? pinned[(safeIndex + 1) % pinned.length] : null;

  const go = useCallback(
    (dir: 1 | -1) => {
      if (pinned.length <= 1) return;
      sound.tick(dir === 1 ? 540 : 460);
      setDirection(dir);
      setIndex((i) => (i + dir + pinned.length) % pinned.length);
    },
    [pinned.length]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement)?.isContentEditable) {
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        go(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        go(-1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go]);

  if (pinned.length === 0) {
    return (
      <div className="max-w-xl mx-auto pt-4">
        <div className="surface-card rounded-3xl p-10 sm:p-12 text-center">
          <div className="mx-auto h-11 w-11 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--accent-warm)] mb-4">
            <Pin className="h-5 w-5" />
          </div>
          <h2 className="font-serif-editorial text-3xl sm:text-4xl text-[var(--text-primary)]">
            Nothing pinned yet.
          </h2>
          <p className="text-sm text-[var(--text-secondary)] mt-2 max-w-sm mx-auto leading-relaxed">
            Pin anything you want to keep close. It stays right here on your swipe deck until you
            unpin it.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onOpenComposer}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] px-5 py-2.5 text-xs font-semibold hover:opacity-90 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> New Etch
            </button>
            {entries.length > 0 && (
              <button
                type="button"
                onClick={onJumpToVault}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 py-2.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-warm)] transition-colors cursor-pointer"
              >
                Pin from Vault
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="mx-auto w-full transition-[max-width] duration-150 ease-out"
      style={{ maxWidth: `${deckMaxWidth}px` }}
    >
      <div className="flex items-center justify-between mb-5 px-1">
        <div>
          <span className="font-mono-meta text-[11px] uppercase tracking-widest text-[var(--accent-warm)]">
            Pinned Deck
          </span>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            {pinned.length > 1
              ? 'Swipe left or right to cycle · Stays pinned until you unpin'
              : 'Stays pinned here until you unpin it'}
          </p>
        </div>

        <span className="font-mono-meta text-xs text-[var(--text-secondary)] rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1">
          {safeIndex + 1} / {pinned.length}
        </span>
      </div>

      {/* Swipeable Stack Container with fixed height so exiting/entering cards overlap cleanly */}
      <div
        className="relative mb-7 transition-[height] duration-150 ease-out"
        style={{ height: `${deckHeight}px` }}
      >
        {pinned.length > 2 && (
          <div className="pointer-events-none absolute inset-x-7 top-5 -bottom-4 rounded-3xl surface-card opacity-35 scale-[0.92]" />
        )}

        {nextCard && (
          <div className="pointer-events-none absolute inset-x-3 top-2.5 -bottom-2 rounded-3xl surface-card p-8 flex flex-col justify-center opacity-65 scale-[0.96]">
            <p className="font-serif-editorial text-3xl text-[var(--text-muted)]/60 line-clamp-2">
              “{nextCard.statement}”
            </p>
          </div>
        )}

        <AnimatePresence initial={false} custom={direction}>
          <SwipeCard
            key={current.id}
            entry={current}
            canSwipe={pinned.length > 1}
            direction={direction}
            onSwipe={go}
            onUnpin={onUnpin}
          />
        </AnimatePresence>
      </div>

      {/* Swipe Navigation Controls & Dot Indicators */}
      {pinned.length > 1 && (
        <div className="mt-2 flex items-center justify-center gap-4">
          <motion.button
            whileTap={{ scale: 0.92 }}
            type="button"
            onClick={() => go(-1)}
            className="h-9 w-9 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
            aria-label="Previous pinned etch"
          >
            <ChevronLeft className="h-4 w-4" />
          </motion.button>

          <div className="flex items-center gap-1.5">
            {pinned.map((item, idx) => {
              const active = idx === safeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (idx === safeIndex) return;
                    sound.tick(520);
                    setDirection(idx > safeIndex ? 1 : -1);
                    setIndex(idx);
                  }}
                  aria-label={`View pinned card ${idx + 1}`}
                  className={`h-2 rounded-full transition-all cursor-pointer ${
                    active
                      ? 'w-6 bg-[var(--accent-ink)]'
                      : 'w-2 bg-[var(--border-strong)] hover:bg-[var(--text-muted)]'
                  }`}
                />
              );
            })}
          </div>

          <motion.button
            whileTap={{ scale: 0.92 }}
            type="button"
            onClick={() => go(1)}
            className="h-9 w-9 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
            aria-label="Next pinned etch"
          >
            <ChevronRight className="h-4 w-4" />
          </motion.button>
        </div>
      )}
    </div>
  );
};
