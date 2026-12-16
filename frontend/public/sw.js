/* Vanta push service worker.
   Notification text stays generic: no message content ever travels in a push. */
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = {};
  }
  const title = data.title || 'Vanta';
  const body = data.body || 'New message in your room';
  const url = data.url || '/';
  event.waitUntil((async () => {
    const clientList = await clients.matchAll({ type: 'window', includeUncontrolled: true });

    // Let any open tab know a push landed (used to keep the unread state honest)
    clientList.forEach((client) => {
      try {
        client.postMessage({ type: 'vanta-push', title, url });
      } catch (e) {
        // ignore
      }
    });

    const someoneIsWatching = clientList.some((client) => client.visibilityState === 'visible');
    if (someoneIsWatching) return;

    await self.registration.showNotification(title, {
      body,
      data: { url },
      icon: '/manifest-icon-192.png',
      badge: '/manifest-icon-192.png',
      tag: 'vanta-room-message',
      renotify: true
    });
  })());
});

// A tap on the notification must not reload the app. Reloading throws away the room
// session the tab already has (socket, member id) and lands on the join form, which is
// why a tap used to mean rejoining. So: focus the tab the person already has and let the
// app route itself; only open a window when there is no Vanta tab at all.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const url = data.url || '/';
  const pathRoom = /\/(?:room|join)\/([A-Za-z0-9_-]+)/.exec(url);
  const roomId = data.roomId || (pathRoom ? pathRoom[1] : null);

  event.waitUntil((async () => {
    const clientList = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    const ours = clientList.filter((client) => client.url.startsWith(self.location.origin));

    if (ours.length > 0) {
      const target = ours.find((client) => client.url.includes('/room/')) || ours[0];
      const focused = await target.focus();
      const client = focused || target;
      client.postMessage({ type: 'vanta-open-room', roomId, url });
      return;
    }

    return clients.openWindow(url);
  })());
});
