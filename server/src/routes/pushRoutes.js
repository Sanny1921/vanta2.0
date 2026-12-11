import express from 'express';
import roomManager from '../managers/RoomManager.js';
import { isPushEnabled, getPublicKey, saveSubscription, removeSubscription } from '../utils/pushService.js';

const router = express.Router();

/**
 * GET /api/push/public-key
 * Tells the client whether push is available and which VAPID key to subscribe with.
 */
router.get('/push/public-key', (req, res) => {
  if (!isPushEnabled()) {
    return res.json({ enabled: false });
  }
  return res.json({ enabled: true, publicKey: getPublicKey() });
});

/**
 * POST /api/rooms/:roomId/push-subscription
 * Store a member's push subscription for this room. Membership required.
 */
router.post('/rooms/:roomId/push-subscription', (req, res) => {
  try {
    if (!isPushEnabled()) {
      return res.status(503).json({ error: 'Push notifications are not enabled.' });
    }

    const { roomId } = req.params;
    const roomUserId = req.headers['x-room-user-id'];
    const { subscription } = req.body || {};

    const room = roomManager.getRoom(roomId);
    if (!room || !roomManager.isRoomActive(roomId)) {
      return res.status(404).json({ error: 'Room not found or has expired.' });
    }

    if (!roomUserId || !roomManager.isReturningUser(roomId, roomUserId)) {
      return res.status(403).json({ error: 'Unauthorized: You are not a member of this room.' });
    }

    if (!subscription || !subscription.endpoint) {
      return res.status(400).json({ error: 'Invalid subscription.' });
    }

    saveSubscription(roomId, roomUserId, subscription);
    return res.status(201).json({ ok: true });
  } catch (error) {
    console.error('[Error] [Push] Failed saving subscription:', error);
    return res.status(500).json({ error: 'Internal server error.' });
  }
});

/**
 * DELETE /api/rooms/:roomId/push-subscription
 * Drop a member's subscription when they switch notifications off.
 */
router.delete('/rooms/:roomId/push-subscription', (req, res) => {
  const { roomId } = req.params;
  const roomUserId = req.headers['x-room-user-id'];
  if (!roomUserId) {
    return res.status(400).json({ error: 'Missing room user id.' });
  }
  removeSubscription(roomId, roomUserId);
  return res.json({ ok: true });
});

export default router;
