import express from 'express';
import crypto from 'crypto';

const router = express.Router();

const TURN_URLS = (process.env.TURN_URLS || '')
  .split(',')
  .map((url) => url.trim())
  .filter(Boolean);
const TURN_USERNAME = process.env.TURN_USERNAME || '';
const TURN_CREDENTIAL = process.env.TURN_CREDENTIAL || '';
const TURN_SECRET = process.env.TURN_SECRET || '';
const TURN_TTL_SECONDS = Number(process.env.TURN_TTL_SECONDS || 3600);

const isEnabled = () =>
  TURN_URLS.length > 0 && (Boolean(TURN_SECRET) || Boolean(TURN_USERNAME && TURN_CREDENTIAL));

/**
 * GET /api/turn-credentials
 * Hands the browser a relay to fall back on when two peers cannot reach each other directly.
 * The shared secret never leaves the server: with TURN_SECRET set this issues short lived
 * credentials using the coturn REST scheme (username = expiry:label, password = HMAC-SHA1).
 */
router.get('/turn-credentials', (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!isEnabled()) {
    return res.json({ enabled: false });
  }

  if (TURN_SECRET) {
    const username = `${Math.floor(Date.now() / 1000) + TURN_TTL_SECONDS}:vanta`;
    const credential = crypto.createHmac('sha1', TURN_SECRET).update(username).digest('base64');
    return res.json({
      enabled: true,
      ttl: TURN_TTL_SECONDS,
      iceServers: [{ urls: TURN_URLS, username, credential }]
    });
  }

  return res.json({
    enabled: true,
    ttl: TURN_TTL_SECONDS,
    iceServers: [{ urls: TURN_URLS, username: TURN_USERNAME, credential: TURN_CREDENTIAL }]
  });
});

export default router;
