import type { Entry, User, UserStats } from '../types';
import { localApi } from './localApi';

type SessionMode = 'remote' | 'local';
let activeMode: SessionMode = 'remote';

export class ApiError extends Error {
  code?: string;
  status?: number;

  constructor(message: string, opts?: { code?: string; status?: number }) {
    super(message);
    this.name = 'ApiError';
    this.code = opts?.code;
    this.status = opts?.status;
  }
}

async function remoteRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await res.json().catch(() => ({}))
    : {};

  if (!res.ok) {
    throw new ApiError(
      typeof data?.error === 'string' && data.error
        ? data.error
        : 'Something went wrong. Please try again.',
      {
        code: typeof data?.code === 'string' ? data.code : undefined,
        status: res.status,
      }
    );
  }

  return data as T;
}

export type OtpPurpose = 'signup' | 'reset';

export const api = {
  async me(): Promise<{ user: User | null; stats?: UserStats }> {
    // 1. Check cloud/server account session (Neon Postgres) first
    try {
      const res = await remoteRequest<{ user: User | null; stats?: UserStats }>('/api/auth/me');
      if (res.user) {
        activeMode = 'remote';
        return res;
      }
    } catch {
      // Server unavailable or offline; check local guest session below
    }

    // 2. Fall back to browser-local guest session (for name-only users without login creds)
    const localRes = await localApi.me();
    if (localRes.user) {
      activeMode = 'local';
      return localRes;
    }

    return { user: null };
  },

  async requestOtp(payload: {
    email: string;
    purpose: OtpPurpose;
  }): Promise<{ ok: boolean; expiresInSeconds: number }> {
    return remoteRequest<{ ok: boolean; expiresInSeconds: number }>('/api/auth/otp/request', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async verifySignupOtp(payload: {
    email: string;
    code: string;
  }): Promise<{ user: User; stats: UserStats; needsPassword: boolean }> {
    const res = await remoteRequest<{ user: User; stats: UserStats; needsPassword: boolean }>(
      '/api/auth/otp/verify',
      {
        method: 'POST',
        body: JSON.stringify({ ...payload, purpose: 'signup' }),
      }
    );
    await localApi.logout().catch(() => {});
    activeMode = 'remote';
    return res;
  },

  async verifyResetOtp(payload: {
    email: string;
    code: string;
  }): Promise<{ ok: boolean; resetToken: string }> {
    return remoteRequest<{ ok: boolean; resetToken: string }>('/api/auth/otp/verify', {
      method: 'POST',
      body: JSON.stringify({ ...payload, purpose: 'reset' }),
    });
  },

  async setInitialPassword(payload: {
    password: string;
    name?: string;
  }): Promise<{ user: User; stats: UserStats }> {
    const res = await remoteRequest<{ user: User; stats: UserStats }>('/api/auth/password/set', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    activeMode = 'remote';
    return res;
  },

  async resetPassword(payload: {
    email: string;
    resetToken: string;
    newPassword: string;
  }): Promise<{ user: User; stats: UserStats }> {
    const res = await remoteRequest<{ user: User; stats: UserStats }>('/api/auth/password/reset', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    await localApi.logout().catch(() => {});
    activeMode = 'remote';
    return res;
  },

  async login(payload: {
    email: string;
    password: string;
  }): Promise<{ user: User; stats: UserStats }> {
    const res = await remoteRequest<{ user: User; stats: UserStats }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    await localApi.logout().catch(() => {});
    activeMode = 'remote';
    return res;
  },

  // Name-only guests stay instant and private in local browser storage
  async guestStart(payload: { name: string }): Promise<{ user: User; stats: UserStats }> {
    const res = await localApi.guestStart(payload);
    activeMode = 'local';
    return res;
  },

  async logout(): Promise<{ ok: boolean }> {
    if (activeMode === 'remote') {
      await remoteRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }).catch(() => {});
    }
    await localApi.logout().catch(() => {});
    activeMode = 'remote';
    return { ok: true };
  },

  getEntries: () =>
    activeMode === 'local'
      ? localApi.getEntries()
      : remoteRequest<{ entries: Entry[]; stats: UserStats }>('/api/entries'),

  createEntry: (payload: {
    statement: string;
    is_pinned?: boolean;
    incident?: string;
  }) =>
    activeMode === 'local'
      ? localApi.createEntry(payload)
      : remoteRequest<{ entry: Entry; stats: UserStats }>('/api/entries', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  updateEntry: (
    id: string,
    payload: Partial<{
      statement: string;
      is_pinned: boolean;
    }>
  ) =>
    activeMode === 'local'
      ? localApi.updateEntry(id, payload)
      : remoteRequest<{ entry: Entry; stats: UserStats }>(`/api/entries/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }),

  deleteEntry: (id: string) =>
    activeMode === 'local'
      ? localApi.deleteEntry(id)
      : remoteRequest<{ ok: boolean; stats: UserStats }>(`/api/entries/${id}`, {
          method: 'DELETE',
        }),

  addIncident: (entryId: string, payload: { story: string }) =>
    activeMode === 'local'
      ? localApi.addIncident(entryId, payload)
      : remoteRequest<{ entry: Entry; stats: UserStats }>(`/api/entries/${entryId}/incidents`, {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  deleteIncident: (incidentId: string) =>
    activeMode === 'local'
      ? localApi.deleteIncident(incidentId)
      : remoteRequest<{ entry: Entry; stats: UserStats }>(`/api/incidents/${incidentId}`, {
          method: 'DELETE',
        }),
};
