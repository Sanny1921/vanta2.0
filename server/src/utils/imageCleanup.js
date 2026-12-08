import fs from 'fs';
import path from 'path';
import { sanitizeKey } from './voiceCleanup.js';

const BASE_TEMP_DIR = '/tmp/vanta-rooms';

const EXT_BY_MIME = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif'
};

const MIME_BY_EXT = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif'
};

export const IMAGE_MIME_TYPES = Object.keys(EXT_BY_MIME);

export const getImageExtension = (mimeType) => {
  const clean = (mimeType || '').split(';')[0].trim().toLowerCase();
  return EXT_BY_MIME[clean] || null;
};

export const getImageFilePath = (roomId, messageId, ext) => {
  const safeRoomId = sanitizeKey(roomId);
  const safeMessageId = sanitizeKey(messageId);
  if (!safeRoomId || !safeMessageId) throw new Error('Invalid Room or Message ID');
  return path.join(BASE_TEMP_DIR, safeRoomId, `${safeMessageId}.${ext}`);
};

/**
 * Locate a stored image file for a message (extension is resolved from disk)
 */
export const findImageFile = (roomId, messageId) => {
  try {
    const safeRoomId = sanitizeKey(roomId);
    const safeMessageId = sanitizeKey(messageId);
    if (!safeRoomId || !safeMessageId) return null;
    const dirPath = path.join(BASE_TEMP_DIR, safeRoomId);
    if (!fs.existsSync(dirPath)) return null;
    const match = fs
      .readdirSync(dirPath)
      .find((f) => f.startsWith(`${safeMessageId}.`) && MIME_BY_EXT[f.split('.').pop()]);
    if (!match) return null;
    const ext = match.split('.').pop();
    return { filePath: path.join(dirPath, match), mimeType: MIME_BY_EXT[ext] };
  } catch (error) {
    console.error(`[Error] [ImageStorage] Failed locating image for msg ${messageId} in room ${roomId}:`, error);
    return null;
  }
};

/**
 * Delete the image file for a specific message
 */
export const deleteImageFile = (roomId, messageId) => {
  try {
    const found = findImageFile(roomId, messageId);
    if (!found) return false;
    fs.unlinkSync(found.filePath);
    console.log(`[Audit] [ImageStorage] Deleted image file for message ${messageId} in room ${roomId}`);
    return true;
  } catch (error) {
    console.error(`[Error] [ImageStorage] Failed to delete image for msg ${messageId} in room ${roomId}:`, error);
  }
  return false;
};
