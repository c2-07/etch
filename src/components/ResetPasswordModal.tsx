import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, KeyRound, Mail, ArrowRight } from 'lucide-react';
import { api } from '../lib/api';
import { sound } from '../lib/sound';
import { MAC_SHEET } from '../lib/motion';
import type { User, UserStats } from '../types';
import { OtpCodeInput } from './OtpCodeInput';

interface ResetPasswordModalProps {
  open: boolean;
  email: string;
  onClose: () => void;
  onSuccess: (user: User, stats: UserStats) => void;
}

type Step = 'send' | 'otp' | 'password';

export const ResetPasswordModal: React.FC<ResetPasswordModalProps> = ({
  open,
  email,
  onClose,
  onSuccess,
}) => {
  const [step, setStep] = useState<Step>('send');
  const [otpCode, setOtpCode] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setStep('send');
    setOtpCode('');
    setResetToken('');
    setNewPassword('');
    setConfirmPassword('');
    setCooldown(0);
    setError('');
  }, [open]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(id);
  }, [cooldown]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const passwordStrength =
    newPassword.length === 0 ? 0 : newPassword.length < 6 ? 1 : newPassword.length < 10 ? 2 : 3;

  const handleSendCode = async () => {
    setLoading(true);
    setError('');
    try {
      await api.requestOtp({ email, purpose: 'reset' });
      sound.tick(620);
      setStep('otp');
      setOtpCode('');
      setCooldown(30);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send verification code.');
      sound.tick(240);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(otpCode)) {
      setError('Please enter the 6-digit verification code.');
      sound.tick(240);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const res = await api.verifyResetOtp({ email, code: otpCode });
      sound.tick(680);
      setResetToken(res.resetToken);
      setStep('password');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid verification code.');
      sound.tick(240);
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      sound.tick(240);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.');
      sound.tick(240);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const res = await api.resetPassword({ email, resetToken, newPassword });
      sound.anchorComplete();
      onSuccess(res.user, res.stats);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update password.');
      sound.tick(240);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.26, ease: [0.32, 0.72, 0, 1] }}
            onClick={onClose}
            className="fixed inset-0 bg-black/40 backdrop-blur-xs"
          />

          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reset-password-title"
            initial={{ opacity: 0, y: 18, scale: 0.965 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.975 }}
            transition={MAC_SHEET}
            className="relative z-10 w-full max-w-md rounded-t-3xl sm:rounded-3xl surface-float p-6"
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono-meta text-[11px] uppercase tracking-widest text-[var(--text-muted)]">
                  Account
                </span>
                <span className="text-[var(--border-hairline)]">·</span>
                <span className="font-mono-meta text-[11px] text-[var(--accent-warm)] truncate">
                  {email}
                </span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="h-7 w-7 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mb-5">
              <h2
                id="reset-password-title"
                className="font-serif-editorial text-2xl text-[var(--text-primary)]"
              >
                Reset password
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-1">
                {step === 'send' &&
                  `We’ll send a 6-digit verification code to ${email} before you set a new password.`}
                {step === 'otp' &&
                  `Enter the 6-digit verification code we sent to ${email}.`}
                {step === 'password' &&
                  'Email verified. Choose a new password — other active sessions will be signed out.'}
              </p>
            </div>

            {step === 'send' && (
              <div className="space-y-4">
                {error && (
                  <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-700 dark:text-rose-300">
                    {error}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-hairline)]">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-full px-4 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    disabled={loading}
                    type="button"
                    onClick={handleSendCode}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] px-5 py-2 text-xs font-semibold hover:opacity-92 disabled:opacity-50 cursor-pointer shadow-xs"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    <span>{loading ? 'Sending…' : 'Send 6-digit code'}</span>
                  </motion.button>
                </div>
              </div>
            )}

            {step === 'otp' && (
              <form onSubmit={handleVerifyOtp} className="space-y-4">
                <OtpCodeInput value={otpCode} onChange={setOtpCode} disabled={loading} />

                <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                  <span>Code expires in 10 minutes</span>
                  <button
                    type="button"
                    disabled={cooldown > 0 || loading}
                    onClick={handleSendCode}
                    className="hover:text-[var(--text-primary)] disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
                  </button>
                </div>

                {error && (
                  <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-700 dark:text-rose-300">
                    {error}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-hairline)]">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-full px-4 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    disabled={loading || otpCode.length !== 6}
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] px-5 py-2 text-xs font-semibold hover:opacity-92 disabled:opacity-50 cursor-pointer shadow-xs"
                  >
                    <span>{loading ? 'Verifying…' : 'Verify code'}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </motion.button>
                </div>
              </form>
            )}

            {step === 'password' && (
              <form onSubmit={handleResetPassword} className="space-y-3.5">
                <div>
                  <label
                    htmlFor="new-password-input"
                    className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1.5"
                  >
                    New password
                  </label>
                  <input
                    id="new-password-input"
                    type="password"
                    autoFocus
                    autoComplete="new-password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/60 outline-none focus:border-[var(--accent-warm)] focus:ring-2 focus:ring-amber-500/12 transition-all"
                  />
                  {newPassword.length > 0 && (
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
                    htmlFor="confirm-password-input"
                    className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1.5"
                  >
                    Confirm new password
                  </label>
                  <input
                    id="confirm-password-input"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat new password"
                    className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/60 outline-none focus:border-[var(--accent-warm)] focus:ring-2 focus:ring-amber-500/12 transition-all"
                  />
                </div>

                {error && (
                  <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-700 dark:text-rose-300">
                    {error}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-hairline)]">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-full px-4 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    disabled={loading}
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] px-5 py-2 text-xs font-semibold hover:opacity-92 disabled:opacity-50 cursor-pointer shadow-xs"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    <span>{loading ? 'Updating…' : 'Update password'}</span>
                  </motion.button>
                </div>
              </form>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
