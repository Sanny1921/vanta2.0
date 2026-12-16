// The service worker asks an open tab to open a room instead of navigating it, so a
// notification tap never reloads the app and never drops the room session the tab holds.
const ROOM_IN_PATH = /\/(?:room|join)\/([A-Za-z0-9_-]+)/;

export const roomIdFromPath = (value) => {
  const match = ROOM_IN_PATH.exec(value || '');
  return match ? match[1].toUpperCase() : null;
};

/**
 * Call `onOpenRoom(roomId)` when a notification for a room is tapped in this tab.
 * Returns an unsubscribe function.
 */
export const subscribeNotificationRouting = (onOpenRoom) => {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return () => {};
  }

  const listener = (event) => {
    const data = event.data || {};
    if (data.type !== 'vanta-open-room') return;
    const fromUrl = roomIdFromPath(data.url);
    const fromData = data.roomId ? String(data.roomId).toUpperCase() : null;
    const roomId = fromData || fromUrl;
    if (roomId) onOpenRoom(roomId);
  };

  navigator.serviceWorker.addEventListener('message', listener);
  return () => navigator.serviceWorker.removeEventListener('message', listener);
};
