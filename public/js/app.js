/**
 * Physics Calculus Blackboard - 主應用控制器
 * 串接黑板書寫、Gemini 視覺反解、微積分運算與雙圖渲染
 */

document.addEventListener('DOMContentLoaded', () => {
  // 1. 初始化各核心模組
  const blackboardCanvas = document.getElementById('blackboard-canvas');
  const upperCanvas = document.getElementById('upper-plot-canvas');
  const lowerCanvas = document.getElementById('lower-plot-canvas');

  const blackboard = new Blackboard(blackboardCanvas);
  const calculusEngine = new CalculusEngine();
  const plotRenderer = new PlotRenderer(upperCanvas, lowerCanvas, calculusEngine);
  const geminiService = new GeminiService();

  // 儲存當前物理數據與常數狀態
  let currentPhysicsData = null;
  let currentConstants = {};

  // 2. 數值儀表聯動更新
  plotRenderer.onMetricsUpdate = (metrics) => {
    updateGauges(metrics);
  };

  function updateGauges(m) {
    const x0Elem = document.getElementById('gauge-x0');
    const y0Elem = document.getElementById('gauge-y0');
    const slopeElem = document.getElementById('gauge-slope');
    const areaElem = document.getElementById('gauge-area');
    const rangeElem = document.getElementById('gauge-range');

    if (x0Elem) x0Elem.textContent = m.x0.toFixed(2);
    if (y0Elem) y0Elem.textContent = m.y0 !== null ? m.y0.toFixed(2) : '無定義';
    if (slopeElem) slopeElem.textContent = m.slope !== null ? m.slope.toFixed(3) : '無定義';
    if (areaElem) areaElem.textContent = m.isValidArea ? m.area.toFixed(3) : '含有奇異點';
    if (rangeElem) rangeElem.textContent = `[${m.intA.toFixed(1)}, ${m.intB.toFixed(1)}]`;
  }

  // 3. 工具列筆刷切換
  const toolButtons = document.querySelectorAll('.tool-btn');
  toolButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      toolButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const tool = btn.dataset.tool;
      blackboard.setTool(tool);
    });
  });

  // 撤銷、重做、清空
  document.getElementById('btn-undo').addEventListener('click', () => blackboard.undo());
  document.getElementById('btn-redo').addEventListener('click', () => blackboard.redo());
  document.getElementById('btn-clear').addEventListener('click', () => {
    if (confirm('確定要清空黑板所有書寫內容嗎？')) {
      blackboard.clear();
      showToast('黑板已清除');
    }
  });

  // 全螢幕切換 (智慧大屏觸控模式)
  const btnFullscreen = document.getElementById('btn-fullscreen');
  btnFullscreen.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(err => {
        console.warn('全螢幕請求被拒絕:', err);
      });
    } else {
      document.exitFullscreen();
    }
  });

  // 4. 驗收範例 Presets 快速載入
  const presetSelect = document.getElementById('preset-selector');
  presetSelect.addEventListener('change', (e) => {
    const val = parseInt(e.target.value, 10);
    if (!isNaN(val) && val > 0) {
      loadPreset(val);
      e.target.value = ''; // 重置選單
    }
  });

  function loadPreset(caseNum) {
    showToast(`正在載入驗收用例 ${caseNum}...`);
    blackboard.drawPresetCase(caseNum);
    const presetData = geminiService.getPresetData(caseNum);
    if (presetData) {
      applyPhysicsData(presetData);
      showToast(`用例 ${caseNum} 載入成功！`);
    }
  }

  // 5. 執行 AI 解析按鈕「✨ 解析並繪圖」
  const btnAnalyze = document.getElementById('btn-analyze');
  const analyzeSpinner = document.getElementById('analyze-spinner');
  const analyzeBtnText = document.getElementById('analyze-btn-text');

  btnAnalyze.addEventListener('click', async () => {
    // 檢查是否有 API Key
    if (!geminiService.getApiKey()) {
      openSettingsModal('尚未輸入 Gemini API Key！請在此輸入您的金鑰，或可直接選擇上方「驗收教學用例」快速體驗。');
      return;
    }

    setAnalyzingState(true);
    const snapshotBase64 = blackboard.getSnapshotBase64();

    try {
      const data = await geminiService.analyzeBlackboard(snapshotBase64, (level, msg) => {
        showStatusBanner(msg, 'info');
      });

      applyPhysicsData(data);
      showStatusBanner(`解析成功！依變數 ${data.dependentVar} 已反解為 ${data.independentVar} 之函數`, 'success');
      showToast('方程式代數反解與微積分圖形繪製完成！');
    } catch (err) {
      console.error('AI 解析失敗:', err);
      showStatusBanner(err.message, 'error');
      // 特殊導引提示
      alert('【AI 解析提示】\n' + err.message);
    } finally {
      setAnalyzingState(false);
    }
  });

  function setAnalyzingState(isBusy) {
    btnAnalyze.disabled = isBusy;
    if (isBusy) {
      analyzeSpinner.classList.remove('hidden');
      analyzeBtnText.textContent = '分析中...';
    } else {
      analyzeSpinner.classList.add('hidden');
      analyzeBtnText.textContent = '✨ 解析並繪圖';
    }
  }

  // 6. 應用結構化物理資料至數學引擎與圖形渲染器
  function applyPhysicsData(data) {
    currentPhysicsData = data;

    // A. 渲染 LaTeX 公式標題
    renderLatexFormulas(data);

    // B. 設定變數與常數初始值
    currentConstants = {};
    if (Array.isArray(data.constants)) {
      data.constants.forEach(c => {
        currentConstants[c.name] = c.default !== undefined ? c.default : 1;
      });
    }

    // C. 設定數學運算式
    const result = calculusEngine.setFunction(data.expr_mathjs, currentConstants);
    if (!result.success) {
      showToast('數學表達式解析失敗: ' + result.error, 'error');
      return;
    }

    // D. 配置渲染器視野與變數名稱
    plotRenderer.setVariableNames(data.independent_var, data.dependent_var);
    if (data.view_window) {
      plotRenderer.setRanges(data.view_window.x_range, data.view_window.y_range);
    }

    // E. 動態建立常數滑桿
    buildConstantSliders(data.constants);

    // F. 初始化切點 x0 與積分區間 [a, b] 控制條
    initCalculusControls();

    // G. 觸發重新繪製
    plotRenderer.render();
  }

  /**
   * 使用 KaTeX 渲染原始方程式與移項反解式
   */
  function renderLatexFormulas(data) {
    const origContainer = document.getElementById('latex-original');
    const solvedContainer = document.getElementById('latex-solved');
    const derivativeContainer = document.getElementById('latex-derivative');

    if (window.katex) {
      try {
        window.katex.render(data.original_formula_latex || '', origContainer, { throwOnError: false, displayMode: true });
        window.katex.render(data.solved_explicit_latex || '', solvedContainer, { throwOnError: false, displayMode: true });

        // 導函數 LaTeX
        const dep = data.dependent_var || 'y';
        const indep = data.independent_var || 'x';
        const derivStr = `\\frac{\\mathrm{d}${dep}}{\\mathrm{d}${indep}} = f'(${indep})`;
        window.katex.render(derivStr, derivativeContainer, { throwOnError: false, displayMode: true });
      } catch (e) {
        origContainer.textContent = data.original_formula_latex;
        solvedContainer.textContent = data.solved_explicit_latex;
      }
    } else {
      origContainer.textContent = data.original_formula_latex;
      solvedContainer.textContent = data.solved_explicit_latex;
    }
  }

  /**
   * 動態生成物理常數調節滑桿區
   */
  function buildConstantSliders(constantsList) {
    const container = document.getElementById('constant-sliders-list');
    container.innerHTML = '';

    if (!Array.isArray(constantsList) || constantsList.length === 0) {
      container.innerHTML = '<div class="no-constants">此公式無外部調節常數</div>';
      return;
    }

    constantsList.forEach(c => {
      const item = document.createElement('div');
      item.className = 'constant-slider-item';

      const header = document.createElement('div');
      header.className = 'slider-header';

      const label = document.createElement('span');
      label.className = 'constant-label';
      label.innerHTML = `<strong>${c.name}</strong> <span class="desc">(${c.description || ''})</span>`;

      const valDisplay = document.createElement('span');
      valDisplay.className = 'constant-value';
      valDisplay.textContent = c.default;

      header.appendChild(label);
      header.appendChild(valDisplay);

      const slider = document.createElement('input');
      slider.type = 'range';
      slider.className = 'slider-range';
      slider.min = c.min !== undefined ? c.min : 0;
      slider.max = c.max !== undefined ? c.max : 20;
      slider.step = c.step !== undefined ? c.step : 0.1;
      slider.value = c.default !== undefined ? c.default : 1;

      slider.addEventListener('input', (e) => {
        const val = parseFloat(e.target.value);
        valDisplay.textContent = val;
        currentConstants[c.name] = val;
        calculusEngine.updateConstants(currentConstants);
        plotRenderer.updateDerivativeYRange();
        plotRenderer.render();
      });

      item.appendChild(header);
      item.appendChild(slider);
      container.appendChild(item);
    });
  }

  /**
   * 初始化切點 x0 與積分區間 [a, b] 滑桿
   */
  function initCalculusControls() {
    const sliderX0 = document.getElementById('slider-x0');
    const sliderIntA = document.getElementById('slider-inta');
    const sliderIntB = document.getElementById('slider-intb');

    const [xMin, xMax] = plotRenderer.xRange;
    const step = (xMax - xMin) / 200;

    if (sliderX0) {
      sliderX0.min = xMin;
      sliderX0.max = xMax;
      sliderX0.step = step;
      sliderX0.value = plotRenderer.x0;
      sliderX0.oninput = (e) => {
        plotRenderer.x0 = parseFloat(e.target.value);
        plotRenderer.render();
      };
    }

    if (sliderIntA) {
      sliderIntA.min = xMin;
      sliderIntA.max = xMax;
      sliderIntA.step = step;
      sliderIntA.value = plotRenderer.intA;
      sliderIntA.oninput = (e) => {
        plotRenderer.intA = parseFloat(e.target.value);
        plotRenderer.render();
      };
    }

    if (sliderIntB) {
      sliderIntB.min = xMin;
      sliderIntB.max = xMax;
      sliderIntB.step = step;
      sliderIntB.value = plotRenderer.intB;
      sliderIntB.oninput = (e) => {
        plotRenderer.intB = parseFloat(e.target.value);
        plotRenderer.render();
      };
    }
  }

  // 7. API 設定對話框
  const modal = document.getElementById('settings-modal');
  const btnSettings = document.getElementById('btn-settings');
  const btnCloseModal = document.getElementById('btn-close-modal');
  const btnSaveKey = document.getElementById('btn-save-key');
  const inputApiKey = document.getElementById('input-api-key');
  const probeStatus = document.getElementById('probe-status');
  const btnProbe = document.getElementById('btn-probe-model');

  btnSettings.addEventListener('click', () => openSettingsModal());
  btnCloseModal.addEventListener('click', () => modal.classList.add('hidden'));

  function openSettingsModal(tipMsg) {
    inputApiKey.value = geminiService.getApiKey();
    if (tipMsg) {
      probeStatus.textContent = tipMsg;
      probeStatus.style.color = '#FFD54F';
    } else {
      probeStatus.textContent = '階梯優先序：1. gemini-flash-lite-latest ➔ 2. 動態最新 Flash ➔ 3. gemini-flash-latest ➔ 4. gemini-3.6-flash ➔ 5. gemini-2.5-flash';
      probeStatus.style.color = 'rgba(255,255,255,0.7)';
    }
    modal.classList.remove('hidden');
  }

  btnSaveKey.addEventListener('click', () => {
    const key = inputApiKey.value.trim();
    geminiService.setApiKey(key);
    showToast('Gemini API Key 已儲存！');
    modal.classList.add('hidden');
  });

  btnProbe.addEventListener('click', async () => {
    const key = inputApiKey.value.trim();
    if (!key) {
      probeStatus.textContent = '請先填入 API Key 再進行連線測試';
      probeStatus.style.color = '#FF5252';
      return;
    }
    geminiService.setApiKey(key);
    probeStatus.textContent = '正在探測 Google Gemini API 模型清單...';
    probeStatus.style.color = '#42A5F5';

    const latest = await geminiService.getLatestFlashModelName();
    const candidateList = await geminiService.getCandidateModels();
    if (latest) {
      probeStatus.innerHTML = `✅ 連線成功！探測最新 Flash: <strong style="color:#00E676">[${latest}]</strong><br>即將依序嘗試: ${candidateList.join(' ➔ ')}`;
      probeStatus.style.color = '#00E676';
    } else {
      probeStatus.textContent = '❌ 連線測試失敗，請檢查金鑰或網路權限';
      probeStatus.style.color = '#FF5252';
    }
  });

  // 輔助訊息視窗
  function showToast(msg, type = 'info') {
    const toast = document.getElementById('toast');
    toast.textContent = msg;
    toast.className = `toast show ${type}`;
    setTimeout(() => {
      toast.classList.remove('show');
    }, 3200);
  }

  function showStatusBanner(msg, type = 'info') {
    const banner = document.getElementById('status-banner');
    banner.textContent = msg;
    banner.className = `status-banner ${type}`;
    banner.classList.remove('hidden');
    setTimeout(() => {
      banner.classList.add('hidden');
    }, 6000);
  }

  // 8. 預設自動載入驗收用例 1 (萬有引力定律)，讓大屏啟動時即呈現震撼微積分幾何曲線
  setTimeout(() => {
    loadPreset(1);
  }, 300);
});

