import { beforeEach, describe, it, expect } from 'vitest';
import { localApi } from '../../src/lib/localApi';

beforeEach(async () => {
  localStorage.clear();
  // Reset in-memory fallback store by storing an empty DB and logging out
  localStorage.setItem(
    'etch_local_db_v1',
    JSON.stringify({ users: [], currentUserId: null, entries: [] })
  );
  await localApi.logout();
});

describe('src/lib/localApi', () => {
  it('supports guest session creation, lookup, and logout', async () => {
    expect(await localApi.me()).toEqual({ user: null });

    await expect(localApi.guestStart({ name: '   ' })).rejects.toThrow('Please enter your name.');

    const { user, stats } = await localApi.guestStart({ name: 'Gourav' });
    expect(user.name).toBe('Gourav');
    expect(user.is_guest).toBe(true);
    expect(stats).toEqual({ totalEntries: 2, pinnedCount: 2, totalIncidents: 2 });

    const me = await localApi.me();
    expect(me.user?.id).toBe(user.id);

    await localApi.logout();
    expect(await localApi.me()).toEqual({ user: null });
    await expect(localApi.getEntries()).rejects.toThrow('Please sign in to continue.');
  });

  it('validates registration and login with unique usernames', async () => {
    await expect(
      localApi.register({ username: 'a', password: 'password' })
    ).rejects.toThrow(/at least 2 characters/i);

    await expect(
      localApi.register({ username: 'bad name!', password: 'password' })
    ).rejects.toThrow(/only contain/i);

    await expect(
      localApi.register({ username: 'alice', password: '123' })
    ).rejects.toThrow(/at least 6 characters/i);

    const registered = await localApi.register({
      username: 'Alice_01',
      password: 'password123',
    });
    expect(registered.user.username).toBe('alice_01');
    expect(registered.user.name).toBe('Alice_01');
    expect(registered.user.is_guest).toBe(false);

    await expect(
      localApi.register({ username: 'alice_01', password: 'password123' })
    ).rejects.toThrow(/already taken/i);

    await localApi.logout();

    await expect(
      localApi.login({ username: 'alice_01', password: 'wrong' })
    ).rejects.toThrow(/invalid username or password/i);

    const loggedIn = await localApi.login({
      username: 'ALICE_01',
      password: 'password123',
    });
    expect(loggedIn.user.id).toBe(registered.user.id);
  });

  it('manages entries, pinning, sorting, and incidents accurately', async () => {
    await localApi.guestStart({ name: 'Sam' });

    await expect(localApi.createEntry({ statement: 'x' })).rejects.toThrow(
      'Write what you want to remember.'
    );

    const created = await localApi.createEntry({
      statement: 'Sleep on decisions made after midnight.',
      is_pinned: false,
      incident: 'Avoided an impulse purchase by waiting until morning.',
    });
    expect(created.entry.is_pinned).toBe(false);
    expect(created.entry.incidents).toHaveLength(1);
    expect(created.entry.incidents[0].is_origin).toBe(true);
    expect(created.stats).toEqual({ totalEntries: 3, pinnedCount: 2, totalIncidents: 3 });

    // Pinned entries should sort before unpinned entries
    const listed = await localApi.getEntries();
    expect(listed.entries[0].is_pinned).toBe(true);
    expect(listed.entries[listed.entries.length - 1].id).toBe(created.entry.id);

    // Update entry
    await expect(localApi.updateEntry(created.entry.id, { statement: ' ' })).rejects.toThrow(
      'Statement cannot be empty.'
    );
    const updated = await localApi.updateEntry(created.entry.id, {
      statement: 'Never make big decisions after midnight.',
      is_pinned: true,
    });
    expect(updated.entry.statement).toBe('Never make big decisions after midnight.');
    expect(updated.entry.is_pinned).toBe(true);
    expect(updated.stats.pinnedCount).toBe(3);

    // Add and remove incident
    await expect(localApi.addIncident(created.entry.id, { story: '!' })).rejects.toThrow(
      'Write what happened.'
    );
    const withSecondInc = await localApi.addIncident(created.entry.id, {
      story: 'Confirmed again before signing a contract.',
    });
    expect(withSecondInc.entry.incidents).toHaveLength(2);
    expect(withSecondInc.entry.incidents[1].is_origin).toBe(false);

    const secondIncId = withSecondInc.entry.incidents[1].id;
    const afterIncDelete = await localApi.deleteIncident(secondIncId);
    expect(afterIncDelete.entry.incidents).toHaveLength(1);
    expect(afterIncDelete.stats.totalIncidents).toBe(3);

    // Delete entry
    const deleted = await localApi.deleteEntry(created.entry.id);
    expect(deleted.ok).toBe(true);
    expect(deleted.stats).toEqual({ totalEntries: 2, pinnedCount: 2, totalIncidents: 2 });
  });

  it('migrates legacy email users in localStorage to usernames and supports password reset', async () => {
    localStorage.setItem(
      'etch_local_db_v1',
      JSON.stringify({
        users: [
          {
            id: 'usr_1',
            name: 'nesscar@gmail.com',
            username: 'nesscar@gmail.com',
            email: 'nesscar@gmail.com',
            is_guest: false,
            created_at: '2026-01-01T00:00:00.000Z',
            passwordHash: '',
          },
          {
            id: 'usr_2',
            name: 'Ness Two',
            username: 'nesscar@yahoo.com',
            is_guest: false,
            created_at: '2026-01-02T00:00:00.000Z',
            passwordHash: '',
          },
        ],
        currentUserId: 'usr_1',
        entries: [],
      })
    );

    const me = await localApi.me();
    expect(me.user?.username).toBe('nesscar');
    expect(me.user?.name).toBe('nesscar');

    const stored = JSON.parse(localStorage.getItem('etch_local_db_v1') || '{}');
    expect(stored.users[0].username).toBe('nesscar');
    expect(stored.users[0].email).toBeUndefined();
    expect(stored.users[1].username).toBe('nesscar_2');
    expect(stored.users[1].name).toBe('Ness Two');

    // Password reset for a normal local account
    await localApi.register({ username: 'bob', password: 'oldPassword' });
    await expect(
      localApi.changePassword({ currentPassword: 'wrong', newPassword: 'newPassword' })
    ).rejects.toThrow(/incorrect/i);

    await localApi.changePassword({
      currentPassword: 'oldPassword',
      newPassword: 'newPassword',
    });
    await localApi.logout();

    await expect(
      localApi.login({ username: 'bob', password: 'oldPassword' })
    ).rejects.toThrow(/invalid username or password/i);
    const relogin = await localApi.login({ username: 'bob', password: 'newPassword' });
    expect(relogin.user.username).toBe('bob');
  });
});
