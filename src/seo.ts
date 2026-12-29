import type {
  AboutPageData,
  ActivityItem,
  JoinNoticeItem,
  NagaAppData,
  ProductItem,
  RecoveryContentBlock,
} from './types.js';

export type Locale = 'ko' | 'en';
export type ViewMode = 'home' | 'about' | 'activities' | 'log' | 'join';

export interface ParsedAppRoute {
  locale: Locale;
  view: ViewMode;
  activityKey: string | null;
  productKey: string | null;
  joinSessionKey: string | null;
  isLegacyHash: boolean;
  isLegacyRecovery: boolean;
}

export interface PageSeoMetadata {
  locale: Locale;
  title: string;
  description: string;
  ogType: 'website' | 'article';
  ogLocale: string;
  ogLocaleAlternate: string;
  ogUrl: string;
  canonicalUrl: string;
  hreflangKo: string;
  hreflangEn: string;
  hreflangDefault: string;
  imageUrl: string;
  imageAlt: string;
  jsonLd: Record<string, unknown>;
}

export const DEFAULT_SITE_NAME = 'NAGA™';
export const DEFAULT_SITE_TITLE = 'NAGA™ | National Alpine Guard Association';
export const DEFAULT_OG_IMAGE_PATH = '/assets/aistudio/IMG_0423_817b9be8.jpeg';

const DEFAULT_DESCRIPTION_KO =
  '서울을 기반으로 활동하는 아웃도어 웰니스 크루 NAGA™(National Alpine Guard Association) 공식 웹 플랫폼. 산악 액티비티, 현장 로그, 시즌 모집 안내.';
const DEFAULT_DESCRIPTION_EN =
  'Official platform of NAGA™ (National Alpine Guard Association), a Seoul-based outdoor wellness and alpine trail crew.';

export function normalizeBasePath(baseUrl = '/'): string {
  const trimmed = (baseUrl || '/').trim();
  if (!trimmed || trimmed === '/' || trimmed === './') return '';
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLeading.replace(/\/+$/, '');
}

export function stripBasePath(pathname: string, baseUrl = '/'): string {
  const normalizedBase = normalizeBasePath(baseUrl);
  const raw = pathname || '/';
  if (!normalizedBase) return raw;
  if (raw === normalizedBase) return '/';
  if (raw.startsWith(`${normalizedBase}/`)) {
    return raw.slice(normalizedBase.length) || '/';
  }
  return raw;
}

export function withBasePath(appPath: string, baseUrl = '/'): string {
  const normalizedBase = normalizeBasePath(baseUrl);
  const clean = appPath.startsWith('/') ? appPath : `/${appPath}`;
  if (!normalizedBase) return clean;
  return clean === '/' ? `${normalizedBase}/` : `${normalizedBase}${clean}`;
}

export function slugifySegment(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  const ascii = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
  return ascii.slice(0, 96);
}

function hasMeaningfulAsciiSlug(slug: string): boolean {
  const letters = slug.replace(/[^a-z]/g, '');
  return letters.length >= 3;
}

export function getActivitySlug(act: Pick<ActivityItem, 'id' | 'slug' | 'title'>): string {
  const explicit = typeof act.slug === 'string' ? slugifySegment(act.slug) : '';
  if (explicit) return explicit;
  const fromTitle = slugifySegment(act.title || '');
  if (fromTitle && hasMeaningfulAsciiSlug(fromTitle)) return fromTitle;
  return act.id;
}

export function getProductSlug(prod: Pick<ProductItem, 'id' | 'slug' | 'name'>): string {
  const explicit = typeof prod.slug === 'string' ? slugifySegment(prod.slug) : '';
  if (explicit) return explicit;
  const fromName = slugifySegment(prod.name || '');
  if (fromName && hasMeaningfulAsciiSlug(fromName)) return fromName;
  return prod.id;
}

export function findActivityByKey(
  activities: ActivityItem[],
  key: string | null | undefined
): ActivityItem | null {
  if (!key || !Array.isArray(activities)) return null;
  const trimmed = key.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  const slugged = slugifySegment(trimmed);

  return (
    activities.find((a) => a.id === trimmed) ||
    activities.find((a) => a.id.toLowerCase() === lower) ||
    activities.find((a) => typeof a.slug === 'string' && a.slug.trim().toLowerCase() === lower) ||
    activities.find((a) => getActivitySlug(a).toLowerCase() === lower) ||
    (slugged
      ? activities.find(
          (a) =>
            (typeof a.slug === 'string' && slugifySegment(a.slug) === slugged) ||
            getActivitySlug(a) === slugged
        )
      : null) ||
    null
  );
}

export function findProductByKey(
  products: ProductItem[],
  key: string | null | undefined
): ProductItem | null {
  if (!key || !Array.isArray(products)) return null;
  const trimmed = key.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  const slugged = slugifySegment(trimmed);

  return (
    products.find((p) => p.id === trimmed) ||
    products.find((p) => p.id.toLowerCase() === lower) ||
    products.find((p) => typeof p.slug === 'string' && p.slug.trim().toLowerCase() === lower) ||
    products.find((p) => getProductSlug(p).toLowerCase() === lower) ||
    (slugged
      ? products.find(
          (p) =>
            (typeof p.slug === 'string' && slugifySegment(p.slug) === slugged) ||
            getProductSlug(p) === slugged
        )
      : null) ||
    null
  );
}

export function findJoinSessionByKey(
  sessions: JoinNoticeItem[],
  key: string | null | undefined
): JoinNoticeItem | null {
  if (!key || !Array.isArray(sessions)) return null;
  const trimmed = key.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  return (
    sessions.find((s) => s.id === trimmed) ||
    sessions.find((s) => s.id.toLowerCase() === lower) ||
    sessions.find((s) => slugifySegment(s.title || '') === lower) ||
    null
  );
}

function decodeSegments(rawPath: string): string[] {
  const clean = (rawPath || '').split('?')[0].split('#')[0].trim();
  if (!clean || clean === '/') return [];
  return clean
    .split('/')
    .map((seg) => {
      try {
        return decodeURIComponent(seg.trim());
      } catch {
        return seg.trim();
      }
    })
    .filter(Boolean);
}

export function parseAppRoute(
  pathname: string,
  rawHash = '',
  baseUrl = '/'
): ParsedAppRoute {
  const strippedPath = stripBasePath(pathname || '/', baseUrl);
  const pathSegments = decodeSegments(strippedPath);

  const hashClean = (rawHash || '').replace(/^#\/?/, '').split('?')[0].trim();
  const isLegacyHash = pathSegments.length === 0 && hashClean.length > 0;
  const segments = isLegacyHash ? decodeSegments(hashClean) : pathSegments;

  let locale: Locale = 'ko';
  let idx = 0;

  if (segments[0]?.toLowerCase() === 'en') {
    locale = 'en';
    idx = 1;
  } else if (segments[0]?.toLowerCase() === 'ko') {
    locale = 'ko';
    idx = 1;
  }

  const section = (segments[idx] || '').toLowerCase();
  const itemKey = segments[idx + 1] || null;

  if (section === 'about') {
    return {
      locale,
      view: 'about',
      activityKey: null,
      productKey: null,
      joinSessionKey: null,
      isLegacyHash,
      isLegacyRecovery: false,
    };
  }
  if (section === 'activities') {
    return {
      locale,
      view: 'activities',
      activityKey: itemKey,
      productKey: null,
      joinSessionKey: null,
      isLegacyHash,
      isLegacyRecovery: false,
    };
  }
  if (section === 'log' || section === 'recovery') {
    return {
      locale,
      view: 'log',
      activityKey: null,
      productKey: itemKey,
      joinSessionKey: null,
      isLegacyHash,
      isLegacyRecovery: section === 'recovery',
    };
  }
  if (section === 'join') {
    return {
      locale,
      view: 'join',
      activityKey: null,
      productKey: null,
      joinSessionKey: itemKey,
      isLegacyHash,
      isLegacyRecovery: false,
    };
  }

  return {
    locale,
    view: 'home',
    activityKey: null,
    productKey: null,
    joinSessionKey: null,
    isLegacyHash,
    isLegacyRecovery: false,
  };
}

export function buildAppPath(
  view: ViewMode,
  options?: {
    locale?: Locale;
    slug?: string | null;
    baseUrl?: string;
  }
): string {
  const locale: Locale = options?.locale === 'en' ? 'en' : 'ko';
  const slug = options?.slug ? encodeURIComponent(options.slug) : '';
  const prefix = locale === 'en' ? '/en' : '';

  let pathOnly = '/';
  if (view === 'home') {
    pathOnly = prefix || '/';
  } else if (view === 'about') {
    pathOnly = `${prefix}/about`;
  } else if (view === 'activities') {
    pathOnly = slug ? `${prefix}/activities/${slug}` : `${prefix}/activities`;
  } else if (view === 'log') {
    pathOnly = slug ? `${prefix}/log/${slug}` : `${prefix}/log`;
  } else if (view === 'join') {
    pathOnly = slug ? `${prefix}/join/${slug}` : `${prefix}/join`;
  }

  return options?.baseUrl ? withBasePath(pathOnly, options.baseUrl) : pathOnly;
}

export function stripInlineFormatting(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/==([^=\n]+)==/g, '$1')
    .replace(/__([^_\n]+)__/g, '$1')
    .replace(/~~([^~\n]+)~~/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function truncateDescription(raw: string, maxLength = 158): string {
  const cleaned = stripInlineFormatting(raw);
  if (!cleaned) return '';
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, maxLength - 1).trimEnd()}…`;
}

export function extractBlocksPlainText(blocks?: RecoveryContentBlock[]): string {
  if (!Array.isArray(blocks) || blocks.length === 0) return '';
  const parts: string[] = [];
  for (const block of blocks) {
    if (!block || block.type === 'image' || block.type === 'divider') continue;
    const text = stripInlineFormatting(block.content || '');
    if (text) parts.push(text);
    if (parts.join(' ').length >= 260) break;
  }
  return parts.join(' ').trim();
}

function toAbsoluteUrl(rawUrl: string, origin: string, baseUrl = '/'): string {
  const cleanOrigin = (origin || '').replace(/\/+$/, '');
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return cleanOrigin
      ? `${cleanOrigin}${withBasePath(DEFAULT_OG_IMAGE_PATH, baseUrl)}`
      : withBasePath(DEFAULT_OG_IMAGE_PATH, baseUrl);
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  const withSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  const withBase = withBasePath(withSlash, baseUrl);
  return cleanOrigin ? `${cleanOrigin}${withBase}` : withBase;
}

function buildAbsoluteRouteUrl(
  view: ViewMode,
  locale: Locale,
  slug: string | null,
  origin: string,
  baseUrl = '/'
): string {
  const cleanOrigin = (origin || '').replace(/\/+$/, '');
  const relPath = buildAppPath(view, { locale, slug, baseUrl });
  return cleanOrigin ? `${cleanOrigin}${relPath}` : relPath;
}

export function resolvePageSeo(
  route: ParsedAppRoute,
  data: NagaAppData,
  origin: string,
  baseUrl = '/'
): PageSeoMetadata {
  const locale: Locale = route.locale === 'en' ? 'en' : 'ko';
  const isEn = locale === 'en';
  const ogLocale = isEn ? 'en_US' : 'ko_KR';
  const ogLocaleAlternate = isEn ? 'ko_KR' : 'en_US';

  const activities = Array.isArray(data.activities) ? data.activities : [];
  const products = Array.isArray(data.products) ? data.products : [];
  const joinNotices: JoinNoticeItem[] =
    Array.isArray(data.joinNotices) && data.joinNotices.length > 0
      ? data.joinNotices
      : data.joinNotice
      ? [
          {
            ...data.joinNotice,
            id: data.joinNotice.id || 'join-session-1',
            isActive: data.joinNotice.isActive !== false,
          },
        ]
      : [];
  const activeJoinSessions = joinNotices.filter((s) => s.isActive !== false);
  const effectiveJoinSessions =
    activeJoinSessions.length > 0 ? activeJoinSessions : joinNotices;

  let title = DEFAULT_SITE_TITLE;
  let description = isEn ? DEFAULT_DESCRIPTION_EN : DEFAULT_DESCRIPTION_KO;
  let ogType: 'website' | 'article' = 'website';
  let canonicalSlug: string | null = null;
  let imagePath = DEFAULT_OG_IMAGE_PATH;
  let imageAlt = 'NAGA™ — National Alpine Guard Association';
  let jsonLd: Record<string, unknown> = {};

  if (route.view === 'about') {
    const about: AboutPageData | undefined = data.about;
    const aboutTitle = about?.title?.trim();
    title = isEn
      ? `About | ${DEFAULT_SITE_NAME} — National Alpine Guard Association`
      : `ABOUT | ${DEFAULT_SITE_NAME}`;
    const aboutText = extractBlocksPlainText(about?.blocks);
    description =
      truncateDescription(aboutText) ||
      (isEn
        ? 'Learn about NAGA™ (National Alpine Guard Association) — our alpine ethos, mountain trail archive, and Seoul outdoor wellness community.'
        : '서울 기반 아웃도어 웰니스 크루 NAGA™(National Alpine Guard Association)의 철학과 소개.');
    const firstImg = about?.blocks?.find((b) => b.type === 'image' && b.content?.trim())?.content;
    if (firstImg) imagePath = firstImg;
    imageAlt = aboutTitle || 'ABOUT — NAGA™';
  } else if (route.view === 'activities') {
    const matched = findActivityByKey(activities, route.activityKey);
    if (matched) {
      canonicalSlug = getActivitySlug(matched);
      ogType = 'article';
      title = `${matched.title} | ACTIVITIES — ${DEFAULT_SITE_NAME}`;
      const specBits = [matched.location, matched.distance, matched.elevation]
        .filter(Boolean)
        .join(' · ');
      const bodyExcerpt =
        extractBlocksPlainText(matched.blocks) || stripInlineFormatting(matched.description || '');
      description =
        truncateDescription(specBits && bodyExcerpt ? `${specBits} — ${bodyExcerpt}` : bodyExcerpt || specBits) ||
        (isEn
          ? `${matched.title} — Alpine trail expedition record by NAGA™.`
          : `${matched.title} — NAGA™ 아웃도어 산악 액티비티 기록.`);
      const firstBlockImg = matched.blocks?.find((b) => b.type === 'image' && b.content?.trim())?.content;
      imagePath = firstBlockImg || matched.images?.[0] || DEFAULT_OG_IMAGE_PATH;
      imageAlt = matched.title;
    } else {
      title = isEn
        ? `Activities | ${DEFAULT_SITE_NAME}`
        : `ACTIVITIES | ${DEFAULT_SITE_NAME}`;
      const latestTitles = activities
        .slice(0, 3)
        .map((a) => a.title)
        .filter(Boolean)
        .join(', ');
      description =
        truncateDescription(
          isEn
            ? `Explore NAGA™ alpine trail expeditions, mountain challenges, and activity archives${latestTitles ? `: ${latestTitles}` : ''}.`
            : `NAGA™ 산악 트레일 액티비티 및 챌린지 아카이브${latestTitles ? ` — ${latestTitles}` : ''}.`
        ) || (isEn ? DEFAULT_DESCRIPTION_EN : DEFAULT_DESCRIPTION_KO);
      imagePath = activities[0]?.images?.[0] || DEFAULT_OG_IMAGE_PATH;
      imageAlt = 'NAGA™ Activities';
    }
  } else if (route.view === 'log') {
    const matched = findProductByKey(products, route.productKey);
    if (matched) {
      canonicalSlug = getProductSlug(matched);
      ogType = 'article';
      title = `${matched.name} | LOG — ${DEFAULT_SITE_NAME}`;
      const bodyExcerpt =
        extractBlocksPlainText(matched.blocks) ||
        stripInlineFormatting(matched.detailDescription || matched.usage || '');
      description =
        truncateDescription(bodyExcerpt) ||
        (isEn
          ? `${matched.name} — Field journal and trail log by NAGA™.`
          : `${matched.name} — NAGA™ 필드 로그 포스트.`);
      const firstBlockImg = matched.blocks?.find((b) => b.type === 'image' && b.content?.trim())?.content;
      imagePath = matched.image || firstBlockImg || matched.images?.[0] || DEFAULT_OG_IMAGE_PATH;
      imageAlt = matched.name;
    } else {
      title = isEn ? `Log | ${DEFAULT_SITE_NAME}` : `LOG | ${DEFAULT_SITE_NAME}`;
      const latestNames = products
        .slice(0, 3)
        .map((p) => p.name)
        .filter(Boolean)
        .join(', ');
      description =
        truncateDescription(
          isEn
            ? `NAGA™ field logs, alpine gear notes, trail nutrition, and recovery journals${latestNames ? `: ${latestNames}` : ''}.`
            : `NAGA™ 필드 로그, 트레일 기록, 장비 및 리커버리 노트${latestNames ? ` — ${latestNames}` : ''}.`
        ) || (isEn ? DEFAULT_DESCRIPTION_EN : DEFAULT_DESCRIPTION_KO);
      imagePath = products[0]?.image || DEFAULT_OG_IMAGE_PATH;
      imageAlt = 'NAGA™ Field Log';
    }
  } else if (route.view === 'join') {
    const matchedSession =
      findJoinSessionByKey(effectiveJoinSessions, route.joinSessionKey) ||
      effectiveJoinSessions[0] ||
      null;
    if (route.joinSessionKey && matchedSession) {
      canonicalSlug = matchedSession.id;
      title = `${matchedSession.title} | JOIN — ${DEFAULT_SITE_NAME}`;
    } else {
      title = isEn ? `Join | ${DEFAULT_SITE_NAME}` : `JOIN | ${DEFAULT_SITE_NAME}`;
    }
    if (matchedSession) {
      const joinSummary = [matchedSession.title, matchedSession.sub, matchedSession.description]
        .filter(Boolean)
        .join(' — ');
      description =
        truncateDescription(joinSummary) ||
        (isEn
          ? 'Apply to join upcoming NAGA™ alpine trail sessions in Seoul.'
          : 'NAGA™ 시즌 산악 액티비티 참가 신청 및 모집 안내.');
      imagePath = matchedSession.coursePhoto || DEFAULT_OG_IMAGE_PATH;
      imageAlt = matchedSession.title || 'JOIN — NAGA™';
    }
  }

  const canonicalUrl = buildAbsoluteRouteUrl(
    route.view,
    locale,
    canonicalSlug,
    origin,
    baseUrl
  );
  const hreflangKo = buildAbsoluteRouteUrl(
    route.view,
    'ko',
    canonicalSlug,
    origin,
    baseUrl
  );
  const hreflangEn = buildAbsoluteRouteUrl(
    route.view,
    'en',
    canonicalSlug,
    origin,
    baseUrl
  );
  const imageUrl = toAbsoluteUrl(imagePath, origin, baseUrl);
  const logoUrl = toAbsoluteUrl(DEFAULT_OG_IMAGE_PATH, origin, baseUrl);

  if (ogType === 'article') {
    jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      headline: title.replace(/\s*\|\s*(ACTIVITIES|LOG)\s*—\s*NAGA™$/, ''),
      description,
      image: [imageUrl],
      inLanguage: locale,
      mainEntityOfPage: {
        '@type': 'WebPage',
        '@id': canonicalUrl,
      },
      author: {
        '@type': 'Organization',
        name: 'NAGA',
        url: 'https://nationalalpineguard.com',
      },
      publisher: {
        '@type': 'Organization',
        name: 'NAGA',
        url: 'https://nationalalpineguard.com',
        logo: {
          '@type': 'ImageObject',
          url: logoUrl,
        },
      },
    };
  } else {
    jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'NAGA',
      alternateName: ['National Alpine Guard Association', 'NAGA™'],
      url: 'https://nationalalpineguard.com',
      logo: 'https://nationalalpineguard.com/assets/aistudio/IMG_0423_817b9be8.jpeg',
      description:
        'NAGA (National Alpine Guard Association) is a Seoul-based collective documenting and practicing outdoor activity and recovery culture.',
      areaServed: 'Seoul, South Korea',
      sameAs: [
        'https://www.instagram.com/nationalalpineguard/',
        'https://blog.naver.com/iamcoolkorean',
      ],
    };
  }

  return {
    locale,
    title,
    description,
    ogType,
    ogLocale,
    ogLocaleAlternate,
    ogUrl: canonicalUrl,
    canonicalUrl,
    hreflangKo,
    hreflangEn,
    hreflangDefault: hreflangKo,
    imageUrl,
    imageAlt,
    jsonLd,
  };
}

export function escapeHtmlAttr(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function escapeHtmlText(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function safeSerializeJsonLd(obj: Record<string, unknown>): string {
  return JSON.stringify(obj, null, 2).replace(/</g, '\\u003c').replace(/-->/g, '--\\>');
}

export function injectSeoIntoHtml(rawHtml: string, seo: PageSeoMetadata): string {
  const escapedTitle = escapeHtmlText(seo.title);
  const escapedTitleAttr = escapeHtmlAttr(seo.title);
  const escapedDescAttr = escapeHtmlAttr(seo.description);
  const escapedOgUrl = escapeHtmlAttr(seo.ogUrl);
  const escapedCanonical = escapeHtmlAttr(seo.canonicalUrl);
  const escapedKo = escapeHtmlAttr(seo.hreflangKo);
  const escapedEn = escapeHtmlAttr(seo.hreflangEn);
  const escapedDefault = escapeHtmlAttr(seo.hreflangDefault);
  const escapedImage = escapeHtmlAttr(seo.imageUrl);
  const escapedImageAlt = escapeHtmlAttr(seo.imageAlt);
  const escapedOgType = escapeHtmlAttr(seo.ogType);
  const escapedOgLocale = escapeHtmlAttr(seo.ogLocale);
  const escapedOgLocaleAlt = escapeHtmlAttr(seo.ogLocaleAlternate);
  const jsonLdScript = `<script id="naga-json-ld" type="application/ld+json">\n${safeSerializeJsonLd(seo.jsonLd)}\n    </script>`;

  let html = rawHtml;

  // Update <html lang="...">
  html = html.replace(/<html\b([^>]*?)\blang="[^"]*"/i, `<html$1lang="${seo.locale}"`);

  // Replace <title>...</title>
  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapedTitle}</title>`);

  // Replace standard meta tags if present
  const replaceOrDrop = (pattern: RegExp, replacement: string) => {
    if (pattern.test(html)) {
      html = html.replace(pattern, replacement);
    }
  };

  replaceOrDrop(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${escapedDescAttr}" />`
  );
  replaceOrDrop(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:title" content="${escapedTitleAttr}" />`
  );
  replaceOrDrop(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:description" content="${escapedDescAttr}" />`
  );
  replaceOrDrop(
    /<meta\s+property="og:type"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:type" content="${escapedOgType}" />`
  );
  replaceOrDrop(
    /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:image" content="${escapedImage}" />`
  );
  replaceOrDrop(
    /<meta\s+property="og:image:alt"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:image:alt" content="${escapedImageAlt}" />`
  );
  if (!seo.imageUrl.includes(DEFAULT_OG_IMAGE_PATH)) {
    html = html
      .replace(/\s*<meta\s+property="og:image:type"\s+content="[^"]*"\s*\/?>/gi, '')
      .replace(/\s*<meta\s+property="og:image:width"\s+content="[^"]*"\s*\/?>/gi, '')
      .replace(/\s*<meta\s+property="og:image:height"\s+content="[^"]*"\s*\/?>/gi, '');
  }
  replaceOrDrop(
    /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:title" content="${escapedTitleAttr}" />`
  );
  replaceOrDrop(
    /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:description" content="${escapedDescAttr}" />`
  );
  replaceOrDrop(
    /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:image" content="${escapedImage}" />`
  );
  replaceOrDrop(
    /<meta\s+name="twitter:image:alt"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:image:alt" content="${escapedImageAlt}" />`
  );

  // Remove any pre-existing og:url, og:locale, canonical, hreflang links to avoid duplicates
  html = html
    .replace(/\s*<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/gi, '')
    .replace(/\s*<meta\s+property="og:locale(?::alternate)?"\s+content="[^"]*"\s*\/?>/gi, '')
    .replace(/\s*<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/gi, '')
    .replace(/\s*<link\s+rel="alternate"\s+hreflang="[^"]*"\s+href="[^"]*"\s*\/?>/gi, '');

  const dynamicLinkBlock = [
    `    <meta property="og:url" content="${escapedOgUrl}" />`,
    `    <meta property="og:locale" content="${escapedOgLocale}" />`,
    `    <meta property="og:locale:alternate" content="${escapedOgLocaleAlt}" />`,
    `    <link rel="canonical" href="${escapedCanonical}" />`,
    `    <link rel="alternate" hreflang="ko" href="${escapedKo}" />`,
    `    <link rel="alternate" hreflang="en" href="${escapedEn}" />`,
    `    <link rel="alternate" hreflang="x-default" href="${escapedDefault}" />`,
  ].join('\n');

  html = html.replace(
    /(<meta\s+property="og:type"\s+content="[^"]*"\s*\/?>)/i,
    `$1\n${dynamicLinkBlock}`
  );

  // Preserve static Organization JSON-LD (#naga-org-json-ld); inject article JSON-LD only for article pages
  html = html.replace(
    /\s*<script\b[^>]*id="naga-article-json-ld"[^>]*>[\s\S]*?<\/script>/gi,
    ''
  );
  if (seo.ogType === 'article') {
    const articleJsonLdScript = `<script id="naga-article-json-ld" type="application/ld+json">\n${safeSerializeJsonLd(seo.jsonLd)}\n    </script>`;
    html = html.replace(/<\/head>/i, `    ${articleJsonLdScript}\n  </head>`);
  } else if (!/<script\b[^>]*id="naga-org-json-ld"[^>]*>/i.test(html)) {
    html = html.replace(/<\/head>/i, `    ${jsonLdScript}\n  </head>`);
  }

  return html;
}

export function buildSitemapXml(data: NagaAppData, origin: string, baseUrl = '/'): string {
  const cleanOrigin = (origin || '').replace(/\/+$/, '');
  const nowIso = new Date().toISOString().split('T')[0];

  const entries: Array<{ view: ViewMode; slug: string | null; priority: string; changefreq: string }> = [
    { view: 'home', slug: null, priority: '1.0', changefreq: 'weekly' },
    { view: 'about', slug: null, priority: '0.8', changefreq: 'monthly' },
    { view: 'activities', slug: null, priority: '0.9', changefreq: 'weekly' },
    { view: 'log', slug: null, priority: '0.9', changefreq: 'weekly' },
    { view: 'join', slug: null, priority: '0.8', changefreq: 'weekly' },
  ];

  const seenActSlugs = new Set<string>();
  for (const act of data.activities || []) {
    const slug = getActivitySlug(act);
    if (!slug || seenActSlugs.has(slug)) continue;
    seenActSlugs.add(slug);
    entries.push({ view: 'activities', slug, priority: '0.8', changefreq: 'monthly' });
  }

  const seenProdSlugs = new Set<string>();
  for (const prod of data.products || []) {
    const slug = getProductSlug(prod);
    if (!slug || seenProdSlugs.has(slug)) continue;
    seenProdSlugs.add(slug);
    entries.push({ view: 'log', slug, priority: '0.8', changefreq: 'monthly' });
  }

  const urlNodes: string[] = [];
  for (const entry of entries) {
    const koUrl = escapeHtmlText(
      buildAbsoluteRouteUrl(entry.view, 'ko', entry.slug, cleanOrigin, baseUrl)
    );
    const enUrl = escapeHtmlText(
      buildAbsoluteRouteUrl(entry.view, 'en', entry.slug, cleanOrigin, baseUrl)
    );

    for (const loc of [koUrl, enUrl]) {
      urlNodes.push(
        [
          '  <url>',
          `    <loc>${loc}</loc>`,
          `    <lastmod>${nowIso}</lastmod>`,
          `    <changefreq>${entry.changefreq}</changefreq>`,
          `    <priority>${entry.priority}</priority>`,
          `    <xhtml:link rel="alternate" hreflang="ko" href="${koUrl}" />`,
          `    <xhtml:link rel="alternate" hreflang="en" href="${enUrl}" />`,
          `    <xhtml:link rel="alternate" hreflang="x-default" href="${koUrl}" />`,
          '  </url>',
        ].join('\n')
      );
    }
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...urlNodes,
    '</urlset>',
  ].join('\n');
}
