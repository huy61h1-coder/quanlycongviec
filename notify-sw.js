self.addEventListener('notificationclick', event => {
  event.notification.close()
  const task = event.notification.data?.task
  const page = new URL(self.registration.scope)
  if (task) {
    page.searchParams.set('task',task)
    page.hash = 'tasks'
  }
  event.waitUntil(self.clients.openWindow(page.href))
})
