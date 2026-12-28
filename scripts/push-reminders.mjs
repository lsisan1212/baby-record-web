// Web Push 提早提醒（GitHub Actions 每 5 分鐘運行）。
// Secret: FIREBASE_SERVICE_ACCOUNT（服務帳戶 JSON 全文）。
// 餵奶（按奶量比例計時）/泵奶到期前 leadMin 分鐘，向家庭所有已登記裝置
// 發送 FCM 高優先級推播；同一到期只發一次（Firestore sentReminders 去重），
// 已過期不補發；失效 token 自動刪除。
import admin from 'firebase-admin';
import { nextFeed, nextPump } from '../logic.js';

const SA = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!SA) { console.log('缺少 FIREBASE_SERVICE_ACCOUNT secret，略過。'); process.exit(0); }

admin.initializeApp({ credential: admin.credential.cert(JSON.parse(SA)) });
const db = admin.firestore();
const fmt = ts => new Date(ts).toLocaleTimeString('zh-Hant', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Macau' });

const families = await db.collection('families').get();
for (const famDoc of families.docs) {
  const fam = famDoc.data();
  const push = fam.settings?.push;
  if (!push?.enabled) continue;
  const leadMin = push.leadMin || 15;
  const leadMs = leadMin * 6e4;
  const now = Date.now();
  const [babies, records, devices] = await Promise.all([
    famDoc.ref.collection('babies').get(),
    famDoc.ref.collection('records').get(),
    famDoc.ref.collection('devices').get(),
  ]);
  if (devices.empty) continue;
  const recs = records.docs.map(d => d.data());
  const events = [];
  for (const b of babies.docs) {
    const baby = b.data();
    const nf = nextFeed(recs.filter(r => r.babyId === b.id), baby.settings || {});
    if (nf) events.push({ key: `feed-${b.id}-${nf.dueAt}`, dueAt: nf.dueAt, title: '🍼 餵奶提醒', body: `${baby.name} ${leadMin} 分鐘後餵奶（${fmt(nf.dueAt)}）` });
  }
  const np = nextPump(recs, fam.settings?.pumpIntervalMin || 240);
  if (np) events.push({ key: `pump-${np.dueAt}`, dueAt: np.dueAt, title: '🤱 泵奶提醒', body: `媽媽 ${leadMin} 分鐘後泵奶（${fmt(np.dueAt)}）` });

  for (const ev of events) {
    if (now < ev.dueAt - leadMs || now >= ev.dueAt) continue; // 只在提前窗口內發送
    const sentRef = famDoc.ref.collection('sentReminders').doc(ev.key);
    if ((await sentRef.get()).exists) continue;               // 去重
    const data = { title: ev.title, body: ev.body, tag: ev.key, dueAt: String(ev.dueAt) };
    // Android/桌面：data-only，由 service worker 顯示（震動/常駐/按鈕）。
    // iOS：必須含 notification payload 才會顯示。
    const groups = { dataOnly: [], withNotification: [] };
    for (const d of devices.docs) {
      const dev = d.data();
      if (!dev.token || dev.enabled === false) continue;
      (dev.platform === 'ios' ? groups.withNotification : groups.dataOnly).push({ ref: d.ref, token: dev.token });
    }
    let sent = 0;
    for (const [kind, list] of Object.entries(groups)) {
      if (!list.length) continue;
      const res = await admin.messaging().sendEachForMulticast({
        tokens: list.map(x => x.token),
        data,
        ...(kind === 'withNotification' ? { notification: { title: ev.title, body: ev.body } } : {}),
        webpush: { headers: { Urgency: 'high', TTL: String(Math.max(60, Math.round((ev.dueAt - now) / 1000))) } },
      });
      sent += res.successCount;
      // 清除失效 token（裝置解除安裝/權限撤銷等）
      await Promise.all(res.responses.map((r, i) => {
        const code = r.error?.code || '';
        return (!r.success && (code.includes('registration-token-not-registered') || code.includes('invalid-registration-token') || code.includes('invalid-argument')))
          ? list[i].ref.delete() : null;
      }));
      res.responses.forEach((r, i) => { if (!r.success) console.log('push failed', ev.key, r.error?.code); });
    }
    await sentRef.set({ at: now, sent });
    console.log('sent', ev.key, 'devices:', sent);
  }
}
console.log('done');
