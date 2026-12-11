// Browser notifications for Vanta.
// Two layers: an in-tab notification while the app is open (this file) and real Web Push through
// the service worker (pushService.js) for when the tab is closed.

export const notificationsSupported = () =>
  typeof window !== 'undefined' && 'Notification' in window;

export const notificationPermission = () => {
  if (!notificationsSupported()) return 'unsupported';
  return Notification.permission; // 'default' | 'granted' | 'denied'
};

// Only ever call this from a user gesture: Chrome shows the prompt once and a denial is sticky.
export const requestNotificationPermission = async () => {
  if (!notificationsSupported()) return 'unsupported';
  if (Notification.permission !== 'default') return Notification.permission;
  try {
    return await Notification.requestPermission();
  } catch (err) {
    return Notification.permission;
  }
};

const getRegistration = async () => {
  if (!('serviceWorker' in navigator)) return null;
  try {
    const registration = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    return registration;
  } catch (err) {
    return null;
  }
};

/**
 * Show a notification for a message that arrived while the tab was in the background.
 * Android Chrome only allows notifications through the service worker registration, desktop
 * accepts the Notification constructor, so try the registration first and fall back.
 */
export const showMessageNotification = async ({ title, body, url, tag = 'vanta-room-message' }) => {
  if (notificationPermission() !== 'granted') return false;

  const options = {
    body,
    tag,
    icon: '/manifest-icon-192.png',
    badge: '/manifest-icon-192.png',
    data: { url: url || '/' }
  };

  const registration = await getRegistration();
  if (registration && typeof registration.showNotification === 'function') {
    try {
      await registration.showNotification(title, { ...options, renotify: true });
      return true;
    } catch (err) {
      // fall through to the constructor
    }
  }

  try {
    const notification = new Notification(title, options);
    notification.onclick = () => {
      window.focus();
      notification.close();
    };
    setTimeout(() => notification.close(), 8000);
    return true;
  } catch (err) {
    return false;
  }
};
