import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  animate,
  AnimatePresence,
  motion,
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
  Sparkles,
} from 'lucide-react';
import type { Entry } from '../types';
import { formatIncidentTimestamp } from '../lib/constants';
import { sound } from '../lib/sound';
import { MAC_EASE, MAC_FLIP } from '../lib/motion';

interface SlotPose {
  x: number;
  y: number;
  rotate: number;
  scale: number;
  opacity: number;
}

// Tight cohesive unidirectional fan slots (Slide style)
const FAN_SLOTS: [SlotPose, SlotPose, SlotPose, SlotPose] = [
  { x: 0, y: 0, rotate: 0, scale: 1, opacity: 1 },
  { x: 14, y: 6, rotate: 2.5, scale: 0.97, opacity: 0.95 },
  { x: 26, y: 13, rotate: 4.9, scale: 0.94, opacity: 0.82 },
  { x: 36, y: 20, rotate: 7.0, scale: 0.91, opacity: 0.56 },
];

const SLIDE_PHASE_MS = 195;
const DRAG_COMMIT_PX = 64;
const DRAG_COMMIT_VEL = 280;
const WHEEL_COMMIT_PX = 68;
const WHEEL_COOLDOWN_MS = 420;

const SETTLE_TRANSITION = {
  duration: 0.3,
  ease: MAC_EASE,
};

function triggerHapticTick(pitch = 560) {
  sound.tick(pitch);
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate(8);
    } catch {
      // ignore unsupported vibrate calls
    }
  }
}

interface PinnedSwipeDeckProps {
  userId: string;
  entries: Entry[];
  onUnpin: (entry: Entry) => Promise<void>;
  onOpenComposer: () => void;
  onJumpToVault: () => void;
}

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
    <div ref={containerRef} className="flex-1 min-h-0 py-4 flex items-center overflow-hidden">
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

interface SlideFanCardProps {
  entry: Entry;
  depth: number;
  totalCount: number;
  flightState: { kind: 'toBack' | 'toFront'; dir: 1 | -1; startX: number } | null;
  instantRear: boolean;
  canInteract: boolean;
  liveWheelX: number;
  onSendToBack: (dir?: 1 | -1, fromX?: number) => void;
  onBringFromBack: (dir?: 1 | -1, fromX?: number) => void;
  onSelectBehind: () => void;
  onFlipped?: () => void;
  onUnpin: (entry: Entry) => Promise<void>;
}

const SlideFanCard: React.FC<SlideFanCardProps> = ({
  entry,
  depth,
  totalCount,
  flightState,
  instantRear,
  canInteract,
  liveWheelX,
  onSendToBack,
  onBringFromBack,
  onSelectBehind,
  onFlipped,
  onUnpin,
}) => {
  const [flipped, setFlipped] = useState(false);
  const [pinHover, setPinHover] = useState(false);

  const isFront = depth === 0;
  const hasIncidents = entry.incidents.length > 0;

  const draggedRef = useRef(false);
  const crossedThresholdRef = useRef(false);

  // Motion values for silky 1:1 mouse/trackpad horizontal slide on the inner drag layer
  const dragX = useMotionValue(0);
  const dragRotate = useTransform(dragX, [-200, 0, 200], [-4.5, 0, 4.5]);

  useEffect(() => {
    if (!isFront && flipped) setFlipped(false);
    if (!flightState) {
      dragX.set(0);
    }
  }, [isFront, flipped, flightState, dragX]);

  // Reflect live MacBook trackpad horizontal two-finger scroll directly onto front card
  useEffect(() => {
    if (!isFront || flightState || flipped) return;
    if (liveWheelX !== 0) {
      dragX.set(liveWheelX);
    } else if (!draggedRef.current && Math.abs(dragX.get()) > 0.5) {
      animate(dragX, 0, { duration: 0.28, ease: MAC_EASE });
    }
  }, [isFront, flightState, flipped, liveWheelX, dragX]);

  const slot = FAN_SLOTS[Math.min(depth, 3)];
  let targetX = slot.x;
  let targetY = slot.y;
  let targetRotate = slot.rotate;
  let targetScale = slot.scale;
  let targetOpacity = depth > 3 ? 0 : slot.opacity;
  let zIndex = Math.max(1, 30 - depth * 6);

  if (flightState) {
    if (flightState.kind === 'toBack') {
      targetX = -flightState.dir * 110;
      targetY = 3;
      targetRotate = -flightState.dir * 3.5;
      targetScale = 0.975;
      targetOpacity = 0;
      zIndex = 40;
    } else {
      targetX = -flightState.dir * 95;
      targetY = 3;
      targetRotate = -flightState.dir * 3;
      targetScale = 0.975;
      targetOpacity = 0;
      zIndex = 38;
    }
  }

  const handleDragStart = () => {
    draggedRef.current = true;
    crossedThresholdRef.current = false;
  };

  const handleDrag = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    const over = Math.abs(info.offset.x) >= DRAG_COMMIT_PX;
    if (over && !crossedThresholdRef.current) {
      crossedThresholdRef.current = true;
      triggerHapticTick(620);
    } else if (!over && crossedThresholdRef.current) {
      crossedThresholdRef.current = false;
      triggerHapticTick(440);
    }
  };

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    const currentX = dragX.get();
    window.setTimeout(() => {
      draggedRef.current = false;
      crossedThresholdRef.current = false;
    }, 65);

    if (!canInteract || totalCount <= 1) {
      animate(dragX, 0, { duration: 0.28, ease: MAC_EASE });
      return;
    }

    if (info.offset.x < -DRAG_COMMIT_PX || info.velocity.x < -DRAG_COMMIT_VEL) {
      onSendToBack(1, currentX);
    } else if (info.offset.x > DRAG_COMMIT_PX || info.velocity.x > DRAG_COMMIT_VEL) {
      animate(dragX, 0, { duration: 0.24, ease: MAC_EASE });
      onBringFromBack(1, currentX);
    } else {
      animate(dragX, 0, { duration: 0.28, ease: MAC_EASE });
    }
  };

  const handleCardClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (draggedRef.current) return;
    if (!isFront) {
      if (totalCount > 1) onSelectBehind();
      return;
    }

    // Side regions (~22% left/right) swipe previous/next; central region (~56%) toggles flip
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / Math.max(1, rect.width);

    if (totalCount > 1 && !flipped && relX < 0.22) {
      onBringFromBack(1, 0);
      return;
    }
    if (totalCount > 1 && !flipped && relX > 0.78) {
      onSendToBack(1, 0);
      return;
    }

    if (hasIncidents) {
      sound.flip();
      setFlipped((f) => !f);
      onFlipped?.();
    } else if (totalCount > 1) {
      onSendToBack(1, 0);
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
        instantRear
          ? {
              x: { duration: 0 },
              y: { duration: 0 },
              rotate: { duration: 0 },
              scale: { duration: 0 },
              opacity: { duration: 0.28, ease: MAC_EASE },
            }
          : flightState
            ? { duration: SLIDE_PHASE_MS / 1000, ease: MAC_EASE }
            : SETTLE_TRANSITION
      }
      style={{
        zIndex,
        transformOrigin: '45% 88%',
      }}
      className="absolute inset-0"
    >
      <motion.div
        style={isFront ? { x: dragX, rotate: dragRotate } : undefined}
        drag={isFront && canInteract && totalCount > 1 && !flipped && !flightState ? 'x' : false}
        dragElastic={0.45}
        dragMomentum={false}
        onDragStart={handleDragStart}
        onDrag={handleDrag}
        onDragEnd={handleDragEnd}
        onClick={handleCardClick}
        whileDrag={{ cursor: 'grabbing' }}
        className={`perspective-1200 w-full h-full ${
          !flipped
            ? isFront
              ? hasIncidents || totalCount > 1
                ? 'cursor-pointer active:cursor-grabbing'
                : ''
              : 'cursor-pointer'
            : 'cursor-pointer'
        }`}
      >
        <motion.div
          animate={{ rotateY: flipped ? 180 : 0 }}
          transition={MAC_FLIP}
          className="preserve-3d relative w-full h-full"
        >
        {/* FRONT FACE */}
        <div
          className={`group/card backface-hidden absolute inset-0 rounded-3xl p-7 sm:p-9 flex flex-col justify-between select-none transition-shadow duration-300 ${
            isFront ? 'surface-float' : 'surface-card'
          }`}
        >
          {/* Editorial Quote — clean full focus */}
          <AutoFitQuote text={entry.statement} />

          {/* Bottom Bar: subtle incident star on left, Date + merged Pin/Unpin on far right */}
          <div className="pt-4 border-t border-[var(--border-hairline)] flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center min-h-[24px]">
              {hasIncidents && (
                <Sparkles
                  className="h-3.5 w-3.5 text-[var(--text-muted)]/60 group-hover/card:text-[var(--accent-warm)] transition-colors duration-200"
                  aria-label="Click card to read attached incident"
                />
              )}
            </div>

            <div className="flex items-center gap-2">
              <span className="font-mono-meta text-[11px] text-[var(--text-muted)]">
                {formatIncidentTimestamp(entry.created_at)}
              </span>

              {isFront && (
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.08 }}
                  whileTap={{ scale: 0.92 }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onMouseEnter={() => setPinHover(true)}
                  onMouseLeave={() => setPinHover(false)}
                  onClick={(e) => {
                    e.stopPropagation();
                    sound.tick(360);
                    onUnpin(entry);
                  }}
                  className={`h-7 w-7 -mr-1 rounded-full inline-flex items-center justify-center transition-colors duration-200 cursor-pointer ${
                    pinHover
                      ? 'bg-rose-500/15 text-rose-500 dark:text-rose-400'
                      : 'text-[var(--text-muted)]/60 group-hover/card:text-[var(--accent-warm)]'
                  }`}
                  title="Unpin from deck"
                  aria-label="Unpin from deck"
                >
                  <AnimatePresence mode="wait" initial={false}>
                    {pinHover ? (
                      <motion.span
                        key="unpin"
                        initial={{ opacity: 0, scale: 0.55, rotate: -28 }}
                        animate={{ opacity: 1, scale: 1, rotate: 0 }}
                        exit={{ opacity: 0, scale: 0.55, rotate: 24 }}
                        transition={{ duration: 0.16, ease: MAC_EASE }}
                        className="inline-flex"
                      >
                        <PinOff className="h-3.5 w-3.5" />
                      </motion.span>
                    ) : (
                      <motion.span
                        key="pin"
                        initial={{ opacity: 0, scale: 0.55, rotate: 24 }}
                        animate={{ opacity: 1, scale: 1, rotate: 0 }}
                        exit={{ opacity: 0, scale: 0.55, rotate: -28 }}
                        transition={{ duration: 0.16, ease: MAC_EASE }}
                        className="inline-flex"
                      >
                        <Pin className="h-3.5 w-3.5 fill-current" />
                      </motion.span>
                    )}
                  </AnimatePresence>
                </motion.button>
              )}
            </div>
          </div>
        </div>

        {/* BACK FACE: Attached Incidents — click anywhere to flip back */}
        <div
          onClick={(e) => {
            e.stopPropagation();
            sound.flip();
            setFlipped(false);
          }}
          className="backface-hidden rotate-y-180 absolute inset-0 surface-float rounded-3xl p-7 sm:p-8 flex flex-col justify-between overflow-hidden cursor-pointer select-none"
        >
          <div className="pb-3.5 border-b border-[var(--border-hairline)] shrink-0">
            <span className="font-mono-meta text-xs uppercase tracking-wider text-[var(--accent-warm)]">
              Why you wrote this
            </span>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto py-4 pr-1 space-y-5">
            {entry.incidents.map((inc) => (
              <div key={inc.id}>
                <div className="flex items-center gap-1.5 text-[11px] font-mono-meta text-[var(--text-muted)]">
                  <Clock className="h-3 w-3" />
                  <span>{formatIncidentTimestamp(inc.happened_on)}</span>
                </div>
                {inc.title && (
                  <h4 className="mt-1.5 text-sm font-semibold text-[var(--text-primary)]">
                    {inc.title}
                  </h4>
                )}
                <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                  {inc.story}
                </p>
              </div>
            ))}
          </div>

          <div className="pt-3.5 border-t border-[var(--border-hairline)] shrink-0">
            <span className="block text-xs text-[var(--text-muted)] italic truncate">
              “{entry.statement}”
            </span>
          </div>
        </div>
        </motion.div>
      </motion.div>
    </motion.div>
  );
};

export const PinnedSwipeDeck: React.FC<PinnedSwipeDeckProps> = ({
  userId,
  entries,
  onUnpin,
  onOpenComposer,
  onJumpToVault,
}) => {
  const pinned = entries.filter((e) => e.is_pinned);
  const [index, setIndex] = useState(0);
  const [showGuide, setShowGuide] = useState<boolean>(() => {
    try {
      return localStorage.getItem(`etch_deck_guide_${userId}`) !== '1';
    } catch {
      return false;
    }
  });

  const dismissGuide = useCallback(() => {
    setShowGuide(false);
    try {
      localStorage.setItem(`etch_deck_guide_${userId}`, '1');
    } catch {
      // ignore
    }
  }, [userId]);

  useEffect(() => {
    try {
      setShowGuide(localStorage.getItem(`etch_deck_guide_${userId}`) !== '1');
    } catch {
      setShowGuide(false);
    }
  }, [userId]);

  const [flight, setFlight] = useState<{
    id: string;
    kind: 'toBack' | 'toFront';
    dir: 1 | -1;
    startX: number;
  } | null>(null);
  const [reinsertedId, setReinsertedId] = useState<string | null>(null);
  const [liveWheelX, setLiveWheelX] = useState(0);

  const deckRef = useRef<HTMLDivElement | null>(null);
  const flightTimerRef = useRef<number | null>(null);
  const clearReinsertRef = useRef<number | null>(null);
  const wheelAccumRef = useRef(0);
  const wheelResetTimerRef = useRef<number | null>(null);
  const wheelCooldownUntilRef = useRef(0);
  const wheelDetentFiredRef = useRef(false);

  useEffect(() => {
    return () => {
      if (flightTimerRef.current) window.clearTimeout(flightTimerRef.current);
      if (clearReinsertRef.current) window.clearTimeout(clearReinsertRef.current);
      if (wheelResetTimerRef.current) window.clearTimeout(wheelResetTimerRef.current);
    };
  }, []);

  const safeIndex = pinned.length > 0 ? ((index % pinned.length) + pinned.length) % pinned.length : 0;

  const sendTopToBack = useCallback(
    (dir: 1 | -1 = 1, fromX = 0) => {
      if (pinned.length <= 1 || flight) return;
      const topEntry = pinned[safeIndex];
      if (!topEntry) return;
      triggerHapticTick(540);
      if (showGuide) dismissGuide();
      setLiveWheelX(0);
      setFlight({ id: topEntry.id, kind: 'toBack', dir, startX: fromX });
      flightTimerRef.current = window.setTimeout(() => {
        setReinsertedId(topEntry.id);
        clearReinsertRef.current = window.setTimeout(() => setReinsertedId(null), 60);
        setIndex((i) => (i + 1) % pinned.length);
        setFlight(null);
      }, SLIDE_PHASE_MS);
    },
    [pinned, safeIndex, flight]
  );

  const bringBackToFront = useCallback(
    (dir: 1 | -1 = 1, fromX = 0) => {
      if (pinned.length <= 1 || flight) return;
      const prevIdx = (safeIndex - 1 + pinned.length) % pinned.length;
      const rearEntry = pinned[prevIdx];
      if (!rearEntry) return;
      triggerHapticTick(460);
      if (showGuide) dismissGuide();
      setLiveWheelX(0);
      setFlight({ id: rearEntry.id, kind: 'toFront', dir, startX: fromX });
      flightTimerRef.current = window.setTimeout(() => {
        setIndex(prevIdx);
        setFlight(null);
      }, SLIDE_PHASE_MS);
    },
    [pinned, safeIndex, flight]
  );

  // Native smooth MacBook trackpad two-finger horizontal swipe with haptic detent & momentum guard
  useEffect(() => {
    const el = deckRef.current;
    if (!el || pinned.length <= 1) return;

    const onWheel = (e: WheelEvent) => {
      // Only intercept predominantly horizontal trackpad swipes
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 1.15 || Math.abs(e.deltaX) < 2) {
        return;
      }

      e.preventDefault();

      const now = performance.now();
      if (now < wheelCooldownUntilRef.current || flight) {
        return;
      }

      // Accumulate natural macOS trackpad delta (swiping left yields positive deltaX -> card moves left)
      wheelAccumRef.current += -e.deltaX * 0.72;
      const clamped = Math.max(-130, Math.min(130, wheelAccumRef.current));
      setLiveWheelX(clamped);

      if (Math.abs(clamped) >= WHEEL_COMMIT_PX) {
        if (!wheelDetentFiredRef.current) {
          wheelDetentFiredRef.current = true;
        }
        wheelCooldownUntilRef.current = now + WHEEL_COOLDOWN_MS;
        const committedX = clamped;
        wheelAccumRef.current = 0;
        wheelDetentFiredRef.current = false;
        if (wheelResetTimerRef.current) window.clearTimeout(wheelResetTimerRef.current);

        if (committedX < 0) {
          sendTopToBack(1, committedX);
        } else {
          bringBackToFront(1, committedX);
        }
        return;
      }

      if (wheelResetTimerRef.current) window.clearTimeout(wheelResetTimerRef.current);
      wheelResetTimerRef.current = window.setTimeout(() => {
        wheelAccumRef.current = 0;
        wheelDetentFiredRef.current = false;
        setLiveWheelX(0);
      }, 150);
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [pinned.length, flight, sendTopToBack, bringBackToFront]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement)?.isContentEditable) {
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        sendTopToBack(1, 0);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        bringBackToFront(1, 0);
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

  const ordered = pinned.map((_, offset) => ({
    entry: pinned[(safeIndex + offset) % pinned.length],
    depth: offset,
  }));

  return (
    <div className="mx-auto w-full">
      {/* Header: Clean Title + Counter */}
      <div className="flex items-center justify-between gap-3 mb-6 px-1">
        <div>
          <span className="font-mono-meta text-[11px] uppercase tracking-widest text-[var(--accent-warm)]">
            Pinned Deck
          </span>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            {pinned.length > 1
              ? 'Click edges or swipe to browse · Click center to flip'
              : 'Click card to flip'}
          </p>
        </div>

        <span className="font-mono-meta text-xs text-[var(--text-secondary)] rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 tabular-nums">
          {safeIndex + 1} / {pinned.length}
        </span>
      </div>

      {/* Smooth Slide Fanned Card Stack (supports mouse drag, trackpad two-finger swipe, peeking card click & arrow keys) */}
      <div
        ref={deckRef}
        className="relative h-[380px] sm:h-[400px] mb-10 mr-7 sm:mr-10 ml-1 touch-pan-y"
      >
        {ordered.map(({ entry, depth }) => (
          <SlideFanCard
            key={entry.id}
            entry={entry}
            depth={depth}
            totalCount={pinned.length}
            flightState={
              flight?.id === entry.id
                ? { kind: flight.kind, dir: flight.dir, startX: flight.startX }
                : null
            }
            instantRear={reinsertedId === entry.id}
            canInteract={!flight}
            liveWheelX={depth === 0 ? liveWheelX : 0}
            onSendToBack={sendTopToBack}
            onBringFromBack={bringBackToFront}
            onSelectBehind={() => sendTopToBack(1, 0)}
            onFlipped={() => {
              if (showGuide) dismissGuide();
            }}
            onUnpin={onUnpin}
          />
        ))}

        {/* First-login visual coach overlay showing Swipe (edges) & Flip (center) zones */}
        <AnimatePresence>
          {showGuide && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.28, ease: MAC_EASE }}
              className="pointer-events-none absolute inset-0 z-50 rounded-3xl overflow-hidden bg-[var(--bg-page)]/68 backdrop-blur-[2px] border border-[var(--accent-warm)]/35 flex flex-col justify-between"
            >
              {/* 3 Visual Gesture Zones */}
              <div className="flex-1 grid grid-cols-[22%_56%_22%] items-center text-center">
                {/* Left Edge Zone */}
                <div className="h-full border-r border-dashed border-[var(--accent-warm)]/35 flex flex-col items-center justify-center gap-1.5 px-2">
                  <motion.div
                    animate={{ x: [0, -5, 0] }}
                    transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
                    className="h-8 w-8 rounded-full bg-[var(--bg-surface)]/90 border border-[var(--border-hairline)] flex items-center justify-center text-[var(--accent-warm)] shadow-xs"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </motion.div>
                  <span className="font-mono-meta text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                    Prev
                  </span>
                </div>

                {/* Center Flip Zone */}
                <div className="h-full flex flex-col items-center justify-center gap-2 px-4">
                  <motion.div
                    animate={{ rotateY: [0, 180, 360] }}
                    transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
                    className="h-10 w-10 rounded-2xl bg-[var(--bg-surface)]/95 border border-[var(--accent-warm)]/40 flex items-center justify-center text-[var(--accent-warm)] shadow-sm"
                  >
                    <RotateCw className="h-4 w-4" />
                  </motion.div>
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      Click center to flip
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      Read the incident behind the thought
                    </p>
                  </div>
                </div>

                {/* Right Edge Zone */}
                <div className="h-full border-l border-dashed border-[var(--accent-warm)]/35 flex flex-col items-center justify-center gap-1.5 px-2">
                  <motion.div
                    animate={{ x: [0, 5, 0] }}
                    transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
                    className="h-8 w-8 rounded-full bg-[var(--bg-surface)]/90 border border-[var(--border-hairline)] flex items-center justify-center text-[var(--accent-warm)] shadow-xs"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </motion.div>
                  <span className="font-mono-meta text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                    Next
                  </span>
                </div>
              </div>

              {/* Bottom Dismiss Bar */}
              <div className="pointer-events-auto px-5 py-3 border-t border-[var(--border-hairline)]/80 bg-[var(--bg-surface)]/90 flex items-center justify-between gap-3">
                <span className="text-[11px] text-[var(--text-secondary)]">
                  Swipe or click either side to browse cards
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    sound.tick(560);
                    dismissGuide();
                  }}
                  className="rounded-full bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] px-3.5 py-1 text-[11px] font-semibold hover:opacity-90 transition-opacity cursor-pointer shrink-0"
                >
                  Got it
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
