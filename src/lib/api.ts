import type { Entry, User, UserStats } from '../types';
import { localApi } from './localApi';

type BackendMode = 'unknown' | 'remote' | 'local';
let backendMode: BackendMode = 'unknown';

class BackendUnavailableError extends Error {
  constructor() {
    super('Backend unavailable');
  }
}

async function remoteRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      ...options,
    });
  } catch {
    throw new BackendUnavailableError();
  }

  const contentType = res.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');

  // On static hosts (like Vercel without a running Express server), /api/* returns
  // HTML 404/405 or an empty non-JSON body. Detect that and fall back to local storage.
  if (!isJson) {
    throw new BackendUnavailableError();
  }

  const data = await res.json().catch(() => null);
  if (!data || typeof data !== 'object') {
    throw new BackendUnavailableError();
  }

  if (!res.ok) {
    // If we haven't confirmed a live backend yet and get a 404/405/502/503 without an API error message
    if (
      backendMode === 'unknown' &&
      (res.status === 404 || res.status === 405 || res.status === 502 || res.status === 503) &&
      !('error' in data)
    ) {
      throw new BackendUnavailableError();
    }
    backendMode = 'remote';
    throw new Error(
      typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : 'Something went wrong. Please try again.'
    );
  }

  backendMode = 'remote';
  return data as T;
}

async function withFallback<T>(
  remoteCall: () => Promise<T>,
  localCall: () => Promise<T>
): Promise<T> {
  if (backendMode === 'local') {
    return localCall();
  }
  try {
    return await remoteCall();
  } catch (err) {
    if (err instanceof BackendUnavailableError) {
      backendMode = 'local';
      return localCall();
    }
    throw err;
  }
}

export const api = {
  me: () =>
    withFallback(
      () => remoteRequest<{ user: User | null; stats?: UserStats }>('/api/auth/me'),
      () => localApi.me()
    ),

  register: (payload: { name: string; email: string; password: string }) =>
    withFallback(
      () =>
        remoteRequest<{ user: User; stats: UserStats }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => localApi.register(payload)
    ),

  login: (payload: { email: string; password: string }) =>
    withFallback(
      () =>
        remoteRequest<{ user: User; stats: UserStats }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => localApi.login(payload)
    ),

  guestStart: (payload: { name: string }) =>
    withFallback(
      () =>
        remoteRequest<{ user: User; stats: UserStats }>('/api/auth/guest', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => localApi.guestStart(payload)
    ),

  demoLogin: () =>
    withFallback(
      () =>
        remoteRequest<{ user: User; stats: UserStats }>('/api/auth/demo', {
          method: 'POST',
        }),
      () => localApi.demoLogin()
    ),

  logout: () =>
    withFallback(
      () =>
        remoteRequest<{ ok: boolean }>('/api/auth/logout', {
          method: 'POST',
        }),
      () => localApi.logout()
    ),

  getEntries: () =>
    withFallback(
      () => remoteRequest<{ entries: Entry[]; stats: UserStats }>('/api/entries'),
      () => localApi.getEntries()
    ),

  createEntry: (payload: {
    statement: string;
    is_pinned?: boolean;
    incident?: string;
  }) =>
    withFallback(
      () =>
        remoteRequest<{ entry: Entry; stats: UserStats }>('/api/entries', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => localApi.createEntry(payload)
    ),

  updateEntry: (
    id: string,
    payload: Partial<{
      statement: string;
      is_pinned: boolean;
    }>
  ) =>
    withFallback(
      () =>
        remoteRequest<{ entry: Entry; stats: UserStats }>(`/api/entries/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }),
      () => localApi.updateEntry(id, payload)
    ),

  deleteEntry: (id: string) =>
    withFallback(
      () =>
        remoteRequest<{ ok: boolean; stats: UserStats }>(`/api/entries/${id}`, {
          method: 'DELETE',
        }),
      () => localApi.deleteEntry(id)
    ),

  addIncident: (entryId: string, payload: { story: string }) =>
    withFallback(
      () =>
        remoteRequest<{ entry: Entry; stats: UserStats }>(`/api/entries/${entryId}/incidents`, {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => localApi.addIncident(entryId, payload)
    ),

  deleteIncident: (incidentId: string) =>
    withFallback(
      () =>
        remoteRequest<{ entry: Entry; stats: UserStats }>(`/api/incidents/${incidentId}`, {
          method: 'DELETE',
        }),
      () => localApi.deleteIncident(incidentId)
    ),
};
