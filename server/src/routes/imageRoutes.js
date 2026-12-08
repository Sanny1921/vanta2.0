import express from 'express';
import fs from 'fs';
import roomManager from '../managers/RoomManager.js';
import { generateId } from '../utils/helpers.js';
import { getRoomVoiceDir, getRoomStorageBytes } from '../utils/voiceCleanup.js';
import { ROOM_LIMITS } from '../config/constants.js';
import {
  IMAGE_MIME_TYPES,
  getImageExtension,
  getImageFilePath,
  findImageFile
} from '../utils/imageCleanup.js';

const router = express.Router();

// Enforce raw binary parsing for image uploads with 2MB maximum limit
const rawImageParser = express.raw({
  type: IMAGE_MIME_TYPES,
  limit: '2mb'
});

const MAX_SIZE = 2 * 1024 * 1024; // 2 MB

/**
 * POST /api/rooms/:roomId/images
 * Secure upload endpoint for photo messages.
 * Expects raw image binary body and membership authentication headers.
 */
router.post('/rooms/:roomId/images', rawImageParser, (req, res) => {
  try {
    const { roomId } = req.params;
    const roomUserId = req.headers['x-room-user-id'];

    if (!roomId) {
      return res.status(400).json({ error: 'Room ID is required.' });
    }

    // 1. Validate room existence and active status
    const room = roomManager.getRoom(roomId);
    if (!room || !roomManager.isRoomActive(roomId)) {
      return res.status(404).json({ error: 'Room not found or has expired.' });
    }

    // 2. Validate room membership
    if (!roomUserId || !roomManager.isReturningUser(roomId, roomUserId)) {
      return res.status(403).json({ error: 'Unauthorized: You are not a member of this room.' });
    }

    // 3. Validate raw image body existence
    if (!req.body || !(req.body instanceof Buffer) || req.body.length === 0) {
      return res.status(400).json({ error: 'Invalid upload: Empty or invalid image stream.' });
    }

    // 4. Validate size limit (2MB double-check)
    if (req.body.length > MAX_SIZE) {
      return res.status(413).json({ error: 'Upload rejected: Image exceeds 2 MB limit.' });
    }

    // Room storage cap
    if (getRoomStorageBytes(roomId) + req.body.length > ROOM_LIMITS.maxRoomStorageBytes) {
      return res.status(413).json({ error: 'This room has reached its storage limit (100 MB).' });
    }

    // 5. Detect and restrict mime type (JPEG, PNG, WebP, GIF only)
    const contentType = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    const ext = getImageExtension(contentType);
    if (!ext) {
      return res.status(415).json({ error: 'Unsupported format: JPEG, PNG, WebP, or GIF images only.' });
    }

    // 6. Generate secure message ID
    const messageId = generateId('MSG');

    // 7. Ensure directory exists and write file securely
    const dirPath = getRoomVoiceDir(roomId);
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }

    const filePath = getImageFilePath(roomId, messageId, ext);
    fs.writeFileSync(filePath, req.body);

    // 8. Audit logging
    console.log(`[Audit] [ImageUpload] User ${roomUserId} uploaded image ${messageId} to room ${roomId} (Size: ${req.body.length} bytes, Format: ${contentType})`);

    return res.status(201).json({
      messageId,
      fileUrl: `/api/rooms/${roomId}/images/${messageId}`
    });
  } catch (error) {
    console.error('[Error] [ImageUpload] Failed uploading image:', error);
    return res.status(500).json({ error: 'Internal server error.' });
  }
});

/**
 * GET /api/rooms/:roomId/images/:messageId
 * Secure download endpoint.
 * Validates requester membership before serving the file.
 */
router.get('/rooms/:roomId/images/:messageId', (req, res) => {
  try {
    const { roomId, messageId } = req.params;

    // Support header validation or query string validation for browser fallback
    const roomUserId = req.headers['x-room-user-id'] || req.query.userId;

    if (!roomId || !messageId) {
      return res.status(400).json({ error: 'Room ID and Message ID are required.' });
    }

    // 1. Validate room existence and active status
    const room = roomManager.getRoom(roomId);
    if (!room || !roomManager.isRoomActive(roomId)) {
      return res.status(404).json({ error: 'Room not found or has expired.' });
    }

    // 2. Validate room membership
    if (!roomUserId || !roomManager.isReturningUser(roomId, roomUserId)) {
      return res.status(403).json({ error: 'Unauthorized access to room content.' });
    }

    // 3. Resolve file and verify existence
    const found = findImageFile(roomId, messageId);
    if (!found) {
      return res.status(404).json({ error: 'Image file not found.' });
    }

    // 4. Photos are chat-only: never cache to disk, never offer a download
    res.setHeader('Content-Type', found.mimeType);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    // 5. Stream the file content
    const stream = fs.createReadStream(found.filePath);
    stream.on('error', (err) => {
      console.error(`[Error] [ImageDownload] Failed streaming image ${messageId}:`, err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Failed streaming image asset.' });
      }
    });
    return stream.pipe(res);
  } catch (error) {
    console.error('[Error] [ImageDownload] Failed getting image:', error);
    return res.status(500).json({ error: 'Internal server error.' });
  }
});

export default router;
