import React, { useEffect, useRef } from 'react';

interface OtpCodeInputProps {
  value: string;
  onChange: (code: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
}

const DIGITS = 6;

export const OtpCodeInput: React.FC<OtpCodeInputProps> = ({
  value,
  onChange,
  disabled = false,
  autoFocus = true,
}) => {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const chars = Array.from({ length: DIGITS }, (_, i) => value[i] || '');

  useEffect(() => {
    if (autoFocus && !disabled) {
      refs.current[0]?.focus();
    }
  }, [autoFocus, disabled]);

  const updateAt = (index: number, digit: string) => {
    const next = chars.slice();
    next[index] = digit;
    onChange(next.join(''));
  };

  const handleChange = (index: number, raw: string) => {
    const digitsOnly = raw.replace(/\D/g, '');
    if (!digitsOnly) {
      updateAt(index, '');
      return;
    }

    if (digitsOnly.length > 1) {
      const next = chars.slice();
      for (let i = 0; i < digitsOnly.length && index + i < DIGITS; i += 1) {
        next[index + i] = digitsOnly[i];
      }
      onChange(next.join(''));
      const focusIdx = Math.min(index + digitsOnly.length, DIGITS - 1);
      refs.current[focusIdx]?.focus();
      return;
    }

    updateAt(index, digitsOnly);
    if (index < DIGITS - 1) {
      refs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (chars[index]) {
        updateAt(index, '');
      } else if (index > 0) {
        updateAt(index - 1, '');
        refs.current[index - 1]?.focus();
      }
      e.preventDefault();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      refs.current[index - 1]?.focus();
      e.preventDefault();
    } else if (e.key === 'ArrowRight' && index < DIGITS - 1) {
      refs.current[index + 1]?.focus();
      e.preventDefault();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, DIGITS);
    if (!pasted) return;
    e.preventDefault();
    onChange(pasted);
    const focusIdx = Math.min(pasted.length, DIGITS - 1);
    refs.current[focusIdx]?.focus();
  };

  return (
    <div className="flex items-center justify-between gap-2" role="group" aria-label="6-digit verification code">
      {chars.map((char, idx) => (
        <input
          key={idx}
          ref={(el) => {
            refs.current[idx] = el;
          }}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={idx === 0 ? 'one-time-code' : 'off'}
          maxLength={DIGITS}
          disabled={disabled}
          value={char}
          onChange={(e) => handleChange(idx, e.target.value)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
          onPaste={handlePaste}
          onFocus={(e) => e.currentTarget.select()}
          aria-label={`Digit ${idx + 1} of ${DIGITS}`}
          className="h-11 w-full min-w-0 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-center font-mono-meta text-base font-semibold text-[var(--text-primary)] outline-none focus:border-[var(--accent-warm)] focus:ring-2 focus:ring-amber-500/15 transition-all disabled:opacity-50"
        />
      ))}
    </div>
  );
};
