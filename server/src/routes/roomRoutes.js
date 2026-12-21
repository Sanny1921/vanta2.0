import express from 'express';
import roomManager from '../managers/RoomManager.js';

const router = express.Router();

/**
 * GET /api/rooms/:roomId
 * Lets an invite link find out what it is pointing at before showing a join form:
 * whether the room exists, whether it is still alive, and whether it needs a password.
 */
router.get('/rooms/:roomId', (req, res) => {
  try {
    const roomId = String(req.params.roomId || '').toUpperCase();
    const room = roomManager.getRoom(roomId);

    if (!room) {
      return res.json({ found: false, active: false, hasPassword: false, roomName: '' });
    }

    const active = roomManager.isRoomActive(roomId);
    return res.json({
      found: true,
      active,
      hasPassword: Boolean(room.password || room.settings?.hasPassword),
      e2ee: Boolean(room.settings?.e2ee),
      keySalt: room.keySalt || room.settings?.keySalt || null,
      roomName: room.settings?.roomName || room.roomName || ''
    });
  } catch (error) {
    console.error('[Error] [Rooms] Lookup failed:', error);
    return res.status(500).json({ error: 'Internal server error.' });
  }
});

export default router;
