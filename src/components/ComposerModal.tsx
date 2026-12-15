import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Pin, ShieldAlert, CornerDownLeft } from 'lucide-react';
import type { Category, Entry } from '../types';
import { CATEGORY_META, EXAMPLE_PROMPTS } from '../lib/constants';
import { sound } from '../lib/sound';
import { MAC_SHEET } from '../lib/motion';

interface ComposerModalProps {
  open: boolean;
  editingEntry: Entry | null;
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    statement: string;
    category: Category | null;
    is_pinned: boolean;
    incident?: string;
  }) => Promise<void>;
}

export const ComposerModal: React.FC<ComposerModalProps> = ({
  open,
  editingEntry,
  onClose,
  onSave,
}) => {
  const [statement, setStatement] = useState('');
  const [incidentStory, setIncidentStory] = useState('');
  const [category, setCategory] = useState<Category | null>(null);
  const [isPinned, setIsPinned] = useState(true);

  const [promptIdx, setPromptIdx] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingEntry) {
      setStatement(editingEntry.statement);
      setCategory(editingEntry.category);
      setIsPinned(editingEntry.is_pinned);
      setIncidentStory('');
    } else {
      setStatement('');
      setIncidentStory('');
      setCategory(null);
      setIsPinned(true);
    }
    setError('');
  }, [open, editingEntry]);

  useEffect(() => {
    if (!open || editingEntry) return;
    const id = window.setInterval(() => {
      setPromptIdx((i) => (i + 1) % EXAMPLE_PROMPTS.length);
    }, 3600);
    return () => window.clearInterval(id);
  }, [open, editingEntry]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const submitForm = async () => {
    if (statement.trim().length < 2) {
      setError('Write what you want to remember.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSave({
        id: editingEntry?.id,
        statement: statement.trim(),
        category,
        is_pinned: isPinned,
        incident: !editingEntry && incidentStory.trim() ? incidentStory.trim() : undefined,
      });
      sound.anchorComplete();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save entry.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitForm();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      submitForm();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.26, ease: [0.32, 0.72, 0, 1] }}
            onClick={onClose}
            className="fixed inset-0 bg-black/40 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.965 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.975 }}
            transition={MAC_SHEET}
            onKeyDown={handleKeyDown}
            className="relative z-10 w-full max-w-lg rounded-t-3xl sm:rounded-3xl surface-float p-6"
          >
            <div className="flex items-center justify-between mb-4">
              <span className="font-mono-meta text-[11px] uppercase tracking-widest text-[var(--text-muted)]">
                {editingEntry ? 'Edit Etch' : 'New Etch'}
              </span>
              <button
                type="button"
                onClick={onClose}
                className="h-7 w-7 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Main thought — zero clutter */}
              <div>
                <textarea
                  autoFocus
                  rows={2}
                  value={statement}
                  onChange={(e) => setStatement(e.target.value)}
                  placeholder={EXAMPLE_PROMPTS[promptIdx]}
                  aria-label="What do you want to remember?"
                  className="w-full rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3 font-serif-editorial text-[1.65rem] sm:text-[1.85rem] leading-snug text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/55 outline-none focus:border-[var(--accent-warm)] focus:ring-2 focus:ring-amber-500/12 resize-none transition-all"
                />
              </div>

              {/* Optional incident — single quiet box, timestamped automatically */}
              {!editingEntry && (
                <div>
                  <textarea
                    rows={3}
                    value={incidentStory}
                    onChange={(e) => setIncidentStory(e.target.value)}
                    placeholder="Incident behind this — what happened? (optional, timestamped automatically)"
                    aria-label="Optional incident"
                    className="w-full rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/55 px-4 py-3 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/75 outline-none focus:border-[var(--accent-warm)] focus:bg-[var(--bg-surface)] resize-none transition-all"
                  />
                </div>
              )}

              {/* Optional Type pills — click again to clear */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] text-[var(--text-muted)] mr-1">Type (optional):</span>
                {(Object.keys(CATEGORY_META) as Category[]).map((catKey) => {
                  const meta = CATEGORY_META[catKey];
                  const active = category === catKey;
                  return (
                    <button
                      key={catKey}
                      type="button"
                      onClick={() => {
                        sound.tick(active ? 420 : 560);
                        setCategory(active ? null : catKey);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-all cursor-pointer ${
                        active
                          ? 'border-[var(--accent-ink)] bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                          : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {catKey === 'boundary' ? (
                        <ShieldAlert className="h-3 w-3" />
                      ) : (
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: meta.dotColor }}
                        />
                      )}
                      {meta.shortLabel}
                    </button>
                  );
                })}
              </div>

              {error && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}

              {/* Minimal footer actions */}
              <div className="flex items-center justify-between gap-3 pt-3 border-t border-[var(--border-hairline)]">
                <button
                  type="button"
                  onClick={() => {
                    sound.tick(520);
                    setIsPinned((v) => !v);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    isPinned
                      ? 'border-amber-500/35 bg-amber-500/12 text-amber-800 dark:text-amber-300'
                      : 'border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                  title="Show on your Home swipe deck"
                >
                  <Pin className={`h-3 w-3 ${isPinned ? 'fill-current' : ''}`} />
                  {isPinned ? 'Pinned to Home' : 'Pin to Home'}
                </button>

                <motion.button
                  whileTap={{ scale: 0.97 }}
                  disabled={saving}
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] px-5 py-2 text-xs font-semibold hover:opacity-92 disabled:opacity-50 cursor-pointer shadow-xs"
                >
                  <span>{saving ? 'Saving…' : editingEntry ? 'Save' : 'Etch'}</span>
                  <CornerDownLeft className="h-3 w-3 opacity-65" />
                </motion.button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
