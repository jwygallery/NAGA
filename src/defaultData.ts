import { NagaAppData, AboutPageData, JoinNoticeItem, ProductItem, RecoveryContentBlock } from './types';

export function normalizeImageUrl(url: string | undefined | null): string {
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

export const DEFAULT_ABOUT: AboutPageData = {
  "title": "WHO WE ARE",
  "blocks": [
    {
      "id": "about-block-txt-0",
      "type": "text",
      "content": "NAGA(National Alpine Guard Association)는 서울을 기반으로 아웃도어 활동과 리커버리 문화를 기록하고 실천하는 단체입니다.",
      "caption": ""
    },
    {
      "id": "about-blk-1798517614253-eqom",
      "type": "text",
      "content": "NAGA (National Alpine Guard Association) is a Seoul-based organization documenting and practicing outdoor activity and recovery culture.",
      "caption": "",
      "align": "left",
      "textSize": "base"
    }
  ]
};

export const DEFAULT_JOIN_NOTICES: JoinNoticeItem[] = [
  {
    "id": "join-from-act-04-1798535405960",
    "isActive": true,
    "tag": "OPEN RECRUITMENT · JUL, 2027",
    "title": "2027 SEOUL DO-BUK CHALLENGE",
    "sub": "북한산과 도봉산 등반 (20km · +2,000m 누적고도)",
    "description": "Dobongsan–Bukhansan Traverse: Route Reference\nLinking Dobongsan (north-to-south) and Bukhansan's main fortress ridge (east-to-west) creates a continuous granite ridgeline across northern Seoul. Subway access at both ends and three built-in bailout gates make it manageable without a car, provided you manage winter daylight and pace.\n\nRoute structure and pacing\nAllow 9–12+ hours total including rests for the full linkup. The Bukhansan main ridge alone covers approximately 10.6–15 km in 5–7.5 hours of moving time depending on your descent branch and footing conditions.\n\nSegment 1 (Dobongsan, N→S): Start at Dobongsan Station (Lines 1·7), enter through Dobong Visitor Center, climb via Podae or Darak Ridge past Sinseondae beside Jaunbong (739.5 m), and drop past Uiam (542 m) to Ui-dong / Bukhansan Ui Station (Ui LRT).\n\nSegment 2 (Bukhansan Main Ridge, E→W): Climb from Baegundae Visitor Center over Harujae to Baegunbong Ammun and Baegundae (836 m), then follow the fortress ridge south and west through Daedongmun, Daenammun, Samobawi, Bibong (560 m), Hyangnobong (535 m), and Jokduribong (331 m) down to Bulgwang Station (Lines 3·6).\n\n전체 소요 시간은 휴식 포함 약 9~12시간 이상이며, 북한산 주능선 구간만 이동 시 약 10.6~15 km (5~7.5시간)입니다. 도봉산역에서 출발해 신선대(자운봉 739.5m)와 우이암(542m)을 거쳐 우이동(북한산우이역)으로 내려온 뒤, 백운대(836m)를 지나 대동문·대남문·비봉능선·족두리봉을 통해 불광역으로 하산합니다.",
    "coursePhoto": "/uploads/1798519306535_dobongsan_bukhansan_course_map.jpg",
    "photoArchiveTag": "COURSE ARCHIVE",
    "photoTrailTag": "2027 SEOUL DO-BUK CHALLENGE · 20km",
    "targetSession": "2027 SEOUL DO-BUK CHALLENGE [UPCOMING] - 북한산과 도봉산 등반"
  }
];

export const DEFAULT_PRODUCTS: ProductItem[] = [
  {
    "id": "prod-01",
    "code": "[Product 01]",
    "name": "편의점에서 단백질 챙기기",
    "category": "July, 06, 2026",
    "image": "/uploads/1797396253732_images.jpg",
    "spec": " 30g 단백질 / 휴대용 파우치 규격",
    "usage": "July, 06, 2026",
    "detailDescription": "급하게 단백질을 섭취해야할 때, 편의점에 들어가 어떤 쉐이크를 선택하는 게 좋을까요?\n가장 성분이 클린한 쉐이크가 무엇인지 성분표를 분석해봤습니다.\n\n01. 흡수 속도: 유청(WPI)인가, 우유단백(MPI/MPC)인가?\n시중 편의점 팩 음료의 대다수(더:단백, 닥터유 프로, 랩노쉬 등)는 원가 절감과 묵직한 목넘김을 위해 MPI(분리우유단백)와 MPC(농축우유단백)를 주원료로 사용합니다. 우유단백질은 약 80%가 위산과 만나 응고되는 '카제인'이고, 20%만이 빠르게 흡수되는 '유청'입니다. 카제인은 4~6시간에 걸쳐 아미노산을 서서히 공급하므로 일상 간식이나 취침 전에는 유리하지만, 운동 직후 30분(골든타임)에 찢어진 근섬유로 아미노산을 폭발적으로 밀어 넣기에는 한계가 있습니다. 반면 셀렉스 프로핏은 100% WPI(분리유청단백)만을 사용하여 위장 체류 시간을 최소화하고 가장 빠른 혈중 아미노산 농도 상승을 유도합니다.\n\n02. 위장 부담(GI Distress): 탈수 직후의 유당과 삼투압\n장시간 산행 중에는 혈액이 근육과 피부로 몰리면서 위장관 혈류량이 급감합니다. 이 상태에서 유당이 일부 남아있는 MPC 기반 음료를 급하게 마시면 삼투압 현상으로 인해 복부 팽만이나 설사를 겪기 쉽습니다. 고강도 필드 활동 직후에는 유당과 지방을 정제한 WPI 단일 원료 제품이나 유당분해 공정을 거친 제품을 선택하는 것이 안전합니다.\n\n03. 합성 증점제와 첨가물의 역설\n상온 유통과 부드러운 질감을 유지하기 위해 대부분의 시판 RTD 음료에는 셀룰로스검, 카라기난, 젤란검 같은 합성 증점제·유화제와 인공 감미료(수크랄로스, 아세설팜칼륨)가 배합됩니다. 평소에는 문제가 되지 않지만, 극심한 탈수와 체온 상승을 겪은 아웃도어 활동 직후에는 이러한 합성 첨가물이 장 점막을 자극하고 불필요한 갈증을 유발할 수 있습니다.\n\n1. SELEX PRO-FIT (셀렉스 프로핏 초코)\n   - VOL / KCAL : 330ml / 100kcal\n   - MACRO      : PRO 20g | SUGAR 0g | FAT 0.8g\n   - SOURCE     : 100% WPI (분리유청단백)\n   - NOTE       : 유당 제거 및 최고속 흡수. 고강도 훈련 직후 최적화.\n\n2. BINGGRAE THE:DANBAEK (빙그레 더:단백 초코)\n   - VOL / KCAL : 250ml / 105kcal\n   - MACRO      : PRO 20g | SUGAR 0.8g | FAT 0.6g\n   - SOURCE     : MPI, MPC (우유단백질: 카제인 80% + 유청 20%)\n   - NOTE       : 높은 기호성. 카제인 비중이 높아 느린 흡수 패턴.\n\n3. TAKEFIT MAX (테이크핏 맥스 초코)\n   - VOL / KCAL : 250ml / 105kcal\n   - MACRO      : PRO 21g | SUGAR 1g | FAT 1.1g\n   - SOURCE     : ISP (분리대두단백) + MPI, MPC (우유단백) 혼합\n   - NOTE       : 동·식물성 복합 배합 및 유당분해우유 사용으로 소화 보완.\n\n4. DR.YOU PRO (닥터유 프로 초코)\n   - VOL / KCAL : 250ml / 150kcal\n   - MACRO      : PRO 24g | SUGAR 1g | FAT 3.9g\n   - SOURCE     : MPI, MPC (우유단백) + ISP (대두단백)\n   - NOTE       : 높은 단백질 함량. (※ 일반 '닥터유 드링크'는 당류 20g 내외로 주의)\n\n5. LABNOSH PROTEIN (랩노쉬 프로틴 라떼)\n   - VOL / KCAL : 350ml / 170kcal\n   - MACRO      : PRO 27g | SUGAR 5g | FAT 0.9g\n   - SOURCE     : MPC, MPI (농축·분리우유단백)\n   - NOTE       : 대용량 식사 대용 스펙. 상대적으로 높은 당류 및 카페인(라떼 기준) 체크.",
    "images": [
      "/images/product_02_alpine_shake.jpg",
      "/uploads/1794631449048_____png.png"
    ],
    "subtitle": "July, 06, 2026",
    "blocks": [
      {
        "id": "prod-01-block-txt-0",
        "type": "text",
        "content": "급하게 단백질을 섭취해야할 때, 편의점에 들어가 어떤 쉐이크를 선택하는 게 좋을까요?\n가장 성분이 클린한 쉐이크가 무엇인지 성분표를 분석해봤습니다.",
        "caption": ""
      },
      {
        "id": "prod-01-block-img-1",
        "type": "image",
        "content": "/images/product_02_alpine_shake.jpg",
        "caption": "물론 이렇게 먹으면 제일 좋다"
      },
      {
        "id": "prod-01-block-1794631282904-moc2",
        "type": "text",
        "content": "01. 흡수 속도: 유청(WPI)인가, 우유단백(MPI/MPC)인가?\n시중 편의점 팩 음료의 대다수(더:단백, 닥터유 프로, 랩노쉬 등)는 원가 절감과 묵직한 목넘김을 위해 MPI(분리우유단백)와 MPC(농축우유단백)를 주원료로 사용합니다. 우유단백질은 약 80%가 위산과 만나 응고되는 '카제인'이고, 20%만이 빠르게 흡수되는 '유청'입니다. 카제인은 4~6시간에 걸쳐 아미노산을 서서히 공급하므로 일상 간식이나 취침 전에는 유리하지만, 운동 직후 30분(골든타임)에 찢어진 근섬유로 아미노산을 폭발적으로 밀어 넣기에는 한계가 있습니다. 반면 셀렉스 프로핏은 100% WPI(분리유청단백)만을 사용하여 위장 체류 시간을 최소화하고 가장 빠른 혈중 아미노산 농도 상승을 유도합니다.\n\n02. 위장 부담(GI Distress): 탈수 직후의 유당과 삼투압\n장시간 산행 중에는 혈액이 근육과 피부로 몰리면서 위장관 혈류량이 급감합니다. 이 상태에서 유당이 일부 남아있는 MPC 기반 음료를 급하게 마시면 삼투압 현상으로 인해 복부 팽만이나 설사를 겪기 쉽습니다. 고강도 필드 활동 직후에는 유당과 지방을 정제한 WPI 단일 원료 제품이나 유당분해 공정을 거친 제품을 선택하는 것이 안전합니다.\n\n03. 합성 증점제와 첨가물의 역설\n상온 유통과 부드러운 질감을 유지하기 위해 대부분의 시판 RTD 음료에는 셀룰로스검, 카라기난, 젤란검 같은 합성 증점제·유화제와 인공 감미료(수크랄로스, 아세설팜칼륨)가 배합됩니다. 평소에는 문제가 되지 않지만, 극심한 탈수와 체온 상승을 겪은 아웃도어 활동 직후에는 이러한 합성 첨가물이 장 점막을 자극하고 불필요한 갈증을 유발할 수 있습니다.",
        "caption": ""
      },
      {
        "id": "prod-01-block-1794631450387-yvbt",
        "type": "image",
        "content": "/uploads/1794631449048_____png.png",
        "caption": "요즘 편의점에 가면 프로틴이 많다"
      },
      {
        "id": "prod-01-block-1794631268298-c0qp",
        "type": "text",
        "content": "1. SELEX PRO-FIT (셀렉스 프로핏 초코)\n   - VOL / KCAL : 330ml / 100kcal\n   - MACRO      : PRO 20g | SUGAR 0g | FAT 0.8g\n   - SOURCE     : 100% WPI (분리유청단백)\n   - NOTE       : 유당 제거 및 최고속 흡수. 고강도 훈련 직후 최적화.\n\n2. BINGGRAE THE:DANBAEK (빙그레 더:단백 초코)\n   - VOL / KCAL : 250ml / 105kcal\n   - MACRO      : PRO 20g | SUGAR 0.8g | FAT 0.6g\n   - SOURCE     : MPI, MPC (우유단백질: 카제인 80% + 유청 20%)\n   - NOTE       : 높은 기호성. 카제인 비중이 높아 느린 흡수 패턴.\n\n3. TAKEFIT MAX (테이크핏 맥스 초코)\n   - VOL / KCAL : 250ml / 105kcal\n   - MACRO      : PRO 21g | SUGAR 1g | FAT 1.1g\n   - SOURCE     : ISP (분리대두단백) + MPI, MPC (우유단백) 혼합\n   - NOTE       : 동·식물성 복합 배합 및 유당분해우유 사용으로 소화 보완.\n\n4. DR.YOU PRO (닥터유 프로 초코)\n   - VOL / KCAL : 250ml / 150kcal\n   - MACRO      : PRO 24g | SUGAR 1g | FAT 3.9g\n   - SOURCE     : MPI, MPC (우유단백) + ISP (대두단백)\n   - NOTE       : 높은 단백질 함량. (※ 일반 '닥터유 드링크'는 당류 20g 내외로 주의)\n\n5. LABNOSH PROTEIN (랩노쉬 프로틴 라떼)\n   - VOL / KCAL : 350ml / 170kcal\n   - MACRO      : PRO 27g | SUGAR 5g | FAT 0.9g\n   - SOURCE     : MPC, MPI (농축·분리우유단백)\n   - NOTE       : 대용량 식사 대용 스펙. 상대적으로 높은 당류 및 카페인(라떼 기준) 체크.",
        "caption": ""
      }
    ]
  }
];

export const DEFAULT_NAGA_DATA: NagaAppData = {
  about: DEFAULT_ABOUT,
  activities: [
  {
    "id": "act-04",
    "code": "[UPCOMING]",
    "date": "JUL, 2027",
    "title": "2027 SEOUL DO-BUK CHALLENGE",
    "distance": "20km",
    "elevation": "+2,000m 누적고도",
    "location": "도봉산 ~ 북한산 종주",
    "keyPoints": "북한산과 도봉산 등반",
    "gearRequired": "트레킹 기어, 물병, 헤드랜턴 (필수), 비상 보온 의류",
    "recoveryProtocol": "운동 중 전해질 음료 & 운동 후 수제 그릭요거트 제공",
    "description": "Dobongsan–Bukhansan Traverse: Route Reference\nLinking Dobongsan (north-to-south) and Bukhansan's main fortress ridge (east-to-west) creates a continuous granite ridgeline across northern Seoul. Subway access at both ends and three built-in bailout gates make it manageable without a car, provided you manage winter daylight and pace.\n\nRoute structure and pacing\nAllow 9–12+ hours total including rests for the full linkup. The Bukhansan main ridge alone covers approximately 10.6–15 km in 5–7.5 hours of moving time depending on your descent branch and footing conditions.\n\nSegment 1 (Dobongsan, N→S): Start at Dobongsan Station (Lines 1·7), enter through Dobong Visitor Center, climb via Podae or Darak Ridge past Sinseondae beside Jaunbong (739.5 m), and drop past Uiam (542 m) to Ui-dong / Bukhansan Ui Station (Ui LRT).\n\nSegment 2 (Bukhansan Main Ridge, E→W): Climb from Baegundae Visitor Center over Harujae to Baegunbong Ammun and Baegundae (836 m), then follow the fortress ridge south and west through Daedongmun, Daenammun, Samobawi, Bibong (560 m), Hyangnobong (535 m), and Jokduribong (331 m) down to Bulgwang Station (Lines 3·6).\n\n전체 소요 시간은 휴식 포함 약 9~12시간 이상이며, 북한산 주능선 구간만 이동 시 약 10.6~15 km (5~7.5시간)입니다. 도봉산역에서 출발해 신선대(자운봉 739.5m)와 우이암(542m)을 거쳐 우이동(북한산우이역)으로 내려온 뒤, 백운대(836m)를 지나 대동문·대남문·비봉능선·족두리봉을 통해 불광역으로 하산합니다.",
    "images": [
      "/uploads/1798519306535_dobongsan_bukhansan_course_map.jpg",
      "/uploads/1797396661331_018________________1__-medium-size.jpg"
    ],
    "blocks": [
      {
        "id": "act-act-04-blk-1798519308344-lht3",
        "type": "image",
        "content": "/uploads/1798519306535_dobongsan_bukhansan_course_map.jpg",
        "caption": "도봉산-북한산 종주 코스",
        "align": "center",
        "imageWidth": "full"
      },
      {
        "id": "act-04-block-txt-0",
        "type": "quote",
        "content": "서울의 아름다운 두 명산, 도봉산과 북한산을 한번에 등반하는 여정. ",
        "caption": "",
        "quoteStyle": "bar"
      },
      {
        "id": "act-act-04-blk-1798519359334-pe5x",
        "type": "text",
        "content": "Dobongsan–Bukhansan Traverse: Route Reference\nLinking Dobongsan (north-to-south) and Bukhansan's main fortress ridge (east-to-west) creates a continuous granite ridgeline across northern Seoul. Subway access at both ends and three built-in bailout gates make it manageable without a car, provided you manage winter daylight and pace.\n\nRoute structure and pacing\nAllow 9–12+ hours total including rests for the full linkup. The Bukhansan main ridge alone covers approximately 10.6–15 km in 5–7.5 hours of moving time depending on your descent branch and footing conditions.\n\nSegment 1 (Dobongsan, N→S): Start at Dobongsan Station (Lines 1·7), enter through Dobong Visitor Center, climb via Podae or Darak Ridge past Sinseondae beside Jaunbong (739.5 m), and drop past Uiam (542 m) to Ui-dong / Bukhansan Ui Station (Ui LRT).\n\nSegment 2 (Bukhansan Main Ridge, E→W): Climb from Baegundae Visitor Center over Harujae to Baegunbong Ammun and Baegundae (836 m), then follow the fortress ridge south and west through Daedongmun, Daenammun, Samobawi, Bibong (560 m), Hyangnobong (535 m), and Jokduribong (331 m) down to Bulgwang Station (Lines 3·6).",
        "caption": "",
        "align": "left",
        "textSize": "base"
      },
      {
        "id": "act-act-04-blk-1798519418399-nagh",
        "type": "divider",
        "content": "",
        "caption": "",
        "dividerStyle": "line"
      },
      {
        "id": "act-act-04-blk-1798519420855-yn40",
        "type": "text",
        "content": "전체 소요 시간은 휴식 포함 약 9~12시간 이상이며, 북한산 주능선 구간만 이동 시 약 10.6~15 km (5~7.5시간)입니다. 도봉산역에서 출발해 신선대(자운봉 739.5m)와 우이암(542m)을 거쳐 우이동(북한산우이역)으로 내려온 뒤, 백운대(836m)를 지나 대동문·대남문·비봉능선·족두리봉을 통해 불광역으로 하산합니다.",
        "caption": "",
        "align": "left",
        "textSize": "base"
      },
      {
        "id": "act-04-block-1797396662780-rzd2",
        "type": "image",
        "content": "/uploads/1797396661331_018________________1__-medium-size.jpg",
        "caption": "북한산 백운대"
      }
    ]
  }
],
  heroSlides: [
  {
    "id": "slide-01",
    "image": "/images/hero_slide_01.jpg"
  },
  {
    "id": "slide-02",
    "image": "/uploads/1794630964989_1_jpg.jpg"
  },
  {
    "id": "slide-1794243198810",
    "image": "/uploads/1794243196785_IMG_3224_jpeg.jpg"
  },
  {
    "id": "slide-1796397741673",
    "image": "/uploads/1796397736712_IMG_5584.jpg"
  }
],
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
      id: item.id || `join-session-${idx + 1}`,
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
              ? raw.about.blocks.map((b, bIdx) => normalizeContentBlock(b, `about-block-${bIdx}`))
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
              normalizeContentBlock(b, `${prod.id || 'prod'}-block-${bIdx}`)
            );
          } else {
            resolvedBlocks = [];
            if (resolvedImages[0]) {
              resolvedBlocks.push({
                id: `${prod.id || 'prod'}-block-img-0`,
                type: 'image',
                content: resolvedImages[0],
              });
            }
            if (resolvedDetail.trim()) {
              resolvedBlocks.push({
                id: `${prod.id || 'prod'}-block-txt-0`,
                type: 'text',
                content: resolvedDetail,
              });
            }
            for (let i = 1; i < resolvedImages.length; i++) {
              resolvedBlocks.push({
                id: `${prod.id || 'prod'}-block-img-${i}`,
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
              normalizeContentBlock(b, `${act.id || 'act'}-block-${bIdx}`)
            );
          } else {
            resolvedBlocks = [];
            if (normalizedImages[0]) {
              resolvedBlocks.push({
                id: `${act.id || 'act'}-block-img-0`,
                type: 'image',
                content: normalizedImages[0],
                caption: '',
              });
            }
            if (resolvedDescription.trim()) {
              resolvedBlocks.push({
                id: `${act.id || 'act'}-block-txt-0`,
                type: 'text',
                content: resolvedDescription,
                caption: '',
              });
            }
            for (let i = 1; i < normalizedImages.length; i++) {
              resolvedBlocks.push({
                id: `${act.id || 'act'}-block-img-${i}`,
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
