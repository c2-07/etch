import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  motion,
  useMotionValue,
  useTransform,
  type PanInfo,
} from 'framer-motion';
import {
  Clock,
  Pin,
  PinOff,
  Plus,
  RotateCw,
  Sparkles,
} from 'lucide-react';
import type { Entry } from '../types';
import { formatIncidentTimestamp } from '../lib/constants';
import { sound } from '../lib/sound';
import { MAC_EASE, MAC_FLIP, MAC_SPRING_CONTROL, MAC_SPRING_SMOOTH } from '../lib/motion';

export type DeckStyle = 'tuck' | 'fan' | 'lift' | 'toss';

interface SlotPose {
  x: number;
  y: number;
  rotate: number;
  scale: number;
  opacity: number;
}

interface StyleConfig {
  id: DeckStyle;
  label: string;
  description: string;
  /** Resting poses for depth 0 (top), 1, 2, 3+ */
  slots: [SlotPose, SlotPose, SlotPose, SlotPose];
  /** Mid-flight pose when pulling top card out to send behind */
  outPose: (dir: 1 | -1) => { x: number; y: number; rotate: number; scale: number };
  /** Mid-flight pose when pulling back card out to bring to front */
  pullPose: (dir: 1 | -1) => { x: number; y: number; rotate: number; scale: number };
  phaseMs: number;
  settleTransition:
    | typeof MAC_SPRING_SMOOTH
    | { type: 'spring'; stiffness: number; damping: number; mass: number };
}

const DECK_STYLES: Record<DeckStyle, StyleConfig> = {
  tuck: {
    id: 'tuck',
    label: 'Tuck',
    description: 'Classic playing-card shuffle to the back',
    slots: [
      { x: 0, y: 0, rotate: 0, scale: 1, opacity: 1 },
      { x: 18, y: 10, rotate: 3.4, scale: 0.96, opacity: 0.94 },
      { x: -14, y: 18, rotate: -2.8, scale: 0.92, opacity: 0.82 },
      { x: 6, y: 24, rotate: 1.5, scale: 0.88, opacity: 0.55 },
    ],
    outPose: (dir) => ({ x: -dir * 235, y: -10, rotate: -dir * 11, scale: 0.96 }),
    pullPose: (dir) => ({ x: dir * 215, y: -8, rotate: dir * 9, scale: 0.96 }),
    phaseMs: 210,
    settleTransition: MAC_SPRING_SMOOTH,
  },
  fan: {
    id: 'fan',
    label: 'Fan',
    description: 'Hand-of-cards fanned arc',
    slots: [
      { x: 0, y: 0, rotate: 0, scale: 1, opacity: 1 },
      { x: 30, y: 10, rotate: 5.5, scale: 0.955, opacity: 0.94 },
      { x: -26, y: 14, rotate: -5, scale: 0.915, opacity: 0.82 },
      { x: 16, y: 20, rotate: 3, scale: 0.875, opacity: 0.55 },
    ],
    outPose: (dir) => ({ x: -dir * 265, y: 26, rotate: -dir * 18, scale: 0.95 }),
    pullPose: (dir) => ({ x: dir * 245, y: 22, rotate: dir * 15, scale: 0.95 }),
    phaseMs: 220,
    settleTransition: MAC_SPRING_SMOOTH,
  },
  lift: {
    id: 'lift',
    label: 'Lift',
    description: 'Vertical peel and tuck underneath',
    slots: [
      { x: 0, y: 0, rotate: 0, scale: 1, opacity: 1 },
      { x: 8, y: 16, rotate: 2.1, scale: 0.96, opacity: 0.94 },
      { x: -8, y: 28, rotate: -2.1, scale: 0.92, opacity: 0.82 },
      { x: 4, y: 38, rotate: 1.2, scale: 0.88, opacity: 0.55 },
    ],
    outPose: (dir) => ({ x: -dir * 45, y: -155, rotate: -dir * 5, scale: 0.93 }),
    pullPose: (dir) => ({ x: dir * 45, y: 135, rotate: dir * 4, scale: 0.93 }),
    phaseMs: 215,
    settleTransition: MAC_SPRING_SMOOTH,
  },
  toss: {
    id: 'toss',
    label: 'Toss',
    description: 'Crisp springy desk-card flick',
    slots: [
      { x: 0, y: 0, rotate: 0, scale: 1, opacity: 1 },
      { x: -16, y: 10, rotate: -3.8, scale: 0.96, opacity: 0.94 },
      { x: 20, y: 16, rotate: 4.2, scale: 0.92, opacity: 0.82 },
      { x: -8, y: 23, rotate: -2, scale: 0.88, opacity: 0.55 },
    ],
    outPose: (dir) => ({ x: -dir * 285, y: -24, rotate: -dir * 16, scale: 0.95 }),
    pullPose: (dir) => ({ x: dir * 255, y: -18, rotate: dir * 14, scale: 0.95 }),
    phaseMs: 185,
    settleTransition: { type: 'spring', stiffness: 320, damping: 24, mass: 0.85 },
  },
};

interface PinnedSwipeDeckProps {
  entries: Entry[];
  onUnpin: (entry: Entry) => Promise<void>;
  onOpenComposer: () => void;
  onJumpToVault: () => void;
}

const SWIPE_OFFSET_THRESHOLD = 85;
const SWIPE_VELOCITY_THRESHOLD = 380;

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

interface PhysicalCardProps {
  entry: Entry;
  depth: number;
  totalCount: number;
  styleCfg: StyleConfig;
  flightState: { kind: 'toBack' | 'toFront'; dir: 1 | -1 } | null;
  canInteract: boolean;
  onSendToBack: (dir?: 1 | -1) => void;
  onBringFromBack: (dir?: 1 | -1) => void;
  onSelectBehind: () => void;
  onUnpin: (entry: Entry) => Promise<void>;
}

const PhysicalCard: React.FC<PhysicalCardProps> = ({
  entry,
  depth,
  totalCount,
  styleCfg,
  flightState,
  canInteract,
  onSendToBack,
  onBringFromBack,
  onSelectBehind,
  onUnpin,
}) => {
  const [flipped, setFlipped] = useState(false);
  const draggedRef = useRef(false);

  const isFront = depth === 0;

  useEffect(() => {
    if (!isFront && flipped) setFlipped(false);
  }, [isFront, flipped]);

  const dragX = useMotionValue(0);
  const dragRotate = useTransform(dragX, [-260, 0, 260], [-10, 0, 10]);

  const slotIdx = Math.min(depth, 3);
  const slot = styleCfg.slots[slotIdx];

  // Compute target pose & z-index
  let targetX = slot.x;
  let targetY = slot.y;
  let targetRotate = slot.rotate;
  let targetScale = slot.scale;
  let targetOpacity = depth > 3 ? 0 : slot.opacity;
  let zIndex = Math.max(1, 30 - depth * 6);

  if (flightState) {
    if (flightState.kind === 'toBack') {
      const out = styleCfg.outPose(flightState.dir);
      targetX = out.x;
      targetY = out.y;
      targetRotate = out.rotate;
      targetScale = out.scale;
      targetOpacity = 0.96;
      zIndex = 40;
    } else {
      const pull = styleCfg.pullPose(flightState.dir);
      targetX = pull.x;
      targetY = pull.y;
      targetRotate = pull.rotate;
      targetScale = pull.scale;
      targetOpacity = 0.96;
      zIndex = 5;
    }
  }

  const handleDragStart = () => {
    draggedRef.current = true;
  };

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    window.setTimeout(() => {
      draggedRef.current = false;
    }, 60);

    if (!canInteract || totalCount <= 1) return;

    if (
      info.offset.x < -SWIPE_OFFSET_THRESHOLD ||
      info.velocity.x < -SWIPE_VELOCITY_THRESHOLD
    ) {
      onSendToBack(1);
    } else if (
      info.offset.x > SWIPE_OFFSET_THRESHOLD ||
      info.velocity.x > SWIPE_VELOCITY_THRESHOLD
    ) {
      onBringFromBack(1);
    }
  };

  const handleCardClick = () => {
    if (draggedRef.current || flipped || totalCount <= 1) return;
    if (isFront) {
      onSendToBack(1);
    } else {
      onSelectBehind();
    }
  };

  return (
    <motion.div
      animate={{
        x: targetX,
        y: targetY,
        rotate: targetRotate,
        scale: targetScale,
        opacity: targetOpacity,
      }}
      transition={
        flightState
          ? { duration: styleCfg.phaseMs / 1000, ease: MAC_EASE }
          : styleCfg.settleTransition
      }
      style={{
        zIndex,
        ...(isFront && !flightState ? { x: dragX, rotate: dragRotate } : {}),
      }}
      drag={isFront && canInteract && totalCount > 1 && !flipped && !flightState ? 'x' : false}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.85}
      dragTransition={{ bounceStiffness: 260, bounceDamping: 32 }}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onClick={handleCardClick}
      whileDrag={{ cursor: 'grabbing' }}
      className={`perspective-1200 absolute inset-0 ${
        totalCount > 1 && !flipped
          ? isFront
            ? 'cursor-pointer active:cursor-grabbing'
            : 'cursor-pointer'
          : ''
      }`}
    >
      <motion.div
        animate={{ rotateY: flipped ? 180 : 0 }}
        transition={MAC_FLIP}
        className="preserve-3d relative w-full h-full"
      >
        {/* FRONT FACE */}
        <div
          className={`backface-hidden absolute inset-0 rounded-3xl p-7 sm:p-9 flex flex-col justify-between select-none transition-shadow duration-300 ${
            isFront ? 'surface-float' : 'surface-card'
          }`}
        >
          <div className="flex items-center justify-between gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 font-mono-meta text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
              <Pin className="h-3 w-3 text-[var(--accent-warm)]" /> Pinned
            </span>

            {isFront && (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  sound.tick(360);
                  onUnpin(entry);
                }}
                className="inline-flex items-center gap-1 rounded-full border border-transparent hover:border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                title="Unpin from Home (keeps it in your Vault)"
              >
                <PinOff className="h-3.5 w-3.5" />
                <span>Unpin</span>
              </button>
            )}
          </div>

          <AutoFitQuote text={entry.statement} />

          <div className="pt-4 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3 shrink-0">
            {entry.incidents.length > 0 ? (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!isFront) return;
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
        <div
          onClick={(e) => e.stopPropagation()}
          className="backface-hidden rotate-y-180 absolute inset-0 surface-float rounded-3xl p-7 sm:p-8 flex flex-col justify-between overflow-hidden"
        >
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
  onUnpin,
  onOpenComposer,
  onJumpToVault,
}) => {
  const pinned = entries.filter((e) => e.is_pinned);
  const [index, setIndex] = useState(0);
  const [deckStyle, setDeckStyle] = useState<DeckStyle>(() => {
    try {
      const saved = localStorage.getItem('etch_deck_style') as DeckStyle | null;
      if (saved && saved in DECK_STYLES) return saved;
    } catch {
      // ignore
    }
    return 'tuck';
  });

  const [flight, setFlight] = useState<{
    id: string;
    kind: 'toBack' | 'toFront';
    dir: 1 | -1;
  } | null>(null);
  const flightTimerRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('etch_deck_style', deckStyle);
    } catch {
      // ignore
    }
  }, [deckStyle]);

  useEffect(() => {
    return () => {
      if (flightTimerRef.current) window.clearTimeout(flightTimerRef.current);
    };
  }, []);

  const styleCfg = DECK_STYLES[deckStyle];
  const safeIndex = pinned.length > 0 ? ((index % pinned.length) + pinned.length) % pinned.length : 0;

  // Send top card physically out, then drop behind to the back of the deck
  const sendTopToBack = useCallback(
    (dir: 1 | -1 = 1) => {
      if (pinned.length <= 1 || flight) return;
      const topEntry = pinned[safeIndex];
      if (!topEntry) return;
      sound.tick(540);
      setFlight({ id: topEntry.id, kind: 'toBack', dir });
      flightTimerRef.current = window.setTimeout(() => {
        setIndex((i) => (i + 1) % pinned.length);
        setFlight(null);
      }, styleCfg.phaseMs);
    },
    [pinned, safeIndex, flight, styleCfg.phaseMs]
  );

  // Pull the rear card out from behind and swing it onto the front of the deck
  const bringBackToFront = useCallback(
    (dir: 1 | -1 = 1) => {
      if (pinned.length <= 1 || flight) return;
      const prevIdx = (safeIndex - 1 + pinned.length) % pinned.length;
      const rearEntry = pinned[prevIdx];
      if (!rearEntry) return;
      sound.tick(460);
      setFlight({ id: rearEntry.id, kind: 'toFront', dir });
      flightTimerRef.current = window.setTimeout(() => {
        setIndex(prevIdx);
        setFlight(null);
      }, styleCfg.phaseMs);
    },
    [pinned, safeIndex, flight, styleCfg.phaseMs]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement)?.isContentEditable) {
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        sendTopToBack(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        bringBackToFront(1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sendTopToBack, bringBackToFront]);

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
            Pin anything you want to keep close. It stays right here on your deck until you unpin
            it.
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

  // Order cards starting from safeIndex, keeping stable React keys by entry.id
  const ordered = pinned.map((_, offset) => ({
    entry: pinned[(safeIndex + offset) % pinned.length],
    depth: offset,
  }));

  return (
    <div className="mx-auto w-full">
      {/* Header: Title + Animation Style Chooser + Counter */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6 px-1">
        <div>
          <span className="font-mono-meta text-[11px] uppercase tracking-widest text-[var(--accent-warm)]">
            Pinned Deck
          </span>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            {pinned.length > 1
              ? 'Click or swipe card to shuffle · Swipe right to bring back'
              : 'Stays pinned here until you unpin it'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Card Animation Style Chooser */}
          {pinned.length > 1 && (
            <div
              role="group"
              aria-label="Card shuffle animation style"
              className="inline-flex items-center p-0.5 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)]"
            >
              {(Object.keys(DECK_STYLES) as DeckStyle[]).map((styleKey) => {
                const active = deckStyle === styleKey;
                const cfg = DECK_STYLES[styleKey];
                return (
                  <button
                    key={styleKey}
                    type="button"
                    title={cfg.description}
                    onClick={() => {
                      sound.tick(540);
                      setDeckStyle(styleKey);
                    }}
                    className={`relative z-10 isolate px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'text-[var(--text-primary)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="deck-style-pill"
                        transition={MAC_SPRING_CONTROL}
                        className="absolute inset-0 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-2xs -z-10"
                      />
                    )}
                    {cfg.label}
                  </button>
                );
              })}
            </div>
          )}

          <span className="font-mono-meta text-xs text-[var(--text-secondary)] rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 tabular-nums">
            {safeIndex + 1} / {pinned.length}
          </span>
        </div>
      </div>

      {/* Real Physical Stacked Cards — cards behind visibly peek & tilt */}
      <div className="relative h-[380px] sm:h-[400px] mb-8 mx-2 sm:mx-4">
        {ordered.map(({ entry, depth }) => (
          <PhysicalCard
            key={entry.id}
            entry={entry}
            depth={depth}
            totalCount={pinned.length}
            styleCfg={styleCfg}
            flightState={flight?.id === entry.id ? { kind: flight.kind, dir: flight.dir } : null}
            canInteract={!flight}
            onSendToBack={sendTopToBack}
            onBringFromBack={bringBackToFront}
            onSelectBehind={() => sendTopToBack(1)}
            onUnpin={onUnpin}
          />
        ))}
      </div>
    </div>
  );
};
