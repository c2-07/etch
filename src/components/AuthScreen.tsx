import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowRight,
  Feather,
  Pin,
  RotateCw,
  ShieldAlert,
  Sparkles,
  Sun,
  Moon,
  Lock,
} from 'lucide-react';
import { api } from '../lib/api';
import { sound } from '../lib/sound';
import type { User, UserStats } from '../types';

interface AuthScreenProps {
  onAuthenticated: (user: User, stats: UserStats) => void;
  dark: boolean;
  onToggleTheme: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onAuthenticated,
  dark,
  onToggleTheme,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [shakeKey, setShakeKey] = useState(0);
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [flippedPreview, setFlippedPreview] = useState(false);

  const passwordStrength =
    password.length === 0 ? 0 : password.length < 6 ? 1 : password.length < 10 ? 2 : 3;

  const triggerError = (msg: string) => {
    setError(msg);
    setShakeKey((k) => k + 1);
    sound.tick(240);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data =
        mode === 'register'
          ? await api.register({ name, email, password })
          : await api.login({ email, password });
      sound.anchorComplete();
      onAuthenticated(data.user, data.stats);
    } catch (err) {
      triggerError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemo = async () => {
    setError('');
    setDemoLoading(true);
    try {
      const data = await api.demoLogin();
      sound.anchorComplete();
      onAuthenticated(data.user, data.stats);
    } catch (err) {
      triggerError(err instanceof Error ? err.message : 'Demo login unavailable.');
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row relative overflow-hidden">
      <button
        type="button"
        onClick={() => {
          sound.tick(560);
          onToggleTheme();
        }}
        className="fixed top-5 right-5 z-30 h-9 w-9 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)]/80 backdrop-blur flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
        aria-label="Toggle theme"
      >
        {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </button>

      {/* Left Editorial Hero & Interactive Preview Card */}
      <div className="relative lg:w-[54%] px-7 py-10 sm:px-12 lg:px-16 lg:py-14 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-[var(--border-hairline)] bg-[var(--bg-subtle)]/55">
        <div
          className="pointer-events-none absolute -top-28 -left-24 h-96 w-96 rounded-full blur-3xl opacity-35 dark:opacity-20"
          style={{
            background: 'radial-gradient(circle, rgba(194,120,3,0.28) 0%, transparent 70%)',
          }}
        />

        <div className="relative z-10 flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-lg bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] flex items-center justify-center shadow-sm">
            <Feather className="h-4 w-4" />
          </div>
          <span className="font-semibold tracking-tight text-lg">Etch</span>
          <span className="font-mono-meta text-[11px] uppercase tracking-widest text-[var(--text-muted)] ml-1">
            Personal Manual
          </span>
        </div>

        <div className="relative z-10 my-10 lg:my-0 max-w-xl">
          <p className="font-mono-meta text-xs uppercase tracking-[0.18em] text-[var(--accent-warm)] mb-3">
            Stop forgetting what life already taught you
          </p>
          <h1 className="font-serif-editorial text-4xl sm:text-5xl lg:text-[3.5rem] leading-[1.06] text-[var(--text-primary)]">
            Advice feels generic until you attach{' '}
            <span className="italic text-[var(--accent-warm)]">the moment</span> it happened.
          </h1>
          <p className="mt-4 text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed max-w-lg">
            Jot down a thought, habit, or boundary in seconds — with the real incident behind it.
            Pin the ones that matter most and swipe through them anytime.
          </p>

          {/* Interactive 3D Flippable Preview Card */}
          <div className="mt-9">
            <div className="flex items-center justify-between mb-2.5">
              <span className="font-mono-meta text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                Interactive Preview — Click card to flip
              </span>
              <button
                type="button"
                onClick={() => {
                  sound.flip();
                  setFlippedPreview((f) => !f);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-warm)] hover:underline cursor-pointer"
              >
                <RotateCw className="h-3.5 w-3.5" />
                {flippedPreview ? 'Show thought' : 'Read incident'}
              </button>
            </div>

            <div
              className="perspective-1200 cursor-pointer group"
              onClick={() => {
                sound.flip();
                setFlippedPreview((f) => !f);
              }}
            >
              <motion.div
                animate={{ rotateY: flippedPreview ? 180 : 0 }}
                transition={{ type: 'spring', stiffness: 220, damping: 24 }}
                className="preserve-3d relative w-full min-h-[218px]"
              >
                {/* Front Face */}
                <div className="backface-hidden absolute inset-0 surface-float rounded-2xl p-6 flex flex-col justify-between transition-transform duration-300 group-hover:-translate-y-0.5">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/25 bg-amber-500/12 px-2.5 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                      Principle
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono-meta text-[11px] text-[var(--text-muted)]">
                      <Pin className="h-3 w-3 text-[var(--accent-warm)]" /> Pinned
                    </span>
                  </div>

                  <p className="font-serif-editorial text-3xl sm:text-[2.1rem] leading-tight text-[var(--text-primary)] my-3">
                    “Be good at what you do.”
                  </p>

                  <div className="flex items-center justify-between pt-3 border-t border-[var(--border-hairline)] text-xs text-[var(--text-secondary)]">
                    <span className="inline-flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-[var(--accent-warm)]" />
                      2 real incidents attached
                    </span>
                    <span className="font-medium text-[var(--text-primary)] group-hover:translate-x-0.5 transition-transform inline-flex items-center gap-1">
                      Why I wrote this <ArrowRight className="h-3 w-3" />
                    </span>
                  </div>
                </div>

                {/* Back Face */}
                <div className="backface-hidden rotate-y-180 absolute inset-0 surface-float rounded-2xl p-6 flex flex-col justify-between border-l-4 border-l-amber-600/80">
                  <div className="flex items-center justify-between">
                    <span className="font-mono-meta text-[11px] uppercase tracking-wider text-[var(--accent-warm)]">
                      Incident · Nov 4
                    </span>
                    <span className="font-mono-meta text-[11px] text-[var(--text-muted)]">
                      Click to flip back
                    </span>
                  </div>

                  <div className="my-2">
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      The afternoon nobody had to double-check my work
                    </h3>
                    <p className="mt-1.5 text-xs sm:text-[13px] leading-relaxed text-[var(--text-secondary)]">
                      Sounds generic on paper, until a messy incident hit at 4 PM and the room went
                      quiet waiting for the one person who knew the craft cold. Competence creates a
                      calm room.
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-2.5 border-t border-[var(--border-hairline)] text-[11px] text-[var(--text-muted)]">
                    <span>No streaks, no pressure</span>
                    <span className="font-mono-meta">Never forget why</span>
                  </div>
                </div>
              </motion.div>
            </div>
          </div>
        </div>

        {/* Bottom micro pillars */}
        <div className="relative z-10 grid grid-cols-3 gap-4 pt-6 border-t border-[var(--border-hairline)] text-xs">
          <div>
            <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent-warm)]" /> Real Incidents
            </div>
            <div className="text-[var(--text-muted)] mt-0.5">Anchor lessons to proof</div>
          </div>
          <div>
            <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
              <ShieldAlert className="h-3.5 w-3.5 text-rose-600" /> Boundaries
            </div>
            <div className="text-[var(--text-muted)] mt-0.5">Remember what to avoid</div>
          </div>
          <div>
            <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
              <Pin className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /> Pinned Deck
            </div>
            <div className="text-[var(--text-muted)] mt-0.5">Swipe anytime, no streaks</div>
          </div>
        </div>
      </div>

      {/* Right Auth Form Pane */}
      <div className="flex-1 flex items-center justify-center px-6 py-12 sm:px-12">
        <div className="w-full max-w-md">
          <div className="relative grid grid-cols-2 p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] mb-7">
            {(['login', 'register'] as const).map((tab) => {
              const active = mode === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    sound.tick(520);
                    setMode(tab);
                    setError('');
                  }}
                  className={`relative z-10 py-2 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                    active ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {active && (
                    <motion.div
                      layoutId="auth-tab-pill"
                      transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                      className="absolute inset-0 rounded-lg bg-[var(--bg-surface)] shadow-sm border border-[var(--border-hairline)] -z-10"
                    />
                  )}
                  {tab === 'login' ? 'Sign In' : 'Create Account'}
                </button>
              );
            })}
          </div>

          <motion.div
            key={shakeKey}
            animate={error ? { x: [0, -7, 7, -4, 4, 0] } : {}}
            transition={{ duration: 0.36 }}
          >
            <h2 className="font-serif-editorial text-3xl text-[var(--text-primary)]">
              {mode === 'login' ? 'Welcome back to your manual.' : 'Start your personal vault.'}
            </h2>
            <p className="text-sm text-[var(--text-secondary)] mt-1">
              {mode === 'login'
                ? 'Sign in to swipe through your pinned thoughts and incidents.'
                : 'Your private space for thoughts, lessons, and the moments behind them.'}
            </p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <AnimatePresence initial={false}>
                {mode === 'register' && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.22 }}
                    className="overflow-hidden"
                  >
                    <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                      Your Name
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Gourav"
                      className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-warm)] focus:ring-2 focus:ring-amber-500/15 transition-all"
                    />
                  </motion.div>
                )}
              </AnimatePresence>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-warm)] focus:ring-2 focus:ring-amber-500/15 transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'At least 6 characters' : '••••••••'}
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-warm)] focus:ring-2 focus:ring-amber-500/15 transition-all"
                />

                {mode === 'register' && password.length > 0 && (
                  <div className="mt-2 flex items-center gap-1.5">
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
                    <span className="text-[11px] font-mono-meta text-[var(--text-muted)] ml-1">
                      {passwordStrength === 1
                        ? 'Short'
                        : passwordStrength === 2
                          ? 'Good'
                          : 'Strong'}
                    </span>
                  </div>
                )}
              </div>

              {error && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}

              <motion.button
                whileTap={{ scale: 0.985 }}
                disabled={loading}
                type="submit"
                className="w-full rounded-xl bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] py-3 text-sm font-semibold hover:opacity-92 transition-opacity disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer shadow-sm"
              >
                {loading
                  ? mode === 'login'
                    ? 'Signing in…'
                    : 'Creating vault…'
                  : mode === 'login'
                    ? 'Enter Vault'
                    : 'Create My Vault'}
                <ArrowRight className="h-4 w-4" />
              </motion.button>
            </form>

            <div className="relative my-6 flex items-center">
              <div className="flex-1 border-t border-[var(--border-hairline)]" />
              <span className="px-3 text-[11px] font-mono-meta uppercase tracking-wider text-[var(--text-muted)]">
                or explore immediately
              </span>
              <div className="flex-1 border-t border-[var(--border-hairline)]" />
            </div>

            <motion.button
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.985 }}
              type="button"
              disabled={demoLoading}
              onClick={handleDemo}
              className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] py-3 px-4 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--accent-warm)] transition-colors flex items-center justify-between cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[var(--accent-warm)]" />
                <span>{demoLoading ? 'Opening demo vault…' : 'Try Pre-Seeded Demo Account'}</span>
              </span>
              <span className="font-mono-meta text-[11px] text-[var(--text-muted)]">
                demo@etch.app
              </span>
            </motion.button>

            <p className="mt-5 text-[11px] text-[var(--text-muted)] flex items-center justify-center gap-1.5">
              <Lock className="h-3 w-3" />
              Passwords hashed with scrypt · Stored locally in SQLite
            </p>
          </motion.div>
        </div>
      </div>
    </div>
  );
};
