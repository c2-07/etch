import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { BookmarkPlus, Check, Clock, ShieldAlert, User as UserIcon } from 'lucide-react';
import type { Category, Entry } from '../types';
import {
  CATEGORY_META,
  NEUTRAL_ACCENT,
  formatIncidentTimestamp,
} from '../lib/constants';
import { sound } from '../lib/sound';

interface CommonsViewProps {
  entries: Entry[];
  loading: boolean;
  onAdopt: (id: string) => Promise<void>;
}

export const CommonsView: React.FC<CommonsViewProps> = ({ entries, loading, onAdopt }) => {
  const [filter, setFilter] = useState<'all' | Category>('all');
  const [adoptingId, setAdoptingId] = useState<string | null>(null);

  const visible =
    filter === 'all' ? entries : entries.filter((e) => e.category === filter);

  const handleAdopt = async (id: string) => {
    setAdoptingId(id);
    try {
      await onAdopt(id);
      sound.anchorComplete();
    } finally {
      setAdoptingId(null);
    }
  };

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
        <div>
          <span className="font-mono-meta text-[11px] uppercase tracking-widest text-[var(--accent-warm)]">
            Shared Commons
          </span>
          <h2 className="font-serif-editorial text-3xl sm:text-4xl text-[var(--text-primary)] mt-0.5">
            Hard-won notes from other people’s lives.
          </h2>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Read the real incident behind someone’s note. Adopt any that resonate into your own
            pinned deck.
          </p>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {(['all', 'principle', 'habit', 'boundary', 'lesson'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => {
                sound.tick(520);
                setFilter(cat);
              }}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                filter === cat
                  ? 'border-[var(--accent-ink)] bg-[var(--accent-ink)] text-[var(--accent-ink-fg)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {cat === 'all' ? 'All' : CATEGORY_META[cat].shortLabel}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="surface-card rounded-2xl p-6 h-56 animate-pulse opacity-60" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="surface-card rounded-2xl p-10 text-center text-sm text-[var(--text-muted)]">
          No shared entries in this category yet.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visible.map((entry, idx) => {
            const cat = entry.category ? CATEGORY_META[entry.category] : null;
            const accentBorder = cat ? cat.accentBorder : NEUTRAL_ACCENT.accentBorder;
            const origin = entry.incidents[0];

            return (
              <motion.article
                key={entry.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.04, duration: 0.25 }}
                className={`surface-card rounded-2xl p-5 sm:p-6 flex flex-col justify-between border-l-[3.5px] ${accentBorder}`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    {cat ? (
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${cat.pillClass}`}
                      >
                        {entry.category === 'boundary' ? (
                          <ShieldAlert className="h-3 w-3" />
                        ) : (
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: cat.dotColor }}
                          />
                        )}
                        {cat.shortLabel}
                      </span>
                    ) : (
                      <span className="font-mono-meta text-[11px] text-[var(--text-muted)]">
                        Note
                      </span>
                    )}

                    <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                      <UserIcon className="h-3 w-3" />
                      {entry.author_alias || 'Anonymous'}
                    </span>
                  </div>

                  <h3 className="mt-3.5 font-serif-editorial text-2xl sm:text-[1.75rem] leading-tight text-[var(--text-primary)]">
                    “{entry.statement}”
                  </h3>

                  {origin && (
                    <div className="mt-4 rounded-xl bg-[var(--bg-subtle)]/75 border border-[var(--border-hairline)] p-3.5">
                      <div className="flex items-center gap-1.5 text-[10px] font-mono-meta text-[var(--text-muted)]">
                        <Clock className="h-2.5 w-2.5" />
                        <span>{formatIncidentTimestamp(origin.happened_on)}</span>
                      </div>
                      {origin.title && (
                        <p className="mt-1 text-xs font-semibold text-[var(--text-primary)]">
                          {origin.title}
                        </p>
                      )}
                      <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {origin.story}
                      </p>
                    </div>
                  )}
                </div>

                <div className="mt-4 pt-3.5 border-t border-[var(--border-hairline)] flex items-center justify-between">
                  <span className="font-mono-meta text-[11px] text-[var(--text-muted)]">
                    {formatIncidentTimestamp(entry.created_at)}
                  </span>

                  {entry.is_mine ? (
                    <span className="text-xs font-medium text-[var(--text-muted)]">
                      Your shared note
                    </span>
                  ) : entry.already_adopted ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600/12 border border-emerald-600/25 px-3 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                      <Check className="h-3.5 w-3.5" /> In your vault
                    </span>
                  ) : (
                    <motion.button
                      whileTap={{ scale: 0.96 }}
                      type="button"
                      disabled={adoptingId === entry.id}
                      onClick={() => handleAdopt(entry.id)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-warm)] hover:text-[var(--accent-warm)] transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      {adoptingId === entry.id ? 'Adding…' : 'Adopt to Vault'}
                    </motion.button>
                  )}
                </div>
              </motion.article>
            );
          })}
        </div>
      )}
    </div>
  );
};
