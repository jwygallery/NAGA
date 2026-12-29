import { NagaAppData, RecoveryContentBlock } from './types';

export function cleanGitHubRepoInput(rawRepo: string): string {
  let cleaned = (rawRepo || '')
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');

  if (/^iamcoolkorean\//i.test(cleaned)) {
    cleaned = cleaned.replace(/^iamcoolkorean\//i, 'jwygallery/');
  }
  return cleaned;
}

export function buildFallbackBlocks(
  idPrefix: string,
  blocks: RecoveryContentBlock[] | undefined,
  images: string[],
  textContent: string
): RecoveryContentBlock[] {
  if (Array.isArray(blocks) && blocks.length > 0) {
    return blocks;
  }

  const fallback: RecoveryContentBlock[] = [];
  const validImages = images.filter(Boolean);

  if (validImages[0]) {
    fallback.push({
      id: `${idPrefix}-block-img-0`,
      type: 'image',
      content: validImages[0],
      caption: '',
    });
  }

  if (textContent.trim()) {
    fallback.push({
      id: `${idPrefix}-block-txt-0`,
      type: 'text',
      content: textContent,
      caption: '',
    });
  }

  for (let i = 1; i < validImages.length; i++) {
    fallback.push({
      id: `${idPrefix}-block-img-${i}`,
      type: 'image',
      content: validImages[i],
      caption: '',
    });
  }

  return fallback;
}

export function generateDefaultDataTsContent(data: NagaAppData): string {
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
