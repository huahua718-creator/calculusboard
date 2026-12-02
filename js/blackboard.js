/**
 * Physics Calculus Blackboard - 手寫黑板模組
 * 依據 SRS 2.1, 2.2 規格：
 * - 支援超寬橫向書寫，模擬深墨綠黑板 (#132218)
 * - 嚴格色盤：White (#FFFFFF, 4px)、Yellow (#FFEB3B, 6px)、Red (#FF1744, 6px)、Eraser (40px, destination-out)
 * - touch-action: none 大屏防誤觸
 * - 筆跡平滑與高 DPI 解析度處理
 * - 具備撤銷/重做歷史紀錄與驗收用例模擬筆跡繪製
 */

class Blackboard {
  constructor(canvasElement) {
    this.canvas = canvasElement;
    this.ctx = canvasElement.getContext('2d', { willReadFrequently: true });

    // 筆刷設定
    this.currentTool = 'white'; // 'white', 'yellow', 'red', 'eraser'
    this.tools = {
      white: { color: '#FFFFFF', size: 4, isEraser: false },
      yellow: { color: '#FFEB3B', size: 6, isEraser: false },
      red: { color: '#FF1744', size: 6, isEraser: false },
      eraser: { color: '#000000', size: 40, isEraser: true }
    };

    this.isDrawing = false;
    this.points = [];
    this.history = [];
    this.historyIndex = -1;
    this.maxHistory = 25;

    this.setupCanvas();
    this.bindEvents();
    this.saveState();
  }

  setupCanvas() {
    this.resizeCanvas();
    window.addEventListener('resize', () => {
      // 保持原有筆跡內容
      const tempImg = new Image();
      tempImg.src = this.canvas.toDataURL();
      tempImg.onload = () => {
        this.resizeCanvas();
        this.ctx.drawImage(tempImg, 0, 0, this.canvas.width / this.dpr, this.canvas.height / this.dpr);
      };
    });
  }

  resizeCanvas() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    this.dpr = window.devicePixelRatio || 1;
    this.canvas.width = rect.width * this.dpr;
    this.canvas.height = rect.height * this.dpr;
    this.ctx.scale(this.dpr, this.dpr);
    this.renderBackgroundGrid();
  }

  renderBackgroundGrid() {
    // 繪製細緻的黑板工程輔助虛線或格線 (淡綠質感)
    const width = this.canvas.width / this.dpr;
    const height = this.canvas.height / this.dpr;

    this.ctx.save();
    this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
    this.ctx.lineWidth = 1;
    const step = 40;

    for (let x = 0; x < width; x += step) {
      this.ctx.beginPath();
      this.ctx.moveTo(x, 0);
      this.ctx.lineTo(x, height);
      this.ctx.stroke();
    }

    for (let y = 0; y < height; y += step) {
      this.ctx.beginPath();
      this.ctx.moveTo(0, y);
      this.ctx.lineTo(width, y);
      this.ctx.stroke();
    }
    this.ctx.restore();
  }

  setTool(toolName) {
    if (this.tools[toolName]) {
      this.currentTool = toolName;
    }
  }

  getPointerPos(e) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    };
  }

  bindEvents() {
    const onStart = (e) => {
      e.preventDefault();
      this.isDrawing = true;
      const pos = this.getPointerPos(e);
      this.points = [pos];

      const tool = this.tools[this.currentTool];
      this.ctx.save();
      this.ctx.lineCap = 'round';
      this.ctx.lineJoin = 'round';

      if (tool.isEraser) {
        this.ctx.globalCompositeOperation = 'destination-out';
        this.ctx.lineWidth = tool.size;
      } else {
        this.ctx.globalCompositeOperation = 'source-over';
        this.ctx.strokeStyle = tool.color;
        this.ctx.lineWidth = tool.size;
      }

      this.ctx.beginPath();
      this.ctx.arc(pos.x, pos.y, tool.size / 2, 0, Math.PI * 2);
      if (tool.isEraser) {
        this.ctx.fill();
      } else {
        this.ctx.fillStyle = tool.color;
        this.ctx.fill();
      }
    };

    const onMove = (e) => {
      if (!this.isDrawing) return;
      e.preventDefault();
      const pos = this.getPointerPos(e);
      this.points.push(pos);

      const tool = this.tools[this.currentTool];
      this.ctx.save();
      this.ctx.lineCap = 'round';
      this.ctx.lineJoin = 'round';

      if (tool.isEraser) {
        this.ctx.globalCompositeOperation = 'destination-out';
        this.ctx.lineWidth = tool.size;
      } else {
        this.ctx.globalCompositeOperation = 'source-over';
        this.ctx.strokeStyle = tool.color;
        this.ctx.lineWidth = tool.size;
      }

      // 貝茲平滑插值筆劃
      if (this.points.length >= 3) {
        const p0 = this.points[this.points.length - 3];
        const p1 = this.points[this.points.length - 2];
        const p2 = this.points[this.points.length - 1];

        const mid1 = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 };
        const mid2 = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };

        this.ctx.beginPath();
        this.ctx.moveTo(mid1.x, mid1.y);
        this.ctx.quadraticCurveTo(p1.x, p1.y, mid2.x, mid2.y);
        this.ctx.stroke();
      } else if (this.points.length === 2) {
        const p0 = this.points[0];
        const p1 = this.points[1];
        this.ctx.beginPath();
        this.ctx.moveTo(p0.x, p0.y);
        this.ctx.lineTo(p1.x, p1.y);
        this.ctx.stroke();
      }

      this.ctx.restore();
    };

    const onEnd = (e) => {
      if (!this.isDrawing) return;
      e.preventDefault();
      this.isDrawing = false;
      this.points = [];
      this.saveState();
    };

    // 使用 Pointer Events 完美兼容大屏觸控、觸控筆與滑鼠
    this.canvas.addEventListener('pointerdown', onStart);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  }

  saveState() {
    // 裁剪過時重做記錄
    if (this.historyIndex < this.history.length - 1) {
      this.history = this.history.slice(0, this.historyIndex + 1);
    }
    this.history.push(this.canvas.toDataURL());
    if (this.history.length > this.maxHistory) {
      this.history.shift();
    } else {
      this.historyIndex++;
    }
  }

  undo() {
    if (this.historyIndex > 0) {
      this.historyIndex--;
      this.restoreState(this.history[this.historyIndex]);
    }
  }

  redo() {
    if (this.historyIndex < this.history.length - 1) {
      this.historyIndex++;
      this.restoreState(this.history[this.historyIndex]);
    }
  }

  restoreState(dataUrl) {
    const img = new Image();
    img.src = dataUrl;
    img.onload = () => {
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.renderBackgroundGrid();
      this.ctx.drawImage(img, 0, 0, this.canvas.width / this.dpr, this.canvas.height / this.dpr);
    };
  }

  clear() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.renderBackgroundGrid();
    this.saveState();
  }

  /**
   * 取得用於送往 Gemini Vision API 之乾淨 Base64 圖像
   * 將背景填上黑板底色 #132218，使 AI 能清晰萃取白/黃/紅筆跡
   */
  getSnapshotBase64() {
    const maxDim = 1600;
    let targetW = this.canvas.width;
    let targetH = this.canvas.height;
    if (targetW > maxDim || targetH > maxDim) {
      const scale = Math.min(maxDim / targetW, maxDim / targetH);
      targetW = Math.round(targetW * scale);
      targetH = Math.round(targetH * scale);
    }

    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = targetW;
    exportCanvas.height = targetH;
    const expCtx = exportCanvas.getContext('2d');

    // 填充黑板基底色
    expCtx.fillStyle = '#132218';
    expCtx.fillRect(0, 0, targetW, targetH);

    // 繪製當前所有筆跡
    expCtx.drawImage(this.canvas, 0, 0, targetW, targetH);

    // 回傳 JPEG Base64
    return exportCanvas.toDataURL('image/jpeg', 0.90);
  }

  /**
   * 繪製驗收測試用例筆跡（供示範或快速測試使用）
   * @param {number} caseNumber - 1: 萬有引力, 2: 理想氣體, 3: 電容儲能
   */
  drawPresetCase(caseNumber) {
    this.clear();
    const w = this.canvas.width / this.dpr;
    const h = this.canvas.height / this.dpr;
    const startX = Math.max(60, w * 0.15);
    const startY = h * 0.5;

    this.ctx.save();
    this.ctx.font = 'bold 58px "KaTeX_Math", "Times New Roman", "Cambria Math", serif';
    this.ctx.textBaseline = 'middle';

    if (caseNumber === 1) {
      // 萬有引力：F = G * (M * m) / r^2
      // r 標記黃色 (自變數)，M 標記紅色 (依變數)，其餘白色
      let curX = startX;
      this.ctx.fillStyle = '#FFFFFF';
      this.ctx.fillText('F  =  G ', curX, startY);
      curX += 190;

      // 分子 M (紅) 與 m (白)
      const topY = startY - 30;
      const botY = startY + 36;
      this.ctx.fillStyle = '#FF1744'; // 紅色 M
      this.ctx.fillText('M', curX, topY);
      this.ctx.fillStyle = '#FFFFFF';
      this.ctx.fillText(' m', curX + 55, topY);

      // 分數線
      this.ctx.strokeStyle = '#FFFFFF';
      this.ctx.lineWidth = 4;
      this.ctx.beginPath();
      this.ctx.moveTo(curX - 10, startY);
      this.ctx.lineTo(curX + 130, startY);
      this.ctx.stroke();

      // 分母 r^2 (黃色 r)
      this.ctx.fillStyle = '#FFEB3B'; // 黃色 r
      this.ctx.fillText('r', curX + 25, botY);
      this.ctx.fillStyle = '#FFFFFF';
      this.ctx.font = 'bold 36px serif';
      this.ctx.fillText('2', curX + 55, botY - 14);

      // 標註提示圈/底線（強調色彩標記教學）
      this.ctx.strokeStyle = '#FFEB3B';
      this.ctx.lineWidth = 4;
      this.ctx.beginPath();
      this.ctx.arc(curX + 38, botY + 4, 30, 0, Math.PI * 2);
      this.ctx.stroke();

      this.ctx.strokeStyle = '#FF1744';
      this.ctx.beginPath();
      this.ctx.arc(curX + 26, topY, 28, 0, Math.PI * 2);
      this.ctx.stroke();

    } else if (caseNumber === 2) {
      // 理想氣體：P * V = n * R * T
      // V 標記黃色 (自變數)，P 標記紅色 (依變數)
      let curX = startX;
      this.ctx.fillStyle = '#FF1744'; // 紅色 P
      this.ctx.fillText('P', curX, startY);
      curX += 50;

      this.ctx.fillStyle = '#FFEB3B'; // 黃色 V
      this.ctx.fillText(' V', curX, startY);
      curX += 70;

      this.ctx.fillStyle = '#FFFFFF'; // 白色 = n R T
      this.ctx.fillText('  =  n R T', curX, startY);

      // 底線標記
      this.ctx.strokeStyle = '#FF1744';
      this.ctx.lineWidth = 5;
      this.ctx.beginPath();
      this.ctx.moveTo(startX - 5, startY + 36);
      this.ctx.lineTo(startX + 40, startY + 36);
      this.ctx.stroke();

      this.ctx.strokeStyle = '#FFEB3B';
      this.ctx.beginPath();
      this.ctx.moveTo(startX + 55, startY + 36);
      this.ctx.lineTo(startX + 115, startY + 36);
      this.ctx.stroke();

    } else if (caseNumber === 3) {
      // 電容儲能：U = 1/2 * C * V^2
      // V 標記黃色 (自變數)，U 標記紅色 (依變數)
      let curX = startX;
      this.ctx.fillStyle = '#FF1744'; // 紅色 U
      this.ctx.fillText('U', curX, startY);
      curX += 55;

      this.ctx.fillStyle = '#FFFFFF';
      this.ctx.fillText('  =  ½  C  ', curX, startY);
      curX += 230;

      this.ctx.fillStyle = '#FFEB3B'; // 黃色 V
      this.ctx.fillText('V', curX, startY);
      this.ctx.fillStyle = '#FFFFFF';
      this.ctx.font = 'bold 36px serif';
      this.ctx.fillText('2', curX + 42, startY - 18);

      // 圈選
      this.ctx.strokeStyle = '#FF1744';
      this.ctx.lineWidth = 4;
      this.ctx.beginPath();
      this.ctx.arc(startX + 25, startY, 32, 0, Math.PI * 2);
      this.ctx.stroke();

      this.ctx.strokeStyle = '#FFEB3B';
      this.ctx.beginPath();
      this.ctx.arc(curX + 22, startY, 32, 0, Math.PI * 2);
      this.ctx.stroke();
    }

    this.ctx.restore();
    this.saveState();
  }
}

window.Blackboard = Blackboard;

