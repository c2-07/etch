import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  animate,
  motion,
  useMotionValue,
  useTransform,
  type PanInfo,
} from 'framer-motion';
import { sound } from '../lib/sound';
import { MAC_EASE, MAC_FLIP } from '../lib/motion';

export interface DeckItem {
  id: string;
  hasBackFace: boolean;
}

interface SlotPose {
  x: number;
  y: number;
  rotate: number;
  scale: number;
  opacity: number;
}

// Tight cohesive unidirectional fan slots (opaque front & top cards so text never bleeds through)
const FAN_SLOTS: [SlotPose, SlotPose, SlotPose, SlotPose] = [
  { x: 0, y: 0, rotate: 0, scale: 1, opacity: 1 },
  { x: 14, y: 6, rotate: 2.5, scale: 0.97, opacity: 1 },
  { x: 26, y: 13, rotate: 4.9, scale: 0.94, opacity: 0.92 },
  { x: 36, y: 20, rotate: 7.0, scale: 0.91, opacity: 0.78 },
];

const OUT_PHASE_MS = 215;
const IN_PHASE_MS = 320;
const DRAG_CLICK_SLOP_PX = 10;
const DRAG_COMMIT_PX = 64;
const DRAG_COMMIT_VEL = 280;
const WHEEL_COMMIT_PX = 68;
const WHEEL_COOLDOWN_MS = 460;

const OUT_EASE: [number, number, number, number] = [0.32, 0.72, 0, 1];
const IN_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function triggerHapticTick(pitch = 560) {
  sound.tick(pitch);
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate(8);
    } catch {
      // ignore unsupported vibrate calls
    }
  }
}

interface AutoFitQuoteProps {
  text: string;
  compact?: boolean;
}

export const AutoFitQuote: React.FC<AutoFitQuoteProps> = ({ text, compact = false }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLParagraphElement>(null);

  const fitText = useCallback(() => {
    const container = containerRef.current;
    const el = textRef.current;
    if (!container || !el) return;

    const maxFont = compact
      ? text.length <= 36
        ? 34
        : text.length <= 75
          ? 28
          : 23
      : text.length <= 42
        ? 44
        : text.length <= 80
          ? 38
          : text.length <= 135
            ? 32
            : 26;
    const minFont = compact ? 16 : 18;
    const availHeight = container.clientHeight;
    if (availHeight <= 0) return;

    let size = maxFont;
    el.style.fontSize = `${size}px`;

    while (el.scrollHeight > availHeight && size > minFont) {
      size -= 2;
      el.style.fontSize = `${size}px`;
    }
  }, [text, compact]);

  useLayoutEffect(() => {
    fitText();
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => fitText());
    ro.observe(container);
    return () => ro.disconnect();
  }, [fitText]);

  return (
    <div ref={containerRef} className="flex-1 min-h-0 py-3 sm:py-4 flex items-center overflow-hidden">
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

interface DeckTransition {
  kind: 'next' | 'prev';
  movingId: string;
  partnerId: string;
  phase: 'out' | 'in';
  pullPx: number;
  partnerShift: number;
}

interface DeckCardProps<T extends DeckItem> {
  item: T;
  depth: number;
  totalCount: number;
  deckHovered: boolean;
  transition: DeckTransition | null;
  liveWheelX: number;
  renderFront: (item: T, ctx: { isFront: boolean }) => React.ReactNode;
  renderBack: (item: T, ctx: { flipBack: () => void }) => React.ReactNode;
  onNext: () => void;
  onPrev: () => void;
  onFlipped?: () => void;
}

function DeckCard<T extends DeckItem>({
  item,
  depth,
  totalCount,
  deckHovered,
  transition,
  liveWheelX,
  renderFront,
  renderBack,
  onNext,
  onPrev,
  onFlipped,
}: DeckCardProps<T>) {
  const [flipped, setFlipped] = useState(false);

  const isFront = depth === 0;
  const canInteract = !transition;

  const draggedRef = useRef(false);
  const crossedThresholdRef = useRef(false);

  const dragX = useMotionValue(0);
  const dragRotate = useTransform(dragX, [-200, 0, 200], [-4.5, 0, 4.5]);

  // Reset flip when card moves off front
  useEffect(() => {
    if (!isFront && flipped) setFlipped(false);
  }, [isFront, flipped]);

  // Smoothly absorb any drag/wheel residual into the outer phase-'out' motion
  useEffect(() => {
    if (transition && Math.abs(dragX.get()) > 0.5) {
      animate(dragX, 0, { duration: OUT_PHASE_MS / 1000, ease: OUT_EASE });
    } else if (!transition && !isFront && Math.abs(dragX.get()) > 0.5) {
      dragX.set(0);
    }
  }, [transition, isFront, dragX]);

  // Reflect live MacBook trackpad horizontal two-finger scroll on front card
  useEffect(() => {
    if (!isFront || transition || flipped) return;
    if (liveWheelX !== 0) {
      dragX.set(liveWheelX);
    } else if (!draggedRef.current && Math.abs(dragX.get()) > 0.5) {
      animate(dragX, 0, { duration: 0.26, ease: MAC_EASE });
    }
  }, [isFront, transition, flipped, liveWheelX, dragX]);

  // Compute exact physical slot pose + 2-phase deck shuffle pose
  const slot = FAN_SLOTS[Math.min(depth, 3)];
  let targetX = slot.x;
  let targetY = slot.y;
  let targetRotate = slot.rotate;
  let targetScale = slot.scale;
  let targetOpacity = depth > 3 ? 0 : slot.opacity;
  let zIndex = Math.max(4, 30 - depth * 6);
  let motionDuration = IN_PHASE_MS / 1000;
  let motionEase: [number, number, number, number] = IN_EASE;

  if (!transition && deckHovered) {
    motionDuration = 0.26;
    motionEase = OUT_EASE;
    if (isFront) {
      targetY = -6;
      targetScale = 1.012;
    } else if (depth <= 3) {
      targetX = slot.x + depth * 3;
      targetY = slot.y + depth;
      targetRotate = slot.rotate + depth * 0.45;
    }
  }

  if (transition) {
    const isMoving = transition.movingId === item.id;
    const isPartner = transition.partnerId === item.id;

    if (transition.phase === 'out') {
      motionDuration = OUT_PHASE_MS / 1000;
      motionEase = OUT_EASE;

      if (transition.kind === 'next') {
        if (isMoving) {
          // Front card swings out left & dips slightly to pass cleanly behind the deck
          targetX = -transition.pullPx;
          targetY = 12;
          targetRotate = -6.5;
          targetScale = 0.92;
          targetOpacity = 1;
          zIndex = 42;
        } else if (isPartner) {
          // Next card rises & steps out right to claim the front slot
          targetX = transition.partnerShift;
          targetY = -6;
          targetRotate = 1.6;
          targetScale = 1.005;
          targetOpacity = 1;
          zIndex = 28;
        }
      } else {
        // Prev: rear card swings out from behind on the left while staying BEHIND front card
        if (isMoving) {
          targetX = -transition.pullPx;
          targetY = -8;
          targetRotate = -6.5;
          targetScale = 0.95;
          targetOpacity = 1;
          zIndex = 2;
        } else if (isPartner) {
          // Current front card dips & steps right to yield the front slot
          targetX = transition.partnerShift;
          targetY = 8;
          targetRotate = 2.4;
          targetScale = 0.975;
          targetOpacity = 1;
          zIndex = 32;
        }
      }
    } else {
      // Phase 'in': safeIndex has updated; cards settle with swapped z-order!
      motionDuration = IN_PHASE_MS / 1000;
      motionEase = IN_EASE;

      if (transition.kind === 'next') {
        if (isMoving) {
          // Old front card now tucks smoothly BEHIND the stack into the rear slot
          zIndex = 2;
        } else if (isPartner) {
          // New front card glides smoothly onto (0, 0) ON TOP
          zIndex = 36;
        }
      } else {
        if (isMoving) {
          // Pulled rear card rises ON TOP and glides onto (0, 0)
          zIndex = 42;
        } else if (isPartner) {
          // Old front card glides gently behind it into slot 1
          zIndex = 24;
        }
      }
    }
  }

  const handleDragStart = () => {
    draggedRef.current = false;
    crossedThresholdRef.current = false;
  };

  const handleDrag = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (Math.abs(info.offset.x) > DRAG_CLICK_SLOP_PX) {
      draggedRef.current = true;
    }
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
    const wasRealDrag = draggedRef.current;
    window.setTimeout(() => {
      draggedRef.current = false;
      crossedThresholdRef.current = false;
    }, 60);

    if (!wasRealDrag) {
      if (Math.abs(dragX.get()) > 0.5) {
        animate(dragX, 0, { duration: 0.18, ease: MAC_EASE });
      }
      return;
    }

    if (!canInteract || totalCount <= 1) {
      animate(dragX, 0, { duration: 0.26, ease: MAC_EASE });
      return;
    }

    if (info.offset.x < -DRAG_COMMIT_PX || info.velocity.x < -DRAG_COMMIT_VEL) {
      onNext();
    } else if (info.offset.x > DRAG_COMMIT_PX || info.velocity.x > DRAG_COMMIT_VEL) {
      onPrev();
    } else {
      animate(dragX, 0, { duration: 0.26, ease: MAC_EASE });
    }
  };

  const flipBack = useCallback(() => {
    sound.flip();
    setFlipped(false);
  }, []);

  const handleCardClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (draggedRef.current || transition) return;

    if (!isFront) {
      if (totalCount > 1) onNext();
      return;
    }

    if (flipped) {
      flipBack();
      return;
    }

    // Side regions (~22% left/right) browse prev/next; center (~56%) toggles flip
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / Math.max(1, rect.width);

    if (totalCount > 1 && relX < 0.22) {
      onPrev();
      return;
    }
    if (totalCount > 1 && relX > 0.78) {
      onNext();
      return;
    }

    if (item.hasBackFace) {
      sound.flip();
      setFlipped(true);
      onFlipped?.();
    } else if (totalCount > 1) {
      onNext();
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
      transition={{
        duration: motionDuration,
        ease: motionEase,
      }}
      style={{
        zIndex,
        transformOrigin: '45% 88%',
      }}
      className="absolute inset-0"
    >
      <motion.div
        style={{ x: dragX, rotate: dragRotate }}
        drag={isFront && canInteract && totalCount > 1 && !flipped ? 'x' : false}
        dragElastic={0.45}
        dragMomentum={false}
        onDragStart={handleDragStart}
        onDrag={handleDrag}
        onDragEnd={handleDragEnd}
        onClick={handleCardClick}
        whileDrag={{ cursor: 'grabbing' }}
        className={`perspective-1200 w-full h-full ${
          isFront
            ? item.hasBackFace || totalCount > 1
              ? 'cursor-pointer active:cursor-grabbing'
              : ''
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
            className={`group/card backface-hidden absolute inset-0 rounded-3xl flex flex-col justify-between select-none transition-shadow duration-300 ${
              isFront ? 'surface-float' : 'surface-card'
            }`}
          >
            {renderFront(item, { isFront })}
          </div>

          {/* BACK FACE */}
          <div
            onClick={(e) => {
              e.stopPropagation();
              flipBack();
            }}
            className="backface-hidden rotate-y-180 absolute inset-0 surface-float rounded-3xl flex flex-col justify-between overflow-hidden cursor-pointer select-none"
          >
            {renderBack(item, { flipBack })}
          </div>
        </motion.div>
      </motion.div>
    </motion.div>
  );
}

export interface FannedCardDeckProps<T extends DeckItem> {
  items: T[];
  index: number;
  onIndexChange: (nextIndex: number) => void;
  enableKeyboard?: boolean;
  className?: string;
  onInteract?: () => void;
  onFlipped?: () => void;
  renderFront: (item: T, ctx: { isFront: boolean }) => React.ReactNode;
  renderBack: (item: T, ctx: { flipBack: () => void }) => React.ReactNode;
  overlay?: React.ReactNode;
}

export function FannedCardDeck<T extends DeckItem>({
  items,
  index,
  onIndexChange,
  enableKeyboard = false,
  className = '',
  onInteract,
  onFlipped,
  renderFront,
  renderBack,
  overlay,
}: FannedCardDeckProps<T>) {
  const [transition, setTransition] = useState<DeckTransition | null>(null);
  const [liveWheelX, setLiveWheelX] = useState(0);
  const [deckHovered, setDeckHovered] = useState(false);

  const deckRef = useRef<HTMLDivElement | null>(null);
  const outTimerRef = useRef<number | null>(null);
  const inTimerRef = useRef<number | null>(null);
  const wheelAccumRef = useRef(0);
  const wheelResetTimerRef = useRef<number | null>(null);
  const wheelCooldownUntilRef = useRef(0);

  useEffect(() => {
    return () => {
      if (outTimerRef.current) window.clearTimeout(outTimerRef.current);
      if (inTimerRef.current) window.clearTimeout(inTimerRef.current);
      if (wheelResetTimerRef.current) window.clearTimeout(wheelResetTimerRef.current);
    };
  }, []);

  const count = items.length;
  const safeIndex = count > 0 ? ((index % count) + count) % count : 0;

  const getMotionMetrics = useCallback(() => {
    const width = deckRef.current?.clientWidth ?? 480;
    return {
      pullPx: Math.round(Math.min(320, Math.max(175, width * 0.54))),
      partnerShift: Math.round(Math.min(40, Math.max(22, width * 0.065))),
    };
  }, []);

  const goNext = useCallback(() => {
    if (count <= 1 || transition) return;
    const frontItem = items[safeIndex];
    const nextIdx = (safeIndex + 1) % count;
    const nextItem = items[nextIdx];
    if (!frontItem || !nextItem) return;

    triggerHapticTick(540);
    onInteract?.();
    setLiveWheelX(0);

    const { pullPx, partnerShift } = getMotionMetrics();
    setTransition({
      kind: 'next',
      movingId: frontItem.id,
      partnerId: nextItem.id,
      phase: 'out',
      pullPx,
      partnerShift,
    });

    outTimerRef.current = window.setTimeout(() => {
      onIndexChange(nextIdx);
      setTransition({
        kind: 'next',
        movingId: frontItem.id,
        partnerId: nextItem.id,
        phase: 'in',
        pullPx,
        partnerShift,
      });

      inTimerRef.current = window.setTimeout(() => {
        setTransition(null);
      }, IN_PHASE_MS);
    }, OUT_PHASE_MS);
  }, [count, transition, items, safeIndex, onInteract, getMotionMetrics, onIndexChange]);

  const goPrev = useCallback(() => {
    if (count <= 1 || transition) return;
    const frontItem = items[safeIndex];
    const prevIdx = (safeIndex - 1 + count) % count;
    const rearItem = items[prevIdx];
    if (!frontItem || !rearItem) return;

    triggerHapticTick(460);
    onInteract?.();
    setLiveWheelX(0);

    const { pullPx, partnerShift } = getMotionMetrics();
    setTransition({
      kind: 'prev',
      movingId: rearItem.id,
      partnerId: frontItem.id,
      phase: 'out',
      pullPx,
      partnerShift,
    });

    outTimerRef.current = window.setTimeout(() => {
      onIndexChange(prevIdx);
      setTransition({
        kind: 'prev',
        movingId: rearItem.id,
        partnerId: frontItem.id,
        phase: 'in',
        pullPx,
        partnerShift,
      });

      inTimerRef.current = window.setTimeout(() => {
        setTransition(null);
      }, IN_PHASE_MS);
    }, OUT_PHASE_MS);
  }, [count, transition, items, safeIndex, onInteract, getMotionMetrics, onIndexChange]);

  // Smooth MacBook trackpad two-finger horizontal swipe
  useEffect(() => {
    const el = deckRef.current;
    if (!el || count <= 1) return;

    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 1.15 || Math.abs(e.deltaX) < 2) {
        return;
      }

      e.preventDefault();

      const now = performance.now();
      if (now < wheelCooldownUntilRef.current || transition) {
        return;
      }

      wheelAccumRef.current += -e.deltaX * 0.72;
      const clamped = Math.max(-130, Math.min(130, wheelAccumRef.current));
      setLiveWheelX(clamped);

      if (Math.abs(clamped) >= WHEEL_COMMIT_PX) {
        wheelCooldownUntilRef.current = now + WHEEL_COOLDOWN_MS;
        const committedX = clamped;
        wheelAccumRef.current = 0;
        if (wheelResetTimerRef.current) window.clearTimeout(wheelResetTimerRef.current);

        if (committedX < 0) {
          goNext();
        } else {
          goPrev();
        }
        return;
      }

      if (wheelResetTimerRef.current) window.clearTimeout(wheelResetTimerRef.current);
      wheelResetTimerRef.current = window.setTimeout(() => {
        wheelAccumRef.current = 0;
        setLiveWheelX(0);
      }, 150);
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [count, transition, goNext, goPrev]);

  // Optional keyboard ArrowRight / ArrowLeft browsing
  useEffect(() => {
    if (!enableKeyboard) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement)?.isContentEditable) {
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enableKeyboard, goNext, goPrev]);

  return (
    <div
      ref={deckRef}
      onMouseEnter={() => setDeckHovered(true)}
      onMouseLeave={() => setDeckHovered(false)}
      className={`relative touch-pan-y ${className}`}
    >
      {/* Render in FIXED array order so React never moves DOM nodes and Framer Motion never drops frames */}
      {items.map((item, itemIdx) => {
        const depth = (itemIdx - safeIndex + count) % count;
        return (
          <DeckCard
            key={item.id}
            item={item}
            depth={depth}
            totalCount={count}
            deckHovered={deckHovered}
            transition={transition}
            liveWheelX={depth === 0 ? liveWheelX : 0}
            renderFront={renderFront}
            renderBack={renderBack}
            onNext={goNext}
            onPrev={goPrev}
            onFlipped={() => {
              onInteract?.();
              onFlipped?.();
            }}
          />
        );
      })}
      {overlay}
    </div>
  );
}
