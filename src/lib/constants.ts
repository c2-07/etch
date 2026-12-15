export const EXAMPLE_PROMPTS = [
  'Be good at what you do.',
  'Never reply sharply when you are tired or hungry.',
  'Walk 15 minutes without headphones before checking your phone.',
  'Do not stay in rooms just because you paid the entry price.',
];

export function formatIncidentTimestamp(isoDate: string): string {
  if (!isoDate) return '';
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
