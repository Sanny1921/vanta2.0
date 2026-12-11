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

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if (client.url.startsWith(self.location.origin)) {
          client.focus();
          client.navigate(url);
          return;
        }
      }
      return clients.openWindow(url);
    })
  );
});
