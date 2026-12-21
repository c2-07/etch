import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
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
  it('renders the landing screen and completes first-time email OTP signup flow', async () => {
    const user = userEvent.setup();
    const calls: Array<{ url: string; body: unknown }> = [];

    mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      const path = String(url);
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      if (!path.endsWith('/api/auth/me')) {
        calls.push({ url: path, body });
      }

      if (path.endsWith('/api/auth/me')) {
        return new Response(JSON.stringify({ user: null }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (path.endsWith('/api/auth/otp/request')) {
        return new Response(JSON.stringify({ ok: true, expiresInSeconds: 600 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (path.endsWith('/api/auth/otp/verify')) {
        return new Response(
          JSON.stringify({
            user: {
              id: 'usr_new',
              name: 'alice',
              email: 'alice@example.com',
              has_password: false,
              is_guest: false,
              created_at: '2026-01-01T00:00:00.000Z',
            },
            stats: { totalEntries: 2, pinnedCount: 2, totalIncidents: 2 },
            needsPassword: true,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (path.endsWith('/api/auth/password/set')) {
        return new Response(
          JSON.stringify({
            user: {
              id: 'usr_new',
              name: 'Alice',
              email: 'alice@example.com',
              has_password: true,
              is_guest: false,
              created_at: '2026-01-01T00:00:00.000Z',
            },
            stats: { totalEntries: 0, pinnedCount: 0, totalIncidents: 0 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (path.endsWith('/api/entries')) {
        return new Response(
          JSON.stringify({
            entries: [],
            stats: { totalEntries: 0, pinnedCount: 0, totalIncidents: 0 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    render(<App />);

    expect(await screen.findByPlaceholderText('Your name')).toBeInTheDocument();
    expect(screen.getByText(/before it fades\./i)).toBeInTheDocument();
    expect(screen.getByText(/end-to-end encrypted/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /sign in or create an account/i }));
    expect(await screen.findByPlaceholderText('Email')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Username')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /forgot password\?/i })).toBeInTheDocument();

    const signUpBtn = screen.getByRole('button', { name: /sign up/i });
    await user.click(signUpBtn);
    expect(screen.getByPlaceholderText('Email')).toBeInTheDocument();
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument();

    await user.type(screen.getByPlaceholderText('Email'), 'alice@example.com');
    await user.click(screen.getByRole('button', { name: /send code/i }));

    // Enter 6-digit OTP
    for (let i = 1; i <= 6; i += 1) {
      const digitInput = await screen.findByLabelText(`Digit ${i} of 6`);
      await user.type(digitInput, String(i));
    }
    await user.click(screen.getByRole('button', { name: /verify code/i }));

    // Set optional display name + password
    const nameInput = await screen.findByLabelText(/display name/i);
    await user.type(nameInput, 'Alice');
    const passwordInput = screen.getByLabelText('New password');
    await user.type(passwordInput, 'strongpassword123');
    expect(screen.getByText('Strong')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Confirm password'), 'strongpassword123');
    await user.click(screen.getByRole('button', { name: /finish setup/i }));

    expect(await screen.findByText('Nothing pinned yet.')).toBeInTheDocument();
    expect(calls).toEqual(
      expect.arrayContaining([
        {
          url: '/api/auth/otp/request',
          body: { email: 'alice@example.com', purpose: 'signup' },
        },
        {
          url: '/api/auth/otp/verify',
          body: { email: 'alice@example.com', code: '123456', purpose: 'signup' },
        },
        {
          url: '/api/auth/password/set',
          body: { password: 'strongpassword123', name: 'Alice' },
        },
      ])
    );
  });

  it('switches to signup OTP flow when login returns PASSWORD_NOT_SET', async () => {
    const user = userEvent.setup();

    mockFetch.mockImplementation(async (url: string) => {
      if (String(url).endsWith('/api/auth/me')) {
        return new Response(JSON.stringify({ user: null }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (String(url).endsWith('/api/auth/login')) {
        return new Response(
          JSON.stringify({
            error: 'No password set yet.',
            code: 'PASSWORD_NOT_SET',
          }),
          { status: 409, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    render(<App />);
    await user.click(await screen.findByRole('button', { name: /sign in or create an account/i }));
    await user.type(await screen.findByPlaceholderText('Email'), 'pending@example.com');
    const passwordField = screen.getByPlaceholderText('Password');
    await user.type(passwordField, 'somepassword');
    const loginForm = passwordField.closest('form')!;
    await user.click(within(loginForm).getByRole('button', { name: /^sign in$/i }));

    expect(await screen.findByText(/has not set a password yet/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Email')).toHaveValue('pending@example.com');
    expect(screen.getByRole('button', { name: /send code/i })).toBeInTheDocument();
  });

  it('shows the SetPasswordGate when an authenticated user has has_password false', async () => {
    const user = userEvent.setup();
    let setPasswordPayload: unknown = null;

    mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      const path = String(url);
      if (path.endsWith('/api/auth/me')) {
        return new Response(
          JSON.stringify({
            user: {
              id: 'usr_gate',
              name: 'gateuser',
              email: 'gateuser@example.com',
              has_password: false,
              is_guest: false,
              created_at: '2026-01-01T00:00:00.000Z',
            },
            stats: { totalEntries: 0, pinnedCount: 0, totalIncidents: 0 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (path.endsWith('/api/auth/password/set')) {
        setPasswordPayload = JSON.parse(String(init?.body || '{}'));
        return new Response(
          JSON.stringify({
            user: {
              id: 'usr_gate',
              name: 'Gate User',
              email: 'gateuser@example.com',
              has_password: true,
              is_guest: false,
              created_at: '2026-01-01T00:00:00.000Z',
            },
            stats: { totalEntries: 0, pinnedCount: 0, totalIncidents: 0 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (path.endsWith('/api/entries')) {
        return new Response(
          JSON.stringify({
            entries: [],
            stats: { totalEntries: 0, pinnedCount: 0, totalIncidents: 0 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    render(<App />);

    expect(await screen.findByText('Set your password')).toBeInTheDocument();
    expect(screen.getByText('gateuser@example.com')).toBeInTheDocument();
    expect(screen.queryByText('Pinned Deck')).not.toBeInTheDocument();

    const nameInput = screen.getByLabelText(/display name/i);
    await user.clear(nameInput);
    await user.type(nameInput, 'Gate User');
    await user.type(screen.getByLabelText('New password'), 'securePass123');
    await user.type(screen.getByLabelText('Confirm password'), 'mismatchPass');
    await user.click(screen.getByRole('button', { name: /save password & continue/i }));

    expect(await screen.findByText(/do not match/i)).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Confirm password'));
    await user.type(screen.getByLabelText('Confirm password'), 'securePass123');
    await user.click(screen.getByRole('button', { name: /save password & continue/i }));

    expect(await screen.findByText('Nothing pinned yet.')).toBeInTheDocument();
    expect(setPasswordPayload).toEqual({
      password: 'securePass123',
      name: 'Gate User',
    });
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

  it('lets signed-in users reset their password via 6-digit OTP', async () => {
    const user = userEvent.setup();
    let otpRequestPayload: unknown = null;
    let otpVerifyPayload: unknown = null;
    let resetPayload: unknown = null;

    const authedUser = {
      id: 'usr_ness',
      name: 'nesscar',
      email: 'nesscar@example.com',
      has_password: true,
      is_guest: false,
      created_at: '2026-01-01T00:00:00.000Z',
    };

    mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      const path = String(url);
      if (path.endsWith('/api/auth/me')) {
        return new Response(
          JSON.stringify({
            user: authedUser,
            stats: { totalEntries: 0, pinnedCount: 0, totalIncidents: 0 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (path.endsWith('/api/entries')) {
        return new Response(
          JSON.stringify({
            entries: [],
            stats: { totalEntries: 0, pinnedCount: 0, totalIncidents: 0 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (path.endsWith('/api/auth/otp/request')) {
        otpRequestPayload = JSON.parse(String(init?.body || '{}'));
        return new Response(JSON.stringify({ ok: true, expiresInSeconds: 600 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (path.endsWith('/api/auth/otp/verify')) {
        otpVerifyPayload = JSON.parse(String(init?.body || '{}'));
        return new Response(JSON.stringify({ ok: true, resetToken: 'tok_reset_123' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (path.endsWith('/api/auth/password/reset')) {
        resetPayload = JSON.parse(String(init?.body || '{}'));
        return new Response(
          JSON.stringify({
            user: authedUser,
            stats: { totalEntries: 0, pinnedCount: 0, totalIncidents: 0 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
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
    expect(screen.getByText('nesscar@example.com')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /send 6-digit code/i }));
    expect(otpRequestPayload).toEqual({
      email: 'nesscar@example.com',
      purpose: 'reset',
    });

    for (let i = 1; i <= 6; i += 1) {
      const digitInput = await screen.findByLabelText(`Digit ${i} of 6`);
      await user.type(digitInput, String(i));
    }
    await user.click(screen.getByRole('button', { name: /verify code/i }));
    expect(otpVerifyPayload).toEqual({
      email: 'nesscar@example.com',
      code: '123456',
      purpose: 'reset',
    });

    await user.type(await screen.findByLabelText('New password'), 'newStrongPass!');
    await user.type(screen.getByLabelText('Confirm new password'), 'differentPass!');
    await user.click(screen.getByRole('button', { name: /update password/i }));

    expect(await screen.findByText(/do not match/i)).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Confirm new password'));
    await user.type(screen.getByLabelText('Confirm new password'), 'newStrongPass!');
    await user.click(screen.getByRole('button', { name: /update password/i }));

    expect(await screen.findByText('Password updated.')).toBeInTheDocument();
    expect(resetPayload).toEqual({
      email: 'nesscar@example.com',
      resetToken: 'tok_reset_123',
      newPassword: 'newStrongPass!',
    });
  });
});
