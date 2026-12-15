import type { Category, Entry, User, UserStats } from '../types';

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Something went wrong. Please try again.');
  }
  return data as T;
}

export const api = {
  me: () => request<{ user: User | null; stats?: UserStats }>('/api/auth/me'),

  register: (payload: { name: string; email: string; password: string }) =>
    request<{ user: User; stats: UserStats }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    request<{ user: User; stats: UserStats }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  demoLogin: () =>
    request<{ user: User; stats: UserStats }>('/api/auth/demo', {
      method: 'POST',
    }),

  logout: () =>
    request<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
    }),

  getEntries: () =>
    request<{ entries: Entry[]; stats: UserStats }>('/api/entries'),

  createEntry: (payload: {
    statement: string;
    category?: Category | null;
    is_pinned?: boolean;
    is_public?: boolean;
    anonymous?: boolean;
    incident?: string;
  }) =>
    request<{ entry: Entry; stats: UserStats }>('/api/entries', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateEntry: (
    id: string,
    payload: Partial<{
      statement: string;
      category: Category | null;
      is_pinned: boolean;
      is_public: boolean;
      anonymous: boolean;
    }>
  ) =>
    request<{ entry: Entry; stats: UserStats }>(`/api/entries/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteEntry: (id: string) =>
    request<{ ok: boolean; stats: UserStats }>(`/api/entries/${id}`, {
      method: 'DELETE',
    }),

  addIncident: (entryId: string, payload: { story: string }) =>
    request<{ entry: Entry; stats: UserStats }>(`/api/entries/${entryId}/incidents`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteIncident: (incidentId: string) =>
    request<{ entry: Entry; stats: UserStats }>(`/api/incidents/${incidentId}`, {
      method: 'DELETE',
    }),

  getCommons: () => request<{ entries: Entry[] }>('/api/commons'),

  adoptEntry: (id: string) =>
    request<{ entry: Entry; stats: UserStats }>(`/api/commons/${id}/adopt`, {
      method: 'POST',
    }),
};
