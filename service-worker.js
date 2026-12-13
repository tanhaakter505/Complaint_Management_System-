/* ResolveDesk service worker: displays incoming Web Push notifications. */
self.addEventListener('push', event => {
  let data = { title: 'ResolveDesk', body: 'You have a new workspace update.', url: 'dashboard.html' };
  try { if (event.data) data = { ...data, ...event.data.json() }; } catch (_) {}
  event.waitUntil(self.registration.showNotification(data.title, {
    body: data.body,
    icon: new URL('assets/resolvedesk-logo-icon.png', self.registration.scope).href,
    badge: new URL('assets/resolvedesk-logo-icon.png', self.registration.scope).href,
    data: { url: data.url || 'dashboard.html' }
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || 'dashboard.html', self.registration.scope).href;
  event.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const client of list) if (client.url === target && 'focus' in client) return client.focus();
    return clients.openWindow ? clients.openWindow(target) : undefined;
  }));
});
