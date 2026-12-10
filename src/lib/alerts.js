// 휴대폰·PC 알림(브라우저 알림). 유료 푸시 서버 없이, 앱이 열려 있거나 뒤에 켜져 있을 때 보여 줘요.
export const alertSupported = () => typeof window !== 'undefined' && 'Notification' in window;
export const alertPermission = () => (alertSupported() ? Notification.permission : 'unsupported');

export async function askAlertPermission() {
  if (!alertSupported()) return 'unsupported';
  try { return await Notification.requestPermission(); } catch { return Notification.permission; }
}

export async function showSystemAlert({ title, body, tag, url }) {
  if (alertPermission() !== 'granted') return false;
  const opts = { body, tag, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', data: { url } };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) { await reg.showNotification(title, opts); return true; }
  } catch { /* 아래 방법으로 */ }
  try {
    const n = new Notification(title, opts);
    n.onclick = () => { window.focus(); window.dispatchEvent(new CustomEvent('woorijip:open', { detail: url })); n.close(); };
    return true;
  } catch { return false; }
}
