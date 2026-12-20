import type { Entry, Incident, User, UserStats } from '../types';

const STORAGE_KEY = 'etch_local_db_v1';

interface StoredUser extends User {
  email?: string;
  passwordHash: string;
}

interface LocalStore {
  users: StoredUser[];
  currentUserId: string | null;
  entries: Entry[];
}

let memoryStore: LocalStore = {
  users: [],
  currentUserId: null,
  entries: [],
};

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

async function hashSecret(secret: string, salt: string): Promise<string> {
  const input = `${salt}:${secret}`;
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    const data = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', data);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `${salt}:${hex}`;
  }
  // Fallback deterministic hash for non-secure contexts
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${salt}:${(h >>> 0).toString(16).padStart(8, '0')}`;
}

async function verifySecret(secret: string, stored: string): Promise<boolean> {
  const [salt] = stored.split(':');
  if (!salt) return false;
  const computed = await hashSecret(secret, salt);
  return computed === stored;
}

const MAX_USERNAME_LENGTH = 32;

function isEmailLike(value: string): boolean {
  const s = value.trim().toLowerCase();
  return s.includes('@') && !s.endsWith('@local.etch');
}

function emailToUsername(raw: string): string {
  const normalized = raw.trim().toLowerCase();
  const atIdx = normalized.indexOf('@');
  const local = atIdx >= 0 ? normalized.slice(0, atIdx) : normalized;

  let cleaned = local
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_USERNAME_LENGTH);

  if (cleaned.length === 0) {
    cleaned = 'user';
  } else if (cleaned.length < 2) {
    cleaned = `${cleaned}_1`;
  }
  return cleaned;
}

function resolveUniqueUsername(raw: string, taken: Set<string>): string {
  const base = emailToUsername(raw);
  if (!taken.has(base)) return base;

  let n = 2;
  while (true) {
    const suffix = `_${n}`;
    const candidate = `${base.slice(0, MAX_USERNAME_LENGTH - suffix.length)}${suffix}`;
    if (!taken.has(candidate)) return candidate;
    n += 1;
  }
}

function migrateLocalUsers(users: StoredUser[]): { users: StoredUser[]; changed: boolean } {
  const taken = new Set<string>();
  for (const u of users) {
    const raw = (u.username || u.email || '').trim().toLowerCase();
    if (raw && !isEmailLike(raw)) {
      taken.add(raw);
    }
  }

  let changed = false;
  const nextUsers = users.map((u) => {
    const raw = (u.username || u.email || '').trim().toLowerCase();
    if (!isEmailLike(raw)) {
      if (u.email !== undefined) {
        changed = true;
        const { email: _ignored, ...rest } = u;
        return rest;
      }
      return u;
    }

    changed = true;
    const nextUsername = resolveUniqueUsername(raw, taken);
    taken.add(nextUsername);
    const nextName = u.name.trim().toLowerCase() === raw ? nextUsername : u.name;
    const { email: _ignored, ...rest } = u;
    return {
      ...rest,
      username: nextUsername,
      name: nextName,
    };
  });

  return { users: nextUsers, changed };
}

function readStore(): LocalStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return memoryStore;
    const parsed = JSON.parse(raw) as Partial<LocalStore>;
    const rawUsers = Array.isArray(parsed.users) ? parsed.users : [];
    const migrated = migrateLocalUsers(rawUsers);
    memoryStore = {
      users: migrated.users,
      currentUserId: typeof parsed.currentUserId === 'string' ? parsed.currentUserId : null,
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
    };
    if (migrated.changed) {
      writeStore(memoryStore);
    }
    return memoryStore;
  } catch {
    return memoryStore;
  }
}

function writeStore(store: LocalStore): void {
  memoryStore = store;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage quota / private mode restrictions
  }
}

function toPublicUser(u: StoredUser): User {
  return {
    id: u.id,
    name: u.name,
    username: u.username || u.email || u.name,
    is_guest: u.is_guest,
    created_at: u.created_at,
  };
}

function computeStats(store: LocalStore, userId: string): UserStats {
  const userEntries = store.entries.filter((e) => e.user_id === userId);
  return {
    totalEntries: userEntries.length,
    pinnedCount: userEntries.filter((e) => e.is_pinned).length,
    totalIncidents: userEntries.reduce((sum, e) => sum + e.incidents.length, 0),
  };
}

function sortEntries(entries: Entry[]): Entry[] {
  return [...entries].sort((a, b) => {
    const pinDiff = Number(b.is_pinned) - Number(a.is_pinned);
    if (pinDiff !== 0) return pinDiff;
    return b.created_at.localeCompare(a.created_at);
  });
}

function seedStarterEntries(userId: string, isGuest: boolean): Entry[] {
  const now = new Date();
  const t1 = now.toISOString();
  const t2 = new Date(now.getTime() - 1000).toISOString();
  const ent1 = makeId('ent');
  const ent2 = makeId('ent');

  return [
    {
      id: ent1,
      user_id: userId,
      statement: 'Be good at what you do.',
      is_pinned: true,
      created_at: t1,
      updated_at: t1,
      incidents: [
        {
          id: makeId('inc'),
          entry_id: ent1,
          title: '',
          story: isGuest
            ? 'Generic advice only sticks once you attach the exact moment in your own life that proved it true. Click + Add Etch anytime to save your own.'
            : 'Generic advice only sticks once you attach the exact moment in your own life that proved it true. Edit this card or add your own thoughts anytime.',
          happened_on: t1,
          is_origin: true,
          created_at: t1,
        },
      ],
    },
    {
      id: ent2,
      user_id: userId,
      statement: 'Never send a sharp reply when you are tired or hungry.',
      is_pinned: true,
      created_at: t2,
      updated_at: t2,
      incidents: [
        {
          id: makeId('inc'),
          entry_id: ent2,
          title: '',
          story:
            'Sleep on anything that makes your chest tighten — it almost always reads differently over morning coffee.',
          happened_on: t2,
          is_origin: true,
          created_at: t2,
        },
      ],
    },
  ];
}

function requireCurrentUser(store: LocalStore): StoredUser {
  const user = store.users.find((u) => u.id === store.currentUserId);
  if (!user) {
    throw new Error('Please sign in to continue.');
  }
  return user;
}

export const localApi = {
  async me(): Promise<{ user: User | null; stats?: UserStats }> {
    const store = readStore();
    const user = store.users.find((u) => u.id === store.currentUserId);
    if (!user) return { user: null };
    return { user: toPublicUser(user), stats: computeStats(store, user.id) };
  },

  async register(payload: {
    username: string;
    password: string;
    name?: string;
  }): Promise<{ user: User; stats: UserStats }> {
    const rawUsername = payload.username.trim();
    const username = rawUsername.toLowerCase();
    const name = (payload.name || rawUsername).trim();
    const password = payload.password;

    if (username.length < 2) {
      throw new Error('Please enter a username (at least 2 characters).');
    }
    if (username.length > 32) {
      throw new Error('Username must be 32 characters or fewer.');
    }
    if (!/^[a-z0-9._-]+$/.test(username)) {
      throw new Error('Username can only contain letters, numbers, dots, hyphens, and underscores.');
    }
    if (password.length < 6) {
      throw new Error('Password must be at least 6 characters.');
    }

    const store = readStore();
    if (store.users.some((u) => (u.username || u.email || '').toLowerCase() === username)) {
      throw new Error('This username is already taken.');
    }

    const id = makeId('usr');
    const now = new Date().toISOString();
    const passwordHash = await hashSecret(password, makeId('salt'));
    const newUser: StoredUser = {
      id,
      name,
      username,
      is_guest: false,
      created_at: now,
      passwordHash,
    };

    store.users.push(newUser);
    store.entries.unshift(...seedStarterEntries(id, false));
    store.currentUserId = id;
    writeStore(store);

    return { user: toPublicUser(newUser), stats: computeStats(store, id) };
  },

  async login(payload: {
    username: string;
    password: string;
  }): Promise<{ user: User; stats: UserStats }> {
    const username = payload.username.trim().toLowerCase();
    const store = readStore();
    const found = store.users.find(
      (u) => (u.username || u.email || '').toLowerCase() === username
    );
    if (!found || !(await verifySecret(payload.password, found.passwordHash))) {
      throw new Error('Invalid username or password.');
    }
    store.currentUserId = found.id;
    writeStore(store);
    return { user: toPublicUser(found), stats: computeStats(store, found.id) };
  },

  async guestStart(payload: { name: string }): Promise<{ user: User; stats: UserStats }> {
    const name = payload.name.trim();
    if (name.length < 1) {
      throw new Error('Please enter your name.');
    }

    const store = readStore();
    const id = makeId('usr');
    const now = new Date().toISOString();
    const newUser: StoredUser = {
      id,
      name,
      username: `guest_${id}`,
      is_guest: true,
      created_at: now,
      passwordHash: '',
    };

    store.users.push(newUser);
    store.entries.unshift(...seedStarterEntries(id, true));
    store.currentUserId = id;
    writeStore(store);

    return { user: toPublicUser(newUser), stats: computeStats(store, id) };
  },

  async demoLogin(): Promise<{ user: User; stats: UserStats }> {
    return this.guestStart({ name: 'Aarav' });
  },

  async logout(): Promise<{ ok: boolean }> {
    const store = readStore();
    store.currentUserId = null;
    writeStore(store);
    return { ok: true };
  },

  async changePassword(payload: {
    currentPassword: string;
    newPassword: string;
  }): Promise<{ ok: boolean }> {
    const currentPassword = payload.currentPassword || '';
    const newPassword = payload.newPassword || '';

    if (!currentPassword) {
      throw new Error('Please enter your current password.');
    }
    if (newPassword.length < 6) {
      throw new Error('New password must be at least 6 characters.');
    }
    if (newPassword === currentPassword) {
      throw new Error('New password must be different from your current password.');
    }

    const store = readStore();
    const user = requireCurrentUser(store);
    if (user.is_guest) {
      throw new Error('Guest sessions do not have a password.');
    }
    if (!(await verifySecret(currentPassword, user.passwordHash))) {
      throw new Error('Current password is incorrect.');
    }

    user.passwordHash = await hashSecret(newPassword, makeId('salt'));
    writeStore(store);
    return { ok: true };
  },

  async getEntries(): Promise<{ entries: Entry[]; stats: UserStats }> {
    const store = readStore();
    const user = requireCurrentUser(store);
    const entries = sortEntries(store.entries.filter((e) => e.user_id === user.id));
    return { entries, stats: computeStats(store, user.id) };
  },

  async createEntry(payload: {
    statement: string;
    is_pinned?: boolean;
    incident?: string;
  }): Promise<{ entry: Entry; stats: UserStats }> {
    const statement = payload.statement.trim();
    if (statement.length < 2) {
      throw new Error('Write what you want to remember.');
    }

    const store = readStore();
    const user = requireCurrentUser(store);
    const now = new Date().toISOString();
    const entryId = makeId('ent');
    const incidentStory = (payload.incident || '').trim();

    const incidents: Incident[] = incidentStory
      ? [
          {
            id: makeId('inc'),
            entry_id: entryId,
            title: '',
            story: incidentStory,
            happened_on: now,
            is_origin: true,
            created_at: now,
          },
        ]
      : [];

    const entry: Entry = {
      id: entryId,
      user_id: user.id,
      statement,
      is_pinned: payload.is_pinned !== undefined ? Boolean(payload.is_pinned) : true,
      created_at: now,
      updated_at: now,
      incidents,
    };

    store.entries.unshift(entry);
    writeStore(store);

    return { entry, stats: computeStats(store, user.id) };
  },

  async updateEntry(
    id: string,
    payload: Partial<{ statement: string; is_pinned: boolean }>
  ): Promise<{ entry: Entry; stats: UserStats }> {
    const store = readStore();
    const user = requireCurrentUser(store);
    const entry = store.entries.find((e) => e.id === id && e.user_id === user.id);
    if (!entry) {
      throw new Error('Entry not found.');
    }

    if (payload.statement !== undefined) {
      const trimmed = payload.statement.trim();
      if (trimmed.length < 2) {
        throw new Error('Statement cannot be empty.');
      }
      entry.statement = trimmed;
    }
    if (payload.is_pinned !== undefined) {
      entry.is_pinned = Boolean(payload.is_pinned);
    }
    entry.updated_at = new Date().toISOString();

    writeStore(store);
    return { entry: { ...entry, incidents: [...entry.incidents] }, stats: computeStats(store, user.id) };
  },

  async deleteEntry(id: string): Promise<{ ok: boolean; stats: UserStats }> {
    const store = readStore();
    const user = requireCurrentUser(store);
    const before = store.entries.length;
    store.entries = store.entries.filter((e) => !(e.id === id && e.user_id === user.id));
    if (store.entries.length === before) {
      throw new Error('Entry not found.');
    }
    writeStore(store);
    return { ok: true, stats: computeStats(store, user.id) };
  },

  async addIncident(
    entryId: string,
    payload: { story: string }
  ): Promise<{ entry: Entry; stats: UserStats }> {
    const story = payload.story.trim();
    if (story.length < 2) {
      throw new Error('Write what happened.');
    }

    const store = readStore();
    const user = requireCurrentUser(store);
    const entry = store.entries.find((e) => e.id === entryId && e.user_id === user.id);
    if (!entry) {
      throw new Error('Entry not found.');
    }

    const now = new Date().toISOString();
    const incident: Incident = {
      id: makeId('inc'),
      entry_id: entry.id,
      title: '',
      story,
      happened_on: now,
      is_origin: entry.incidents.length === 0,
      created_at: now,
    };

    entry.incidents.push(incident);
    entry.updated_at = now;
    writeStore(store);

    return { entry: { ...entry, incidents: [...entry.incidents] }, stats: computeStats(store, user.id) };
  },

  async deleteIncident(incidentId: string): Promise<{ entry: Entry; stats: UserStats }> {
    const store = readStore();
    const user = requireCurrentUser(store);
    const entry = store.entries.find(
      (e) => e.user_id === user.id && e.incidents.some((inc) => inc.id === incidentId)
    );
    if (!entry) {
      throw new Error('Incident not found.');
    }

    entry.incidents = entry.incidents.filter((inc) => inc.id !== incidentId);
    writeStore(store);

    return { entry: { ...entry, incidents: [...entry.incidents] }, stats: computeStats(store, user.id) };
  },
};
