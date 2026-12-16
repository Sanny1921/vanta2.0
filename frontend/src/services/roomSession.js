// The member identity this device used in a room, kept outside the tab so a notification
// tap (which can open a fresh window with empty sessionStorage) comes back as the same
// member instead of creating a second one. sessionStorage stays the live source of truth;
// this is only the fallback for a tab that has none.
const STORE_KEY = 'vanta_room_sessions';
const MAX_ROOMS = 5;
const MAX_AGE_MS = 12 * 60 * 60 * 1000; // longest room lifespan

const readStore = () => {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const writeStore = (store) => {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {
    // Storage blocked or full: the room falls back to sessionStorage only.
  }
};

const key = (roomId) => String(roomId || '').toUpperCase();

export const rememberRoomSession = (roomId, { roomUserId, displayName } = {}) => {
  if (!roomId || !roomUserId || !displayName) return;
  const store = readStore();
  store[key(roomId)] = { roomUserId, displayName, savedAt: Date.now() };
  const recent = Object.entries(store)
    .sort((a, b) => (b[1].savedAt || 0) - (a[1].savedAt || 0))
    .slice(0, MAX_ROOMS);
  writeStore(Object.fromEntries(recent));
};

export const recallRoomSession = (roomId) => {
  if (!roomId) return null;
  const entry = readStore()[key(roomId)];
  if (!entry || !entry.roomUserId || !entry.displayName) return null;
  if (Date.now() - (entry.savedAt || 0) > MAX_AGE_MS) return null;
  return entry;
};

export const forgetRoomSession = (roomId) => {
  if (!roomId) return;
  const store = readStore();
  if (!store[key(roomId)]) return;
  delete store[key(roomId)];
  writeStore(store);
};

/**
 * Put the remembered identity for this room back into sessionStorage, so the room page can
 * restore the member through its normal join-room path. Returns the identity, or null when
 * there is nothing to restore or this tab already holds a session.
 */
export const restoreRoomSession = (roomId) => {
  const remembered = recallRoomSession(roomId);
  if (!remembered) return null;
  if (sessionStorage.getItem('vanta_room_user_id')) return null;
  sessionStorage.setItem('vanta_room_id', key(roomId));
  sessionStorage.setItem('vanta_room_user_id', remembered.roomUserId);
  sessionStorage.setItem('vanta_display_name', remembered.displayName);
  return remembered;
};
