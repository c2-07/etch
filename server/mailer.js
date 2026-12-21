let customSender = null;

export function setMailSender(fn) {
  customSender = typeof fn === 'function' ? fn : null;
}

export async function sendOtpEmail({ to, code, purpose }) {
  const isReset = purpose === 'reset';
  const subject = isReset
    ? `${code} is your Etch password reset code`
    : `${code} is your Etch verification code`;

  const heading = isReset ? 'Reset your password' : 'Verify your email';
  const intro = isReset
    ? 'Use this 6-digit code to verify your identity and reset your Etch password.'
    : 'Use this 6-digit code to verify your email and finish setting up your Etch account.';

  const text = `${heading}\n\n${intro}\n\nVerification code: ${code}\n\nThis code expires in 10 minutes. If you didn’t request this, you can safely ignore this email.`;

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 460px; margin: 0 auto; padding: 32px 24px; color: #1c1917;">
      <p style="font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: #78716c; margin: 0 0 12px;">Etch</p>
      <h1 style="font-size: 24px; font-weight: 600; margin: 0 0 12px; letter-spacing: -0.02em;">${heading}</h1>
      <p style="font-size: 14px; line-height: 1.6; color: #57534e; margin: 0 0 24px;">${intro}</p>
      <div style="background: #f5f5f4; border: 1px solid #e7e5e4; border-radius: 14px; padding: 18px 20px; text-align: center; margin-bottom: 24px;">
        <span style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 32px; font-weight: 700; letter-spacing: 0.28em; color: #1c1917;">${code}</span>
      </div>
      <p style="font-size: 12px; line-height: 1.5; color: #78716c; margin: 0;">
        This code expires in 10 minutes. If you didn’t request this email, you can safely ignore it.
      </p>
    </div>
  `.trim();

  if (customSender) {
    await customSender({ to, code, purpose, subject, text, html });
    return { delivery: 'custom' };
  }

  const resendApiKey = (process.env.RESEND_API_KEY || '').trim();
  const from = (process.env.EMAIL_FROM || 'Etch <onboarding@resend.dev>').trim();

  if (resendApiKey) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from, to: [to], subject, text, html }),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      console.error('[Etch Mail Error]', res.status, detail);
      const err = new Error('Could not send verification email. Please try again.');
      err.status = 502;
      throw err;
    }

    return { delivery: 'resend' };
  }

  if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
    const err = new Error(
      'Email delivery is not configured. Please set RESEND_API_KEY in environment variables.'
    );
    err.status = 503;
    throw err;
  }

  console.info(`[Etch OTP] (${purpose}) ${to} -> ${code}`);
  return { delivery: 'console' };
}
