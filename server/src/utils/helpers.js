import crypto from 'crypto';

/**
 * Generate a unique ID using cryptographically secure random bytes
 */
export const generateId = (prefix = '') => {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const bytes = crypto.randomBytes(12);
  let random = '';
  for (let i = 0; i < 12; i++) {
    random += chars[bytes[i] % chars.length];
  }
  return prefix ? `${prefix}${random}` : random;
};

/**
 * Sanitize text input: strip HTML tags and restrict to max length
 */
export const sanitizeContent = (text, maxLength = 2000) => {
  if (typeof text !== 'string') return '';
  // Strip HTML/script tags
  const clean = text.replace(/<[^>]*>/g, '');
  return clean.substring(0, maxLength);
};

/**
 * True when a message body is an end-to-end encrypted envelope (`vanta1.<iv>.<ciphertext>`).
 * Such a body is opaque base64url and must be stored exactly as sent.
 */
export const isEncryptedEnvelope = (value, maxLength = 20000) => (
  typeof value === 'string'
  && value.length > 0
  && value.length <= maxLength
  && /^vanta1\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+$/.test(value)
);

/**
 * Generate room URL
 */
export const generateRoomUrl = (roomId, baseUrl = process.env.CLIENT_URL || process.env.APP_URL) => {
  if (!baseUrl || baseUrl === '*') {
    return `/join/${roomId}`;
  }
  const cleanUrl = baseUrl.replace(/\*+/g, '').replace(/\/+$/, '');
  return `${cleanUrl}/join/${roomId}`;
};

/**
 * Validate password
 */
export const hashPassword = (password) => {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 32).toString('hex');
  return `scrypt$${salt}$${hash}`;
};

export const validatePassword = (inputPassword, storedPassword) => {
  if (typeof inputPassword !== 'string' || typeof storedPassword !== 'string') return false;
  const parts = storedPassword.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const expected = Buffer.from(parts[2], 'hex');
  const actual = crypto.scryptSync(inputPassword, parts[1], 32);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
};

/**
 * Get current timestamp
 */
export const getCurrentTimestamp = () => {
  return Date.now();
};

/**
 * Check if timestamp is expired based on duration
 */
export const isExpired = (createdAt, durationMs) => {
  return Date.now() - createdAt > durationMs;
};
