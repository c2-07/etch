import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  animate,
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

const SLIDE_PHASE_MS = 230;
const DRAG_COMMIT_PX = 64;
const DRAG_COMMIT_VEL = 280;
const WHEEL_COMMIT_PX = 68;
const WHEEL_COOLDOWN_MS = 460;

const SETTLE_TRANSITION = {
  duration: 0.38,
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
  onUnpin,
}) => {
  const [flipped, setFlipped] = useState(false);
  const [pinHover, setPinHover] = useState(false);

  const isFront = depth === 0;
  const hasIncidents = entry.incidents.length > 0;

  const draggedRef = useRef(false);
  const crossedThresholdRef = useRef(false);

  // Motion values for silky 1:1 mouse/trackpad horizontal slide on the front card
  const dragX = useMotionValue(0);
  const dragRotate = useTransform(dragX, [-200, 0, 200], [-5.5, 0, 5.5]);
  const dragOpacity = useTransform(dragX, [-180, -70, 0, 70, 180], [0.25, 0.94, 1, 0.94, 0.25]);

  useEffect(() => {
    if (!isFront) {
      if (flipped) setFlipped(false);
      dragX.set(0);
    }
  }, [isFront, flipped, dragX]);

  // Reflect live MacBook trackpad horizontal two-finger scroll directly onto front card
  useEffect(() => {
    if (!isFront || flightState || flipped) return;
    if (liveWheelX !== 0) {
      dragX.set(liveWheelX);
    } else if (!draggedRef.current && Math.abs(dragX.get()) > 0.5) {
      animate(dragX, 0, { duration: 0.32, ease: MAC_EASE });
    }
  }, [isFront, flightState, flipped, liveWheelX, dragX]);

  // Smoothly finish slide-out from current dragX when flight begins
  useEffect(() => {
    if (!flightState) {
      if (isFront) {
        dragX.set(0);
      }
      return;
    }
    if (flightState.kind === 'toBack') {
      const targetOutX =
        flightState.startX !== 0
          ? flightState.startX - flightState.dir * 95
          : -flightState.dir * 125;
      animate(dragX, targetOutX, { duration: SLIDE_PHASE_MS / 1000, ease: MAC_EASE });
    }
  }, [flightState, isFront, dragX]);

  const slot = FAN_SLOTS[Math.min(depth, 3)];
  let targetX = slot.x;
  let targetY = slot.y;
  let targetRotate = slot.rotate;
  let targetScale = slot.scale;
  let targetOpacity = depth > 3 ? 0 : slot.opacity;
  let zIndex = Math.max(1, 30 - depth * 6);

  if (flightState) {
    if (flightState.kind === 'toBack') {
      targetX =
        flightState.startX !== 0
          ? flightState.startX - flightState.dir * 95
          : -flightState.dir * 125;
      targetY = 4;
      targetRotate = -flightState.dir * 4;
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
      animate(dragX, 0, { duration: 0.32, ease: MAC_EASE });
      return;
    }

    if (info.offset.x < -DRAG_COMMIT_PX || info.velocity.x < -DRAG_COMMIT_VEL) {
      onSendToBack(1, currentX);
    } else if (info.offset.x > DRAG_COMMIT_PX || info.velocity.x > DRAG_COMMIT_VEL) {
      onBringFromBack(1, currentX);
    } else {
      animate(dragX, 0, { duration: 0.34, ease: MAC_EASE });
    }
  };

  const handleCardClick = () => {
    if (draggedRef.current) return;
    if (isFront) {
      if (hasIncidents) {
        sound.flip();
        setFlipped((f) => !f);
      } else if (totalCount > 1) {
        onSendToBack(1, 0);
      }
    } else if (totalCount > 1) {
      onSelectBehind();
    }
  };

  return (
    <motion.div
      animate={{
        x: isFront && !flightState ? undefined : targetX,
        y: targetY,
        rotate: isFront && !flightState ? undefined : targetRotate,
        scale: targetScale,
        opacity: isFront && !flightState ? undefined : targetOpacity,
      }}
      transition={
        instantRear
          ? {
              x: { duration: 0 },
              y: { duration: 0 },
              rotate: { duration: 0 },
              scale: { duration: 0 },
              opacity: { duration: 0.3, ease: MAC_EASE },
            }
          : flightState
            ? { duration: SLIDE_PHASE_MS / 1000, ease: MAC_EASE }
            : SETTLE_TRANSITION
      }
      style={{
        zIndex,
        transformOrigin: '45% 88%',
        ...(isFront && !flightState
          ? { x: dragX, rotate: dragRotate, opacity: dragOpacity }
          : {}),
      }}
      drag={isFront && canInteract && totalCount > 1 && !flipped && !flightState ? 'x' : false}
      dragElastic={0.45}
      dragMomentum={false}
      onDragStart={handleDragStart}
      onDrag={handleDrag}
      onDragEnd={handleDragEnd}
      onClick={handleCardClick}
      whileDrag={{ cursor: 'grabbing' }}
      className={`perspective-1200 absolute inset-0 ${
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
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onMouseEnter={() => setPinHover(true)}
                  onMouseLeave={() => setPinHover(false)}
                  onClick={(e) => {
                    e.stopPropagation();
                    sound.tick(360);
                    onUnpin(entry);
                  }}
                  className={`h-7 px-2 -mr-1.5 rounded-full inline-flex items-center gap-1 text-[11px] font-medium transition-all duration-200 cursor-pointer ${
                    pinHover
                      ? 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                      : 'text-[var(--text-muted)]/60 group-hover/card:text-[var(--accent-warm)]'
                  }`}
                  title="Unpin from deck (keeps it in your Vault)"
                  aria-label="Unpin from deck"
                >
                  {pinHover ? (
                    <>
                      <PinOff className="h-3.5 w-3.5" />
                      <span>Unpin</span>
                    </>
                  ) : (
                    <Pin className="h-3.5 w-3.5 fill-current" />
                  )}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* BACK FACE: Attached Incidents (click back or button to flip back) */}
        <div
          onClick={(e) => {
            e.stopPropagation();
            sound.flip();
            setFlipped(false);
          }}
          className="backface-hidden rotate-y-180 absolute inset-0 surface-float rounded-3xl p-7 sm:p-8 flex flex-col justify-between overflow-hidden"
        >
          <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-[var(--border-hairline)] shrink-0">
            <span className="font-mono-meta text-xs uppercase tracking-wider text-[var(--accent-warm)]">
              Why you wrote this
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                sound.flip();
                setFlipped(false);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <RotateCw className="h-3.5 w-3.5" /> Back
            </button>
          </div>

          <div
            onClick={(e) => e.stopPropagation()}
            className="flex-1 min-h-0 overflow-y-auto py-4 pr-1 cursor-default"
          >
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
              onClick={(e) => {
                e.stopPropagation();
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
              ? 'Swipe to browse · Click card to read incident'
              : 'Click card to read incident'}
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
            onUnpin={onUnpin}
          />
        ))}
      </div>
    </div>
  );
};
