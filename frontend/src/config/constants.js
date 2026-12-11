/**
 * Socket.IO Events
 */
export const SOCKET_EVENTS = {
  // Room events
  CREATE_ROOM: 'create-room',
  ROOM_CREATED: 'room-created',
  JOIN_ROOM: 'join-room',
  ROOM_JOINED: 'room-joined',
  ROOM_FULL: 'room-full',
  ROOM_NOT_FOUND: 'room-not-found',
  ROOM_EXPIRED: 'room-expired',
  LEAVE_ROOM: 'leave-room',
  USER_JOINED: 'user-joined',
  USER_LEFT: 'user-left',
  ROOM_USERS_UPDATED: 'room-users-updated',

  // Password verification
  VERIFY_PASSWORD: 'verify-password',
  PASSWORD_VERIFIED: 'password-verified',
  PASSWORD_INVALID: 'password-invalid',

  // Messages
  MESSAGE_SEND: 'message-send',
  MESSAGE_RECEIVED: 'message-received',
  MESSAGE_DELETED: 'message-deleted',
  MESSAGE_SEEN: 'message-seen',
  MESSAGE_SEEN_UPDATE: 'message-seen-update',
  MESSAGE_REACTION: 'message-reaction',
  MESSAGE_REACTION_UPDATE: 'message-reaction-update',

  // Typing indicators
  TYPING_START: 'typing-start',
  TYPING_STOP: 'typing-stop',
  RECORDING_START: 'recording-start',
  RECORDING_STOP: 'recording-stop',

  // Room termination
  TERMINATE_ROOM: 'terminate-room',
  ROOM_TERMINATION_WARNING: 'room-termination-warning',
  ROOM_TERMINATED: 'room-terminated',
  ROOM_DELETED: 'room-deleted',

  // Participants
  GET_PARTICIPANTS: 'get-participants',
  PARTICIPANTS: 'participants',

  // Host Moderation / Kick
  KICK_USER: 'kick-user',
  KICKED_FROM_ROOM: 'kicked-from-room',

  // Reconnection
  RECONNECT_ROOM: 'reconnect-room',

  // WebRTC Signaling
  WEBRTC_OFFER: 'webrtc-offer',
  WEBRTC_ANSWER: 'webrtc-answer',
  WEBRTC_ICE_CANDIDATE: 'webrtc-ice-candidate',
  WEBRTC_INIT: 'webrtc-init',

  // Voice call roster
  VOICE_CALL_JOIN: 'voice-call-join',
  VOICE_CALL_LEAVE: 'voice-call-leave',
  VOICE_CALL_USERS: 'voice-call-users',
  VOICE_CALL_USER_JOINED: 'voice-call-user-joined',
  VOICE_CALL_USER_LEFT: 'voice-call-user-left',

  // Video call roster (media runs through LiveKit; these events only track who joined)
  VIDEO_CALL_JOIN: 'video-call-join',
  VIDEO_CALL_LEAVE: 'video-call-leave',
  VIDEO_CALL_USERS: 'video-call-users',
  VIDEO_CALL_USER_JOINED: 'video-call-user-joined',
  VIDEO_CALL_USER_LEFT: 'video-call-user-left'
};

/**
 * System message types
 */
export const SYSTEM_MESSAGE_TYPES = {
  USER_JOINED: 'user-joined',
  USER_LEFT: 'user-left',
  ROOM_TERMINATION_WARNING: 'room-termination-warning',
  ROOM_TERMINATED: 'room-terminated'
};

/**
 * Dynamically determine the application's base URL at runtime.
 * Handles subpath deployment (e.g., GitHub Pages /vanta) and root-level deployments (Vercel, Local).
 */
export const getAppUrl = () => {
  const origin = window.location.origin;
  if (window.location.pathname.startsWith('/vanta')) {
    return `${origin}/vanta`;
  }
  return origin;
};
