// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  decryptField,
  encryptField,
  generateOtpCode,
  hashEmailLookup,
  hashOtpCode,
  hashPassword,
  hashSessionToken,
  hashUsernameLookup,
  isValidEmail,
  normalizeEmail,
  verifyOtpCode,
  verifyPassword,
} from '../../server/crypto.js';

describe('server/crypto', () => {
  describe('encryptField & decryptField', () => {
    it('round-trips plaintext per user with unique random IVs', () => {
      const plaintext = 'Never send a sharp reply when you are tired or hungry.';
      const enc1 = encryptField(plaintext, 'usr_alice');
      const enc2 = encryptField(plaintext, 'usr_alice');

      expect(enc1.startsWith('enc:v1:')).toBe(true);
      expect(enc2.startsWith('enc:v1:')).toBe(true);
      expect(enc1).not.toBe(enc2);

      expect(decryptField(enc1, 'usr_alice')).toBe(plaintext);
      expect(decryptField(enc2, 'usr_alice')).toBe(plaintext);
    });

    it('handles empty strings and legacy unencrypted values', () => {
      expect(encryptField('', 'usr_alice')).toBe('');
      expect(decryptField('', 'usr_alice')).toBe('');
      expect(decryptField('plain legacy text', 'usr_alice')).toBe('plain legacy text');
    });

    it('prevents decrypting ciphertext with a different userId', () => {
      const encrypted = encryptField('Private note', 'usr_alice');
      expect(() => decryptField(encrypted, 'usr_bob')).toThrow();
    });

    it('detects tampered ciphertext and malformed payloads', () => {
      const encrypted = encryptField('Important lesson', 'usr_alice');
      const parts = encrypted.slice('enc:v1:'.length).split(':');
      const tampered = `enc:v1:${parts[0]}:${parts[1]}:${Buffer.from('tampered').toString('base64')}`;

      expect(() => decryptField(tampered, 'usr_alice')).toThrow();
      expect(() => decryptField('enc:v1:broken-only-one-part', 'usr_alice')).toThrow(
        'Malformed encrypted payload.'
      );
    });
  });

  describe('hashEmailLookup', () => {
    it('normalizes case and whitespace deterministically and aliases hashUsernameLookup', () => {
      const h1 = hashEmailLookup('  Alice@Example.com ');
      const h2 = hashEmailLookup('alice@example.com');
      const h3 = hashEmailLookup('bob@example.com');

      expect(h1).toBe(h2);
      expect(h1).toBe(hashUsernameLookup('Alice@Example.com'));
      expect(h1).toMatch(/^[0-9a-f]{64}$/);
      expect(h1).not.toBe(h3);
    });
  });

  describe('normalizeEmail & isValidEmail', () => {
    it('trims and lowercases emails', () => {
      expect(normalizeEmail('  Alice@Example.COM  ')).toBe('alice@example.com');
      expect(normalizeEmail('')).toBe('');
    });

    it('validates email format', () => {
      expect(isValidEmail('alice@example.com')).toBe(true);
      expect(isValidEmail('  ALICE+tag@sub.example.co ')).toBe(true);

      expect(isValidEmail('')).toBe(false);
      expect(isValidEmail('alice')).toBe(false);
      expect(isValidEmail('alice@')).toBe(false);
      expect(isValidEmail('alice@domain')).toBe(false);
      expect(isValidEmail('alice smith@example.com')).toBe(false);
      expect(isValidEmail('@example.com')).toBe(false);
    });
  });

  describe('generateOtpCode', () => {
    it('produces zero-padded 6-digit numeric codes with randomness', () => {
      const codes = new Set();
      for (let i = 0; i < 40; i += 1) {
        const code = generateOtpCode();
        expect(code).toMatch(/^\d{6}$/);
        codes.add(code);
      }
      expect(codes.size).toBeGreaterThan(30);
    });
  });

  describe('hashOtpCode & verifyOtpCode', () => {
    it('hashes deterministically scoped by normalized email and purpose', () => {
      const h1 = hashOtpCode('  Alice@Example.COM ', 'signup', '123456');
      const h2 = hashOtpCode('alice@example.com', 'signup', '123456');
      const hReset = hashOtpCode('alice@example.com', 'reset', '123456');
      const hBob = hashOtpCode('bob@example.com', 'signup', '123456');

      expect(h1).toBe(h2);
      expect(h1).toMatch(/^[0-9a-f]{64}$/);
      expect(h1).not.toBe(hReset);
      expect(h1).not.toBe(hBob);
    });

    it('verifies matching codes and rejects mismatches or malformed hashes', () => {
      const hash = hashOtpCode('alice@example.com', 'signup', '042918');

      expect(verifyOtpCode('ALICE@example.com', 'signup', '042918', hash)).toBe(true);
      expect(verifyOtpCode('alice@example.com', 'signup', '042919', hash)).toBe(false);
      expect(verifyOtpCode('alice@example.com', 'reset', '042918', hash)).toBe(false);
      expect(verifyOtpCode('bob@example.com', 'signup', '042918', hash)).toBe(false);
      expect(verifyOtpCode('alice@example.com', 'signup', '042918', '')).toBe(false);
      expect(verifyOtpCode('alice@example.com', 'signup', '042918', 'not-hex')).toBe(false);
    });
  });

  describe('hashPassword & verifyPassword', () => {
    it('hashes with unique salt and verifies correctly', () => {
      const hash1 = hashPassword('s3cret-pass');
      const hash2 = hashPassword('s3cret-pass');

      expect(hash1).not.toBe(hash2);
      expect(verifyPassword('s3cret-pass', hash1)).toBe(true);
      expect(verifyPassword('wrong-pass', hash1)).toBe(false);
      expect(verifyPassword('s3cret-pass', 'malformed')).toBe(false);
      expect(verifyPassword('s3cret-pass', '')).toBe(false);
    });
  });

  describe('hashSessionToken', () => {
    it('produces a deterministic SHA-256 hex digest', () => {
      const token = 'random-session-token-value';
      const digest = hashSessionToken(token);
      expect(digest).toMatch(/^[0-9a-f]{64}$/);
      expect(hashSessionToken(token)).toBe(digest);
      expect(hashSessionToken('other-token')).not.toBe(digest);
    });
  });
});
