import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowRight,
  Lock,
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
  const [mode, setMode] = useState<'login' | 'register'>('login');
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
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 sm:px-6 pt-4 pb-14">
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

          {/* Delicate synced ink hairline pulse beneath the swiping word */}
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

        {/* Focused Auth Card */}
        <motion.div
          initial={{ opacity: 0, y: 18, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.42, delay: 0.06, ease: MAC_EASE }}
          className="w-full max-w-[400px]"
        >
          <div className="surface-float rounded-3xl p-6 sm:p-7">
            {/* Segmented Mode Switcher */}
            <div className="relative grid grid-cols-2 p-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] mb-6">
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
              onSubmit={handleSubmit}
              className="space-y-3.5"
            >
              <AnimatePresence initial={false}>
                {mode === 'register' && (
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
                  placeholder={mode === 'register' ? 'At least 6 characters' : '••••••••'}
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-warm)] transition-colors"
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
                    ? mode === 'login'
                      ? 'Signing in…'
                      : 'Creating vault…'
                    : mode === 'login'
                      ? 'Enter Vault'
                      : 'Create Vault'}
                </span>
                <ArrowRight className="h-3.5 w-3.5" />
              </motion.button>
            </motion.form>

            {/* Quiet Demo Shortcut */}
            <div className="mt-5 pt-4 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={demoLoading}
                onClick={handleDemo}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent-warm)]" />
                <span>{demoLoading ? 'Opening demo…' : 'Try Demo Vault'}</span>
              </button>

              <span className="font-mono-meta text-[10px] text-[var(--text-muted)] inline-flex items-center gap-1">
                <Lock className="h-2.5 w-2.5" /> Local SQLite
              </span>
            </div>
          </div>
        </motion.div>
      </main>
    </div>
  );
};
