import { ageOf, nextFeed, feedLine, nextPump, suggested, perFeedPlan, tempFlag, formulaStage, diaperSize, clothingSize, splitDateTime, combineDateTime, nutrientRows } from './logic.js?v=14';
import { FORMULAS, NUTRIENTS } from './formulas.js?v=14';
import { firebaseConfig, vapidKey, isConfigured, isPushConfigured } from './firebase-config.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
const isToday = t => dayKey(t) === dayKey(Date.now());

const L = {
  zh: { home: '首頁', records: '紀錄', calc: '計算', supplies: '物資', nextFeed: '下次餵奶', nextPump: '媽媽下次泵奶', overdue: '已過時', in: '仲有', milk: '餵奶', pee: '尿尿', poop: '便便', sleep: '瞓覺', ad: 'AD', med: '藥物', pump: '泵奶', weight: '體重', temp: '體溫', settings: '設定', save: '儲存', cancel: '取消', del: '刪除', undo: '復原', today: '今日', demo: '本機示範模式：資料只存在此裝置。填寫 firebase-config.js 後可登入並與家人共用。', fever: '發燒', watch: '留意', girl: '女仔', boy: '男仔' },
  en: { home: 'Home', records: 'Records', calc: 'Calc', supplies: 'Supplies', nextFeed: 'Next feed', nextPump: "Mum's next pump", overdue: 'overdue', in: 'in', milk: 'Feed', pee: 'Pee', poop: 'Poop', sleep: 'Sleep', ad: 'AD', med: 'Medicine', pump: 'Pump', weight: 'Weight', temp: 'Temp', settings: 'Settings', save: 'Save', cancel: 'Cancel', del: 'Delete', undo: 'Undo', today: 'Today', demo: 'Local demo mode: data stays on this device. Fill in firebase-config.js to sign in and share with family.', fever: 'Fever', watch: 'Watch', girl: 'Girl', boy: 'Boy' },
};
const pref = JSON.parse(localStorage.getItem('bb-pref') || '{}');
const lang = () => pref.lang || 'zh';
const t = k => L[lang()][k] || k;
const savePref = () => localStorage.setItem('bb-pref', JSON.stringify(pref));
// 自訂日期時間控制：嚴格跟隨 pref.h12（原生 datetime-local 在部分 Android 不跟隨 lang）
function dtControl(ts) {
  const v = splitDateTime(ts, pref.h12), pad = n => String(n).padStart(2, '0');
  const opts = (from, to, sel) => Array.from({ length: to - from + 1 }, (_, i) => from + i)
    .map(n => `<option value="${n}" ${n === sel ? 'selected' : ''}>${pad(n)}</option>`).join('');
  const ap = pref.h12 ? `<select id="f-ampm" aria-label="AM/PM">${['AM', 'PM'].map(a =>
    `<option value="${a}" ${a === v.ampm ? 'selected' : ''}>${lang() === 'en' ? a : (a === 'AM' ? '上午' : '下午')}</option>`).join('')}</select>` : '';
  return `<div class="dtrow"><input id="f-date" type="date" lang="en-GB" value="${v.date}">${ap}<select id="f-hour" aria-label="hour">${opts(pref.h12 ? 1 : 0, pref.h12 ? 12 : 23, v.hour)}</select><span class="dtcolon">:</span><select id="f-min" aria-label="minute">${opts(0, 59, v.minute)}</select></div>`;
}
const dtValue = () => combineDateTime($('#f-date')?.value, $('#f-hour')?.value, $('#f-min')?.value, pref.h12 ? $('#f-ampm')?.value : null);

function fmtTime(ts) {
  const d = new Date(ts);
  if (pref.h12) { let h = d.getHours(); const ap = lang() === 'en' ? (h < 12 ? 'AM' : 'PM') : (h < 12 ? '上午' : '下午'); h = h % 12 || 12; return `${ap} ${h}:${String(d.getMinutes()).padStart(2, '0')}`; }
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
const fmtDur = min => { min = Math.round(Math.abs(min)); const h = Math.floor(min / 60), m = min % 60; return lang() === 'en' ? (h ? `${h}h${m ? ' ' + m + 'm' : ''}` : `${m}m`) : (h ? `${h} 小時${m ? ' ' + m + ' 分' : ''}` : `${m} 分鐘`); };

// ---------- state ----------
let S = { menuOpen: false, user: null, family: null, babies: [], records: [], supplies: {}, purchases: [], heights: [], tab: 'home', filter: 'all', calcMl: null, nutriMl: null };
let fb = null; // firebase handles when configured
const baby = () => S.babies.find(b => b.id === pref.babyId) || S.babies[0];
const famSettings = () => Object.assign({ pumpIntervalMin: 240, push: { enabled: false, leadMin: 15 } }, S.family?.settings || {});
const babySettings = b => { const s = b?.settings || {}; return { standardMl: 120, proportional: true, ...s,
  formulaIntervalMin: s.formulaIntervalMin || s.standardIntervalMin || 240, // legacy migration
  breastIntervalMin: s.breastIntervalMin || 180 }; };
const babyRecords = id => S.records.filter(r => r.babyId === id);
const latestWeight = id => { const w = babyRecords(id).filter(r => r.type === 'weight').sort((a, b) => b.occurredAt - a.occurredAt)[0]; return w ? w.weightGrams / 1000 : null; };

// ---------- data layer (same interface: local | firebase) ----------
const store = {
  async saveRecord(r) { fb ? await fb.setDoc(fb.doc(fb.db, 'families', S.family.id, 'records', r.id), r) : localSave(); },
  async deleteRecord(id) { fb ? await fb.deleteDoc(fb.doc(fb.db, 'families', S.family.id, 'records', id)) : localSave(); },
  async saveBaby(b) { fb ? await fb.setDoc(fb.doc(fb.db, 'families', S.family.id, 'babies', b.id), b) : localSave(); },
  async deleteBaby(id) { fb ? await fb.deleteDoc(fb.doc(fb.db, 'families', S.family.id, 'babies', id)) : localSave(); },
  async saveFamily() { fb ? await fb.setDoc(fb.doc(fb.db, 'families', S.family.id), S.family, { merge: true }) : localSave(); },
  async saveSupplies(babyId, v) { S.supplies[babyId] = v; fb ? await fb.setDoc(fb.doc(fb.db, 'families', S.family.id, 'supplies', babyId), v) : localSave(); },
  async savePurchase(p) { fb ? await fb.setDoc(fb.doc(fb.db, 'families', S.family.id, 'purchases', p.id), p) : localSave(); },
  async deletePurchase(id) { fb ? await fb.deleteDoc(fb.doc(fb.db, 'families', S.family.id, 'purchases', id)) : localSave(); },
  async saveHeight(h) { fb ? await fb.setDoc(fb.doc(fb.db, 'families', S.family.id, 'heights', h.id), h) : localSave(); },
  async deleteHeight(id) { fb ? await fb.deleteDoc(fb.doc(fb.db, 'families', S.family.id, 'heights', id)) : localSave(); },
};
function localSave() {
  localStorage.setItem('bb-local', JSON.stringify({ family: S.family, babies: S.babies, records: S.records, supplies: S.supplies, purchases: S.purchases, heights: S.heights }));
}
function localLoad() {
  const d = JSON.parse(localStorage.getItem('bb-local') || 'null');
  if (d) Object.assign(S, d);
  if (!S.family) S.family = { id: 'local', name: '我的家庭', members: { me: '我' }, settings: {} };
  S.user = { uid: 'me', name: '我' };
}

async function initFirebase() {
  const [appM, authM, fsM] = await Promise.all([
    import('https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js'),
    import('https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js'),
  ]);
  const app = appM.initializeApp(firebaseConfig);
  fb = { app, auth: authM.getAuth(app), db: fsM.getFirestore(app), ...authM, ...fsM };
  fb.onAuthStateChanged(fb.auth, async u => {
    if (!u) { S.user = null; renderAuth(); return; }
    const prof = await fb.getDoc(fb.doc(fb.db, 'users', u.uid));
    S.user = { uid: u.uid, email: u.email, name: prof.exists() ? prof.data().name : u.email, familyId: prof.exists() ? prof.data().familyId : null };
    if (S.user.familyId) listenFamily(S.user.familyId); else renderFamilySetup();
  });
}
function listenFamily(fid) {
  fb.onSnapshot(fb.doc(fb.db, 'families', fid), s => { if (s.exists()) { S.family = { id: fid, ...s.data() }; render(); } });
  const sub = (name, fn) => fb.onSnapshot(fb.collection(fb.db, 'families', fid, name), snap => { fn(snap.docs.map(d => ({ id: d.id, ...d.data() }))); render(); });
  sub('babies', v => S.babies = v);
  sub('records', v => S.records = v);
  sub('purchases', v => S.purchases = v);
  sub('heights', v => S.heights = v);
  fb.onSnapshot(fb.collection(fb.db, 'families', fid, 'supplies'), snap => { S.supplies = Object.fromEntries(snap.docs.map(d => [d.id, d.data()])); render(); });
}

// ---------- auth / family ----------
function renderAuth(msg = '') {
  $('#app').innerHTML = `<div class="auth"><h2>🍼 BB 紀錄</h2>
  <p class="muted">登入後與家人共用同一份紀錄。</p>
  <label>名稱（顯示於紀錄）</label><input id="a-name" autocomplete="name">
  <label>電郵</label><input id="a-email" type="email" autocomplete="email">
  <label>密碼</label><input id="a-pw" type="password" autocomplete="current-password">
  <p class="warn">${esc(msg)}</p>
  <button class="primary" data-act="login">登入</button>
  <button class="ghost" data-act="register">註冊新帳戶</button></div>`;
}
function renderFamilySetup(msg = '') {
  $('#app').innerHTML = `<div class="auth"><h2>建立或加入家庭</h2>
  <p class="muted">你好，${esc(S.user.name)}。建立家庭後會得到邀請碼，太太註冊後輸入邀請碼即可共用同一份紀錄。</p>
  <label>家庭名稱</label><input id="f-name" value="我們的家">
  <button class="primary" data-act="createFamily">建立家庭</button>
  <label>或輸入邀請碼加入</label><input id="f-code" placeholder="例如 AB12CD">
  <button class="ghost" data-act="joinFamily">加入家庭</button>
  <p class="warn">${esc(msg)}</p>
  <button class="ghost" data-act="logout">登出</button></div>`;
}
async function authAction(act) {
  const email = $('#a-email').value.trim(), pw = $('#a-pw').value, name = $('#a-name').value.trim();
  try {
    if (act === 'register') {
      const c = await fb.createUserWithEmailAndPassword(fb.auth, email, pw);
      await fb.setDoc(fb.doc(fb.db, 'users', c.user.uid), { name: name || email, email });
    } else await fb.signInWithEmailAndPassword(fb.auth, email, pw);
  } catch (e) { renderAuth(e.message); }
}
async function familyAction(act) {
  try {
    if (act === 'createFamily') {
      const code = uid().slice(0, 6).toUpperCase();
      const ref = await fb.addDoc(fb.collection(fb.db, 'families'), {
        name: $('#f-name').value.trim() || '我們的家', inviteCode: code,
        memberIds: [S.user.uid], members: { [S.user.uid]: S.user.name }, settings: {},
      });
      await fb.setDoc(fb.doc(fb.db, 'inviteCodes', code), { familyId: ref.id });
      await fb.setDoc(fb.doc(fb.db, 'users', S.user.uid), { familyId: ref.id }, { merge: true });
      S.user.familyId = ref.id; listenFamily(ref.id);
    } else {
      const code = $('#f-code').value.trim().toUpperCase();
      const inv = await fb.getDoc(fb.doc(fb.db, 'inviteCodes', code));
      if (!inv.exists()) return renderFamilySetup('邀請碼不正確。');
      const fid = inv.data().familyId;
      await fb.updateDoc(fb.doc(fb.db, 'families', fid), {
        memberIds: fb.arrayUnion(S.user.uid), [`members.${S.user.uid}`]: S.user.name,
      });
      await fb.setDoc(fb.doc(fb.db, 'users', S.user.uid), { familyId: fid }, { merge: true });
      S.user.familyId = fid; listenFamily(fid);
    }
  } catch (e) { renderFamilySetup(e.message); }
}

// ---------- record helpers ----------
const svgIcon = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const ICON = {
  milk: svgIcon('<path d="M10.5 3h3M10.5 3c0 2-1.5 2.6-1.5 4.5V19a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2V7.5C15 5.6 13.5 5 13.5 3"/><path d="M9 12h6M9 16h4"/>'),
  pee: svgIcon('<path d="M12 3.5c2.8 3.6 5 6.6 5 9.5a5 5 0 1 1-10 0c0-2.9 2.2-5.9 5-9.5z"/>'),
  poop: svgIcon('<path d="M12 4a2.2 2.2 0 0 1 2.2 2.2c2.6.3 4.3 2 4.3 4.1 1.7.7 2.5 2 2.5 3.7A4.5 4.5 0 0 1 16.5 19h-9A4.5 4.5 0 0 1 3 14c0-1.7.8-3 2.5-3.7C5.5 8.2 7.2 6.5 9.8 6.2A2.2 2.2 0 0 1 12 4z"/><path d="M5.5 14h13"/>'),
  sleep: svgIcon('<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>'),
  ad: svgIcon('<rect x="3.5" y="8.5" width="17" height="7" rx="3.5" transform="rotate(-30 12 12)"/><path d="M10.2 8.3l3.6 7.4"/>'),
  medicine: svgIcon('<path d="M14 4l6 6M17.5 2.8l3.7 3.7M15.5 5.5L8 13l3 3 7.5-7.5M8 13l-2.6 5.4L11 16M5.8 18.2L3.5 20.5M10.5 10.5l2 2"/>'),
  pump: svgIcon('<path d="M4 5h9l-2.5 5H8z"/><path d="M13 5c3.2 0 5.5 2.2 5.5 5.5V14"/><path d="M9.5 10v3M8 13h4v6a2 2 0 0 1-2 2 2 2 0 0 1-2-2zM7 21h6"/>'),
  weight: svgIcon('<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.6 10.5a4 4 0 0 1 6.8 0"/><path d="M12 10.2l1.9-2"/>'),
  temp: svgIcon('<path d="M10 4a2 2 0 0 1 4 0v9.3a4.5 4.5 0 1 1-4 0z"/><circle cx="12" cy="17.5" r="1.6"/><path d="M12 15.9V8"/>'),
};
const POOP_DOT = { '黃色':'#e3b505','芥末色':'#c9a227','綠色':'#6aa84f','啡色':'#8b5a2b','橙色':'#e07b2a','黑色':'#333','紅色':'#d64541','白色/灰色':'#c9c2bd' };
function recTitle(r) {
  const en = lang() === 'en';
  switch (r.type) {
    case 'milk': return r.feedType === 'direct' ? `${en ? 'Direct feed' : '親餵'}${r.durationMin ? ' ' + r.durationMin + (en ? ' min' : ' 分鐘') : ''}`
      : `${r.feedType === 'formula' ? (en ? 'Formula' : '配方奶') : (en ? 'Breast milk' : '人奶')} ${r.amountMl ?? ''} ml`;
    case 'pee': return `${t('pee')}${r.amountLevel ? ' · ' + r.amountLevel : ''}`;
    case 'poop': return `${t('poop')}${r.amountLevel ? ' · ' + r.amountLevel : ''}${r.poopColor ? ' · ' + r.poopColor : ''}${r.poopHardness ? ' · ' + r.poopHardness : ''}`;
    case 'sleep': return r.endAt ? `${t('sleep')} ${fmtDur((r.endAt - r.occurredAt) / 6e4)}` : (en ? 'Sleeping…' : '瞓覺中…');
    case 'ad': return en ? 'Vitamin AD' : '維他命 AD';
    case 'medicine': return esc(r.note || t('med'));
    case 'pump': return `${t('pump')} ${r.amountMl ?? ''} ml`;
    case 'weight': return `${t('weight')} ${(r.weightGrams / 1000).toFixed(2)} kg`;
    case 'temp': return `${t('temp')} ${r.tempC}°C${r.method ? ' · ' + r.method : ''}${tempFlag(r.tempC) === 'fever' ? ' · ' + t('fever') : tempFlag(r.tempC) === 'watch' ? ' · ' + t('watch') : ''}`;
    default: return r.type;
  }
}
const relTime = ts => {
  const m = Math.round((Date.now() - ts) / 6e4), en = lang() === 'en';
  if (m < 1) return en ? 'just now' : '剛剛';
  if (m < 60) return en ? `${m} min ago` : `${m} 分鐘前`;
  if (m < 1440) return en ? `${Math.floor(m / 60)} h ago` : `${Math.floor(m / 60)} 小時前`;
  const d = Math.floor(m / 1440);
  return en ? `${d} d ago` : d === 1 ? '昨日' : `${d} 日前`;
};
const recRow = r => {
  // 泵奶屬媽媽，不顯示 BB 名字；建立者與 BB 名相同時去重（避免「安安 · 安安」）
  const babyName = r.type === 'pump' ? '' : (S.babies.find(x => x.id === r.babyId)?.name || '');
  const creator = r.type === 'pump' && S.babies.some(x => x.name === r.createdByName) ? '' : r.createdByName;
  const note = r.type === 'medicine' ? '' : (r.note || '');
  const meta = [...new Set([babyName, creator, note, relTime(r.occurredAt)].filter(Boolean))].map(esc).join(' · ');
  const dot = r.type === 'poop' && POOP_DOT[r.poopColor] ? `<span class="cdot" style="background:${POOP_DOT[r.poopColor]}"></span>` : '';
  const flag = r.type === 'temp' ? tempFlag(r.tempC) : '';
  return `<button class="rrow" data-act="editRec" data-id="${r.id}">
    <span class="ric round t-${r.type}">${ICON[r.type] || ''}</span>
    <span class="rmain"><span class="rtitle ${flag === 'fever' ? 'warn' : flag === 'watch' ? 'amber' : ''}">${dot}${recTitle(r)}</span>
    <span class="rmeta">${meta}</span></span>
    <span class="rtime">${fmtTime(r.occurredAt)}</span></button>`;
};
const recList = rows => rows.length ? `<div class="reclist">${rows.map(recRow).join('')}</div>` : '';
function todayStats(b) {
  const recs = babyRecords(b.id).filter(r => isToday(r.occurredAt));
  const of = ty => recs.filter(r => r.type === ty);
  const lastOf = ty => of(ty).sort((a, c) => c.occurredAt - a.occurredAt)[0];
  const milk = of('milk'), lastMilk = lastOf('milk');
  const temp = lastOf('temp'), wt = lastOf('weight'), ad = lastOf('ad'), med = lastOf('medicine');
  const sleepRecs = of('sleep'), cur = sleeping(b);
  const sleepMin = sleepRecs.filter(r => r.endAt).reduce((s2, r) => s2 + (r.endAt - r.occurredAt) / 6e4, 0)
    + (cur ? (Date.now() - cur.occurredAt) / 6e4 : 0);
  const pump = S.records.filter(r => r.type === 'pump' && isToday(r.occurredAt));
  const lastPump = [...pump].sort((a, c) => c.occurredAt - a.occurredAt)[0];
  const cnt = (ty, last) => of(ty).length ? `${of(ty).length} 次${last ? ' · ' + fmtTime(last.occurredAt) : ''}` : '';
  return {
    milk: milk.length ? `${lang() === 'en' ? 'Last' : '已食'} ${fmtTime(lastMilk.occurredAt)} · ${milk.reduce((s2, r) => s2 + (r.amountMl || 0), 0)} ml` : '',
    pee: cnt('pee', lastOf('pee')), poop: cnt('poop', lastOf('poop')),
    sleep: cur ? `${lang() === 'en' ? 'Sleeping' : '瞓覺中'} ${fmtDur((Date.now() - cur.occurredAt) / 6e4)}` : (sleepMin ? fmtDur(sleepMin) : ''),
    sleepingNow: !!cur,
    ad: ad ? fmtTime(ad.occurredAt) : '', adDone: !!ad,
    med: cnt('medicine', med), medDone: !!med,
    pump: pump.length ? `${pump.length} 次 · ${pump.reduce((s2, r) => s2 + (r.amountMl || 0), 0)} ml${lastPump ? ' · ' + fmtTime(lastPump.occurredAt) : ''}` : '',
    weight: wt ? `${(wt.weightGrams / 1000).toFixed(2)} kg` : (latestWeight(b.id) ? `${latestWeight(b.id).toFixed(2)} kg` : ''), weightDone: !!wt,
    temp: temp ? `${temp.tempC}°C · ${fmtTime(temp.occurredAt)}` : '', tempDone: !!temp,
    tempFlag: temp ? tempFlag(temp.tempC) : '',
  };
}
const sleeping = b => babyRecords(b.id).find(r => r.type === 'sleep' && !r.endAt);

// ---------- render ----------
function ageText(b) {
  const a = ageOf(b.birthDate);
  if (pref.ageDays) return lang() === 'en' ? `${a.totalDays} days` : `${a.totalDays} 日`;
  return lang() === 'en' ? `${a.months} mo ${a.days} d` : `${a.months} 個月 ${a.days} 日`;
}
function menuHtml() {
  const en = lang() === 'en';
  const item = (act, lb, extra = '') => `<button class="mitem" data-act="${act}" ${extra}>${lb}</button>`;
  return `<div class="menu" role="menu">
    <div class="mrow"><span class="mlabel">${en ? 'Language' : '語言'}</span>
      <button class="mchip ${lang() === 'zh' ? 'on' : ''}" data-act="lang" data-v="zh">繁體</button>
      <button class="mchip ${lang() === 'en' ? 'on' : ''}" data-act="lang" data-v="en">EN</button></div>
    <div class="mrow"><span class="mlabel">${en ? 'Time' : '時間制'}</span>
      <button class="mchip ${!pref.h12 ? 'on' : ''}" data-act="h12" data-v="0">24 ${en ? 'h' : '小時'}</button>
      <button class="mchip ${pref.h12 ? 'on' : ''}" data-act="h12" data-v="1">12 ${en ? 'h' : '小時'}</button></div>
    <div class="msep"></div>
    ${item('settings', '⚙️ ' + t('settings'))}
    ${item('importJump', '📥 ' + (en ? 'Import old records' : '匯入舊紀錄'))}
    ${item('alarmTest', '🔔 ' + (en ? 'Test alarm ring' : '試響鬧鐘'))}
    ${isConfigured ? item('logout', (en ? 'Sign out' : '登出') + `（${esc(S.user.name)}）`) : ''}
  </div>`;
}
function render() {
  if (!S.family) return;
  const b = baby();
  if (!b) { $('#app').innerHTML = `${isConfigured ? '' : `<div class="banner">${t('demo')}</div>`}<main><h3>新增寶寶</h3>${babyForm()}</main>`; return; }
  const wt = latestWeight(b.id);
  const supAlert = suppliesAlert(b);
  $('#app').innerHTML = `
  ${isConfigured ? '' : `<div class="banner">${t('demo')}</div>`}
  <div id="alarmbar"></div>
  <header>
    <div class="htitle">
      <button class="name" data-act="switcher">${esc(b.name)}</button>
      <button class="age" data-act="ageToggle" title="${lang() === 'en' ? 'Tap to switch age format' : '點按切換年齡格式'}">${ageText(b)}</button>
      <span class="hmeta">${b.gender === 'boy' ? '♂ ' + t('boy') : '♀ ' + t('girl')}${wt ? ` · ${wt.toFixed(2)} kg` : ''}</span>
    </div>
    <span class="sp"></span>
    <div class="menuwrap">
      <button class="iconbtn" data-act="menu" aria-label="menu">⋮</button>
      ${S.menuOpen ? menuHtml() : ''}
    </div>
  </header>
  <main>${S.tab === 'home' ? homeHtml(b) : S.tab === 'records' ? recordsHtml(b) : S.tab === 'calc' ? calcHtml(b) : suppliesHtml(b)}</main>
  <nav class="tabs">${[['home', '🏠'], ['records', '📋'], ['calc', '🧮'], ['supplies', '🧺']].map(([k, ic]) =>
    `<button class="${S.tab === k ? 'on' : ''}" data-act="tab" data-tab="${k}"><span class="tic">${ic}</span><span class="tlb">${t(k)}</span>${k === 'supplies' && supAlert ? '<span class="badge">!</span>' : ''}</button>`).join('')}</nav>`;
}
function countdownCard(label, nf, line) {
  if (!nf) return `<div class="card count"><div class="clabel">${label}</div><div class="big">—</div></div>`;
  const diff = (nf.dueAt - Date.now()) / 6e4, over = diff < 0;
  return `<div class="card count ${over ? 'over' : ''}"><div class="clabel">${label}</div>
    <div class="big">${fmtTime(nf.dueAt)}</div>
    <div class="sub strong">${over ? t('overdue') + ' ' + fmtDur(diff) : t('in') + ' ' + fmtDur(diff)}</div>
    ${line ? `<div class="sub">${line}</div>` : ''}</div>`;
}
function homeHtml(b) {
  const en = lang() === 'en', st = todayStats(b);
  const nf = nextFeed(babyRecords(b.id), babySettings(b));
  const np = nextPump(S.records, famSettings().pumpIntervalMin);
  const alarmOn = pref.alarm !== false;
  const audioReady = !!(sound.ctx && sound.ctx.state === 'running');
  const alarmDesc = !alarmOn ? (en ? 'Off' : '已關閉')
    : audioReady ? (en ? 'Rings & vibrates when due (app open)' : '夠鐘響鈴震動（App 開啟時）')
    : (en ? 'Tap “Test ring” once to enable sound' : '先㩒「試響」啟用聲音，夠鐘先會響');
  const tile = (k, sub, cls = '', badge = '') => `<button class="qbtn t-${k} ${cls}" data-act="quick" data-type="${k}">
     ${badge}<div class="ic">${ICON[k]}</div><div class="lb">${t(k === 'medicine' ? 'med' : k)}</div>
     <div class="st">${sub || ''}</div></button>`;
  const doneBadge = '<span class="qbadge ok">✓</span>';
  const today = babyRecords(b.id).concat(S.records.filter(r => r.type === 'pump'))
    .filter(r => isToday(r.occurredAt)).sort((a, c) => c.occurredAt - a.occurredAt);
  return `<div class="cards">
    ${countdownCard(t('nextFeed'), nf, feedLine(nf, lang()))}
    ${countdownCard(t('nextPump'), np, np ? (en ? `${(Math.round(np.elapsedH * 10) / 10)}h ago` : `已過 ${Math.round(np.elapsedH * 10) / 10} 小時`) : '')}
  </div>
  <div class="card alarmcard">
    <span class="alarm-ic">🔔</span>
    <span class="alarm-tx"><span class="t">${en ? 'Alarm reminder' : '鬧鐘提醒'}</span><br><span class="d">${alarmDesc}</span></span>
    <button class="pillbtn" data-act="alarmTest">${en ? 'Test ring' : '試響'}</button>
    <button class="switch ${alarmOn ? 'on' : ''}" data-act="alarmToggle" role="switch" aria-checked="${alarmOn}" aria-label="${en ? 'Alarm reminder' : '鬧鐘提醒'}"><span class="knob">${alarmOn ? (en ? 'ON' : '開') : (en ? 'OFF' : '關')}</span></button>
  </div>
  <div class="grid">
    ${tile('milk', st.milk)}
    ${tile('pee', st.pee)}
    ${tile('poop', st.poop)}
    ${tile('sleep', st.sleep, st.sleepingNow ? 'sleeping' : '', sound.playing ? '<span class="qbadge music">🎵</span>' : '')}
    ${tile('ad', st.ad, st.adDone ? 'done' : 'dim', st.adDone ? doneBadge : '')}
    ${tile('pump', st.pump)}
    ${tile('weight', st.weight, st.weightDone ? 'done' : 'dim', st.weightDone ? doneBadge : '')}
    ${tile('medicine', st.med, st.medDone ? '' : 'dim')}
    ${tile('temp', st.temp, st.tempFlag === 'fever' ? 'fever' : st.tempFlag === 'watch' ? 'watch' : st.tempDone ? 'done' : 'dim',
      st.tempFlag === 'fever' ? '<span class="qbadge fever">!</span>' : st.tempFlag === 'watch' ? '<span class="qbadge watch">!</span>' : st.tempDone ? doneBadge : '')}
  </div>
  <h3>${t('today')}</h3>${today.length ? recList(today) : `<p class="muted">—</p>`}`;
}
function recordsHtml(b) {
  const types = ['all', 'milk', 'pee', 'poop', 'sleep', 'ad', 'medicine', 'pump', 'weight', 'temp'];
  let recs = babyRecords(b.id).concat(S.records.filter(r => r.type === 'pump')).sort((a, c) => c.occurredAt - a.occurredAt);
  if (S.filter !== 'all') recs = recs.filter(r => r.type === S.filter);
  const groups = {};
  recs.forEach(r => { const k = new Date(r.occurredAt).toLocaleDateString(lang() === 'en' ? 'en-GB' : 'zh-Hant'); (groups[k] ||= []).push(r); });
  const last7 = [...Array(7)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - (6 - i)); return d; });
  // 圖表跟隨上方篩選 chips：全部→奶量；餵奶/泵奶→每日 ml；其餘→每日次數
  const chartType = S.filter === 'all' ? 'milk' : S.filter;
  const dayRecs = (type, d) => (type === 'pump' ? S.records : babyRecords(b.id)).filter(r => r.type === type && dayKey(r.occurredAt) === dayKey(d));
  const chartMl = chartType === 'milk' || chartType === 'pump';
  // 奶量圖可選全部奶／配方奶／人奶（樽裝母乳；親餵無 ml 不計）
  const milkType = ['formula', 'breast'].includes(pref.milkType) ? pref.milkType : 'all';
  const milkOk = r => r.feedType !== 'direct' && (milkType === 'all' || r.feedType === milkType);
  const chartVal = d => chartType === 'milk' ? dayRecs('milk', d).filter(milkOk).reduce((s, r) => s + (r.amountMl || 0), 0)
    : chartMl ? dayRecs(chartType, d).reduce((s, r) => s + (r.amountMl || 0), 0) : dayRecs(chartType, d).length;
  const chartMax = Math.max(1, ...last7.map(chartVal));
  const chartLabel = t(chartType === 'medicine' ? 'med' : chartType);
  const milkName = milkType === 'formula' ? (lang() === 'en' ? 'Formula' : '配方奶') : milkType === 'breast' ? (lang() === 'en' ? 'Breast milk' : '人奶') : (lang() === 'en' ? 'Milk' : '奶量');
  const chartTitle = chartType === 'milk' ? (lang() === 'en' ? `${milkName} last 7 days (ml)` : `近 7 日${milkName} (ml)`)
    : lang() === 'en' ? `${chartLabel} last 7 days (${chartMl ? 'ml' : 'count'})`
    : `近 7 日${chartLabel}${chartMl ? ' (ml)' : '（次）'}`;
  const milkAvg = Math.round(last7.reduce((s, d) => s + chartVal(d), 0) / 7);
  const milkSel = chartType === 'milk' ? `<div class="chips small">${[['all', lang() === 'en' ? 'All' : '全部奶'], ['formula', lang() === 'en' ? 'Formula' : '配方奶'], ['breast', lang() === 'en' ? 'Breast milk' : '人奶']].map(([k, lb]) => `<button class="chip ${milkType === k ? 'on' : ''}" data-act="milkType" data-v="${k}">${lb}</button>`).join('')}</div>
  <p class="muted">${lang() === 'en' ? `Avg ${milkAvg} ml/day` : `平均 ${milkAvg} ml/日`}</p>` : '';
  const chartSvg = `<svg viewBox="0 0 300 90" width="100%">${last7.map((d, i) => { const v = chartVal(d), h = v / chartMax * 54; return `<rect x="${i * 43 + 6}" y="${75 - h}" width="30" height="${h}" rx="4" fill="var(--ic-${chartType})" opacity="0.75"/><text x="${i * 43 + 21}" y="88" font-size="9" text-anchor="middle" fill="var(--sub)">${d.getDate()}</text><text x="${i * 43 + 21}" y="${70 - h}" font-size="9" text-anchor="middle" fill="var(--sub)">${v || ''}</text>`; }).join('')}</svg>`;
  const temps = babyRecords(b.id).filter(r => r.type === 'temp' && r.occurredAt > Date.now() - 7 * 864e5).sort((a, c) => a.occurredAt - c.occurredAt);
  const tempSvg = temps.length > 1 ? `<svg viewBox="0 0 300 80" width="100%">${[38, 37.5].map(v => `<line x1="0" x2="300" y1="${80 - (v - 36) * 30}" y2="${80 - (v - 36) * 30}" stroke="${v === 38 ? '#d33' : '#fa0'}" stroke-dasharray="4"/><text x="2" y="${76 - (v - 36) * 30}" font-size="9" fill="#999">${v}</text>`).join('')}
    <polyline fill="none" stroke="#e86a5e" stroke-width="2" points="${temps.map(r => `${(r.occurredAt - (Date.now() - 7 * 864e5)) / (7 * 864e5) * 300},${Math.max(4, Math.min(76, 80 - (r.tempC - 36) * 30))}`).join(' ')}"/></svg>` : '';
  const tempMain = chartType === 'temp' && tempSvg;
  const en = lang() === 'en', st = todayStats(b);
  const latestTemp = babyRecords(b.id).filter(r => r.type === 'temp').sort((a, c) => c.occurredAt - a.occurredAt)[0];
  const tf = latestTemp ? tempFlag(latestTemp.tempC) : '';
  const tempCard = latestTemp ? `<div class="card tempcard ${tf}">
      <span class="ric round t-temp">${ICON.temp}</span>
      <span class="rmain"><span class="rtitle">${en ? 'Latest temperature' : '最新體溫'} ${latestTemp.tempC}°C${tf === 'fever' ? ' · ' + t('fever') : tf === 'watch' ? ' · ' + t('watch') : ''}</span>
      <span class="rmeta">${esc(latestTemp.method || '')} · ${new Date(latestTemp.occurredAt).toLocaleDateString(en ? 'en-GB' : 'zh-Hant')} ${fmtTime(latestTemp.occurredAt)} · ${relTime(latestTemp.occurredAt)}</span></span>
    </div>` : '';
  const statCells = [['milk', st.milk], ['pee', st.pee], ['poop', st.poop], ['sleep', st.sleep], ['ad', st.ad],
    ['pump', st.pump], ['weight', st.weight], ['medicine', st.med], ['temp', st.temp]];
  const statsCard = `<h3>${en ? "Today's statistics" : '今日統計'}</h3><div class="card statgrid">${statCells.map(([k, v]) =>
    `<div class="statcell ${v ? '' : 'dim'}"><span class="ric round t-${k}">${ICON[k]}</span>
     <span class="slb">${t(k === 'medicine' ? 'med' : k)}</span><span class="svl">${v || '—'}</span></div>`).join('')}</div>`;
  return `${tempCard}${statsCard}
  <div class="charthead"><h3>${tempMain ? (en ? 'Temperature last 7 days' : '近 7 日體溫') : chartTitle}</h3></div>
  <div class="chips small right">${types.map(k => `<button class="chip ${S.filter === k ? 'on' : ''}" data-act="filter" data-f="${k}">${k === 'all' ? (en ? 'All' : '全部') : t(k === 'medicine' ? 'med' : k)}</button>`).join('')}</div>
  <div class="card chartcard">
  ${tempMain ? '' : milkSel}
  ${tempMain ? tempSvg : chartSvg}
  ${!tempMain && chartType === 'milk' && milkType !== 'formula' ? `<p class="muted">${en ? 'Direct feeds not counted (no ml).' : '親餵不計 ml。'}</p>` : ''}
  </div>
  ${tempSvg && !tempMain ? `<h3>${en ? 'Temperature 7 days' : '近 7 日體溫'}</h3><div class="card chartcard">${tempSvg}</div>` : ''}
  ${Object.entries(groups).map(([d, rs]) => `<h3>${d}</h3>${recList(rs)}`).join('') || '<p class="muted">—</p>'}`;
}
function calcHtml(b) {
  const wt = latestWeight(b.id), a = ageOf(b.birthDate);
  const sug = suggested(wt, a.months);
  if (!sug) return `<p class="muted">${lang() === 'en' ? 'Record weight first.' : '請先記錄體重。'}</p>` + nutritionHtml(b);
  const todayMl = babyRecords(b.id).filter(r => r.type === 'milk' && isToday(r.occurredAt)).reduce((s, r) => s + (r.amountMl || 0), 0);
  const ml = S.calcMl || babySettings(b).standardMl;
  const plan = perFeedPlan(ml, sug.dailyMid);
  const plans = [[lang() === 'en' ? 'Small & often' : '少食多餐', Math.round(ml * 0.8 / 10) * 10], [lang() === 'en' ? 'Balanced' : '均衡', ml], [lang() === 'en' ? 'Larger feeds' : '餐量較大', Math.round(ml * 1.2 / 10) * 10]];
  return `<div class="card"><div class="sub">${lang() === 'en' ? 'Suggested daily (reference only)' : '建議每日奶量（僅供參考）'}</div>
    <div class="big">${sug.dailyLo}–${sug.dailyHi} ml</div>
    <div class="sub">${lang() === 'en' ? 'Today so far' : '今日已餵'} ${todayMl} ml · ${lang() === 'en' ? 'direct breastfeeding on demand; consult a doctor with concerns' : '親餵按需求；有疑慮請諮詢醫生'}</div></div>
  <h3>${lang() === 'en' ? 'Per-feed calculator' : '每餐奶量計算'}</h3>
  <label>${lang() === 'en' ? 'ml per feed' : '每餐 ml'}：<b>${ml}</b></label>
  <input type="range" min="30" max="300" step="10" value="${ml}" data-act-input="calcMl">
  <div class="card"><div class="sub">${plan.feedsPerDay} ${lang() === 'en' ? 'feeds/day' : '次/日'} · ${lang() === 'en' ? 'every' : '間隔'} ${plan.intervalH} ${lang() === 'en' ? 'h' : '小時'} · ${plan.dailyMl} ml/${lang() === 'en' ? 'day' : '日'}</div>
  <button class="primary" data-act="applyInterval" data-min="${Math.round(plan.intervalH * 60)}">${lang() === 'en' ? 'Apply suggested interval' : '套用建議間隔'}</button></div>
  <div class="plangrid">${plans.map(([name, m]) => { const p = perFeedPlan(m, sug.dailyMid); return `<button class="plantile ${m === ml ? 'on' : ''}" data-act="calcPlan" data-ml="${m}"><span class="pt">${name}</span><span class="pv">${m} ml</span><span class="pd">× ${p.feedsPerDay} · ${p.intervalH} ${lang() === 'en' ? 'h' : '小時'}</span></button>`; }).join('')}</div>` + nutritionHtml(b);
}

// ---------- formula nutrition & supplementation ----------
function nutritionHtml(b) {
  const en = lang() === 'en';
  const f = FORMULAS.find(x => x.id === pref.formulaId) || FORMULAS[0];
  const mode = ['formula', 'breast'].includes(pref.feedMode) ? pref.feedMode : 'mixed';
  const last7 = babyRecords(b.id).filter(r => r.type === 'milk' && r.feedType === 'formula' && r.occurredAt > Date.now() - 7 * 864e5);
  const avg = Math.round(last7.reduce((s, r) => s + (r.amountMl || 0), 0) / 7);
  const ml = S.nutriMl ?? (avg || 500);
  const rows = nutrientRows(f.per100, NUTRIENTS, mode === 'breast' ? 0 : ml, mode);
  const fmt = (v, n) => v == null ? '—' : v.toFixed(n.dec);
  const status = r => ({
    ok: en ? 'Enough ✓' : '足夠 ✓',
    gap: en ? 'Below ref.' : '未達建議',
    unknown: en ? 'No data' : '無數據',
    info: '—',
    'vitD-supplement': en ? 'Supplement 400 IU/day' : '建議補 400 IU/日',
    'vitA-near-ul': en ? 'Near upper limit — do not supplement without doctor' : '接近上限，勿自行補充',
  })[r.status];
  const note = { hk: en ? 'HK official label' : '香港官方標籤', can: en ? 'From your can label (vit A/D only)' : '罐身標籤（僅維他命 A/D）', canref: en ? 'Vit A/D from HK can label; rest overseas reference only' : '維他命 A/D 為港版罐身標籤，其餘為海外版參考', ref: en ? 'Overseas same-series label — reference only' : '海外同系列標籤，僅供參考' }[f.note];
  return `<h3>${en ? 'Formula nutrition & supplementation' : '奶粉營養與補充'}</h3>
  <div class="card">
  <label>${en ? 'Formula (Stage 1, HK/Macau)' : '奶粉（1號，港澳有售）'}</label>
  <select id="nutri-formula">${FORMULAS.map(x => `<option value="${x.id}" ${x.id === f.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
  <p class="muted">${note} · <a href="${f.src}" target="_blank" rel="noopener">${en ? 'source' : '來源'}</a> · ${en ? 'data 2026-12-30' : '數據日期 2026-12-30'}</p>
  <label>${en ? 'Feeding mode' : '餵哺方式'}</label>
  <div class="chips">${[['mixed', en ? 'Mixed' : '混合餵哺'], ['formula', en ? 'Formula only' : '全配方'], ['breast', en ? 'Breast only' : '全母乳']].map(([k, lb]) => `<button class="chip ${mode === k ? 'on' : ''}" data-act="feedMode" data-v="${k}">${lb}</button>`).join('')}</div>
  ${mode === 'breast' ? '' : `<label>${en ? 'Formula per day (ml)' : '每日配方奶 (ml)'}${avg ? ` · ${en ? '7-day avg' : '近 7 日平均'} ${avg}` : ''}</label>
  <input id="nutri-ml" type="number" inputmode="numeric" min="0" step="10" value="${ml}">`}
  <table class="nutri"><tr><th>${en ? 'Nutrient' : '營養素'}</th><th>${en ? 'From formula' : '奶粉提供'}</th><th>${en ? 'Ref. 0–6m' : '建議量'}</th><th>${en ? 'Shortfall' : '尚欠'}</th><th>${en ? 'Status' : '狀態'}</th></tr>
  ${rows.map((r, i) => { const n = NUTRIENTS[i]; return `<tr><td>${en ? n.en : n.zh}</td><td>${fmt(r.intake, n)} ${n.unit}${r.iu != null ? ` (${r.iu} IU)` : ''}</td><td>${n.ref == null ? '—' : n.ref + ' ' + n.unit}</td><td>${r.gap == null ? '—' : fmt(r.gap, n) + ' ' + n.unit}</td><td>${status(r)}</td></tr>`; }).join('')}
  </table>
  <p class="muted">${en
    ? 'HK Dept of Health: breastfed/mixed-fed babies supplement vitamin D 400 IU/day from birth to 12 months; fully formula-fed generally need none. Breast milk also provides vitamin A and other nutrients (not quantified here), so shortfall ≠ supplement dose. Vitamin A upper limit 600 µg/day — do not supplement without a doctor. Reference only; can label prevails; consult your pediatrician.'
    : '香港衞生署：全母乳／混合餵哺嬰兒由出生至 12 個月每日補充維他命 D 400 IU；全配方奶一般無須額外補充。母乳亦提供維他命 A 等營養（此處未量化），「尚欠」不等於補充劑量。維他命 A 每日上限 600 µg，勿自行補充。僅供參考，以罐身標籤為準，有疑問請諮詢兒科醫生。'}</p>
  </div>`;
}

// ---------- supplies ----------
const supOf = b => Object.assign({ brand: 'HiPP 喜寶', stage: 1, diaperSize: 'S', cans: null, openedPct: 100, packs: null, perPack: 74, loose: 0, clothing: '' }, S.supplies[b.id] || {});
function stockDays(b) {
  const sup = supOf(b), last7 = babyRecords(b.id).filter(r => r.occurredAt > Date.now() - 7 * 864e5);
  const formulaMl = last7.filter(r => r.type === 'milk' && r.feedType === 'formula').reduce((s, r) => s + (r.amountMl || 0), 0);
  const powderPerDay = formulaMl * 0.13 / 7; // ~13g per 100ml
  const cansLeft = sup.cans === null ? null : sup.cans + (sup.openedPct || 0) / 100;
  const formulaDays = cansLeft !== null && powderPerDay > 0 ? Math.floor(cansLeft * 800 / powderPerDay) : null;
  const changesPerDay = last7.filter(r => r.type === 'pee' || r.type === 'poop').length / 7;
  const diapersLeft = sup.packs === null ? null : sup.packs * sup.perPack + (sup.loose || 0);
  const diaperDays = diapersLeft !== null && changesPerDay > 0 ? Math.floor(diapersLeft / changesPerDay) : null;
  return { formulaDays, diaperDays, cansLeft, diapersLeft };
}
const suppliesAlert = b => { const s = stockDays(b); return (s.formulaDays !== null && s.formulaDays < 7) || (s.diaperDays !== null && s.diaperDays < 7); };
function suppliesHtml(b) {
  const sup = supOf(b), a = ageOf(b.birthDate), wt = latestWeight(b.id);
  const stage = formulaStage(a.months), size = diaperSize(wt);
  const nextStageDate = new Date(b.birthDate + 'T00:00:00'); nextStageDate.setMonth(nextStageDate.getMonth() + (a.months < 6 ? 6 : 10));
  const heights = S.heights.filter(h => h.babyId === b.id).sort((x, y) => y.at - x.at);
  const cloth = clothingSize(a.months, heights[0]?.cm);
  const sd = stockDays(b);
  const formula = babyRecords(b.id).filter(r => r.type === 'milk' && r.feedType === 'formula');
  const stat = days => { const rs = formula.filter(r => !days || r.occurredAt > Date.now() - days * 864e5); const ml = rs.reduce((s, r) => s + (r.amountMl || 0), 0); return { ml, n: rs.length, avg: rs.length ? Math.round(ml / rs.length) : 0, powder: Math.round(ml * 0.13), cans: (ml * 0.13 / 800).toFixed(1) }; };
  const purchases = S.purchases.filter(p => p.babyId === b.id).sort((x, y) => y.at - x.at);
  const spent = purchases.reduce((s, p) => s + (p.price || 0), 0);
  const row = (label, val, cls = '') => `<div class="kvrow"><span class="k">${label}</span><span class="v ${cls}">${val}</span></div>`;
  const cardRows = rows => `<div class="card kvcard">${rows.join('')}</div>`;
  return `
  <h3>${lang() === 'en' ? 'Formula & diapers' : '奶粉與尿片'}</h3>
  ${cardRows([row(lang() === 'en' ? 'Current' : '現用', `${esc(sup.brand)} ${sup.stage} 號 · ${sup.diaperSize}`),
    row(lang() === 'en' ? 'Suitable now (age/weight)' : '現時適合（月齡/體重）', `${stage} 號 · ${size}`),
    row(lang() === 'en' ? 'Next stage from' : '下一階段日期', nextStageDate.toLocaleDateString('zh-Hant'))])}
  <p class="muted">${lang() === 'en' ? 'Reference ranges; packaging prevails. One month before a switch, avoid overstocking the old stage/size.' : '參考範圍，以包裝說明為準；轉階段前一個月避免囤積舊段數/尺碼。'}</p>
  <button class="ghost" data-act="editSupplies">${lang() === 'en' ? 'Edit supplies & stock' : '編輯物資與存貨'}</button>
  <h3>${lang() === 'en' ? 'Stock' : '存貨'}</h3>
  ${cardRows([
    sd.cansLeft === null ? row(lang() === 'en' ? 'Formula' : '奶粉', lang() === 'en' ? 'Stock not set yet' : '尚未設定存貨')
      : row(lang() === 'en' ? 'Formula' : '奶粉', `${sd.cansLeft.toFixed(1)} 罐${sd.formulaDays !== null ? ` · 約 ${sd.formulaDays} 日` : ''}`, sd.formulaDays !== null && sd.formulaDays < 7 ? 'warn' : ''),
    ...(sd.diapersLeft === null ? [] : [row(lang() === 'en' ? 'Diapers (est.)' : '尿片（估算）', `${sd.diapersLeft} 片${sd.diaperDays !== null ? ` · 約 ${sd.diaperDays} 日` : ''}`, sd.diaperDays !== null && sd.diaperDays < 7 ? 'warn' : '')]),
  ])}
  <div class="chips"><button class="chip" data-act="stockAdj" data-k="cans" data-d="1">奶粉 +1 罐</button>
  <button class="chip" data-act="stockAdj" data-k="packs" data-d="1">尿片 +1 包</button></div>
  <h3>${lang() === 'en' ? 'Clothing' : '衣服尺寸'}</h3>
  ${cardRows([row(lang() === 'en' ? 'Recommended' : '建議尺寸', cloth + (sup.clothing ? `（現用 ${esc(sup.clothing)}）` : ''))])}
  <div class="chips"><button class="chip" data-act="addHeight">${lang() === 'en' ? 'Record height' : '記錄身高'}</button></div>
  ${heights.length ? `<div class="reclist">${heights.map(h => `<div class="rrow static"><span class="rmain"><span class="rtitle">${h.cm} cm</span><span class="rmeta">${new Date(h.at).toLocaleDateString('zh-Hant')}</span></span><button class="chip small" data-act="delHeight" data-id="${h.id}">${t('del')}</button></div>`).join('')}</div>` : ''}
  <h3>${lang() === 'en' ? 'Formula stats' : '奶粉統計'}</h3>
  ${cardRows([[lang() === 'en' ? 'Today' : '今日', 1], ['7 日', 7], ['30 日', 30], [lang() === 'en' ? 'All time' : '全部', 0]].map(([lb, d]) => { const s = stat(d); return row(lb, `${s.ml} ml · ${s.n} 次 · 平均 ${s.avg} ml · 約 ${s.powder}g / ${s.cans} 罐`); }))}
  <h3>${lang() === 'en' ? 'Purchases' : '買入紀錄'}</h3>
  ${cardRows([row(lang() === 'en' ? 'Total' : '總計', `${purchases.reduce((s, p) => s + p.cans, 0)} 罐 · MOP ${spent}`)])}
  ${purchases.length ? `<div class="reclist">${purchases.map(p => `<div class="rrow static"><span class="rmain"><span class="rtitle">${p.cans} 罐${p.price ? ` · MOP ${p.price}` : ''}</span><span class="rmeta">${new Date(p.at).toLocaleDateString('zh-Hant')}${p.note ? ' · ' + esc(p.note) : ''}</span></span><button class="chip small" data-act="delPurchase" data-id="${p.id}">${t('del')}</button></div>`).join('')}</div>` : ''}
  <button class="ghost" data-act="addPurchase">${lang() === 'en' ? 'Add purchase' : '新增買入'}</button>`;
}

// ---------- sheets ----------
const sheet = html => { const el = $('#sheet'); el.innerHTML = `<div class="panel"><div class="grab"></div>${html}</div>`; el.classList.remove('hidden'); };
const sheetHead = (type, title) => `<div class="sheethead"><span class="ric round t-${type}">${ICON[type] || ''}</span><h3>${title}</h3><span class="sp"></span><button class="iconbtn" data-act="close" aria-label="close">✕</button></div>`;
const closeSheet = () => $('#sheet').classList.add('hidden');
$('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet') closeSheet(); });
const chips = (name, opts, val) => `<div class="chips" data-chips="${name}">${opts.map(o => {
  const [v, lb] = Array.isArray(o) ? o : [o, o];
  const dot = name === 'poopColor' && POOP_DOT[v] ? `<span class="cdot" style="background:${POOP_DOT[v]}"></span>` : '';
  return `<button type="button" class="chip ${v === val ? 'on' : ''}" data-chip="${esc(v)}">${dot}${esc(lb)}</button>`;
}).join('')}</div>`;
const chipVal = name => document.querySelector(`[data-chips="${name}"] .chip.on`)?.dataset.chip;

function babyForm(b = {}) {
  return `<label>名稱</label><input id="b-name" value="${esc(b.name || '')}">
  <label>出生日期</label><input id="b-birth" type="date" value="${b.birthDate || new Date().toISOString().slice(0, 10)}">
  <label>性別</label>${chips('gender', [['girl', '♀ ' + t('girl')], ['boy', '♂ ' + t('boy')]], b.gender || 'girl')}
  <button class="primary" data-act="saveBaby" data-id="${b.id || ''}">${t('save')}</button>
  ${b.id && S.babies.length > 1 ? `<button class="danger" data-act="deleteBaby" data-id="${b.id}">${t('del')}</button>` : ''}`;
}
function quickSheet(type, existing) {
  const b = baby(), r = existing || { type, occurredAt: Date.now() }, en = lang() === 'en';
  const last = k => [...S.records].filter(x => x.type === type && x[k]).sort((a, c) => c.occurredAt - a.occurredAt)[0]?.[k];
  const bigNum = (id, val, unit, attrs = '') => `<div class="bignum"><input id="${id}" type="number" inputmode="decimal" value="${val}" ${attrs}><span class="unit">${unit}</span></div>`;
  let body = '';
  if (type === 'milk') body = `<label>${en ? 'Type' : '種類'}</label>${chips('feedType', [['formula', en ? 'Formula' : '配方奶'], ['breast', en ? 'Breast milk' : '人奶'], ['direct', en ? 'Direct' : '親餵']], r.feedType || 'formula')}
    <label>${en ? 'Amount' : '奶量'}</label>${bigNum('f-ml', r.amountMl || babySettings(b).standardMl, 'ml', 'inputmode="numeric"')}
    <div class="chips small">${[60, 90, 120, 150, 180].map(m => `<button type="button" class="chip" data-act="mlPick" data-ml="${m}">${m} ml</button>`).join('')}</div>
    <label>${en ? 'Direct-feed minutes' : '親餵分鐘'}</label>${bigNum('f-min', r.durationMin || '', en ? 'min' : '分鐘', 'inputmode="numeric"')}
    <label>${en ? 'Note (left/right)' : '備註（左/右）'}</label><input id="f-note" value="${esc(r.note || '')}" placeholder="${en ? 'e.g. left 15 min / right 15 min' : '例如：左15分鐘 / 右15分鐘'}">`;
  else if (type === 'pee') body = `<label>${en ? 'Amount' : '分量'}</label>${chips('amountLevel', ['少', '中', '多'], r.amountLevel || last('amountLevel') || '中')}`;
  else if (type === 'poop') body = `<label>${en ? 'Amount' : '分量'}</label>${chips('amountLevel', ['少', '中', '多'], r.amountLevel || last('amountLevel') || '中')}
    <label>${en ? 'Colour' : '顏色'}</label>${chips('poopColor', ['黃色', '芥末色', '綠色', '啡色', '橙色', '黑色', '紅色', '白色/灰色'], r.poopColor || last('poopColor') || '黃色')}
    <label>${en ? 'Consistency' : '硬度'}</label>${chips('poopHardness', ['水狀', '糊狀', '軟', '成形', '硬'], r.poopHardness || last('poopHardness') || '糊狀')}`;
  else if (type === 'sleep') {
    const cur = sleeping(b);
    body = cur && !existing ? `<p class="sleepnow">🌙 ${en ? 'Sleeping since' : '瞓覺中，自'} ${fmtTime(cur.occurredAt)}（${fmtDur((Date.now() - cur.occurredAt) / 6e4)}）</p>
      <button class="primary" data-act="wake" data-id="${cur.id}">${en ? 'Awake — end sleep' : '醒了，結束瞓覺'}</button>` : `
      <button class="primary" data-act="sleepStart">${en ? 'Start sleep' : '開始瞓覺'}</button>
      <button class="ghost" data-act="sleepStartMusic">🎵 ${en ? 'Start sleep + music' : '開始瞓覺 + 音樂'}</button>`;
    body += soundHtml();
  }
  else if (type === 'ad') body = `<p class="muted">${en ? 'Record one vitamin AD dose.' : '記錄一次維他命 AD。'}</p>`;
  else if (type === 'medicine') body = `<label>${en ? 'Medicine' : '藥物名稱'}</label><input id="f-note" value="${esc(r.note || '乳糖酶')}">
    <div class="chips small">${['乳糖酶', '維他命 D3', '益生菌', '退燒藥'].map(m => `<button type="button" class="chip" data-act="medPick" data-v="${m}">${m}</button>`).join('')}</div>`;
  else if (type === 'pump') body = `<label>${en ? 'Pumped amount' : '泵奶量'}</label>${bigNum('f-ml', r.amountMl || '', 'ml', 'inputmode="numeric"')}
    <div class="chips small">${[30, 60, 90, 120].map(m => `<button type="button" class="chip" data-act="mlPick" data-ml="${m}">${m} ml</button>`).join('')}</div>`;
  else if (type === 'weight') body = `<label>${en ? 'Weight' : '體重'}</label>${bigNum('f-kg', r.weightGrams ? r.weightGrams / 1000 : '', 'kg', 'step="0.01"')}`;
  else if (type === 'temp') body = `<label>${en ? 'Temperature' : '體溫'}</label>${bigNum('f-temp', r.tempC || '36.8', '°C', 'step="0.1" min="34" max="43"')}
    <label>${en ? 'Method' : '量度方式'}</label>${chips('method', ['額頭', '耳溫', '腋下', '肛溫'], r.method || '額頭')}
    <p class="muted">${en ? '≥38.0°C is fever, 37.5–37.9°C watch. Under 3 months with fever: seek care promptly. Record only, not a diagnosis.'
      : '≥38.0°C 為發燒，37.5–37.9°C 為留意；3 個月以下嬰兒發燒應盡快求醫。本紀錄不能代替診斷。'}</p>`;
  sheet(`${sheetHead(type, t(type === 'medicine' ? 'med' : type))}${body}
    ${type === 'sleep' && !existing ? '' : `<label>${en ? 'Time' : '時間'}</label>${dtControl(r.occurredAt)}
    <button class="primary" data-act="saveRec" data-type="${type}" data-id="${r.id || ''}">${t('save')}</button>`}
    ${existing ? `<button class="danger" data-act="deleteRec" data-id="${r.id}">${t('del')}</button>` : ''}
    <button class="ghost" data-act="close">${t('cancel')}</button>`);
}
async function saveRec(type, id) {
  const b = baby();
  const old = S.records.find(r => r.id === id);
  const r = { ...(old || {}), id: id || uid(), type, babyId: type === 'pump' ? null : b.id,
    occurredAt: dtValue() || Date.now(),
    createdBy: S.user.uid, createdByName: S.user.name };
  if (type === 'milk') { r.feedType = chipVal('feedType'); r.amountMl = +$('#f-ml').value || null; r.durationMin = +$('#f-min').value || null; r.note = $('#f-note').value; if (r.feedType === 'direct') r.amountMl = null; }
  if (type === 'pee') r.amountLevel = chipVal('amountLevel');
  if (type === 'poop') { r.amountLevel = chipVal('amountLevel'); r.poopColor = chipVal('poopColor'); r.poopHardness = chipVal('poopHardness'); }
  if (type === 'medicine') r.note = $('#f-note').value;
  if (type === 'pump') r.amountMl = +$('#f-ml').value || null;
  if (type === 'weight') r.weightGrams = Math.round((+$('#f-kg').value || 0) * 1000);
  if (type === 'temp') { r.tempC = Math.min(43, Math.max(34, +$('#f-temp').value || 36.8)); r.method = chipVal('method'); }
  if (!id) S.records.push(r); else S.records[S.records.indexOf(old)] = r;
  await store.saveRecord(r); closeSheet(); render();
}
let lastDeleted = null;
function toast(msg, undoRec) {
  const el = $('#toast');
  el.innerHTML = `${esc(msg)}${undoRec ? `<button data-act="undo">${t('undo')}</button>` : ''}`;
  el.classList.remove('hidden');
  lastDeleted = undoRec || null;
  setTimeout(() => el.classList.add('hidden'), 5000);
}

// ---------- import old Muse records ----------
let pendingImport = null;
const IMP_LEVEL = { small: '少', medium: '中', large: '多' };
const IMP_COLOR = { yellow: '黃色', mustard: '芥末色', green: '綠色', brown: '啡色', orange: '橙色', black: '黑色', red: '紅色', white: '白色/灰色', grey: '白色/灰色', gray: '白色/灰色' };
const IMP_HARD = { watery: '水狀', mushy: '糊狀', soft: '軟', formed: '成形', hard: '硬' };
const IMP_METHOD = { forehead: '額頭', ear: '耳溫', armpit: '腋下', rectal: '肛溫' };
function parseImport(raw) {
  const d = raw?.data && typeof raw.data === 'object' ? raw.data : raw;
  if (!d || !Array.isArray(d.records) || !Array.isArray(d.babies) || !d.babies.length)
    throw new Error(lang() === 'en' ? 'Not a BB record export (babies/records missing).' : '不是 BB 紀錄匯出檔（缺少 babies/records）。');
  return d;
}
function importSummary(d) {
  const ts = d.records.map(r => r.occurredAt).filter(Number.isFinite);
  const fmt = t => new Date(t).toLocaleDateString('zh-Hant');
  const names = d.babies.map(b => b.name).join('、');
  return lang() === 'en'
    ? `Baby: ${names} · ${d.records.length} records${ts.length ? ` · ${fmt(Math.min(...ts))} – ${fmt(Math.max(...ts))}` : ''}. Import into family “${S.family.name}”?`
    : `寶寶：${names} · 共 ${d.records.length} 條紀錄${ts.length ? ` · ${fmt(Math.min(...ts))} 至 ${fmt(Math.max(...ts))}` : ''}。匯入家庭「${S.family.name}」？`;
}
async function runImport(d, statusEl) {
  const en = lang() === 'en';
  const babyIdMap = new Map(); // source baby id -> web baby id
  const writes = []; // [collection, docId, data]
  for (const sb of d.babies) {
    const existing = S.babies.find(b => b.name === sb.name && b.birthDate === sb.birthDate);
    const id = existing?.id || `muse-baby-${sb.id}`;
    babyIdMap.set(sb.id, id);
    writes.push(['babies', id, {
      id, name: sb.name, birthDate: sb.birthDate, gender: sb.gender || existing?.gender || 'girl',
      settings: { standardMl: sb.plannedFeedMl ?? 120, formulaIntervalMin: sb.feedIntervalMin ?? 240, breastIntervalMin: 180, standardIntervalMin: sb.feedIntervalMin ?? 240, proportional: sb.adjustFeedByAmount !== false },
    }]);
  }
  const mapBaby = srcId => srcId == null ? (d.babies.length === 1 ? babyIdMap.get(d.babies[0].id) : null) : (babyIdMap.get(srcId) ?? null);
  for (const r of d.records) {
    const type = r.type === 'temperature' ? 'temp' : r.type;
    const rec = { id: `muse-${r.id}`, type, babyId: type === 'pump' ? null : mapBaby(r.babyId),
      occurredAt: r.occurredAt, note: r.note || '', createdBy: S.user.uid, createdByName: S.user.name, importedFrom: 'muse' };
    if (r.feedType) rec.feedType = r.feedType;
    if (r.amountMl != null) rec.amountMl = r.amountMl;
    if (r.durationMin != null) rec.durationMin = r.durationMin;
    if (r.amountLevel) rec.amountLevel = IMP_LEVEL[r.amountLevel] || r.amountLevel;
    if (r.poopColor) rec.poopColor = IMP_COLOR[r.poopColor] || r.poopColor;
    if (r.poopHardness) rec.poopHardness = IMP_HARD[r.poopHardness] || r.poopHardness;
    if (r.weightGrams != null) rec.weightGrams = r.weightGrams;
    if (type === 'temp') { rec.tempC = r.tempC ?? (r.tempTenths != null ? r.tempTenths / 10 : null); rec.method = IMP_METHOD[r.tempMethod] || r.method || '額頭'; }
    if (type === 'sleep') rec.endAt = r.endAt ?? (r.durationMin ? r.occurredAt + r.durationMin * 6e4 : null);
    writes.push(['records', rec.id, rec]);
  }
  const supEntries = d.supplies && typeof d.supplies === 'object'
    ? (('formulaBrand' in d.supplies || 'formulaStage' in d.supplies || 'diaperSize' in d.supplies)
      ? [[d.babies[0].id, d.supplies]] : Object.entries(d.supplies)) : [];
  for (const [srcId, s] of supEntries) {
    const bid = babyIdMap.get(isNaN(+srcId) ? srcId : +srcId) ?? babyIdMap.get(srcId);
    if (!bid || !s || s.configured === false) continue;
    writes.push(['supplies', bid, {
      brand: s.formulaBrand ?? s.brand ?? 'HiPP 喜寶', stage: s.formulaStage ?? s.stage ?? 1,
      diaperSize: s.diaperSize ?? 'S', cans: s.formulaUnopenedCans ?? s.cans ?? null,
      openedPct: s.formulaOpenPercent ?? s.openedPct ?? 100, packs: s.diaperPacks ?? s.packs ?? null,
      perPack: s.diapersPerPack ?? s.perPack ?? 74, loose: s.diaperPieces ?? s.loose ?? 0,
      clothing: s.clothingSize ?? s.clothing ?? '',
    }]);
  }
  for (const p of d.purchases || [])
    writes.push(['purchases', `muse-purchase-${p.id}`, { id: `muse-purchase-${p.id}`, babyId: mapBaby(p.babyId),
      cans: p.cans ?? 1, price: p.price ?? null, note: p.note || '', at: p.at ?? p.occurredAt ?? p.purchasedAt ?? Date.now() }]);
  for (const h of d.heights || [])
    writes.push(['heights', `muse-height-${h.id}`, { id: `muse-height-${h.id}`, babyId: mapBaby(h.babyId),
      cm: h.cm ?? h.heightCm, at: h.at ?? h.occurredAt ?? h.measuredAt ?? Date.now() }]);
  let done = 0;
  for (let i = 0; i < writes.length; i += 400) {
    const batch = fb.writeBatch(fb.db);
    for (const [col, id, data] of writes.slice(i, i + 400))
      batch.set(fb.doc(fb.db, 'families', S.family.id, col, id), data);
    await batch.commit();
    done += Math.min(400, writes.length - i);
    if (statusEl) statusEl.textContent = en ? `Importing… ${done}/${writes.length}` : `匯入中… ${done}/${writes.length}`;
  }
  if (d.settings?.pumpIntervalMin) {
    S.family.settings = { ...famSettings(), pumpIntervalMin: d.settings.pumpIntervalMin };
    await store.saveFamily();
  }
  pref.babyId = babyIdMap.get(d.babies[0].id); savePref();
  return { records: d.records.length, total: writes.length };
}

function settingsSheet() {
  const b = baby(), bs = babySettings(b), fs = famSettings();
  sheet(`<h3>${t('settings')} · ${esc(b.name)}</h3>
  ${babyForm(b)}
  <h3>${lang() === 'en' ? 'Feeding timing' : '餵奶計時'}</h3>
  <label>${lang() === 'en' ? 'Standard amount ml' : '標準奶量 ml'}</label><input id="s-stdml" type="number" value="${bs.standardMl}">
  <label>${lang() === 'en' ? 'Formula interval (minutes)' : '配方奶間隔（分鐘）'}</label><input id="s-formulamin" type="number" value="${bs.formulaIntervalMin}">
  <label>${lang() === 'en' ? 'Breast milk interval (minutes, bottled & direct)' : '人奶間隔（分鐘，樽裝母乳及親餵）'}</label><input id="s-breastmin" type="number" value="${bs.breastIntervalMin}">
  <label><input type="checkbox" id="s-prop" ${bs.proportional ? 'checked' : ''} style="width:auto"> ${lang() === 'en' ? 'Scale next feed by amount (capped at that milk interval)' : '按奶量比例調整下次餵奶（封頂為該奶類間隔）'}</label>
  <label>媽媽泵奶間隔（分鐘）</label><input id="s-pumpmin" type="number" value="${fs.pumpIntervalMin}">
  <label><input type="checkbox" id="s-alarm" ${pref.alarm !== false ? 'checked' : ''} style="width:auto"> App 開啟時鬧鐘響鈴</label>
  <button class="primary" data-act="saveSettings">${t('save')}</button>
  <h3>🔔 ${lang() === 'en' ? 'Push reminder alarm' : '推播提醒鬧鐘'}</h3>
  ${isPushConfigured ? `
  <p class="muted">${lang() === 'en'
    ? 'Install this app to the home screen (PWA) and allow notifications: feeding/pumping reminders arrive as push notifications even when the app is closed, with vibration. Sound follows system notification settings and cannot bypass silent / Do Not Disturb like a native alarm clock.'
    : '將 App 加入主畫面（PWA）並允許通知後，餵奶／泵奶提醒會以推播送達，App 關閉亦會響鈴震動。鈴聲跟隨系統通知設定，無法如原生鬧鐘般穿透靜音／勿擾模式。'}</p>
  <p class="muted">${lang() === 'en' ? 'This device' : '此裝置'}：${esc(pushStatusText())}</p>
  <button class="primary" data-act="enablePush">${lang() === 'en' ? 'Enable push on this device' : '在此裝置啟用推播'}</button>
  <button class="ghost" data-act="testPush">${lang() === 'en' ? 'Send test notification' : '發送測試通知'}</button>
  <label><input type="checkbox" id="push-on" ${fs.push.enabled ? 'checked' : ''} style="width:auto"> ${lang() === 'en' ? 'Enable reminders for the family' : '啟用全家提醒'}</label>
  <label>${lang() === 'en' ? 'Lead minutes' : '提前分鐘'}</label>${chips('pushLead', ['5', '10', '15', '30'], String(fs.push.leadMin || 15))}
  <button class="primary" data-act="savePush">${t('save')}</button>`
  : `<p class="muted">${lang() === 'en'
    ? 'Push is unavailable in local demo mode. Fill in firebase-config.js (including the Web Push VAPID public key) and sign in to enable it.'
    : '本機示範模式無法使用推播。填寫 firebase-config.js（包括 Web Push VAPID 公開金鑰）並登入後即可啟用。'}</p>
  <button class="primary" disabled>${lang() === 'en' ? 'Enable push on this device' : '在此裝置啟用推播'}</button>
  <button class="ghost" disabled>${lang() === 'en' ? 'Send test notification' : '發送測試通知'}</button>`}
  <h3 id="import-head">📥 ${lang() === 'en' ? 'Import old records' : '匯入舊紀錄'}</h3>
  ${fb ? `<p class="muted">${lang() === 'en'
    ? 'Choose a JSON export from the old Muse BB app. Records are written into this family; re-importing the same file will not create duplicates.'
    : '選擇舊 Muse「BB 紀錄」匯出的 JSON 檔案，紀錄會寫入目前家庭；重複匯入同一檔案不會產生重複紀錄。'}</p>
  <input type="file" id="import-file" accept=".json,application/json">
  <p class="muted" id="import-status"></p>
  <button class="primary hidden" id="import-confirm" data-act="importConfirm">${lang() === 'en' ? 'Confirm import' : '確認匯入'}</button>`
  : `<p class="muted">${lang() === 'en'
    ? 'Import is unavailable in local demo mode. Sign in and join a family first, then import here.'
    : '本機示範模式無法匯入。請先登入並加入家庭，再在此匯入。'}</p>
  <button class="primary" disabled>${lang() === 'en' ? 'Import old records' : '匯入舊紀錄'}</button>`}
  <h3>${lang() === 'en' ? 'Family' : '家庭'}</h3>
  <p class="muted">${esc(S.family.name)}${S.family.inviteCode ? ` · 邀請碼 <b>${esc(S.family.inviteCode)}</b>` : ''}<br>
  成員：${Object.values(S.family.members || {}).map(esc).join('、')}</p>
  <button class="ghost" data-act="close">${t('cancel')}</button>`);
}
function switcherSheet() {
  sheet(`<h3>${lang() === 'en' ? 'Switch baby' : '切換寶寶'}</h3>
  <div class="reclist">${S.babies.map(b => `<button class="rrow" data-act="pickBaby" data-id="${b.id}"><span class="rmain"><span class="rtitle">${esc(b.name)}</span><span class="rmeta">${ageText(b)} · ${b.gender === 'boy' ? '♂ ' + t('boy') : '♀ ' + t('girl')}</span></span>${baby()?.id === b.id ? '<span class="qbadge ok inline">✓</span>' : ''}</button>`).join('')}</div>
  <button class="ghost" data-act="addBaby">＋ ${lang() === 'en' ? 'Add baby (twins/triplets)' : '新增寶寶（雙胞胎/三胞胎）'}</button>
  <button class="ghost" data-act="close">${t('cancel')}</button>`);
}
function suppliesSheet() {
  const b = baby(), sup = supOf(b);
  sheet(`<h3>${lang() === 'en' ? 'Supplies & stock' : '物資與存貨'}</h3>
  <label>奶粉品牌</label><input id="sup-brand" value="${esc(sup.brand)}">
  <label>段數</label>${chips('supStage', ['1', '2', '3'], String(sup.stage))}
  <label>尿片尺碼</label>${chips('supSize', ['NB', 'S', 'M', 'L', 'XL'], sup.diaperSize)}
  <label>未開奶粉（罐，留空＝未設定）</label><input id="sup-cans" type="number" value="${sup.cans ?? ''}">
  <label>已開一罐剩餘 %</label><input id="sup-opened" type="number" value="${sup.openedPct}">
  <label>尿片（包，留空＝未設定）</label><input id="sup-packs" type="number" value="${sup.packs ?? ''}">
  <label>每包片數</label><input id="sup-perpack" type="number" value="${sup.perPack}">
  <label>散片</label><input id="sup-loose" type="number" value="${sup.loose}">
  <label>現用衣服尺寸</label><input id="sup-cloth" value="${esc(sup.clothing)}" placeholder="例如 3–6M">
  <button class="primary" data-act="saveSupplies">${t('save')}</button>
  <button class="ghost" data-act="close">${t('cancel')}</button>`);
}

// ---------- soothing sounds (Web Audio, synthesized) ----------
const sound = { ctx: null, gain: null, nodes: [], playing: false, kind: pref.soundKind || 'white', timer: null };
function soundHtml() {
  const kinds = [['white', '白噪音'], ['pink', '粉紅噪音'], ['rain', '雨聲'], ['heartbeat', '心跳'], ['lullaby', '搖籃曲']];
  return `<h3>🎵 ${lang() === 'en' ? 'Soothing sounds' : '安撫音樂'}</h3>
  <div class="chips">${kinds.map(([k, lb]) => `<button class="chip ${sound.kind === k ? 'on' : ''}" data-act="soundKind" data-k="${k}">${lb}</button>`).join('')}</div>
  <label>音量</label><input type="range" min="0" max="100" value="${pref.soundVol ?? 40}" data-act-input="soundVol">
  <label>定時停止</label>${chips('soundTimer', ['不限', '15', '30', '60'], pref.soundTimer || '不限')}
  <button class="ghost" data-act="soundToggle">${sound.playing ? '停止音樂' : '播放音樂'}</button>
  <p class="muted">只在 App 開啟時播放；請保持音量適中，勿將裝置貼近寶寶耳朵。</p>`;
}
function stopSound() {
  sound.nodes.forEach(n => { try { n.stop ? n.stop() : clearInterval(n); } catch {} });
  sound.nodes = []; sound.playing = false; clearTimeout(sound.timer);
}
function playSound() {
  stopSound();
  sound.ctx ||= new (window.AudioContext || window.webkitAudioContext)();
  const ctx = sound.ctx; ctx.resume();
  sound.gain = ctx.createGain(); sound.gain.gain.value = (pref.soundVol ?? 40) / 100 * 0.5;
  sound.gain.connect(ctx.destination);
  const noise = (type) => {
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = type === 'pink' ? (last + 0.02 * w) / 1.02 : w; d[i] = type === 'pink' ? last * 3.5 : w * 0.6; }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    if (type === 'rain') { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; src.connect(f); f.connect(sound.gain); }
    else src.connect(sound.gain);
    src.start(); sound.nodes.push(src);
  };
  if (sound.kind === 'heartbeat') {
    const thump = () => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = 55; g.gain.setValueAtTime(0.9, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.18); o.connect(g); g.connect(sound.gain); o.start(); o.stop(ctx.currentTime + 0.2); };
    thump(); sound.nodes.push(setInterval(() => { thump(); setTimeout(thump, 220); }, 950));
  } else if (sound.kind === 'lullaby') {
    const notes = [392, 330, 330, 349, 294, 294, 262, 294, 330, 349, 392, 392, 392]; // Brahms lullaby phrase
    let i = 0;
    const play = () => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = notes[i++ % notes.length]; g.gain.setValueAtTime(0.5, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.7); o.connect(g); g.connect(sound.gain); o.start(); o.stop(ctx.currentTime + 0.75); };
    play(); sound.nodes.push(setInterval(play, 750));
  } else noise(sound.kind);
  sound.playing = true;
  const mins = parseInt(pref.soundTimer);
  if (mins) sound.timer = setTimeout(() => { stopSound(); render(); }, mins * 6e4);
}

// ---------- in-app alarm ----------
let alarmState = { snoozeUntil: 0, ringing: false, lastRing: 0 };
function ringOnce() {
  try {
    const ctx = sound.ctx ||= new (window.AudioContext || window.webkitAudioContext)(); ctx.resume?.();
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = 880; g.gain.value = 0.25; o.connect(g); g.connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + 0.6);
  } catch {}
  navigator.vibrate?.([300, 150, 300]);
}
function checkAlarm() {
  const bar = $('#alarmbar'); if (!bar || !baby()) return;
  if (pref.alarm === false || Date.now() < alarmState.snoozeUntil) { bar.innerHTML = ''; return; }
  const nf = nextFeed(babyRecords(baby().id), babySettings(baby()));
  const np = nextPump(S.records, famSettings().pumpIntervalMin);
  const due = [nf && nf.dueAt <= Date.now() && ['milk', t('nextFeed')], np && np.dueAt <= Date.now() && ['pump', t('nextPump')]].filter(Boolean)[0];
  if (!due) { bar.innerHTML = ''; alarmState.ringing = false; return; }
  bar.innerHTML = `<div class="alarm">⏰ ${due[1]} ${fmtTime(due[0] === 'milk' ? nf.dueAt : np.dueAt)}
    <button data-act="alarmStop">停止</button><button data-act="alarmSnooze" data-m="5">延後 5 分</button>
    <button data-act="alarmSnooze" data-m="10">延後 10 分</button>
    <button data-act="quick" data-type="${due[0]}">立即記錄</button></div>`;
  if (Date.now() - alarmState.lastRing > 6e4) { alarmState.lastRing = Date.now(); if (sound.gain) sound.gain.gain.value *= 0.2; ringOnce(); }
}
setInterval(() => { if (S.family && baby()) { checkAlarm(); if (S.tab === 'home') render(); } }, 30000);

// ---------- actions ----------
document.addEventListener('click', async e => {
  if (S.menuOpen && !e.target.closest('.menuwrap')) { S.menuOpen = false; render(); }
  const chip = e.target.closest('[data-chip]');
  if (chip) { chip.parentElement.querySelectorAll('.chip').forEach(c => c.classList.remove('on')); chip.classList.add('on'); return; }
  const el = e.target.closest('[data-act]'); if (!el) return;
  const act = el.dataset.act, b = baby();
  try {
    if (act === 'login' || act === 'register') return authAction(act);
    if (act === 'createFamily' || act === 'joinFamily') return familyAction(act);
    if (act === 'logout') return fb.signOut(fb.auth);
    if (act === 'tab') { S.tab = el.dataset.tab; render(); }
    if (act === 'filter') { S.filter = el.dataset.f; render(); }
    if (act === 'milkType') { pref.milkType = el.dataset.v; savePref(); render(); }
    if (act === 'feedMode') { pref.feedMode = el.dataset.v; savePref(); render(); }
    if (act === 'ageToggle') { pref.ageDays = !pref.ageDays; savePref(); render(); }
    if (act === 'switcher') switcherSheet();
    if (act === 'pickBaby') { pref.babyId = el.dataset.id; savePref(); closeSheet(); render(); }
    if (act === 'addBaby') sheet(`<h3>新增寶寶</h3>${babyForm()}`);
    if (act === 'saveBaby') {
      const nb = { id: el.dataset.id || uid(), name: $('#b-name').value.trim() || '寶寶', birthDate: $('#b-birth').value, gender: chipVal('gender'), settings: b && el.dataset.id === b.id ? b.settings : {} };
      const i = S.babies.findIndex(x => x.id === nb.id);
      i >= 0 ? S.babies[i] = nb : S.babies.push(nb);
      pref.babyId = nb.id; savePref(); await store.saveBaby(nb); closeSheet(); render();
    }
    if (act === 'deleteBaby') {
      if (!confirm('確定刪除此寶寶及其設定？紀錄將保留但不再顯示。')) return;
      S.babies = S.babies.filter(x => x.id !== el.dataset.id);
      pref.babyId = S.babies[0]?.id; savePref(); await store.deleteBaby(el.dataset.id); closeSheet(); render();
    }
    if (act === 'menu') { S.menuOpen = !S.menuOpen; render(); }
    if (act === 'lang') { pref.lang = el.dataset.v; savePref(); S.menuOpen = false; render(); }
    if (act === 'h12') { pref.h12 = el.dataset.v === '1'; savePref(); S.menuOpen = false; render(); }
    if (act === 'settings') { S.menuOpen = false; settingsSheet(); }
    if (act === 'importJump') { S.menuOpen = false; settingsSheet(); setTimeout(() => document.getElementById('import-head')?.scrollIntoView({ behavior: 'smooth' }), 50); }
    if (act === 'alarmTest') { S.menuOpen = false; ringOnce(); setTimeout(render, 80); }
    if (act === 'alarmToggle') { pref.alarm = pref.alarm === false; savePref(); render(); }
    if (act === 'alarmStop') { alarmState.snoozeUntil = Date.now() + 5 * 6e4; checkAlarm(); }
    if (act === 'alarmSnooze') { alarmState.snoozeUntil = Date.now() + (+el.dataset.m) * 6e4; checkAlarm(); }
    if (act === 'saveSettings') {
      b.settings = { standardMl: +$('#s-stdml').value || 120, formulaIntervalMin: +$('#s-formulamin').value || 240, breastIntervalMin: +$('#s-breastmin').value || 180, standardIntervalMin: +$('#s-formulamin').value || 240, proportional: $('#s-prop').checked };
      S.family.settings = { ...famSettings(), pumpIntervalMin: +$('#s-pumpmin').value || 240 };
      pref.alarm = $('#s-alarm').checked; savePref();
      await store.saveBaby(b); await store.saveFamily(); toast('已儲存'); render();
    }
    if (act === 'savePush') {
      S.family.settings = { ...famSettings(), push: { enabled: $('#push-on').checked, leadMin: +chipVal('pushLead') || 15 } };
      await store.saveFamily(); toast(lang() === 'en' ? 'Push settings saved' : '已儲存推播設定'); render();
    }
    if (act === 'importConfirm' && pendingImport) {
      const statusEl = $('#import-status'); el.disabled = true;
      try {
        const res = await runImport(pendingImport, statusEl);
        pendingImport = null;
        if (statusEl) statusEl.textContent = lang() === 'en'
          ? `✅ Imported ${res.records} records (${res.total} documents). Re-importing will not duplicate.`
          : `✅ 已匯入 ${res.records} 條紀錄（共 ${res.total} 個文件）。重複匯入不會產生重複。`;
        el.classList.add('hidden'); render();
      } catch (err) {
        el.disabled = false;
        if (statusEl) statusEl.textContent = (lang() === 'en' ? 'Import failed: ' : '匯入失敗：') + err.message;
      }
    }
    if (act === 'enablePush') { await enablePush(); settingsSheet(); }
    if (act === 'testPush') { await testPush(); }
    if (act === 'mlPick') { const i = $('#f-ml'); if (i) i.value = el.dataset.ml; }
    if (act === 'medPick') { const i = $('#f-note'); if (i) i.value = el.dataset.v; }
    if (act === 'quick') quickSheet(el.dataset.type);
    if (act === 'editRec') { const r = S.records.find(x => x.id === el.dataset.id); if (r) quickSheet(r.type, r); }
    if (act === 'saveRec') saveRec(el.dataset.type, el.dataset.id || null);
    if (act === 'deleteRec') {
      const r = S.records.find(x => x.id === el.dataset.id);
      S.records = S.records.filter(x => x.id !== r.id);
      await store.deleteRecord(r.id); closeSheet(); render(); toast('已刪除', r);
    }
    if (act === 'undo' && lastDeleted) { S.records.push(lastDeleted); await store.saveRecord(lastDeleted); lastDeleted = null; $('#toast').classList.add('hidden'); render(); }
    if (act === 'sleepStart' || act === 'sleepStartMusic') {
      const r = { id: uid(), type: 'sleep', babyId: b.id, occurredAt: Date.now(), endAt: null, createdBy: S.user.uid, createdByName: S.user.name };
      S.records.push(r); await store.saveRecord(r);
      if (act === 'sleepStartMusic') playSound();
      closeSheet(); render();
    }
    if (act === 'wake') {
      const r = S.records.find(x => x.id === el.dataset.id); r.endAt = Date.now();
      await store.saveRecord(r); stopSound(); closeSheet(); render();
    }
    if (act === 'soundKind') { sound.kind = el.dataset.k; pref.soundKind = sound.kind; savePref(); if (sound.playing) playSound(); quickSheet('sleep'); }
    if (act === 'soundToggle') { pref.soundTimer = chipVal('soundTimer'); savePref(); sound.playing ? stopSound() : playSound(); quickSheet('sleep'); render(); }
    if (act === 'calcPlan') { S.calcMl = +el.dataset.ml; render(); }
    if (act === 'applyInterval') {
      b.settings = { ...babySettings(b), formulaIntervalMin: +el.dataset.min, standardIntervalMin: +el.dataset.min };
      await store.saveBaby(b); toast('已套用建議間隔'); render();
    }
    if (act === 'editSupplies') suppliesSheet();
    if (act === 'saveSupplies') {
      const num = id => { const v = $(id).value; return v === '' ? null : +v; };
      await store.saveSupplies(b.id, { brand: $('#sup-brand').value, stage: +chipVal('supStage'), diaperSize: chipVal('supSize'),
        cans: num('#sup-cans'), openedPct: +$('#sup-opened').value || 0, packs: num('#sup-packs'),
        perPack: +$('#sup-perpack').value || 74, loose: +$('#sup-loose').value || 0, clothing: $('#sup-cloth').value });
      closeSheet(); render();
    }
    if (act === 'stockAdj') {
      const sup = supOf(b); sup[el.dataset.k] = (sup[el.dataset.k] || 0) + (+el.dataset.d);
      await store.saveSupplies(b.id, sup); render();
    }
    if (act === 'addHeight') sheet(`<h3>記錄身高</h3><label>身高 cm</label><input id="h-cm" type="number" step="0.1"><button class="primary" data-act="saveHeight">${t('save')}</button><button class="ghost" data-act="close">${t('cancel')}</button>`);
    if (act === 'saveHeight') { const h = { id: uid(), babyId: b.id, cm: +$('#h-cm').value, at: Date.now() }; S.heights.push(h); await store.saveHeight(h); closeSheet(); render(); }
    if (act === 'delHeight') { S.heights = S.heights.filter(h => h.id !== el.dataset.id); await store.deleteHeight(el.dataset.id); render(); }
    if (act === 'addPurchase') sheet(`<h3>新增買入</h3><label>罐數</label><input id="p-cans" type="number" value="1">
      <label>總價 MOP（可留空）</label><input id="p-price" type="number"><label>備註</label><input id="p-note">
      <label><input type="checkbox" id="p-stock" checked style="width:auto"> 同時加入存貨</label>
      <button class="primary" data-act="savePurchase">${t('save')}</button><button class="ghost" data-act="close">${t('cancel')}</button>`);
    if (act === 'savePurchase') {
      const p = { id: uid(), babyId: b.id, cans: +$('#p-cans').value || 1, price: +$('#p-price').value || null, note: $('#p-note').value, at: Date.now() };
      S.purchases.push(p); await store.savePurchase(p);
      if ($('#p-stock').checked) { const sup = supOf(b); sup.cans = (sup.cans || 0) + p.cans; await store.saveSupplies(b.id, sup); }
      closeSheet(); render();
    }
    if (act === 'delPurchase') { S.purchases = S.purchases.filter(p => p.id !== el.dataset.id); await store.deletePurchase(el.dataset.id); render(); }
    if (act === 'close') closeSheet();
  } catch (err) { toast('錯誤：' + err.message); }
});
document.addEventListener('change', async e => {
  if (e.target.id !== 'import-file') return;
  const statusEl = $('#import-status'), confirmBtn = $('#import-confirm');
  pendingImport = null; confirmBtn?.classList.add('hidden');
  const file = e.target.files?.[0]; if (!file) return;
  try {
    pendingImport = parseImport(JSON.parse(await file.text()));
    if (statusEl) statusEl.textContent = importSummary(pendingImport);
    confirmBtn?.classList.remove('hidden');
  } catch (err) {
    if (statusEl) statusEl.textContent = (lang() === 'en' ? 'Cannot read file: ' : '無法讀取檔案：') + err.message;
  }
});
document.addEventListener('change', async e => {
  if (e.target.id === 'nutri-formula') {
    pref.formulaId = e.target.value; savePref();
    const f = FORMULAS.find(x => x.id === pref.formulaId), b = baby();
    if (f && b) await store.saveSupplies(b.id, Object.assign(supOf(b), { brand: f.brand }));
    render();
  }
  if (e.target.id === 'nutri-ml') { S.nutriMl = Math.max(0, +e.target.value || 0); render(); }
});
document.addEventListener('input', e => {
  const k = e.target.dataset.actInput; if (!k) return;
  if (k === 'calcMl') { S.calcMl = +e.target.value; render(); }
  if (k === 'soundVol') { pref.soundVol = +e.target.value; savePref(); if (sound.gain) sound.gain.gain.value = pref.soundVol / 100 * 0.5; }
});


// ---------- Web Push (FCM) ----------
let swReg = null;
const pushSupported = () => 'serviceWorker' in navigator && 'Notification' in window && 'PushManager' in window;
function pushStatusText() {
  if (!pushSupported()) return lang() === 'en' ? 'not supported in this browser (install the PWA first)' : '此瀏覽器不支援（請先加入主畫面安裝 PWA）';
  const perm = Notification.permission;
  if (pref.pushOn && perm === 'granted') return lang() === 'en' ? 'enabled ✓' : '已啟用 ✓';
  return lang() === 'en' ? `permission: ${perm}` : `通知權限：${perm === 'granted' ? '已允許' : perm === 'denied' ? '已拒絕（請到系統設定開啟）' : '未詢問'}`;
}
async function registerSW() {
  // Relative path: scope stays under the GitHub Pages project path (/baby-record-web/).
  swReg = await navigator.serviceWorker.register('firebase-messaging-sw.js');
  return swReg;
}
async function enablePush() {
  if (!isPushConfigured) { toast('尚未設定 Firebase / VAPID'); return; }
  if (!pushSupported()) { toast(lang() === 'en' ? 'Push not supported here' : '此裝置/瀏覽器不支援推播'); return; }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') { toast(lang() === 'en' ? 'Notification permission denied' : '未獲通知權限'); return; }
  const reg = await registerSW();
  const msgM = await import('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging.js');
  const messaging = msgM.getMessaging(fb.app);
  const token = await msgM.getToken(messaging, { vapidKey, serviceWorkerRegistration: reg });
  if (!token) { toast(lang() === 'en' ? 'No push token' : '未能取得推播 token'); return; }
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))]
    .map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 32);
  const platform = /iphone|ipad|ipod/i.test(navigator.userAgent) ? 'ios' : /android/i.test(navigator.userAgent) ? 'android' : 'web';
  await fb.setDoc(fb.doc(fb.db, 'families', S.family.id, 'devices', hash),
    { uid: S.user.uid, token, platform, ua: navigator.userAgent.slice(0, 200), enabled: true, updatedAt: Date.now() });
  pref.pushOn = true; savePref();
  msgM.onMessage(messaging, payload => { // foreground: show as notification too
    const d = payload.data || {};
    reg.showNotification(d.title || '🍼 BB 紀錄', { body: d.body || '', icon: 'icon.svg', tag: d.tag, requireInteraction: true, vibrate: [300, 150, 300], data: d });
  });
  toast(lang() === 'en' ? 'Push enabled on this device ✓' : '此裝置已啟用推播 ✓');
}
async function testPush() {
  if (!pushSupported()) { toast(lang() === 'en' ? 'Push not supported here' : '此裝置/瀏覽器不支援推播'); return; }
  if (Notification.permission !== 'granted') { toast(lang() === 'en' ? 'Enable push first' : '請先啟用推播'); return; }
  const reg = swReg || await registerSW();
  await reg.showNotification('🔔 BB 紀錄測試通知', {
    body: lang() === 'en' ? 'Notifications work on this device.' : '此裝置通知正常，餵奶／泵奶提醒會以此形式送達。',
    icon: 'icon.svg', tag: 'bb-test', requireInteraction: true, vibrate: [300, 150, 300, 150, 600],
    actions: [{ action: 'record', title: '立即記錄' }, { action: 'snooze', title: '延後 5 分鐘' }],
  });
}

// ---------- init ----------
if (isConfigured) initFirebase().catch(e => { $('#app').innerHTML = `<div class="auth"><p class="warn">Firebase 初始化失敗：${esc(e.message)}</p></div>`; });
else { localLoad(); render(); }
