// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  decryptField,
  encryptField,
  hashEmailLookup,
  hashPassword,
  hashSessionToken,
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
    it('normalizes case and whitespace deterministically', () => {
      const h1 = hashEmailLookup('  Alice@Example.COM ');
      const h2 = hashEmailLookup('alice@example.com');
      const h3 = hashEmailLookup('bob@example.com');

      expect(h1).toBe(h2);
      expect(h1).toMatch(/^[0-9a-f]{64}$/);
      expect(h1).not.toBe(h3);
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
