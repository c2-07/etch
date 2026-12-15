import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Moon,
  Sparkles,
  Sun,
} from 'lucide-react';
import { api } from '../lib/api';
import { sound } from '../lib/sound';
import { MAC_EASE, MAC_SHEET, MAC_SPRING_CONTROL } from '../lib/motion';
import type { User, UserStats } from '../types';
import { QuillMark } from './QuillMark';

interface AuthScreenProps {
  onAuthenticated: (user: User, stats: UserStats) => void;
  dark: boolean;
  onToggleTheme: () => void;
}

const HERO_WORDS = [
  'the moment',
  'the lesson',
  'the habit',
  'the boundary',
  'the promise',
];

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onAuthenticated,
  dark,
  onToggleTheme,
}) => {
  // Default to frictionless name-only entry; optional email Sign In / Create Account
  const [view, setView] = useState<'guest' | 'account'>('guest');
  const [accountMode, setAccountMode] = useState<'login' | 'register'>('login');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [shakeKey, setShakeKey] = useState(0);
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [wordIdx, setWordIdx] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setWordIdx((i) => (i + 1) % HERO_WORDS.length);
    }, 2600);
    return () => window.clearInterval(id);
  }, []);

  const passwordStrength =
    password.length === 0 ? 0 : password.length < 6 ? 1 : password.length < 10 ? 2 : 3;

  const triggerError = (msg: string) => {
    setError(msg);
    setShakeKey((k) => k + 1);
    sound.tick(240);
  };

  const handleGuestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      triggerError('Enter your name to begin.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const data = await api.guestStart({ name: name.trim() });
      sound.anchorComplete();
      onAuthenticated(data.user, data.stats);
    } catch (err) {
      triggerError(err instanceof Error ? err.message : 'Could not start session.');
    } finally {
      setLoading(false);
    }
  };

  const handleAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data =
        accountMode === 'register'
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

  const currentWord = HERO_WORDS[wordIdx];

  return (
    <div className="min-h-screen flex flex-col relative overflow-x-clip">
      {/* Subtle breathing ambient glow behind hero */}
      <motion.div
        aria-hidden="true"
        animate={{
          opacity: [0.22, 0.34, 0.22],
          scale: [1, 1.06, 1],
        }}
        transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none fixed top-[-140px] left-1/2 -translate-x-1/2 h-[420px] w-[580px] rounded-full blur-3xl dark:opacity-20"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(194,120,3,0.22) 0%, transparent 70%)',
        }}
      />

      {/* Minimal Header matching main app (730px) */}
      <header className="relative z-20 w-full">
        <div className="w-full max-w-[730px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2 select-none">
            <QuillMark className="h-5 w-5 text-[var(--text-primary)]" />
            <span className="font-serif-editorial text-[1.5rem] leading-none tracking-tight text-[var(--text-primary)]">
              Etch
            </span>
          </div>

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
        </div>
      </header>

      {/* Centered Clean Focus Body */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 sm:px-6 pt-4 pb-16">
        {/* Hero with Smooth Masked Word-Swipe Animation */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={MAC_SHEET}
          className="text-center max-w-xl mx-auto mb-9"
        >
          <h1 className="font-serif-editorial text-[2.75rem] sm:text-[3.6rem] leading-[1.08] text-[var(--text-primary)] tracking-tight">
            <span className="block">Remember</span>
            <span className="relative inline-flex items-baseline justify-center overflow-hidden h-[1.22em] align-bottom min-w-[240px] sm:min-w-[310px]">
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={currentWord}
                  initial={{ y: '68%', opacity: 0, filter: 'blur(5px)' }}
                  animate={{ y: '0%', opacity: 1, filter: 'blur(0px)' }}
                  exit={{ y: '-68%', opacity: 0, filter: 'blur(5px)' }}
                  transition={{ duration: 0.52, ease: MAC_EASE }}
                  className="italic text-[var(--accent-warm)] whitespace-nowrap px-1"
                >
                  {currentWord}
                </motion.span>
              </AnimatePresence>
            </span>
            <span className="block">before it fades.</span>
          </h1>

          {/* Synced ink hairline sweep */}
          <div className="mx-auto mt-4 h-px w-24 overflow-hidden rounded-full bg-[var(--border-hairline)]">
            <motion.div
              key={`bar-${wordIdx}`}
              initial={{ x: '-100%' }}
              animate={{ x: '100%' }}
              transition={{ duration: 2.55, ease: 'linear' }}
              className="h-full w-full bg-gradient-to-r from-transparent via-[var(--accent-warm)]/80 to-transparent"
            />
          </div>

          <p className="mt-4 text-sm text-[var(--text-secondary)] max-w-sm mx-auto leading-relaxed">
            A quiet vault for thoughts worth keeping — anchored to the real incidents behind them.
          </p>
        </motion.div>

        {/* Clean Focus Card: Name-only by default, optional Sign In */}
        <motion.div
          initial={{ opacity: 0, y: 18, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.42, delay: 0.06, ease: MAC_EASE }}
          className="w-full max-w-[390px]"
        >
          <div className="surface-float rounded-3xl p-6 sm:p-7">
            <AnimatePresence mode="wait" initial={false}>
              {view === 'guest' ? (
                <motion.div
                  key="guest-view"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.24, ease: MAC_EASE }}
                >
                  <motion.form
                    key={shakeKey}
                    animate={error ? { x: [0, -6, 6, -4, 4, 0] } : {}}
                    transition={{ duration: 0.34 }}
                    onSubmit={handleGuestSubmit}
                    className="space-y-4"
                  >
                    <div>
                      <label
                        htmlFor="guest-name"
                        className="block text-xs font-medium text-[var(--text-secondary)] mb-2"
                      >
                        What should we call you?
                      </label>
                      <input
                        id="guest-name"
                        autoFocus
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Your name"
                        className="w-full rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3 font-serif-editorial text-2xl text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/55 outline-none focus:border-[var(--accent-warm)] transition-colors"
                      />
                    </div>

                    {error && (
                      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                        {error}
                      </div>
                    )}

                    <motion.button
                      whileTap={{ scale: 0.985 }}
                      disabled={loading}
                      type="submit"
                      className="w-full rounded-full bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] py-2.5 text-xs font-semibold hover:opacity-92 transition-opacity disabled:opacity-60 flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <span>{loading ? 'Opening…' : 'Begin'}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </motion.button>
                  </motion.form>

                  <div className="mt-5 pt-4 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        sound.tick(520);
                        setError('');
                        setView('account');
                      }}
                      className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                    >
                      Sign in / Account
                    </button>

                    <button
                      type="button"
                      disabled={demoLoading}
                      onClick={handleDemo}
                      className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className="h-3 w-3 text-[var(--accent-warm)]" />
                      <span>{demoLoading ? 'Opening…' : 'Demo'}</span>
                    </button>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="account-view"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.24, ease: MAC_EASE }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      sound.tick(480);
                      setError('');
                      setView('guest');
                    }}
                    className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors mb-4 cursor-pointer"
                  >
                    <ArrowLeft className="h-3 w-3" /> Just use my name
                  </button>

                  {/* Segmented Mode Switcher */}
                  <div className="relative grid grid-cols-2 p-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] mb-5">
                    {(['login', 'register'] as const).map((tab) => {
                      const active = accountMode === tab;
                      return (
                        <button
                          key={tab}
                          type="button"
                          onClick={() => {
                            sound.tick(520);
                            setAccountMode(tab);
                            setError('');
                          }}
                          className={`relative z-10 isolate py-1.5 text-xs font-medium rounded-full transition-colors cursor-pointer ${
                            active
                              ? 'text-[var(--text-primary)]'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {active && (
                            <motion.div
                              layoutId="auth-tab-pill"
                              transition={MAC_SPRING_CONTROL}
                              className="absolute inset-0 rounded-full bg-[var(--bg-surface)] shadow-2xs border border-[var(--border-hairline)] -z-10"
                            />
                          )}
                          {tab === 'login' ? 'Sign In' : 'Create Account'}
                        </button>
                      );
                    })}
                  </div>

                  <motion.form
                    key={shakeKey}
                    animate={error ? { x: [0, -6, 6, -4, 4, 0] } : {}}
                    transition={{ duration: 0.34 }}
                    onSubmit={handleAccountSubmit}
                    className="space-y-3.5"
                  >
                    <AnimatePresence initial={false}>
                      {accountMode === 'register' && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ duration: 0.24, ease: MAC_EASE }}
                          className="overflow-hidden"
                        >
                          <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                            Name
                          </label>
                          <input
                            type="text"
                            required
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="Your name"
                            className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-warm)] transition-colors"
                          />
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <div>
                      <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                        Email
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-warm)] transition-colors"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                        Password
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={accountMode === 'register' ? 'At least 6 characters' : '••••••••'}
                        className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-warm)] transition-colors"
                      />

                      {accountMode === 'register' && password.length > 0 && (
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

                    {error && (
                      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                        {error}
                      </div>
                    )}

                    <motion.button
                      whileTap={{ scale: 0.985 }}
                      disabled={loading}
                      type="submit"
                      className="w-full mt-1 rounded-full bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] py-2.5 text-xs font-semibold hover:opacity-92 transition-opacity disabled:opacity-60 flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <span>
                        {loading
                          ? accountMode === 'login'
                            ? 'Signing in…'
                            : 'Creating account…'
                          : accountMode === 'login'
                            ? 'Sign In'
                            : 'Create Account'}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </motion.button>
                  </motion.form>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      </main>
    </div>
  );
};
