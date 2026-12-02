import { generateWithModel, resolveApiKey } from '../lib/gemini_proxy.js';

/**
 * Proxy generateContent requests to Gemini API without exposing GEMINI_API_KEY to browsers.
 */
export async function POST(request) {
  const { apiKey } = resolveApiKey(request);
  if (!apiKey) {
    return Response.json(
      { error: { message: '尚未設定 Gemini API Key（請設定伺服器環境變數 GEMINI_API_KEY 或自訂金鑰）' } },
      { status: 400 }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: { message: '請求 JSON 格式無效' } }, { status: 400 });
  }

  try {
    const result = await generateWithModel(apiKey, body?.model, body?.payload);
    return Response.json(result.data, { status: result.status });
  } catch (err) {
    console.error('[api/analyze] Gemini proxy error:', err.message);
    return Response.json(
      { error: { message: err.message || '伺服器呼叫 Gemini API 失敗' } },
      { status: err.status || 500 }
    );
  }
}
