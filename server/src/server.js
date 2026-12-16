import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import socketManager from './managers/SocketManager.js';
import lifecycleManager from './managers/LifecycleManager.js';
import roomManager from './managers/RoomManager.js';
import messageManager from './managers/MessageManager.js';
import voiceRoutes from './routes/voiceRoutes.js';
import imageRoutes from './routes/imageRoutes.js';
import pushRoutes from './routes/pushRoutes.js';
import roomRoutes from './routes/roomRoutes.js';
import store from './store/redisStore.js';
import { clearAllVoiceFiles } from './utils/voiceCleanup.js';

const PORT = process.env.PORT || 3001;
const app = express();
const server = createServer(app);

// Setup CORS for Socket.IO
const io = new Server(server, {
  cors: {
    origin: process.env.CLIENT_URL || '*',
    methods: ['GET', 'POST']
  }
});

// Middleware
app.use(cors());
app.use(express.json());

// Mount voice message API routes
app.use('/api', voiceRoutes);

// Mount photo message API routes
app.use('/api', imageRoutes);

// Mount web push API routes
app.use('/api', pushRoutes);
app.use('/api', roomRoutes);

// Health check endpoint
// "ok" means rooms are backed by Redis. "degraded" means Redis is not reachable:
// the server is still up, but it will not create or accept rooms it cannot vouch for.
app.get('/api/health', (req, res) => {
  res.json({
    status: store.isReady() ? 'ok' : 'degraded',
    redis: store.statusReport(),
    rooms: roomManager.getAllRooms().length,
    timestamp: Date.now()
  });
});

// Setup Socket.IO events
socketManager.setupSocketEvents(io);

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('\n[Server] Shutting down...');
  lifecycleManager.cleanupAll();
  server.close(async () => {
    await store.disconnect();
    console.log('[Server] Closed');
    process.exit(0);
  });
});

process.on('SIGTERM', async () => {
  console.log('\n[Server] Shutting down (SIGTERM)...');
  lifecycleManager.cleanupAll();
  server.close(async () => {
    await store.disconnect();
    process.exit(0);
  });
});

// Perform startup sweep of temporary audio files
clearAllVoiceFiles();

/**
 * Boot order matters: connect to Redis first, rebuild the live rooms from it, and only
 * then start listening. A room that was alive when the last process died is alive again
 * when this one comes up, with its members and messages.
 */
const start = async () => {
  const redisReady = await store.connect();

  if (redisReady) {
    const restored = await store.loadRooms();
    for (const entry of restored) {
      const { room, users } = roomManager.restoreRoom(entry.room, entry.users);
      messageManager.restoreMessages(room.roomId, entry.messages);
      lifecycleManager.initializeRoomLifecycle(io, room.roomId);

      // Members get the same grace a dropped socket gets to come back to their seat.
      users.forEach((user) => {
        roomManager.addPendingDisconnect(room.roomId, user.socketId, user.roomUserId, () => {});
      });
    }
    console.log(`[Server] Restored ${restored.length} room(s) from Redis`);
  } else {
    console.error('[Server] Starting without Redis. The app serves, but room creation and joining will report rooms as unavailable.');
  }

  server.listen(PORT, () => {
    console.log(`[Server] Vanta server running on port ${PORT}`);
    console.log(`[Server] Client URL: ${process.env.CLIENT_URL || 'Any (Development fallback)'}`);
    console.log(`[Server] Redis: ${store.status}`);
  });
};

start();
