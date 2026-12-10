// 서비스 워커에 붙는 작은 코드: 알림을 누르면 앱을 열고 그 일정으로 가요.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const client = list.find((c) => new URL(c.url).origin === self.location.origin);
    if (client) { await client.focus(); client.postMessage({ type: 'woorijip:open', url }); return; }
    await self.clients.openWindow(url);
  })());
});
