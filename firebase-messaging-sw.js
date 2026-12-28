// Firebase Cloud Messaging service worker（背景推播）。
// 必須放在網站根目錄（GitHub Pages 專案路徑 /baby-record-web/ 之下），
// scope 會自動限定在該路徑，不會影響同網域其他專案。
// TODO: 下面的 config 必須與 firebase-config.js 填寫的同一專案設定一致。
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: 'AIzaSyB355Ky5opZZqlFes1zvsVPTDh_iHg0B5U',
  authDomain: 'baby-record-9a8db.firebaseapp.com',
  projectId: 'baby-record-9a8db',
  storageBucket: 'baby-record-9a8db.firebasestorage.app',
  messagingSenderId: '764540633571',
  appId: '1:764540633571:web:19fb5423df49d426dd60d6',
});

const messaging = firebase.messaging();

// data-only 訊息（Android/桌面）：由這裡顯示，可震動、常駐、附按鈕。
// 含 notification payload 的訊息（iOS）由系統自動顯示，不會進到這裡，避免重複。
messaging.onBackgroundMessage(payload => {
  const d = payload.data || {};
  if (payload.notification) return;
  self.registration.showNotification(d.title || '🍼 BB 紀錄', {
    body: d.body || '',
    icon: 'icon.svg',
    badge: 'icon.svg',
    tag: d.tag || 'bb-reminder',
    renotify: true,
    requireInteraction: true,           // 不自動消失，等用戶處理
    vibrate: [300, 150, 300, 150, 600], // 震動模式（跟隨系統通知設定，靜音/勿擾時不會響）
    actions: [
      { action: 'record', title: '立即記錄' },
      { action: 'snooze', title: '延後 5 分鐘' },
    ],
    data: d,
  });
});

self.addEventListener('notificationclick', event => {
  const d = event.notification.data || {};
  event.notification.close();
  if (event.action === 'snooze') {
    // 盡力而為：service worker 可能被系統回收，延後提醒不保證送達。
    event.waitUntil(new Promise(resolve => setTimeout(() => {
      self.registration.showNotification(d.title || '🍼 BB 紀錄', {
        body: d.body || '', icon: 'icon.svg', tag: d.tag || 'bb-reminder',
        requireInteraction: true, vibrate: [300, 150, 300], data: d,
      }).then(resolve, resolve);
    }, 5 * 60 * 1000)));
    return;
  }
  // 開啟/聚焦 App（registration.scope 即 /baby-record-web/ 專案路徑）
  event.waitUntil((async () => {
    const url = self.registration.scope;
    const wins = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if (w.url.startsWith(url) && 'focus' in w) {
        w.postMessage({ type: 'bb-notification', action: event.action || 'open', data: d });
        return w.focus();
      }
    }
    return clients.openWindow(url);
  })());
});
