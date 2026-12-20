// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { emailToUsername, isEmailLike, resolveUniqueUsername } from '../../server/username.js';

describe('server/username', () => {
  it('detects email-like identifiers while skipping @local.etch guests', () => {
    expect(isEmailLike('nesscar@gmail.com')).toBe(true);
    expect(isEmailLike('NessCar@Example.COM')).toBe(true);
    expect(isEmailLike('nesscar')).toBe(false);
    expect(isEmailLike('guest_123@local.etch')).toBe(false);
    expect(isEmailLike('')).toBe(false);
  });

  it('converts emails to valid lowercase usernames', () => {
    expect(emailToUsername('nesscar@gmail.com')).toBe('nesscar');
    expect(emailToUsername('  Ness.Car@Gmail.com  ')).toBe('ness.car');
    expect(emailToUsername('alice+notes@gmail.com')).toBe('alice-notes');
    expect(emailToUsername('a@gmail.com')).toBe('a_1');
    expect(emailToUsername('+++@gmail.com')).toBe('user');
    expect(emailToUsername('a'.repeat(50) + '@gmail.com')).toHaveLength(32);
  });

  it('resolves collisions deterministically within 32 characters', () => {
    const taken = new Set(['nesscar', 'alex', 'alex_2']);
    expect(resolveUniqueUsername('nesscar@gmail.com', taken)).toBe('nesscar_2');
    expect(resolveUniqueUsername('alex@outlook.com', taken)).toBe('alex_3');
    expect(resolveUniqueUsername('maya@gmail.com', taken)).toBe('maya');

    const longBase = 'x'.repeat(32);
    const longTaken = new Set([longBase]);
    const resolved = resolveUniqueUsername(`${longBase}@gmail.com`, longTaken);
    expect(resolved).toHaveLength(32);
    expect(resolved.endsWith('_2')).toBe(true);
  });
});
