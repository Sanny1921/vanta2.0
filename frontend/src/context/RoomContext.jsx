import { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import PropTypes from 'prop-types';
import socketService from '../services/socketService';
import { normalizeErrorCode, ROOM_GONE_CODES } from '../utils/errors';
import { rememberRoomSession, forgetRoomSession } from '../services/roomSession';
import e2ee from '../services/e2ee';
import { diagLog, diagError } from '../utils/diag';

const RoomContext = createContext();
const DIAG_PREFIX = '[Diag][RoomContext]';

const deduplicateParticipants = (list) => {
  const seen = new Set();
  return (list || []).filter(p => {
    if (!p || !p.roomUserId) return false;
    if (seen.has(p.roomUserId)) return false;
    seen.add(p.roomUserId);
    return true;
  });
};

// Message bodies arrive encrypted (an opaque envelope) or as plain system text. Decrypt what
// can be read with this room's key and leave the rest alone.
const readMessages = async (list, roomId) => {
  const incoming = Array.isArray(list) ? list : [];
  return Promise.all(incoming.map(async (msg) => {
    const next = { ...msg, type: msg.type || 'user' };
    if (!e2ee.isEnvelope(next.content)) return next;
    const plain = await e2ee.decryptText(roomId || next.roomId, next.content);
    // Keep the sealed body: the key can still arrive later (a member hands it over), and then
    // the message is read rather than staying a placeholder.
    return plain === null
      ? { ...next, content: 'Encrypted message', sealed: next.content }
      : { ...next, content: plain };
  }));
};

export const RoomProvider = ({ children }) => {
  // Room state
  const [currentRoom, setCurrentRoom] = useState(null);
  const [roomUserId, setRoomUserId] = useState(null);
  const [displayName, setDisplayName] = useState('');
  const [isHost, setIsHost] = useState(false);
  const [participants, setParticipants] = useState([]);
  const [messages, setMessages] = useState([]);
  const [totalUsers, setTotalUsers] = useState(0);
  const [roomSettings, setRoomSettings] = useState(null);
  // Set when the server says the room we were in is gone (restart, spin-down, expiry).
  const [roomGone, setRoomGone] = useState(null);

  // Latest message list for callbacks that run outside render (key handover, resync).
  const messagesRef = useRef([]);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // UI state
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [typingUsers, setTypingUsers] = useState(new Set());
  const [recordingUsers, setRecordingUsers] = useState(new Set());

  // Connect socket on mount
  useEffect(() => {
    socketService.connect();
  }, []);

  const applySnapshot = useCallback(async (response) => {
    if (response.error) {
      console.error('[RoomContext] Snapshot failed:', response.error);
      // Only a dead room clears the session. A lost member record is recoverable.
      if (['ROOM_NOT_FOUND', 'ROOM_EXPIRED'].includes(response.error)) {
        setCurrentRoom(null);
        setRoomUserId(null);
        setDisplayName('');
        setIsHost(false);
        setParticipants([]);
        setMessages([]);
        setTotalUsers(0);
        setRoomSettings(null);
      }
      return;
    }

    console.log('[RoomContext] Restoring state for room:', response.roomId);
    setCurrentRoom(response.roomId);
    setRoomUserId(response.roomUserId);
    setDisplayName(response.displayName || sessionStorage.getItem('vanta_display_name') || '');
    setIsHost(response.isHost || false);
    setRoomSettings(response.settings || null);

    if (response.participants) {
      const uniqueParticipants = deduplicateParticipants(response.participants);
      setParticipants(uniqueParticipants);
      setTotalUsers(uniqueParticipants.length);
    } else {
      setTotalUsers(response.totalUsers || 0);
    }

    if (response.messages) {
      setMessages(await readMessages(response.messages, response.roomId));
    }
  }, []);

  // A room the server no longer knows about must never look like a live call:
  // record it so the room screen can say so and offer a fresh join.
  const handleReconnectResult = useCallback((response) => {
    if (response && response.error) {
      if (ROOM_GONE_CODES.includes(normalizeErrorCode(response.error))) {
        setRoomGone(normalizeErrorCode(response.error));
      }
      return;
    }
    applySnapshot(response);
  }, [applySnapshot]);

  const clearRoomGone = useCallback(() => setRoomGone(null), []);

  // Listen for mid-session Socket.IO auto-reconnects
  useEffect(() => {
    socketService.onReconnect(handleReconnectResult);

    return () => {
      socketService.offReconnect();
    };
  }, [handleReconnectResult]);

  // Ask the server for a fresh snapshot (used when a suspended tab comes back)
  const resyncRoom = useCallback(() => {
    const roomId = currentRoom || sessionStorage.getItem('vanta_room_id');
    const roomUserId = sessionStorage.getItem('vanta_room_user_id');
    if (!roomId || !roomUserId) return;

    socketService.reconnectRoom({
      roomId,
      roomUserId,
      displayName: sessionStorage.getItem('vanta_display_name') || '',
      hostAccessToken: sessionStorage.getItem('vanta_host_access_token')
    }, applySnapshot);
  }, [currentRoom, applySnapshot]);

  // Drop messages whose timer ran out while the tab was asleep, so the screen
  // always shows what the server still has.
  useEffect(() => {
    const sweep = setInterval(() => {
      const now = Date.now();
      setMessages(prev => {
        const next = prev.filter(m => !m.expiresAt || m.expiresAt > now);
        return next.length === prev.length ? prev : next;
      });
    }, 5000);
    return () => clearInterval(sweep);
  }, []);

  // Room lifecycle
  const createRoom = useCallback((data) => {
    diagLog(`${DIAG_PREFIX} createRoom start`, data);
    return new Promise((resolve, reject) => {
      socketService.createRoom(data, (response) => {
        diagLog(`${DIAG_PREFIX} createRoom response`, response);
        if (response.error) {
          diagError(`${DIAG_PREFIX} createRoom failure`, response.error);
          setError(response.error);
          reject(response.error);
        } else {
          setCurrentRoom(response.roomId);
          setRoomUserId(response.roomUserId);
          setIsHost(true);
          setDisplayName(data.hostDisplayName);
          setRoomSettings(response.settings);
          setTotalUsers(1);
          setParticipants([{
            roomUserId: response.roomUserId,
            displayName: data.hostDisplayName,
            isHost: true
          }]);

          // Save session data to sessionStorage
          sessionStorage.setItem('vanta_room_id', response.roomId);
          sessionStorage.setItem('vanta_room_user_id', response.roomUserId);
          sessionStorage.setItem('vanta_display_name', data.hostDisplayName);
          sessionStorage.setItem('vanta_host_access_token', response.hostAccessToken);
          rememberRoomSession(response.roomId, {
            roomUserId: response.roomUserId,
            displayName: data.hostDisplayName
          });

          diagLog(`${DIAG_PREFIX} createRoom success`, {
            roomId: response.roomId,
            roomUserId: response.roomUserId,
            settings: response.settings
          });
          resolve(response);
        }
      });
    });
  }, []);

  const joinRoom = useCallback((data) => {
    diagLog(`${DIAG_PREFIX} joinRoom start`, data);
    return new Promise((resolve, reject) => {
      socketService.joinRoom(data, async (response) => {
        diagLog(`${DIAG_PREFIX} joinRoom response`, response);
        if (response.error) {
          diagError(`${DIAG_PREFIX} joinRoom failure`, response.error);
          const code = normalizeErrorCode(response.error);
          setError(code);
          reject(code);
        } else if (response.requiresPassword) {
          diagLog(`${DIAG_PREFIX} joinRoom password required`, {
            roomId: data.roomId
          });
          // The salt is public; the password screen needs it to derive the room key.
          e2ee.rememberKeySalt(data.roomId, response.keySalt);
          resolve({ requiresPassword: true, keySalt: response.keySalt || null });
        } else {
          setCurrentRoom(response.roomId);
          setRoomUserId(response.roomUserId);
          setDisplayName(response.displayName || data.displayName);
          setMessages(await readMessages(response.messages, response.roomId));
          const uniqueParticipants = deduplicateParticipants(response.participants);
          setParticipants(uniqueParticipants);
          setTotalUsers(uniqueParticipants.length);
          setRoomSettings(response.settings || null);
          const isUserHost = uniqueParticipants.find(p => p.roomUserId === response.roomUserId)?.isHost || false;
          setIsHost(isUserHost);

          // Save session data to sessionStorage
          sessionStorage.setItem('vanta_room_id', response.roomId);
          sessionStorage.setItem('vanta_room_user_id', response.roomUserId);
          sessionStorage.setItem('vanta_display_name', response.displayName || data.displayName);
          // Preserve hostAccessToken: save if provided, never overwrite with undefined
          if (data.hostAccessToken) {
            sessionStorage.setItem('vanta_host_access_token', data.hostAccessToken);
          }
          rememberRoomSession(response.roomId, {
            roomUserId: response.roomUserId,
            displayName: response.displayName || data.displayName
          });

          diagLog(`${DIAG_PREFIX} joinRoom success`, {
            roomId: response.roomId,
            roomUserId: response.roomUserId,
            totalUsers: uniqueParticipants.length
          });
          resolve(response);
        }
      });
    });
  }, []);

  const verifyPassword = useCallback((data) => {
    return new Promise((resolve, reject) => {
      socketService.verifyPassword(data, async (response) => {
        if (response.error) {
          setError(response.error);
          reject(response.error);
        } else {
          setCurrentRoom(response.roomId);
          setRoomUserId(response.roomUserId);
          setDisplayName(response.displayName || data.displayName);
          setMessages(await readMessages(response.messages, response.roomId));
          const uniqueParticipants = deduplicateParticipants(response.participants);
          setParticipants(uniqueParticipants);
          setTotalUsers(uniqueParticipants.length);
          setRoomSettings(response.settings || null);
          const isUserHost = uniqueParticipants.find(p => p.roomUserId === response.roomUserId)?.isHost || false;
          setIsHost(isUserHost);

          // Save session data to sessionStorage
          sessionStorage.setItem('vanta_room_id', response.roomId);
          sessionStorage.setItem('vanta_room_user_id', response.roomUserId);
          sessionStorage.setItem('vanta_display_name', response.displayName || data.displayName);
          if (data.hostAccessToken) {
            sessionStorage.setItem('vanta_host_access_token', data.hostAccessToken);
          }
          rememberRoomSession(response.roomId, {
            roomUserId: response.roomUserId,
            displayName: response.displayName || data.displayName
          });

          resolve(response);
        }
      });
    });
  }, []);

  const leaveRoom = useCallback(() => {
    if (currentRoom) {
      socketService.leaveRoom({ roomId: currentRoom });
      setCurrentRoom(null);
      setRoomUserId(null);
      setDisplayName('');
      setIsHost(false);
      setParticipants([]);
      setMessages([]);
      setTotalUsers(0);
      setError(null);

      // Clear sessionStorage
      forgetRoomSession(currentRoom);
      sessionStorage.removeItem('vanta_room_id');
      sessionStorage.removeItem('vanta_room_user_id');
      sessionStorage.removeItem('vanta_display_name');
      sessionStorage.removeItem('vanta_host_access_token');
    }
  }, [currentRoom]);

  const sendMessage = useCallback(async (content) => {
    if (currentRoom && displayName) {
      const payload = (await e2ee.encryptText(currentRoom, content)) || content;
      socketService.sendMessage({
        roomId: currentRoom,
        senderDisplayName: displayName,
        content: payload
      });
    }
  }, [currentRoom, displayName]);

  const addMessage = useCallback((message) => {
    setMessages(prev => [...prev, message]);
  }, []);

  /**
   * Read again every message that arrived before this device had the room key. Called once the
   * key is in hand, whichever way it came.
   */
  const decryptPending = useCallback(async (roomIdArg) => {
    const roomKey = roomIdArg || currentRoom || sessionStorage.getItem('vanta_room_id');
    const snapshot = messagesRef.current || [];
    if (!snapshot.some(m => m.sealed)) return;
    const decrypted = await Promise.all(snapshot.map(async (msg) => {
      if (!msg.sealed) return msg;
      const plain = await e2ee.decryptText(roomKey, msg.sealed);
      if (plain === null) return msg;
      const next = { ...msg, content: plain };
      delete next.sealed;
      return next;
    }));
    setMessages(decrypted);
  }, [currentRoom]);

  const updateMessageSeen = useCallback((messageId, seenBy) => {
    setMessages(prev => prev.map(msg => msg.messageId === messageId ? { ...msg, seenBy } : msg));
  }, []);

  const updateMessageReactions = useCallback((messageId, reactions) => {
    setMessages(prev => prev.map(msg => msg.messageId === messageId ? { ...msg, reactions } : msg));
  }, []);

  const deleteMessage = useCallback((messageId) => {
    setMessages(prev => prev.filter(msg => msg.messageId !== messageId));
  }, []);

  const addUser = useCallback((user) => {
    setParticipants(prev => {
      if (prev.some(p => p.roomUserId === user.roomUserId)) {
        return prev;
      }
      const nextParticipants = [...prev, user];
      setTotalUsers(nextParticipants.length);
      return nextParticipants;
    });
  }, []);

  const removeUser = useCallback((roomUserId) => {
    setParticipants(prev => prev.filter(p => p.roomUserId !== roomUserId));
    setTotalUsers(prev => Math.max(0, prev - 1));
  }, []);

  const updateParticipants = useCallback((participantsList, count) => {
    const uniqueParticipants = deduplicateParticipants(participantsList);
    setParticipants(uniqueParticipants);
    setTotalUsers(uniqueParticipants.length);
  }, []);

  const getParticipants = useCallback(() => {
    if (currentRoom) {
      socketService.getParticipants({ roomId: currentRoom }, (response) => {
        if (response.participants) {
          const uniqueParticipants = deduplicateParticipants(response.participants);
          setParticipants(uniqueParticipants);
          setTotalUsers(uniqueParticipants.length);
        }
      });
    }
  }, [currentRoom]);

  const terminateRoom = useCallback(() => {
    if (currentRoom && isHost) {
      const hostAccessToken = sessionStorage.getItem('vanta_host_access_token');
      socketService.terminateRoom({ roomId: currentRoom, hostAccessToken }, (response) => {
        if (response.error) {
          setError(response.error);
        }
      });
    }
  }, [currentRoom, isHost]);

  const sendTypingStart = useCallback(() => {
    if (currentRoom && displayName) {
      socketService.typingStart({
        roomId: currentRoom,
        displayName
      });
    }
  }, [currentRoom, displayName]);

  const sendTypingStop = useCallback(() => {
    if (currentRoom && displayName) {
      socketService.typingStop({
        roomId: currentRoom,
        displayName
      });
    }
  }, [currentRoom, displayName]);

  const addTypingUser = useCallback((displayName) => {
    setTypingUsers(prev => new Set([...prev, displayName]));
  }, []);

  const removeTypingUser = useCallback((displayName) => {
    setTypingUsers(prev => {
      const next = new Set(prev);
      next.delete(displayName);
      return next;
    });
  }, []);

  const sendRecordingStart = useCallback(() => {
    if (currentRoom && displayName) {
      socketService.recordingStart({
        roomId: currentRoom,
        displayName
      });
    }
  }, [currentRoom, displayName]);

  const sendRecordingStop = useCallback(() => {
    if (currentRoom && displayName) {
      socketService.recordingStop({
        roomId: currentRoom,
        displayName
      });
    }
  }, [currentRoom, displayName]);

  const addRecordingUser = useCallback((displayName) => {
    setRecordingUsers(prev => new Set([...prev, displayName]));
  }, []);

  const removeRecordingUser = useCallback((displayName) => {
    setRecordingUsers(prev => {
      const next = new Set(prev);
      next.delete(displayName);
      return next;
    });
  }, []);

  const clearRoom = useCallback(() => {
    forgetRoomSession(sessionStorage.getItem('vanta_room_id'));
    setCurrentRoom(null);
    setRoomUserId(null);
    setDisplayName('');
    setIsHost(false);
    setParticipants([]);
    setMessages([]);
    setTotalUsers(0);
    setRoomSettings(null);
    setError(null);
    setTypingUsers(new Set());
    setRecordingUsers(new Set());

    // Clear sessionStorage
    sessionStorage.removeItem('vanta_room_id');
    sessionStorage.removeItem('vanta_room_user_id');
    sessionStorage.removeItem('vanta_display_name');
    sessionStorage.removeItem('vanta_host_access_token');
  }, []);

  const value = {
    // Room state
    currentRoom,
    roomUserId,
    displayName,
    isHost,
    participants,
    messages,
    totalUsers,
    roomSettings,

    // UI state
    loading,
    error,
    typingUsers: Array.from(typingUsers),
    recordingUsers: Array.from(recordingUsers),

    // Actions
    createRoom,
    joinRoom,
    verifyPassword,
    leaveRoom,
    sendMessage,
    addMessage,
    decryptPending,
    deleteMessage,
    updateMessageSeen,
    updateMessageReactions,
    resyncRoom,
    addUser,
    removeUser,
    updateParticipants,
    getParticipants,
    terminateRoom,
    sendTypingStart,
    sendTypingStop,
    addTypingUser,
    removeTypingUser,
    sendRecordingStart,
    sendRecordingStop,
    addRecordingUser,
    removeRecordingUser,
    clearRoom,
    roomGone,
    clearRoomGone,

    // Utilities
    setLoading,
    setError,
    setIsHost
  };

  return (
    <RoomContext.Provider value={value}>
      {children}
    </RoomContext.Provider>
  );
};

export const useRoom = () => {
  const context = useContext(RoomContext);
  if (!context) {
    throw new Error('useRoom must be used within RoomProvider');
  }
  return context;
};

RoomProvider.propTypes = {
  children: PropTypes.node.isRequired
};
