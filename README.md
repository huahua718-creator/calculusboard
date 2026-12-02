# 智慧型大屏物理函數黑板 (Physics Calculus Blackboard)

> 依據系統需求規格書 (SRS v1.0.0) 完整實作之大屏觸控微積分與物理方程式反解教學系統。

---

## 🌟 核心特色與架構

1. **上下 45% / 55% 課堂黃金視角切分**：
   - **上方 45%**：幾何圖表與物理數值監控區（主函數曲線、導函數聯動圖、切線斜率 $m$、黎曼積分面積 $\int f(x)\mathrm{d}x$、物理常數實時滑桿）。
   - **下方 55%**：深墨綠手寫黑板（`#132218`），具備 `touch-action: none;` 防誤觸特性與大面積水平書寫畫布。

2. **嚴格筆刷語意色盤**：
   - **白色粉筆 (`#FFFFFF`, 4px)**：方程式本文、物理常數、算符。
   - **黃色標記筆 (`#FFEB3B`, 6px)**：**自變數（橫軸 $X$）**。
   - **紅色標記筆 (`#FF1744`, 6px)**：**依變數（縱軸 $Y$）**。
   - **大板擦 (40px)**：局部清除 (`destination-out`)。
   - **全板清除 / 復原 / 重做**：支援歷史軌跡復原。

3. **Gemini 多模態視覺 API 智慧階梯候選清單**：
   - **優先 1**：`gemini-flash-lite-latest`（速度快、極度節省配額額度）。
   - **優先 2**：動態線上偵測到的最新版 Flash 模型（過濾排除 TTS、Image、Computer-Use 等非 OCR 模型，依自然版本排序優先選擇）。
   - **優先 3**：`gemini-flash-latest`（Standard Flash 最新版，高辨識精準度）。
   - **優先 4**：`gemini-3.6-flash`（新世代強大模型備援）。
   - **優先 5**：`gemini-2.5-flash`（保底備援）。
   - 同時嚴格使用 Google REST API 標準之 `inline_data` (snake_case) 協議，並支援多重容錯 JSON 解析與語意導引防呆。

4. **微積分幾何渲染引擎**：
   - **符號求導**：`math.derivative(f, 'x')`。
   - **數值定積分**：複合梯形法 Composite Trapezoidal Rule ($N = 200$，運算 $< 1\,\mathrm{ms}$，達 60fps 順暢動態渲染)。
   - **雙圖垂直貫穿光標 (Crosshair Link)**：上圖切線斜率為零（極值點）時，垂線精確交於下圖導函數的 $Y=0$ 基準線。

5. **課堂驗收用例 Presets 支援**：
   - **用例 1：萬有引力定律**：$F = G \frac{M m}{r^2} \implies M(r) = \frac{F r^2}{G m}$（拋物線與質量引力調節）。
   - **用例 2：理想氣體方程式**：$P V = n R T \implies P(V) = \frac{n R T}{V}$（雙曲線等溫過程與氣體作功積分）。
   - **用例 3：電容器儲能公式**：$U = \frac{1}{2} C V^2 \implies U(V) = \frac{1}{2} C V^2$（能量對電壓的變化率為電荷量 $Q = C V$）。

---

## 📁 檔案目錄結構

```text
PhysicsCalculusBlackboard/
├── public/
│   └── index.html           # 主介面 HTML（雙黑板畫布、手寫公式與幾何繪圖）
├── scripts/
│   └── dev-server.js        # 本機 Node.js 伺服器（載入 .env.local 並掛載 /api/* 代理）
├── start.bat                # Windows 一鍵啟動腳本（優先使用 node server.js）
├── package.json             # 專案資訊與啟動腳本
├── .env.example             # 環境變數範本（不含真實金鑰）
├── .gitignore               # 排除 .env.local 與本機暫存，防止金鑰外洩
├── api/
│   ├── status.js            # GET /api/status：回報伺服器是否已內建金鑰
│   ├── models.js            # GET /api/models：後端探測可用 Flash 模型
│   └── analyze.js           # POST /api/analyze：後端代理呼叫 Gemini API
└── lib/
    └── gemini_proxy.js      # 共用 Gemini API 代理邏輯
```

---

## 🚀 啟動方式

### 本機啟動（自動讀取 `.env.local` 內建金鑰）
1. 確認 `.env.local` 中已設定 `GEMINI_API_KEY`（此檔案已被 `.gitignore` 排除，不會提交至 Git）。
2. 執行以下任一方式啟動：
   - 雙擊資料夾內的 `start.bat`
   - 或在終端機執行：
     ```bash
     npm start
     ```
   - 開啟瀏覽器瀏覽 `http://localhost:8080/`，右上角會顯示「**API 已內建**」，即可直接使用 AI 辨識！

---

## ☁️ GitHub 與 Vercel 佈署安全設定

本專案透過 `/api/status`、`/api/models` 與 `/api/analyze` Serverless Functions 在後端安全讀取 `GEMINI_API_KEY`，金鑰**不會出現在瀏覽器原始碼或 Git 歷史紀錄中**：

1. **推送到 GitHub**：
   - `.gitignore` 已排除 `.env`、`.env.*`（保留 `.env.example`）與 `.vercel`。
   - 建立 GitHub repo 並 `git push` 前，可用 `git status` 確認 `.env.local` 未被追蹤。
2. **佈署到 Vercel**：
   - 在 Vercel Project Settings → **Environment Variables** 新增：
     - Name: `GEMINI_API_KEY`
     - Value: 您的 Google Gemini API Key（勾選 Secret / Production & Preview）
   - 佈署完成後，訪客可直接使用 AI 辨識功能而無需看到或輸入金鑰；若有個人金鑰需求，也可從右上角「⚙️ API 已內建」視窗選填覆寫。
