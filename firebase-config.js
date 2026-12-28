// TODO: 填入你自己 Firebase 專案的設定（Firebase 主控台 → 專案設定 → 你的應用程式 → 網頁）。
// 未填寫（仍為 PLACEHOLDER）時，App 會以本機模式（localStorage）運行，方便先試用介面。
// 注意：此設定本身不是密鑰，可公開；資料安全由 firestore.rules 保障。
export const firebaseConfig = {
  apiKey: 'PLACEHOLDER',
  authDomain: 'PLACEHOLDER.firebaseapp.com',
  projectId: 'PLACEHOLDER',
  storageBucket: 'PLACEHOLDER.appspot.com',
  messagingSenderId: 'PLACEHOLDER',
  appId: 'PLACEHOLDER',
};
// Web Push 公開金鑰：Firebase 主控台 → 專案設定 → Cloud Messaging →
// 網頁推播憑證 → 產生金鑰組，複製「公開金鑰」填在此處（不是密鑰）。
export const vapidKey = 'PLACEHOLDER_VAPID_PUBLIC_KEY';
export const isConfigured = !firebaseConfig.apiKey.includes('PLACEHOLDER');
export const isPushConfigured = isConfigured && !vapidKey.includes('PLACEHOLDER');
