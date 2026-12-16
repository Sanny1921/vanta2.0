import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const webpush = require('web-push');

const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || '';
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || '';
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || 'mailto:hello@kreationdev.in';

let configured = false;
if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  configured = true;
  console.log('[Push] Web push enabled (VAPID keys loaded)');
} else {
  console.log('[Push] Web push disabled: VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY not set');
}

// roomId -> Map<userId, subscription>
const subscriptions = new Map();

export const isPushEnabled = () => configured;

export const getPublicKey = () => (configured ? VAPID_PUBLIC_KEY : null);

export const saveSubscription = (roomId, userId, subscription) => {
  if (!configured) return false;
  if (!roomId || !userId || !subscription || !subscription.endpoint) return false;
  if (!subscriptions.has(roomId)) {
    subscriptions.set(roomId, new Map());
  }
  subscriptions.get(roomId).set(userId, subscription);
  return true;
};

export const removeSubscription = (roomId, userId) => {
  const roomSubs = subscriptions.get(roomId);
  if (!roomSubs) return false;
  return roomSubs.delete(userId);
};

export const clearRoomSubscriptions = (roomId) => {
  if (subscriptions.delete(roomId)) {
    console.log(`[Push] Cleared push subscriptions for room ${roomId}`);
  }
};

/**
 * Notify every subscribed room member except the sender.
 * Payload is intentionally generic: no message content, no sender name.
 */
export const notifyRoomMessage = (roomId, exceptUserId) => {
  if (!configured) return;
  const roomSubs = subscriptions.get(roomId);
  if (!roomSubs || roomSubs.size === 0) {
    console.log(`[Push] No subscribers for room ${roomId}`);
    return;
  }
  console.log(`[Push] Sending to ${roomSubs.size} subscriber(s) in room ${roomId}`);

  // The room page, not the join page: /join is the landing form, so a tap there meant
  // rejoining. /room restores the session the tab already has.
  const payload = JSON.stringify({
    title: 'Vanta',
    body: 'New message in your room',
    url: `/room/${roomId}`,
    roomId
  });

  for (const [userId, subscription] of roomSubs.entries()) {
    if (userId === exceptUserId) continue;
    webpush.sendNotification(subscription, payload).then(() => {
      console.log(`[Push] Delivered to user ${userId} in room ${roomId}`);
    }).catch((err) => {
      // 404/410: subscription is gone or revoked - drop it
      if (err && (err.statusCode === 404 || err.statusCode === 410)) {
        roomSubs.delete(userId);
      } else {
        console.error(`[Push] Failed to notify user ${userId} in room ${roomId}:`, err.statusCode || err.message);
      }
    });
  }
};
