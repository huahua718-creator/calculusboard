/**
 * Physics Calculus Blackboard - Gemini 多模態視覺 API 階梯陣列服務
 * 依據使用者指定的最新模型偵測與候選降級邏輯：
 * 1. gemini-flash-lite-latest  (強制優先選用 Lite，速度快、省額度)
 * 2. dynamicModel              (動態偵測到的最新版 Flash 模型)
 * 3. gemini-flash-latest       (Standard Flash 最新版，高辨識率)
 * 4. gemini-3.6-flash          (新世代強大模型備援)
 * 5. gemini-2.5-flash          (保底備援)
 */

class UserSemanticError extends Error {
  constructor(message, errorType) {
    super(message);
    this.name = 'UserSemanticError';
    this.errorType = errorType;
  }
}

class GeminiService {
  constructor() {
    this.apiKey = localStorage.getItem('physics_blackboard_gemini_api_key') || '';
    this.detectedModel = null;
  }

  setApiKey(key) {
    this.apiKey = (key || '').trim().replace(/^["']|["']$/g, '');
    localStorage.setItem('physics_blackboard_gemini_api_key', this.apiKey);
  }

  getApiKey() {
    return this.apiKey;
  }

  /**
   * 取得最新 Flash 模型名稱 (使用者指定邏輯，適配瀏覽器 fetch)
   */
  async getLatestFlashModelName() {
    const defaultModel = "gemini-flash-lite-latest"; // 💡 預設值為有效模型
    if (!this.apiKey) return defaultModel;

    const listUrl = `https://generativelanguage.googleapis.com/v1beta/models?key=${this.apiKey}`;

    try {
      const response = await fetch(listUrl);
      if (!response.ok) {
        console.warn(`取得模型清單 HTTP ${response.status}，使用預設值: ${defaultModel}`);
        return defaultModel;
      }

      const result = await response.json();
      if (result.models && Array.isArray(result.models)) {
        const flashModels = result.models
          .filter(m => {
            const name = (m.name || '').toLowerCase();
            const hasGen = m.supportedGenerationMethods && m.supportedGenerationMethods.includes("generateContent");
            const isFlash = name.includes("flash");

            // 💡 排除 TTS(語音)、Image(生圖)、Computer-Use 等不適合純 OCR 辨識的模型
            const isExcluded = name.includes("tts") || name.includes("image") || name.includes("computer-use") || name.includes("omni") || name.includes("exp");
            return hasGen && isFlash && !isExcluded;
          })
          .map(m => m.name.replace("models/", ""));

        if (flashModels.length > 0) {
          // 自然排序：版號新、數字大的排在最前面
          flashModels.sort((a, b) => b.localeCompare(a, undefined, { numeric: true, sensitivity: 'base' }));
          console.log(`🤖 自動選擇的最佳 Flash 模型: [${flashModels[0]}]`);
          this.detectedModel = flashModels[0];
          return flashModels[0];
        }
      }
    } catch (err) {
      console.warn("⚠️ 取得模型清單失敗，使用預設值: " + err.toString());
    }

    return defaultModel;
  }

  /**
   * 取得階梯候選清單 (依據使用者指定之邏輯與排序)
   */
  async getCandidateModels() {
    const dynamicModel = await this.getLatestFlashModelName();
    const candidateModels = Array.from(new Set([
      "gemini-flash-lite-latest",  // 1. 強制優先選用 Lite（速度快、省額度）
      dynamicModel,                // 2. 動態偵測到的最新版 Flash 模型
      "gemini-flash-latest",       // 3. Standard Flash 最新版 (高辨識率)
      "gemini-3.6-flash",          // 4. 新世代強大模型備援
      "gemini-2.5-flash"           // 5. 保底備援
    ].filter(Boolean)));

    return candidateModels;
  }

  /**
   * 建構提示詞 (System Prompt) 規範 (依 SRS 3.2)
   */
  getSystemPrompt() {
    return `你是一個物理大屏教學與符號代數反解專家。請仔細分析黑板手寫圖片：
1. 色彩感知：
   - 提取使用「黃色（Yellow）」標記或書寫的變數符號，指定為【自變數（橫軸）】。
   - 提取使用「紅色（Red）」標記或書寫的變數符號，指定為【依變數（縱軸）】。
   - 其餘白色書寫的字母一律視為【物理常數】。
2. 符號代數反解（Algebraic Inversion）：
   - 將方程式重新移項整理，化為「依變數 = f(自變數)」之純顯式函數形式。
   - 若遇到平方根多解，預設取具有物理意義之正實數分支。
3. 語法轉換（Math.js 規範）：
   - 自變數一律替換為小寫字母 'x'。
   - 嚴格補齊所有隱含的乘號 '*'（例如寫成 2 * x，絕對不可寫成 2x）。
   - 指數次方使用 '^'。
4. 尺度正規化（Scale Normalization）：
   - 為所有常數指定合理的教學演示數值（例如萬有引力、氣體或電容公式，給予適合圖形顯示之常數）。
   - 給定合適的 x_range 與 y_range 視野。

異常情況回傳規則：
- 若畫面中完全沒有黃色或紅色筆跡，或找不到明確的自變數與依變數標記，請在 error_type 填寫 "MISSING_VARIABLE"，並提供 error_message: "請使用黃色筆標記自變數（橫軸）、紅色筆標記依變數（縱軸）"。
- 若公式為超越方程式無法解析移項，請填寫 error_type: "TRANSCENDENTAL", error_message: "此公式為超越方程式，無法直接移項解析解，請手動簡化為顯式型態"。

嚴格回傳標準 JSON 物件，不得夾帶額外文字或 Markdown 標籤。`;
  }

  /**
   * 執行影像分析與階梯降級辨識
   * @param {string} imageBase64 - 黑板快照 Base64 字串
   * @param {Function} onStatusUpdate - 狀態回報回呼 (level, modelName)
   * @returns {Promise<Object>} 解析出的結構化物理數學規格物件
   */
  async analyzeBlackboard(imageBase64, onStatusUpdate = null) {
    if (!this.apiKey) {
      throw new Error('尚未設定 Gemini API Key！請點擊右下角「⚙️ 設定」輸入金鑰，或直接使用下方「課堂驗收用例示範」快速體驗。');
    }

    if (onStatusUpdate) onStatusUpdate('probing', '正在取得最新可用之 Flash 模型清單...');
    const candidateModels = await this.getCandidateModels();
    console.log('候選階梯模型清單:', candidateModels);

    const errorLogs = [];
    const base64Data = imageBase64.replace(/^data:image\/(png|jpeg|jpg);base64,/, '').replace(/\s/g, '');

    // 依序嘗試候選模型
    for (let i = 0; i < candidateModels.length; i++) {
      const model = candidateModels[i];
      const level = i + 1;
      if (onStatusUpdate) {
        onStatusUpdate(`level_${level}`, `正在以 Level ${level} [${model}] 進行視覺辨識與代數反解...`);
      }

      try {
        const result = await this.callGeminiAPI(model, base64Data);
        if (result) {
          if (onStatusUpdate) {
            onStatusUpdate('success', `成功由 [${model}] 完成符號代數反解！`);
          }
          return result;
        }
      } catch (err) {
        // 若為使用者操作層級的導引 (例如未標黃/紅筆)，此乃 AI 成功辨識並給出的提示，直接中斷降級並呈現給使用者！
        if (err instanceof UserSemanticError) {
          throw err;
        }

        console.warn(`Level ${level} [${model}] 呼叫未成功:`, err.message);
        errorLogs.push(`[${model}]: ${err.message}`);

        // 若為 API Key 明確無效 (400 / 403 API_KEY_INVALID)，無需繼續浪費嘗試其他模型
        if (err.message.includes('API_KEY_INVALID') || err.message.includes('API key not valid')) {
          throw new Error('Gemini API Key 無效，請確認金鑰是否正確填寫（或至 Google AI Studio 重新生成）。');
        }
      }
    }

    const summary = errorLogs.slice(0, 4).join('\n');
    throw new Error(`所有 Gemini 候選模型皆呼叫失敗，可能原因：\n1. API Key 權限不足或過期\n2. 網路連線阻擋 Google API\n\n【詳細診斷】\n${summary}`);
  }

  /**
   * 呼叫單一 Gemini 模型端點 (標準 REST 協議)
   */
  async callGeminiAPI(modelName, base64Data) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${this.apiKey}`;

    // 嚴格依照 Google Gemini REST API 規格：使用 inline_data 與 mime_type (snake_case)
    const requestBody = {
      contents: [
        {
          role: 'user',
          parts: [
            { text: this.getSystemPrompt() },
            {
              inline_data: {
                mime_type: 'image/jpeg',
                data: base64Data
              }
            }
          ]
        }
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.1
      }
    };

    let response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(requestBody)
      });
    } catch (networkErr) {
      throw new Error(`網路連線異常: ${networkErr.message}`);
    }

    if (!response.ok) {
      let errText = `HTTP ${response.status}`;
      try {
        const errJson = await response.json();
        if (errJson && errJson.error && errJson.error.message) {
          errText = `HTTP ${response.status}: ${errJson.error.message}`;
        }
      } catch (e) {
        errText = await response.text();
      }
      throw new Error(errText);
    }

    const json = await response.json();
    const candidate = json.candidates && json.candidates[0];
    if (!candidate || !candidate.content || !candidate.content.parts || !candidate.content.parts[0]) {
      throw new Error('Gemini API 未回傳有效分析內容');
    }

    let rawText = candidate.content.parts[0].text.trim();

    // 提取標準 JSON 區塊 (容錯處理，避免 Markdown 標記干擾)
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error('模型未回傳符合 JSON 規格之資料');
    }

    let parsed;
    try {
      parsed = JSON.parse(jsonMatch[0]);
    } catch (parseErr) {
      throw new Error('JSON 解析異常: ' + parseErr.message);
    }

    // 檢查業務邏輯異常 (AI 給出之課堂導引)
    if (parsed.error_type === 'MISSING_VARIABLE') {
      throw new UserSemanticError(
        parsed.error_message || '【教學導引】請使用黃色筆標記自變數（橫軸）、紅色筆標記依變數（縱軸）！',
        'MISSING_VARIABLE'
      );
    }
    if (parsed.error_type === 'TRANSCENDENTAL') {
      throw new UserSemanticError(
        parsed.error_message || '【教學導引】此公式為超越方程式，無法直接移項解析解，請手動簡化為顯式型態。',
        'TRANSCENDENTAL'
      );
    }

    return this.normalizeSchema(parsed);
  }

  /**
   * 正規化欄位名稱與容錯補齊 (支援 camelCase 與 snake_case)
   */
  normalizeSchema(data) {
    const indep = data.independent_var || data.independentVar || 'x';
    const dep = data.dependent_var || data.dependentVar || 'y';
    const origLatex = data.original_formula_latex || data.originalFormulaLatex || `${dep} = f(${indep})`;
    const solvedLatex = data.solved_explicit_latex || data.solvedExplicitLatex || `${dep} = f(${indep})`;
    const exprMathjs = data.expr_mathjs || data.exprMathjs || data.expr || 'x';

    let constants = data.constants || [];
    if (!Array.isArray(constants)) {
      constants = [];
    }

    constants = constants.map(c => ({
      name: c.name || 'k',
      description: c.description || '常數',
      default: typeof c.default === 'number' ? c.default : 1,
      min: typeof c.min === 'number' ? c.min : 0,
      max: typeof c.max === 'number' ? c.max : 20,
      step: typeof c.step === 'number' ? c.step : 0.1
    }));

    let viewWindow = data.view_window || data.viewWindow || {
      x_range: [0, 10],
      y_range: [0, 50]
    };

    if (!Array.isArray(viewWindow.x_range) || viewWindow.x_range.length !== 2) {
      viewWindow.x_range = [0, 10];
    }
    if (!Array.isArray(viewWindow.y_range) || viewWindow.y_range.length !== 2) {
      viewWindow.y_range = [0, 50];
    }

    return {
      original_formula_latex: origLatex,
      independent_var: indep,
      dependent_var: dep,
      solved_explicit_latex: solvedLatex,
      expr_mathjs: exprMathjs,
      constants: constants,
      view_window: viewWindow
    };
  }

  /**
   * 取得標準驗收測試用例靜態結構（供離線教學、快速示範使用）
   */
  getPresetData(caseNumber) {
    if (caseNumber === 1) {
      // 用例 1：萬有引力定律
      return {
        original_formula_latex: 'F = G \\frac{M m}{r^2}',
        independent_var: 'r',
        dependent_var: 'M',
        solved_explicit_latex: 'M = \\frac{F r^2}{G m}',
        expr_mathjs: '(F / (G * m)) * x^2',
        constants: [
          { name: 'F', description: '萬有引力 (Force)', default: 10, min: 1, max: 50, step: 1 },
          { name: 'G', description: '引力常數比例 (Gravitational Const)', default: 1, min: 0.1, max: 5, step: 0.1 },
          { name: 'm', description: '測試受引天體質量 (Mass m)', default: 2, min: 0.5, max: 10, step: 0.5 }
        ],
        view_window: {
          x_range: [0, 8],
          y_range: [0, 80]
        }
      };
    } else if (caseNumber === 2) {
      // 用例 2：理想氣體方程式 (等溫過程)
      return {
        original_formula_latex: 'P V = n R T',
        independent_var: 'V',
        dependent_var: 'P',
        solved_explicit_latex: 'P = \\frac{n R T}{V}',
        expr_mathjs: '(n * R * T) / x',
        constants: [
          { name: 'n', description: '莫耳數 (Moles)', default: 2, min: 0.5, max: 10, step: 0.5 },
          { name: 'R', description: '氣體常數比例 (Gas Const)', default: 8.31, min: 1, max: 15, step: 0.1 },
          { name: 'T', description: '絕對溫度 (Temperature K)', default: 3, min: 1, max: 10, step: 0.5 }
        ],
        view_window: {
          x_range: [0.5, 12],
          y_range: [0, 60]
        }
      };
    } else if (caseNumber === 3) {
      // 用例 3：電容器儲能公式
      return {
        original_formula_latex: 'U = \\frac{1}{2} C V^2',
        independent_var: 'V',
        dependent_var: 'U',
        solved_explicit_latex: 'U = \\frac{1}{2} C V^2',
        expr_mathjs: '0.5 * C * x^2',
        constants: [
          { name: 'C', description: '電容量 (Capacitance Farad)', default: 4, min: 0.5, max: 20, step: 0.5 }
        ],
        view_window: {
          x_range: [0, 10],
          y_range: [0, 100]
        }
      };
    }
    return null;
  }
}

window.GeminiService = GeminiService;
window.UserSemanticError = UserSemanticError;
