import { useCallback, useEffect, useState, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useRoom } from '../context/RoomContext';
import { useUI } from '../context/UIContext';
import socketService from '../services/socketService';
import webRTCService from '../services/WebRTCService';
import { subscribeRoomPush, unsubscribeRoomPush } from '../services/pushService';
import {
  notificationPermission,
  requestNotificationPermission
} from '../services/notificationService';
import { SOCKET_EVENTS, SYSTEM_MESSAGE_TYPES, getAppUrl } from '../config/constants';
import ParticipantList from '../components/ParticipantList';
import ChatArea from '../components/ChatArea';
import MessageInput from '../components/MessageInput';
import RoomHeader from '../components/RoomHeader';
import NotificationPrompt from '../components/NotificationPrompt';
import { playMessageSound, isSoundOn } from '../services/soundService';
import { recallRoomSession, restoreRoomSession } from '../services/roomSession';
import e2ee from '../services/e2ee';

import RoomDetailsModal from '../components/RoomDetailsModal';
import ManageUsersModal from '../components/ManageUsersModal';
import RoomSidebar from '../components/RoomSidebar';
import '../css/Room.css';
import '../css/redesign-room.css';
import '../css/soft-room.css';

const MAX_VOICE_PARTICIPANTS = 8;

export default function Room() {
  const navigate = useNavigate();
  const { roomId } = useParams();
  const { showConfirm, showToast } = useUI();
  const {
    currentRoom,
    roomGone,
    clearRoomGone,
    roomUserId,
    displayName,
    isHost,
    participants,
    messages,
    totalUsers,
    roomSettings,
    addMessage,
    deleteMessage,
    updateMessageSeen,
    updateMessageReactions,
    resyncRoom,
    addUser,
    removeUser,
    updateParticipants,
    addTypingUser,
    removeTypingUser,
    clearRoom,
    setIsHost,
    terminateRoom,
    leaveRoom,
    joinRoom,
    typingUsers,
    recordingUsers,
    addRecordingUser,
    removeRecordingUser,
    decryptPending
  } = useRoom();

  // The room is gone on the server (restart or expiry): say it plainly and send the person
  // back for a fresh start instead of leaving a call on screen that looks connected and carries nothing.
  useEffect(() => {
    if (!roomGone) return;
    showToast('This room no longer exists - the server restarted. Create a new room or join again.', 'error', 9000);
    clearRoomGone();
    navigate('/', { replace: true });
  }, [roomGone, clearRoomGone, showToast, navigate]);

  // A room with end-to-end encryption can only be read with its key. The key arrives from the
  // passcode or from the invite link's fragment; without it the room says so instead of
  // showing ciphertext.
  const [keyReady, setKeyReady] = useState(() => e2ee.hasRoomKey(roomId || ''));
  // Key handoff for a password-less room: this device asks the people inside to hand the room
  // key over, and members already inside see those requests here.
  const [knockState, setKnockState] = useState({ status: 'idle', knockId: null, fingerprint: '', keyPair: null });
  const [knockRequests, setKnockRequests] = useState([]);
  const knockStateRef = useRef(knockState);
  const [activeModal, setActiveModal] = useState(null); // 'participants' | 'details' | 'manage' | null
  const [roomDeleted, setRoomDeleted] = useState(false);
  const [replyingTo, setReplyingTo] = useState(null);
  const [isInVoiceCall, setIsInVoiceCall] = useState(false);
  const [isJoiningVoiceCall, setIsJoiningVoiceCall] = useState(false);
  const [isVoiceMuted, setIsVoiceMuted] = useState(false);
  const [isListenerOnly, setIsListenerOnly] = useState(false);
  const [voiceParticipants, setVoiceParticipants] = useState([]);
  const [remoteVoiceStreams, setRemoteVoiceStreams] = useState([]);
  const messagesEndRef = useRef(null);
  const hasSynced = useRef(false);
  const roomUserIdRef = useRef(null);
  const unreadRef = useRef(0);
  const baseTitleRef = useRef(document.title);
  const seenSentRef = useRef(new Set());
  const isInVoiceCallRef = useRef(false);
  const isVoiceMutedRef = useRef(false);
  const isListenerOnlyRef = useRef(false);
  const [notifPermission, setNotifPermission] = useState(() => notificationPermission());
  const [showNotifPrompt, setShowNotifPrompt] = useState(false);
  const [notifPromptDismissed, setNotifPromptDismissed] = useState(false);
  const notifPromptDismissedRef = useRef(false);
  const [rejoining, setRejoining] = useState(() => {
    const cachedRoomId = sessionStorage.getItem('vanta_room_id');
    const cachedDisplayName = sessionStorage.getItem('vanta_display_name');
    if (currentRoom) return false;
    if (cachedRoomId === roomId && cachedDisplayName) return true;
    // A notification tap can land here in a tab that has no sessionStorage yet.
    return !!recallRoomSession(roomId);
  });

  useEffect(() => {
    roomUserIdRef.current = roomUserId;
  }, [roomUserId]);

  useEffect(() => {
    knockStateRef.current = knockState;
  }, [knockState]);

  // Key handoff over the room's own socket. The server only carries sealed blobs: the room key
  // is encrypted to a throwaway key this device made, so nobody in the middle can open it.
  useEffect(() => {
    socketService.on(SOCKET_EVENTS.E2EE_KNOCK_SENT, (data) => {
      setKnockState((prev) => ({ ...prev, status: 'waiting', knockId: data.knockId }));
    });

    socketService.on(SOCKET_EVENTS.E2EE_KEY, async (data) => {
      const opened = await e2ee.unwrapRoomKey(roomId, knockStateRef.current.keyPair, data);
      if (opened) {
        setKnockState((prev) => ({ ...prev, status: 'allowed' }));
        setKeyReady(true);
        // Messages that arrived while this device had no key are readable now.
        decryptPending(roomId);
        showToast('You are in. The key was handed over.', 'success');
      } else {
        setKnockState((prev) => ({ ...prev, status: 'failed' }));
      }
    });

    socketService.on(SOCKET_EVENTS.E2EE_KEY_DENIED, (data) => {
      setKnockState((prev) => ({
        ...prev,
        status: data && data.reason === 'timeout' ? 'expired' : 'denied'
      }));
    });

    socketService.on(SOCKET_EVENTS.E2EE_KNOCK_RECEIVED, async (data) => {
      if (!data || !data.knockId) return;
      // The same short code the joiner is looking at, worked out from the key they sent. If the
      // two codes differ, the key did not come from that device.
      const fingerprint = await e2ee.fingerprintFor(data.publicKey);
      setKnockRequests((prev) => (
        prev.some((r) => r.knockId === data.knockId) ? prev : [...prev, { ...data, fingerprint }]
      ));
    });

    socketService.on(SOCKET_EVENTS.E2EE_KNOCK_RESOLVED, (data) => {
      setKnockRequests((prev) => prev.filter((r) => r.knockId !== data.knockId));
    });

    return () => {
      socketService.off(SOCKET_EVENTS.E2EE_KNOCK_SENT);
      socketService.off(SOCKET_EVENTS.E2EE_KEY);
      socketService.off(SOCKET_EVENTS.E2EE_KEY_DENIED);
      socketService.off(SOCKET_EVENTS.E2EE_KNOCK_RECEIVED);
      socketService.off(SOCKET_EVENTS.E2EE_KNOCK_RESOLVED);
    };
  }, [roomId, showToast]);

  const requestRoomAccess = useCallback(async () => {
    const pair = await e2ee.createKnockKeyPair();
    if (!pair) {
      showToast('This browser cannot encrypt. Use the invite link instead.', 'error');
      return;
    }
    setKnockState({ status: 'asking', knockId: null, fingerprint: pair.fingerprint, keyPair: pair.keyPair });
    socketService.emit(SOCKET_EVENTS.E2EE_KNOCK, { roomId, publicKey: pair.publicKey });
  }, [roomId, showToast]);

  const allowKnock = useCallback(async (request) => {
    const sealed = await e2ee.wrapRoomKeyFor(roomId, request.publicKey);
    if (!sealed) {
      showToast('Could not hand over the key.', 'error');
      return;
    }
    socketService.emit(SOCKET_EVENTS.E2EE_ALLOW, {
      roomId,
      knockId: request.knockId,
      ephemeralPublic: sealed.ephemeralPublic,
      iv: sealed.iv,
      wrappedKey: sealed.wrappedKey
    });
    setKnockRequests((prev) => prev.filter((r) => r.knockId !== request.knockId));
  }, [roomId, showToast]);

  const denyKnock = useCallback((request) => {
    socketService.emit(SOCKET_EVENTS.E2EE_DENY, { roomId, knockId: request.knockId });
    setKnockRequests((prev) => prev.filter((r) => r.knockId !== request.knockId));
  }, [roomId]);

  // Pick up a room key carried by the invite link, and keep the locked state in step with it.
  useEffect(() => {
    if (!roomId) return;
    e2ee.adoptLinkKey(roomId);
    e2ee.adoptLinkSalt(roomId);
    setKeyReady(e2ee.hasRoomKey(roomId));
  }, [roomId, roomSettings]);

  // Seen receipts: tell the server which messages from others this user has on screen
  useEffect(() => {
    const sendSeen = () => {
      if (!currentRoom || !roomUserId || document.hidden) return;
      const fresh = messages
        .filter(m => m.messageId && m.type !== 'system' && m.senderId && m.senderId !== roomUserId && !seenSentRef.current.has(m.messageId))
        .map(m => m.messageId);
      if (fresh.length === 0) return;
      fresh.forEach(id => seenSentRef.current.add(id));
      socketService.markSeen({ roomId: currentRoom, messageIds: fresh });
    };
    const onVisible = () => {
      if (!document.hidden) {
        unreadRef.current = 0;
        document.title = baseTitleRef.current;
        resyncRoom();
        sendSeen();
      }
    };
    sendSeen();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [messages, currentRoom, roomUserId, resyncRoom]);

  useEffect(() => {
    isInVoiceCallRef.current = isInVoiceCall;
  }, [isInVoiceCall]);

  useEffect(() => {
    isVoiceMutedRef.current = isVoiceMuted;
  }, [isVoiceMuted]);

  useEffect(() => {
    isListenerOnlyRef.current = isListenerOnly;
  }, [isListenerOnly]);

  const negotiateVoicePeers = useCallback((callParticipants) => {
    if (!roomUserId) return;
    callParticipants.forEach(participant => {
      if (participant.roomUserId !== roomUserId && roomUserId < participant.roomUserId) {
        webRTCService.initiateVoiceConnection(participant.roomUserId);
      }
    });
  }, [roomUserId]);

  const leaveVoiceCall = useCallback(({ notifyServer = true } = {}) => {
    if (notifyServer) {
      socketService.leaveVoiceCall();
    }
    webRTCService.closeAllVoiceConnections();
    setIsInVoiceCall(false);
    setIsJoiningVoiceCall(false);
    setIsVoiceMuted(false);
    setVoiceParticipants([]);
    setRemoteVoiceStreams([]);
    sessionStorage.removeItem('vanta_voice_call_active');
    sessionStorage.removeItem('vanta_voice_listener_only');
    sessionStorage.removeItem('vanta_voice_muted');
  }, []);

  // Notifications: the browser prompt is never fired on first paint. This effect only picks up a
  // device that already granted permission; everything else goes through the prompt card below.
  useEffect(() => {
    if (currentRoom && isSoundOn() && notificationPermission() === 'granted') {
      subscribeRoomPush(currentRoom);
    }
  }, [currentRoom]);

  // Ask again when in-app notifications are on but the browser permission is missing
  useEffect(() => {
    if (!currentRoom) return;
    const refresh = () => {
      const permission = notificationPermission();
      setNotifPermission(permission);
      if (permission === 'granted') {
        setShowNotifPrompt(false);
      } else if (isSoundOn() && !notifPromptDismissed) {
        setShowNotifPrompt(true);
      } else {
        setShowNotifPrompt(false);
      }
    };
    refresh();
    const timer = setTimeout(refresh, 3000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [currentRoom, notifPromptDismissed]);

  const handleEnableNotifications = useCallback(async () => {
    const permission = await requestNotificationPermission();
    setNotifPermission(permission);
    if (permission === 'granted') {
      setShowNotifPrompt(false);
      if (currentRoom) await subscribeRoomPush(currentRoom);
      showToast('Browser notifications on', 'success');
    } else if (permission === 'denied') {
      showToast('Notifications blocked. Allow them from the lock icon in the address bar.', 'error');
    }
  }, [currentRoom, showToast]);

  const handleDismissNotifPrompt = useCallback(() => {
    notifPromptDismissedRef.current = true;
    setNotifPromptDismissed(true);
    setShowNotifPrompt(false);
  }, []);

  const joinVoiceCall = useCallback(async ({ restore = false } = {}) => {
    if (!currentRoom || !roomUserId || isJoiningVoiceCall) return;

    const listenerOnly = restore
      ? sessionStorage.getItem('vanta_voice_listener_only') === 'true'
      : isListenerOnlyRef.current;
    const muted = restore
      ? sessionStorage.getItem('vanta_voice_muted') === 'true'
      : isVoiceMutedRef.current;

    setIsJoiningVoiceCall(true);

    try {
      await webRTCService.startVoiceCall({ listenerOnly });
      webRTCService.setVoiceMuted(listenerOnly ? true : muted);

      socketService.joinVoiceCall({
        isListenerOnly: listenerOnly,
        isMuted: listenerOnly ? true : muted
      }, (response) => {
        if (response?.error) {
          webRTCService.closeAllVoiceConnections();
          setIsJoiningVoiceCall(false);
          showToast(`Voice call unavailable: ${response.error}`, 'error');
          return;
        }

        const nextParticipants = response.participants || [];
        setVoiceParticipants(nextParticipants);
        setIsInVoiceCall(true);
        setIsJoiningVoiceCall(false);
        setIsListenerOnly(listenerOnly);
        setIsVoiceMuted(listenerOnly ? true : muted);
        sessionStorage.setItem('vanta_voice_call_active', 'true');
        sessionStorage.setItem('vanta_voice_listener_only', String(listenerOnly));
        sessionStorage.setItem('vanta_voice_muted', String(listenerOnly ? true : muted));

        socketService.emit(SOCKET_EVENTS.WEBRTC_INIT, { context: 'voice' });
        negotiateVoicePeers(nextParticipants);
      });
    } catch (error) {
      console.error('[VoiceCall] Failed to join voice call:', error);
      setIsJoiningVoiceCall(false);
      webRTCService.closeAllVoiceConnections();
      showToast('Microphone access failed. Try listener-only mode.', 'error');
    }
  }, [currentRoom, roomUserId, isJoiningVoiceCall, negotiateVoicePeers, showToast]);

  const toggleVoiceMute = useCallback(() => {
    if (!isInVoiceCall || isListenerOnly) return;
    const nextMuted = !isVoiceMuted;
    setIsVoiceMuted(nextMuted);
    webRTCService.setVoiceMuted(nextMuted);
    sessionStorage.setItem('vanta_voice_muted', String(nextMuted));
    socketService.joinVoiceCall({
      isListenerOnly,
      isMuted: nextMuted
    });
  }, [isInVoiceCall, isListenerOnly, isVoiceMuted]);

  const toggleListenerOnly = useCallback(() => {
    if (isInVoiceCall) return;
    setIsListenerOnly(prev => {
      const next = !prev;
      sessionStorage.setItem('vanta_voice_listener_only', String(next));
      return next;
    });
  }, [isInVoiceCall]);

  // Setup socket listeners
  useEffect(() => {
    socketService.on(SOCKET_EVENTS.MESSAGE_RECEIVED, async (data) => {
      let content = data.content;
      if (e2ee.isEnvelope(content)) {
        const plain = await e2ee.decryptText(data.roomId, content);
        content = plain === null ? 'Encrypted message' : plain;
      }
      const message = {
        messageId: data.messageId,
        roomId: data.roomId,
        senderId: data.senderId,
        senderDisplayName: data.senderDisplayName,
        content,
        createdAt: data.createdAt,
        expiresAt: data.expiresAt,
        isHost: data.isHost,
        type: data.type || 'user',
        mediaUrl: data.mediaUrl || null,
        duration: data.duration || null,
        replyTo: data.replyTo || null,
        reactions: data.reactions || []
      };
      addMessage(message);
      if (data.senderId && data.senderId !== roomUserIdRef.current) {
        playMessageSound();
        if (document.hidden) {
          unreadRef.current += 1;
          document.title = `(${unreadRef.current}) ${baseTitleRef.current}`;
        }
      }
    });

    socketService.on(SOCKET_EVENTS.MESSAGE_SEEN_UPDATE, (data) => {
      updateMessageSeen(data.messageId, data.seenBy);
    });

    socketService.on(SOCKET_EVENTS.MESSAGE_REACTION_UPDATE, (data) => {
      updateMessageReactions(data.messageId, data.reactions || []);
    });

    socketService.on(SOCKET_EVENTS.MESSAGE_DELETED, (data) => {
      deleteMessage(data.messageId);
    });

    socketService.on(SOCKET_EVENTS.USER_JOINED, (data) => {
      if (data.type === SYSTEM_MESSAGE_TYPES.USER_JOINED) {
        addMessage({
          messageId: `sys-${Date.now()}`,
          type: 'system',
          content: data.message,
          createdAt: Date.now()
        });
        addUser(data.user);
      }
    });

    socketService.on(SOCKET_EVENTS.USER_LEFT, (data) => {
      if (data.type === SYSTEM_MESSAGE_TYPES.USER_LEFT) {
        addMessage({
          messageId: `sys-${Date.now()}`,
          type: 'system',
          content: data.message,
          createdAt: Date.now()
        });
        removeUser(data.user.roomUserId);
        removeTypingUser(data.user.displayName);
        removeRecordingUser(data.user.displayName);
        webRTCService.closePeerConnection(data.user.roomUserId);
        webRTCService.closeVoicePeerConnection(data.user.roomUserId);
      }
    });

    socketService.on(SOCKET_EVENTS.TYPING_START, (data) => {
      addTypingUser(data.displayName);
    });

    socketService.on(SOCKET_EVENTS.TYPING_STOP, (data) => {
      removeTypingUser(data.displayName);
    });

    socketService.on(SOCKET_EVENTS.RECORDING_START, (data) => {
      addRecordingUser(data.displayName);
    });

    socketService.on(SOCKET_EVENTS.RECORDING_STOP, (data) => {
      removeRecordingUser(data.displayName);
    });

    socketService.on(SOCKET_EVENTS.ROOM_TERMINATION_WARNING, (data) => {
      if (data.type === SYSTEM_MESSAGE_TYPES.ROOM_TERMINATION_WARNING) {
        addMessage({
          messageId: `sys-${Date.now()}`,
          type: 'system',
          content: data.message,
          createdAt: Date.now()
        });
      }
    });

    socketService.on(SOCKET_EVENTS.ROOM_TERMINATED, (data) => {
      if (data.type === SYSTEM_MESSAGE_TYPES.ROOM_TERMINATED) {
        addMessage({
          messageId: `sys-${Date.now()}`,
          type: 'system',
          content: data.message,
          createdAt: Date.now()
        });
      }
    });

    socketService.on(SOCKET_EVENTS.ROOM_USERS_UPDATED, (data) => {
      updateParticipants(data.participants, data.totalUsers);
    });

    socketService.on(SOCKET_EVENTS.ROOM_DELETED, () => {
      leaveVoiceCall({ notifyServer: false });
      setRoomDeleted(true);
      addMessage({
        messageId: `sys-${Date.now()}`,
        type: 'system',
        content: 'Room has been deleted.',
        createdAt: Date.now()
      });
      setTimeout(() => {
        clearRoom();
        navigate('/');
      }, 3000);
    });

    socketService.on(SOCKET_EVENTS.HOST_CHANGED, (data) => {
      if (!data || !data.roomUserId) return;
      addMessage({
        messageId: `sys-host-${Date.now()}`,
        type: 'system',
        content: data.message || `${data.displayName} is now the host`,
        createdAt: Date.now()
      });
      if (data.roomUserId === roomUserIdRef.current) {
        setIsHost(true);
      }
    });

    socketService.on(SOCKET_EVENTS.KICKED_FROM_ROOM, () => {
      leaveVoiceCall({ notifyServer: false });
      setRoomDeleted(true);
      addMessage({
        messageId: `sys-${Date.now()}`,
        type: 'system',
        content: 'You have been removed from the room by the host.',
        createdAt: Date.now()
      });
      setTimeout(() => {
        clearRoom();
        navigate('/');
      }, 3000);
    });

    socketService.on(SOCKET_EVENTS.VOICE_CALL_USERS, (data) => {
      setVoiceParticipants(data.participants || []);
    });

    socketService.on(SOCKET_EVENTS.VOICE_CALL_USER_JOINED, (data) => {
      const nextParticipants = data.participants || [];
      setVoiceParticipants(nextParticipants);
      if (!isInVoiceCallRef.current || !roomUserId || !data.participant) return;

      const remoteUserId = data.participant.roomUserId;
      webRTCService.closeVoicePeerConnection(remoteUserId);
      if (roomUserId < remoteUserId) {
        webRTCService.initiateVoiceConnection(remoteUserId);
      }
    });

    socketService.on(SOCKET_EVENTS.VOICE_CALL_USER_LEFT, (data) => {
      setVoiceParticipants(data.participants || []);
      if (data.roomUserId) {
        webRTCService.closeVoicePeerConnection(data.roomUserId);
      }
    });

    const handleSocketConnect = () => {
      if (sessionStorage.getItem('vanta_voice_call_active') === 'true') {
        setTimeout(() => {
          joinVoiceCall({ restore: true });
        }, 250);
      }
    };
    socketService.on('connect', handleSocketConnect);

    // WebRTC Signaling Listeners
    socketService.on(SOCKET_EVENTS.WEBRTC_INIT, (data) => {
      const { roomUserId: remoteUserId, context } = data;
      if (context === 'voice') {
        if (isInVoiceCallRef.current && roomUserId && remoteUserId) {
          webRTCService.closeVoicePeerConnection(remoteUserId);
          if (roomUserId < remoteUserId) {
            webRTCService.initiateVoiceConnection(remoteUserId);
          }
        }
        return;
      }

      console.log(`[WebRTC] Received WEBRTC_INIT from ${remoteUserId}`);
      // Tear down old peer connection for this user
      webRTCService.closePeerConnection(remoteUserId);
      // If we are the initiator (smaller ID), send offer
      if (roomUserId && roomUserId < remoteUserId) {
        webRTCService.initiateCall(remoteUserId);
      }
    });

    socketService.on(SOCKET_EVENTS.WEBRTC_OFFER, (data) => {
      const { senderRoomUserId, offer, context } = data;
      if (context === 'voice') {
        webRTCService.handleVoiceOffer(senderRoomUserId, offer);
        return;
      }
      webRTCService.handleOffer(senderRoomUserId, offer);
    });

    socketService.on(SOCKET_EVENTS.WEBRTC_ANSWER, (data) => {
      const { senderRoomUserId, answer, context } = data;
      if (context === 'voice') {
        webRTCService.handleVoiceAnswer(senderRoomUserId, answer);
        return;
      }
      webRTCService.handleAnswer(senderRoomUserId, answer);
    });

    socketService.on(SOCKET_EVENTS.WEBRTC_ICE_CANDIDATE, (data) => {
      const { senderRoomUserId, candidate, context } = data;
      if (context === 'voice') {
        webRTCService.handleVoiceIceCandidate(senderRoomUserId, candidate);
        return;
      }
      webRTCService.handleIceCandidate(senderRoomUserId, candidate);
    });

    return () => {
      socketService.off(SOCKET_EVENTS.MESSAGE_RECEIVED);
      socketService.off(SOCKET_EVENTS.MESSAGE_DELETED);
      socketService.off(SOCKET_EVENTS.MESSAGE_SEEN_UPDATE);
      socketService.off(SOCKET_EVENTS.MESSAGE_REACTION_UPDATE);
      socketService.off(SOCKET_EVENTS.USER_JOINED);
      socketService.off(SOCKET_EVENTS.USER_LEFT);
      socketService.off(SOCKET_EVENTS.ROOM_USERS_UPDATED);
      socketService.off(SOCKET_EVENTS.TYPING_START);
      socketService.off(SOCKET_EVENTS.TYPING_STOP);
      socketService.off(SOCKET_EVENTS.RECORDING_START);
      socketService.off(SOCKET_EVENTS.RECORDING_STOP);
      socketService.off(SOCKET_EVENTS.ROOM_TERMINATION_WARNING);
      socketService.off(SOCKET_EVENTS.ROOM_TERMINATED);
      socketService.off(SOCKET_EVENTS.ROOM_DELETED);
      socketService.off(SOCKET_EVENTS.KICKED_FROM_ROOM);
      socketService.off(SOCKET_EVENTS.VOICE_CALL_USERS);
      socketService.off(SOCKET_EVENTS.VOICE_CALL_USER_JOINED);
      socketService.off(SOCKET_EVENTS.VOICE_CALL_USER_LEFT);
      socketService.off('connect', handleSocketConnect);

      // WebRTC Cleanups
      socketService.off(SOCKET_EVENTS.WEBRTC_INIT);
      socketService.off(SOCKET_EVENTS.WEBRTC_OFFER);
      socketService.off(SOCKET_EVENTS.WEBRTC_ANSWER);
      socketService.off(SOCKET_EVENTS.WEBRTC_ICE_CANDIDATE);
    };
  }, [addMessage, deleteMessage, updateMessageSeen, updateMessageReactions, addUser, removeUser, updateParticipants, addTypingUser, removeTypingUser, addRecordingUser, removeRecordingUser, clearRoom, navigate, roomUserId, leaveVoiceCall, joinVoiceCall]);

  useEffect(() => {
    webRTCService.setOnRemoteVoiceStreamsChange(setRemoteVoiceStreams);
    return () => {
      webRTCService.setOnRemoteVoiceStreamsChange(null);
    };
  }, []);

  useEffect(() => {
    if (!currentRoom || !roomUserId || isInVoiceCall || isJoiningVoiceCall) return;
    if (sessionStorage.getItem('vanta_voice_call_active') === 'true') {
      const restoreTimer = setTimeout(() => {
        joinVoiceCall({ restore: true });
      }, 0);
      return () => clearTimeout(restoreTimer);
    }
  }, [currentRoom, roomUserId, isInVoiceCall, isJoiningVoiceCall, joinVoiceCall]);

  // Scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // WebRTC initialization and periodic peer syncing
  useEffect(() => {
    if (currentRoom && roomUserId) {
      console.log(`[WebRTC] Initializing local user ${roomUserId} in room ${currentRoom}`);
      webRTCService.setLocalUser(roomUserId);

      // Notify others we are ready to connect
      socketService.emit(SOCKET_EVENTS.WEBRTC_INIT);

      // Start connection with existing participants where we are the initiator
      participants.forEach(p => {
        if (p.roomUserId !== roomUserId) {
          if (roomUserId < p.roomUserId) {
            webRTCService.initiateCall(p.roomUserId);
          }
        }
      });
    }

    return () => {
      webRTCService.closeAll();
      webRTCService.closeAllVoiceConnections();
    };
  }, [currentRoom, roomUserId]);

  // Clean up stale WebRTC connections
  useEffect(() => {
    if (!currentRoom || !roomUserId) return;
    const activeParticipantIds = new Set(participants.map(p => p.roomUserId));
    for (const userId of webRTCService.peerConnections.keys()) {
      if (!activeParticipantIds.has(userId)) {
        console.log(`[WebRTC] Participant ${userId} is no longer in the room. Cleaning up connection.`);
        webRTCService.closePeerConnection(userId);
      }
    }
    for (const userId of webRTCService.voicePeerConnections.keys()) {
      if (!activeParticipantIds.has(userId)) {
        console.log(`[WebRTC-Voice] Participant ${userId} is no longer in the room. Cleaning up voice connection.`);
        webRTCService.closeVoicePeerConnection(userId);
      }
    }
  }, [participants, currentRoom, roomUserId]);

  // Lock document/body scrolling completely while inside the room page to prevent virtual keyboard upward layout shifts
  useEffect(() => {
    const origBodyOverflow = document.body.style.overflow;
    const origBodyPosition = document.body.style.position;
    const origBodyHeight = document.body.style.height;
    const origBodyWidth = document.body.style.width;
    const origHtmlOverflow = document.documentElement.style.overflow;
    const origHtmlHeight = document.documentElement.style.height;

    document.body.style.overflow = 'hidden';
    document.body.style.position = 'fixed';
    document.body.style.height = '100%';
    document.body.style.width = '100%';
    document.documentElement.style.overflow = 'hidden';
    document.documentElement.style.height = '100%';

    return () => {
      document.body.style.overflow = origBodyOverflow;
      document.body.style.position = origBodyPosition;
      document.body.style.height = origBodyHeight;
      document.body.style.width = origBodyWidth;
      document.documentElement.style.overflow = origHtmlOverflow;
      document.documentElement.style.height = origHtmlHeight;
    };
  }, []);

  // Handle mobile visual viewport resizing (keyboard popups)
  useEffect(() => {
    if (!window.visualViewport) return;

    // Tallest layout height seen since the room opened. With the keyboard up the browser shrinks the
    // viewport, so a drop against this baseline means the keyboard is on screen.
    let tallestHeight = window.innerHeight;

    const handleViewportChange = () => {
      const visualHeight = window.visualViewport.height;
      const offsetTop = window.visualViewport.offsetTop;
      if (window.innerHeight > tallestHeight) tallestHeight = window.innerHeight;
      const keyboardOpen = tallestHeight - visualHeight > 120;

      // With interactive-widget=resizes-content the layout viewport itself shrinks for the keyboard,
      // which is the reliable number. Browsers that keep the layout viewport and only shrink the
      // visual viewport still get the visual height.
      const layoutHeight = document.documentElement.clientHeight;
      const layoutShrank = tallestHeight - layoutHeight > 120;
      const height = layoutShrank ? Math.min(layoutHeight, tallestHeight) : visualHeight;

      document.documentElement.style.setProperty('--visual-height', `${height}px`);
      document.documentElement.style.setProperty('--visual-top', `${offsetTop}px`);
      document.documentElement.dataset.keyboard = keyboardOpen ? 'open' : 'closed';
      // While the keyboard is up its top edge is the bottom of the screen, so the gesture-bar safe
      // area must not be reserved (that is what left a strip between the composer and the keyboard).
      if (keyboardOpen) {
        document.documentElement.style.setProperty('--soft-safe-bottom', '0px');
      } else {
        document.documentElement.style.removeProperty('--soft-safe-bottom');
      }

      // Prevent automatic browser scroll adjustment
      window.scrollTo(0, 0);
      document.body.scrollTop = 0;

      // Snap to bottom instantly to avoid smooth scroll animations fighting the viewport resize.
      // Only when there are messages: with the empty-state card there is nothing to snap to, and
      // scrolling would push the card's top edge out of view.
      if (document.querySelector('.message-row')) {
        messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });

        // Secondary snap in next tick to ensure layout has fully settled
        setTimeout(() => {
          messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
        }, 30);
      }

    };

    const handleOrientationChange = () => {
      tallestHeight = window.innerHeight;
    };

    window.visualViewport.addEventListener('resize', handleViewportChange);
    window.visualViewport.addEventListener('scroll', handleViewportChange);
    window.addEventListener('orientationchange', handleOrientationChange);

    // Initial run
    handleViewportChange();

    return () => {
      window.visualViewport.removeEventListener('resize', handleViewportChange);
      window.visualViewport.removeEventListener('scroll', handleViewportChange);
      window.removeEventListener('orientationchange', handleOrientationChange);
      document.documentElement.removeAttribute('data-keyboard');
      document.documentElement.style.removeProperty('--soft-safe-bottom');
    };
  }, []);

  // Handle session recovery and redirects
  useEffect(() => {
    // A cold open (a tapped notification can land here) has no sessionStorage: put this
    // device's identity for the room back so the person is restored, not duplicated.
    restoreRoomSession(roomId);

    const cachedRoomId = sessionStorage.getItem('vanta_room_id');
    const cachedRoomUserId = sessionStorage.getItem('vanta_room_user_id');
    const cachedDisplayName = sessionStorage.getItem('vanta_display_name');
    const cachedHostAccessToken = sessionStorage.getItem('vanta_host_access_token');

    if (!currentRoom) {
      if (cachedRoomId === roomId && cachedDisplayName) {
        setRejoining(true);
        // Connect socket
        socketService.connect();

        joinRoom({
          roomId,
          displayName: cachedDisplayName,
          roomUserId: cachedRoomUserId,
          hostAccessToken: cachedHostAccessToken
        })
          .then((response) => {
            setRejoining(false);
            hasSynced.current = true;
            if (response && response.requiresPassword) {
              // A password room outlives its member record: finish on the password screen.
              navigate(`/join/${roomId}/password`, { state: { displayName: cachedDisplayName } });
              return;
            }
            if (response && response.voiceParticipants) {
              setVoiceParticipants(response.voiceParticipants);
            }
          })
          .catch((err) => {
            console.error('[Room] Rejoin failed:', err);
            clearRoom();
            navigate(`/join/${roomId}`);
          });
      } else {
        // No session exists, redirect to home page join modal
        navigate(`/join/${roomId}`);
      }
    } else if (currentRoom !== roomId) {
      // Room mismatch
      navigate('/');
    } else if (!hasSynced.current) {
      // Sync local room state with the server if we already entered/created the room context
      // but haven't fetched the latest participants/messages since component mount.
      joinRoom({
        roomId,
        displayName: cachedDisplayName || displayName,
        roomUserId: cachedRoomUserId || roomUserId,
        hostAccessToken: cachedHostAccessToken
      })
        .then((response) => {
          hasSynced.current = true;
          if (response && response.voiceParticipants) {
            setVoiceParticipants(response.voiceParticipants);
          }
        })
        .catch((err) => {
          console.error('[Room] Sync failed:', err);
          clearRoom();
          navigate(`/join/${roomId}`);
        });
    }
  }, [currentRoom, roomId, joinRoom, navigate, displayName, roomUserId]);

  const handleLeaveRoom = () => {
    showConfirm({
      title: 'Leave Room?',
      message: 'You will disconnect from this conversation.',
      confirmLabel: 'Leave Room',
      cancelLabel: 'Cancel'
    }).then(confirmed => {
      if (confirmed) {
        leaveVoiceCall();
        leaveRoom();
        navigate('/');
      }
    });
  };

  const handleTerminateRoom = () => {
    showConfirm({
      title: 'Terminate Room?',
      message: 'Are you sure you want to terminate the room? All participants will be disconnected.',
      confirmLabel: 'Terminate',
      cancelLabel: 'Cancel'
    }).then(confirmed => {
      if (confirmed) {
        terminateRoom();
      }
    });
  };

  const handleCopyInvite = () => {
    const link = e2ee.inviteUrl(getAppUrl(), roomId);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(link)
        .then(() => showToast('Invite link copied', 'success'))
        .catch(() => showToast('Could not copy the link', 'error'));
    } else {
      showToast(link, 'success');
    }
  };

  const handleReact = useCallback((messageId, emoji) => {
    if (!currentRoom || !messageId || !emoji) return;
    socketService.emit(SOCKET_EVENTS.MESSAGE_REACTION, {
      roomId: currentRoom,
      messageId,
      emoji
    });
  }, [currentRoom]);

  const handleRemoveUser = (targetRoomUserId, displayName) => {
    const hostAccessToken = sessionStorage.getItem('vanta_host_access_token');
    socketService.emit(SOCKET_EVENTS.KICK_USER, {
      roomId,
      targetRoomUserId,
      hostAccessToken
    }, (response) => {
      if (response && response.error) {
        showToast(`Failed to remove user: ${response.error}`, 'error');
      } else {
        showToast(`User ${displayName || ''} removed`, 'success');
        setActiveModal(null);
      }
    });
  };

  const activeTyping = (typingUsers || []).filter(name => name !== displayName);
  const activeRecording = (recordingUsers || []).filter(name => name !== displayName);
  const hasActivity = activeTyping.length > 0 || activeRecording.length > 0;

  const formatActivityList = (users) => {
    if (users.length === 0) return '';
    if (users.length <= 2) {
      return users.join(', ');
    }
    return `${users.slice(0, 2).join(', ')} +${users.length - 2}`;
  };

  const roomLocked = Boolean(roomSettings?.e2ee) && !keyReady;
  // A password room can be reopened by typing its password again; a password-less room only
  // through its invite link, which is the only place its key lives.
  const lockedNeedsPassword = roomLocked && Boolean(roomSettings?.hasPassword);
  const typingText = formatActivityList(activeTyping);
  const recordingText = formatActivityList(activeRecording);

  if (rejoining) {
    return (
      <div className="room-container" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', flexDirection: 'column', gap: '20px' }}>
        <div className="spinner"></div>
        <p style={{ color: 'var(--vanta-text-secondary)', fontSize: '14px', fontWeight: '500' }}>Restoring Vanta Session...</p>
      </div>
    );
  }

  return (
    <div className="room-container soft">
      <div className="room-content-wrapper">
        <div className="soft-main">
        <RoomHeader
          roomId={roomId || ''}
          totalUsers={totalUsers}
          maxUsers={roomSettings?.maxUsers}
          roomName={roomSettings?.roomName}
          isHost={isHost}
          onShowParticipants={() => setActiveModal('participants')}
          onShowDetails={() => setActiveModal('details')}
          onShowManageUsers={() => setActiveModal('manage')}
          onTerminate={handleTerminateRoom}
          onLeaveRoom={handleLeaveRoom}
          isInVoiceCall={isInVoiceCall}
          isJoiningVoiceCall={isJoiningVoiceCall}
          isVoiceMuted={isVoiceMuted}
          isListenerOnly={isListenerOnly}
          voiceParticipants={voiceParticipants}
          maxVoiceParticipants={MAX_VOICE_PARTICIPANTS}
          onJoinCall={() => joinVoiceCall()}
          onLeaveCall={() => leaveVoiceCall()}
          onToggleMute={toggleVoiceMute}
          onToggleListenerOnly={toggleListenerOnly}
        />

        {showNotifPrompt && (
          <NotificationPrompt
            permission={notifPermission}
            onEnable={handleEnableNotifications}
            onDismiss={handleDismissNotifPrompt}
          />
        )}

        <ChatArea
          messages={messages}
          currentUserId={roomUserId || ''}
          isRoomDeleted={roomDeleted}
          isLocked={roomLocked}
          lockedNeedsPassword={lockedNeedsPassword}
          knockStatus={knockState.status}
          knockFingerprint={knockState.fingerprint}
          onAskToJoin={requestRoomAccess}
          knockRequests={knockRequests}
          onAllowKnock={allowKnock}
          onDenyKnock={denyKnock}
          onUnlock={() => navigate(`/join/${roomId}/password`, {
            state: {
              displayName: sessionStorage.getItem('vanta_display_name') || '',
              // The room already knows the public salt; carry it so the passcode opens the
              // same key this room was created with.
              keySalt: roomSettings?.keySalt || null
            }
          })}
          messagesEndRef={messagesEndRef}
          roomId={roomId || ''}
          onReply={setReplyingTo}
          onReact={handleReact}
        />

        {hasActivity && (
          <div className="vanta-activity-bar">
            {activeTyping.length > 0 && (
              <div className="activity-item typing">
                <div className="typing-dots-animation">
                  <span className="dot"></span>
                  <span className="dot"></span>
                  <span className="dot"></span>
                </div>
                <span className="activity-names">{typingText}</span>
              </div>
            )}
            
            {activeTyping.length > 0 && activeRecording.length > 0 && (
              <span className="activity-divider">•</span>
            )}

            {activeRecording.length > 0 && (
              <div className="activity-item recording">
                <svg className="mic-pulse-icon" xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                  <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                  <line x1="12" y1="19" x2="12" y2="22" />
                  <line x1="8" y1="22" x2="16" y2="22" />
                </svg>
                <span className="activity-names">{recordingText}</span>
              </div>
            )}
          </div>
        )}

        <MessageInput
          onSendMessage={async (content) => {
            // Encrypted in this browser before it leaves: the server only ever sees the envelope.
            const payload = (await e2ee.encryptText(currentRoom, content)) || content;
            socketService.sendMessage({
              roomId: currentRoom,
              senderDisplayName: displayName,
              content: payload,
              replyTo: replyingTo?.messageId || null
            });
            setReplyingTo(null);
          }}
          onSendVoiceMessage={(mediaUrl, duration) => {
            socketService.emit('message-send', {
              roomId: currentRoom,
              senderDisplayName: displayName,
              content: '[Voice Message]',
              type: 'voice',
              mediaUrl,
              duration,
              replyTo: replyingTo?.messageId || null
            });
            setReplyingTo(null);
          }}
          onSendImageMessage={(mediaUrl) => {
            socketService.emit('message-send', {
              roomId: currentRoom,
              senderDisplayName: displayName,
              content: '[Photo]',
              type: 'image',
              mediaUrl,
              replyTo: replyingTo?.messageId || null
            });
            setReplyingTo(null);
          }}
          onTypingStart={() => socketService.typingStart({ roomId: currentRoom, displayName })}
          onTypingStop={() => socketService.typingStop({ roomId: currentRoom, displayName })}
          onRecordingStart={() => socketService.recordingStart({ roomId: currentRoom, displayName })}
          onRecordingStop={() => socketService.recordingStop({ roomId: currentRoom, displayName })}
          disabled={roomDeleted || roomLocked}
          maxEncryptedBytes={e2ee.maxPlaintextBytes(roomSettings?.contentLimit || 2000)}
          disabledPlaceholder={roomLocked
            ? (lockedNeedsPassword ? 'Enter the room password to read this room' : 'Waiting for someone to let you in')
            : 'Room deleted...'}
          roomId={currentRoom || ''}
          replyingTo={replyingTo}
          onCancelReply={() => setReplyingTo(null)}
        />

        {activeModal === 'participants' && (
          <ParticipantList
            participants={participants}
            voiceParticipants={voiceParticipants}
            maxUsers={roomSettings?.maxUsers}
            onClose={() => setActiveModal(null)}
          />
        )}

        {activeModal === 'details' && (
          <RoomDetailsModal
            roomId={roomId}
            settings={roomSettings}
            participants={participants}
            onClose={() => setActiveModal(null)}
          />
        )}

        {activeModal === 'manage' && (
          <ManageUsersModal
            participants={participants}
            currentUserId={roomUserId || ''}
            onRemoveUser={handleRemoveUser}
            onClose={() => setActiveModal(null)}
          />
        )}
        </div>

        <RoomSidebar
          roomId={roomId || ''}
          settings={roomSettings}
          participants={participants}
          roomUserId={roomUserId || ''}
          isHost={isHost}
          totalUsers={totalUsers}
          onCopyInvite={handleCopyInvite}
          onShowManageUsers={() => setActiveModal('manage')}
          onShowDetails={() => setActiveModal('details')}
          onTerminate={handleTerminateRoom}
        />
      </div>

      {/* Hidden audio elements for remote voice call streams */}
      <div className="voice-call-audio" aria-hidden="true" style={{ display: 'none' }}>
        {remoteVoiceStreams.map(({ roomUserId, stream }) => (
          <audio
            key={roomUserId}
            ref={(node) => {
              if (node && node.srcObject !== stream) {
                node.srcObject = stream;
              }
            }}
            autoPlay
          />
        ))}
      </div>
    </div>
  );
}
