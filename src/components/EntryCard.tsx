import React, { useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ChevronDown,
  Pin,
  Plus,
  Trash2,
  Pencil,
  Globe,
  Lock,
  ShieldAlert,
  Sparkles,
  Clock,
} from 'lucide-react';
import type { Entry } from '../types';
import {
  CATEGORY_META,
  NEUTRAL_ACCENT,
  formatIncidentTimestamp,
} from '../lib/constants';
import { sound } from '../lib/sound';

interface EntryCardProps {
  entry: Entry;
  onTogglePin: (entry: Entry) => Promise<void>;
  onEdit: (entry: Entry) => void;
  onDelete: (entry: Entry) => void;
  onAddIncident: (entryId: string, payload: { story: string }) => Promise<void>;
  onDeleteIncident: (incidentId: string) => Promise<void>;
}

export const EntryCard: React.FC<EntryCardProps> = ({
  entry,
  onTogglePin,
  onEdit,
  onDelete,
  onAddIncident,
  onDeleteIncident,
}) => {
  const [expanded, setExpanded] = useState(entry.is_pinned && entry.incidents.length > 0);
  const [addingIncident, setAddingIncident] = useState(false);
  const [incStory, setIncStory] = useState('');
  const [submittingInc, setSubmittingInc] = useState(false);
  const [spot, setSpot] = useState({ x: 50, y: 50, active: false });

  const cardRef = useRef<HTMLDivElement>(null);
  const cat = entry.category ? CATEGORY_META[entry.category] : null;
  const isBoundary = entry.category === 'boundary';
  const accentBorder = cat ? cat.accentBorder : NEUTRAL_ACCENT.accentBorder;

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

  return (
    <motion.article
      layout
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setSpot((s) => ({ ...s, active: false }))}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.18 } }}
      transition={{ type: 'spring', stiffness: 320, damping: 28 }}
      className={`group relative rounded-2xl surface-card overflow-hidden transition-colors border-l-[3.5px] ${accentBorder}`}
    >
      {/* Subtle mouse-tracked paper sheen */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          opacity: spot.active ? 1 : 0,
          background: `radial-gradient(320px circle at ${spot.x}% ${spot.y}%, rgba(194, 120, 3, 0.055), transparent 70%)`,
        }}
      />

      <div className="relative z-10 p-5 sm:p-6">
        {/* Top Metadata Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            {cat && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${cat.pillClass}`}
              >
                {isBoundary ? (
                  <ShieldAlert className="h-3 w-3" />
                ) : (
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: cat.dotColor }}
                  />
                )}
                {cat.shortLabel}
              </span>
            )}

            {entry.is_public ? (
              <span
                className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]"
                title={`Shared to Commons as ${entry.author_alias || 'You'}`}
              >
                <Globe className="h-3 w-3" /> Commons
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                <Lock className="h-2.5 w-2.5 opacity-70" /> Private
              </span>
            )}

            <span className="font-mono-meta text-[11px] text-[var(--text-muted)]">
              · {formatIncidentTimestamp(entry.created_at)}
            </span>
          </div>

          {/* Utility controls */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                sound.tick(entry.is_pinned ? 420 : 620);
                onTogglePin(entry);
              }}
              className={`h-7 px-2 rounded-lg inline-flex items-center gap-1 text-[11px] font-medium transition-colors cursor-pointer ${
                entry.is_pinned
                  ? 'text-[var(--accent-warm)] bg-amber-500/12'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
              title={entry.is_pinned ? 'Pinned on Home deck (click to unpin)' : 'Pin to Home deck'}
            >
              <Pin className={`h-3 w-3 ${entry.is_pinned ? 'fill-current' : ''}`} />
              <span className="hidden sm:inline">{entry.is_pinned ? 'Pinned' : 'Pin'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                sound.tick(520);
                onEdit(entry);
              }}
              className="h-7 w-7 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
              title="Edit"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onDelete(entry)}
              className="h-7 w-7 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-rose-600 hover:bg-rose-500/10 transition-colors cursor-pointer"
              title="Delete"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Core Thought */}
        <h3 className="mt-3.5 font-serif-editorial text-[1.75rem] sm:text-[2rem] leading-[1.15] text-[var(--text-primary)]">
          {entry.statement}
        </h3>

        {/* Footer: Incident Drawer Toggle */}
        <div className="mt-4 pt-3.5 border-t border-[var(--border-hairline)] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              sound.flip();
              setExpanded((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5 text-[var(--accent-warm)]" />
            <span>
              {entry.incidents.length === 0
                ? 'Attach an incident'
                : entry.incidents.length === 1
                  ? '1 incident attached'
                  : `${entry.incidents.length} incidents attached`}
            </span>
            <motion.span
              animate={{ rotate: expanded ? 180 : 0 }}
              transition={{ duration: 0.2 }}
              className="inline-flex"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </motion.span>
          </button>
        </div>

        {/* Expandable Incident Timeline */}
        <AnimatePresence initial={false}>
          {expanded && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden"
            >
              <div className="mt-4 pt-4 border-t border-dashed border-[var(--border-hairline)] space-y-3">
                {entry.incidents.length === 0 && !addingIncident && (
                  <p className="text-xs text-[var(--text-muted)] italic">
                    No incident attached yet. Add what happened so this never feels generic.
                  </p>
                )}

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
                              onClick={() => onDeleteIncident(inc.id)}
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
                    onClick={() => {
                      sound.tick(580);
                      setAddingIncident(true);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-warm)] hover:underline pt-1 cursor-pointer"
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
