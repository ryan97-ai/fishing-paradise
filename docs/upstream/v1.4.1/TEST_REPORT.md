# V1.4.1 測試與差距分析
2026-12-08；Playwright Chromium 1440×810 與手機模擬 390×844，DPR 2。將相同 HTML/CSS/JS/素材內嵌測試，加入狀態觀察與記憶體存檔替身。截圖為實際執行畫面。

- desktop: startup PASS
- desktop: settings, views, shop, collection PASS
- desktop: cast PASS
- desktop: bite, fight, catch, sell and storage serialization via test shim PASS
- desktop: page errors and missing assets: []
- mobile: startup PASS
- mobile: settings, views, shop, collection PASS
- mobile: cast PASS
- mobile: bite timeout, retry PASS
- mobile: page errors and missing assets: []
- JS 語法檢查通過。
- 水面預設狀態及三視角切換有斷言；首頁及湖面截圖可查驗無魚。
- 本次自然隨機捕獲為吳郭魚，未獨立驗證鯽魚完整捕獲流程。
- 未完成真實手機、Safari、HTTP 正式部署及跨重整原生存檔測試。

## 目標差距
水面資訊揭露已調整。原有湖景為半寫實背景，與目標照片級光照、水波、立體魚竿仍有差距。鯽魚暫用鯉魚衍生紋理，雖統一畫風但仍需真正獨立鯽魚原畫；原素材放大仍略模糊。魚類仍是2D變形，非3D模型。

執行 `python tests/browser_smoke.py` 重現，需 Python Playwright 及 Chromium。
