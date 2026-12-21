/**
 * Browser test for Vanta end-to-end encryption.
 *
 * Drives two real Chrome windows against a local server: a host who creates a password room
 * and types a message, and a guest who joins with the passcode and reads it. It also records
 * the WebSocket frames the host sends, which is the payload the server actually receives.
 *
 * Run: node test-browser.mjs
 */
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';

const APP = 'http://localhost:4173';
const API = 'http://localhost:3001';
const PASSCODE = 'vanta-test-9317';
const SECRET = 'Dinner at 8, bring the notes';
const REPLY = 'ok see you there';
const SHOTS = '/tmp/vanta/shots';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const startServer = async () => {
  const child = spawn('node', ['../server/src/server.js'], {
    env: { ...process.env, PORT: '3001', CLIENT_URL: APP, NODE_ENV: 'production' },
    cwd: new URL('.', import.meta.url).pathname,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const lines = [];
  child.stdout.on('data', (d) => lines.push(d.toString()));
  child.stderr.on('data', (d) => lines.push(d.toString()));
  await sleep(1500);
  return { child, lines };
};

const results = [];
const check = (name, passed, detail = '') => {
  results.push({ name, passed, detail });
  console.log(`${passed ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
};

const startPreview = async () => {
  const child = spawn('npx', ['vite', 'preview', '--outDir', 'dist-local', '--port', '4173', '--strictPort'], {
    cwd: new URL('.', import.meta.url).pathname,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  for (let i = 0; i < 40; i += 1) {
    await sleep(250);
    try {
      const res = await fetch(APP);
      if (res.ok) return child;
    } catch {
      // not up yet
    }
  }
  throw new Error('preview server did not start');
};

const preview = await startPreview();
let server = await startServer();

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage']
});

// ------------------------------------------------------------------ host: create + send
const hostContext = await browser.newContext({ viewport: { width: 1280, height: 860 } });
const host = await hostContext.newPage();
const sentFrames = [];
host.on('websocket', (ws) => {
  ws.on('framesent', (frame) => {
    const payload = typeof frame.payload === 'string' ? frame.payload : frame.payload.toString('utf8');
    if (payload.includes('message-send')) sentFrames.push(payload);
  });
});

await host.goto(APP, { waitUntil: 'networkidle' });
await host.getByRole('button', { name: 'Create Room' }).first().click();
await host.fill('#hostDisplayName', 'Sunny');
await host.fill('#roomName', 'Study group');
await host.fill('#password', PASSCODE);
await host.locator('form button[type="submit"]').click();
await host.waitForSelector('.info-value.highlight', { timeout: 15000 });

const roomId = (await host.locator('.info-value.highlight').first().innerText()).trim();
const inviteLink = (await host.locator('.info-value.truncate').first().innerText()).trim();
check('host created an encrypted room', /^ROOM/.test(roomId), roomId);
check('password room invite link carries no key', !inviteLink.includes('#k='), inviteLink);

await host.getByRole('button', { name: 'Enter Room' }).click();
await host.waitForSelector('input.message-input', { timeout: 20000 });
await sleep(600);
await host.fill('input.message-input', SECRET);
await host.waitForSelector('.btn-send', { timeout: 10000 });
await host.locator('.btn-send').click();
await host.waitForFunction((text) => document.body.innerText.includes(text), SECRET, { timeout: 10000 });
check('host sees own message', true);
await host.screenshot({ path: `${SHOTS}/desktop-host-room.png`, fullPage: false });

// What the server received, straight off the wire
await sleep(500);
const frame = sentFrames.find((f) => f.includes('vanta1.'));
check('browser sent a ciphertext envelope', !!frame, frame ? frame.slice(0, 120) : 'no frame');
check('plaintext never left the browser', !sentFrames.some((f) => f.includes(SECRET)));

// ------------------------------------------------------------------ guest: join + read
const guestContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const guest = await guestContext.newPage();
await guest.goto(`${APP}/join/${roomId}`, { waitUntil: 'networkidle' });
await guest.waitForSelector('#displayName', { timeout: 15000 });
await guest.fill('#displayName', 'Riya');
await guest.locator('form button[type="submit"]').click();
await guest.waitForURL(/\/join\/.*\/password/, { timeout: 15000 });
await guest.fill('#password', PASSCODE);
await guest.locator('form button[type="submit"]').click();
await guest.waitForURL(/\/room\//, { timeout: 15000 });
await guest.waitForSelector('input.message-input', { timeout: 20000 });
await guest.waitForFunction((text) => document.body.innerText.includes(text), SECRET, { timeout: 10000 });
check('guest reads the history with the passcode', true);
await guest.screenshot({ path: `${SHOTS}/phone-guest-room.png`, fullPage: false });

await guest.fill('input.message-input', REPLY);
await guest.waitForSelector('.btn-send', { timeout: 10000 });
await guest.locator('.btn-send').click();
await sleep(1200);
await host.waitForFunction((text) => document.body.innerText.includes(text), REPLY, { timeout: 10000 });
check('host reads the guest reply', true);
await host.screenshot({ path: `${SHOTS}/desktop-host-reply.png`, fullPage: false });

// The server holds ciphertext for both messages
const roomState = await (await fetch(`${API}/api/rooms/${roomId}`)).json();
check('room is flagged encrypted on the server', roomState.e2ee === true);

// ------------------------------------------------------------------ returning member without the key
// The notification-tap case: same member, new tab, so the key is gone but the room is not.
await sleep(11000);
const returning = await guestContext.newPage();
await returning.goto(`${APP}/join/${roomId}`, { waitUntil: 'networkidle' });
await returning.waitForSelector('#displayName', { timeout: 15000 });
await returning.fill('#displayName', 'Riya');
await returning.locator('form button[type="submit"]').click();
await returning.waitForURL(/\/room\//, { timeout: 15000 });
await sleep(1500);
const returningText = await returning.locator('body').innerText();
check('member without the key is asked for the password', /enter password/i.test(returningText), returningText.replace(/\n+/g, ' | ').slice(0, 160));
await returning.screenshot({ path: `${SHOTS}/phone-returning-locked.png`, fullPage: false });
await returning.getByRole('button', { name: 'Enter password' }).click();
await returning.waitForURL(/\/password/, { timeout: 15000 });
await returning.fill('#password', PASSCODE);
await returning.locator('form button[type="submit"]').click();
await returning.waitForURL(/\/room\//, { timeout: 15000 });
await returning.waitForFunction((t) => document.body.innerText.includes(t), SECRET, { timeout: 12000 });
check('the password reopens the room', true);

// ------------------------------------------------------------------ wrong passcode
// The server rate-limits join actions per IP; let that window clear so this is a real test.
await sleep(11000);
const stranger = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
await stranger.goto(`${APP}/join/${roomId}`, { waitUntil: 'networkidle' });
await stranger.fill('#displayName', 'Stranger');
await stranger.locator('form button[type="submit"]').click();
await stranger.waitForURL(/\/join\/.*\/password/, { timeout: 15000 });
await stranger.fill('#password', 'wrong-passcode');
await stranger.locator('form button[type="submit"]').click();
await sleep(1500);
const strangerText = await stranger.locator('body').innerText();
check('wrong passcode is refused in the UI', /invalid password/i.test(strangerText));

// ------------------------------------------------------------------ password-less room
await hostContext.close();
await guestContext.close();
server.child.kill();
await sleep(800);
server = await startServer();

const openContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const openHost = await openContext.newPage();
await openHost.goto(APP, { waitUntil: 'networkidle' });
await openHost.getByRole('button', { name: 'Create Room' }).first().click();
await openHost.fill('#hostDisplayName', 'Sunny');
await openHost.fill('#roomName', 'Open room');
await openHost.locator('form button[type="submit"]').click();
await openHost.waitForSelector('.info-value.highlight', { timeout: 15000 });
const openRoomId = (await openHost.locator('.info-value.highlight').first().innerText()).trim();
const openLink = (await openHost.locator('.info-value.truncate').first().innerText()).trim();
check('password-less room invite link carries the key', openLink.includes('#k='), openLink);

await openHost.getByRole('button', { name: 'Enter Room' }).click();
await openHost.waitForSelector('input.message-input', { timeout: 20000 });
await sleep(500);
await openHost.fill('input.message-input', 'secret in an open room');
await openHost.waitForSelector('.btn-send', { timeout: 10000 });
await openHost.locator('.btn-send').click();
await openHost.waitForFunction((t) => document.body.innerText.includes(t), 'secret in an open room', { timeout: 10000 });
check('password-less host sees own message', true);

// Someone who joins by typing the room code alone has no key: the room must say so.
const keylessContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const keyless = await keylessContext.newPage();
await keyless.goto(APP, { waitUntil: 'networkidle' });
await keyless.getByRole('button', { name: 'Join Room' }).first().click();
await keyless.fill('#roomId', openRoomId);
await keyless.fill('#displayName', 'NoKey');
await keyless.locator('form button[type="submit"]').click();
await keyless.waitForURL(/\/room\//, { timeout: 15000 });
await sleep(1500);
const keylessText = await keyless.locator('body').innerText();
check('keyless joiner sees the encrypted notice', /end-to-end encrypted/i.test(keylessText));
check('keyless joiner never sees the plaintext', !keylessText.includes('secret in an open room'));
check('composer is disabled for a keyless joiner', await keyless.locator('input.message-input').isDisabled());
await keyless.screenshot({ path: `${SHOTS}/phone-keyless-locked.png`, fullPage: false });

// Joining by room code must work for everyone: ask the people inside for the key.
await keyless.getByRole('button', { name: 'Ask to join' }).click();
await sleep(1200);
check('the joiner is told it is waiting', /asking the people in this room/i.test(await keyless.locator('body').innerText()));
await keyless.screenshot({ path: `${SHOTS}/phone-keyless-waiting.png`, fullPage: false });
const joinerText = await keyless.locator('.knock-code').innerText();
const joinerCode = (/[0-9A-F]{6}/.exec(joinerText) || [''])[0];
check('the joiner sees a safety code', joinerCode.length === 6, joinerCode);

// Someone inside gets the request and hands the key over.
await openHost.waitForSelector('.knock-allow', { timeout: 15000 });
check('a member inside sees the request', /wants to join this room/i.test(await openHost.locator('.knock-banner').innerText()));
const memberCode = (await openHost.locator('.knock-fingerprint-code').innerText()).trim();
check('the member sees the same safety code', memberCode === joinerCode, `${memberCode} vs ${joinerCode}`);
await openHost.screenshot({ path: `${SHOTS}/desktop-member-prompt.png`, fullPage: false });
await openHost.locator('.knock-allow').first().click();
await keyless.waitForFunction((t) => document.body.innerText.includes(t), 'secret in an open room', { timeout: 15000 });
check('after Allow the joiner reads the room', true);
check('the composer works for the joiner', !(await keyless.locator('input.message-input').isDisabled()));
await keyless.screenshot({ path: `${SHOTS}/phone-keyless-allowed.png`, fullPage: false });

// The server rate-limits join actions per IP; let that window clear before the last join.
await sleep(11000);

// The invite link opens the same room readable.
const linkContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const linkGuest = await linkContext.newPage();
await linkGuest.goto(openLink, { waitUntil: 'networkidle' });
await linkGuest.waitForSelector('#displayName', { timeout: 15000 });
await linkGuest.fill('#displayName', 'WithLink');
await linkGuest.locator('form button[type="submit"]').click();
await linkGuest.waitForURL(/\/room\//, { timeout: 15000 });
try {
  await linkGuest.waitForFunction((t) => document.body.innerText.includes(t), 'secret in an open room', { timeout: 12000 });
} catch (err) {
  console.log('LINK GUEST BODY:', (await linkGuest.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 500));
  console.log('LINK GUEST KEYS:', await linkGuest.evaluate(() => Object.keys(sessionStorage).filter((k) => k.includes('e2e'))));
  throw err;
}
check('invite-link joiner reads the room', true);
await linkGuest.screenshot({ path: `${SHOTS}/phone-link-room.png`, fullPage: false });

await browser.close();
server.child.kill();
preview.kill();

const failed = results.filter((r) => !r.passed);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) {
  console.log('FAILED:', failed.map((f) => f.name).join(' | '));
  const log = server.lines.join('');
  console.log('server log tail:', log.slice(-1500));
  process.exitCode = 1;
}
setTimeout(() => process.exit(failed.length ? 1 : 0), 300);
