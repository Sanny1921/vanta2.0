import { generateId, getCurrentTimestamp } from '../utils/helpers.js';
import { deleteVoiceFile } from '../utils/voiceCleanup.js';
import { deleteImageFile } from '../utils/imageCleanup.js';
import roomManager from './RoomManager.js';
import { store } from '../store/redisStore.js';

class MessageManager {
  constructor() {
    // Map to store messages: roomId -> [messages]
    this.messages = new Map();
  }

  createMessage(
    roomId,
    senderId,
    senderDisplayName,
    content,
    expiresAtMs,
    isHost = false,
    type = 'text',
    mediaUrl = null,
    duration = null,
    replyTo = null
  ) {
    const messageId = generateId('MSG');
    const createdAt = getCurrentTimestamp();

    // Determine type-specific expiry duration
    let msgExpiryMs;
    const KEEP_UNTIL_ROOM_ENDS_MS = 12 * 60 * 60 * 1000; // longest room lifespan
    if (expiresAtMs === 0) {
      // Host turned auto-delete off: messages stay until the room ends
      msgExpiryMs = KEEP_UNTIL_ROOM_ENDS_MS;
    } else if (type === 'voice' || type === 'image') {
      msgExpiryMs = 300 * 1000; // 5 minutes for media messages
    } else {
      msgExpiryMs = expiresAtMs || (60 * 1000); // Respect room settings or default to 60s for text
    }

    const message = {
      messageId,
      roomId,
      senderId,
      senderDisplayName,
      content,
      type,
      mediaUrl,
      duration,
      createdAt,
      expiresAt: createdAt + msgExpiryMs,
      isHost,
      replyTo,
      reactions: [],
      seenBy: []
    };

    // Initialize room messages if not exists
    if (!this.messages.has(roomId)) {
      this.messages.set(roomId, []);
    }

    this.messages.get(roomId).push(message);
    store.addMessage(roomManager.getRoom(roomId), message);
    return message;
  }

  /**
   * Get all messages for a room
   */
  getMessages(roomId) {
    return this.messages.get(roomId) || [];
  }

  /**
   * Get non-expired messages for a room
   */
  getActiveMessages(roomId) {
    const allMessages = this.messages.get(roomId) || [];
    const now = getCurrentTimestamp();
    return allMessages.filter(msg => msg.expiresAt > now);
  }

  /**
   * Record that a user has seen messages. Returns [{messageId, seenBy}] for newly seen ones.
   */
  markSeen(roomId, userId, messageIds) {
    const updates = [];
    const roomMessages = this.messages.get(roomId) || [];
    const wanted = new Set(messageIds);
    roomMessages.forEach(m => {
      if (wanted.has(m.messageId) && m.senderId !== userId) {
        if (!m.seenBy) m.seenBy = [];
        if (!m.seenBy.includes(userId)) {
          m.seenBy.push(userId);
          updates.push({ messageId: m.messageId, seenBy: m.seenBy });
          store.updateMessage(roomId, m);
        }
      }
    });
    return updates;
  }

  /**
   * Toggle one emoji reaction by one user on one message.
   * Returns the message's reaction list, or null when the message is gone.
   */
  toggleReaction(roomId, messageId, userId, emoji) {
    const roomMessages = this.messages.get(roomId) || [];
    const message = roomMessages.find(m => m.messageId === messageId);
    if (!message) return null;

    if (!Array.isArray(message.reactions)) message.reactions = [];

    // One reaction per person per message: a new emoji replaces whatever they picked before,
    // and tapping the same emoji again removes their reaction entirely.
    const alreadyPickedThis = message.reactions.some(
      r => r.emoji === emoji && r.userIds.includes(userId)
    );
    message.reactions.forEach(r => {
      if (r.emoji === emoji) return;
      const at = r.userIds.indexOf(userId);
      if (at !== -1) r.userIds.splice(at, 1);
    });
    message.reactions = message.reactions.filter(r => r.userIds.length > 0);

    let entry = message.reactions.find(r => r.emoji === emoji);
    if (!entry) {
      if (message.reactions.length >= 6) {
        store.updateMessage(roomId, message);
        return message.reactions;
      }
      entry = { emoji, userIds: [] };
      message.reactions.push(entry);
    }

    if (alreadyPickedThis) {
      entry.userIds = entry.userIds.filter(id => id !== userId);
    } else if (entry.userIds.length < 50) {
      entry.userIds.push(userId);
    }

    message.reactions = message.reactions.filter(r => r.userIds.length > 0);
    store.updateMessage(roomId, message);
    return message.reactions;
  }

  /**
   * Keep at most `max` messages in a room; drops the oldest. Returns removed messages.
   */
  trimRoom(roomId, max) {
    const roomMessages = this.messages.get(roomId);
    if (!roomMessages || roomMessages.length <= max) return [];
    const removed = roomMessages.splice(0, roomMessages.length - max);
    removed.forEach(msg => {
      store.removeMessage(roomId, msg.messageId);
      if (msg.type === 'voice') deleteVoiceFile(roomId, msg.messageId);
      else if (msg.type === 'image') deleteImageFile(roomId, msg.messageId);
    });
    return removed;
  }

  /**
   * Delete a specific message
   */
  deleteMessage(roomId, messageId) {
    if (!this.messages.has(roomId)) return false;

    const roomMessages = this.messages.get(roomId);
    const index = roomMessages.findIndex(m => m.messageId === messageId);

    if (index !== -1) {
      const msg = roomMessages[index];
      if (msg.type === 'voice') {
        deleteVoiceFile(roomId, messageId);
      } else if (msg.type === 'image') {
        deleteImageFile(roomId, messageId);
      }
      roomMessages.splice(index, 1);
      store.removeMessage(roomId, messageId);
      return true;
    }
    return false;
  }

  /**
   * Delete all expired messages for a room
   */
  deleteExpiredMessages(roomId) {
    if (!this.messages.has(roomId)) return [];

    const roomMessages = this.messages.get(roomId);
    const now = getCurrentTimestamp();
    const expiredMessages = [];

    // Filter out expired messages
    const activeMessages = [];
    roomMessages.forEach(msg => {
      if (msg.expiresAt > now) {
        activeMessages.push(msg);
      } else {
        expiredMessages.push(msg);
        // Automatically delete associated media file if it expires
        if (msg.type === 'voice') {
          deleteVoiceFile(roomId, msg.messageId);
        } else if (msg.type === 'image') {
          deleteImageFile(roomId, msg.messageId);
        }
      }
    });

    this.messages.set(roomId, activeMessages);
    return expiredMessages;
  }

  /**
   * Clear all messages for a room
   */
  clearRoomMessages(roomId) {
    this.messages.delete(roomId);
  }

  /**
   * Rebuild a room's messages from Redis at boot. Messages that already expired are
   * gone from Redis, so they never come back.
   */
  restoreMessages(roomId, messages) {
    this.messages.set(roomId, messages);
  }

  /**
   * Get message expiration time in milliseconds
   */
  getMessageLifespan(autoDeleteMinutes) {
    return autoDeleteMinutes * 60 * 1000;
  }
}

export default new MessageManager();
