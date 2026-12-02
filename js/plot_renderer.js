/**
 * Physics Calculus Blackboard - 雙圖微積分幾何渲染器
 * 依據 SRS 4.2 規格：
 * 1. 上圖主函數視窗 (Upper Main Plot)：
 *    - 墨綠/深色工程網格背景，X=0, Y=0 主基準軸
 *    - 主函數曲線：螢光綠實線 (#00E676, 3px)
 *    - 定積分填色區：區間 [a, b] 半透明金黃色填充 (rgba(255, 193, 7, 0.25))，帶黃色虛線邊界標記
 *    - 瞬時切線：通過 (x0, f(x0))，亮紅 (#FF5252) 實線，向兩側延伸視窗寬度的 25%
 *    - 切點標記：半徑 7px 之紅色圓點，具備觸控拖曳放大回饋
 * 2. 下圖導函數聯動視窗 (Lower Linked Plot)：
 *    - 導函數曲線：天藍色實線 (#42A5F5, 2px)
 *    - 貫穿垂線 (Crosshair Link)：垂直白色虛線貫穿主函數圖與導函數圖，切線斜率為零 (極值點) 時精確交於導函數 Y=0 軸
 * 3. 雙圖 X 軸完全垂直對齊，60fps 動態互動
 */

class PlotRenderer {
  constructor(upperCanvas, lowerCanvas, calculusEngine) {
    this.upperCanvas = upperCanvas;
    this.lowerCanvas = lowerCanvas;
    this.engine = calculusEngine;

    this.upperCtx = upperCanvas.getContext('2d');
    this.lowerCtx = lowerCanvas.getContext('2d');

    // 視窗視野範圍
    this.xRange = [0, 10];
    this.yRange = [0, 10];
    this.derivYRange = [-5, 5];

    // 互動參數
    this.x0 = 3;       // 當前切點
    this.intA = 1;     // 積分下限
    this.intB = 5;     // 積分上限

    // 標籤名稱
    this.independentVar = 'x';
    this.dependentVar = 'y';

    // 拖曳狀態
    this.isDraggingX0 = false;
    this.isHoveringX0 = false;

    // 回呼通知 UI 更新數值儀表
    this.onMetricsUpdate = null;

    this.setupCanvases();
    this.bindEvents();
  }

  setupCanvases() {
    this.resizeCanvases();
    window.addEventListener('resize', () => {
      this.resizeCanvases();
      this.render();
    });
  }

  resizeCanvases() {
    this.dpr = window.devicePixelRatio || 1;

    // 上圖
    const upperRect = this.upperCanvas.parentElement.getBoundingClientRect();
    this.upperCanvas.width = upperRect.width * this.dpr;
    this.upperCanvas.height = upperRect.height * this.dpr;
    this.upperCtx.scale(this.dpr, this.dpr);

    // 下圖
    const lowerRect = this.lowerCanvas.parentElement.getBoundingClientRect();
    this.lowerCanvas.width = lowerRect.width * this.dpr;
    this.lowerCanvas.height = lowerRect.height * this.dpr;
    this.lowerCtx.scale(this.dpr, this.dpr);

    // 內部物理繪圖區邊界邊距 (Padding)
    this.margin = { top: 25, right: 35, bottom: 30, left: 65 };
  }

  setRanges(xRange, yRange) {
    if (xRange && xRange.length === 2 && xRange[0] < xRange[1]) {
      this.xRange = [...xRange];
    }
    if (yRange && yRange.length === 2 && yRange[0] < yRange[1]) {
      this.yRange = [...yRange];
    }
    // 自動更新預設切點與積分範圍於視野正中
    const midX = (this.xRange[0] + this.xRange[1]) / 2;
    const span = this.xRange[1] - this.xRange[0];
    this.x0 = midX;
    this.intA = Math.max(this.xRange[0], midX - span * 0.25);
    this.intB = Math.min(this.xRange[1], midX + span * 0.25);

    this.updateDerivativeYRange();
    this.render();
  }

  setVariableNames(indep, dep) {
    this.independentVar = indep || 'x';
    this.dependentVar = dep || 'y';
  }

  /**
   * 自動推算導函數的合適縱軸範圍
   */
  updateDerivativeYRange() {
    const samples = this.engine.sampleCurve(this.xRange[0], this.xRange[1], 100, true);
    let min = Infinity;
    let max = -Infinity;
    for (const p of samples) {
      if (p.y !== null && Number.isFinite(p.y)) {
        if (p.y < min) min = p.y;
        if (p.y > max) max = p.y;
      }
    }

    if (!Number.isFinite(min) || !Number.isFinite(max) || min === max) {
      this.derivYRange = [-5, 5];
    } else {
      const padding = Math.max(Math.abs(max - min) * 0.2, 0.5);
      this.derivYRange = [min - padding, max + padding];
    }
  }

  // 座標映射：數學坐標 (x, y) 轉畫布像素 (px, py)
  xToPx(canvas, x) {
    const w = (canvas.width / this.dpr) - this.margin.left - this.margin.right;
    return this.margin.left + ((x - this.xRange[0]) / (this.xRange[1] - this.xRange[0])) * w;
  }

  pxToX(canvas, px) {
    const w = (canvas.width / this.dpr) - this.margin.left - this.margin.right;
    return this.xRange[0] + ((px - this.margin.left) / w) * (this.xRange[1] - this.xRange[0]);
  }

  yToPx(canvas, y, yRange) {
    const h = (canvas.height / this.dpr) - this.margin.top - this.margin.bottom;
    return this.margin.top + (1 - (y - yRange[0]) / (yRange[1] - yRange[0])) * h;
  }

  pxToY(canvas, py, yRange) {
    const h = (canvas.height / this.dpr) - this.margin.top - this.margin.bottom;
    return yRange[0] + (1 - (py - this.margin.top) / h) * (yRange[1] - yRange[0]);
  }

  bindEvents() {
    const getPos = (e) => {
      const rect = this.upperCanvas.getBoundingClientRect();
      return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top
      };
    };

    const isNearX0 = (pos) => {
      const px = this.xToPx(this.upperCanvas, this.x0);
      const yVal = this.engine.evaluate(this.x0);
      if (yVal === null) return Math.abs(pos.x - px) < 25;
      const py = this.yToPx(this.upperCanvas, yVal, this.yRange);
      const dist = Math.hypot(pos.x - px, pos.y - py);
      return dist < 30 || Math.abs(pos.x - px) < 18;
    };

    this.upperCanvas.addEventListener('pointerdown', (e) => {
      const pos = getPos(e);
      if (isNearX0(pos) || (pos.x >= this.margin.left && pos.x <= (this.upperCanvas.width / this.dpr) - this.margin.right)) {
        this.isDraggingX0 = true;
        this.upperCanvas.setPointerCapture(e.pointerId);
        const newX = this.pxToX(this.upperCanvas, pos.x);
        this.x0 = Math.max(this.xRange[0], Math.min(this.xRange[1], newX));
        this.render();
      }
    });

    this.upperCanvas.addEventListener('pointermove', (e) => {
      const pos = getPos(e);
      this.isHoveringX0 = isNearX0(pos);
      this.upperCanvas.style.cursor = this.isHoveringX0 || this.isDraggingX0 ? 'ew-resize' : 'crosshair';

      if (this.isDraggingX0) {
        const newX = this.pxToX(this.upperCanvas, pos.x);
        this.x0 = Math.max(this.xRange[0], Math.min(this.xRange[1], newX));
        this.render();
      }
    });

    const onPointerUp = (e) => {
      if (this.isDraggingX0) {
        this.isDraggingX0 = false;
        try { this.upperCanvas.releasePointerCapture(e.pointerId); } catch(err){}
        this.render();
      }
    };

    this.upperCanvas.addEventListener('pointerup', onPointerUp);
    this.upperCanvas.addEventListener('pointercancel', onPointerUp);
  }

  /**
   * 繪製深墨綠/高對比工程格線與基準軸
   */
  drawGridAndAxes(canvas, ctx, yRange, yLabel, isUpper = true) {
    const w = canvas.width / this.dpr;
    const h = canvas.height / this.dpr;

    ctx.save();
    // 繪製背景底色
    ctx.fillStyle = '#0a1610';
    ctx.fillRect(0, 0, w, h);

    const plotW = w - this.margin.left - this.margin.right;
    const plotH = h - this.margin.top - this.margin.bottom;

    // 繪製格線
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;

    // 橫向垂直格線 (X 軸刻度)
    const xTicks = 8;
    ctx.font = '12px "Consolas", monospace';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    for (let i = 0; i <= xTicks; i++) {
      const xVal = this.xRange[0] + (i / xTicks) * (this.xRange[1] - this.xRange[0]);
      const px = this.xToPx(canvas, xVal);

      ctx.beginPath();
      ctx.moveTo(px, this.margin.top);
      ctx.lineTo(px, h - this.margin.bottom);
      ctx.stroke();

      // 下圖才繪製 X 軸數值刻度，避免重複干擾
      if (!isUpper) {
        ctx.fillText(xVal.toFixed(1), px, h - this.margin.bottom + 6);
      }
    }

    // 縱向水平格線 (Y 軸刻度)
    const yTicks = 5;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    for (let i = 0; i <= yTicks; i++) {
      const yVal = yRange[0] + (i / yTicks) * (yRange[1] - yRange[0]);
      const py = this.yToPx(canvas, yVal, yRange);

      ctx.beginPath();
      ctx.moveTo(this.margin.left, py);
      ctx.lineTo(w - this.margin.right, py);
      ctx.stroke();

      ctx.fillText(yVal.toFixed(1), this.margin.left - 8, py);
    }

    // 主基準軸 X = 0
    if (this.xRange[0] <= 0 && this.xRange[1] >= 0) {
      const zeroPx = this.xToPx(canvas, 0);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(zeroPx, this.margin.top);
      ctx.lineTo(zeroPx, h - this.margin.bottom);
      ctx.stroke();
    }

    // 主基準軸 Y = 0
    if (yRange[0] <= 0 && yRange[1] >= 0) {
      const zeroPy = this.yToPx(canvas, 0, yRange);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(this.margin.left, zeroPy);
      ctx.lineTo(w - this.margin.right, zeroPy);
      ctx.stroke();
    }

    // 繪製座標軸外框
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(this.margin.left, this.margin.top, plotW, plotH);

    // 軸標題
    ctx.fillStyle = '#FFEB3B'; // 自變數黃
    ctx.font = 'bold 14px "Segoe UI", sans-serif';
    if (!isUpper) {
      ctx.textAlign = 'right';
      ctx.fillText(this.independentVar, w - this.margin.right, h - 8);
    }

    ctx.fillStyle = isUpper ? '#FF1744' : '#42A5F5'; // 上圖依變數紅，下圖天藍
    ctx.textAlign = 'left';
    ctx.fillText(yLabel, this.margin.left + 8, this.margin.top + 14);

    ctx.restore();
  }

  /**
   * 繪製主函數圖形
   */
  renderUpperPlot() {
    const canvas = this.upperCanvas;
    const ctx = this.upperCtx;
    const w = canvas.width / this.dpr;
    const h = canvas.height / this.dpr;

    this.drawGridAndAxes(canvas, ctx, this.yRange, `${this.dependentVar}(${this.independentVar})`, true);

    const plotW = w - this.margin.left - this.margin.right;
    const plotH = h - this.margin.top - this.margin.bottom;

    // 設置剪裁區域，防止圖線溢出座標框
    ctx.save();
    ctx.beginPath();
    ctx.rect(this.margin.left, this.margin.top, plotW, plotH);
    ctx.clip();

    // 1. 定積分區間填色 [a, b]
    this.renderDefiniteIntegral(canvas, ctx);

    // 2. 主函數曲線 (螢光綠實線 #00E676, 寬度 3px)
    const samples = this.engine.sampleCurve(this.xRange[0], this.xRange[1], 600, false);
    ctx.strokeStyle = '#00E676';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    let isDrawing = false;
    for (const pt of samples) {
      if (pt.y === null || !Number.isFinite(pt.y)) {
        isDrawing = false;
        continue;
      }
      const px = this.xToPx(canvas, pt.x);
      const py = this.yToPx(canvas, pt.y, this.yRange);

      if (!isDrawing) {
        ctx.moveTo(px, py);
        isDrawing = true;
      } else {
        ctx.lineTo(px, py);
      }
    }
    ctx.stroke();

    // 3. 瞬時切線 (亮紅 #FF5252, 向兩側各延伸 25% 視窗寬度)
    const xSpan = this.xRange[1] - this.xRange[0];
    const tangent = this.engine.computeTangent(this.x0, xSpan);
    if (tangent) {
      const p1x = this.xToPx(canvas, tangent.x1);
      const p1y = this.yToPx(canvas, tangent.y1, this.yRange);
      const p2x = this.xToPx(canvas, tangent.x2);
      const p2y = this.yToPx(canvas, tangent.y2, this.yRange);

      ctx.strokeStyle = '#FF5252';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(p1x, p1y);
      ctx.lineTo(p2x, p2y);
      ctx.stroke();

      // 切點標記 (半徑 7px 之紅色圓點，具備拖曳放大回饋)
      const p0x = this.xToPx(canvas, tangent.x0);
      const p0y = this.yToPx(canvas, tangent.y0, this.yRange);
      const radius = this.isDraggingX0 || this.isHoveringX0 ? 10 : 7;

      // 外光暈
      ctx.fillStyle = 'rgba(255, 82, 82, 0.35)';
      ctx.beginPath();
      ctx.arc(p0x, p0y, radius + 5, 0, Math.PI * 2);
      ctx.fill();

      // 核心實心圓
      ctx.fillStyle = '#FF5252';
      ctx.beginPath();
      ctx.arc(p0x, p0y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * 定積分半透明金黃色填充與虛線邊界標記
   */
  renderDefiniteIntegral(canvas, ctx) {
    const a = Math.min(this.intA, this.intB);
    const b = Math.max(this.intA, this.intB);
    if (a >= b) return;

    const samples = this.engine.sampleCurve(a, b, 200, false);
    if (samples.length < 2) return;

    const zeroPy = this.yToPx(canvas, 0, this.yRange);

    ctx.save();
    ctx.fillStyle = 'rgba(255, 193, 7, 0.25)'; // 半透明金黃色
    ctx.beginPath();

    const startPx = this.xToPx(canvas, a);
    ctx.moveTo(startPx, zeroPy);

    for (const pt of samples) {
      if (pt.y !== null && Number.isFinite(pt.y)) {
        const px = this.xToPx(canvas, pt.x);
        const py = this.yToPx(canvas, pt.y, this.yRange);
        ctx.lineTo(px, py);
      }
    }

    const endPx = this.xToPx(canvas, b);
    ctx.lineTo(endPx, zeroPy);
    ctx.closePath();
    ctx.fill();

    // 邊界黃色虛線標記
    ctx.strokeStyle = '#FFEB3B';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);

    // x = a 虛線
    const ya = this.engine.evaluate(a);
    if (ya !== null) {
      ctx.beginPath();
      ctx.moveTo(startPx, zeroPy);
      ctx.lineTo(startPx, this.yToPx(canvas, ya, this.yRange));
      ctx.stroke();
    }

    // x = b 虛線
    const yb = this.engine.evaluate(b);
    if (yb !== null) {
      ctx.beginPath();
      ctx.moveTo(endPx, zeroPy);
      ctx.lineTo(endPx, this.yToPx(canvas, yb, this.yRange));
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * 繪製導函數圖形與貫穿對齊虛線
   */
  renderLowerPlot() {
    const canvas = this.lowerCanvas;
    const ctx = this.lowerCtx;
    const w = canvas.width / this.dpr;
    const h = canvas.height / this.dpr;

    this.drawGridAndAxes(canvas, ctx, this.derivYRange, `d${this.dependentVar}/d${this.independentVar}`, false);

    const plotW = w - this.margin.left - this.margin.right;
    const plotH = h - this.margin.top - this.margin.bottom;

    ctx.save();
    ctx.beginPath();
    ctx.rect(this.margin.left, this.margin.top, plotW, plotH);
    ctx.clip();

    // 導函數曲線 (天藍色實線 #42A5F5, 寬度 2px)
    const samples = this.engine.sampleCurve(this.xRange[0], this.xRange[1], 600, true);
    ctx.strokeStyle = '#42A5F5';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    let isDrawing = false;
    for (const pt of samples) {
      if (pt.y === null || !Number.isFinite(pt.y)) {
        isDrawing = false;
        continue;
      }
      const px = this.xToPx(canvas, pt.x);
      const py = this.yToPx(canvas, pt.y, this.derivYRange);

      if (!isDrawing) {
        ctx.moveTo(px, py);
        isDrawing = true;
      } else {
        ctx.lineTo(px, py);
      }
    }
    ctx.stroke();

    ctx.restore();
  }

  /**
   * 繪製上下垂直貫穿對齊光標 (Crosshair Link)
   */
  renderLinkedCrosshairs() {
    const px = this.xToPx(this.upperCanvas, this.x0);

    // 上圖貫穿線
    this.upperCtx.save();
    this.upperCtx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    this.upperCtx.lineWidth = 1.5;
    this.upperCtx.setLineDash([4, 4]);
    this.upperCtx.beginPath();
    this.upperCtx.moveTo(px, this.margin.top);
    this.upperCtx.lineTo(px, this.upperCanvas.height / this.dpr - this.margin.bottom);
    this.upperCtx.stroke();
    this.upperCtx.restore();

    // 下圖貫穿線與交點
    this.lowerCtx.save();
    this.lowerCtx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    this.lowerCtx.lineWidth = 1.5;
    this.lowerCtx.setLineDash([4, 4]);
    this.lowerCtx.beginPath();
    this.lowerCtx.moveTo(px, this.margin.top);
    this.lowerCtx.lineTo(px, this.lowerCanvas.height / this.dpr - this.margin.bottom);
    this.lowerCtx.stroke();

    // 在導函數上繪製對應點 (當斜率為零極值點時，精確交於 Y=0 基準線)
    const m = this.engine.evaluateDerivative(this.x0);
    if (m !== null) {
      const py = this.yToPx(this.lowerCanvas, m, this.derivYRange);
      this.lowerCtx.setLineDash([]);
      this.lowerCtx.fillStyle = '#42A5F5';
      this.lowerCtx.beginPath();
      this.lowerCtx.arc(px, py, 6, 0, Math.PI * 2);
      this.lowerCtx.fill();
      this.lowerCtx.strokeStyle = '#FFFFFF';
      this.lowerCtx.lineWidth = 2;
      this.lowerCtx.stroke();
    }
    this.lowerCtx.restore();
  }

  /**
   * 觸發全部重新渲染 (60fps)
   */
  render() {
    this.renderUpperPlot();
    this.renderLowerPlot();
    this.renderLinkedCrosshairs();

    // 即時計算數值儀表數據並回傳
    if (this.onMetricsUpdate) {
      const y0 = this.engine.evaluate(this.x0);
      const slope = this.engine.evaluateDerivative(this.x0);
      const intResult = this.engine.integrate(this.intA, this.intB, 200);

      this.onMetricsUpdate({
        x0: this.x0,
        y0: y0,
        slope: slope,
        intA: this.intA,
        intB: this.intB,
        area: intResult.area,
        isValidArea: intResult.valid
      });
    }
  }
}

window.PlotRenderer = PlotRenderer;

