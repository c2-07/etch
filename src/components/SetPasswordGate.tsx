import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { KeyRound, LogOut, Moon, Sun } from 'lucide-react';
import { api } from '../lib/api';
import { sound } from '../lib/sound';
import { MAC_SHEET } from '../lib/motion';
import type { User, UserStats } from '../types';
import { QuillMark } from './QuillMark';
import { GitHubLink } from './GitHubLink';

interface SetPasswordGateProps {
  user: User;
  dark: boolean;
  onToggleTheme: () => void;
  onCompleted: (user: User, stats: UserStats) => Promise<void> | void;
  onLogout: () => Promise<void> | void;
}

export const SetPasswordGate: React.FC<SetPasswordGateProps> = ({
  user,
  dark,
  onToggleTheme,
  onCompleted,
  onLogout,
}) => {
  const [displayName, setDisplayName] = useState(user.name || '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const passwordStrength =
    password.length === 0 ? 0 : password.length < 6 ? 1 : password.length < 10 ? 2 : 3;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      sound.tick(240);
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      sound.tick(240);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const res = await api.setInitialPassword({
        password,
        name: displayName.trim() || undefined,
      });
      sound.anchorComplete();
      await onCompleted(res.user, res.stats);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save password.');
      sound.tick(240);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen paper-grain flex flex-col overflow-x-clip">
      <header className="w-full border-b border-[var(--border-hairline)]/45 bg-[var(--bg-page)]/78 backdrop-blur-md">
        <div className="w-full max-w-[730px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 shrink-0 select-none">
            <QuillMark className="h-5 w-5 text-[var(--text-primary)]" />
            <span className="font-serif-editorial text-[1.45rem] leading-none tracking-tight text-[var(--text-primary)]">
              Etch
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <GitHubLink />
            <button
              type="button"
              onClick={() => {
                sound.tick(560);
                onToggleTheme();
              }}
              className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
              title="Switch theme"
              aria-label="Switch theme"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                void onLogout();
              }}
              className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
              title={`Sign out (${user.email})`}
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-5 py-10">
        <motion.div
          initial={{ opacity: 0, y: 14, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={MAC_SHEET}
          className="surface-float rounded-3xl p-6 sm:p-8 w-full max-w-md"
        >
          <div className="flex items-center gap-2 min-w-0 mb-3">
            <span className="font-mono-meta text-[11px] uppercase tracking-widest text-[var(--text-muted)]">
              Finish setup
            </span>
            <span className="text-[var(--border-hairline)]">·</span>
            <span className="font-mono-meta text-[11px] text-[var(--accent-warm)] truncate">
              {user.email}
            </span>
          </div>

          <h1 className="font-serif-editorial text-2xl sm:text-3xl text-[var(--text-primary)]">
            Set your password
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-1.5 leading-relaxed">
            Your email is verified. Choose a password to protect your account and sign in next time.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-3.5">
            <div>
              <label
                htmlFor="gate-display-name"
                className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1.5"
              >
                Display name (optional)
              </label>
              <input
                id="gate-display-name"
                type="text"
                autoComplete="name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={user.name || 'Your name'}
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/60 outline-none focus:border-[var(--accent-warm)] focus:ring-2 focus:ring-amber-500/12 transition-all"
              />
            </div>

            <div>
              <label
                htmlFor="gate-new-password"
                className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1.5"
              >
                New password
              </label>
              <input
                id="gate-new-password"
                type="password"
                autoFocus
                autoComplete="new-password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/60 outline-none focus:border-[var(--accent-warm)] focus:ring-2 focus:ring-amber-500/12 transition-all"
              />
              {password.length > 0 && (
                <div className="flex items-center gap-1.5 pt-2">
                  {[1, 2, 3].map((lvl) => (
                    <div
                      key={lvl}
                      className={`h-1 flex-1 rounded-full transition-colors ${
                        passwordStrength >= lvl
                          ? passwordStrength === 1
                            ? 'bg-rose-500'
                            : passwordStrength === 2
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                          : 'bg-[var(--border-hairline)]'
                      }`}
                    />
                  ))}
                  <span className="text-[10px] font-mono-meta text-[var(--text-muted)] ml-1">
                    {passwordStrength === 1
                      ? 'Short'
                      : passwordStrength === 2
                        ? 'Good'
                        : 'Strong'}
                  </span>
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="gate-confirm-password"
                className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1.5"
              >
                Confirm password
              </label>
              <input
                id="gate-confirm-password"
                type="password"
                autoComplete="new-password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat password"
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/60 outline-none focus:border-[var(--accent-warm)] focus:ring-2 focus:ring-amber-500/12 transition-all"
              />
            </div>

            {error && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            <div className="pt-2">
              <motion.button
                whileTap={{ scale: 0.98 }}
                disabled={loading}
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-full bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] px-5 py-2.5 text-xs font-semibold hover:opacity-92 disabled:opacity-50 cursor-pointer shadow-xs"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>{loading ? 'Saving…' : 'Save password & continue'}</span>
              </motion.button>
            </div>
          </form>
        </motion.div>
      </main>
    </div>
  );
};
