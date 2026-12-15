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

export type FanVariant = 'peel' | 'glide' | 'arc' | 'slide';

interface SlotPose {
  x: number;
  y: number;
  rotate: number;
  scale: number;
  opacity: number;
}

interface FanConfig {
  id: FanVariant;
  label: string;
  description: string;
  /** Cohesive unidirectional fan slots so cards step smoothly forward without zig-zagging */
  slots: [SlotPose, SlotPose, SlotPose, SlotPose];
  /** Outgoing flight pose when front card leaves to back */
  outPose: (dir: 1 | -1) => {
    x: number;
    y: number;
    rotate: number;
    scale: number;
    opacity: number;
  };
  /** Incoming pull pose when rear card comes forward */
  pullPose: (dir: 1 | -1) => {
    x: number;
    y: number;
    rotate: number;
    scale: number;
    opacity: number;
  };
  /** If true, card fades out on exit & teleports silently to rear slot (zero boomerang travel) */
  fadeReinsert?: boolean;
  phaseMs: number;
  settleTransition:
    | typeof MAC_SPRING_SMOOTH
    | { duration: number; ease: typeof MAC_EASE };
}

const FAN_SLOTS_CLASSIC: [SlotPose, SlotPose, SlotPose, SlotPose] = [
  { x: 0, y: 0, rotate: 0, scale: 1, opacity: 1 },
  { x: 18, y: 7, rotate: 3.4, scale: 0.965, opacity: 0.94 },
  { x: 34, y: 15, rotate: 6.4, scale: 0.93, opacity: 0.8 },
  { x: 48, y: 23, rotate: 9.0, scale: 0.895, opacity: 0.55 },
];

const FAN_SLOTS_TIGHT: [SlotPose, SlotPose, SlotPose, SlotPose] = [
  { x: 0, y: 0, rotate: 0, scale: 1, opacity: 1 },
  { x: 14, y: 6, rotate: 2.6, scale: 0.97, opacity: 0.95 },
  { x: 26, y: 13, rotate: 5.0, scale: 0.94, opacity: 0.82 },
  { x: 36, y: 20, rotate: 7.2, scale: 0.91, opacity: 0.58 },
];

const FAN_VARIANTS: Record<FanVariant, FanConfig> = {
  peel: {
    id: 'peel',
    label: 'Peel',
    description: 'Airy peel-off with zero cross-screen boomerang',
    slots: FAN_SLOTS_CLASSIC,
    outPose: (dir) => ({
      x: -dir * 135,
      y: 8,
      rotate: -dir * 6.5,
      scale: 0.96,
      opacity: 0,
    }),
    pullPose: (dir) => ({
      x: -dir * 120,
      y: 6,
      rotate: -dir * 5.5,
      scale: 0.96,
      opacity: 0,
    }),
    fadeReinsert: true,
    phaseMs: 220,
    settleTransition: { duration: 0.36, ease: MAC_EASE },
  },
  glide: {
    id: 'glide',
    label: 'Glide',
    description: 'Gentle side glide & soft tuck behind the fan',
    slots: FAN_SLOTS_CLASSIC,
    outPose: (dir) => ({
      x: -dir * 185,
      y: 10,
      rotate: -dir * 7.5,
      scale: 0.95,
      opacity: 0.72,
    }),
    pullPose: (dir) => ({
      x: dir * 165,
      y: 8,
      rotate: dir * 6.5,
      scale: 0.95,
      opacity: 0.78,
    }),
    phaseMs: 230,
    settleTransition: MAC_SPRING_SMOOTH,
  },
  arc: {
    id: 'arc',
    label: 'Arc',
    description: 'Pivoted hand-of-cards sweep around the bottom edge',
    slots: [
      { x: 0, y: 0, rotate: 0, scale: 1, opacity: 1 },
      { x: 22, y: 9, rotate: 4.4, scale: 0.96, opacity: 0.93 },
      { x: 42, y: 19, rotate: 8.2, scale: 0.92, opacity: 0.78 },
      { x: 58, y: 29, rotate: 11.4, scale: 0.88, opacity: 0.5 },
    ],
    outPose: (dir) => ({
      x: -dir * 215,
      y: 34,
      rotate: -dir * 13,
      scale: 0.94,
      opacity: 0.35,
    }),
    pullPose: (dir) => ({
      x: dir * 190,
      y: 28,
      rotate: dir * 11,
      scale: 0.94,
      opacity: 0.5,
    }),
    fadeReinsert: true,
    phaseMs: 250,
    settleTransition: { duration: 0.4, ease: MAC_EASE },
  },
  slide: {
    id: 'slide',
    label: 'Slide',
    description: 'Tight, crisp minimal slip for fast browsing',
    slots: FAN_SLOTS_TIGHT,
    outPose: (dir) => ({
      x: -dir * 110,
      y: 3,
      rotate: -dir * 3.5,
      scale: 0.975,
      opacity: 0,
    }),
    pullPose: (dir) => ({
      x: -dir * 95,
      y: 3,
      rotate: -dir * 3,
      scale: 0.975,
      opacity: 0,
    }),
    fadeReinsert: true,
    phaseMs: 175,
    settleTransition: { duration: 0.28, ease: MAC_EASE },
  },
};

interface PinnedSwipeDeckProps {
  entries: Entry[];
  onUnpin: (entry: Entry) => Promise<void>;
  onOpenComposer: () => void;
  onJumpToVault: () => void;
}

const SWIPE_OFFSET_THRESHOLD = 80;
const SWIPE_VELOCITY_THRESHOLD = 360;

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

interface FanCardProps {
  entry: Entry;
  depth: number;
  totalCount: number;
  cfg: FanConfig;
  flightState: { kind: 'toBack' | 'toFront'; dir: 1 | -1 } | null;
  instantRear: boolean;
  canInteract: boolean;
  onSendToBack: (dir?: 1 | -1) => void;
  onBringFromBack: (dir?: 1 | -1) => void;
  onSelectBehind: () => void;
  onUnpin: (entry: Entry) => Promise<void>;
}

const FanCard: React.FC<FanCardProps> = ({
  entry,
  depth,
  totalCount,
  cfg,
  flightState,
  instantRear,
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
  const dragRotate = useTransform(dragX, [-240, 0, 240], [-8, 0, 8]);

  const slotIdx = Math.min(depth, 3);
  const slot = cfg.slots[slotIdx];

  let targetX = slot.x;
  let targetY = slot.y;
  let targetRotate = slot.rotate;
  let targetScale = slot.scale;
  let targetOpacity = depth > 3 ? 0 : slot.opacity;
  let zIndex = Math.max(1, 30 - depth * 6);

  if (flightState) {
    if (flightState.kind === 'toBack') {
      const out = cfg.outPose(flightState.dir);
      targetX = out.x;
      targetY = out.y;
      targetRotate = out.rotate;
      targetScale = out.scale;
      targetOpacity = out.opacity;
      zIndex = 40;
    } else {
      const pull = cfg.pullPose(flightState.dir);
      targetX = pull.x;
      targetY = pull.y;
      targetRotate = pull.rotate;
      targetScale = pull.scale;
      targetOpacity = pull.opacity;
      zIndex = 38;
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
        instantRear
          ? {
              x: { duration: 0 },
              y: { duration: 0 },
              rotate: { duration: 0 },
              scale: { duration: 0 },
              opacity: { duration: 0.28, ease: MAC_EASE },
            }
          : flightState
            ? { duration: cfg.phaseMs / 1000, ease: MAC_EASE }
            : cfg.settleTransition
      }
      style={{
        zIndex,
        transformOrigin: '45% 88%',
        ...(isFront && !flightState ? { x: dragX, rotate: dragRotate } : {}),
      }}
      drag={isFront && canInteract && totalCount > 1 && !flipped && !flightState ? 'x' : false}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.82}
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
  const [fanVariant, setFanVariant] = useState<FanVariant>(() => {
    try {
      const saved = localStorage.getItem('etch_fan_variant') as FanVariant | null;
      if (saved && saved in FAN_VARIANTS) return saved;
    } catch {
      // ignore
    }
    return 'peel';
  });

  const [flight, setFlight] = useState<{
    id: string;
    kind: 'toBack' | 'toFront';
    dir: 1 | -1;
  } | null>(null);
  const [reinsertedId, setReinsertedId] = useState<string | null>(null);
  const flightTimerRef = useRef<number | null>(null);
  const clearReinsertRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('etch_fan_variant', fanVariant);
    } catch {
      // ignore
    }
  }, [fanVariant]);

  useEffect(() => {
    return () => {
      if (flightTimerRef.current) window.clearTimeout(flightTimerRef.current);
      if (clearReinsertRef.current) window.clearTimeout(clearReinsertRef.current);
    };
  }, []);

  const cfg = FAN_VARIANTS[fanVariant];
  const safeIndex = pinned.length > 0 ? ((index % pinned.length) + pinned.length) % pinned.length : 0;

  const sendTopToBack = useCallback(
    (dir: 1 | -1 = 1) => {
      if (pinned.length <= 1 || flight) return;
      const topEntry = pinned[safeIndex];
      if (!topEntry) return;
      sound.tick(540);
      setFlight({ id: topEntry.id, kind: 'toBack', dir });
      flightTimerRef.current = window.setTimeout(() => {
        if (cfg.fadeReinsert) {
          setReinsertedId(topEntry.id);
          clearReinsertRef.current = window.setTimeout(() => setReinsertedId(null), 60);
        }
        setIndex((i) => (i + 1) % pinned.length);
        setFlight(null);
      }, cfg.phaseMs);
    },
    [pinned, safeIndex, flight, cfg.phaseMs, cfg.fadeReinsert]
  );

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
      }, cfg.phaseMs);
    },
    [pinned, safeIndex, flight, cfg.phaseMs]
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

  const ordered = pinned.map((_, offset) => ({
    entry: pinned[(safeIndex + offset) % pinned.length],
    depth: offset,
  }));

  return (
    <div className="mx-auto w-full">
      {/* Header: Title + Fan Variation Chooser + Counter */}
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
          {/* Fan Variation Chooser */}
          {pinned.length > 1 && (
            <div
              role="group"
              aria-label="Fan animation variation"
              className="inline-flex items-center p-0.5 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)]"
            >
              {(Object.keys(FAN_VARIANTS) as FanVariant[]).map((key) => {
                const active = fanVariant === key;
                const v = FAN_VARIANTS[key];
                return (
                  <button
                    key={key}
                    type="button"
                    title={v.description}
                    onClick={() => {
                      sound.tick(540);
                      setFanVariant(key);
                    }}
                    className={`relative z-10 isolate px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'text-[var(--text-primary)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="fan-variant-pill"
                        transition={MAC_SPRING_CONTROL}
                        className="absolute inset-0 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-2xs -z-10"
                      />
                    )}
                    {v.label}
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

      {/* Unidirectional Fanned Card Stack */}
      <div className="relative h-[380px] sm:h-[400px] mb-10 mr-8 sm:mr-12 ml-1">
        {ordered.map(({ entry, depth }) => (
          <FanCard
            key={entry.id}
            entry={entry}
            depth={depth}
            totalCount={pinned.length}
            cfg={cfg}
            flightState={flight?.id === entry.id ? { kind: flight.kind, dir: flight.dir } : null}
            instantRear={reinsertedId === entry.id}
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
