// Web Push: the room's messages arrive with the tab closed.
// Subscribing never asks for permission on its own - the caller does that from a user gesture
// (see notificationService.requestNotificationPermission).
import { notificationPermission } from './notificationService';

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

const getRegistration = async () => {
  await navigator.serviceWorker.register('/sw.js');
  return navigator.serviceWorker.ready;
};

/**
 * Subscribe this device to the room's push notifications. Needs notification permission to be
 * granted already; returns false (and does nothing) otherwise.
 */
export const subscribeRoomPush = async (roomId) => {
  try {
    if (!isPushSupported() || !roomId) return false;
    if (notificationPermission() !== 'granted') return false;

    const roomUserId = sessionStorage.getItem('vanta_room_user_id');
    if (!roomUserId) return false;

    const cleanBaseUrl = BASE_URL.replace(/\/+$/, '');
    const keyRes = await fetch(`${cleanBaseUrl}/api/push/public-key`);
    const keyData = await keyRes.json();
    if (!keyData.enabled || !keyData.publicKey) return false;

    const registration = await getRegistration();
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyData.publicKey)
      });
    }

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
    return false;
  }
};

/** Drop the subscription when the person turns notifications off. */
export const unsubscribeRoomPush = async (roomId) => {
  try {
    if (!isPushSupported()) return false;
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) return true;

    const cleanBaseUrl = BASE_URL.replace(/\/+$/, '');
    const roomUserId = sessionStorage.getItem('vanta_room_user_id');
    if (roomId && roomUserId) {
      try {
        await fetch(`${cleanBaseUrl}/api/rooms/${roomId}/push-subscription`, {
          method: 'DELETE',
          headers: { 'x-room-user-id': roomUserId }
        });
      } catch (err) {
        // best effort: the server drops dead subscriptions when a push fails
      }
    }
    await subscription.unsubscribe();
    return true;
  } catch (err) {
    return false;
  }
};
