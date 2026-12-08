# 開發與測試

## 基線與部署

正式網址：https://ryan97-ai.github.io/fishing-paradise/ 。GitHub V1.0 原始基線 `2ddd3b6f5f656045b9c50ade279870ad6fddec6b`。development 從 V1.4.1 完整 ZIP 直接整合，不經 V1.3；備份分支為 backup/development-before-v1.4.1。ZIP SHA-256：4517ac5db6750dbd2f13505dbe5c7a46e8699ae4b7c4ab68a106845be4cd8153。

`development` 用於開發，不改 GitHub Pages 設定、不自動部署。GitHub 上的分支和 Actions 產物皆按公開專案處理。正式更新須先測試並得到擁有者批准。

## 雲端或本機啟動

需 Node.js 24（見 .nvmrc）。先用 `node -v` 和 `npm -v` 確認，已安裝就不用重裝。GitHub Actions 會自行配置，無需開 Windows。

```sh
git clone --branch development https://github.com/ryan97-ai/fishing-paradise.git
cd fishing-paradise
npm ci
npx playwright install --only-shell chromium
npm test
```

雲端 Linux 若缺系統套件，使用 `npx playwright install --with-deps --only-shell chromium`（需系統安裝權限）。受管環境已有 Chromium 時可指定 `CHROMIUM_EXECUTABLE_PATH`，但優先使用 Playwright 的固定版本。Windows PowerShell 若阻擋 npm/npx 腳本可用 `npm.cmd`／`npx.cmd`。

`npm start` 開啟 http://127.0.0.1:4173/fishing-paradise/ 。平時開發用瀏覽器，不直接修改正式站。跑 `npm test` 前先停掉手動啟動的同埠服務，測試會自行啟停隔離伺服器。

- `npm test`：桌機 Chromium 和 Chromium 的手機觸控模擬。涵蓋首頁、教學、畫質、返回、蓄力、拋竿、候魚、提竿、張力、捕獲、獎勵、錯過提竿和重開；檢查 JS、console 和失敗網路請求。測試用固定亂數和時鐘，避免只等任意秒數。
- `npm run test:screenshots`：擷取兩種視口的首頁及垂釣 HUD。PNG 在 `test-results/`，HTML 報告在 `playwright-report/`。需要時用 `npx playwright show-report`。不修改真實遊戲存檔；每個案例使用新的瀏覽器情境。
- `Actions → Playwright game tests`：只測 development push 或以 development 為目標的 PR；一個標準 Linux runner、10 分鐘上限、取消同分支過期工作，報告保留 3 天。不用付費 runner、排程、Pages 部署或外部 API。[GitHub 免費用量說明](https://docs.github.com/en/actions/concepts/billing-and-usage)。
- 手機模擬不是 Safari 或實機。後續發布前應用 iPhone Safari、Android Chrome 檢查安全區、長按、旋轉與手感。

## 渲染技術評估

- **現在：Canvas 2D + DOM。** `main.js` 驅動 `FishingEngine` 和 `SceneRenderer`；先保留這條路。若要做可替換介面，先把引擎用到的尺寸、竿尖、水線與效果事件經明確介面提供，避免玩法綁死在某個渲染器。
- **PixiJS：2D 半寫實釣魚的候選。** 先做一個獨立湖面原型，試魚精靈、光影、涟漪與貼圖批次；DOM HUD 與釣魚狀態不動。和 Canvas 2D 在同一場景比較載入、幀時間、低畫質與回收 GPU 資源的表現。有明顯收益才整合。[PixiJS renderer](https://pixijs.com/guides/components/renderers/)
- **Three.js：獨立的第一人稱 3D 潛水原型。** 用單獨入口、GLB 模型、透視相機與水下霧，桌機滑鼠與手機觸控分開驗證；只共享魚種資料與設計資產，不直接共用 Canvas、輸入狀態機或渲染迴圈。裝置不支援時保留 2D 遊戲選項。[Three.js WebGLRenderer](https://threejs.org/docs/#api/en/renderers/WebGLRenderer)
- 目前兩個套件都不安裝、不替換渲染器、不開發新玩法。

## V1.4.1 整合交接

- 當前驗收以 Node Playwright 在真實 HTTP 文件上執行，沒有用內嵌 HTML 或替換 localStorage。兩種視口測試捕獲、出售、商店、圖鑑、重開頁面和水面遮蔽。
- Python 版原測試及結果保留於 tests，原始文件存於 docs/upstream/v1.4.1；Python 版不是 CI，也不能用來證明原生存檔。新驗收記錄見 TEST_REPORT.md。
- V1.4.1 現行魚／景素材目錄為 assets/fish、assets/images。原 assets/game 管理目錄留作未來擴充；不要任意移動檔案或改畫風。
- 手機試玩專用部署只放遊戲 HTML、CSS、JS 與遊戲素材；不帶測試資料或修改 GitHub Pages。存檔按網站隔離，正式站與試玩不共用。

## V1.5 測試及交接

`npm test` 覆蓋原有湖泊玩法及獨立海洋原型；`npm run test:screenshots` 只執行含截圖的遊戲情境。上游已封存於 `docs/upstream/v1.5/`（其中 Python 腳本僅作為來源參考，日常開發用 Node Playwright）。正式網站與私人預覽分離，CI 不做部署。
