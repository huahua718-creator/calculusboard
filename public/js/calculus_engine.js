/**
 * Physics Calculus Blackboard - 微積分幾何渲染核心數學引擎
 * 依據 SRS 4.1 規格：
 * 1. 符號求導：math.derivative(node, 'x')
 * 2. 數值積分：複合梯形法 Composite Trapezoidal Rule (N = 200, < 1ms, 60fps)
 * 3. 奇異點與邊界安全處理 (Infinity, NaN, 漸近線斷裂)
 */

class CalculusEngine {
  constructor() {
    this.exprMathjs = '';
    this.compiledExpr = null;
    this.compiledDerivative = null;
    this.derivativeExprStr = '';
    this.constants = {};
  }

  /**
   * 設定函數表達式與常數初始值
   * @param {string} exprMathjs - 相容於 Math.js 之運算式，自變數為 x
   * @param {Object} constants - 常數字典 { F: 10, G: 1, m: 2 }
   */
  setFunction(exprMathjs, constants = {}) {
    this.exprMathjs = exprMathjs;
    this.constants = { ...constants };

    if (!window.math) {
      console.error('Math.js 尚未載入');
      return { success: false, error: 'Math.js 尚未載入' };
    }

    try {
      // 1. 編譯主函數
      const parsedNode = window.math.parse(exprMathjs);
      this.compiledExpr = parsedNode.compile();

      // 2. 符號求導 (Symbolic Derivative)
      try {
        const derivativeNode = window.math.derivative(parsedNode, 'x');
        this.derivativeExprStr = derivativeNode.toString();
        this.compiledDerivative = derivativeNode.compile();
      } catch (derivErr) {
        console.warn('符號求導失敗，改用數值微商備用：', derivErr);
        this.compiledDerivative = null;
        this.derivativeExprStr = 'd/dx [' + exprMathjs + ']';
      }

      return {
        success: true,
        derivativeStr: this.derivativeExprStr
      };
    } catch (err) {
      console.error('函數表達式解析失敗:', err);
      return { success: false, error: err.message };
    }
  }

  /**
   * 更新物理常數值
   */
  updateConstants(newConstants) {
    this.constants = { ...this.constants, ...newConstants };
  }

  /**
   * 計算特定 x 處的主函數值 f(x)
   */
  evaluate(x) {
    if (!this.compiledExpr) return null;
    try {
      const scope = { x, ...this.constants };
      const val = this.compiledExpr.evaluate(scope);
      if (typeof val !== 'number' || !Number.isFinite(val)) {
        return null; // 奇異點/未定義
      }
      return val;
    } catch (e) {
      return null;
    }
  }

  /**
   * 計算特定 x 處的導函數值 f'(x)
   * 優先使用符號求導結果，若無則採用中心差分法數值微商備用
   */
  evaluateDerivative(x) {
    if (this.compiledDerivative) {
      try {
        const scope = { x, ...this.constants };
        const val = this.compiledDerivative.evaluate(scope);
        if (typeof val === 'number' && Number.isFinite(val)) {
          return val;
        }
      } catch (e) {
        // fallback to numerical
      }
    }

    // 備用：高精度中心差分法數值微商
    const h = 1e-5;
    const fPlus = this.evaluate(x + h);
    const fMinus = this.evaluate(x - h);
    if (fPlus !== null && fMinus !== null) {
      const slope = (fPlus - fMinus) / (2 * h);
      return Number.isFinite(slope) ? slope : null;
    }
    return null;
  }

  /**
   * 複合梯形法 Composite Trapezoidal Rule
   * I = \int_{a}^{b} f(x) dx \approx \frac{b-a}{2N} [ f(a) + 2 \sum f(x_k) + f(b) ]
   * @param {number} a - 積分下限
   * @param {number} b - 積分上限
   * @param {number} N - 取樣段數 (規格設定 N = 200)
   * @returns {{ area: number, valid: boolean }}
   */
  integrate(a, b, N = 200) {
    if (a === b) return { area: 0, valid: true };
    const lower = Math.min(a, b);
    const upper = Math.max(a, b);
    const sign = a <= b ? 1 : -1;

    const h = (upper - lower) / N;
    const fLower = this.evaluate(lower);
    const fUpper = this.evaluate(upper);

    if (fLower === null || fUpper === null) {
      return { area: 0, valid: false };
    }

    let sum = 0.5 * (fLower + fUpper);
    for (let k = 1; k < N; k++) {
      const xk = lower + k * h;
      const fk = this.evaluate(xk);
      if (fk === null) {
        // 區間內含有奇異點
        return { area: NaN, valid: false };
      }
      sum += fk;
    }

    const area = sign * sum * h;
    return {
      area: Number.isFinite(area) ? area : 0,
      valid: Number.isFinite(area)
    };
  }

  /**
   * 取樣繪製曲線點陣列，智慧偵測並斷開奇異點與垂直漸近線
   * @param {number} xMin 
   * @param {number} xMax 
   * @param {number} pointsCount 
   * @param {boolean} isDerivative 
   * @returns {Array<{x: number, y: number | null}>}
   */
  sampleCurve(xMin, xMax, pointsCount = 600, isDerivative = false) {
    const points = [];
    if (xMin >= xMax) return points;

    const dx = (xMax - xMin) / (pointsCount - 1);
    let prevY = null;

    for (let i = 0; i < pointsCount; i++) {
      const x = xMin + i * dx;
      const y = isDerivative ? this.evaluateDerivative(x) : this.evaluate(x);

      if (y === null || !Number.isFinite(y)) {
        points.push({ x, y: null });
        prevY = null;
        continue;
      }

      // 檢查漸近線奇異跳躍（例如 1/x 跨越 0 時由正極大跳至負極大）
      if (prevY !== null && Math.abs(y - prevY) > (Math.abs(y) + Math.abs(prevY) + 10) * 10) {
        points.push({ x, y: null }); // 斷開線段
      }

      points.push({ x, y });
      prevY = y;
    }

    return points;
  }

  /**
   * 計算切線兩端點資訊
   * 通過 (x0, f(x0))，斜率 m = f'(x0)
   * 向兩側各延伸視窗寬度的 25%
   * @param {number} x0 
   * @param {number} xSpan - 視窗橫向總寬度 (xMax - xMin)
   */
  computeTangent(x0, xSpan) {
    const y0 = this.evaluate(x0);
    const m = this.evaluateDerivative(x0);

    if (y0 === null || m === null) {
      return null;
    }

    const deltaX = xSpan * 0.25;
    const x1 = x0 - deltaX;
    const y1 = y0 - m * deltaX;
    const x2 = x0 + deltaX;
    const y2 = y0 + m * deltaX;

    return {
      x0,
      y0,
      slope: m,
      x1,
      y1,
      x2,
      y2
    };
  }
}

// 註冊至全域命名空間
window.CalculusEngine = CalculusEngine;

