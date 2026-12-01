self.addEventListener('notificationclick', event => {
  event.notification.close()
  const task = event.notification.data?.task
  const page = task ? `/?task=${encodeURIComponent(task)}#tasks` : '/'
  event.waitUntil(self.clients.openWindow(page))
})
