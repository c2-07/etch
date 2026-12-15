import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { hasNeonDatabase } from './store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.join(__dirname, '..');

// Load .env.local or .env in local runs if present (Vercel injects env vars automatically)
for (const envFile of ['.env.local', '.env']) {
  const envPath = path.join(rootDir, envFile);
  if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(envPath);
    } catch {
      // ignore malformed env file
    }
  }
}

const app = createApp();
const PORT = process.env.PORT || 3001;

// Serve production Vite build when running standalone Node server
const distDir = path.join(rootDir, 'dist');
if (process.env.NODE_ENV === 'production' && fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, () => {
  const mode = hasNeonDatabase() ? 'Neon Postgres (AES-256-GCM encrypted)' : 'Local SQLite';
  console.log(`Etch API running on http://localhost:${PORT} [${mode}]`);
});
