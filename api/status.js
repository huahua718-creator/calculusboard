import { hasServerApiKey } from '../lib/gemini_proxy.js';

/**
 * Report whether the server environment has GEMINI_API_KEY configured.
 * Never exposes the actual key value.
 */
export async function GET() {
  return Response.json({
    hasServerKey: hasServerApiKey(),
  });
}
