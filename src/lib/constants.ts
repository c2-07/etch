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
      'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/25',
    dotColor: '#c27803',
    accentBorder: 'border-l-amber-600/80',
    topBorder: 'border-t-amber-600',
  },
  habit: {
    label: 'Habit',
    shortLabel: 'Habit',
    pillClass:
      'bg-emerald-600/12 text-emerald-800 dark:text-emerald-300 border-emerald-600/25',
    dotColor: '#2f6f4e',
    accentBorder: 'border-l-emerald-600/80',
    topBorder: 'border-t-emerald-600',
  },
  boundary: {
    label: 'Boundary · Don’t Do',
    shortLabel: 'Boundary',
    pillClass:
      'bg-rose-600/12 text-rose-800 dark:text-rose-300 border-rose-600/25',
    dotColor: '#b8432e',
    accentBorder: 'border-l-rose-600/85',
    topBorder: 'border-t-rose-600',
  },
  lesson: {
    label: 'Lesson',
    shortLabel: 'Lesson',
    pillClass:
      'bg-indigo-600/12 text-indigo-800 dark:text-indigo-300 border-indigo-600/25',
    dotColor: '#3b5284',
    accentBorder: 'border-l-indigo-500/80',
    topBorder: 'border-t-indigo-500',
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
