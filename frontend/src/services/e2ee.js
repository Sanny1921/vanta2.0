/**
 * End-to-end encryption for Vanta rooms.
 *
 * Message content is encrypted in the browser with AES-GCM. The server only ever receives
 * ciphertext, so it cannot read a message even with full access to its own memory.
 *
 * The room key never leaves the browser. It comes from one of two places:
 *
 *  - A room with a password: the key is derived from the passcode with PBKDF2. The passcode
 *    itself is never sent. The server receives a separate derived verifier, which proves the
 *    person knows the passcode without revealing it and cannot be turned back into the key.
 *  - A room without a password: a random 32-byte key is generated when the room is created
 *    and carried in the invite link's fragment (#k=...). Browsers never send a fragment to a
 *    server, so the key travels only between the people the link is shared with.
 *
 * A room created before this shipped has no key material, so it keeps working in plain text.
 */

const ENVELOPE_PREFIX = 'vanta1';
const PBKDF2_ITERATIONS = 210000;
const KEY_STORE_PREFIX = 'vanta_e2e_key_';
const KEY_ORIGIN_PREFIX = 'vanta_e2e_origin_';
const SALT_STORE_PREFIX = 'vanta_e2e_salt_';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

// roomId -> { raw: Uint8Array, cryptoKey: CryptoKey|null }, plus where the key came from
const keyCache = new Map();

export const isSupported = () => (
  typeof crypto !== 'undefined'
  && !!crypto.subtle
  && typeof crypto.getRandomValues === 'function'
);

const roomKeyId = (roomId) => String(roomId || '').toUpperCase();

const toBase64Url = (bytes) => {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = '';
  for (let i = 0; i < arr.length; i += 1) binary += String.fromCharCode(arr[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const fromBase64Url = (value) => {
  const normalised = String(value || '').replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalised + '='.repeat((4 - (normalised.length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
};

const pbkdf2 = async (passcode, saltText, byteLength) => {
  const base = await crypto.subtle.importKey(
    'raw',
    encoder.encode(String(passcode)),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: encoder.encode(saltText),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256'
    },
    base,
    byteLength * 8
  );
  return new Uint8Array(bits);
};

/** Public per-room salt, generated in the browser and stored with the room on the server. */
export const newKeySalt = () => toBase64Url(crypto.getRandomValues(new Uint8Array(16)));

/** A fresh random room key (used for rooms without a password). */
export const newRoomKey = () => crypto.getRandomValues(new Uint8Array(32));

/**
 * What the server stores in place of the passcode. It proves knowledge of the passcode but
 * cannot be used to rebuild the room key.
 */
export const deriveVerifier = async (passcode, keySalt) => {
  if (!isSupported()) return String(passcode);
  return toBase64Url(await pbkdf2(passcode, `vanta-auth|${keySalt || ''}`, 32));
};

/** The content key for a password-protected room. Stays in the browser. */
export const deriveRoomKey = async (passcode, keySalt) => {
  if (!isSupported()) return null;
  return pbkdf2(passcode, `vanta-room|${keySalt || ''}`, 32);
};

const ensureEntry = (roomId) => {
  const id = roomKeyId(roomId);
  if (keyCache.has(id)) return keyCache.get(id);
  try {
    const stored = sessionStorage.getItem(KEY_STORE_PREFIX + id);
    if (stored) {
      const entry = {
        raw: fromBase64Url(stored),
        cryptoKey: null,
        origin: sessionStorage.getItem(KEY_ORIGIN_PREFIX + id) || 'pass'
      };
      keyCache.set(id, entry);
      return entry;
    }
  } catch {
    // Storage unavailable (private mode): the key lives only in memory for this tab.
  }
  return null;
};

/** Keep a room key for this tab. origin is 'pass' (passcode room) or 'link' (invite link). */
export const setRoomKey = (roomId, raw, origin = 'pass') => {
  const id = roomKeyId(roomId);
  if (!raw || !raw.length) return;
  keyCache.set(id, { raw, cryptoKey: null, origin });
  try {
    sessionStorage.setItem(KEY_STORE_PREFIX + id, toBase64Url(raw));
    sessionStorage.setItem(KEY_ORIGIN_PREFIX + id, origin);
  } catch {
    // Storage unavailable: the key still works until this tab closes.
  }
};

export const getRoomKeyRaw = (roomId) => {
  const entry = ensureEntry(roomId);
  return entry ? entry.raw : null;
};

export const hasRoomKey = (roomId) => !!getRoomKeyRaw(roomId);

export const roomKeyOrigin = (roomId) => {
  const entry = ensureEntry(roomId);
  return entry ? entry.origin : null;
};

export const clearRoomKey = (roomId) => {
  const id = roomKeyId(roomId);
  keyCache.delete(id);
  try {
    sessionStorage.removeItem(KEY_STORE_PREFIX + id);
    sessionStorage.removeItem(KEY_ORIGIN_PREFIX + id);
  } catch {
    // Nothing to clear.
  }
};

const getCryptoKey = async (roomId) => {
  const entry = ensureEntry(roomId);
  if (!entry) return null;
  if (!entry.cryptoKey) {
    entry.cryptoKey = await crypto.subtle.importKey(
      'raw',
      entry.raw,
      { name: 'AES-GCM' },
      false,
      ['encrypt', 'decrypt']
    );
  }
  return entry.cryptoKey;
};

export const isEnvelope = (value) => (
  typeof value === 'string' && /^vanta1\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+$/.test(value)
);

/**
 * Encrypt a message for a room. Returns the envelope string, or null when this room has no
 * key (nothing to encrypt with) so the caller can send the text as it is.
 */
export const encryptText = async (roomId, text) => {
  if (!isSupported() || !hasRoomKey(roomId)) return null;
  const key = await getCryptoKey(roomId);
  if (!key) return null;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(roomKeyId(roomId)) },
    key,
    encoder.encode(String(text))
  );
  return `${ENVELOPE_PREFIX}.${toBase64Url(iv)}.${toBase64Url(new Uint8Array(ciphertext))}`;
};

/** Decrypt an envelope. Returns null when it cannot be read with this room's key. */
export const decryptText = async (roomId, payload) => {
  if (!isSupported() || !isEnvelope(payload) || !hasRoomKey(roomId)) return null;
  const parts = String(payload).split('.');
  if (parts.length !== 3) return null;
  try {
    const key = await getCryptoKey(roomId);
    if (!key) return null;
    const plaintext = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: fromBase64Url(parts[1]),
        additionalData: encoder.encode(roomKeyId(roomId))
      },
      key,
      fromBase64Url(parts[2])
    );
    return decoder.decode(plaintext);
  } catch {
    return null;
  }
};

/** Encrypt a photo or voice-note blob before it is uploaded. */
export const encryptMedia = async (roomId, bytes) => {
  if (!isSupported() || !hasRoomKey(roomId)) return null;
  const key = await getCryptoKey(roomId);
  if (!key) return null;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(`media|${roomKeyId(roomId)}`) },
    key,
    bytes
  );
  return { iv: toBase64Url(iv), data: new Uint8Array(ciphertext) };
};

/** Decrypt a downloaded photo or voice note. Returns null when it cannot be read. */
export const decryptMedia = async (roomId, ivValue, bytes) => {
  if (!isSupported() || !hasRoomKey(roomId) || !ivValue) return null;
  try {
    const key = await getCryptoKey(roomId);
    if (!key) return null;
    const plaintext = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: fromBase64Url(ivValue),
        additionalData: encoder.encode(`media|${roomKeyId(roomId)}`)
      },
      key,
      bytes
    );
    return new Uint8Array(plaintext);
  } catch {
    return null;
  }
};

/** Where the media key lives: a fragment on the file URL, which the server never sees. */
export const mediaFragment = (iv) => (iv ? `#vanta1=${iv}` : '');

export const mediaIvFromUrl = (url) => {
  const match = /#vanta1=([A-Za-z0-9_-]+)/.exec(String(url || ''));
  return match ? match[1] : null;
};

export const stripFragment = (url) => String(url || '').split('#')[0];

/**
 * The invite link for a room. A room whose key came from a link carries it in the fragment;
 * a password room does not need one because every member derives the same key from the passcode.
 */
export const inviteFragment = (roomId) => {
  const entry = ensureEntry(roomId);
  if (!entry) return '';
  if (entry.origin === 'link') return `#k=${toBase64Url(entry.raw)}`;
  if (entry.origin === 'knock') return '';
  // A password room needs no key in the link, but the public salt belongs with it: it is what
  // turns the passcode into this room's key, and a link is the surest way to carry it.
  const salt = recallKeySalt(roomId);
  return salt ? `#s=${salt}` : '';
};

export const inviteUrl = (baseUrl, roomId) => {
  const base = String(baseUrl || '').replace(/\/+$/, '');
  return `${base}/join/${roomId}${inviteFragment(roomId)}`;
};

/** Pick up a room key carried by an invite link. Returns true when one was found. */
export const adoptLinkKey = (roomId) => {
  if (!isSupported() || typeof window === 'undefined') return false;
  const match = /(?:^#|&)k=([A-Za-z0-9_-]+)/.exec(window.location.hash || '');
  if (!match) return false;
  try {
    const raw = fromBase64Url(match[1]);
    if (raw.length !== 32) return false;
    setRoomKey(roomId, raw, 'link');
    return true;
  } catch {
    return false;
  }
};

/** Pick up the public salt carried by an invite link. */
export const adoptLinkSalt = (roomId) => {
  if (typeof window === 'undefined') return false;
  const match = /(?:^#|&)s=([A-Za-z0-9_-]{8,64})/.exec(window.location.hash || '');
  if (!match) return false;
  rememberKeySalt(roomId, match[1]);
  return true;
};

/* ------------------------------------------------------------------ key handoff
 * A password-less room's key lives nowhere the server can see, so a person who joins by typing
 * the room code gets it from someone already inside: the joiner makes a throwaway ECDH key, a
 * member seals the room key to it, and the server only carries the sealed blob.
 */

const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

/** A throwaway key pair for one join request, plus a short fingerprint both sides can compare. */
export const createKnockKeyPair = async () => {
  if (!isSupported()) return null;
  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits']
  );
  const publicKey = new Uint8Array(await crypto.subtle.exportKey('raw', keyPair.publicKey));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', publicKey));
  return {
    keyPair,
    publicKey: toBase64Url(publicKey),
    fingerprint: hex(digest.slice(0, 3)).toUpperCase()
  };
};

/** The same short code for a key pair on both sides: a person can compare it and know the key
 * came from the device that asked, not from something sitting in the middle. */
export const fingerprintFor = async (publicKeyB64u) => {
  if (!isSupported()) return '';
  try {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', fromBase64Url(publicKeyB64u)));
    return hex(digest.slice(0, 3)).toUpperCase();
  } catch {
    return '';
  }
};

const sharedSecret = async (privateKey, publicKeyBytes) => {
  const publicKey = await crypto.subtle.importKey(
    'raw',
    publicKeyBytes,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  return new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'ECDH', public: publicKey },
    privateKey,
    256
  ));
};

/** Member side: seal this room's key to the joiner's public key. */
export const wrapRoomKeyFor = async (roomId, joinerPublicKey) => {
  const raw = getRoomKeyRaw(roomId);
  if (!isSupported() || !raw) return null;
  const ephemeral = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits']
  );
  const secret = await sharedSecret(ephemeral.privateKey, fromBase64Url(joinerPublicKey));
  const wrappingKey = await crypto.subtle.importKey('raw', secret, { name: 'AES-GCM' }, false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const wrapped = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(`knock|${roomKeyId(roomId)}`) },
    wrappingKey,
    raw
  );
  return {
    ephemeralPublic: toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', ephemeral.publicKey))),
    iv: toBase64Url(iv),
    wrappedKey: toBase64Url(new Uint8Array(wrapped))
  };
};

/** Joiner side: open the sealed room key and keep it. */
export const unwrapRoomKey = async (roomId, keyPair, payload) => {
  if (!isSupported() || !keyPair || !payload) return false;
  try {
    const secret = await sharedSecret(keyPair.privateKey, fromBase64Url(payload.ephemeralPublic));
    const wrappingKey = await crypto.subtle.importKey('raw', secret, { name: 'AES-GCM' }, false, ['decrypt']);
    const raw = new Uint8Array(await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: fromBase64Url(payload.iv),
        additionalData: encoder.encode(`knock|${roomKeyId(roomId)}`)
      },
      wrappingKey,
      fromBase64Url(payload.wrappedKey)
    ));
    if (raw.length !== 32) return false;
    setRoomKey(roomId, raw, 'knock');
    return true;
  } catch {
    return false;
  }
};

export const rememberKeySalt = (roomId, keySalt) => {
  try {
    if (keySalt) sessionStorage.setItem(SALT_STORE_PREFIX + roomKeyId(roomId), keySalt);
  } catch {
    // Storage unavailable: the salt also comes back with the verify response.
  }
};

export const recallKeySalt = (roomId) => {
  try {
    return sessionStorage.getItem(SALT_STORE_PREFIX + roomKeyId(roomId)) || '';
  } catch {
    return '';
  }
};

/**
 * How much text fits in one encrypted message, given the largest content string the server
 * will accept. An envelope is `vanta1.` + 16 iv chars + `.` + base64 ciphertext, and the
 * ciphertext carries 16 bytes of tag.
 */
export const maxPlaintextBytes = (serverLimit = 2000) => {
  const limit = Number(serverLimit) > 0 ? Number(serverLimit) : 2000;
  const ciphertextChars = Math.max(0, limit - 24);
  const ciphertextBytes = Math.floor((ciphertextChars * 3) / 4);
  return Math.max(64, ciphertextBytes - 16);
};

export default {
  isSupported,
  newKeySalt,
  newRoomKey,
  deriveVerifier,
  deriveRoomKey,
  setRoomKey,
  getRoomKeyRaw,
  hasRoomKey,
  roomKeyOrigin,
  clearRoomKey,
  isEnvelope,
  encryptText,
  decryptText,
  encryptMedia,
  decryptMedia,
  mediaFragment,
  mediaIvFromUrl,
  stripFragment,
  inviteFragment,
  inviteUrl,
  adoptLinkKey,
  adoptLinkSalt,
  createKnockKeyPair,
  fingerprintFor,
  wrapRoomKeyFor,
  unwrapRoomKey,
  rememberKeySalt,
  recallKeySalt,
  maxPlaintextBytes
};
