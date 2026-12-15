import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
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
import { MAC_EASE } from '../lib/motion';
import { AutoFitQuote, FannedCardDeck, type DeckItem } from './FannedCardDeck';

interface PinnedSwipeDeckProps {
  userId: string;
  entries: Entry[];
  onUnpin: (entry: Entry) => Promise<void>;
  onOpenComposer: () => void;
  onJumpToVault: () => void;
}

interface PinnedDeckItem extends DeckItem {
  entry: Entry;
}

const UnpinButton: React.FC<{
  entry: Entry;
  onUnpin: (entry: Entry) => Promise<void>;
}> = ({ entry, onUnpin }) => {
  const [pinHover, setPinHover] = useState(false);

  return (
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
  );
};

export const PinnedSwipeDeck: React.FC<PinnedSwipeDeckProps> = ({
  userId,
  entries,
  onUnpin,
  onOpenComposer,
  onJumpToVault,
}) => {
  const pinned = useMemo(() => entries.filter((e) => e.is_pinned), [entries]);
  const deckItems: PinnedDeckItem[] = useMemo(
    () =>
      pinned.map((entry) => ({
        id: entry.id,
        hasBackFace: entry.incidents.length > 0,
        entry,
      })),
    [pinned]
  );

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

  const safeIndex =
    pinned.length > 0 ? ((index % pinned.length) + pinned.length) % pinned.length : 0;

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

      {/* Physical 2-Phase Fanned Card Deck */}
      <FannedCardDeck
        items={deckItems}
        index={safeIndex}
        onIndexChange={setIndex}
        enableKeyboard
        className="h-[380px] sm:h-[400px] mb-10 mr-7 sm:mr-10 ml-1"
        onInteract={() => {
          if (showGuide) dismissGuide();
        }}
        renderFront={({ entry }, { isFront }) => (
          <div className="p-7 sm:p-9 flex flex-col justify-between h-full">
            <AutoFitQuote text={entry.statement} />

            <div className="pt-4 border-t border-[var(--border-hairline)] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center min-h-[24px]">
                {entry.incidents.length > 0 && (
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
                {isFront && <UnpinButton entry={entry} onUnpin={onUnpin} />}
              </div>
            </div>
          </div>
        )}
        renderBack={({ entry }) => (
          <div className="p-7 sm:p-8 flex flex-col justify-between h-full overflow-hidden">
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
        )}
        overlay={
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
        }
      />
    </div>
  );
};
