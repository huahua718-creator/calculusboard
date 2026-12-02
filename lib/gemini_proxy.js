/**
 * Server-side Gemini API proxy helpers.
 * Keeps GEMINI_API_KEY strictly on the server (Vercel env vars or local .env.local).
 */

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const DEFAULT_FLASH_MODEL = 'gemini-flash-lite-latest';
const SAFE_MODEL_RE = /^[a-zA-Z0-9._-]+$/;

export function sanitizeApiKey(raw) {
  return String(raw || '').trim().replace(/^["']|["']$/g, '');
}

export function hasServerApiKey() {
  return Boolean(sanitizeApiKey(process.env.GEMINI_API_KEY));
}

/**
 * Resolve API key from optional per-request user override header or server env.
 * Never returns or logs the key back to clients.
 */
export function resolveApiKey(request) {
  const userKey = sanitizeApiKey(request.headers.get('x-user-gemini-key'));
  if (userKey) {
    return { apiKey: userKey, source: 'custom' };
  }
  const serverKey = sanitizeApiKey(process.env.GEMINI_API_KEY);
  if (serverKey) {
    return { apiKey: serverKey, source: 'server' };
  }
  return { apiKey: '', source: 'none' };
}

export function buildCandidateModels(dynamicModel) {
  return Array.from(
    new Set(
      [
        DEFAULT_FLASH_MODEL,
        dynamicModel,
        'gemini-flash-latest',
        'gemini-3-flash-preview',
        'gemini-3.6-flash',
        'gemini-2.5-flash',
      ].filter(Boolean)
    )
  );
}

export async function fetchFlashModels(apiKey) {
  const response = await fetch(`${GEMINI_API_BASE}/models`, {
    method: 'GET',
    headers: {
      'x-goog-api-key': apiKey,
    },
  });

  if (!response.ok) {
    let message = `HTTP ${response.status}`;
    try {
      const errJson = await response.json();
      if (errJson?.error?.message) {
        message = `HTTP ${response.status}: ${errJson.error.message}`;
      }
    } catch {
      // Ignore parse errors for non-JSON upstream errors.
    }
    const err = new Error(message);
    err.status = response.status;
    throw err;
  }

  const result = await response.json();
  let dynamicModel = DEFAULT_FLASH_MODEL;

  if (Array.isArray(result.models)) {
    const flashModels = result.models
      .filter((m) => {
        const name = (m.name || '').toLowerCase();
        const hasGen =
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent');
        const isFlash = name.includes('flash');
        const isExcluded =
          name.includes('tts') ||
          name.includes('image') ||
          name.includes('computer-use') ||
          name.includes('omni') ||
          name.includes('exp');
        return hasGen && isFlash && !isExcluded;
      })
      .map((m) => m.name.replace(/^models\//, ''));

    if (flashModels.length > 0) {
      flashModels.sort((a, b) =>
        b.localeCompare(a, undefined, { numeric: true, sensitivity: 'base' })
      );
      dynamicModel = flashModels[0];
    }
  }

  return {
    dynamicModel,
    candidates: buildCandidateModels(dynamicModel),
  };
}

export async function generateWithModel(apiKey, model, payload) {
  if (!model || !SAFE_MODEL_RE.test(model)) {
    const err = new Error('無效的模型名稱');
    err.status = 400;
    throw err;
  }
  if (!payload || typeof payload !== 'object') {
    const err = new Error('缺少有效的請求內容 payload');
    err.status = 400;
    throw err;
  }

  const upstreamUrl = `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:generateContent`;
  const upstreamRes = await fetch(upstreamUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify(payload),
  });

  const text = await upstreamRes.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }

  return {
    ok: upstreamRes.ok,
    status: upstreamRes.status,
    data,
  };
}
