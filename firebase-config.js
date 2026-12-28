// TODO: 填入你自己 Firebase 專案的設定（Firebase 主控台 → 專案設定 → 你的應用程式 → 網頁）。
// 未填寫（仍為 PLACEHOLDER）時，App 會以本機模式（localStorage）運行，方便先試用介面。
// 注意：此設定本身不是密鑰，可公開；資料安全由 firestore.rules 保障。
export const firebaseConfig = {
  apiKey: 'AIzaSyB355Ky5opZZqlFes1zvsVPTDh_iHg0B5U',
  authDomain: 'baby-record-9a8db.firebaseapp.com',
  projectId: 'baby-record-9a8db',
  storageBucket: 'baby-record-9a8db.firebasestorage.app',
  messagingSenderId: '764540633571',
  appId: '1:764540633571:web:19fb5423df49d426dd60d6',
};
// Web Push 公開金鑰：Firebase 主控台 → 專案設定 → Cloud Messaging →
// 網頁推播憑證 → 產生金鑰組，複製「公開金鑰」填在此處（不是密鑰）。
export const vapidKey = 'BIIfqTmd7ZwTyfP1oRV1Bn1MbxGBTRzW_484Ve9Wea860UC1I8t_E7aIaOkEOqEEtgvUdGDmEVg57toFnaBn_q8';
export const isConfigured = !firebaseConfig.apiKey.includes('PLACEHOLDER');
export const isPushConfigured = isConfigured && !vapidKey.includes('PLACEHOLDER');
