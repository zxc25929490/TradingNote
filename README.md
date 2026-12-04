# TradingNote

交易紀錄與分析網站，由四個彼此連動的系統組成，全部是純前端（HTML／CSS／JavaScript），資料存在瀏覽器的 localStorage。

`app/` 是整合版入口：一個 Mac 風格的 App 外殼，用一條側欄（總覽、交易、復盤、分析、策略與規則、工具）把四個系統的頁面放在一起，可中英切換、可安裝成手機／桌面 App（PWA），也能用 Tauri 包成桌面程式。

## 資料夾結構

```
TradingNote/
├── app/                整合版 App 外殼（Mac 風格、中英切換、PWA manifest 與 service worker）
├── src-tauri/          Tauri 2 桌面 App 設定（視窗顯示 dist/ 的 app/）
├── live-system/        實盤中樞：帳戶總覽、交易紀錄｜進階：週月績效、統計分析、斷點、帳戶與目標、下單工具
│   └── data/trades.js  內建的實盤交易資料（由 data/source 的 Excel 轉出）
├── research-system/    歷史回測：研究總覽、回測紀錄｜進階：規則與錯誤、策略版本、TP 模擬、導師分析
├── review-system/      實盤復盤：復盤工作台｜進階：復盤結論
├── analysis-system/    差異分析：三層診斷、執行落差、差異紀錄、Monte Carlo｜進階：策略與 Edge
├── challenge-system/   挑戰 Lab：用目前的實盤交易模擬 prop 挑戰（多階段過關機率、所需天數、風險敏感度、資金帳戶）
├── shared/             四個系統共用的模組（見下表）
├── functions/api/      Cloudflare Pages Function：雲端同步 API（/api/sync）
├── server/             同步 API 的邏輯：D1 存取、Cloudflare Access 驗證
├── docs/               部署說明（cloudflare-deploy.md）
├── mt4/                MT4 Expert Advisor：把實盤交易與價格路徑匯出成可匯入的 CSV
├── tradingnote-site/   線上網站（Next.js）；public/ 底下是上面四個系統的副本，請勿直接修改
├── scripts/
│   ├── build-pages.mjs 產生 Cloudflare Pages 的輸出（dist/）
│   ├── sync-site.mjs   把四個系統與 shared/ 同步到 tradingnote-site/public/
│   └── test.mjs        執行全部測試
└── data/
    ├── source/         原始 Excel（實盤、回測樣本）
    └── backups/        網站匯出的備份 JSON / CSV / ZIP
```

每個系統的側欄只常駐主線頁面，少用的頁面收在預設收合的「進階」群組；性質相同的頁面合成一頁，用頂端分頁切換（`shared/page-tabs.js`）。

每個系統資料夾的慣例：`index.html` 入口、`app.js` 主程式、`*.css` 樣式、`tests/*.test.mjs` 測試。

## shared/ 模組

| 檔案 | 用途 |
|---|---|
| `stats.js` | 純統計函式：信賴區間、t 檢定、Sharpe／SQN、回撤、Monte Carlo 存活率、交叉表等 |
| `backtest-r.js` | 回測 R 的唯一定義：研究紀錄存「最大到達 R」，一律經這裡換算成已實現 R |
| `partial-exit.js` | 分批出場設定與 R 換算 |
| `review-loop.js` | 復盤閉環分析：錯誤成本排名、月度趨勢、改善行動追蹤 |
| `cloud-sync.js` | 跨裝置雲端同步（Cloudflare D1）；沒有同步 API 時自動停用 |
| `sidebar.js/.css` | 共用側欄：分組摺疊、窄條模式、手機版頂端列與抽屜選單 |
| `responsive.css` | 研究／復盤／差異分析系統的手機版版面 |
| `cursor-fx.js/.css` | 滑鼠特效 |
| `system-transition.js/.css` | 系統之間切換的轉場 |
| `i18n.js` | 中英切換：語言存在 `tradingnote.lang`，英文模式依字典翻譯頁面文字，未收錄的字維持中文 |
| `embed.js` | 頁面放進 App 外殼時隱藏自己的側欄，並依外殼指定顯示哪一頁 |

## 常用指令

```bash
node scripts/test.mjs
```

```bash
node scripts/sync-site.mjs
```

修改任何系統或 `shared/` 後，先跑同步再 commit；`shared/tests/site-sync.test.mjs` 會在副本過期時失敗。

## 本機預覽

```bash
python -m http.server 8765
```

然後開啟 `http://localhost:8765/app/index.html`（整合版）或 `http://localhost:8765/live-system/index.html`（單一系統）。直接用 `file://` 開啟也可以，但部分瀏覽器會限制 localStorage。

## 手機與桌面 App

- **手機（PWA）**：照 [docs/cloudflare-deploy.md](docs/cloudflare-deploy.md) 部署後，用手機開網址 → 分享 →「加入主畫面」（iPhone Safari）或「安裝應用程式」（Android Chrome）。打開就是全螢幕 App，底部是分頁列；離線時用快取開啟。
- **桌面（Tauri）**：需要 Node.js 與 Rust。第一次執行 `cargo install tauri-cli --version "^2"`，之後：
  - 開發：先 `python -m http.server 8777`，再 `cargo tauri dev`
  - 打包：`cargo tauri build`（會先跑 `node scripts/build-pages.mjs`，安裝檔在 `src-tauri/target/release/bundle/`）
  - 桌面 App 的資料存在 App 自己的儲存空間，與瀏覽器分開；雲端同步要另外指定 API 網址（尚未做）。

## 資料儲存

所有資料都在瀏覽器 localStorage（同一網域的四個系統共用）。換電腦或清除瀏覽資料前，請先在實盤中樞「資料管理 → 完整備份」匯出，存到 `data/backups/`。

部署到 Cloudflare Pages 後，資料會透過 D1 在電腦、手機之間自動同步，並以 Cloudflare Access 限定只有你能登入。步驟見 [docs/cloudflare-deploy.md](docs/cloudflare-deploy.md)。

## 帳戶、資金與復原

- 實盤中樞頂端可新增／切換帳戶；各帳戶獨立保存名稱、幣別、初始資金與可選的挑戰規則。舊資料保留在原帳戶，既有斷點不會自動按券商帳號拆分。
- 「帳戶設定」可登記入金、出金／分潤、正負資金調整，也可作廢紀錄或移轉整個斷點。移轉與更改幣別不會自動換匯。
- 帳戶餘額＝初始資金＋本帳戶全部交易淨損益＋有效資金異動。同一交易的歷史副本只計一次；所選交易績效另受篩選控制。金額曲線含資金異動，R、回撤績效及挑戰判定排除資金異動；餘額不含未平倉浮動損益，同日資金異動計於日結。
- 修改歷史保留升級後的實盤變更與交易復盤修改，可逐次復原。資料後來若再被更動，會阻止直接復原；完整備份仍須定期匯出。多分頁的獨立修改會合併，同筆衝突會阻止儲存並提示重新檢查。
- 雲端同步的同筆衝突會保留本機與雲端版本並暫停該項同步；由側欄「同步明細」選擇版本。過大的資料仍保留在待同步清單，修正後可重試。
- 完整備份版本 6 包含帳戶、資金流水與修改歷史，也支援舊版備份移轉。帳戶切換選擇保留在目前裝置。
