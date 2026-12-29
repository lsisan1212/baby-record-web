# BB 紀錄（Web 版）

與 Muse 版「BB 紀錄」功能一致的獨立 Web App：GitHub Pages 託管前端，
Firebase（Authentication + Firestore）提供帳戶（profile）與家庭共用紀錄。
爸爸媽媽各自註冊帳戶、加入同一家庭，即共用同一份紀錄並即時同步，
紀錄會顯示輸入者名稱。

功能：四分頁（首頁／紀錄／計算／物資）、多寶寶切換（雙胞胎/三胞胎，
泵奶共用）、快速記錄（餵奶/小便/大便/睡眠+安撫音樂/AD/藥物/泵奶/體重/體溫）、
配方奶（預設 4 小時）與人奶（預設 3 小時）分開間隔、按奶量比例調整（封頂為該奶類間隔）、今日統計、7 日圖表、餵奶計算器、
物資/存貨/奶粉統計、繁體/English、12/24 小時、App 開啟時鬧鐘、
推播提醒鬧鐘（Web Push / Firebase Cloud Messaging，App 關閉亦送達）。

## 設定步驟

### 1. Firebase
1. 到 [Firebase 主控台](https://console.firebase.google.com/) 建立專案（免費 Spark 方案足夠）。
2. **Authentication** → 啟用「電子郵件/密碼」登入。
3. **Firestore Database** → 建立資料庫（正式模式），然後在「規則」分頁貼上本 repo 的 `firestore.rules` 內容並發布。
4. 專案設定 → 新增網頁應用程式，複製設定值填入 `firebase-config.js`（取代 `PLACEHOLDER`），
   並將同一組設定填入 `firebase-messaging-sw.js` 頂部。此設定不是密鑰，可公開提交；
   資料安全由 Firestore 規則保障（只有家庭成員可讀寫）。
5. 專案設定 → **Cloud Messaging** → 網頁推播憑證 → 產生金鑰組，
   複製「公開金鑰」填入 `firebase-config.js` 的 `vapidKey`。
6. 專案設定 → 服務帳戶 → 產生新的私密金鑰，下載 JSON（下一步用作 GitHub Secret，切勿提交到 repo）。

### 2. GitHub
1. 建立 repo 並推送本專案（建議 private；GitHub Pages 免費方案需 public repo，
   或使用 GitHub Pro 的 private Pages。程式碼公開不影響資料安全）。
2. Repo → Settings → Pages → Source 選「GitHub Actions」。推送到 `main` 後自動部署。
3. Repo → Settings → Secrets and variables → Actions，新增：
   - `FIREBASE_SERVICE_ACCOUNT`：上一步下載的服務帳戶 JSON 全文（推播排程使用）。

### 3. 使用
1. 開啟 Pages 連結，註冊帳戶 → 建立家庭 → 得到邀請碼。
2. 太太註冊後輸入邀請碼，即加入同一家庭共用紀錄。
3. iPhone/Android 瀏覽器可「加入主畫面」當 App 使用（PWA），並在設定啟用推播提醒（見下）。

## 推播提醒鬧鐘（Web Push）

餵奶（按奶量比例計時）／泵奶到期前 5/10/15/30 分鐘（預設 15，設定內可改），
向全家已登記裝置發送推播通知；GitHub Actions 每 5 分鐘檢查一次
（最短間隔為 5 分鐘且可能延遲），同一到期只發一次，已過期不補發。

### Android
1. 用 Chrome 開啟 Pages 連結 → 選單「加入主畫面」安裝 PWA。
2. 登入後到設定 →「在此裝置啟用推播」，允許通知權限。
3. 之後即使 App 關閉，提醒亦會以通知送達並震動（通知附「立即記錄／延後 5 分鐘」按鈕）；
   可先按「發送測試通知」確認此裝置通知正常。
4. 注意：鈴聲與震動跟隨系統通知設定，**無法如原生鬧鐘般穿透靜音／勿擾模式**；
   如需夜間必響，請將此 App 通知設為重要／允許勿擾例外（系統設定 → 應用程式通知）。

### iPhone / iPad
iOS 16.4 或以上：用 Safari 開啟連結 → 分享 →「加入主畫面」，再從主畫面圖示開啟 App，
登入後在設定啟用推播並允許通知。未安裝到主畫面時，iOS 不支援網頁推播。

爸爸媽媽各自在自己裝置啟用一次，即可同時收到提醒。

## 本機示範模式

`firebase-config.js` 未填寫時，App 以 localStorage 本機模式運行（頂部有提示橫額），
可先試用全部介面；資料只存在該裝置，不會同步。

## 開發

無需建置步驟，任何靜態伺服器即可：`python3 -m http.server` 後開啟 `http://localhost:8000`。
純邏輯測試：`node --test tests/logic.test.mjs`。
