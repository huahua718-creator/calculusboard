import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GET as handleStatusGet } from '../api/status.js';
import { GET as handleModelsGet } from '../api/models.js';
import { POST as handleAnalyzePost } from '../api/analyze.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function loadEnvFile(filePath, override = false) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let val = line.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (override || !(key in process.env)) {
      process.env[key] = val;
    }
  }
}

// Load .env first, then .env.local overrides .env (unless set in shell environment).
const preExistingEnv = new Set(Object.keys(process.env));
loadEnvFile(path.join(ROOT_DIR, '.env'), false);
loadEnvFile(path.join(ROOT_DIR, '.env.local'), true);
for (const key of preExistingEnv) {
  process.env[key] = process.env[key];
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function toWebRequest(req, pathname) {
  const origin = `http://${req.headers.host || 'localhost'}`;
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (Array.isArray(v)) {
      headers.set(k, v.join(', '));
    } else if (v !== undefined) {
      headers.set(k, v);
    }
  }
  const init = { method: req.method, headers };
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const body = await readRequestBody(req);
    if (body.length > 0) {
      init.body = body;
    }
  }
  return new Request(`${origin}${pathname}`, init);
}

async function sendWebResponse(res, webRes) {
  const headers = {};
  webRes.headers.forEach((value, key) => {
    headers[key] = value;
  });
  res.writeHead(webRes.status, headers);
  const buffer = Buffer.from(await webRes.arrayBuffer());
  res.end(buffer);
}

const API_ROUTES = {
  'GET /api/status': handleStatusGet,
  'GET /api/models': handleModelsGet,
  'POST /api/analyze': handleAnalyzePost,
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const routeKey = `${req.method} ${url.pathname}`;

  if (routeKey in API_ROUTES) {
    try {
      const webReq = await toWebRequest(req, url.pathname + url.search);
      const webRes = await API_ROUTES[routeKey](webReq);
      await sendWebResponse(res, webRes);
    } catch (err) {
      console.error(`[server] ${routeKey} error:`, err);
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Internal Server Error' }));
    }
    return;
  }

  const relPath = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\/+/, '');
  const resolvedPath = path.resolve(PUBLIC_DIR, relPath);
  if (!resolvedPath.startsWith(PUBLIC_DIR + path.sep) && resolvedPath !== path.join(PUBLIC_DIR, 'index.html')) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  if (!fs.existsSync(resolvedPath) || fs.statSync(resolvedPath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  const ext = path.extname(resolvedPath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
  fs.createReadStream(resolvedPath).pipe(res);
});

const port = Number(process.env.PORT) || 8080;
server.listen(port, () => {
  const keyState = process.env.GEMINI_API_KEY ? '已載入伺服器端 GEMINI_API_KEY' : '未設定 GEMINI_API_KEY';
  console.log(`Physics Calculus Blackboard server running at http://localhost:${port} (${keyState})`);
});
