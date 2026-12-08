// Soft "new message" beep (WebAudio, no asset). Mute choice is kept on the device.
const KEY = 'vanta_sound_on';
let ctx = null;

export function isSoundOn() {
  return localStorage.getItem(KEY) !== 'false';
}

export function setSoundOn(on) {
  localStorage.setItem(KEY, String(on));
}

export function playMessageSound() {
  if (!isSoundOn()) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!ctx) ctx = new AC();
    if (ctx.state === 'suspended') ctx.resume();
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, t);
    osc.frequency.exponentialRampToValueAtTime(660, t + 0.12);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.15, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.25);
  } catch (e) {
    // sound is best-effort
  }
}
