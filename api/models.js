import {
  buildCandidateModels,
  fetchFlashModels,
  resolveApiKey,
} from '../lib/gemini_proxy.js';

/**
 * Probe available Gemini Flash models on the server using the configured key.
 */
export async function GET(request) {
  const { apiKey, source } = resolveApiKey(request);
  if (!apiKey) {
    return Response.json(
      { error: '尚未設定 Gemini API Key（伺服器未設定環境變數且未提供自訂金鑰）' },
      { status: 400 }
    );
  }

  try {
    const result = await fetchFlashModels(apiKey);
    return Response.json({
      source,
      ...result,
    });
  } catch (err) {
    console.error('[api/models] Gemini model probe failed:', err.message);
    const status = err.status || 500;
    if (status === 400 || status === 401 || status === 403) {
      return Response.json({ error: err.message }, { status });
    }
    return Response.json({
      source,
      dynamicModel: 'gemini-flash-lite-latest',
      candidates: buildCandidateModels('gemini-flash-lite-latest'),
      warning: err.message,
    });
  }
}
