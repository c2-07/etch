import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  KeyRound,
  Lock,
  Mail,
  Moon,
  Sparkles,
  Sun,
} from 'lucide-react';
import { ApiError, api } from '../lib/api';
import { sound } from '../lib/sound';
import { MAC_EASE, MAC_SHEET, MAC_SPRING_CONTROL } from '../lib/motion';
import type { User, UserStats } from '../types';
import { QuillMark } from './QuillMark';
import { GitHubLink } from './GitHubLink';
import { AutoFitQuote, FannedCardDeck, type DeckItem } from './FannedCardDeck';
import { OtpCodeInput } from './OtpCodeInput';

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

interface DemoCard extends DeckItem {
  statement: string;
  date: string;
  incidentDate: string;
  incidentTitle: string;
  incidentStory: string;
}

const DEMO_CARDS: DemoCard[] = [
  {
    id: 'demo-1',
    hasBackFace: true,
    statement: 'Be good at what you do.',
    date: 'Nov 4, 2026',
    incidentDate: 'Nov 4, 2026 · 4:12 PM',
    incidentTitle: 'The afternoon nobody had to double-check my work',
    incidentStory:
      'Sounds generic on paper, until a messy incident hit at 4 PM and everyone in the room went quiet waiting for the one person who actually knew the craft cold. Competence creates a calm room.',
  },
  {
    id: 'demo-2',
    hasBackFace: true,
    statement: 'Never send a sharp reply when you are tired or hungry.',
    date: 'Nov 19, 2026',
    incidentDate: 'Nov 19, 2026 · 11:40 PM',
    incidentTitle: 'The late-night message I wished I could unsend',
    incidentStory:
      'Replied defensively after skipping dinner and debugging for six hours. Re-read it over coffee the next morning — they were genuinely trying to help. Sleep on anything that makes your chest tighten.',
  },
  {
    id: 'demo-3',
    hasBackFace: true,
    statement: 'Take a 15-minute walk without headphones before opening social apps.',
    date: 'Dec 2, 2026',
    incidentDate: 'Dec 2, 2026 · 7:35 AM',
    incidentTitle: 'Solved a week-long block two streets from home',
    incidentStory:
      'Forgot my headphones on a Tuesday morning walk. Within ten minutes of real silence, my brain untangled a problem I had stared at all week. Input crowds out your own thoughts if you never leave empty air.',
  },
];

const HeroCardDemo: React.FC = () => {
  const [idx, setIdx] = useState(0);

  return (
    <div className="w-full max-w-[390px] mx-auto lg:mx-0">
      <FannedCardDeck
        items={DEMO_CARDS}
        index={idx}
        onIndexChange={setIdx}
        className="h-[300px] sm:h-[320px] mr-6"
        renderFront={(card) => (
          <div className="p-6 sm:p-7 flex flex-col justify-between h-full">
            <AutoFitQuote text={card.statement} compact />

            <div className="pt-3.5 border-t border-[var(--border-hairline)] flex items-center justify-between text-[11px] text-[var(--text-muted)] shrink-0">
              <Sparkles className="h-3.5 w-3.5 text-[var(--text-muted)]/65 group-hover/card:text-[var(--accent-warm)] transition-colors" />
              <span className="font-mono-meta">{card.date}</span>
            </div>
          </div>
        )}
        renderBack={(card) => (
          <div className="p-6 sm:p-7 flex flex-col justify-between h-full overflow-hidden">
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
        )}
      />

      {/* Quiet caption below demo stack */}
      <div className="mt-10 flex items-center justify-between px-1 mr-6 text-[11px] text-[var(--text-muted)]/80">
        <span>Click center to flip · Swipe or edges to browse</span>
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
  const [accountMode, setAccountMode] = useState<'login' | 'signup' | 'reset'>('login');
  const [signupStep, setSignupStep] = useState<'email' | 'otp' | 'password'>('email');
  const [resetStep, setResetStep] = useState<'email' | 'otp' | 'password'>('email');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [info, setInfo] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState('');
  const [shakeKey, setShakeKey] = useState(0);
  const [loading, setLoading] = useState(false);
  const [wordIdx, setWordIdx] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setWordIdx((i) => (i + 1) % HERO_WORDS.length);
    }, 2600);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(id);
  }, [cooldown]);

  const resetAccountFlow = (
    nextMode?: 'login' | 'signup' | 'reset',
    opts?: { keepEmail?: boolean; info?: string }
  ) => {
    setPassword('');
    setConfirmPassword('');
    setDisplayName('');
    setOtpCode('');
    setResetToken('');
    setError('');
    setCooldown(0);
    setSignupStep('email');
    setResetStep('email');
    setInfo(opts?.info ?? '');
    if (!opts?.keepEmail) {
      setEmail('');
    }
    if (nextMode) {
      setAccountMode(nextMode);
    }
  };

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

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const data = await api.login({ email, password });
      sound.anchorComplete();
      onAuthenticated(data.user, data.stats);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'PASSWORD_NOT_SET') {
        sound.tick(420);
        resetAccountFlow('signup', {
          keepEmail: true,
          info: 'This email has not set a password yet. Send a 6-digit code to finish setup.',
        });
      } else {
        triggerError(err instanceof Error ? err.message : 'Authentication failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRequestOtp = async (purpose: 'signup' | 'reset', e?: React.FormEvent) => {
    e?.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api.requestOtp({ email, purpose });
      sound.tick(620);
      if (purpose === 'signup') {
        setSignupStep('otp');
        setInfo('');
      } else {
        setResetStep('otp');
      }
      setOtpCode('');
      setCooldown(30);
    } catch (err) {
      triggerError(err instanceof Error ? err.message : 'Could not send verification code.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifySignupOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(otpCode)) {
      triggerError('Please enter the 6-digit verification code.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await api.verifySignupOtp({ email, code: otpCode });
      if (res.needsPassword) {
        sound.tick(680);
        setSignupStep('password');
        setPassword('');
        setConfirmPassword('');
        setError('');
      } else {
        sound.anchorComplete();
        onAuthenticated(res.user, res.stats);
      }
    } catch (err) {
      triggerError(err instanceof Error ? err.message : 'Invalid verification code.');
    } finally {
      setLoading(false);
    }
  };

  const handleSetInitialPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 6) {
      triggerError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      triggerError('Passwords do not match.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await api.setInitialPassword({
        password,
        name: displayName.trim() || undefined,
      });
      sound.anchorComplete();
      onAuthenticated(res.user, res.stats);
    } catch (err) {
      triggerError(err instanceof Error ? err.message : 'Could not save password.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyResetOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(otpCode)) {
      triggerError('Please enter the 6-digit verification code.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await api.verifyResetOtp({ email, code: otpCode });
      sound.tick(680);
      setResetToken(res.resetToken);
      setResetStep('password');
      setPassword('');
      setConfirmPassword('');
      setError('');
    } catch (err) {
      triggerError(err instanceof Error ? err.message : 'Invalid verification code.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 6) {
      triggerError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      triggerError('Passwords do not match.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await api.resetPassword({
        email,
        resetToken,
        newPassword: password,
      });
      sound.anchorComplete();
      onAuthenticated(res.user, res.stats);
    } catch (err) {
      triggerError(err instanceof Error ? err.message : 'Could not update password.');
    } finally {
      setLoading(false);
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

          <div className="flex items-center gap-1">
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
          </div>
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

            {/* Minimal Inline Entry (no heavy card wrapper, no Demo button) */}
            <div className="mt-6">
              <AnimatePresence mode="wait" initial={false}>
                {view === 'guest' ? (
                  <motion.div
                    key="guest-view"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.22, ease: MAC_EASE }}
                  >
                    <motion.form
                      key={shakeKey}
                      animate={error ? { x: [0, -6, 6, -4, 4, 0] } : {}}
                      transition={{ duration: 0.34 }}
                      onSubmit={handleGuestSubmit}
                      className="space-y-2.5"
                    >
                      <div className="flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)]/85 p-1.5 pl-4 focus-within:border-[var(--accent-warm)] transition-colors shadow-2xs">
                        <input
                          id="guest-name"
                          autoFocus
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Your name"
                          aria-label="Your name"
                          className="flex-1 min-w-0 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/70 outline-none py-1"
                        />
                        <motion.button
                          whileTap={{ scale: 0.97 }}
                          disabled={loading}
                          type="submit"
                          className="shrink-0 rounded-full bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] px-4 py-2 text-xs font-semibold hover:opacity-92 transition-opacity disabled:opacity-60 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <span>{loading ? 'Opening…' : 'Begin'}</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </motion.button>
                      </div>

                      {error && (
                        <div className="px-3 text-xs text-rose-600 dark:text-rose-400">
                          {error}
                        </div>
                      )}
                    </motion.form>

                    <div className="mt-3 pl-1">
                      <button
                        type="button"
                        onClick={() => {
                          sound.tick(520);
                          setError('');
                          setInfo('');
                          setView('account');
                        }}
                        className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                      >
                        Sign in or create an account
                      </button>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="account-view"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.22, ease: MAC_EASE }}
                    className="space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      {accountMode === 'reset' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              sound.tick(480);
                              resetAccountFlow('login', { keepEmail: true });
                            }}
                            className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                          >
                            <ArrowLeft className="h-3 w-3" /> Back to Sign In
                          </button>

                          <span className="font-mono-meta text-[11px] uppercase tracking-widest text-[var(--text-muted)]">
                            Reset password
                          </span>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              sound.tick(480);
                              setError('');
                              setInfo('');
                              setView('guest');
                            }}
                            className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                          >
                            <ArrowLeft className="h-3 w-3" /> Back
                          </button>

                          <div className="relative inline-flex p-0.5 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
                            {(['login', 'signup'] as const).map((tab) => {
                              const active = accountMode === tab;
                              return (
                                <button
                                  key={tab}
                                  type="button"
                                  onClick={() => {
                                    sound.tick(520);
                                    resetAccountFlow(tab, { keepEmail: true });
                                  }}
                                  className={`relative z-10 isolate px-3 py-1 text-[11px] font-medium rounded-full transition-colors cursor-pointer ${
                                    active
                                      ? 'text-[var(--text-primary)]'
                                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                  }`}
                                >
                                  {active && (
                                    <motion.div
                                      layoutId="auth-tab-pill"
                                      transition={MAC_SPRING_CONTROL}
                                      className="absolute inset-0 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] -z-10"
                                    />
                                  )}
                                  {tab === 'login' ? 'Sign In' : 'Sign Up'}
                                </button>
                              );
                            })}
                          </div>
                        </>
                      )}
                    </div>

                    {accountMode === 'login' && (
                      <motion.form
                        key={`login-${shakeKey}`}
                        animate={error ? { x: [0, -6, 6, -4, 4, 0] } : {}}
                        transition={{ duration: 0.34 }}
                        onSubmit={handleLoginSubmit}
                        className="space-y-2.5"
                      >
                        <input
                          type="email"
                          required
                          autoComplete="email"
                          autoCapitalize="none"
                          autoCorrect="off"
                          spellCheck={false}
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="Email"
                          aria-label="Email"
                          className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]/85 px-3.5 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/70 outline-none focus:border-[var(--accent-warm)] transition-colors"
                        />

                        <div className="flex items-center gap-2">
                          <input
                            type="password"
                            required
                            autoComplete="current-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Password"
                            aria-label="Password"
                            className="flex-1 min-w-0 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]/85 px-3.5 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/70 outline-none focus:border-[var(--accent-warm)] transition-colors"
                          />

                          <motion.button
                            whileTap={{ scale: 0.97 }}
                            disabled={loading}
                            type="submit"
                            className="shrink-0 rounded-full bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] px-4 py-2 text-xs font-semibold hover:opacity-92 transition-opacity disabled:opacity-60 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <span>{loading ? '…' : 'Sign In'}</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </motion.button>
                        </div>

                        <div className="flex items-center justify-between px-1">
                          <button
                            type="button"
                            onClick={() => {
                              sound.tick(520);
                              resetAccountFlow('reset', { keepEmail: true });
                            }}
                            className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                          >
                            Forgot password?
                          </button>
                        </div>

                        {error && (
                          <div className="px-1 text-xs text-rose-600 dark:text-rose-400">
                            {error}
                          </div>
                        )}
                      </motion.form>
                    )}

                    {accountMode === 'signup' && signupStep === 'email' && (
                      <motion.form
                        key={`signup-email-${shakeKey}`}
                        animate={error ? { x: [0, -6, 6, -4, 4, 0] } : {}}
                        transition={{ duration: 0.34 }}
                        onSubmit={(e) => handleRequestOtp('signup', e)}
                        className="space-y-2.5"
                      >
                        <p className="text-[11px] text-[var(--text-muted)] leading-relaxed px-0.5">
                          First time? We’ll email a 6-digit code to verify your address.
                        </p>

                        {info && (
                          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200 leading-relaxed">
                            {info}
                          </div>
                        )}

                        <div className="flex items-center gap-2">
                          <input
                            type="email"
                            required
                            autoComplete="email"
                            autoCapitalize="none"
                            autoCorrect="off"
                            spellCheck={false}
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="Email"
                            aria-label="Email"
                            className="flex-1 min-w-0 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]/85 px-3.5 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/70 outline-none focus:border-[var(--accent-warm)] transition-colors"
                          />

                          <motion.button
                            whileTap={{ scale: 0.97 }}
                            disabled={loading}
                            type="submit"
                            className="shrink-0 rounded-full bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] px-4 py-2 text-xs font-semibold hover:opacity-92 transition-opacity disabled:opacity-60 inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Mail className="h-3.5 w-3.5" />
                            <span>{loading ? 'Sending…' : 'Send code'}</span>
                          </motion.button>
                        </div>

                        {error && (
                          <div className="px-1 text-xs text-rose-600 dark:text-rose-400">
                            {error}
                          </div>
                        )}
                      </motion.form>
                    )}

                    {accountMode === 'signup' && signupStep === 'otp' && (
                      <motion.form
                        key={`signup-otp-${shakeKey}`}
                        animate={error ? { x: [0, -6, 6, -4, 4, 0] } : {}}
                        transition={{ duration: 0.34 }}
                        onSubmit={handleVerifySignupOtp}
                        className="space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2 px-0.5">
                          <p className="text-[11px] text-[var(--text-muted)] leading-relaxed min-w-0">
                            Enter the 6-digit code sent to{' '}
                            <span className="font-mono-meta text-[var(--text-primary)] break-all">
                              {email}
                            </span>
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              sound.tick(480);
                              setOtpCode('');
                              setError('');
                              setSignupStep('email');
                            }}
                            className="shrink-0 text-[11px] text-[var(--accent-warm)] hover:opacity-80 transition-opacity cursor-pointer"
                          >
                            Change
                          </button>
                        </div>

                        <OtpCodeInput value={otpCode} onChange={setOtpCode} disabled={loading} />

                        <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] px-0.5">
                          <span>Code expires in 10 minutes</span>
                          <button
                            type="button"
                            disabled={cooldown > 0 || loading}
                            onClick={() => void handleRequestOtp('signup')}
                            className="hover:text-[var(--text-primary)] disabled:opacity-50 transition-colors cursor-pointer"
                          >
                            {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
                          </button>
                        </div>

                        {error && (
                          <div className="px-1 text-xs text-rose-600 dark:text-rose-400">
                            {error}
                          </div>
                        )}

                        <motion.button
                          whileTap={{ scale: 0.98 }}
                          disabled={loading || otpCode.length !== 6}
                          type="submit"
                          className="w-full rounded-full bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] px-4 py-2 text-xs font-semibold hover:opacity-92 transition-opacity disabled:opacity-50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <span>{loading ? 'Verifying…' : 'Verify code'}</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </motion.button>
                      </motion.form>
                    )}

                    {accountMode === 'signup' && signupStep === 'password' && (
                      <motion.form
                        key={`signup-password-${shakeKey}`}
                        animate={error ? { x: [0, -6, 6, -4, 4, 0] } : {}}
                        transition={{ duration: 0.34 }}
                        onSubmit={handleSetInitialPassword}
                        className="space-y-2.5"
                      >
                        <p className="text-[11px] text-[var(--text-muted)] leading-relaxed px-0.5">
                          Email verified. Choose a password to finish creating your account.
                        </p>

                        <input
                          type="text"
                          autoComplete="name"
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder="Display name (optional)"
                          aria-label="Display name (optional)"
                          className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]/85 px-3.5 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/70 outline-none focus:border-[var(--accent-warm)] transition-colors"
                        />

                        <input
                          type="password"
                          required
                          minLength={6}
                          autoFocus
                          autoComplete="new-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="New password (6+ chars)"
                          aria-label="New password"
                          className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]/85 px-3.5 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/70 outline-none focus:border-[var(--accent-warm)] transition-colors"
                        />

                        {password.length > 0 && (
                          <div className="flex items-center gap-1.5 pt-0.5 px-0.5">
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

                        <input
                          type="password"
                          required
                          minLength={6}
                          autoComplete="new-password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Confirm password"
                          aria-label="Confirm password"
                          className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]/85 px-3.5 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/70 outline-none focus:border-[var(--accent-warm)] transition-colors"
                        />

                        {error && (
                          <div className="px-1 text-xs text-rose-600 dark:text-rose-400">
                            {error}
                          </div>
                        )}

                        <motion.button
                          whileTap={{ scale: 0.98 }}
                          disabled={loading}
                          type="submit"
                          className="w-full rounded-full bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] px-4 py-2 text-xs font-semibold hover:opacity-92 transition-opacity disabled:opacity-60 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          <span>{loading ? 'Saving…' : 'Finish setup'}</span>
                        </motion.button>
                      </motion.form>
                    )}

                    {accountMode === 'reset' && resetStep === 'email' && (
                      <motion.form
                        key={`reset-email-${shakeKey}`}
                        animate={error ? { x: [0, -6, 6, -4, 4, 0] } : {}}
                        transition={{ duration: 0.34 }}
                        onSubmit={(e) => handleRequestOtp('reset', e)}
                        className="space-y-2.5"
                      >
                        <p className="text-[11px] text-[var(--text-muted)] leading-relaxed px-0.5">
                          Enter your email and we’ll send a 6-digit code to reset your password.
                        </p>

                        <div className="flex items-center gap-2">
                          <input
                            type="email"
                            required
                            autoComplete="email"
                            autoCapitalize="none"
                            autoCorrect="off"
                            spellCheck={false}
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="Email"
                            aria-label="Email"
                            className="flex-1 min-w-0 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]/85 px-3.5 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/70 outline-none focus:border-[var(--accent-warm)] transition-colors"
                          />

                          <motion.button
                            whileTap={{ scale: 0.97 }}
                            disabled={loading}
                            type="submit"
                            className="shrink-0 rounded-full bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] px-4 py-2 text-xs font-semibold hover:opacity-92 transition-opacity disabled:opacity-60 inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Mail className="h-3.5 w-3.5" />
                            <span>{loading ? 'Sending…' : 'Send code'}</span>
                          </motion.button>
                        </div>

                        {error && (
                          <div className="px-1 text-xs text-rose-600 dark:text-rose-400">
                            {error}
                          </div>
                        )}
                      </motion.form>
                    )}

                    {accountMode === 'reset' && resetStep === 'otp' && (
                      <motion.form
                        key={`reset-otp-${shakeKey}`}
                        animate={error ? { x: [0, -6, 6, -4, 4, 0] } : {}}
                        transition={{ duration: 0.34 }}
                        onSubmit={handleVerifyResetOtp}
                        className="space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2 px-0.5">
                          <p className="text-[11px] text-[var(--text-muted)] leading-relaxed min-w-0">
                            Enter the 6-digit code sent to{' '}
                            <span className="font-mono-meta text-[var(--text-primary)] break-all">
                              {email}
                            </span>
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              sound.tick(480);
                              setOtpCode('');
                              setError('');
                              setResetStep('email');
                            }}
                            className="shrink-0 text-[11px] text-[var(--accent-warm)] hover:opacity-80 transition-opacity cursor-pointer"
                          >
                            Change
                          </button>
                        </div>

                        <OtpCodeInput value={otpCode} onChange={setOtpCode} disabled={loading} />

                        <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] px-0.5">
                          <span>Code expires in 10 minutes</span>
                          <button
                            type="button"
                            disabled={cooldown > 0 || loading}
                            onClick={() => void handleRequestOtp('reset')}
                            className="hover:text-[var(--text-primary)] disabled:opacity-50 transition-colors cursor-pointer"
                          >
                            {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
                          </button>
                        </div>

                        {error && (
                          <div className="px-1 text-xs text-rose-600 dark:text-rose-400">
                            {error}
                          </div>
                        )}

                        <motion.button
                          whileTap={{ scale: 0.98 }}
                          disabled={loading || otpCode.length !== 6}
                          type="submit"
                          className="w-full rounded-full bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] px-4 py-2 text-xs font-semibold hover:opacity-92 transition-opacity disabled:opacity-50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <span>{loading ? 'Verifying…' : 'Verify code'}</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </motion.button>
                      </motion.form>
                    )}

                    {accountMode === 'reset' && resetStep === 'password' && (
                      <motion.form
                        key={`reset-password-${shakeKey}`}
                        animate={error ? { x: [0, -6, 6, -4, 4, 0] } : {}}
                        transition={{ duration: 0.34 }}
                        onSubmit={handleResetPasswordSubmit}
                        className="space-y-2.5"
                      >
                        <p className="text-[11px] text-[var(--text-muted)] leading-relaxed px-0.5">
                          Email verified. Choose a new password to sign back in.
                        </p>

                        <input
                          type="password"
                          required
                          minLength={6}
                          autoFocus
                          autoComplete="new-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="New password (6+ chars)"
                          aria-label="New password"
                          className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]/85 px-3.5 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/70 outline-none focus:border-[var(--accent-warm)] transition-colors"
                        />

                        {password.length > 0 && (
                          <div className="flex items-center gap-1.5 pt-0.5 px-0.5">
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

                        <input
                          type="password"
                          required
                          minLength={6}
                          autoComplete="new-password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Confirm new password"
                          aria-label="Confirm new password"
                          className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]/85 px-3.5 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/70 outline-none focus:border-[var(--accent-warm)] transition-colors"
                        />

                        {error && (
                          <div className="px-1 text-xs text-rose-600 dark:text-rose-400">
                            {error}
                          </div>
                        )}

                        <motion.button
                          whileTap={{ scale: 0.98 }}
                          disabled={loading}
                          type="submit"
                          className="w-full rounded-full bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] px-4 py-2 text-xs font-semibold hover:opacity-92 transition-opacity disabled:opacity-60 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          <span>{loading ? 'Updating…' : 'Update password'}</span>
                        </motion.button>
                      </motion.form>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Quiet end-to-end encryption assurance */}
              <div className="mt-5 pt-4 border-t border-[var(--border-hairline)]/60 flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                <Lock className="h-3 w-3 text-[var(--accent-warm)] shrink-0" />
                <span>Everything you write is end-to-end encrypted.</span>
              </div>
            </div>
          </motion.div>
        </div>
      </main>
    </div>
  );
};
