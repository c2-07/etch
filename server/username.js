export const USERNAME_REGEX = /^[a-z0-9._-]+$/;
export const MIN_USERNAME_LENGTH = 2;
export const MAX_USERNAME_LENGTH = 32;

export function isEmailLike(value) {
  const s = String(value || '').trim().toLowerCase();
  return s.includes('@') && !s.endsWith('@local.etch');
}

export function emailToUsername(raw) {
  const normalized = String(raw || '').trim().toLowerCase();
  const atIdx = normalized.indexOf('@');
  const local = atIdx >= 0 ? normalized.slice(0, atIdx) : normalized;

  let cleaned = local
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_USERNAME_LENGTH);

  if (cleaned.length === 0) {
    cleaned = 'user';
  } else if (cleaned.length < MIN_USERNAME_LENGTH) {
    cleaned = `${cleaned}_1`;
  }

  return cleaned;
}

export function resolveUniqueUsername(raw, takenSet) {
  const base = emailToUsername(raw);
  if (!takenSet.has(base)) {
    return base;
  }

  let n = 2;
  while (true) {
    const suffix = `_${n}`;
    const candidate = `${base.slice(0, MAX_USERNAME_LENGTH - suffix.length)}${suffix}`;
    if (!takenSet.has(candidate)) {
      return candidate;
    }
    n += 1;
  }
}
