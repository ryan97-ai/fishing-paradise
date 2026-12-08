# 悠然釣境 V1.4.1
首頁及每次開始垂釣皆預設水面，水下及剖面可由視角按鈕切換；水面不繪製魚群，但魚群模擬持續進行。四種魚共用紋理渲染器。
解壓後開啟 index.html，或使用單一 HTML 版。部署時上傳根目錄內容至獨立開發分支，勿直接覆蓋正式站。
長按操作鈕或空白鍵蓄力、放開拋竿；咬餌時提竿，按住收線、放開洩力。魚獲入袋後出售才增加金幣。
測試詳見 TEST_REPORT.md；素材來源詳見 ASSETS_LICENSE.md。

## 開發分支

Node.js 24：`npm ci`、`npm start`。測試：`npx playwright install --only-shell chromium` 後執行 `npm test`。詳見 [DEVELOPMENT.md](DEVELOPMENT.md) 及 [TEST_REPORT.md](TEST_REPORT.md)。正式站不由 `development` 部署。
