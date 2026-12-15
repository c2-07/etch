import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  Moon,
  Sparkles,
  Sun,
} from 'lucide-react';
import { api } from '../lib/api';
import { sound } from '../lib/sound';
import { MAC_EASE, MAC_FLIP, MAC_SHEET, MAC_SPRING_CONTROL } from '../lib/motion';
import type { User, UserStats } from '../types';
import { QuillMark } from './QuillMark';

interface AuthScreenProps {
  onAuthenticated: (user: User, stats: UserStats) => void;
  dark: boolean;
  onToggleTheme: () => void;
}

const HERO_WORDS = [
  'moment',
  'lesson',
  'habit',
  'boundary',
  'promise',
];

interface DemoCard {
  id: string;
  statement: string;
  date: string;
  incidentDate: string;
  incidentTitle: string;
  incidentStory: string;
}

const DEMO_CARDS: DemoCard[] = [
  {
    id: 'demo-1',
    statement: 'Be good at what you do.',
    date: 'Nov 4, 2026',
    incidentDate: 'Nov 4, 2026 · 4:12 PM',
    incidentTitle: 'The afternoon nobody had to double-check my work',
    incidentStory:
      'Sounds generic on paper, until a messy incident hit at 4 PM and everyone in the room went quiet waiting for the one person who actually knew the craft cold. Competence creates a calm room.',
  },
  {
    id: 'demo-2',
    statement: 'Never send a sharp reply when you are tired or hungry.',
    date: 'Nov 19, 2026',
    incidentDate: 'Nov 19, 2026 · 11:40 PM',
    incidentTitle: 'The late-night message I wished I could unsend',
    incidentStory:
      'Replied defensively after skipping dinner and debugging for six hours. Re-read it over coffee the next morning — they were genuinely trying to help. Sleep on anything that makes your chest tighten.',
  },
  {
    id: 'demo-3',
    statement: 'Take a 15-minute walk without headphones before opening social apps.',
    date: 'Dec 2, 2026',
    incidentDate: 'Dec 2, 2026 · 7:35 AM',
    incidentTitle: 'Solved a week-long block two streets from home',
    incidentStory:
      'Forgot my headphones on a Tuesday morning walk. Within ten minutes of real silence, my brain untangled a problem I had stared at all week. Input crowds out your own thoughts if you never leave empty air.',
  },
];

const DEMO_SLOTS = [
  { x: 0, y: 0, rotate: 0, scale: 1, opacity: 1 },
  { x: 14, y: 7, rotate: 2.8, scale: 0.965, opacity: 0.92 },
  { x: 26, y: 15, rotate: 5.4, scale: 0.93, opacity: 0.75 },
];

const HeroCardDemo: React.FC = () => {
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [leavingId, setLeavingId] = useState<string | null>(null);

  const advance = (dir: 1 | -1 = 1) => {
    if (leavingId) return;
    sound.tick(dir === 1 ? 540 : 460);
    setFlipped(false);
    const current = DEMO_CARDS[idx];
    setLeavingId(current.id);
    window.setTimeout(() => {
      setIdx((i) => (i + dir + DEMO_CARDS.length) % DEMO_CARDS.length);
      setLeavingId(null);
    }, 185);
  };

  const ordered = DEMO_CARDS.map((_, offset) => ({
    card: DEMO_CARDS[(idx + offset) % DEMO_CARDS.length],
    depth: offset,
  }));

  return (
    <div className="w-full max-w-[390px] mx-auto lg:mx-0">
      <div className="relative h-[300px] sm:h-[320px] mr-6">
        {ordered.map(({ card, depth }) => {
          const isFront = depth === 0;
          const isLeaving = leavingId === card.id;
          const slot = DEMO_SLOTS[Math.min(depth, 2)];

          return (
            <motion.div
              key={card.id}
              animate={
                isLeaving
                  ? { x: -105, y: 3, rotate: -3.5, scale: 0.97, opacity: 0 }
                  : {
                      x: slot.x,
                      y: slot.y,
                      rotate: slot.rotate,
                      scale: slot.scale,
                      opacity: slot.opacity,
                    }
              }
              transition={
                isLeaving
                  ? { duration: 0.185, ease: MAC_EASE }
                  : { duration: 0.32, ease: MAC_EASE }
              }
              style={{
                zIndex: isLeaving ? 40 : 30 - depth * 8,
                transformOrigin: '45% 88%',
              }}
              onClick={(e) => {
                if (!isFront) {
                  advance(1);
                  return;
                }
                if (flipped) {
                  sound.flip();
                  setFlipped(false);
                  return;
                }
                const rect = e.currentTarget.getBoundingClientRect();
                const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
                if (relX < 0.22) {
                  advance(-1);
                } else if (relX > 0.78) {
                  advance(1);
                } else {
                  sound.flip();
                  setFlipped(true);
                }
              }}
              className="perspective-1200 absolute inset-0 cursor-pointer select-none"
            >
              <motion.div
                animate={{ rotateY: isFront && flipped ? 180 : 0 }}
                transition={MAC_FLIP}
                className="preserve-3d relative w-full h-full"
              >
                {/* Front Face */}
                <div
                  className={`group/demo backface-hidden absolute inset-0 rounded-3xl p-6 sm:p-7 flex flex-col justify-between ${
                    isFront ? 'surface-float' : 'surface-card'
                  }`}
                >
                  <div className="flex-1 flex items-center">
                    <p className="relative pl-[0.38em] font-serif-editorial text-[1.95rem] sm:text-[2.15rem] leading-[1.15] text-[var(--text-primary)]">
                      <span aria-hidden="true" className="absolute left-0 top-0 select-none">
                        “
                      </span>
                      {card.statement}”
                    </p>
                  </div>

                  <div className="pt-3.5 border-t border-[var(--border-hairline)] flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                    <Sparkles className="h-3.5 w-3.5 text-[var(--text-muted)]/65 group-hover/demo:text-[var(--accent-warm)] transition-colors" />
                    <span className="font-mono-meta">{card.date}</span>
                  </div>
                </div>

                {/* Back Face: Real Origin Incident */}
                <div className="backface-hidden rotate-y-180 absolute inset-0 surface-float rounded-3xl p-6 sm:p-7 flex flex-col justify-between overflow-hidden">
                  <div className="pb-3 border-b border-[var(--border-hairline)] shrink-0">
                    <span className="font-mono-meta text-[10px] uppercase tracking-wider text-[var(--accent-warm)]">
                      Why you wrote this
                    </span>
                  </div>

                  <div className="flex-1 min-h-0 overflow-y-auto py-3">
                    <div className="flex items-center gap-1.5 text-[10px] font-mono-meta text-[var(--text-muted)]">
                      <Clock className="h-3 w-3" />
                      <span>{card.incidentDate}</span>
                    </div>
                    <h4 className="mt-1.5 text-xs font-semibold text-[var(--text-primary)]">
                      {card.incidentTitle}
                    </h4>
                    <p className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
                      {card.incidentStory}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[var(--border-hairline)] shrink-0">
                    <span className="block text-[11px] text-[var(--text-muted)] italic truncate">
                      “{card.statement}”
                    </span>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          );
        })}
      </div>

      {/* Quiet caption below demo stack */}
      <div className="mt-10 flex items-center justify-between px-1 mr-6 text-[11px] text-[var(--text-muted)]/80">
        <span>Click center to flip · Edges to browse</span>
        <span className="font-mono-meta tabular-nums">
          {idx + 1} / {DEMO_CARDS.length}
        </span>
      </div>
    </div>
  );
};

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onAuthenticated,
  dark,
  onToggleTheme,
}) => {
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
      {/* Subtle breathing ambient glow */}
      <motion.div
        aria-hidden="true"
        animate={{
          opacity: [0.2, 0.32, 0.2],
          scale: [1, 1.05, 1],
        }}
        transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none fixed top-[-140px] left-1/2 -translate-x-1/2 h-[420px] w-[640px] rounded-full blur-3xl dark:opacity-20"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(194,120,3,0.2) 0%, transparent 70%)',
        }}
      />

      {/* Minimal Header */}
      <header className="relative z-20 w-full">
        <div className="w-full max-w-[920px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between">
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

      {/* Focused Split Hero: Interactive Thoughts Card Demo on Left, Word-Swipe Hero + Entry on Right */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-5 sm:px-8 py-8 sm:py-12">
        <div className="w-full max-w-[920px] grid grid-cols-1 md:grid-cols-12 gap-10 md:gap-9 items-center">
          {/* LEFT: Interactive Fanned Thoughts Card Demo */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={MAC_SHEET}
            className="md:col-span-6 order-2 md:order-1"
          >
            <HeroCardDemo />
          </motion.div>

          {/* RIGHT: Word-Swipe Hero Headline + Name-Only Entry */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.42, delay: 0.06, ease: MAC_EASE }}
            className="md:col-span-6 order-1 md:order-2 max-w-[420px] mx-auto md:mx-0 w-full"
          >
            <div className="mb-7 text-left">
              <h1 className="font-serif-editorial text-[2.65rem] sm:text-[3.35rem] leading-[1.08] text-[var(--text-primary)] tracking-tight">
                <span className="block">Remember</span>
                <span className="flex items-baseline gap-[0.22em]">
                  <span className="italic text-[var(--accent-warm)]">the</span>
                  <span className="relative inline-flex items-baseline overflow-hidden h-[1.22em] align-bottom min-w-[185px]">
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.span
                        key={currentWord}
                        initial={{ y: '68%', opacity: 0, filter: 'blur(5px)' }}
                        animate={{ y: '0%', opacity: 1, filter: 'blur(0px)' }}
                        exit={{ y: '-68%', opacity: 0, filter: 'blur(5px)' }}
                        transition={{ duration: 0.52, ease: MAC_EASE }}
                        className="italic text-[var(--accent-warm)] whitespace-nowrap"
                      >
                        {currentWord}
                      </motion.span>
                    </AnimatePresence>
                  </span>
                </span>
                <span className="block">before it fades.</span>
              </h1>

              {/* Synced hairline sweep */}
              <div className="mt-3.5 h-px w-20 overflow-hidden rounded-full bg-[var(--border-hairline)]">
                <motion.div
                  key={`bar-${wordIdx}`}
                  initial={{ x: '-100%' }}
                  animate={{ x: '100%' }}
                  transition={{ duration: 2.55, ease: 'linear' }}
                  className="h-full w-full bg-gradient-to-r from-transparent via-[var(--accent-warm)]/80 to-transparent"
                />
              </div>

              <p className="mt-3.5 text-sm text-[var(--text-secondary)] leading-relaxed">
                Pin thoughts worth keeping — anchored to the real incidents that proved them true.
              </p>
            </div>

            {/* Clean Focus Entry Card */}
            <div className="surface-float rounded-3xl p-5 sm:p-6">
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
                      className="space-y-3.5"
                    >
                      <div>
                        <label
                          htmlFor="guest-name"
                          className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5"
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
                          className="w-full rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2.5 font-serif-editorial text-2xl text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/55 outline-none focus:border-[var(--accent-warm)] transition-colors"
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

                    <div className="mt-4 pt-3.5 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2 text-xs">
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
                      className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors mb-3.5 cursor-pointer"
                    >
                      <ArrowLeft className="h-3 w-3" /> Just use my name
                    </button>

                    <div className="relative grid grid-cols-2 p-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] mb-4">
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
                      className="space-y-3"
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
                              className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-warm)] transition-colors"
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
                          className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-warm)] transition-colors"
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
                          placeholder={
                            accountMode === 'register' ? 'At least 6 characters' : '••••••••'
                          }
                          className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-warm)] transition-colors"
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
        </div>
      </main>
    </div>
  );
};
