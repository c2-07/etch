import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../src/App';
import { localApi } from '../../src/lib/localApi';

const mockFetch = vi.fn();

beforeEach(async () => {
  localStorage.clear();
  localStorage.setItem(
    'etch_local_db_v1',
    JSON.stringify({ users: [], currentUserId: null, entries: [] })
  );
  await localApi.logout();
  document.documentElement.classList.remove('dark');

  mockFetch.mockReset();
  mockFetch.mockImplementation(async (url: string) => {
    if (String(url).endsWith('/api/auth/me')) {
      return new Response(JSON.stringify({ user: null }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });

  vi.stubGlobal('fetch', mockFetch);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Etch Website UI (App)', () => {
  it('renders the landing screen and lets a visitor switch to account sign-up view', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByPlaceholderText('Your name')).toBeInTheDocument();
    expect(screen.getByText(/before it fades\./i)).toBeInTheDocument();
    expect(screen.getByText(/end-to-end encrypted/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /sign in or create an account/i }));
    const signUpBtn = await screen.findByRole('button', { name: /sign up/i });
    expect(signUpBtn).toBeInTheDocument();

    await user.click(signUpBtn);
    expect(screen.getByPlaceholderText('Username')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Email')).not.toBeInTheDocument();
    const passwordInput = screen.getByPlaceholderText(/password \(6\+ chars\)/i);
    await user.type(passwordInput, 'strongpassword123');
    expect(screen.getByText('Strong')).toBeInTheDocument();
  });

  it('supports starting as a guest, adding an etch, searching, attaching incidents, and signing out', async () => {
    const user = userEvent.setup();
    render(<App />);

    // 1. Start as guest
    const nameInput = await screen.findByLabelText('Your name');
    await user.type(nameInput, 'Gourav');
    await user.click(screen.getByRole('button', { name: /begin/i }));

    // 2. Lands on Pinned Deck with 2 starter pinned cards
    expect(await screen.findByText('Pinned Deck')).toBeInTheDocument();
    expect(screen.getByText('1 / 2')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /reset password/i })).not.toBeInTheDocument();

    // 3. Switch to My Vault
    await user.click(screen.getByRole('button', { name: /my vault/i }));
    expect(await screen.findByText(/Gourav’s Vault/i)).toBeInTheDocument();
    expect(screen.getByText('Be good at what you do.')).toBeInTheDocument();

    // 4. Open ComposerModal and add a new Etch with an incident
    await user.click(screen.getByRole('button', { name: /add etch/i }));
    const statementInput = await screen.findByLabelText('What do you want to remember?');
    const incidentInput = screen.getByLabelText('Optional incident');

    await user.type(statementInput, 'Measure twice before cutting.');
    await user.type(incidentInput, 'Caught a subtle bug by writing a regression test first.');
    await user.click(screen.getByRole('button', { name: /^etch$/i }));

    // New entry appears in vault
    expect(await screen.findByText('Measure twice before cutting.')).toBeInTheDocument();

    // 5. Search filters the vault
    const searchInput = screen.getByPlaceholderText('Search');
    await user.type(searchInput, 'regression test');
    expect(screen.getByText('Measure twice before cutting.')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('Be good at what you do.')).not.toBeInTheDocument();
    });

    await user.clear(searchInput);
    await user.type(searchInput, 'nonexistent-query-xyz');
    expect(screen.getByText('No matching notes found.')).toBeInTheDocument();

    await user.clear(searchInput);

    // 6. Expand card and attach a second incident
    await user.click(screen.getByText('Measure twice before cutting.'));
    expect(
      await screen.findByText('Caught a subtle bug by writing a regression test first.')
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /add another incident/i }));
    const newIncBox = screen.getByPlaceholderText(/what happened\?/i);
    await user.type(newIncBox, 'Verified deploy checklist before shipping.');
    await user.click(screen.getByRole('button', { name: /^add$/i }));

    expect(
      await screen.findByText('Verified deploy checklist before shipping.')
    ).toBeInTheDocument();
    expect(screen.getByText('2 incidents attached')).toBeInTheDocument();

    // 7. Toggle theme
    await user.click(screen.getByRole('button', { name: /switch theme/i }));
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('etch_theme')).toBe('dark');

    // 8. Sign out returns to AuthScreen
    await user.click(screen.getByRole('button', { name: /sign out/i }));
    await waitFor(() => {
      expect(screen.getByPlaceholderText('Your name')).toBeInTheDocument();
    });
  });

  it('allows deleting an entry from the vault and undoing via toast', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.type(await screen.findByLabelText('Your name'), 'Aarav');
    await user.click(screen.getByRole('button', { name: /begin/i }));

    await user.click(await screen.findByRole('button', { name: /my vault/i }));
    const starterTitle = await screen.findByText('Be good at what you do.');

    // Expand card and click Delete
    await user.click(starterTitle);
    const deleteBtn = await screen.findByRole('button', { name: 'Delete' });
    await user.click(deleteBtn);

    // Entry disappears and Undo toast appears
    await waitFor(() => {
      expect(screen.queryByText('Be good at what you do.')).not.toBeInTheDocument();
    });
    const undoBtn = await screen.findByRole('button', { name: /undo/i });
    await user.click(undoBtn);

    // Entry is restored
    expect(await screen.findByText('Be good at what you do.')).toBeInTheDocument();
  });

  it('lets signed-in users reset their password', async () => {
    const user = userEvent.setup();
    let passwordPayload: unknown = null;

    mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      if (String(url).endsWith('/api/auth/me')) {
        return new Response(
          JSON.stringify({
            user: {
              id: 'usr_ness',
              name: 'nesscar',
              username: 'nesscar',
              is_guest: false,
              created_at: '2026-01-01T00:00:00.000Z',
            },
            stats: { totalEntries: 0, pinnedCount: 0, totalIncidents: 0 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (String(url).endsWith('/api/entries')) {
        return new Response(
          JSON.stringify({
            entries: [],
            stats: { totalEntries: 0, pinnedCount: 0, totalIncidents: 0 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (String(url).endsWith('/api/auth/password')) {
        passwordPayload = JSON.parse(String(init?.body || '{}'));
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    render(<App />);

    const resetBtn = await screen.findByRole('button', { name: /reset password/i });
    await user.click(resetBtn);

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('@nesscar')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Current password'), 'oldpass123');
    await user.type(screen.getByLabelText('New password'), 'newStrongPass!');
    await user.type(screen.getByLabelText('Confirm new password'), 'differentPass!');
    await user.click(screen.getByRole('button', { name: /update password/i }));

    expect(await screen.findByText(/do not match/i)).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Confirm new password'));
    await user.type(screen.getByLabelText('Confirm new password'), 'newStrongPass!');
    await user.click(screen.getByRole('button', { name: /update password/i }));

    expect(await screen.findByText('Password updated.')).toBeInTheDocument();
    expect(passwordPayload).toEqual({
      currentPassword: 'oldpass123',
      newPassword: 'newStrongPass!',
    });
  });
});
