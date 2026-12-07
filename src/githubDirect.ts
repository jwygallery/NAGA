import { NagaAppData } from './types';
import { cleanGitHubRepoInput, generateDefaultDataTsContent } from './dataTemplate';

export { cleanGitHubRepoInput, generateDefaultDataTsContent };

export interface GitHubDirectConfig {
  token: string;
  repo: string;
  branch: string;
}

const GITHUB_CONFIG_STORAGE_KEY = 'naga_github_direct_config';
const UPLOAD_PREVIEW_SESSION_KEY = 'naga_upload_preview_cache';

// Keep optional static-mode GitHub Personal Access Token strictly in JS memory (never persisted to localStorage)
let inMemoryGitHubToken = '';

// Runtime cache mapping `/uploads/<filename>` -> `data:image/jpeg;base64,...`
// Keeps uploaded photos immediately visible on GitHub Pages before deployment rebuild completes
const runtimePreviewCache = new Map<string, string>();

try {
  if (typeof window !== 'undefined' && window.sessionStorage) {
    const saved = window.sessionStorage.getItem(UPLOAD_PREVIEW_SESSION_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as Record<string, string>;
      Object.entries(parsed).forEach(([k, v]) => {
        if (k && typeof v === 'string') runtimePreviewCache.set(k, v);
      });
    }
  }
} catch {}

export function cacheUploadPreview(path: string, dataUrl: string): void {
  if (!path || !dataUrl) return;
  runtimePreviewCache.set(path, dataUrl);
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const entries = Array.from(runtimePreviewCache.entries()).slice(-12);
      const obj = Object.fromEntries(entries);
      window.sessionStorage.setItem(UPLOAD_PREVIEW_SESSION_KEY, JSON.stringify(obj));
    }
  } catch {
    // Ignore sessionStorage quota errors; in-memory Map still works
  }
}

export function getApiBaseUrl(): string {
  const raw = (import.meta.env?.VITE_API_BASE_URL || '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return '';
  }
}

export function resolveApiUrl(apiPath: string): string {
  const normalizedPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  const base = getApiBaseUrl();
  if (!base) return normalizedPath;
  return `${base}${normalizedPath}`;
}

/**
 * Resolves `/images/*` and `/uploads/*` URLs so they work both on root hosts (Cloud Run / localhost)
 * and subpath deployments on GitHub Pages (`*.github.io/<repo>/`) using `import.meta.env.BASE_URL`.
 */
export function resolveAssetUrl(url: string | undefined | null): string {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';

  // Immediate Data URL preview for newly uploaded assets in serverless (github.io) mode
  const cachedPreview = runtimePreviewCache.get(trimmed);
  if (cachedPreview) {
    return cachedPreview;
  }

  // Block dangerous URI schemes (javascript:, vbscript:, non-raster data: URIs)
  if (/^(javascript:|vbscript:)/i.test(trimmed)) {
    return '';
  }

  // Allow only safe raster image Data URLs, blob URLs, and HTTP(S) URLs unchanged
  if (/^data:/i.test(trimmed)) {
    return /^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(trimmed) ? trimmed : '';
  }
  if (/^(blob:|https?:\/\/)/i.test(trimmed)) {
    return trimmed;
  }

  const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;

  // When a Cloud Run backend URL is configured on static hosting, load /uploads/* directly
  // from the backend so newly uploaded photos appear immediately without waiting for Pages rebuilds.
  if (normalizedPath.startsWith('/uploads/')) {
    const apiBase = getApiBaseUrl();
    if (apiBase) {
      return `${apiBase}${normalizedPath}`;
    }
  }

  const rawBase = (import.meta.env?.BASE_URL || '/').trim();
  const base = rawBase.replace(/\/+$/, '');

  if (base === '.') {
    return `.${normalizedPath}`;
  }

  if (base && base !== '/') {
    if (normalizedPath.startsWith(`${base}/`)) {
      return normalizedPath;
    }
    return `${base}${normalizedPath}`;
  }

  // Fallback subpath detection if Vite BASE_URL was `/` when hosted at `https://<user>.github.io/<repo>/`
  if (typeof window !== 'undefined' && /\.github\.io$/i.test(window.location.hostname)) {
    const pathSegments = window.location.pathname.split('/').filter(Boolean);
    if (pathSegments.length > 0) {
      const repoPrefix = `/${pathSegments[0]}`;
      if (!normalizedPath.startsWith(`${repoPrefix}/`)) {
        return `${repoPrefix}${normalizedPath}`;
      }
    }
  }

  return normalizedPath;
}

export function getGitHubDirectConfig(): GitHubDirectConfig {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(GITHUB_CONFIG_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<GitHubDirectConfig>;
        const repo = cleanGitHubRepoInput(parsed.repo || 'jwygallery/NAGA') || 'jwygallery/NAGA';
        const branch = (parsed.branch || 'main').trim() || 'main';
        // Scrub any legacy token field previously stored in localStorage
        if (parsed.token) {
          window.localStorage.setItem(GITHUB_CONFIG_STORAGE_KEY, JSON.stringify({ repo, branch }));
        }
        return {
          token: inMemoryGitHubToken,
          repo,
          branch,
        };
      }
    }
  } catch {}
  return {
    token: inMemoryGitHubToken,
    repo: 'jwygallery/NAGA',
    branch: 'main',
  };
}

export function saveGitHubDirectConfig(config: GitHubDirectConfig): GitHubDirectConfig {
  const normalized: GitHubDirectConfig = {
    token: (config.token || '').trim(),
    repo: cleanGitHubRepoInput(config.repo || 'jwygallery/NAGA') || 'jwygallery/NAGA',
    branch: (config.branch || 'main').trim() || 'main',
  };
  inMemoryGitHubToken = normalized.token;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      // Persist only non-sensitive repo/branch metadata; never write tokens to localStorage
      window.localStorage.setItem(
        GITHUB_CONFIG_STORAGE_KEY,
        JSON.stringify({ repo: normalized.repo, branch: normalized.branch })
      );
    }
  } catch {}
  return normalized;
}

export function clearGitHubDirectConfig(): void {
  inMemoryGitHubToken = '';
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(GITHUB_CONFIG_STORAGE_KEY);
    }
  } catch {}
}

export function hasGitHubDirectConfig(): boolean {
  const cfg = getGitHubDirectConfig();
  return Boolean(cfg.token && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(cfg.repo) && cfg.branch);
}

function getDirectGitHubHeaders(token: string): Record<string, string> {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'Content-Type': 'application/json',
  };
}

/**
 * Browser-side image resizing & compression via HTML5 <canvas>.
 * Constrains max width/height to 1600px while preserving aspect ratio, compressed to JPEG quality 0.82.
 */
export function compressImageFile(
  file: File,
  maxDimension = 1600,
  quality = 0.82
): Promise<string> {
  return new Promise((resolve, reject) => {
    const readRawAsDataUrl = () => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error('이미지 파일을 읽을 수 없습니다.'));
      reader.readAsDataURL(file);
    };

    if (file.type === 'image/svg+xml' || file.type === 'image/gif') {
      readRawAsDataUrl();
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;

        if (!width || !height) {
          URL.revokeObjectURL(objectUrl);
          readRawAsDataUrl();
          return;
        }

        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');

        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          readRawAsDataUrl();
          return;
        }

        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        URL.revokeObjectURL(objectUrl);

        resolve(canvas.toDataURL('image/jpeg', quality));
      } catch {
        URL.revokeObjectURL(objectUrl);
        readRawAsDataUrl();
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      readRawAsDataUrl();
    };

    img.src = objectUrl;
  });
}

/**
 * Directly uploads a compressed image Data URL to GitHub Contents API:
 * `PUT /repos/{owner}/{repo}/contents/public/uploads/{filename}`
 * Caches the Data URL for immediate UI preview while returning `/uploads/{filename}` for persistence.
 */
export async function uploadImageViaGitHubDirect(
  dataUrl: string,
  originalFilename: string
): Promise<{ ok: boolean; url?: string; filename?: string; message: string }> {
  const cfg = getGitHubDirectConfig();
  if (!cfg.token || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(cfg.repo)) {
    return {
      ok: false,
      message: 'GitHub Token과 저장소(owner/repo) 설정이 필요합니다.',
    };
  }

  let mimeType = 'image/jpeg';
  let base64Content = dataUrl;
  const match = dataUrl.match(/^data:([A-Za-z0-9.+/-]+);base64,(.+)$/);
  if (match && match.length === 3) {
    mimeType = match[1].toLowerCase();
    base64Content = match[2];
  }

  const allowedMimeExt: Record<string, string> = {
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/gif': '.gif',
  };
  const ext = allowedMimeExt[mimeType];
  if (!ext) {
    return {
      ok: false,
      message: '지원하지 않는 이미지 형식입니다. JPG, PNG, WEBP, GIF 파일만 업로드할 수 있습니다.',
    };
  }

  const safeBaseName =
    (originalFilename || 'naga_asset')
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_') || 'naga_asset';
  const finalFilename = `${Date.now()}_${safeBaseName}${ext}`;
  const repoPath = `public/uploads/${finalFilename}`;
  const apiUrl = `https://api.github.com/repos/${cfg.repo}/contents/${repoPath}`;
  const headers = getDirectGitHubHeaders(cfg.token);

  try {
    let existingSha: string | undefined;
    const checkRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(cfg.branch)}`, {
      method: 'GET',
      headers,
    });
    if (checkRes.ok) {
      const checkJson = (await checkRes.json()) as { sha?: string };
      existingSha = checkJson?.sha;
    }

    const putBody: Record<string, unknown> = {
      message: `chore(cms): Upload asset ${finalFilename}`,
      content: base64Content,
      branch: cfg.branch,
    };
    if (existingSha) {
      putBody.sha = existingSha;
    }

    const putRes = await fetch(apiUrl, {
      method: 'PUT',
      headers,
      body: JSON.stringify(putBody),
    });

    if (!putRes.ok) {
      const errText = await putRes.text();
      return {
        ok: false,
        message: `GitHub 이미지 업로드 실패 (${putRes.status}): ${errText.slice(0, 140)}`,
      };
    }

    const savedUrl = `/uploads/${finalFilename}`;
    cacheUploadPreview(savedUrl, dataUrl);

    return {
      ok: true,
      url: savedUrl,
      filename: finalFilename,
      message: '사진이 성공적으로 업로드되었습니다.',
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'GitHub 사진 업로드 중 오류가 발생했습니다.',
    };
  }
}

/**
 * Browser-side Atomic 3-Way Commit via GitHub Git Data API (Tree & Commit):
 * Commits `data/db.json`, `public/data/db.json`, and `src/defaultData.ts` in one commit.
 */
export async function commitDataViaGitHubDirect(
  normalizedData: NagaAppData
): Promise<{ ok: boolean; commitUrl?: string; message: string }> {
  const cfg = getGitHubDirectConfig();
  if (!cfg.token || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(cfg.repo)) {
    return {
      ok: false,
      message: 'GitHub Token과 저장소(owner/repo) 설정이 필요합니다.',
    };
  }

  const headers = getDirectGitHubHeaders(cfg.token);
  const dbJsonContent = JSON.stringify(normalizedData, null, 2);
  const defaultDataTsContent = generateDefaultDataTsContent(normalizedData);
  const timestamp = new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
  const commitMessage = `chore(cms): Update NAGA 3-way data via browser Admin Console (${timestamp})`;

  try {
    // 1. Get latest commit SHA on target branch
    const refRes = await fetch(
      `https://api.github.com/repos/${cfg.repo}/git/ref/heads/${encodeURIComponent(cfg.branch)}`,
      { method: 'GET', headers, cache: 'no-store' }
    );
    if (!refRes.ok) {
      throw new Error(`저장소 확인 실패 (${refRes.status})`);
    }
    const refJson = (await refRes.json()) as { object?: { sha?: string } };
    const latestCommitSha = refJson?.object?.sha;
    if (!latestCommitSha) {
      throw new Error('저장소 최신 상태를 확인할 수 없습니다.');
    }

    // 2. Get base tree SHA
    const commitRes = await fetch(
      `https://api.github.com/repos/${cfg.repo}/git/commits/${latestCommitSha}`,
      { method: 'GET', headers, cache: 'no-store' }
    );
    if (!commitRes.ok) {
      throw new Error(`저장소 정보 조회 실패 (${commitRes.status})`);
    }
    const commitJson = (await commitRes.json()) as { tree?: { sha?: string } };
    const baseTreeSha = commitJson?.tree?.sha;
    if (!baseTreeSha) {
      throw new Error('저장소 기준 정보를 확인할 수 없습니다.');
    }

    // 3. Create new tree with all 3 synchronized files
    const treeRes = await fetch(`https://api.github.com/repos/${cfg.repo}/git/trees`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        base_tree: baseTreeSha,
        tree: [
          { path: 'data/db.json', mode: '100644', type: 'blob', content: dbJsonContent },
          { path: 'public/data/db.json', mode: '100644', type: 'blob', content: dbJsonContent },
          { path: 'src/defaultData.ts', mode: '100644', type: 'blob', content: defaultDataTsContent },
        ],
      }),
    });
    if (!treeRes.ok) {
      const errText = await treeRes.text();
      throw new Error(`저장 데이터 준비 실패 (${treeRes.status}): ${errText.slice(0, 140)}`);
    }
    const treeJson = (await treeRes.json()) as { sha?: string };
    const newTreeSha = treeJson?.sha;
    if (!newTreeSha) {
      throw new Error('저장 데이터 준비 중 오류가 발생했습니다.');
    }

    // 4. Create atomic commit
    const newCommitRes = await fetch(`https://api.github.com/repos/${cfg.repo}/git/commits`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        message: commitMessage,
        tree: newTreeSha,
        parents: [latestCommitSha],
      }),
    });
    if (!newCommitRes.ok) {
      const errText = await newCommitRes.text();
      throw new Error(`저장 생성 실패 (${newCommitRes.status}): ${errText.slice(0, 140)}`);
    }
    const newCommitJson = (await newCommitRes.json()) as { sha?: string; html_url?: string };
    const newCommitSha = newCommitJson?.sha;
    const commitUrl =
      newCommitJson?.html_url || `https://github.com/${cfg.repo}/commit/${newCommitSha}`;

    // 5. Fast-forward branch ref
    const updateRefRes = await fetch(
      `https://api.github.com/repos/${cfg.repo}/git/refs/heads/${encodeURIComponent(cfg.branch)}`,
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
      throw new Error(`저장 반영 실패 (${updateRefRes.status}): ${errText.slice(0, 140)}`);
    }

    return {
      ok: true,
      commitUrl,
      message: '모든 변경사항이 성공적으로 저장되었습니다.',
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'GitHub 저장 중 오류가 발생했습니다.',
    };
  }
}

/**
 * Fetches the latest `data/db.json` directly from GitHub Contents API when running on static hosting
 * with a configured token, so recently committed changes appear immediately even before GH Pages rebuilds.
 */
export async function fetchLatestDbFromGitHubDirect(): Promise<Record<string, unknown> | null> {
  const cfg = getGitHubDirectConfig();
  if (!cfg.token || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(cfg.repo)) {
    return null;
  }

  try {
    const res = await fetch(
      `https://api.github.com/repos/${cfg.repo}/contents/data/db.json?ref=${encodeURIComponent(cfg.branch)}`,
      {
        method: 'GET',
        headers: getDirectGitHubHeaders(cfg.token),
        cache: 'no-store',
      }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { content?: string; encoding?: string };
    if (json?.content && json.encoding === 'base64') {
      const binary = atob(json.content.replace(/\n/g, ''));
      const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
      const decoded = new TextDecoder('utf-8').decode(bytes);
      const parsed = JSON.parse(decoded);
      return parsed && typeof parsed === 'object' ? parsed : null;
    }
  } catch {}
  return null;
}
