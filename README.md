 <div align="center">

# Etch

**Remember the moment before it fades.**

A minimal personal manual for keeping thoughts, habits, lessons, and boundaries anchored to the real incidents that proved them true.

[etch](https://etch-red.vercel.app)

</div>

---

<div align="center">

### Preview

<img width="100%" src="https://github.com/user-attachments/assets/a52e3601-673a-4032-bb76-05549f0a984c" alt="Etch UI Preview" />

</div>

### Features

<table>
  <tr>
    <th align="center">Pinned Deck</th>
    <th align="center">Vault</th>
  </tr>
  <tr>
    <td width="50%">
      <img src="https://github.com/user-attachments/assets/d05f65f8-aff2-4102-81b8-03ea13bce7b4" width="100%" alt="Pinned Deck" />
    </td>
    <td width="50%">
      <img src="https://github.com/user-attachments/assets/6d06054d-91c4-49e9-aab6-efd331863225" width="100%" alt="Vault" />
    </td>
  </tr>
</table>

---

## Features

- **Pinned Deck** — Swipe, drag, trackpad-scroll, or click card edges to browse; click the center to flip and read the origin incident.
- **Personal Vault** — Search with `/`, press `N` to add an etch, and click any card to expand, edit, delete, or attach more incidents.
- **No-Friction Start** — Enter just a name for instant local storage, or verify your email with a 6-digit code to create an account and sync across devices.
- **End-to-End Encrypted Cloud Storage** — Accounts store names, emails, thoughts, and incidents encrypted with per-user AES-256-GCM (`HKDF-SHA256`) in Neon Postgres.
- **System Theme** — Automatically follows your OS light/dark preference with manual toggle.

## Stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, Framer Motion
- **Backend:** Express on Vercel Functions, Neon Postgres (`@neondatabase/serverless`)
- **Security:** AES-256-GCM (per-user HKDF keys + AAD), HMAC-SHA256 email & OTP index, 6-digit OTP email verification, scrypt passwords, SHA-256 `HttpOnly` sessions

## Local Setup

```bash
git clone https://github.com/c2-07/etch.git
cd etch
npm install
npm run dev
```

### Environment Variables (for Neon Postgres / Vercel)

```env
DATABASE_URL=postgres://...
ETCH_ENCRYPTION_KEY=<64-char-hex-key>
RESEND_API_KEY=re_...
# Optional (defaults to "Etch <onboarding@resend.dev>")
EMAIL_FROM="Etch <noreply@yourdomain.com>"
```

> Generate a 256-bit key: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
