/**
 * Default room settings (in minutes, converted to milliseconds internally)
 */
export const DEFAULT_ROOM_SETTINGS = {
  roomLifespanMinutes: 30,
  autoDeleteMinutes: 1,
  maxUsers: 15
};

// Host-selectable values at room creation (all free)
export const ALLOWED_LIFESPAN_MINUTES = [15, 30, 60, 120, 240, 720];
export const ALLOWED_AUTO_DELETE_MINUTES = [0, 1, 5, 15]; // 0 = off (kept until room ends)

// Abuse caps (approved by owner)
export const ROOM_LIMITS = {
  maxMembers: 100,
  maxMessagesPerRoom: 500,
  maxRoomStorageBytes: 100 * 1024 * 1024, // 100 MB of photos/voice per room
  passwordMaxFailures: 10,                // wrong tries per room...
  passwordFailureWindowMs: 10 * 60 * 1000, // ...within this window
  passwordLockoutMs: 5 * 60 * 1000,       // locks new password joins for this long
  maxEncryptedContentChars: 12000         // an encrypted envelope is longer than its text
};

/**
 * Room lifecycle timings (in milliseconds)
 */
export const ROOM_LIFECYCLE = {
  // Delete room if nobody joins within 5 minutes
  emptyRoomTimeoutMs: 5 * 60 * 1000,

  // Delete room if only 1 user remains for 3 continuous minutes
  singleUserTimeoutMs: 3 * 60 * 1000,

  // Grace period before room termination after host termination message
  hostTerminationGraceMs: 30 * 1000
};

/**
 * Socket events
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
  MESSAGE_REACTION: 'message-reaction',
  MESSAGE_REACTION_UPDATE: 'message-reaction-update',
  MESSAGE_SEEN_UPDATE: 'message-seen-update',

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

  // Host handover
  HOST_CHANGED: 'host-changed',

  // Reconnection
  RECONNECT_ROOM: 'reconnect-room',

  // End-to-end encryption key handoff for password-less rooms
  E2EE_KNOCK: 'e2ee-knock',
  E2EE_KNOCK_SENT: 'e2ee-knock-sent',
  E2EE_KNOCK_RECEIVED: 'e2ee-knock-received',
  E2EE_KNOCK_RESOLVED: 'e2ee-knock-resolved',
  E2EE_ALLOW: 'e2ee-allow',
  E2EE_DENY: 'e2ee-deny',
  E2EE_KEY: 'e2ee-key',
  E2EE_KEY_DENIED: 'e2ee-key-denied',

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
  VOICE_CALL_USER_LEFT: 'voice-call-user-left'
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
