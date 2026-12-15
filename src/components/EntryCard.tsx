import React, { useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ChevronDown,
  Pin,
  Plus,
  Trash2,
  Pencil,
  Sparkles,
  Clock,
} from 'lucide-react';
import type { Entry } from '../types';
import { formatIncidentTimestamp } from '../lib/constants';
import { sound } from '../lib/sound';
import { MAC_DRAWER, MAC_EASE, MAC_SPRING_SMOOTH } from '../lib/motion';

interface EntryCardProps {
  entry: Entry;
  showExpandGuide?: boolean;
  onDismissExpandGuide?: () => void;
  onTogglePin: (entry: Entry) => Promise<void>;
  onEdit: (entry: Entry) => void;
  onDelete: (entry: Entry) => void;
  onAddIncident: (entryId: string, payload: { story: string }) => Promise<void>;
  onDeleteIncident: (incidentId: string) => Promise<void>;
}

export const EntryCard: React.FC<EntryCardProps> = ({
  entry,
  showExpandGuide = false,
  onDismissExpandGuide,
  onTogglePin,
  onEdit,
  onDelete,
  onAddIncident,
  onDeleteIncident,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [addingIncident, setAddingIncident] = useState(false);
  const [incStory, setIncStory] = useState('');
  const [submittingInc, setSubmittingInc] = useState(false);
  const [spot, setSpot] = useState({ x: 50, y: 50, active: false });

  const cardRef = useRef<HTMLDivElement>(null);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = cardRef.current?.getBoundingClientRect();
    if (!rect) return;
    setSpot({
      x: ((e.clientX - rect.left) / rect.width) * 100,
      y: ((e.clientY - rect.top) / rect.height) * 100,
      active: true,
    });
  };

  const handleIncidentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!incStory.trim()) return;
    setSubmittingInc(true);
    try {
      await onAddIncident(entry.id, { story: incStory.trim() });
      sound.anchorComplete();
      setIncStory('');
      setAddingIncident(false);
      setExpanded(true);
    } finally {
      setSubmittingInc(false);
    }
  };

  const hasIncidents = entry.incidents.length > 0;

  return (
    <motion.article
      layout
      ref={cardRef}
      onClick={() => {
        sound.flip();
        setExpanded((v) => !v);
        onDismissExpandGuide?.();
      }}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setSpot((s) => ({ ...s, active: false }))}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.975, transition: { duration: 0.24, ease: MAC_EASE } }}
      transition={MAC_SPRING_SMOOTH}
      className="group relative rounded-2xl surface-card overflow-hidden transition-colors cursor-pointer"
    >
      {/* Subtle mouse-tracked paper sheen */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          opacity: spot.active ? 1 : 0,
          background: `radial-gradient(320px circle at ${spot.x}% ${spot.y}%, rgba(194, 120, 3, 0.055), transparent 70%)`,
        }}
      />

      {/* First-visit Vault coach overlay matching Pinned Deck style */}
      <AnimatePresence>
        {showExpandGuide && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.28, ease: MAC_EASE }}
            className="pointer-events-none absolute inset-0 z-30 rounded-2xl bg-[var(--bg-page)]/72 backdrop-blur-[2px] border border-[var(--accent-warm)]/35 px-5 py-4 flex items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <motion.div
                animate={{ y: [0, 3, 0] }}
                transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
                className="h-9 w-9 shrink-0 rounded-xl bg-[var(--bg-surface)]/95 border border-[var(--accent-warm)]/40 flex items-center justify-center text-[var(--accent-warm)] shadow-sm"
              >
                <ChevronDown className="h-4 w-4" />
              </motion.div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Click card to expand
                </p>
                <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                  Edit, delete, or view attached incidents
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                sound.tick(560);
                onDismissExpandGuide?.();
              }}
              className="pointer-events-auto rounded-full bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] px-3.5 py-1 text-[11px] font-semibold hover:opacity-90 transition-opacity cursor-pointer shrink-0"
            >
              Got it
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="relative z-10 p-5 sm:p-6">
        {/* Top Metadata Row: timestamp on left, Pin on far top right */}
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono-meta text-[11px] text-[var(--text-muted)]">
            {formatIncidentTimestamp(entry.created_at)}
          </span>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              sound.tick(entry.is_pinned ? 420 : 620);
              onTogglePin(entry);
            }}
            className={`h-7 w-7 -mr-1 rounded-lg flex items-center justify-center transition-all duration-200 cursor-pointer ${
              entry.is_pinned
                ? 'text-[var(--text-muted)]/55 bg-transparent group-hover:text-[var(--accent-warm)] group-hover:bg-[var(--bg-subtle)] focus-visible:text-[var(--accent-warm)] focus-visible:bg-[var(--bg-subtle)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100'
            }`}
            title={entry.is_pinned ? 'Pinned on Home deck (click to unpin)' : 'Pin to Home deck'}
            aria-label={entry.is_pinned ? 'Unpin' : 'Pin'}
          >
            <Pin className={`h-3.5 w-3.5 ${entry.is_pinned ? 'fill-current' : ''}`} />
          </button>
        </div>

        {/* Core Thought */}
        <h3 className="mt-3 font-serif-editorial text-[1.75rem] sm:text-[2rem] leading-[1.15] text-[var(--text-primary)]">
          {entry.statement}
        </h3>

        {/* Click-Expanded Action Bar & Incident Timeline */}
        <AnimatePresence initial={false}>
          {expanded && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={MAC_DRAWER}
              className="overflow-hidden"
            >
              {/* Action bar: incident count or "No attachment" on left, Edit & Delete on right */}
              <div className="mt-4 pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between gap-3">
                <div className="inline-flex items-center gap-1.5 text-xs min-h-[20px]">
                  {hasIncidents ? (
                    <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-secondary)]">
                      <Sparkles className="h-3.5 w-3.5 text-[var(--accent-warm)]" />
                      <span>
                        {entry.incidents.length === 1
                          ? '1 incident attached'
                          : `${entry.incidents.length} incidents attached`}
                      </span>
                      <ChevronDown className="h-3.5 w-3.5 rotate-180" />
                    </span>
                  ) : (
                    <span className="text-[var(--text-muted)]/75">No attachment</span>
                  )}
                </div>

                <div className="flex items-center gap-1 -mr-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      sound.tick(520);
                      onEdit(entry);
                    }}
                    className="h-7 w-7 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                    title="Edit"
                    aria-label="Edit"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(entry);
                    }}
                    className="h-7 w-7 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-rose-600 hover:bg-rose-500/10 transition-colors cursor-pointer"
                    title="Delete"
                    aria-label="Delete"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div
                onClick={(e) => e.stopPropagation()}
                className="mt-3.5 pt-3.5 border-t border-dashed border-[var(--border-hairline)] space-y-3 cursor-default"
              >
                {entry.incidents.length > 0 && (
                  <div className="relative">
                    {entry.incidents.map((inc, idx) => {
                      const isLast = idx === entry.incidents.length - 1;
                      return (
                        <div
                          key={inc.id}
                          className={`relative pl-7 group/inc ${isLast ? 'pb-1' : 'pb-5'}`}
                        >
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
                            className="absolute left-[5px] top-[3px] h-2.5 w-2.5 rounded-full ring-4 ring-[var(--bg-surface)] bg-amber-500"
                          />

                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-mono-meta text-[10px] text-[var(--text-muted)]">
                              <Clock className="h-2.5 w-2.5" />
                              {formatIncidentTimestamp(inc.happened_on)}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteIncident(inc.id);
                              }}
                              className="opacity-0 group-hover/inc:opacity-100 text-[11px] text-[var(--text-muted)] hover:text-rose-600 transition-opacity cursor-pointer"
                              title="Remove incident"
                            >
                              Remove
                            </button>
                          </div>

                          {inc.title && (
                            <h4 className="mt-1 text-xs font-semibold text-[var(--text-primary)]">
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
                )}

                {/* Effortless 1-field Add Incident form */}
                {!addingIncident ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      sound.tick(580);
                      setAddingIncident(true);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-warm)] hover:underline pt-0.5 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {entry.incidents.length > 0 ? 'Add another incident' : 'Attach incident'}
                  </button>
                ) : (
                  <motion.form
                    initial={{ opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    onSubmit={handleIncidentSubmit}
                    className="rounded-xl bg-[var(--bg-subtle)]/75 border border-[var(--border-hairline)] p-3 space-y-2.5"
                  >
                    <textarea
                      autoFocus
                      required
                      rows={2}
                      value={incStory}
                      onChange={(e) => setIncStory(e.target.value)}
                      placeholder="What happened? (timestamped automatically)"
                      className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-warm)] resize-none"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setAddingIncident(false)}
                        className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] px-2 py-1 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={submittingInc}
                        className="rounded-full bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] px-3.5 py-1 text-xs font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer"
                      >
                        {submittingInc ? 'Saving…' : 'Add'}
                      </button>
                    </div>
                  </motion.form>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.article>
  );
};
