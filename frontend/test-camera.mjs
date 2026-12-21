import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const APP = 'http://localhost:4173';
const preview = spawn('npx', ['vite','preview','--outDir','dist-local','--port','4173','--strictPort'], { stdio:['ignore','pipe','pipe'] });
for (let i=0;i<40;i++){ await sleep(250); try { if ((await fetch(APP)).ok) break; } catch {} }
const server = spawn('node', ['../server/src/server.js'], { env:{...process.env, PORT:'3001', CLIENT_URL:APP}, stdio:['ignore','pipe','pipe'] });
await sleep(1500);

const results = [];
const check = (name, passed, detail = '') => { results.push({name, passed}); console.log(`${passed?'PASS':'FAIL'}  ${name}${detail?`  — ${detail}`:''}`); };

const browser = await chromium.launch({ executablePath:'/usr/bin/google-chrome', args:['--no-sandbox'] });

const fakeCamera = () => {
  const makeStream = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 640; canvas.height = 480;
    const ctx = canvas.getContext('2d');
    let hue = 0;
    setInterval(() => { hue = (hue + 7) % 360; ctx.fillStyle = `hsl(${hue},60%,45%)`; ctx.fillRect(0,0,640,480); }, 80);
    return canvas.captureStream(12);
  };
  let calls = 0;
  navigator.mediaDevices.getUserMedia = async () => {
    calls += 1;
    if (window.__failFlip && calls > 1) {
      const err = new Error('Could not start video source');
      err.name = 'NotReadableError';
      throw err;
    }
    return makeStream();
  };
  navigator.mediaDevices.enumerateDevices = async () => ([
    { kind: 'videoinput', deviceId: 'cam-back', label: 'Back' },
    { kind: 'videoinput', deviceId: 'cam-front', label: 'Front' }
  ]);
};

const phone = {
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Mobile Safari/537.36'
};

// ---- 1. the switch works: the new camera opens and nothing errors
const ctxA = await browser.newContext(phone);
await ctxA.addInitScript(fakeCamera);
const pageA = await ctxA.newPage();
await pageA.goto(APP, { waitUntil: 'networkidle' });
await pageA.getByRole('button', { name: 'Create Room' }).first().click();
await pageA.fill('#hostDisplayName', 'Sunny');
await pageA.locator('form button[type="submit"]').click();
await pageA.waitForSelector('.info-value.highlight', { timeout: 15000 });
await pageA.getByRole('button', { name: 'Enter Room' }).click();
await pageA.waitForSelector('input.message-input', { timeout: 20000 });
await pageA.locator('.btn-camera').click();
await pageA.waitForSelector('.camera-preview', { timeout: 10000 });
await sleep(500);
check('camera opens', await pageA.locator('.camera-preview').isVisible());
check('flip button is offered on a two-camera phone', await pageA.locator('.btn-camera-flip').isVisible());
await pageA.locator('.btn-camera-flip').click();
await sleep(1200);
const afterFlip = await pageA.locator('body').innerText();
check('no error after switching', !/Could not switch camera/i.test(afterFlip));
check('no error banner inside the camera', (await pageA.locator('.camera-error').count()) === 0);
check('preview still live after switching', await pageA.evaluate(() => {
  const v = document.querySelector('.camera-preview');
  return !!v && !!v.srcObject && v.srcObject.getVideoTracks().length > 0;
}));
await pageA.screenshot({ path: '/tmp/vanta/shots/phone-camera-flip.png' });

// ---- 2. a phone with one camera (the system refuses the second one): quiet degrade
await pageA.evaluate(() => { window.__failFlip = true; });
await pageA.locator('.btn-camera-flip').click();
await sleep(1500);
const afterFail = await pageA.locator('body').innerText();
check('a refused switch shows no error banner', !/Could not switch camera/i.test(afterFail));
check('the switch button is withdrawn', (await pageA.locator('.btn-camera-flip').count()) === 0);
check('the camera keeps working', await pageA.evaluate(() => {
  const v = document.querySelector('.camera-preview');
  return !!v && !!v.srcObject && v.srcObject.getVideoTracks().length > 0;
}));
check('capture still works after the refused switch', await pageA.locator('.btn-camera-capture').isVisible());
await pageA.screenshot({ path: '/tmp/vanta/shots/phone-camera-single.png' });

await browser.close(); server.kill(); preview.kill();
const failed = results.filter(r => !r.passed);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
