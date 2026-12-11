import express from 'express';
import { AccessToken } from 'livekit-server-sdk';
import roomManager from '../managers/RoomManager.js';

const router = express.Router();

const LIVEKIT_URL = process.env.LIVEKIT_URL || '';
const LIVEKIT_API_KEY = process.env.LIVEKIT_API_KEY || '';
const LIVEKIT_API_SECRET = process.env.LIVEKIT_API_SECRET || '';

const isVideoEnabled = () => Boolean(LIVEKIT_URL && LIVEKIT_API_KEY && LIVEKIT_API_SECRET);

// LiveKit room name for a Vanta room (kept separate from the raw room code)
const livekitRoomName = (roomId) => `vanta-${roomId}`;

/**
 * GET /api/video/config
 * Tells the client whether video calling is available and which LiveKit URL to use.
 * The URL is public; the API secret never leaves the server.
 */
router.get('/video/config', (req, res) => {
  if (!isVideoEnabled()) {
    return res.json({ enabled: false });
  }
  return res.json({ enabled: true, url: LIVEKIT_URL });
});

/**
 * POST /api/video/token
 * Mint a short-lived LiveKit join token for a member of an active Vanta room.
 * Membership is proven by the x-room-user-id header, same as push subscriptions.
 */
router.post('/video/token', async (req, res) => {
  try {
    if (!isVideoEnabled()) {
      return res.status(503).json({ error: 'Video calling is not configured.' });
    }

    const roomId = String(req.body?.roomId || '').trim();
    const roomUserId = req.headers['x-room-user-id'];
    const displayName = String(req.body?.displayName || '').slice(0, 40) || 'Guest';

    if (!roomId) {
      return res.status(400).json({ error: 'roomId is required.' });
    }

    const room = roomManager.getRoom(roomId);
    if (!room || !roomManager.isRoomActive(roomId)) {
      return res.status(404).json({ error: 'Room not found or has expired.' });
    }

    if (!roomUserId || !roomManager.isReturningUser(roomId, roomUserId)) {
      return res.status(403).json({ error: 'Unauthorized: You are not a member of this room.' });
    }

    const at = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, {
      identity: String(roomUserId),
      name: displayName,
      ttl: '2h'
    });

    at.addGrant({
      roomJoin: true,
      room: livekitRoomName(roomId),
      canPublish: true,
      canSubscribe: true,
      canPublishData: true
    });

    const token = await at.toJwt();

    return res.json({ token, url: LIVEKIT_URL, room: livekitRoomName(roomId) });
  } catch (error) {
    console.error('[Error] [Video] Failed to mint LiveKit token:', error);
    return res.status(500).json({ error: 'Internal server error.' });
  }
});

export default router;
