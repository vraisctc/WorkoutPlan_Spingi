// Loaded by the service worker (vite.config.ts -> workbox.importScripts).
// Shows the timer alerts that api/push.ts sends, and opens the app when one is tapped.
self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { title: event.data ? event.data.text() : '' }
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'SPINGI', {
      body: data.body || '',
      tag: 'spingi-timer', // a new alert replaces the last one
      renotify: true,
      icon: '/icons/pwa-192x192.png',
      badge: '/icons/pwa-192x192.png',
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => 'focus' in c)
      return open ? open.focus() : self.clients.openWindow('/')
    }),
  )
})
