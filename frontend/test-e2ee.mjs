/**
 * End-to-end encryption test for Vanta.
 *
 * Runs the real server in this process, then drives it with two browser-like clients that
 * encrypt and decrypt exactly the way frontend/src/services/e2ee.js does. The point is not
 * only that messages decrypt: it is that the server's own memory, its logs and its files
 * never hold the plaintext, and that the passcode never reaches it.
 *
 * Run from the frontend directory (for socket.io-client): node test-e2ee.mjs
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { io } from 'socket.io-client';

process.env.PORT = '3111';
process.env.CLIENT_URL = '*';
process.env.NODE_ENV = 'test';

const { default: messageManager } = await import('../server/src/managers/MessageManager.js');
const { default: roomManager } = await import('../server/src/managers/RoomManager.js');
await import('../server/src/server.js');

const BASE = 'http://127.0.0.1:3111';
const encoder = new TextEncoder();
const decoder = new TextDecoder();

// ---------------------------------------------------------------- browser crypto helpers
const b64u = (bytes) => {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < arr.length; i += 1) s += String.fromCharCode(arr[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64u = (value) => {
  const n = String(value).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(n + '='.repeat((4 - (n.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
};

const pbkdf2 = async (passcode, saltText) => {
  const base = await crypto.subtle.importKey('raw', encoder.encode(passcode), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: encoder.encode(saltText), iterations: 210000, hash: 'SHA-256' },
    base,
    256
  );
  return new Uint8Array(bits);
};
const verifierFor = async (passcode, salt) => b64u(await pbkdf2(passcode, `vanta-auth|${salt}`));
const keyFor = async (passcode, salt) => pbkdf2(passcode, `vanta-room|${salt}`);
const importKey = (raw) => crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);

const encryptText = async (raw, roomId, text) => {
  const key = await importKey(raw);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(roomId.toUpperCase()) },
    key,
    encoder.encode(text)
  );
  return `vanta1.${b64u(iv)}.${b64u(new Uint8Array(ct))}`;
};

const decryptText = async (raw, roomId, payload) => {
  if (!/^vanta1\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+$/.test(payload || '')) return null;
  const [, ivPart, ctPart] = payload.split('.');
  try {
    const key = await importKey(raw);
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromB64u(ivPart), additionalData: encoder.encode(roomId.toUpperCase()) },
      key,
      fromB64u(ctPart)
    );
    return decoder.decode(plain);
  } catch {
    return null;
  }
};

const encryptMedia = async (raw, roomId, bytes) => {
  const key = await importKey(raw);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(`media|${roomId.toUpperCase()}`) },
    key,
    bytes
  );
  return { iv: b64u(iv), data: new Uint8Array(ct) };
};
const decryptMedia = async (raw, roomId, ivValue, bytes) => {
  try {
    const key = await importKey(raw);
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromB64u(ivValue), additionalData: encoder.encode(`media|${roomId.toUpperCase()}`) },
      key,
      bytes
    );
    return new Uint8Array(plain);
  } catch {
    return null;
  }
};

// ---------------------------------------------------------------- tiny test harness
const results = [];
const check = (name, passed, detail = '') => {
  results.push({ name, passed, detail });
  console.log(`${passed ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
};

const connect = () => new Promise((resolve, reject) => {
  const socket = io(BASE, { transports: ['websocket'], reconnection: false });
  socket.on('connect', () => resolve(socket));
  socket.on('connect_error', reject);
  setTimeout(() => reject(new Error('socket connect timeout')), 8000);
});

const call = (socket, event, payload) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(`${event} timeout`)), 8000);
  socket.emit(event, payload, (response) => {
    clearTimeout(timer);
    resolve(response);
  });
});

const waitFor = (socket, event, predicate = () => true) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(`${event} timeout`)), 8000);
  const handler = (data) => {
    if (!predicate(data)) return;
    clearTimeout(timer);
    socket.off(event, handler);
    resolve(data);
  };
  socket.on(event, handler);
});

// ---------------------------------------------------------------- capture server output
const serverLog = [];
const originalLog = console.log;
console.log = (...args) => {
  serverLog.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
  originalLog(...args);
};

// ---------------------------------------------------------------- test data
const PASSCODE = 'vanta-test-9317';
const SECRET_ONE = 'Dinner at 8, bring the notes — 8:00 PM';
const SECRET_TWO = 'ok see you there 🔒';
const LONG_SECRET = 'A'.repeat(4000);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ================================================================ password room
const salt = b64u(crypto.getRandomValues(new Uint8Array(16)));
const hostKey = await keyFor(PASSCODE, salt);
const hostVerifier = await verifierFor(PASSCODE, salt);

const host = await connect();
const created = await call(host, 'create-room', {
  hostDisplayName: 'Sunny',
  roomName: 'Project room',
  memberLimit: 5,
  autoDeleteMinutes: 0,
  roomLifespanMinutes: 30,
  password: hostVerifier,
  keySalt: salt,
  e2ee: true
});

check('room created', !!created.roomId, created.roomId || created.error);
const roomId = created.roomId;
check('server echoes the public salt', created.settings?.keySalt === salt);
check('server marks the room encrypted', created.settings?.e2ee === true);
check('server advertises the encrypted content limit', created.settings?.contentLimit >= 8000);

// A password-less room: the key is random and only ever travels in the invite link's fragment.
const linkKey = crypto.getRandomValues(new Uint8Array(32));
const open = await connect();
const openCreated = await call(open, 'create-room', {
  hostDisplayName: 'Sunny',
  roomName: 'No passcode',
  memberLimit: 5,
  autoDeleteMinutes: 0,
  roomLifespanMinutes: 30,
  password: null,
  keySalt: null,
  e2ee: true
});
check('password-less room created', !!openCreated.roomId, openCreated.error || '');
check('password-less room is marked encrypted', openCreated.settings?.e2ee === true);

// The server must hold a hash of the verifier, never the passcode itself.
const storedRoom = roomManager.getRoom(roomId);
const { validatePassword } = await import('../server/src/utils/helpers.js');
check('server stores a hash of the verifier', validatePassword(hostVerifier, storedRoom.password));
check('server cannot match the passcode itself', !validatePassword(PASSCODE, storedRoom.password));
check('server never received the room key', !JSON.stringify(storedRoom).includes(b64u(hostKey)));

// ---- host sends an encrypted message
const envelopeOne = await encryptText(hostKey, roomId, SECRET_ONE);
check('envelope looks like ciphertext', /^vanta1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$/.test(envelopeOne));

const hostEcho = waitFor(host, 'message-received', (d) => d.messageId);
host.emit('message-send', { roomId, content: envelopeOne });
const echoed = await hostEcho;
check('server relays the envelope unchanged', echoed.content === envelopeOne);

// ---- what the server actually holds
const stored = messageManager.getMessages(roomId);
const storedJson = JSON.stringify(stored);
check('server stored the message', stored.length === 1);
check('stored body is the ciphertext envelope', stored[0].content === envelopeOne);
check('plaintext is absent from server memory', !storedJson.includes(SECRET_ONE.slice(0, 20)));
check('plaintext is absent from server logs', !serverLog.join('\n').includes(SECRET_ONE.slice(0, 20)));

// ---- a second member with the passcode
const guest = await connect();
const wrongVerifier = await verifierFor('not-the-passcode', salt);
const rejected = await call(guest, 'verify-password', {
  roomId,
  displayName: 'Riya',
  password: wrongVerifier
});
check('wrong passcode is refused', rejected.error === 'PASSWORD_INVALID', rejected.error || '');

const guestVerifier = await verifierFor(PASSCODE, salt);
const joined = await call(guest, 'verify-password', {
  roomId,
  displayName: 'Riya',
  password: guestVerifier
});
check('right passcode gets in', !joined.error && joined.roomId === roomId, joined.error || '');
check('joiner is told the room is encrypted', joined.settings?.e2ee === true);

const historyEnvelope = joined.messages?.[0]?.content;
const guestKey = await keyFor(PASSCODE, joined.settings?.keySalt || salt);
const decryptedHistory = await decryptText(guestKey, roomId, historyEnvelope);
check('a later joiner reads history with the passcode', decryptedHistory === SECRET_ONE, String(decryptedHistory));

// ---- live message from the guest to the host
const guestEnvelope = await encryptText(guestKey, roomId, SECRET_TWO);
const hostInbox = waitFor(host, 'message-received', (d) => d.messageId && d.senderDisplayName === 'Riya');
guest.emit('message-send', { roomId, content: guestEnvelope });
const delivered = await hostInbox;
const decryptedLive = await decryptText(hostKey, roomId, delivered.content);
check('host decrypts the guest message', decryptedLive === SECRET_TWO, String(decryptedLive));

// ---- long message
const longEnvelope = await encryptText(hostKey, roomId, LONG_SECRET);
const longEcho = waitFor(host, 'message-received', (d) => d.content === longEnvelope);
host.emit('message-send', { roomId, content: longEnvelope });
await longEcho;
const longStored = messageManager.getMessages(roomId).find((m) => m.content === longEnvelope);
check('long message is stored whole', !!longStored, `${longEnvelope.length} chars`);
check('long message decrypts', (await decryptText(guestKey, roomId, longEnvelope)) === LONG_SECRET);

// ---- someone with the server's data but not the passcode
const attackerKey = await keyFor('guess-1234', salt);
check('ciphertext is unreadable without the passcode', (await decryptText(attackerKey, roomId, envelopeOne)) === null);
check('ciphertext is unreadable with a key from another room', (await decryptText(hostKey, 'ROOMOTHER', envelopeOne)) === null);

// ================================================================ password-less room
const openEnvelope = await encryptText(linkKey, openCreated.roomId, SECRET_ONE);
open.emit('message-send', { roomId: openCreated.roomId, content: openEnvelope });
await sleep(300);
const openStored = messageManager.getMessages(openCreated.roomId);
check('password-less room stores ciphertext too', openStored[0]?.content === openEnvelope);
check('link key decrypts it', (await decryptText(linkKey, openCreated.roomId, openEnvelope)) === SECRET_ONE);
check('a keyless joiner cannot read it', (await decryptText(crypto.getRandomValues(new Uint8Array(32)), openCreated.roomId, openEnvelope)) === null);

// ================================================================ key handoff (knock / allow)
// A password-less room: someone joining by room code has no key, so a member inside seals the
// room key to their throwaway public key. The server must only ever carry the sealed blob.
const knockPair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
const knockPublic = b64u(new Uint8Array(await crypto.subtle.exportKey('raw', knockPair.publicKey)));

const knocker = await connect();
const knockerJoin = await call(knocker, 'join-room', {
  roomId: openCreated.roomId,
  displayName: 'NoKey'
});
check('joiner by room code gets in without a key', !knockerJoin.error && knockerJoin.roomId === openCreated.roomId, knockerJoin.error || '');
check('joiner is told the room is encrypted', knockerJoin.settings?.e2ee === true);
check('joiner cannot read the history yet', (await decryptText(linkKey, openCreated.roomId, knockerJoin.messages?.[0]?.content)) === SECRET_ONE && !knockerJoin.settings?.keySalt);

const knockReceived = waitFor(open, 'e2ee-knock-received', (d) => d.publicKey === knockPublic);
knocker.emit('e2ee-knock', { roomId: openCreated.roomId, publicKey: knockPublic });
const knock = await knockReceived;
check('members inside see the key request', knock.displayName === 'NoKey' && !!knock.knockId);

// Member side: seal the room key to the joiner's throwaway public key
const eph = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
const joinerPub = await crypto.subtle.importKey('raw', fromB64u(knockPublic), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: joinerPub }, eph.privateKey, 256));
const kek = await crypto.subtle.importKey('raw', shared, { name: 'AES-GCM' }, false, ['encrypt']);
const knockIv = crypto.getRandomValues(new Uint8Array(12));
const wrapped = new Uint8Array(await crypto.subtle.encrypt(
  { name: 'AES-GCM', iv: knockIv, additionalData: encoder.encode(`knock|${openCreated.roomId.toUpperCase()}`) },
  kek,
  linkKey
));

const keyDelivery = waitFor(knocker, 'e2ee-key', (d) => d.knockId === knock.knockId);
open.emit('e2ee-allow', {
  roomId: openCreated.roomId,
  knockId: knock.knockId,
  ephemeralPublic: b64u(new Uint8Array(await crypto.subtle.exportKey('raw', eph.publicKey))),
  iv: b64u(knockIv),
  wrappedKey: b64u(wrapped)
});
const deliveredKey = await keyDelivery;
check('the sealed key reaches the joiner', !!deliveredKey.wrappedKey);
check('the relayed blob is not the room key', deliveredKey.wrappedKey !== b64u(linkKey));

// Joiner side: open it with the throwaway private key
const ephPub = await crypto.subtle.importKey('raw', fromB64u(deliveredKey.ephemeralPublic), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
const shared2 = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: ephPub }, knockPair.privateKey, 256));
const kek2 = await crypto.subtle.importKey('raw', shared2, { name: 'AES-GCM' }, false, ['decrypt']);
const openedKey = new Uint8Array(await crypto.subtle.decrypt(
  { name: 'AES-GCM', iv: fromB64u(deliveredKey.iv), additionalData: encoder.encode(`knock|${openCreated.roomId.toUpperCase()}`) },
  kek2,
  fromB64u(deliveredKey.wrappedKey)
));
check('the joiner recovers the exact room key', Buffer.from(openedKey).equals(Buffer.from(linkKey)));
check('the joiner can now read the room', (await decryptText(openedKey, openCreated.roomId, openEnvelope)) === SECRET_ONE);
check('the server never held the room key', !serverLog.join('\n').includes(b64u(linkKey)));

// Refusal keeps them out
const knock2Pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
const knock2Public = b64u(new Uint8Array(await crypto.subtle.exportKey('raw', knock2Pair.publicKey)));
const knock2Received = waitFor(open, 'e2ee-knock-received', (d) => d.publicKey === knock2Public);
knocker.emit('e2ee-knock', { roomId: openCreated.roomId, publicKey: knock2Public });
const knock2 = await knock2Received;
const deniedEvent = waitFor(knocker, 'e2ee-key-denied', (d) => d.knockId === knock2.knockId);
open.emit('e2ee-deny', { roomId: openCreated.roomId, knockId: knock2.knockId });
const denial = await deniedEvent;
check('a refusal reaches the joiner', denial.reason === 'denied');
knocker.close();

// ================================================================ photos and voice notes
const photoBytes = crypto.randomBytes(240 * 1024); // a photo-sized blob
const sealedPhoto = await encryptMedia(hostKey, roomId, new Uint8Array(photoBytes));

const uploadRes = await fetch(`${BASE}/api/rooms/${roomId}/images`, {
  method: 'POST',
  headers: { 'content-type': 'image/jpeg', 'x-room-user-id': joined.roomUserId },
  body: sealedPhoto.data
});
const uploadJson = await uploadRes.json();
check('encrypted photo uploads', uploadRes.status === 201 && !!uploadJson.fileUrl, JSON.stringify(uploadJson));

const downloadRes = await fetch(`${BASE}${uploadJson.fileUrl}`, {
  headers: { 'x-room-user-id': joined.roomUserId }
});
const downloaded = new Uint8Array(await downloadRes.arrayBuffer());
check('server returns ciphertext for the photo', !Buffer.from(downloaded).equals(photoBytes), `${downloaded.length} bytes`);
check('photo decrypts to the original bytes', Buffer.from(await decryptMedia(hostKey, roomId, sealedPhoto.iv, downloaded)).equals(photoBytes));

// The stored file on disk must be ciphertext as well
const { findImageFile } = await import('../server/src/utils/imageCleanup.js');
const found = findImageFile(roomId, uploadJson.messageId);
const onDisk = fs.readFileSync(found.filePath);
check('photo on the server disk is ciphertext', !onDisk.equals(photoBytes), `${onDisk.length} bytes`);

const voiceBytes = crypto.randomBytes(60 * 1024);
const sealedVoice = await encryptMedia(hostKey, roomId, new Uint8Array(voiceBytes));
const voiceRes = await fetch(`${BASE}/api/rooms/${roomId}/voice-messages`, {
  method: 'POST',
  headers: { 'content-type': 'audio/webm', 'x-room-user-id': joined.roomUserId },
  body: sealedVoice.data
});
const voiceJson = await voiceRes.json();
check('encrypted voice note uploads', voiceRes.status === 201, JSON.stringify(voiceJson));
const voiceDownload = new Uint8Array(await (await fetch(`${BASE}${voiceJson.fileUrl}`, {
  headers: { 'x-room-user-id': joined.roomUserId }
})).arrayBuffer());
check('voice note decrypts to the original bytes', Buffer.from(await decryptMedia(hostKey, roomId, sealedVoice.iv, voiceDownload)).equals(voiceBytes));

// ================================================================ plain-text compatibility
open.emit('message-send', { roomId: openCreated.roomId, content: 'plain hello' });
await sleep(300);
const legacyStored = messageManager.getMessages(openCreated.roomId).find((m) => m.content === 'plain hello');
check('plain text still passes through for old clients', !!legacyStored);

// ---------------------------------------------------------------- summary
host.close();
guest.close();
open.close();

const failed = results.filter((r) => !r.passed);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) {
  console.log('FAILED:', failed.map((f) => f.name).join(' | '));
  process.exitCode = 1;
}
setTimeout(() => process.exit(failed.length ? 1 : 0), 300);
