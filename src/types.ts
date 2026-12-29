export interface ActivityItem {
  id: string;
  slug?: string;
  code: string;
  date: string;
  title: string;
  distance: string;
  keyPoints: string;
  location: string;
  elevation: string;
  gearRequired: string;
  recoveryProtocol: string;
  description: string;
  images: string[];
  blocks?: RecoveryContentBlock[];
}

export type ContentBlockType =
  | 'heading'
  | 'text'
  | 'image'
  | 'quote'
  | 'divider'
  | 'list'
  | 'callout';

export type BlockAlign = 'left' | 'center' | 'right';
export type BlockTextSize = 'sm' | 'base' | 'lg' | 'xl';
export type ImageBlockWidth = 'full' | 'wide' | 'medium';
export type DividerStyle = 'line' | 'short' | 'dots';
export type QuoteStyle = 'bar' | 'card' | 'centered';
export type ListStyle = 'bullet' | 'number';

export interface RecoveryContentBlock {
  id: string;
  type: ContentBlockType;
  content: string;
  caption?: string;
  align?: BlockAlign;
  textSize?: BlockTextSize;
  headingLevel?: 1 | 2 | 3;
  imageWidth?: ImageBlockWidth;
  dividerStyle?: DividerStyle;
  quoteStyle?: QuoteStyle;
  listStyle?: ListStyle;
  linkUrl?: string;
}

export interface AboutPageData {
  title: string;
  blocks: RecoveryContentBlock[];
}

export interface ProductItem {
  id: string;
  slug?: string;
  code?: string;
  name: string;
  subtitle?: string;
  category: string;
  image: string;
  spec?: string;
  usage: string;
  detailDescription?: string;
  images?: string[];
  blocks?: RecoveryContentBlock[];
}

export interface HeroSlideItem {
  id: string;
  image: string;
  title?: string;
  sub?: string;
}

export interface JoinNoticeData {
  id?: string;
  isActive?: boolean;
  tag: string;
  title: string;
  sub: string;
  description: string;
  coursePhoto: string;
  photoArchiveTag: string;
  photoTrailTag: string;
  targetSession: string;
}

export interface JoinNoticeItem extends JoinNoticeData {
  id: string;
  isActive: boolean;
}

export interface NagaAppData {
  about?: AboutPageData;
  activities: ActivityItem[];
  heroSlides: HeroSlideItem[];
  products: ProductItem[];
  joinNotice: JoinNoticeData;
  joinNotices?: JoinNoticeItem[];
}
