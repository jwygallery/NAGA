import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import QRCode from 'qrcode';
import { DEFAULT_NAGA_DATA, normalizeNagaData } from './src/defaultData.js';
import { cleanGitHubRepoInput, generateDefaultDataTsContent } from './src/dataTemplate.js';
import {
  parseAppRoute,
  resolvePageSeo,
  injectSeoIntoHtml,
  buildSitemapXml,
} from './src/seo.js';
import type { NagaAppData } from './src/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
const isProduction = process.env.NODE_ENV === 'production';

// Directories & Files
const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const ADMIN_AUTH_FILE = path.join(DATA_DIR, '.admin-auth.json');
const PUBLIC_DATA_DIR = path.join(__dirname, 'public', 'data');
const PUBLIC_DB_FILE = path.join(PUBLIC_DATA_DIR, 'db.json');
const DEFAULT_DATA_TS_FILE = path.join(__dirname, 'src', 'defaultData.ts');
const UPLOADS_DIR = path.resolve(__dirname, 'public', 'uploads');
const IMAGES_DIR = path.resolve(__dirname, 'public', 'images');

// Ephemeral HMAC session signing secret (reads process.env.SESSION_SECRET if provided)
const SESSION_SECRET =
  (process.env.SESSION_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const TOTP_STEP_SECONDS = 30;
const TOTP_WINDOW = 1;
const OTP_ISSUER = 'NAGA Admin';
const OTP_ACCOUNT = 'admin';
const SETUP_TTL_MS = 10 * 60 * 1000;
const AUTH_RATE_LIMIT_MAX = 5;
const AUTH_RATE_LIMIT_WINDOW_MS = 60 * 1000;

interface ClaimedAdminAuth {
  otpSecret: string;
  claimedAt: string;
}

const pendingOtpSetups = new Map<string, { secret: string; expiresAt: number }>();
const authRateLimits = new Map<string, { count: number; resetAt: number }>();
let lastAcceptedTotpStep = -1;

function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function base32Decode(input: string): Buffer | null {
  const cleaned = input.toUpperCase().replace(/[\s=-]+/g, '');
  if (!cleaned || !/^[A-Z2-7]+$/.test(cleaned)) return null;
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) return null;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return bytes.length >= 10 ? Buffer.from(bytes) : null;
}

function generateTotpForCounter(secretBuf: Buffer, counter: number): string {
  const counterBuf = Buffer.alloc(8);
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  counterBuf.writeUInt32BE(high, 0);
  counterBuf.writeUInt32BE(low, 4);

  const hmac = crypto.createHmac('sha1', secretBuf).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

function verifyTotpCode(
  secretBase32: string,
  rawCode: string,
  enforceReplayProtection = true
): { valid: boolean; matchedStep?: number; replayed?: boolean } {
  const cleanedCode = rawCode.replace(/[\s-]+/g, '');
  if (!/^\d{6}$/.test(cleanedCode)) {
    return { valid: false };
  }
  const secretBuf = base32Decode(secretBase32);
  if (!secretBuf) {
    return { valid: false };
  }

  const nowStep = Math.floor(Date.now() / 1000 / TOTP_STEP_SECONDS);
  const codeBuf = Buffer.from(cleanedCode, 'utf8');
  let matchedStep: number | undefined;

  for (let delta = -TOTP_WINDOW; delta <= TOTP_WINDOW; delta++) {
    const step = nowStep + delta;
    const expected = generateTotpForCounter(secretBuf, step);
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (crypto.timingSafeEqual(codeBuf, expectedBuf)) {
      matchedStep = step;
    }
  }

  if (matchedStep === undefined) {
    return { valid: false };
  }

  if (enforceReplayProtection && matchedStep <= lastAcceptedTotpStep) {
    return { valid: false, replayed: true };
  }

  return { valid: true, matchedStep };
}

function getClientIp(req: express.Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

const AUTH_GLOBAL_RATE_LIMIT_MAX = 20;

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const globalEntry = authRateLimits.get('__global__');
  if (globalEntry) {
    if (now >= globalEntry.resetAt) {
      authRateLimits.delete('__global__');
    } else if (globalEntry.count >= AUTH_GLOBAL_RATE_LIMIT_MAX) {
      return true;
    }
  }
  const entry = authRateLimits.get(ip);
  if (!entry) return false;
  if (now >= entry.resetAt) {
    authRateLimits.delete(ip);
    return false;
  }
  return entry.count >= AUTH_RATE_LIMIT_MAX;
}

function recordAuthFailure(ip: string) {
  const now = Date.now();
  for (const key of [ip, '__global__']) {
    const entry = authRateLimits.get(key);
    if (!entry || now >= entry.resetAt) {
      authRateLimits.set(key, { count: 1, resetAt: now + AUTH_RATE_LIMIT_WINDOW_MS });
    } else {
      entry.count += 1;
    }
  }
  if (authRateLimits.size > 500) {
    for (const [key, val] of authRateLimits.entries()) {
      if (key !== '__global__' && now >= val.resetAt) authRateLimits.delete(key);
    }
  }
}

function clearAuthFailures(ip: string) {
  authRateLimits.delete(ip);
}

function readClaimedAdminAuth(): ClaimedAdminAuth | null {
  try {
    if (!fs.existsSync(ADMIN_AUTH_FILE)) return null;
    const raw = JSON.parse(fs.readFileSync(ADMIN_AUTH_FILE, 'utf-8')) as Partial<ClaimedAdminAuth>;
    if (typeof raw?.otpSecret === 'string' && base32Decode(raw.otpSecret)) {
      return {
        otpSecret: raw.otpSecret.trim().toUpperCase().replace(/[\s=-]+/g, ''),
        claimedAt: typeof raw.claimedAt === 'string' ? raw.claimedAt : '',
      };
    }
  } catch {}
  return null;
}

function getConfiguredEnvOtpSecret(): string {
  const raw = (process.env.ADMIN_OTP_SECRET || '').trim();
  return raw && base32Decode(raw) ? raw.toUpperCase().replace(/[\s=-]+/g, '') : '';
}

function getAdminAuthStatus() {
  const configuredViaEnv = Boolean(getConfiguredEnvOtpSecret());
  const claimed = Boolean(readClaimedAdminAuth());
  return {
    authType: 'totp' as const,
    configuredViaEnv,
    claimed,
    needsSetup: !configuredViaEnv && !claimed,
  };
}

function issueAdminSessionToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'admin',
      exp: Date.now() + SESSION_TTL_MS,
      nonce: crypto.randomBytes(8).toString('hex'),
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminSessionToken(token: string | undefined | null): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;

  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return parsed?.role === 'admin' && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

function requireAdminAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = match ? match[1].trim() : '';
  if (!verifyAdminSessionToken(token)) {
    return res.status(401).json({
      success: false,
      unauthorized: true,
      message: '관리자 인증이 만료되었거나 유효하지 않습니다. 다시 로그인해 주세요.',
    });
  }
  return next();
}

// In-memory cache for site data so GET /api/data responds immediately without hitting GitHub or disk repeatedly
let cachedAppData: NagaAppData | null = null;
const inFlightUploadFetches = new Map<string, Promise<Buffer | null>>();

for (const dir of [DATA_DIR, PUBLIC_DATA_DIR, UPLOADS_DIR]) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

const SAFE_UPLOAD_FILENAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,199}$/;
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const ALLOWED_UPLOAD_MIME_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

function isSafeUploadFilename(filename: string): boolean {
  return Boolean(
    filename &&
      SAFE_UPLOAD_FILENAME_RE.test(filename) &&
      !filename.includes('..') &&
      !filename.includes('/') &&
      !filename.includes('\\')
  );
}

function getMimeTypeFromFilename(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.svg') return 'image/svg+xml';
  return 'image/jpeg';
}

// Initialize db.json and public/data/db.json if not present
if (!fs.existsSync(DB_FILE)) {
  try {
    const initialJson = JSON.stringify(DEFAULT_NAGA_DATA, null, 2);
    fs.writeFileSync(DB_FILE, initialJson, 'utf-8');
    fs.writeFileSync(PUBLIC_DB_FILE, initialJson, 'utf-8');
  } catch (err) {
    console.error('Failed to initialize db.json:', err);
  }
} else if (!fs.existsSync(PUBLIC_DB_FILE)) {
  try {
    fs.copyFileSync(DB_FILE, PUBLIC_DB_FILE);
  } catch (err) {
    console.error('Failed to sync public/data/db.json:', err);
  }
}

// ============================================================================
// GITHUB REPOSITORY SYNC ENGINE (Atomic Git Data API + Contents API)
// ============================================================================
interface GitHubSyncState {
  lastSyncAt: string | null;
  lastCommitUrl: string | null;
  lastError: string | null;
}

const githubSyncState: GitHubSyncState = {
  lastSyncAt: null,
  lastCommitUrl: null,
  lastError: null,
};

function getGitHubConfig() {
  const token = (process.env.GITHUB_TOKEN || '').trim();
  const branch = (process.env.GITHUB_BRANCH || 'main').trim() || 'main';
  const cleanedRepo = cleanGitHubRepoInput(process.env.GITHUB_REPO || '');
  const isValidRepo = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(cleanedRepo);

  return {
    token,
    repo: isValidRepo ? cleanedRepo : '',
    branch,
    canWrite: Boolean(token && isValidRepo),
    canRead: Boolean(isValidRepo),
  };
}

function getGitHubHeaders(token: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'NAGA-Admin-CMS',
    'Cache-Control': 'no-cache, no-store',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

// Fetch binary file (e.g. public/uploads/<filename>) directly from GitHub API using GITHUB_TOKEN
async function fetchBinaryFileFromGitHub(repoPath: string): Promise<Buffer | null> {
  const { token, repo, branch, canRead } = getGitHubConfig();
  if (!canRead) return null;

  try {
    const rawHeaders: Record<string, string> = {
      ...getGitHubHeaders(token),
      Accept: 'application/vnd.github.raw+json',
    };

    const encodedPath = repoPath
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/');
    const apiUrl = `https://api.github.com/repos/${repo}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`;
    const res = await fetch(apiUrl, { method: 'GET', headers: rawHeaders });
    if (!res.ok) return null;

    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const jsonObj = (await res.json()) as { content?: string; encoding?: string };
      if (jsonObj?.content && jsonObj.encoding === 'base64') {
        const buf = Buffer.from(jsonObj.content.replace(/\n/g, ''), 'base64');
        return buf.length > 0 ? buf : null;
      }
      return null;
    }

    const arrayBuffer = await res.arrayBuffer();
    const buf = Buffer.from(arrayBuffer);
    return buf.length > 0 ? buf : null;
  } catch (err) {
    console.warn(`[NAGA Server] Failed to fetch binary ${repoPath} from GitHub:`, err);
    return null;
  }
}

// Atomic multi-file commit via GitHub Git Data API (commits data/db.json, public/data/db.json, and src/defaultData.ts in 1 commit)
async function commitMultipleTextFilesToGitHub(
  files: Array<{ repoPath: string; content: string }>,
  commitMessage: string
): Promise<{ ok: boolean; commitUrl?: string; message: string }> {
  const { token, repo, branch, canWrite } = getGitHubConfig();
  if (!canWrite) {
    return {
      ok: false,
      message: 'GITHUB_TOKEN 또는 GITHUB_REPO 환경변수가 설정되지 않아 로컬 서버에만 저장되었습니다.',
    };
  }

  const headers = {
    ...getGitHubHeaders(token),
    'Content-Type': 'application/json',
  };

  try {
    // 1. Get latest commit SHA on target branch
    const refRes = await fetch(
      `https://api.github.com/repos/${repo}/git/ref/heads/${encodeURIComponent(branch)}`,
      { method: 'GET', headers }
    );
    if (!refRes.ok) {
      throw new Error(`Failed to fetch branch ref (${refRes.status})`);
    }
    const refData = (await refRes.json()) as { object?: { sha?: string } };
    const latestCommitSha = refData?.object?.sha;
    if (!latestCommitSha) {
      throw new Error('Could not resolve latestCommitSha');
    }

    // 2. Get base tree SHA of that commit
    const commitRes = await fetch(
      `https://api.github.com/repos/${repo}/git/commits/${latestCommitSha}`,
      { method: 'GET', headers }
    );
    if (!commitRes.ok) {
      throw new Error(`Failed to fetch base commit (${commitRes.status})`);
    }
    const commitData = (await commitRes.json()) as { tree?: { sha?: string } };
    const baseTreeSha = commitData?.tree?.sha;
    if (!baseTreeSha) {
      throw new Error('Could not resolve baseTreeSha');
    }

    // 3. Create new tree with all updated files
    const treeEntries = files.map((f) => ({
      path: f.repoPath,
      mode: '100644',
      type: 'blob',
      content: f.content,
    }));

    const createTreeRes = await fetch(`https://api.github.com/repos/${repo}/git/trees`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        base_tree: baseTreeSha,
        tree: treeEntries,
      }),
    });
    if (!createTreeRes.ok) {
      const errText = await createTreeRes.text();
      throw new Error(`Failed to create git tree (${createTreeRes.status}): ${errText.slice(0, 150)}`);
    }
    const treeData = (await createTreeRes.json()) as { sha?: string };
    const newTreeSha = treeData?.sha;

    // 4. Create commit
    const createCommitRes = await fetch(`https://api.github.com/repos/${repo}/git/commits`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        message: commitMessage,
        tree: newTreeSha,
        parents: [latestCommitSha],
      }),
    });
    if (!createCommitRes.ok) {
      const errText = await createCommitRes.text();
      throw new Error(`Failed to create commit (${createCommitRes.status}): ${errText.slice(0, 150)}`);
    }
    const newCommitData = (await createCommitRes.json()) as { sha?: string; html_url?: string };
    const newCommitSha = newCommitData?.sha;
    const commitUrl = newCommitData?.html_url || `https://github.com/${repo}/commit/${newCommitSha}`;

    // 5. Update branch reference to point to new commit
    const updateRefRes = await fetch(
      `https://api.github.com/repos/${repo}/git/refs/heads/${encodeURIComponent(branch)}`,
      {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          sha: newCommitSha,
          force: true,
        }),
      }
    );
    if (!updateRefRes.ok) {
      const errText = await updateRefRes.text();
      throw new Error(`Failed to update branch ref (${updateRefRes.status}): ${errText.slice(0, 150)}`);
    }

    githubSyncState.lastSyncAt = new Date().toISOString();
    githubSyncState.lastCommitUrl = commitUrl;
    githubSyncState.lastError = null;

    return {
      ok: true,
      commitUrl,
      message: '모든 변경사항이 저장되었습니다.',
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'GitHub 저장 중 오류';
    githubSyncState.lastError = errMsg;
    return { ok: false, message: errMsg };
  }
}

async function upsertFileToGitHub(
  repoPath: string,
  contentBuffer: Buffer,
  commitMessage: string
): Promise<{ ok: boolean; commitUrl?: string; downloadUrl?: string; message: string }> {
  const { token, repo, branch, canWrite } = getGitHubConfig();
  if (!canWrite) {
    return {
      ok: false,
      message: 'GITHUB_TOKEN 또는 GITHUB_REPO 환경변수가 설정되지 않아 로컬 서버에만 저장되었습니다.',
    };
  }

  const apiUrl = `https://api.github.com/repos/${repo}/contents/${repoPath}`;
  const headers = getGitHubHeaders(token);

  try {
    let existingSha: string | undefined;
    const getRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, {
      method: 'GET',
      headers,
    });

    if (getRes.ok) {
      const existingData = (await getRes.json()) as { sha?: string };
      if (existingData && existingData.sha) {
        existingSha = existingData.sha;
      }
    }

    const putBody: Record<string, unknown> = {
      message: commitMessage,
      content: contentBuffer.toString('base64'),
      branch,
    };
    if (existingSha) {
      putBody.sha = existingSha;
    }

    const putRes = await fetch(apiUrl, {
      method: 'PUT',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(putBody),
    });

    if (!putRes.ok) {
      const errText = await putRes.text();
      const errMsg = `GitHub API 오류 (${putRes.status}): ${errText.slice(0, 180)}`;
      githubSyncState.lastError = errMsg;
      return { ok: false, message: errMsg };
    }

    const putData = (await putRes.json()) as {
      commit?: { html_url?: string };
      content?: { download_url?: string };
    };
    const commitUrl = putData?.commit?.html_url;
    const downloadUrl = putData?.content?.download_url;
    githubSyncState.lastSyncAt = new Date().toISOString();
    githubSyncState.lastCommitUrl = commitUrl || null;
    githubSyncState.lastError = null;

    return {
      ok: true,
      commitUrl,
      downloadUrl,
      message: '사진이 저장되었습니다.',
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'GitHub 통신 중 알 수 없는 오류';
    githubSyncState.lastError = errMsg;
    return { ok: false, message: errMsg };
  }
}

async function syncDatabaseToGitHub(reason: string, includeAppSourceFiles = false) {
  const { canWrite } = getGitHubConfig();
  if (!canWrite) {
    return {
      ok: false,
      configured: false,
      message:
        '서버에 저장되었습니다. (GitHub 자동 연동을 사용하려면 환경변수에 GITHUB_TOKEN 및 GITHUB_REPO를 설정하세요)',
    };
  }

  try {
    const dbText = fs.readFileSync(DB_FILE, 'utf-8');
    const defaultDataTsText = fs.readFileSync(DEFAULT_DATA_TS_FILE, 'utf-8');
    const timestamp = new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
    const commitMessage = `chore(cms): ${reason} (${timestamp})`;

    const filesToCommit: Array<{ repoPath: string; content: string }> = [
      { repoPath: 'data/db.json', content: dbText },
      { repoPath: 'public/data/db.json', content: dbText },
      { repoPath: 'src/defaultData.ts', content: defaultDataTsText },
    ];

    if (includeAppSourceFiles) {
      const extraPaths = [
        'index.html',
        'vite.config.ts',
        'src/index.css',
        'src/types.ts',
        'src/dataTemplate.ts',
        'src/seo.ts',
        'src/githubDirect.ts',
        'src/App.tsx',
        'src/components/AdminLoginModal.tsx',
        'src/components/AdminConsoleModal.tsx',
        'src/components/BlogBlockListEditor.tsx',
        'src/components/BlogPostBlocks.tsx',
        'server.ts',
        'netlify.toml',
        'netlify/functions/api.mjs',
      ];
      for (const relPath of extraPaths) {
        const absPath = path.join(__dirname, relPath);
        if (fs.existsSync(absPath)) {
          filesToCommit.push({
            repoPath: relPath,
            content: fs.readFileSync(absPath, 'utf-8'),
          });
        }
      }
    }

    const res = await commitMultipleTextFilesToGitHub(filesToCommit, commitMessage);

    return {
      ok: res.ok,
      configured: true,
      commitUrl: res.commitUrl,
      message: res.message,
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      message: err instanceof Error ? err.message : 'GitHub 동기화 실패',
    };
  }
}

// Background hydration for any missing/0-byte uploaded images in public/uploads
async function hydrateUploadsFromGitHubInBackground(targetRef: string) {
  const { token, repo, canRead } = getGitHubConfig();
  if (!canRead) return;

  const headers = getGitHubHeaders(token);
  try {
    const uploadsListUrl = `https://api.github.com/repos/${repo}/contents/public/uploads?ref=${encodeURIComponent(targetRef)}`;
    const uploadsRes = await fetch(uploadsListUrl, { method: 'GET', headers });
    if (!uploadsRes.ok) return;

    const items = (await uploadsRes.json()) as Array<{ name?: string; type?: string; size?: number }>;
    if (!Array.isArray(items)) return;

    for (const item of items) {
      if (item.type === 'file' && item.name && (item.size ?? 0) > 0) {
        const safeName = path.basename(item.name);
        const localPath = path.join(UPLOADS_DIR, safeName);
        const needsDownload = !fs.existsSync(localPath) || fs.statSync(localPath).size === 0;
        if (needsDownload) {
          const buf = await fetchBinaryFileFromGitHub(`public/uploads/${safeName}`);
          if (buf && buf.length > 0) {
            await fs.promises.mkdir(UPLOADS_DIR, { recursive: true });
            await fs.promises.writeFile(localPath, buf);
            console.log(`[NAGA Server] Hydrated uploaded image from GitHub: /uploads/${safeName} (${buf.length} bytes)`);
          }
        }
      }
    }
  } catch (err) {
    console.warn('[NAGA Server] Background upload hydration warning:', err);
  }
}

// Pull latest data/db.json from GitHub ONCE on server startup and populate in-memory + disk cache
async function pullDatabaseFromGitHubOnStartup() {
  const { token, repo, branch, canRead } = getGitHubConfig();
  if (!canRead) {
    cachedAppData = readDatabaseFromDisk();
    return;
  }

  const headers = getGitHubHeaders(token);

  try {
    // Resolve latest commit SHA on branch so GitHub never serves a stale cached ref
    let targetRef = branch;
    const refRes = await fetch(
      `https://api.github.com/repos/${repo}/git/ref/heads/${encodeURIComponent(branch)}`,
      { method: 'GET', headers, signal: AbortSignal.timeout(4000) }
    );
    if (refRes.ok) {
      const refData = (await refRes.json()) as { object?: { sha?: string } };
      if (refData?.object?.sha) {
        targetRef = refData.object.sha;
      }
    }

    const apiUrl = `https://api.github.com/repos/${repo}/contents/data/db.json?ref=${encodeURIComponent(targetRef)}`;
    const res = await fetch(apiUrl, { method: 'GET', headers, signal: AbortSignal.timeout(4000) });
    if (res.ok) {
      const fileObj = (await res.json()) as { content?: string; encoding?: string };
      if (fileObj?.content && fileObj.encoding === 'base64') {
        const decoded = Buffer.from(fileObj.content.replace(/\n/g, ''), 'base64').toString('utf-8');
        const parsed = JSON.parse(decoded);
        const normalized = normalizeNagaData(parsed);
        const formatted = JSON.stringify(normalized, null, 2);
        cachedAppData = normalized;
        fs.writeFileSync(DB_FILE, formatted, 'utf-8');
        fs.writeFileSync(PUBLIC_DB_FILE, formatted, 'utf-8');
        fs.writeFileSync(DEFAULT_DATA_TS_FILE, generateDefaultDataTsContent(normalized), 'utf-8');
        githubSyncState.lastSyncAt = new Date().toISOString();
        console.log(`[NAGA Server] Pulled & cached latest data/db.json from GitHub (${repo}@${targetRef.slice(0, 7)})`);
      }
    }

    // Hydrate uploads in background so server startup is instantaneous
    void hydrateUploadsFromGitHubInBackground(targetRef);
  } catch (err) {
    console.warn('[NAGA Server] Could not pull initial db.json from GitHub:', err);
  } finally {
    if (!cachedAppData) {
      cachedAppData = readDatabaseFromDisk();
    }
  }
}

function getAllowedCorsOrigins(): Set<string> {
  const allowed = new Set<string>();
  const rawAllowed = (process.env.ALLOWED_ORIGINS || '').trim();
  for (const item of rawAllowed.split(',')) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        allowed.add(parsed.origin);
      }
    } catch {}
  }

  const appUrl = (process.env.APP_URL || '').trim();
  if (appUrl && appUrl !== 'MY_APP_URL') {
    try {
      const parsed = new URL(appUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        allowed.add(parsed.origin);
      }
    } catch {}
  }

  const gh = getGitHubConfig();
  if (gh.repo) {
    const owner = gh.repo.split('/')[0]?.toLowerCase();
    if (owner) {
      allowed.add(`https://${owner}.github.io`);
    }
  }

  return allowed;
}

function isSameHostOrigin(req: express.Request, reqOrigin: string): boolean {
  try {
    const parsedOrigin = new URL(reqOrigin);
    if (parsedOrigin.protocol !== 'https:' && parsedOrigin.protocol !== 'http:') {
      return false;
    }
    const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    return Boolean(rawHost && parsedOrigin.host.toLowerCase() === rawHost);
  } catch {
    return false;
  }
}

// Baseline security headers (iframe-compatible for AI Studio preview & custom domain deployment)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

// Strict Origin-Checked CORS Middleware (allows same-origin custom domains, configured origins & GitHub Pages; zero wildcards)
app.use((req, res, next) => {
  const reqOrigin = req.headers.origin;
  const allowedOrigins = getAllowedCorsOrigins();
  const isAllowedOrigin =
    typeof reqOrigin === 'string' &&
    (allowedOrigins.has(reqOrigin) || isSameHostOrigin(req, reqOrigin));

  if (isAllowedOrigin) {
    res.setHeader('Access-Control-Allow-Origin', reqOrigin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Max-Age', '86400');
  }

  if (req.method === 'OPTIONS') {
    if (isAllowedOrigin) {
      return res.status(204).end();
    }
    return res.status(403).end();
  }

  return next();
});

// Middleware
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

const IMAGE_CACHE_CONTROL = 'public, max-age=31536000, immutable';
const staticImageOptions = {
  maxAge: '365d',
  immutable: true,
  setHeaders: (res: express.Response, filePath: string) => {
    res.setHeader('Cache-Control', IMAGE_CACHE_CONTROL);
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (filePath.toLowerCase().endsWith('.svg')) {
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    }
  },
};

// Dynamic proxy + local disk cache for /uploads/:filename
// On Cloud Run restart when public/uploads/ is empty, fetches once from GitHub, writes to local disk, and caches immutably
app.get('/uploads/:filename', async (req, res) => {
  const filename = path.basename(req.params.filename || '');
  if (!isSafeUploadFilename(filename)) {
    return res.status(404).end();
  }

  const mimeType = getMimeTypeFromFilename(filename);
  const localPath = path.resolve(UPLOADS_DIR, filename);
  if (!localPath.startsWith(UPLOADS_DIR + path.sep)) {
    return res.status(400).end();
  }

  const applyUploadHeaders = () => {
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', IMAGE_CACHE_CONTROL);
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (mimeType === 'image/svg+xml') {
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    }
  };

  try {
    if (fs.existsSync(localPath)) {
      const stat = await fs.promises.stat(localPath);
      if (stat.size > 0) {
        applyUploadHeaders();
        return res.sendFile(localPath);
      }
    }

    let fetchPromise = inFlightUploadFetches.get(filename);
    if (!fetchPromise) {
      fetchPromise = fetchBinaryFileFromGitHub(`public/uploads/${filename}`).finally(() => {
        inFlightUploadFetches.delete(filename);
      });
      inFlightUploadFetches.set(filename, fetchPromise);
    }

    const remoteBuffer = await fetchPromise;
    if (remoteBuffer && remoteBuffer.length > 0) {
      try {
        await fs.promises.mkdir(UPLOADS_DIR, { recursive: true });
        await fs.promises.writeFile(localPath, remoteBuffer);
      } catch (writeErr) {
        console.warn('[NAGA Server] Could not cache remote upload to disk:', writeErr);
      }
      applyUploadHeaders();
      return res.send(remoteBuffer);
    }
  } catch (err) {
    console.error(`[NAGA Server] Error serving /uploads/${filename}:`, err);
  }

  return res.status(404).end();
});

// Serve static uploads, static images (with 1-year immutable caching), and static data
app.use('/uploads', express.static(UPLOADS_DIR, staticImageOptions));
app.use('/images', express.static(IMAGES_DIR, staticImageOptions));
app.use('/data', express.static(PUBLIC_DATA_DIR));

// Helper to read database from disk
function readDatabaseFromDisk(): NagaAppData {
  try {
    if (fs.existsSync(DB_FILE)) {
      const content = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(content);
      return normalizeNagaData(parsed);
    }
  } catch (err) {
    console.error('Error reading db.json:', err);
  }
  return DEFAULT_NAGA_DATA;
}

// Helper to get database from in-memory cache (populates from disk once if empty)
function readDatabase(): NagaAppData {
  if (cachedAppData) {
    return cachedAppData;
  }
  cachedAppData = readDatabaseFromDisk();
  return cachedAppData;
}

// Helper to write database (updates in-memory cache + data/db.json, public/data/db.json, AND src/defaultData.ts)
function writeDatabase(data: unknown) {
  try {
    const normalized = normalizeNagaData(data as Record<string, unknown>);
    cachedAppData = normalized;
    const jsonString = JSON.stringify(normalized, null, 2);
    fs.writeFileSync(DB_FILE, jsonString, 'utf-8');
    fs.writeFileSync(PUBLIC_DB_FILE, jsonString, 'utf-8');
    fs.writeFileSync(DEFAULT_DATA_TS_FILE, generateDefaultDataTsContent(normalized), 'utf-8');
    return true;
  } catch (err) {
    console.error('Error writing to db.json:', err);
    return false;
  }
}

// ============================================================================
// API ROUTES
// ============================================================================

// 0. Health check for Cloud Run
app.get('/api/health', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  return res.json({ ok: true });
});

// 1. Admin Authentication Status (Google OTP / TOTP)
app.get('/api/auth/status', (_req, res) => {
  const status = getAdminAuthStatus();
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  return res.json({
    success: true,
    authType: status.authType,
    needsSetup: status.needsSetup,
    configuredViaEnv: status.configuredViaEnv,
  });
});

// 1-b. One-Time First-Run Google OTP Setup Init (generates secret & QR; locked once claimed or env configured)
app.post('/api/auth/setup/init', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const clientIp = getClientIp(req);
  if (isRateLimited(clientIp)) {
    return res.status(429).json({
      success: false,
      message: '요청이 너무 많습니다. 1분 후 다시 시도해 주세요.',
    });
  }

  const status = getAdminAuthStatus();
  if (!status.needsSetup) {
    return res.status(403).json({
      success: false,
      message: '이미 구글 OTP가 등록되어 있습니다.',
    });
  }

  try {
    const now = Date.now();
    for (const [id, entry] of pendingOtpSetups.entries()) {
      if (now >= entry.expiresAt) pendingOtpSetups.delete(id);
    }
    if (pendingOtpSetups.size >= 20) {
      const oldestKey = pendingOtpSetups.keys().next().value;
      if (oldestKey) pendingOtpSetups.delete(oldestKey);
    }

    const secret = base32Encode(crypto.randomBytes(20));
    const setupId = crypto.randomBytes(16).toString('hex');
    pendingOtpSetups.set(setupId, { secret, expiresAt: now + SETUP_TTL_MS });

    const label = encodeURIComponent(`${OTP_ISSUER}:${OTP_ACCOUNT}`);
    const issuer = encodeURIComponent(OTP_ISSUER);
    const otpauthUrl = `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=${TOTP_STEP_SECONDS}`;

    const qrDataUrl = await QRCode.toDataURL(otpauthUrl, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#000000',
        light: '#FFFFFF',
      },
    });

    return res.json({
      success: true,
      setupId,
      secret,
      qrDataUrl,
      issuer: OTP_ISSUER,
      account: OTP_ACCOUNT,
    });
  } catch (err) {
    console.error('[NAGA Server] Failed to generate OTP QR setup:', err);
    return res.status(500).json({
      success: false,
      message: 'OTP QR 코드 생성 중 오류가 발생했습니다.',
    });
  }
});

// 1-c. One-Time First-Run Google OTP Setup Verify (verifies 6-digit code & locks registration)
app.post('/api/auth/setup/verify', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const status = getAdminAuthStatus();
  if (!status.needsSetup) {
    return res.status(403).json({
      success: false,
      message: '이미 구글 OTP가 등록되어 있습니다. 로그인해 주세요.',
    });
  }

  const clientIp = getClientIp(req);
  if (isRateLimited(clientIp)) {
    return res.status(429).json({
      success: false,
      message: '인증 시도가 너무 많습니다. 1분 후 다시 시도해 주세요.',
    });
  }

  const { setupId, code } = req.body || {};
  if (typeof setupId !== 'string' || !setupId || typeof code !== 'string' || !code.trim()) {
    return res.status(400).json({
      success: false,
      message: '구글 OTP 앱에 표시된 6자리 코드를 입력해 주세요.',
    });
  }

  const pending = pendingOtpSetups.get(setupId);
  if (!pending || Date.now() >= pending.expiresAt) {
    pendingOtpSetups.delete(setupId);
    return res.status(400).json({
      success: false,
      expired: true,
      message: 'QR 등록 시간이 만료되었습니다. 새 QR 코드로 다시 시도해 주세요.',
    });
  }

  const verification = verifyTotpCode(pending.secret, code, false);
  if (!verification.valid) {
    recordAuthFailure(clientIp);
    return res.status(401).json({
      success: false,
      message: 'OTP 코드가 일치하지 않습니다. 구글 OTP 앱의 현재 6자리 숫자를 확인해 주세요.',
    });
  }

  const record: ClaimedAdminAuth = {
    otpSecret: pending.secret,
    claimedAt: new Date().toISOString(),
  };

  try {
    // Allow replacing legacy password-only file only if no OTP secret has been claimed yet
    if (fs.existsSync(ADMIN_AUTH_FILE) && !readClaimedAdminAuth()) {
      fs.unlinkSync(ADMIN_AUTH_FILE);
    }
    fs.writeFileSync(ADMIN_AUTH_FILE, JSON.stringify(record, null, 2), {
      encoding: 'utf-8',
      flag: 'wx',
      mode: 0o600,
    });
  } catch (err) {
    const errCode = (err as NodeJS.ErrnoException)?.code;
    if (errCode === 'EEXIST') {
      return res.status(409).json({
        success: false,
        message: '이미 구글 OTP가 등록되었습니다. 로그인해 주세요.',
      });
    }
    return res.status(500).json({
      success: false,
      message: '구글 OTP 설정 저장 중 오류가 발생했습니다.',
    });
  }

  pendingOtpSetups.clear();
  clearAuthFailures(clientIp);
  if (typeof verification.matchedStep === 'number') {
    lastAcceptedTotpStep = verification.matchedStep;
  }

  return res.json({
    success: true,
    token: issueAdminSessionToken(),
    message: '구글 OTP 등록이 완료되어 로그인되었습니다.',
  });
});

// 1-d. Google OTP (TOTP) Admin Login (verified server-side only)
app.post('/api/auth/login', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const clientIp = getClientIp(req);
  if (isRateLimited(clientIp)) {
    return res.status(429).json({
      success: false,
      message: '인증 시도가 너무 많습니다. 1분 후 다시 시도해 주세요.',
    });
  }

  const { code } = req.body || {};
  if (typeof code !== 'string' || !/^\d{6}$/.test(code.replace(/[\s-]+/g, ''))) {
    return res.status(400).json({
      success: false,
      message: '구글 OTP 6자리 숫자를 정확히 입력해 주세요.',
    });
  }

  const envSecret = getConfiguredEnvOtpSecret();
  const activeSecret = envSecret || readClaimedAdminAuth()?.otpSecret || '';

  if (!activeSecret) {
    return res.status(403).json({
      success: false,
      needsSetup: true,
      message: '구글 OTP가 아직 등록되지 않았습니다. 먼저 QR 코드를 등록해 주세요.',
    });
  }

  const verification = verifyTotpCode(activeSecret, code, true);
  if (verification.valid) {
    clearAuthFailures(clientIp);
    if (typeof verification.matchedStep === 'number') {
      lastAcceptedTotpStep = verification.matchedStep;
    }
    return res.json({
      success: true,
      token: issueAdminSessionToken(),
      message: '구글 OTP 인증에 성공했습니다.',
    });
  }

  recordAuthFailure(clientIp);
  return res.status(401).json({
    success: false,
    message: verification.replayed
      ? '방금 사용한 코드입니다. 30초 뒤 새로 생성되는 6자리 코드를 입력해 주세요.'
      : 'OTP 코드가 올바르지 않습니다. 구글 OTP 앱의 현재 6자리 숫자를 확인해 주세요.',
  });
});

// 2. Get Site Data (awaits bounded startup sync once, then serves instantaneously from cache)
let initialStartupSyncPromise: Promise<void> | null = null;

app.get('/api/data', async (_req, res) => {
  if (initialStartupSyncPromise) {
    await initialStartupSyncPromise.catch(() => {});
  }
  const data = readDatabase();
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.json({
    success: true,
    data,
  });
});

// 3. Update Site Data (+ Atomic GitHub Commit & Push of db.json, public/data/db.json, and src/defaultData.ts)
app.post('/api/data', requireAdminAuth, async (req, res) => {
  const newData = req.body;
  if (!newData || typeof newData !== 'object') {
    return res.status(400).json({ success: false, message: '유효하지 않은 데이터 형식입니다.' });
  }

  const success = writeDatabase(newData);
  if (!success) {
    return res.status(500).json({ success: false, message: '데이터베이스 저장에 실패했습니다.' });
  }

  const ghResult = await syncDatabaseToGitHub('Update NAGA site content & comments via Admin Console', true);

  return res.json({
    success: true,
    githubSynced: ghResult.ok,
    githubConfigured: ghResult.configured,
    githubCommitUrl: ghResult.commitUrl || null,
    message: ghResult.configured
      ? ghResult.ok
        ? '모든 변경사항이 성공적으로 저장되었습니다.'
        : `서버에는 저장되었으나 GitHub 반영 실패: ${ghResult.message}`
      : '데이터가 서버에 저장되었습니다.',
  });
});

// 4. Reset Site Data to Seed Defaults (+ Auto GitHub Commit & Push)
app.post('/api/data/reset', requireAdminAuth, async (req, res) => {
  const success = writeDatabase(DEFAULT_NAGA_DATA);
  if (!success) {
    return res.status(500).json({ success: false, message: '데이터 초기화에 실패했습니다.' });
  }

  const ghResult = await syncDatabaseToGitHub('Reset NAGA site content to default', false);
  return res.json({
    success: true,
    data: DEFAULT_NAGA_DATA,
    githubSynced: ghResult.ok,
    message: '기본 데이터로 초기화되었습니다.',
  });
});

// 5. Upload Image File (Base64) (+ Auto GitHub Commit & Push to public/uploads/)
// Always returns permanent `/uploads/<filename>` path (never expiring ?token=... URLs)
app.post('/api/upload', requireAdminAuth, async (req, res) => {
  try {
    const { imageBase64, filename } = req.body || {};
    if (!imageBase64 || typeof imageBase64 !== 'string') {
      return res.status(400).json({ success: false, message: '이미지 데이터가 없습니다.' });
    }

    let mimeType = 'image/jpeg';
    let base64Data = imageBase64;
    const matches = imageBase64.match(/^data:([A-Za-z0-9.+/-]+);base64,(.+)$/);
    if (matches && matches.length === 3) {
      mimeType = matches[1].toLowerCase();
      base64Data = matches[2];
    }

    const ext = ALLOWED_UPLOAD_MIME_EXT[mimeType];
    if (!ext) {
      return res.status(400).json({
        success: false,
        message: '지원하지 않는 이미지 형식입니다. JPG, PNG, WEBP, GIF 파일만 업로드할 수 있습니다.',
      });
    }

    const safeBaseName =
      (typeof filename === 'string' ? filename : 'naga_asset')
        .replace(/\.[^/.]+$/, '')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 80) || 'naga_asset';
    const finalFilename = `${Date.now()}_${safeBaseName}${ext}`;
    if (!isSafeUploadFilename(finalFilename)) {
      return res.status(400).json({ success: false, message: '잘못된 파일 이름입니다.' });
    }
    const targetPath = path.resolve(UPLOADS_DIR, finalFilename);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      return res.status(400).json({ success: false, message: '잘못된 파일 이름입니다.' });
    }

    const buffer = Buffer.from(base64Data, 'base64');
    if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
      return res.status(400).json({
        success: false,
        message: '이미지 용량이 비어 있거나 최대 크기(15MB)를 초과했습니다.',
      });
    }
    fs.writeFileSync(targetPath, buffer);

    const { canWrite } = getGitHubConfig();
    let githubUploaded = false;
    if (canWrite) {
      const ghUpload = await upsertFileToGitHub(
        `public/uploads/${finalFilename}`,
        buffer,
        `chore(cms): Upload asset ${finalFilename}`
      );
      githubUploaded = ghUpload.ok;
    }

    // Always use permanent relative path `/uploads/<filename>` so private repo tokens never expire
    const publicUrl = `/uploads/${finalFilename}`;
    return res.json({
      success: true,
      url: publicUrl,
      filename: finalFilename,
      githubUploaded,
      message: githubUploaded
        ? '사진이 성공적으로 업로드 및 저장되었습니다.'
        : '사진이 성공적으로 업로드되었습니다.',
    });
  } catch (err) {
    console.error('Upload error:', err);
    return res.status(500).json({
      success: false,
      message: '이미지 파일 저장 중 오류가 발생했습니다.',
    });
  }
});

// 6. GitHub Sync Status (Admin-only) & Manual Full Push Endpoint
app.get('/api/github/status', requireAdminAuth, (_req, res) => {
  const gh = getGitHubConfig();
  return res.json({
    success: true,
    configured: gh.canWrite,
    repo: gh.repo || null,
    branch: gh.branch,
    lastSyncAt: githubSyncState.lastSyncAt,
    lastCommitUrl: githubSyncState.lastCommitUrl,
    lastError: githubSyncState.lastError,
  });
});

app.post('/api/github/push', requireAdminAuth, async (req, res) => {
  const gh = getGitHubConfig();
  if (!gh.canWrite) {
    return res.status(400).json({
      success: false,
      configured: false,
      message:
        '환경변수에 GITHUB_TOKEN 과 GITHUB_REPO(예: owner/repo)를 설정하면 저장 시 GitHub에도 자동 반영됩니다.',
    });
  }

  if (req.body && req.body.data && typeof req.body.data === 'object') {
    writeDatabase(req.body.data);
  }

  // Push db.json, public/data/db.json, src/defaultData.ts, and app source files atomically
  const dbSync = await syncDatabaseToGitHub('Sync NAGA site data, comments & source from Admin Console', true);

  if (dbSync.ok) {
    return res.json({
      success: true,
      configured: true,
      commitUrl: dbSync.commitUrl || null,
      lastSyncAt: githubSyncState.lastSyncAt,
      message: dbSync.message,
    });
  }

  return res.status(500).json({
    success: false,
    configured: true,
    message: dbSync.message,
  });
});

// Catch-all for unknown /api/* routes so they always return JSON 404 (never index.html)
app.all('/api/*', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(404).json({ success: false, message: '요청하신 API 경로를 찾을 수 없습니다.' });
});

const SAFE_HOST_RE = /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/;

function resolveRequestOrigin(req: express.Request): string {
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();
  const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const proto = rawProto === 'http' ? 'http' : 'https';
  if (SAFE_HOST_RE.test(rawHost)) {
    return `${proto}://${rawHost}`;
  }
  const appUrl = (process.env.APP_URL || '').trim();
  if (appUrl && appUrl !== 'MY_APP_URL') {
    try {
      const parsed = new URL(appUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {}
  }
  return '';
}

// SEO endpoints: /robots.txt and dynamic /sitemap.xml with ko/en hreflang alternates
app.get('/robots.txt', (req, res) => {
  const origin = resolveRequestOrigin(req);
  const lines = ['User-agent: *', 'Allow: /', 'Disallow: /api/'];
  if (origin) {
    lines.push('', `Sitemap: ${origin}/sitemap.xml`);
  }
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  return res.send(`${lines.join('\n')}\n`);
});

app.get('/sitemap.xml', async (req, res) => {
  if (initialStartupSyncPromise) {
    await initialStartupSyncPromise.catch(() => {});
  }
  const origin = resolveRequestOrigin(req);
  const xml = buildSitemapXml(readDatabase(), origin);
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  return res.send(xml);
});

// ============================================================================
// SERVER INITIALIZATION (Vite in dev, static in prod)
// ============================================================================
async function startServer() {
  cachedAppData = readDatabaseFromDisk();
  initialStartupSyncPromise = pullDatabaseFromGitHubOnStartup().finally(() => {
    initialStartupSyncPromise = null;
  });

  const httpServer = http.createServer(app);

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        ws: { server: httpServer },
      },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    const devIndexPath = path.join(__dirname, 'index.html');
    app.get('*', async (req, res, next) => {
      const reqPath = req.path || '/';
      if (/\.[a-zA-Z0-9]{1,8}$/.test(reqPath) && !reqPath.endsWith('.html')) {
        return next();
      }
      try {
        if (initialStartupSyncPromise) {
          await initialStartupSyncPromise.catch(() => {});
        }
        const rawHtml = fs.readFileSync(devIndexPath, 'utf-8');
        const transformedHtml = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        const origin = resolveRequestOrigin(req);
        const route = parseAppRoute(reqPath, '');
        const seo = resolvePageSeo(route, readDatabase(), origin);
        const finalHtml = injectSeoIntoHtml(transformedHtml, seo);
        res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.end(finalHtml);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        return next(err);
      }
    });
  } else {
    const distDir = path.join(__dirname, 'dist');
    const distIndexPath = path.join(distDir, 'index.html');
    const rawDistIndexHtml = fs.existsSync(distIndexPath)
      ? fs.readFileSync(distIndexPath, 'utf-8')
      : '';

    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: '365d',
        immutable: true,
        setHeaders: (res) => {
          res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        },
      })
    );
    app.use(
      express.static(distDir, {
        index: false,
      })
    );
    app.get('*', async (req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      if (!rawDistIndexHtml) {
        return res.sendFile(distIndexPath);
      }

      if (initialStartupSyncPromise) {
        await initialStartupSyncPromise.catch(() => {});
      }

      const origin = resolveRequestOrigin(req);
      const route = parseAppRoute(req.path || '/', '');
      const seo = resolvePageSeo(route, readDatabase(), origin);
      const htmlWithSeo = injectSeoIntoHtml(rawDistIndexHtml, seo);

      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.send(htmlWithSeo);
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`[NAGA Server] Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[NAGA Server] Fatal error starting server:', err);
});
