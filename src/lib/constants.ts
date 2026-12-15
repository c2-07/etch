import type { Category } from '../types';

export const CATEGORY_META: Record<
  Category,
  {
    label: string;
    shortLabel: string;
    pillClass: string;
    dotColor: string;
    accentBorder: string;
    topBorder: string;
  }
> = {
  principle: {
    label: 'Principle',
    shortLabel: 'Principle',
    pillClass:
      'bg-[var(--bg-subtle)]/70 text-[var(--text-secondary)] border-[var(--border-hairline)]',
    dotColor: '#b58336',
    accentBorder: 'border-l-amber-600/45',
    topBorder: 'border-t-amber-600/65',
  },
  habit: {
    label: 'Habit',
    shortLabel: 'Habit',
    pillClass:
      'bg-[var(--bg-subtle)]/70 text-[var(--text-secondary)] border-[var(--border-hairline)]',
    dotColor: '#487a5e',
    accentBorder: 'border-l-emerald-600/45',
    topBorder: 'border-t-emerald-600/65',
  },
  boundary: {
    label: 'Boundary · Don’t Do',
    shortLabel: 'Boundary',
    pillClass:
      'bg-[var(--bg-subtle)]/70 text-[var(--text-secondary)] border-[var(--border-hairline)]',
    dotColor: '#b35a4b',
    accentBorder: 'border-l-rose-600/50',
    topBorder: 'border-t-rose-600/65',
  },
  lesson: {
    label: 'Lesson',
    shortLabel: 'Lesson',
    pillClass:
      'bg-[var(--bg-subtle)]/70 text-[var(--text-secondary)] border-[var(--border-hairline)]',
    dotColor: '#5c6f99',
    accentBorder: 'border-l-indigo-500/45',
    topBorder: 'border-t-indigo-500/65',
  },
};

export const NEUTRAL_ACCENT = {
  accentBorder: 'border-l-[var(--border-strong)]',
  topBorder: 'border-t-[var(--border-strong)]',
  dotColor: '#989085',
};

export const EXAMPLE_PROMPTS = [
  'Be good at what you do.',
  'Never reply sharply when you are tired or hungry.',
  'Walk 15 minutes without headphones before checking your phone.',
  'Do not stay in rooms just because you paid the entry price.',
];

export function formatIncidentTimestamp(isoDate: string): string {
  if (!isoDate) return '';
  // Full ISO timestamp with time
  if (isoDate.includes('T')) {
    const d = new Date(isoDate);
    if (!Number.isNaN(d.getTime())) {
      const dateStr = d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
      const timeStr = d.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
      });
      return `${dateStr} · ${timeStr}`;
    }
  }
  const parts = isoDate.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3) return isoDate;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
