import { neonStore } from './neonStore.js';

let cachedStore = null;

export function hasNeonDatabase() {
  return Boolean(process.env.DATABASE_URL || process.env.POSTGRES_URL);
}

export async function getStore() {
  if (cachedStore) return cachedStore;

  if (hasNeonDatabase()) {
    cachedStore = neonStore;
    return cachedStore;
  }

  if (process.env.VERCEL) {
    throw new Error(
      'Neon Postgres DATABASE_URL is not configured in Vercel environment variables.'
    );
  }

  const { sqliteStore } = await import('./sqliteStore.js');
  cachedStore = sqliteStore;
  return cachedStore;
}
