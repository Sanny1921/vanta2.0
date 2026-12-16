import Redis from 'ioredis';
import { ROOM_LIFECYCLE } from '../config/constants.js';

/**
 * Redis is the durable home of live room state.
 *
 * The process keeps the same in-memory Maps it always had (socket handlers need them
 * synchronously), but every mutation is written through to Redis, and on boot the maps
 * are rebuilt from Redis. Redis TTLs - not the sweeper - are what make rooms, members
 * and messages disappear on time, so a restart or a Render recycle no longer changes
 * when a room dies.
 *
 * Key layout (all under the `vanta:` prefix):
 *   vanta:rooms                      SET of live room ids (boot index)
 *   vanta:room:{roomId}              JSON room record, EX = time left in its life
 *   vanta:room:{roomId}:users        JSON member list, EX = same as the room
 *   vanta:room:{roomId}:msgs         ZSET messageId -> createdAt (ordering)
 *   vanta:room:{roomId}:msg:{msgId}  JSON message, EX = min(message expiry, room expiry)
 */

const PREFIX = 'vanta';

export const keys = {
  rooms: `${PREFIX}:rooms`,
  room: (roomId) => `${PREFIX}:room:${roomId}`,
  users: (roomId) => `${PREFIX}:room:${roomId}:users`,
  msgIndex: (roomId) => `${PREFIX}:room:${roomId}:msgs`,
  message: (roomId, messageId) => `${PREFIX}:room:${roomId}:msg:${messageId}`
};

const secondsUntil = (timestamp) => Math.max(1, Math.ceil((timestamp - Date.now()) / 1000));

/**
 * When this room's Redis keys must disappear.
 * A room that nobody has joined yet only lives through the "nobody joined" window;
 * once the first person joins, the host's lifespan starts counting.
 */
export const roomExpiryAt = (room) => {
  if (room.lifespanStartedAt) return room.lifespanStartedAt + room.roomLifespanMs;
  return room.createdAt + ROOM_LIFECYCLE.emptyRoomTimeoutMs;
};

export const roomTtlSeconds = (room) => secondsUntil(roomExpiryAt(room));

// Socket ids and the in-memory-only "single user since" bookkeeping stay out of Redis;
// everything a restart needs to rebuild the room goes in.
const serialiseRoom = (room) => JSON.stringify({
  roomId: room.roomId,
  hostUserId: room.hostUserId,
  hostDisplayName: room.hostDisplayName,
  hostAccessToken: room.hostAccessToken,
  createdAt: room.createdAt,
  lifespanStartedAt: room.lifespanStartedAt || null,
  roomLifespanMs: room.roomLifespanMs,
  autoDeleteMs: room.autoDeleteMs,
  maxUsers: room.maxUsers,
  password: room.password || null,
  settings: room.settings,
  isTerminating: !!room.isTerminating,
  terminatingAt: room.terminatingAt || null,
  singleUserStartedAt: room.singleUserStartedAt || null
});

const serialiseUsers = (users) => JSON.stringify(users.map((user) => ({
  roomUserId: user.roomUserId,
  displayName: user.displayName,
  joinedAt: user.joinedAt
})));

class RedisStore {
  constructor() {
    this.client = null;
    this.status = 'idle'; // idle | connecting | ready | degraded | unconfigured
    this.lastError = null;
    this.writeFailures = 0;
  }

  isReady() {
    return this.status === 'ready';
  }

  statusReport() {
    return {
      status: this.status,
      ready: this.isReady(),
      lastError: this.lastError,
      writeFailures: this.writeFailures
    };
  }

  async connect(url = process.env.REDIS_URL) {
    if (!url) {
      this.status = 'unconfigured';
      console.error('[Redis] REDIS_URL is not set. Rooms are disabled: the app will start, but creating or joining a room will report that rooms are unavailable instead of pretending they work.');
      return false;
    }

    this.client = new Redis(url, {
      lazyConnect: true,
      connectTimeout: 5000,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false, // fail fast instead of hanging a socket handler
      retryStrategy: (times) => Math.min(times * 500, 5000)
    });

    this.client.on('ready', () => {
      const wasDegraded = this.status !== 'connecting';
      this.status = 'ready';
      this.lastError = null;
      console.log('[Redis] Connected');
      if (wasDegraded) console.warn('[Redis] Connection restored; live state keeps being written to Redis.');
    });

    this.client.on('error', (error) => {
      this.status = 'degraded';
      this.lastError = error.message;
      console.error('[Redis] Connection error:', error.message);
    });

    this.client.on('close', () => {
      if (this.status !== 'unconfigured') this.status = 'degraded';
      console.warn('[Redis] Connection closed; retrying in the background.');
    });

    this.status = 'connecting';
    try {
      await this.client.connect();
    } catch (error) {
      this.status = 'degraded';
      this.lastError = error.message;
      console.error('[Redis] Initial connection failed:', error.message, '- the server stays up and reports rooms as unavailable.');
      return false;
    }

    return this.isReady();
  }

  async disconnect() {
    if (!this.client) return;
    try {
      await this.client.quit();
    } catch (error) {
      this.client.disconnect();
    }
    this.client = null;
    this.status = 'idle';
  }

  /**
   * Every write goes through here: one failure is logged and counted, never thrown into a
   * socket handler. Callers already check isReady() before accepting new work.
   */
  async write(label, operation) {
    if (!this.client || !this.isReady()) {
      this.writeFailures += 1;
      return false;
    }
    try {
      await operation(this.client);
      return true;
    } catch (error) {
      this.writeFailures += 1;
      this.lastError = error.message;
      console.error(`[Redis] Write failed (${label}):`, error.message);
      return false;
    }
  }

  async createRoomRecord(room, users) {
    const ttl = roomTtlSeconds(room);
    return this.write('createRoomRecord', async (client) => {
      await client.multi()
        .set(keys.room(room.roomId), serialiseRoom(room), 'EX', ttl)
        .set(keys.users(room.roomId), serialiseUsers(users), 'EX', ttl)
        .sadd(keys.rooms, room.roomId)
        .exec();
    });
  }

  async saveRoom(room) {
    const ttl = roomTtlSeconds(room);
    return this.write('saveRoom', (client) => client.set(keys.room(room.roomId), serialiseRoom(room), 'EX', ttl));
  }

  async saveUsers(room, users) {
    const ttl = roomTtlSeconds(room);
    return this.write('saveUsers', (client) => client.set(keys.users(room.roomId), serialiseUsers(users), 'EX', ttl));
  }

  async addMessage(room, message) {
    const roomId = room ? room.roomId : message.roomId;
    const roomExpiry = room ? roomExpiryAt(room) : message.expiresAt;
    // A message never outlives its room: the TTL is the smaller of the two.
    const ttl = secondsUntil(Math.min(message.expiresAt, roomExpiry));
    return this.write('addMessage', async (client) => {
      await client.multi()
        .set(keys.message(roomId, message.messageId), JSON.stringify(message), 'EX', ttl)
        .zadd(keys.msgIndex(roomId), message.createdAt, message.messageId)
        .exec();
    });
  }

  /** Reaction / seen updates rewrite the message but must not extend its life. */
  async updateMessage(roomId, message) {
    return this.write('updateMessage', (client) =>
      client.set(keys.message(roomId, message.messageId), JSON.stringify(message), 'KEEPTTL')
    );
  }

  async removeMessage(roomId, messageId) {
    return this.write('removeMessage', async (client) => {
      await client.multi()
        .del(keys.message(roomId, messageId))
        .zrem(keys.msgIndex(roomId), messageId)
        .exec();
    });
  }

  async deleteRoomRecord(roomId) {
    return this.write('deleteRoomRecord', async (client) => {
      await client.multi()
        .del(keys.room(roomId), keys.users(roomId), keys.msgIndex(roomId))
        .srem(keys.rooms, roomId)
        .exec();
    });
  }

  /**
   * Rebuild the in-memory maps from Redis at boot. Message keys carry their own TTL, so
   * anything already expired is simply gone; stale index entries are pruned here.
   */
  async loadRooms() {
    if (!this.isReady()) return [];
    const rooms = [];
    try {
      const roomIds = await this.client.smembers(keys.rooms);
      for (const roomId of roomIds) {
        const rawRoom = await this.client.get(keys.room(roomId));
        if (!rawRoom) {
          await this.client.srem(keys.rooms, roomId);
          continue;
        }
        const room = JSON.parse(rawRoom);
        const rawUsers = await this.client.get(keys.users(roomId));
        const users = rawUsers ? JSON.parse(rawUsers) : [];
        const messageIds = await this.client.zrange(keys.msgIndex(roomId), 0, -1);
        let messages = [];
        if (messageIds.length > 0) {
          const rawMessages = await this.client.mget(messageIds.map((id) => keys.message(roomId, id)));
          const now = Date.now();
          messages = rawMessages
            .filter(Boolean)
            .map((raw) => JSON.parse(raw))
            .filter((message) => message.expiresAt > now);
        }
        rooms.push({ room, users, messages });
      }
      console.log(`[Redis] Restored ${rooms.length} live room(s) from Redis`);
    } catch (error) {
      this.lastError = error.message;
      console.error('[Redis] Failed to restore rooms:', error.message);
      return [];
    }
    return rooms;
  }
}

export const store = new RedisStore();
export default store;
