const BASE_URL = import.meta.env.VITE_API_URL || import.meta.env.VITE_SOCKET_URL || window.location.origin;

const urlBase64ToUint8Array = (base64String) => {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
};

export const isPushSupported = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/**
 * Ask for notification permission and subscribe this device to the room's
 * push notifications. Best-effort: any failure just skips push silently.
 */
export const setupRoomPush = async (roomId) => {
  try {
    if (!isPushSupported() || !roomId) return false;

    const roomUserId = sessionStorage.getItem('vanta_room_user_id');
    if (!roomUserId) return false;

    const cleanBaseUrl = BASE_URL.replace(/\/+$/, '');
    const keyRes = await fetch(`${cleanBaseUrl}/api/push/public-key`);
    const keyData = await keyRes.json();
    if (!keyData.enabled || !keyData.publicKey) return false;

    await navigator.serviceWorker.register('/sw.js');
    const registration = await navigator.serviceWorker.ready;

    let permission = Notification.permission;
    if (permission === 'default') {
      permission = await Notification.requestPermission();
    }
    if (permission !== 'granted') return false;

    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(keyData.publicKey)
    });

    const res = await fetch(`${cleanBaseUrl}/api/rooms/${roomId}/push-subscription`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-room-user-id': roomUserId
      },
      body: JSON.stringify({ subscription })
    });

    return res.ok;
  } catch (err) {
    console.error('[Push] Setup failed:', err);
    return false;
  }
};
