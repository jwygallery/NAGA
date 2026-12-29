// Netlify Serverless Function for NAGA™ Admin CMS & GitHub Auto-Push
// Atomically commits data/db.json, public/data/db.json, and src/defaultData.ts to GitHub
// Also serves /uploads/:filename directly from GitHub so private repo raw tokens never expire

import crypto from 'crypto';

const NETLIFY_SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

const NETLIFY_FALLBACK_RANDOM_SECRET = crypto.randomBytes(32).toString('hex');

function getNetlifySessionSecret() {
  const explicit = (process.env.SESSION_SECRET || '').trim();
  if (explicit) return explicit;
  const otpSecret = (process.env.ADMIN_OTP_SECRET || '').trim();
  if (otpSecret) {
    return crypto.createHash('sha256').update(`naga-netlify-session:${otpSecret}`, 'utf8').digest('hex');
  }
  return NETLIFY_FALLBACK_RANDOM_SECRET;
}

function base32Decode(input) {
  const cleaned = String(input || '').toUpperCase().replace(/[\s=-]+/g, '');
  if (!cleaned || !/^[A-Z2-7]+$/.test(cleaned)) return null;
  let bits = 0;
  let value = 0;
  const bytes = [];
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

function generateTotpForCounter(secretBuf, counter) {
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  counterBuf.writeUInt32BE(counter >>> 0, 4);
  const hmac = crypto.createHmac('sha1', secretBuf).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

function verifyTotp(secretBase32, rawCode) {
  const cleaned = String(rawCode || '').replace(/[\s-]+/g, '');
  if (!/^\d{6}$/.test(cleaned)) return false;
  const secretBuf = base32Decode(secretBase32);
  if (!secretBuf) return false;
  const nowStep = Math.floor(Date.now() / 1000 / 30);
  const codeBuf = Buffer.from(cleaned, 'utf8');
  let valid = false;
  for (let delta = -1; delta <= 1; delta++) {
    const expected = generateTotpForCounter(secretBuf, nowStep + delta);
    if (crypto.timingSafeEqual(codeBuf, Buffer.from(expected, 'utf8'))) {
      valid = true;
    }
  }
  return valid;
}

function issueNetlifyToken() {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'admin',
      exp: Date.now() + NETLIFY_SESSION_TTL_MS,
      nonce: crypto.randomBytes(8).toString('hex'),
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getNetlifySessionSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyNetlifyAuth(event) {
  const headers = event.headers || {};
  const authHeader = headers.authorization || headers.Authorization || '';
  const match = String(authHeader).match(/^Bearer\s+(.+)$/i);
  const token = match ? match[1].trim() : '';
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getNetlifySessionSecret())
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return parsed?.role === 'admin' && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

function getGitHubConfig() {
  const token = (process.env.GITHUB_TOKEN || '').trim();
  const rawRepo = (process.env.GITHUB_REPO || '').trim();
  const branch = (process.env.GITHUB_BRANCH || 'main').trim() || 'main';

  let cleanedRepo = rawRepo
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');

  if (/^iamcoolkorean\//i.test(cleanedRepo)) {
    cleanedRepo = cleanedRepo.replace(/^iamcoolkorean\//i, 'jwygallery/');
  }

  const isValidRepo = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(cleanedRepo);

  return {
    token,
    repo: isValidRepo ? cleanedRepo : '',
    branch,
    canWrite: Boolean(token && isValidRepo),
    canRead: Boolean(isValidRepo),
  };
}

function getHeaders(token) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'NAGA-Netlify-CMS',
    'Cache-Control': 'no-cache, no-store',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

const SAFE_UPLOAD_FILENAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,199}$/;
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const ALLOWED_UPLOAD_MIME_EXT = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

function isSafeUploadFilename(filename) {
  return Boolean(
    filename &&
      SAFE_UPLOAD_FILENAME_RE.test(filename) &&
      !filename.includes('..') &&
      !filename.includes('/') &&
      !filename.includes('\\')
  );
}

function getMimeTypeFromFilename(filename) {
  const lower = (filename || '').toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  return 'image/jpeg';
}

function normalizeImageUrl(url) {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  const ghRawMatch = trimmed.match(
    /^https?:\/\/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/[^/]+\/(?:public\/)?uploads\/([^?#]+)(?:\?.*)?$/i
  );
  if (ghRawMatch && ghRawMatch[1]) {
    return `/uploads/${decodeURIComponent(ghRawMatch[1])}`;
  }
  const ghBlobMatch = trimmed.match(
    /^https?:\/\/github\.com\/[^/]+\/[^/]+\/(?:raw|blob)\/[^/]+\/(?:public\/)?uploads\/([^?#]+)(?:\?.*)?$/i
  );
  if (ghBlobMatch && ghBlobMatch[1]) {
    return `/uploads/${decodeURIComponent(ghBlobMatch[1])}`;
  }
  return trimmed;
}

function normalizeBlockType(type) {
  if (type === 'image') return 'image';
  if (type === 'heading') return 'heading';
  return 'text';
}

function sanitizePayloadUrls(data) {
  if (!data || typeof data !== 'object') return data;
  const copy = JSON.parse(JSON.stringify(data));
  if (copy.about && typeof copy.about === 'object') {
    copy.about = {
      title: typeof copy.about.title === 'string' ? copy.about.title : '',
      blocks: Array.isArray(copy.about.blocks)
        ? copy.about.blocks.map((b, bIdx) => {
            const blockType = normalizeBlockType(b.type);
            return {
              id: b.id || `about-block-${bIdx}`,
              type: blockType,
              content: blockType === 'image' ? normalizeImageUrl(b.content) : (b.content ?? ''),
              caption: b.caption ?? '',
            };
          })
        : [],
    };
  }
  if (Array.isArray(copy.heroSlides)) {
    copy.heroSlides = copy.heroSlides.map((s) => ({
      ...s,
      image: normalizeImageUrl(s.image),
    }));
  }
  if (Array.isArray(copy.activities)) {
    copy.activities = copy.activities.map((a) => ({
      ...a,
      images: Array.isArray(a.images) ? a.images.map((img) => normalizeImageUrl(img)).filter(Boolean) : [],
      blocks: Array.isArray(a.blocks)
        ? a.blocks.map((b, bIdx) => {
            const blockType = normalizeBlockType(b.type);
            return {
              id: b.id || `${a.id || 'act'}-block-${bIdx}`,
              type: blockType,
              content: blockType === 'image' ? normalizeImageUrl(b.content) : (b.content ?? ''),
              caption: b.caption ?? '',
            };
          })
        : undefined,
    }));
  }
  if (Array.isArray(copy.products)) {
    copy.products = copy.products.map((p) => ({
      ...p,
      subtitle: p.subtitle !== undefined ? p.subtitle : (p.usage || p.category || ''),
      usage: p.subtitle !== undefined ? p.subtitle : (p.usage || p.category || ''),
      image: normalizeImageUrl(p.image),
      images: Array.isArray(p.images) ? p.images.map((img) => normalizeImageUrl(img)).filter(Boolean) : [],
      blocks: Array.isArray(p.blocks)
        ? p.blocks.map((b, bIdx) => {
            const blockType = normalizeBlockType(b.type);
            return {
              id: b.id || `${p.id || 'prod'}-block-${bIdx}`,
              type: blockType,
              content: blockType === 'image' ? normalizeImageUrl(b.content) : (b.content ?? ''),
              caption: b.caption ?? '',
            };
          })
        : undefined,
    }));
  }
  if (Array.isArray(copy.joinNotices)) {
    copy.joinNotices = copy.joinNotices.map((j) => ({
      ...j,
      coursePhoto: normalizeImageUrl(j.coursePhoto),
    }));
  }
  if (copy.joinNotice && typeof copy.joinNotice === 'object') {
    copy.joinNotice.coursePhoto = normalizeImageUrl(copy.joinNotice.coursePhoto);
  }
  return copy;
}

function generateDefaultDataTsContent(data) {
  const defaultAboutFallback = {
    title: 'NATIONAL ALPINE GUARD ASSOCIATION',
    blocks: [
      {
        id: 'about-block-heading-0',
        type: 'heading',
        content: 'WHO WE ARE',
        caption: '',
      },
      {
        id: 'about-block-txt-0',
        type: 'text',
        content:
          'NAGA(National Alpine Guard Association)는 서울을 기반으로 산악 트레일 활동과 필드 리커버리 문화를 기록하고 실천하는 아웃도어 크루입니다.',
        caption: '',
      },
    ],
  };
  const aboutJson = JSON.stringify(data.about || defaultAboutFallback, null, 2);
  const joinNoticesJson = JSON.stringify(data.joinNotices || [data.joinNotice], null, 2);
  const productsJson = JSON.stringify(data.products || [], null, 2);
  const activitiesJson = JSON.stringify(data.activities || [], null, 2);
  const heroSlidesJson = JSON.stringify(data.heroSlides || [], null, 2);

  return `import { NagaAppData, AboutPageData, JoinNoticeItem, ProductItem, RecoveryContentBlock } from './types';

export function normalizeImageUrl(url: string | undefined | null): string {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  const ghRawMatch = trimmed.match(
    /^https?:\\/\\/raw\\.githubusercontent\\.com\\/[^/]+\\/[^/]+\\/[^/]+\\/(?:public\\/)?uploads\\/([^?#]+)(?:\\?.*)?$/i
  );
  if (ghRawMatch && ghRawMatch[1]) {
    return \`/uploads/\${decodeURIComponent(ghRawMatch[1])}\`;
  }
  const ghBlobMatch = trimmed.match(
    /^https?:\\/\\/github\\.com\\/[^/]+\\/[^/]+\\/(?:raw|blob)\\/[^/]+\\/(?:public\\/)?uploads\\/([^?#]+)(?:\\?.*)?$/i
  );
  if (ghBlobMatch && ghBlobMatch[1]) {
    return \`/uploads/\${decodeURIComponent(ghBlobMatch[1])}\`;
  }
  return trimmed;
}

export const DEFAULT_ABOUT: AboutPageData = ${aboutJson};

export const DEFAULT_JOIN_NOTICES: JoinNoticeItem[] = ${joinNoticesJson};

export const DEFAULT_PRODUCTS: ProductItem[] = ${productsJson};

export const DEFAULT_NAGA_DATA: NagaAppData = {
  about: DEFAULT_ABOUT,
  activities: ${activitiesJson},
  heroSlides: ${heroSlidesJson},
  products: DEFAULT_PRODUCTS,
  joinNotice: DEFAULT_JOIN_NOTICES[0],
  joinNotices: DEFAULT_JOIN_NOTICES,
};

function normalizeBlockType(type: unknown): RecoveryContentBlock['type'] {
  if (
    type === 'image' ||
    type === 'heading' ||
    type === 'quote' ||
    type === 'divider' ||
    type === 'list' ||
    type === 'callout'
  ) {
    return type;
  }
  return 'text';
}

function normalizeContentBlock(
  b: Partial<RecoveryContentBlock>,
  fallbackId: string
): RecoveryContentBlock {
  const blockType = normalizeBlockType(b.type);
  const block: RecoveryContentBlock = {
    id: b.id || fallbackId,
    type: blockType,
    content: blockType === 'image' ? normalizeImageUrl(b.content) : (b.content ?? ''),
    caption: b.caption ?? '',
  };
  if (b.align === 'left' || b.align === 'center' || b.align === 'right') {
    block.align = b.align;
  }
  if (b.textSize === 'sm' || b.textSize === 'base' || b.textSize === 'lg' || b.textSize === 'xl') {
    block.textSize = b.textSize;
  }
  if (b.headingLevel === 1 || b.headingLevel === 2 || b.headingLevel === 3) {
    block.headingLevel = b.headingLevel;
  }
  if (b.imageWidth === 'full' || b.imageWidth === 'wide' || b.imageWidth === 'medium') {
    block.imageWidth = b.imageWidth;
  }
  if (b.dividerStyle === 'line' || b.dividerStyle === 'short' || b.dividerStyle === 'dots') {
    block.dividerStyle = b.dividerStyle;
  }
  if (b.quoteStyle === 'bar' || b.quoteStyle === 'card' || b.quoteStyle === 'centered') {
    block.quoteStyle = b.quoteStyle;
  }
  if (b.listStyle === 'bullet' || b.listStyle === 'number') {
    block.listStyle = b.listStyle;
  }
  if (typeof b.linkUrl === 'string' && b.linkUrl.trim()) {
    block.linkUrl = b.linkUrl.trim();
  }
  return block;
}

export function normalizeNagaData(raw: Partial<NagaAppData> | null | undefined): NagaAppData {
  if (!raw || typeof raw !== 'object') {
    return DEFAULT_NAGA_DATA;
  }

  let joinNotices: JoinNoticeItem[] = [];

  if (Array.isArray(raw.joinNotices) && raw.joinNotices.length > 0) {
    joinNotices = raw.joinNotices.map((item, idx) => ({
      id: item.id || \`join-session-\${idx + 1}\`,
      isActive: item.isActive !== undefined ? item.isActive : true,
      tag: item.tag ?? 'UPCOMING EXPEDITION',
      title: item.title ?? 'NAGA EXPEDITION',
      sub: item.sub ?? '',
      description: item.description ?? '',
      coursePhoto: normalizeImageUrl(item.coursePhoto) || '/images/activity_taebaek_slide_1.jpg',
      photoArchiveTag: item.photoArchiveTag ?? 'EXPEDITION ARCHIVE',
      photoTrailTag: item.photoTrailTag ?? 'TRAIL ARCHIVE',
      targetSession: item.targetSession ?? item.title ?? 'NAGA EXPEDITION',
    }));
  } else if (raw.joinNotice && typeof raw.joinNotice === 'object') {
    const primaryFromLegacy: JoinNoticeItem = {
      id: raw.joinNotice.id || 'join-session-taebaek',
      isActive: true,
      tag: raw.joinNotice.tag ?? DEFAULT_JOIN_NOTICES[0].tag,
      title: raw.joinNotice.title ?? DEFAULT_JOIN_NOTICES[0].title,
      sub: raw.joinNotice.sub ?? DEFAULT_JOIN_NOTICES[0].sub,
      description: raw.joinNotice.description ?? DEFAULT_JOIN_NOTICES[0].description,
      coursePhoto: normalizeImageUrl(raw.joinNotice.coursePhoto) || DEFAULT_JOIN_NOTICES[0].coursePhoto,
      photoArchiveTag: raw.joinNotice.photoArchiveTag ?? DEFAULT_JOIN_NOTICES[0].photoArchiveTag,
      photoTrailTag: raw.joinNotice.photoTrailTag ?? DEFAULT_JOIN_NOTICES[0].photoTrailTag,
      targetSession: raw.joinNotice.targetSession ?? DEFAULT_JOIN_NOTICES[0].targetSession,
    };
    joinNotices = [primaryFromLegacy, ...DEFAULT_JOIN_NOTICES.slice(1)];
  } else {
    joinNotices = DEFAULT_JOIN_NOTICES;
  }

  const firstActive = joinNotices.find((n) => n.isActive) || joinNotices[0] || DEFAULT_JOIN_NOTICES[0];

  const normalizedAbout: AboutPageData =
    raw.about && typeof raw.about === 'object'
      ? {
          title: typeof raw.about.title === 'string' ? raw.about.title : DEFAULT_ABOUT.title,
          blocks:
            Array.isArray(raw.about.blocks) && raw.about.blocks.length > 0
              ? raw.about.blocks.map((b, bIdx) => normalizeContentBlock(b, \`about-block-\${bIdx}\`))
              : DEFAULT_ABOUT.blocks,
        }
      : DEFAULT_ABOUT;

  const normalizedProducts: ProductItem[] =
    Array.isArray(raw.products) && raw.products.length > 0
      ? raw.products.map((prod, idx) => {
          const fallbackDefault =
            DEFAULT_PRODUCTS.find((dp) => dp.id === prod.id) || DEFAULT_PRODUCTS[idx] || DEFAULT_PRODUCTS[0];
          const rawImages =
            Array.isArray(prod.images) && prod.images.length > 0
              ? prod.images.map((img) => normalizeImageUrl(img)).filter(Boolean)
              : undefined;
          const mainImage = normalizeImageUrl(prod.image) || fallbackDefault.image;
          const resolvedSubtitle =
            prod.subtitle !== undefined
              ? prod.subtitle
              : prod.usage || prod.category || '';
          const resolvedDetail =
            prod.detailDescription !== undefined
              ? prod.detailDescription
              : fallbackDefault?.detailDescription || prod.usage || '';
          const resolvedImages =
            rawImages && rawImages.length > 0
              ? rawImages
              : fallbackDefault && fallbackDefault.id === prod.id && fallbackDefault.images
              ? [mainImage, ...fallbackDefault.images.slice(1).map((img) => normalizeImageUrl(img))]
              : [mainImage];

          let resolvedBlocks: RecoveryContentBlock[];
          if (Array.isArray(prod.blocks) && prod.blocks.length > 0) {
            resolvedBlocks = prod.blocks.map((b, bIdx) =>
              normalizeContentBlock(b, \`\${prod.id || 'prod'}-block-\${bIdx}\`)
            );
          } else {
            resolvedBlocks = [];
            if (resolvedImages[0]) {
              resolvedBlocks.push({
                id: \`\${prod.id || 'prod'}-block-img-0\`,
                type: 'image',
                content: resolvedImages[0],
              });
            }
            if (resolvedDetail.trim()) {
              resolvedBlocks.push({
                id: \`\${prod.id || 'prod'}-block-txt-0\`,
                type: 'text',
                content: resolvedDetail,
              });
            }
            for (let i = 1; i < resolvedImages.length; i++) {
              resolvedBlocks.push({
                id: \`\${prod.id || 'prod'}-block-img-\${i}\`,
                type: 'image',
                content: resolvedImages[i],
              });
            }
          }

          return {
            ...prod,
            ...(typeof prod.slug === 'string' && prod.slug.trim()
              ? { slug: prod.slug.trim() }
              : {}),
            subtitle: resolvedSubtitle,
            usage: resolvedSubtitle,
            image: mainImage,
            detailDescription: resolvedDetail,
            images: resolvedImages,
            blocks: resolvedBlocks,
          };
        })
      : DEFAULT_PRODUCTS;

  const normalizedActivities =
    Array.isArray(raw.activities) && raw.activities.length > 0
      ? raw.activities.map((act) => {
          const normalizedImages = Array.isArray(act.images)
            ? act.images.map((img) => normalizeImageUrl(img)).filter(Boolean)
            : [];
          const resolvedDescription = act.description ?? '';

          let resolvedBlocks: RecoveryContentBlock[];
          if (Array.isArray(act.blocks) && act.blocks.length > 0) {
            resolvedBlocks = act.blocks.map((b, bIdx) =>
              normalizeContentBlock(b, \`\${act.id || 'act'}-block-\${bIdx}\`)
            );
          } else {
            resolvedBlocks = [];
            if (normalizedImages[0]) {
              resolvedBlocks.push({
                id: \`\${act.id || 'act'}-block-img-0\`,
                type: 'image',
                content: normalizedImages[0],
                caption: '',
              });
            }
            if (resolvedDescription.trim()) {
              resolvedBlocks.push({
                id: \`\${act.id || 'act'}-block-txt-0\`,
                type: 'text',
                content: resolvedDescription,
                caption: '',
              });
            }
            for (let i = 1; i < normalizedImages.length; i++) {
              resolvedBlocks.push({
                id: \`\${act.id || 'act'}-block-img-\${i}\`,
                type: 'image',
                content: normalizedImages[i],
                caption: '',
              });
            }
          }

          return {
            ...act,
            ...(typeof act.slug === 'string' && act.slug.trim()
              ? { slug: act.slug.trim() }
              : {}),
            description: resolvedDescription,
            images: normalizedImages,
            blocks: resolvedBlocks,
          };
        })
      : DEFAULT_NAGA_DATA.activities;

  const normalizedHeroSlides =
    Array.isArray(raw.heroSlides) && raw.heroSlides.length > 0
      ? raw.heroSlides.map((slide) => ({
          ...slide,
          image: normalizeImageUrl(slide.image),
        }))
      : DEFAULT_NAGA_DATA.heroSlides;

  return {
    about: normalizedAbout,
    activities: normalizedActivities,
    heroSlides: normalizedHeroSlides,
    products: normalizedProducts,
    joinNotice: firstActive,
    joinNotices,
  };
}
`;
}

// Fetch latest JSON from GitHub using exact commit SHA so GitHub CDN cache is bypassed
async function fetchJsonFromGitHub(repoPath) {
  const { token, repo, branch, canRead } = getGitHubConfig();
  if (!canRead) return null;

  const headers = getHeaders(token);

  let targetRef = branch;
  try {
    const refRes = await fetch(
      `https://api.github.com/repos/${repo}/git/ref/heads/${encodeURIComponent(branch)}`,
      { method: 'GET', headers }
    );
    if (refRes.ok) {
      const refData = await refRes.json();
      if (refData?.object?.sha) {
        targetRef = refData.object.sha;
      }
    }
  } catch {}

  const apiUrl = `https://api.github.com/repos/${repo}/contents/${repoPath}?ref=${encodeURIComponent(targetRef)}`;
  const res = await fetch(apiUrl, {
    method: 'GET',
    headers,
  });

  if (!res.ok) return null;
  const fileObj = await res.json();
  if (fileObj && fileObj.content && fileObj.encoding === 'base64') {
    const decoded = Buffer.from(fileObj.content.replace(/\n/g, ''), 'base64').toString('utf-8');
    return sanitizePayloadUrls(JSON.parse(decoded));
  }
  return null;
}

// Fetch binary image from GitHub public/uploads/<filename>
async function fetchBinaryFromGitHub(repoPath) {
  const { token, repo, branch, canRead } = getGitHubConfig();
  if (!canRead) return null;

  const headers = {
    ...getHeaders(token),
    Accept: 'application/vnd.github.raw+json',
  };

  const encodedPath = repoPath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const apiUrl = `https://api.github.com/repos/${repo}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`;
  const res = await fetch(apiUrl, { method: 'GET', headers });
  if (!res.ok) return null;

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const jsonObj = await res.json();
    if (jsonObj && jsonObj.content && jsonObj.encoding === 'base64') {
      const buf = Buffer.from(jsonObj.content.replace(/\n/g, ''), 'base64');
      return buf.length > 0 ? buf : null;
    }
    return null;
  }

  const arrayBuffer = await res.arrayBuffer();
  const buf = Buffer.from(arrayBuffer);
  return buf.length > 0 ? buf : null;
}

// Atomic multi-file commit via GitHub Git Data API
async function commitMultipleTextFilesToGitHub(files, commitMessage) {
  const { token, repo, branch, canWrite } = getGitHubConfig();
  if (!canWrite) {
    return {
      ok: false,
      message:
        'Netlify 환경변수(Site configuration > Environment variables)에 GITHUB_TOKEN 과 GITHUB_REPO를 설정해 주세요.',
    };
  }

  const headers = {
    ...getHeaders(token),
    'Content-Type': 'application/json',
  };

  try {
    const refRes = await fetch(
      `https://api.github.com/repos/${repo}/git/ref/heads/${encodeURIComponent(branch)}`,
      { method: 'GET', headers }
    );
    if (!refRes.ok) {
      throw new Error(`Failed to fetch branch ref (${refRes.status})`);
    }
    const refData = await refRes.json();
    const latestCommitSha = refData?.object?.sha;

    const commitRes = await fetch(
      `https://api.github.com/repos/${repo}/git/commits/${latestCommitSha}`,
      { method: 'GET', headers }
    );
    if (!commitRes.ok) {
      throw new Error(`Failed to fetch base commit (${commitRes.status})`);
    }
    const commitData = await commitRes.json();
    const baseTreeSha = commitData?.tree?.sha;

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
      throw new Error(`Failed to create tree (${createTreeRes.status}): ${errText.slice(0, 150)}`);
    }
    const treeData = await createTreeRes.json();

    const createCommitRes = await fetch(`https://api.github.com/repos/${repo}/git/commits`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        message: commitMessage,
        tree: treeData.sha,
        parents: [latestCommitSha],
      }),
    });
    if (!createCommitRes.ok) {
      const errText = await createCommitRes.text();
      throw new Error(`Failed to create commit (${createCommitRes.status}): ${errText.slice(0, 150)}`);
    }
    const newCommitData = await createCommitRes.json();
    const commitUrl =
      newCommitData?.html_url || `https://github.com/${repo}/commit/${newCommitData.sha}`;

    const updateRefRes = await fetch(
      `https://api.github.com/repos/${repo}/git/refs/heads/${encodeURIComponent(branch)}`,
      {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          sha: newCommitData.sha,
          force: true,
        }),
      }
    );
    if (!updateRefRes.ok) {
      const errText = await updateRefRes.text();
      throw new Error(`Failed to update ref (${updateRefRes.status}): ${errText.slice(0, 150)}`);
    }

    return {
      ok: true,
      commitUrl,
      message: '모든 변경사항이 성공적으로 저장되었습니다.',
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'GitHub 저장 오류',
    };
  }
}

async function upsertFileToGitHub(repoPath, contentBuffer, commitMessage) {
  const { token, repo, branch, canWrite } = getGitHubConfig();
  if (!canWrite) {
    return {
      ok: false,
      message:
        'Netlify 환경변수(Site configuration > Environment variables)에 GITHUB_TOKEN 과 GITHUB_REPO를 설정해 주세요.',
    };
  }

  const apiUrl = `https://api.github.com/repos/${repo}/contents/${repoPath}`;
  const headers = getHeaders(token);

  try {
    let existingSha;
    const getRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, {
      method: 'GET',
      headers,
    });

    if (getRes.ok) {
      const existingData = await getRes.json();
      if (existingData && existingData.sha) {
        existingSha = existingData.sha;
      }
    }

    const putBody = {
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
      return {
        ok: false,
        message: `GitHub API 오류 (${putRes.status}): ${errText.slice(0, 180)}`,
      };
    }

    const putData = await putRes.json();
    return {
      ok: true,
      commitUrl: putData?.commit?.html_url || null,
      downloadUrl: putData?.content?.download_url || null,
      message: 'GitHub에 저장되었습니다.',
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'GitHub 통신 오류',
    };
  }
}

function jsonResponse(statusCode, payload) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    },
    body: JSON.stringify(payload),
  };
}

export const handler = async (event) => {
  const rawPath = event.path || '';
  const route = rawPath
    .replace(/^\/\.netlify\/functions\/api/, '')
    .replace(/^\/api/, '');
  const method = (event.httpMethod || 'GET').toUpperCase();

  // 0. Serve uploaded images directly from GitHub on /uploads/:filename
  if (route.startsWith('/uploads/') && method === 'GET') {
    const rawFilename = route.replace(/^\/uploads\//, '').split('/')[0];
    let filename = '';
    try {
      filename = decodeURIComponent(rawFilename || '');
    } catch {
      return { statusCode: 400, body: 'Bad Request' };
    }
    if (!isSafeUploadFilename(filename)) {
      return { statusCode: 404, body: 'Not Found' };
    }

    const buffer = await fetchBinaryFromGitHub(`public/uploads/${filename}`);
    if (buffer && buffer.length > 0) {
      const mimeType = getMimeTypeFromFilename(filename);
      const responseHeaders = {
        'Content-Type': mimeType,
        'Cache-Control': 'public, max-age=31536000',
        'X-Content-Type-Options': 'nosniff',
      };
      if (mimeType === 'image/svg+xml') {
        responseHeaders['Content-Security-Policy'] = "default-src 'none'; sandbox";
      }
      return {
        statusCode: 200,
        headers: responseHeaders,
        body: buffer.toString('base64'),
        isBase64Encoded: true,
      };
    }
    return { statusCode: 404, body: 'Image Not Found' };
  }

  let body = {};
  if (event.body) {
    try {
      const rawBody = event.isBase64Encoded
        ? Buffer.from(event.body, 'base64').toString('utf-8')
        : event.body;
      body = JSON.parse(rawBody);
    } catch {
      body = {};
    }
  }

  // 1. Admin Auth Status & Google OTP (TOTP) Login (uses ADMIN_OTP_SECRET env var)
  if (route === '/auth/status' && method === 'GET') {
    const rawSecret = (process.env.ADMIN_OTP_SECRET || '').trim();
    const configuredViaEnv = Boolean(rawSecret && base32Decode(rawSecret));
    return jsonResponse(200, {
      success: true,
      authType: 'totp',
      needsSetup: false,
      configuredViaEnv,
    });
  }

  if (route === '/auth/login' && method === 'POST') {
    const { code } = body;
    const otpSecret = (process.env.ADMIN_OTP_SECRET || '').trim();
    if (!otpSecret || !base32Decode(otpSecret)) {
      return jsonResponse(503, {
        success: false,
        message: '서버 환경변수에 ADMIN_OTP_SECRET(Base32 키)이 설정되어 있지 않습니다.',
      });
    }
    if (typeof code === 'string' && verifyTotp(otpSecret, code)) {
      return jsonResponse(200, {
        success: true,
        token: issueNetlifyToken(),
        message: '구글 OTP 인증에 성공했습니다.',
      });
    }
    return jsonResponse(401, {
      success: false,
      message: 'OTP 코드가 올바르지 않습니다. 구글 OTP 앱의 현재 6자리 숫자를 확인해 주세요.',
    });
  }

  // 2. GitHub Status (Admin-only)
  if (route === '/github/status' && method === 'GET') {
    if (!verifyNetlifyAuth(event)) {
      return jsonResponse(401, {
        success: false,
        unauthorized: true,
        message: '관리자 인증이 필요합니다.',
      });
    }
    const gh = getGitHubConfig();
    return jsonResponse(200, {
      success: true,
      configured: gh.canWrite,
      repo: gh.repo || null,
      branch: gh.branch,
      lastSyncAt: null,
      lastCommitUrl: null,
    });
  }

  // 3. Get Site Data from GitHub (bypasses CDN cache using latest commit SHA)
  if (route === '/data' && method === 'GET') {
    const remoteData = await fetchJsonFromGitHub('data/db.json');
    if (remoteData) {
      return jsonResponse(200, {
        success: true,
        data: remoteData,
      });
    }
    return jsonResponse(404, {
      success: false,
      message: 'GitHub에서 데이터를 불러오지 못해 정적 db.json을 사용합니다.',
    });
  }

  // 4. Save Site Data & Atomically Push data/db.json, public/data/db.json, and src/defaultData.ts to GitHub
  if ((route === '/data' || route === '/github/push') && method === 'POST') {
    if (!verifyNetlifyAuth(event)) {
      return jsonResponse(401, {
        success: false,
        unauthorized: true,
        message: '관리자 인증이 필요합니다. 다시 로그인해 주세요.',
      });
    }
    const rawPayload = route === '/github/push' && body.data ? body.data : body;
    if (!rawPayload || typeof rawPayload !== 'object') {
      return jsonResponse(400, { success: false, message: '유효하지 않은 데이터입니다.' });
    }

    const payloadData = sanitizePayloadUrls(rawPayload);
    const dbText = JSON.stringify(payloadData, null, 2);
    const defaultDataTsText = generateDefaultDataTsContent(payloadData);
    const timestamp = new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
    const commitMsg = `chore(cms): Update NAGA site data & comments (${timestamp})`;

    const res = await commitMultipleTextFilesToGitHub(
      [
        { repoPath: 'data/db.json', content: dbText },
        { repoPath: 'public/data/db.json', content: dbText },
        { repoPath: 'src/defaultData.ts', content: defaultDataTsText },
      ],
      commitMsg
    );

    if (res.ok) {
      return jsonResponse(200, {
        success: true,
        configured: true,
        githubSynced: true,
        commitUrl: res.commitUrl,
        lastSyncAt: new Date().toISOString(),
        message: res.message,
      });
    }
    return jsonResponse(400, {
      success: false,
      configured: false,
      message: res.message,
    });
  }

  // 5. Upload Image & Push to GitHub public/uploads/
  // Always returns permanent `/uploads/<filename>` path (never expiring ?token=... URLs)
  if (route === '/upload' && method === 'POST') {
    if (!verifyNetlifyAuth(event)) {
      return jsonResponse(401, {
        success: false,
        unauthorized: true,
        message: '관리자 인증이 필요합니다. 다시 로그인해 주세요.',
      });
    }
    const { imageBase64, filename } = body;
    if (!imageBase64) {
      return jsonResponse(400, { success: false, message: '이미지 데이터가 없습니다.' });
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
      return jsonResponse(400, {
        success: false,
        message: '지원하지 않는 이미지 형식입니다. JPG, PNG, WEBP, GIF 파일만 업로드할 수 있습니다.',
      });
    }

    const safeBaseName =
      String(filename || 'naga_asset')
        .replace(/\.[^/.]+$/, '')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 80) || 'naga_asset';
    const finalFilename = `${Date.now()}_${safeBaseName}${ext}`;
    if (!isSafeUploadFilename(finalFilename)) {
      return jsonResponse(400, { success: false, message: '잘못된 파일 이름입니다.' });
    }
    const buffer = Buffer.from(base64Data, 'base64');
    if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
      return jsonResponse(400, {
        success: false,
        message: '이미지 용량이 비어 있거나 최대 크기(15MB)를 초과했습니다.',
      });
    }

    const ghUpload = await upsertFileToGitHub(
      `public/uploads/${finalFilename}`,
      buffer,
      `chore(cms): Upload image ${finalFilename}`
    );

    // Always return permanent `/uploads/<filename>` path
    const permanentUrl = `/uploads/${finalFilename}`;

    return jsonResponse(200, {
      success: true,
      url: permanentUrl,
      filename: finalFilename,
      githubUploaded: ghUpload.ok,
      message: ghUpload.ok
        ? '사진이 성공적으로 업로드되었습니다.'
        : '사진이 임시 적용되었습니다.',
    });
  }

  return jsonResponse(404, { success: false, message: `Not found: ${route}` });
};
