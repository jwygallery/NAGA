import React, { useState, useEffect, useId, useRef, useCallback } from 'react';
import { ChevronLeft, ChevronRight, ArrowLeft, ArrowRight, Check, Edit2 } from 'lucide-react';
import { DEFAULT_ABOUT, DEFAULT_NAGA_DATA, DEFAULT_JOIN_NOTICES, normalizeNagaData } from './defaultData';
import { AboutPageData, ActivityItem, ProductItem, JoinNoticeItem, NagaAppData } from './types';
import { buildFallbackBlocks } from './dataTemplate';
import { AdminLoginModal } from './components/AdminLoginModal';
import { AdminConsoleModal, AdminTab, SaveDataResult } from './components/AdminConsoleModal';
import { BlogPostBlocks } from './components/BlogPostBlocks';
import {
  resolveAssetUrl,
  resolveApiUrl,
  hasGitHubDirectConfig,
  commitDataViaGitHubDirect,
  fetchLatestDbFromGitHubDirect,
} from './githubDirect';
import {
  Locale,
  ViewMode,
  ParsedAppRoute,
  PageSeoMetadata,
  parseAppRoute,
  buildAppPath,
  getActivitySlug,
  getProductSlug,
  findActivityByKey,
  findProductByKey,
  findJoinSessionByKey,
  resolvePageSeo,
} from './seo';

const APP_BASE_URL = (import.meta.env.BASE_URL || '/').trim() || '/';

function upsertMetaTag(attrName: 'name' | 'property', attrValue: string, content: string) {
  let el = document.head.querySelector(`meta[${attrName}="${attrValue}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertLinkTag(rel: string, href: string, hreflang?: string) {
  const selector = hreflang
    ? `link[rel="${rel}"][hreflang="${hreflang}"]`
    : `link[rel="${rel}"]:not([hreflang])`;
  let el = document.head.querySelector(selector) as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    if (hreflang) el.setAttribute('hreflang', hreflang);
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

function applyClientPageSeo(seo: PageSeoMetadata) {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = seo.locale;
  document.title = seo.title;

  upsertMetaTag('name', 'description', seo.description);
  upsertMetaTag('property', 'og:title', seo.title);
  upsertMetaTag('property', 'og:description', seo.description);
  upsertMetaTag('property', 'og:type', seo.ogType);
  upsertMetaTag('property', 'og:url', seo.ogUrl);
  upsertMetaTag('property', 'og:locale', seo.ogLocale);
  upsertMetaTag('property', 'og:locale:alternate', seo.ogLocaleAlternate);
  upsertMetaTag('property', 'og:image', seo.imageUrl);
  upsertMetaTag('property', 'og:image:alt', seo.imageAlt);
  upsertMetaTag('name', 'twitter:title', seo.title);
  upsertMetaTag('name', 'twitter:description', seo.description);
  upsertMetaTag('name', 'twitter:image', seo.imageUrl);
  upsertMetaTag('name', 'twitter:image:alt', seo.imageAlt);

  upsertLinkTag('canonical', seo.canonicalUrl);
  upsertLinkTag('alternate', seo.hreflangKo, 'ko');
  upsertLinkTag('alternate', seo.hreflangEn, 'en');
  upsertLinkTag('alternate', seo.hreflangDefault, 'x-default');

  let jsonLdEl =
    (document.getElementById('naga-json-ld') as HTMLScriptElement | null) ||
    (document.head.querySelector('script[type="application/ld+json"]') as HTMLScriptElement | null);
  if (!jsonLdEl) {
    jsonLdEl = document.createElement('script');
    jsonLdEl.id = 'naga-json-ld';
    jsonLdEl.type = 'application/ld+json';
    document.head.appendChild(jsonLdEl);
  }
  jsonLdEl.textContent = JSON.stringify(seo.jsonLd, null, 2);
}

interface SubViewFooterProps {
  isAdminLoggedIn: boolean;
  onAdminClick: () => void;
}

function SubViewFooter({ isAdminLoggedIn, onAdminClick }: SubViewFooterProps) {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="mt-auto pt-10 sm:pt-12">
      <div className="pt-6 border-t border-white/20 text-xs font-mono tracking-[0.14em] sm:tracking-[0.18em] text-white/50 flex flex-col sm:flex-row justify-between gap-2">
        <div className="flex items-center gap-2">
          <span>SEOUL, KOREA</span>
          <button
            type="button"
            onClick={onAdminClick}
            className="text-[9px] font-mono tracking-[0.2em] text-white/20 hover:text-white/60 transition-colors uppercase cursor-pointer"
            title="ADMINISTRATION"
          >
            {isAdminLoggedIn ? '[CONSOLE]' : '[ADMIN]'}
          </button>
        </div>
        <div>© {currentYear} NAGA™. ALL RIGHTS RESERVED.</div>
      </div>
    </footer>
  );
}


export default function App() {
  const [initialRoute] = useState<ParsedAppRoute>(() =>
    typeof window !== 'undefined'
      ? parseAppRoute(window.location.pathname, window.location.hash, APP_BASE_URL)
      : {
          locale: 'ko',
          view: 'home',
          activityKey: null,
          productKey: null,
          joinSessionKey: null,
          isLegacyHash: false,
          isLegacyRecovery: false,
        }
  );

  const [locale, setLocale] = useState<Locale>(initialRoute.locale);
  const [currentView, setCurrentView] = useState<ViewMode>(initialRoute.view);
  const [activeSlide, setActiveSlide] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [selectedActivityKey, setSelectedActivityKey] = useState<string | null>(
    initialRoute.activityKey
  );
  const [selectedProductKey, setSelectedProductKey] = useState<string | null>(
    initialRoute.productKey
  );

  // Central Application Data with Server & Cache Sync
  const [appData, setAppData] = useState<NagaAppData>(() => {
    try {
      const cached = localStorage.getItem('naga_app_data_cache');
      if (cached) return normalizeNagaData(JSON.parse(cached));
    } catch {}
    return DEFAULT_NAGA_DATA;
  });

  useEffect(() => {
    let isMounted = true;
    const loadRemoteData = async () => {
      try {
        const res = await fetch(resolveApiUrl(`/api/data?t=${Date.now()}`), { cache: 'no-store' });
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.includes('application/json')) {
          const resData = await res.json();
          if (resData?.success && resData?.data && isMounted) {
            const normalized = normalizeNagaData(resData.data);
            setAppData(normalized);
            try {
              localStorage.setItem('naga_app_data_cache', JSON.stringify(normalized));
            } catch {}
            return;
          }
        }
      } catch {
        // Fallback for static hosting (e.g. GitHub Pages / Netlify)
      }

      if (hasGitHubDirectConfig()) {
        try {
          const directData = await fetchLatestDbFromGitHubDirect();
          if (directData && isMounted) {
            const normalized = normalizeNagaData(directData as Partial<NagaAppData>);
            setAppData(normalized);
            try {
              localStorage.setItem('naga_app_data_cache', JSON.stringify(normalized));
            } catch {}
            return;
          }
        } catch {}
      }

      try {
        const staticRes = await fetch(`${resolveAssetUrl('/data/db.json')}?t=${Date.now()}`, {
          cache: 'no-store',
        });
        const staticType = staticRes.headers.get('content-type') || '';
        if (staticRes.ok && staticType.includes('application/json')) {
          const staticData = await staticRes.json();
          if (staticData && typeof staticData === 'object' && isMounted) {
            const normalized = normalizeNagaData(staticData);
            setAppData(normalized);
            try {
              localStorage.setItem('naga_app_data_cache', JSON.stringify(normalized));
            } catch {}
          }
        }
      } catch (err) {
        console.log('[NAGA Client] Running in local/cache mode:', err);
      }
    };

    loadRemoteData();
    return () => {
      isMounted = false;
    };
  }, []);

  const ABOUT_DATA: AboutPageData =
    appData.about && Array.isArray(appData.about.blocks) && appData.about.blocks.length > 0
      ? appData.about
      : DEFAULT_ABOUT;
  const ACTIVITIES_DATA = appData.activities;
  const HERO_SLIDES = appData.heroSlides;
  const PRODUCTS_DATA = appData.products;
  const selectedActivity: ActivityItem | null = findActivityByKey(
    ACTIVITIES_DATA,
    selectedActivityKey
  );
  const selectedProduct: ProductItem | null = findProductByKey(
    PRODUCTS_DATA,
    selectedProductKey
  );

  // Multi-Session Recruitment List (active sessions shown as tabs in JOIN)
  const allJoinNotices: JoinNoticeItem[] =
    Array.isArray(appData.joinNotices) && appData.joinNotices.length > 0
      ? appData.joinNotices
      : DEFAULT_JOIN_NOTICES;
  const activeJoinSessions: JoinNoticeItem[] =
    allJoinNotices.filter((s) => s.isActive !== false).length > 0
      ? allJoinNotices.filter((s) => s.isActive !== false)
      : [allJoinNotices[0] || DEFAULT_JOIN_NOTICES[0]];

  const defaultJoinSessionIdRef = useRef<string>(
    activeJoinSessions[0]?.id || 'join-session-taebaek'
  );
  defaultJoinSessionIdRef.current = activeJoinSessions[0]?.id || 'join-session-taebaek';

  const [selectedJoinSessionKey, setSelectedJoinSessionKey] = useState<string | null>(
    () => initialRoute.joinSessionKey
  );

  // Keep selectedJoinSessionKey valid when sessions are added/toggled
  const currentJoinSession: JoinNoticeItem =
    findJoinSessionByKey(activeJoinSessions, selectedJoinSessionKey) || activeJoinSessions[0];

  // Bidirectional History API Routing Synchronization (with legacy /#/... & /recovery auto-migration)
  const syncStateFromLocation = useCallback(() => {
    const route = parseAppRoute(window.location.pathname, window.location.hash, APP_BASE_URL);
    setLocale(route.locale);
    setCurrentView(route.view);
    setSelectedActivityKey(route.activityKey);
    setSelectedProductKey(route.productKey);
    setSelectedJoinSessionKey(route.joinSessionKey);
    if (route.view === 'join') {
      setFormSubmitted(false);
      setFormError('');
    }
    if (route.isLegacyHash || route.isLegacyRecovery) {
      const slug =
        route.view === 'activities'
          ? route.activityKey
          : route.view === 'log'
          ? route.productKey
          : route.view === 'join'
          ? route.joinSessionKey
          : null;
      const migratedPath = buildAppPath(route.view, {
        locale: route.locale,
        slug,
        baseUrl: APP_BASE_URL,
      });
      try {
        window.history.replaceState(null, '', migratedPath);
      } catch {}
    }
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    if (initialRoute.isLegacyHash || initialRoute.isLegacyRecovery) {
      const slug =
        initialRoute.view === 'activities'
          ? initialRoute.activityKey
          : initialRoute.view === 'log'
          ? initialRoute.productKey
          : initialRoute.view === 'join'
          ? initialRoute.joinSessionKey
          : null;
      const migratedPath = buildAppPath(initialRoute.view, {
        locale: initialRoute.locale,
        slug,
        baseUrl: APP_BASE_URL,
      });
      try {
        window.history.replaceState(null, '', migratedPath);
      } catch {}
    }

    window.addEventListener('popstate', syncStateFromLocation);
    window.addEventListener('hashchange', syncStateFromLocation);
    return () => {
      window.removeEventListener('popstate', syncStateFromLocation);
      window.removeEventListener('hashchange', syncStateFromLocation);
    };
  }, [initialRoute, syncStateFromLocation]);

  const navigateToPath = useCallback(
    (targetPath: string) => {
      const currentFull = `${window.location.pathname}${window.location.hash}`;
      if (currentFull === targetPath) {
        syncStateFromLocation();
        return;
      }
      try {
        window.history.pushState(null, '', targetPath);
      } catch {
        window.location.assign(targetPath);
        return;
      }
      syncStateFromLocation();
    },
    [syncStateFromLocation]
  );

  const handleSpaLinkClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>, targetPath: string) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return;
      }
      e.preventDefault();
      navigateToPath(targetPath);
    },
    [navigateToPath]
  );

  // Per-page dynamic SEO metadata (title, description, og:url, canonical, hreflang, JSON-LD)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const activeRoute: ParsedAppRoute = {
      locale,
      view: currentView,
      activityKey: selectedActivityKey,
      productKey: selectedProductKey,
      joinSessionKey: selectedJoinSessionKey,
      isLegacyHash: false,
      isLegacyRecovery: false,
    };
    const seo = resolvePageSeo(activeRoute, appData, window.location.origin, APP_BASE_URL);
    applyClientPageSeo(seo);
  }, [
    locale,
    currentView,
    selectedActivityKey,
    selectedProductKey,
    selectedJoinSessionKey,
    appData,
  ]);

  const homeHref = buildAppPath('home', { locale, baseUrl: APP_BASE_URL });
  const aboutHref = buildAppPath('about', { locale, baseUrl: APP_BASE_URL });
  const activitiesHref = buildAppPath('activities', { locale, baseUrl: APP_BASE_URL });
  const logHref = buildAppPath('log', { locale, baseUrl: APP_BASE_URL });
  const joinHref = buildAppPath('join', { locale, baseUrl: APP_BASE_URL });

  // Keep activeSlide in bounds if slides are deleted
  useEffect(() => {
    if (HERO_SLIDES.length > 0 && activeSlide >= HERO_SLIDES.length) {
      setActiveSlide(0);
    }
  }, [HERO_SLIDES.length, activeSlide]);

  // Background preload remaining hero slide images after mount
  useEffect(() => {
    if (!HERO_SLIDES || HERO_SLIDES.length <= 1) return;
    const preloadedImages: HTMLImageElement[] = [];
    HERO_SLIDES.slice(1).forEach((slide) => {
      if (!slide?.image) return;
      const img = new Image();
      img.src = resolveAssetUrl(slide.image);
      preloadedImages.push(img);
    });
    return () => {
      preloadedImages.forEach((img) => {
        img.onload = null;
        img.onerror = null;
      });
    };
  }, [HERO_SLIDES]);

  // Admin Management State (Bearer token held strictly in React memory)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const isAdminLoggedIn = Boolean(adminToken);
  const [isAdminLoginOpen, setIsAdminLoginOpen] = useState(false);
  const [isAdminConsoleOpen, setIsAdminConsoleOpen] = useState(false);
  const [adminInitialTab, setAdminInitialTab] = useState<AdminTab | null>(null);
  const [adminInitialEditActivityId, setAdminInitialEditActivityId] = useState<string | null>(null);
  const [adminInitialEditProductId, setAdminInitialEditProductId] = useState<string | null>(null);

  const handleCloseAdminLogin = useCallback(() => setIsAdminLoginOpen(false), []);
  const handleCloseAdminConsole = useCallback(() => {
    setIsAdminConsoleOpen(false);
    setAdminInitialTab(null);
    setAdminInitialEditActivityId(null);
    setAdminInitialEditProductId(null);
  }, []);
  const handleAdminLoginSuccess = useCallback((token: string) => {
    setAdminToken(token);
    setIsAdminConsoleOpen(true);
  }, []);
  const handleAdminLogout = useCallback(() => {
    setAdminToken(null);
    try {
      sessionStorage.removeItem('naga_admin_token');
    } catch {}
    setIsAdminConsoleOpen(false);
    setAdminInitialTab(null);
    setAdminInitialEditActivityId(null);
    setAdminInitialEditProductId(null);
  }, []);

  const handleSaveAppData = async (updatedData: NagaAppData): Promise<SaveDataResult> => {
    const normalized = normalizeNagaData(updatedData);
    setAppData(normalized);
    try {
      localStorage.setItem('naga_app_data_cache', JSON.stringify(normalized));
    } catch {}

    const isServerSession = Boolean(adminToken && adminToken !== 'github-direct-verified');

    // 1. If logged in via static GitHub Direct Token only, commit directly from browser
    if (hasGitHubDirectConfig() && !isServerSession) {
      const ghRes = await commitDataViaGitHubDirect(normalized);
      return {
        success: ghRes.ok,
        githubSynced: ghRes.ok,
        githubConfigured: true,
        githubCommitUrl: ghRes.commitUrl || null,
        message: ghRes.message,
      };
    }

    // 2. Otherwise use Cloud Run / Express backend `/api/data`
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (adminToken) {
        headers.Authorization = `Bearer ${adminToken}`;
      }
      const res = await fetch(resolveApiUrl('/api/data'), {
        method: 'POST',
        headers,
        body: JSON.stringify(normalized),
      });
      const contentType = res.headers.get('content-type') || '';
      const resData = contentType.includes('application/json') ? await res.json() : null;
      if (res.status === 401) {
        setAdminToken(null);
        return {
          success: false,
          githubSynced: false,
          githubConfigured: false,
          message:
            resData?.message || '관리자 세션이 만료되었습니다. 창을 닫고 다시 로그인해 주세요.',
        };
      }
      if (res.ok && resData) {
        return {
          success: !!resData.success,
          githubSynced: !!resData.githubSynced,
          githubConfigured: !!resData.githubConfigured,
          githubCommitUrl: resData.githubCommitUrl || null,
          message: resData.message,
        };
      }
      if (resData?.message) {
        return {
          success: false,
          githubSynced: false,
          githubConfigured: false,
          message: resData.message,
        };
      }
    } catch (err) {
      console.error('Server save error:', err);
    }

    if (isServerSession) {
      return {
        success: false,
        githubSynced: false,
        githubConfigured: false,
        message: '백엔드 서버에 저장할 수 없습니다. 서버 상태를 확인한 뒤 다시 시도해 주세요.',
      };
    }

    // 3. Static hosting (github.io) without Token configured yet
    return {
      success: false,
      githubSynced: false,
      githubConfigured: false,
      needsGitHubConfig: true,
      message:
        '정적 호스팅(github.io) 환경입니다. 상단 [GITHUB API]에 GitHub Token과 저장소를 입력·저장한 뒤 다시 시도해 주세요.',
    };
  };


  // Selected Target Expedition for Join Form
  const TARGET_EXPEDITION_SESSION =
    currentJoinSession.targetSession ||
    `${currentJoinSession.title} - ${currentJoinSession.sub}`;

  // Form State
  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formInstagram, setFormInstagram] = useState('');
  const [formGearNote, setFormGearNote] = useState('');
  const [formSubmitted, setFormSubmitted] = useState(false);
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const nameInputId = useId();
  const phoneInputId = useId();
  const instagramInputId = useId();

  // Mobile Touch Swipe Support for Hero Slider
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [touchEndX, setTouchEndX] = useState<number | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    setIsPaused(true);
    setTouchEndX(null);
    setTouchStartX(e.targetTouches[0].clientX);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    setTouchEndX(e.targetTouches[0].clientX);
  };

  const handleTouchEnd = () => {
    setIsPaused(false);
    if (touchStartX === null || touchEndX === null) return;
    const distance = touchStartX - touchEndX;
    if (distance > 45) {
      nextSlide();
    } else if (distance < -45) {
      prevSlide();
    }
    setTouchStartX(null);
    setTouchEndX(null);
  };

  // Auto-slide effect for hero banner (paused while admin modals are open)
  useEffect(() => {
    if (
      currentView !== 'home' ||
      isPaused ||
      isAdminLoginOpen ||
      isAdminConsoleOpen ||
      HERO_SLIDES.length <= 1
    ) {
      return;
    }

    const timer = setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 4500);

    return () => clearInterval(timer);
  }, [currentView, isPaused, isAdminLoginOpen, isAdminConsoleOpen, HERO_SLIDES.length]);

  const nextSlide = () => {
    if (HERO_SLIDES.length === 0) return;
    setActiveSlide((prev) => (prev + 1) % HERO_SLIDES.length);
  };

  const prevSlide = () => {
    if (HERO_SLIDES.length === 0) return;
    setActiveSlide((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim() || !formPhone.trim()) {
      setFormError('이름과 연락처는 필수 입력 항목입니다.');
      return;
    }

    setFormError('');
    setIsSubmitting(true);

    try {
      const response = await fetch('https://formspree.io/f/xzezejbr', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          name: formName.trim(),
          phone: formPhone.trim(),
          instagram: formInstagram.trim() || '(미기재)',
          gearNote: formGearNote.trim() || '(특이사항 없음)',
          targetExpedition: TARGET_EXPEDITION_SESSION,
          sessions: TARGET_EXPEDITION_SESSION,
          session: currentJoinSession.title,
          submittedAt: new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }),
        }),
      });

      if (response.ok) {
        setFormSubmitted(true);
      } else {
        const data = await response.json().catch(() => ({}));
        if (data && data.errors && data.errors.length > 0) {
          setFormError(data.errors.map((err: { message: string }) => err.message).join(', '));
        } else {
          setFormError('신청서 전송 중 오류가 발생했습니다. 다시 시도해 주세요.');
        }
      }
    } catch {
      setFormError('네트워크 오류가 발생했습니다. 인터넷 연결을 확인 후 다시 시도해 주세요.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetForm = () => {
    setFormName('');
    setFormPhone('');
    setFormInstagram('');
    setFormGearNote('');
    setFormSubmitted(false);
    setFormError('');
    setIsSubmitting(false);
  };

  return (
    <div id="naga-app" className="min-h-[100dvh] bg-black text-white flex flex-col font-sans break-keep selection:bg-white selection:text-black overflow-x-hidden w-full">
      {/* 
        ========================================================================
        HEADER (Fixed at top, strictly maintained across all SPA view swaps)
        Desktop: Left-aligned font logo + Right navigation (ABOUT | ACTIVITIES | RECOVERY | JOIN)
        Mobile: Left-aligned font logo on top row + Navigation bar directly underneath
        ========================================================================
      */}
      <header
        id="naga-header"
        className="sticky top-0 z-50 bg-black/95 backdrop-blur-md border-b border-white/20 transition-colors w-full"
      >
        <div className="w-full max-w-7xl mx-auto sm:px-8 sm:pt-5 sm:pb-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between">
          {/* Font Logo (Left-aligned, clickable link to return to Home View) */}
          <div className="px-3.5 pt-5 pb-2.5 sm:p-0 flex items-center justify-start">
            <a
              id="brand-logo-btn"
              href={homeHref}
              onClick={(e) => handleSpaLinkClick(e, homeHref)}
              className="group text-left focus:outline-none shrink-0 flex items-baseline"
              aria-label="NAGA Home"
            >
              <span className="font-syne font-extrabold uppercase tracking-tight text-2xl sm:text-3xl leading-none text-white group-hover:text-white/85 transition-colors">
                NAGA
              </span>
              <span className="text-xs sm:text-sm font-sans text-white/90 align-top ml-0.5 leading-none">
                ™
              </span>
            </a>
          </div>

          {/* Navigation Menu: ABOUT ACTIVITIES LOG JOIN */}
          <nav
            id="naga-navigation"
            aria-label="Main Navigation"
            className="w-full sm:w-auto px-2 sm:px-0 pb-1.5 sm:pb-0 flex items-center justify-between sm:justify-end gap-1 sm:gap-2 font-mono text-[11px] sm:text-xs tracking-[0.08em] sm:tracking-[0.16em] shrink-0"
          >
            <a
              id="nav-about-btn"
              href={aboutHref}
              onClick={(e) => handleSpaLinkClick(e, aboutHref)}
              aria-current={currentView === 'about' ? 'page' : undefined}
              className={`px-2 sm:px-3.5 py-1.5 sm:py-2 uppercase transition-all border border-transparent min-h-[38px] sm:min-h-[42px] flex items-center justify-center whitespace-nowrap shrink-0 ${
                currentView === 'about'
                  ? 'bg-white text-black font-semibold border-white'
                  : 'text-white/80 hover:text-white hover:border-white/30'
              }`}
            >
              ABOUT
            </a>

            <a
              id="nav-activities-btn"
              href={activitiesHref}
              onClick={(e) => handleSpaLinkClick(e, activitiesHref)}
              aria-current={currentView === 'activities' ? 'page' : undefined}
              className={`px-2 sm:px-3.5 py-1.5 sm:py-2 uppercase transition-all border border-transparent min-h-[38px] sm:min-h-[42px] flex items-center justify-center whitespace-nowrap shrink-0 ${
                currentView === 'activities'
                  ? 'bg-white text-black font-semibold border-white'
                  : 'text-white/80 hover:text-white hover:border-white/30'
              }`}
            >
              ACTIVITIES
            </a>

            <a
              id="nav-log-btn"
              href={logHref}
              onClick={(e) => handleSpaLinkClick(e, logHref)}
              aria-current={currentView === 'log' ? 'page' : undefined}
              className={`px-2 sm:px-3.5 py-1.5 sm:py-2 uppercase transition-all border border-transparent min-h-[38px] sm:min-h-[42px] flex items-center justify-center whitespace-nowrap shrink-0 ${
                currentView === 'log'
                  ? 'bg-white text-black font-semibold border-white'
                  : 'text-white/80 hover:text-white hover:border-white/30'
              }`}
            >
              LOG
            </a>

            <a
              id="nav-join-btn"
              href={joinHref}
              onClick={(e) => handleSpaLinkClick(e, joinHref)}
              aria-current={currentView === 'join' ? 'page' : undefined}
              className={`px-2 sm:px-3.5 py-1.5 sm:py-2 uppercase transition-all border border-transparent min-h-[38px] sm:min-h-[42px] flex items-center justify-center whitespace-nowrap shrink-0 ${
                currentView === 'join'
                  ? 'bg-white text-black font-semibold border-white'
                  : 'text-white/80 hover:text-white hover:border-white/30'
              }`}
            >
              JOIN
            </a>
          </nav>
        </div>
      </header>

      {/* 
        ========================================================================
        SPA VIEW SWAP CONTAINER (No smooth scroll down, complete view replacement)
        ========================================================================
      */}
      <main id="naga-main-stage" className="flex-1 flex flex-col w-full overflow-x-hidden">
        {/* ==================================================================== */}
        {/* VIEW 0: HOME VIEW (Hero Image Slider + Main Footer placed immediately below) */}
        {/* ==================================================================== */}
        {currentView === 'home' && (
          <div id="home-view" className="flex-1 flex flex-col w-full justify-between">
            {/* Hero Section (메인 배너): 모바일에서도 가로 4:3 비율 유지 + 하단 배너 한눈에 노출 */}
            <section
              id="hero-banner-section"
              className="relative w-full aspect-[4/3] sm:aspect-auto sm:h-[64dvh] sm:min-h-[440px] sm:max-h-[680px] bg-zinc-900 overflow-hidden flex flex-col justify-between touch-pan-y shrink-0"
              onMouseEnter={() => setIsPaused(true)}
              onMouseLeave={() => setIsPaused(false)}
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
            >
              {/* Active Image Slider Layers */}
              {HERO_SLIDES.map((slide, index) => (
                <div
                  key={slide.id}
                  className={`absolute inset-0 bg-zinc-900 transition-opacity duration-700 ease-in-out ${
                    index === activeSlide ? 'opacity-100 z-10' : 'opacity-0 pointer-events-none z-0'
                  }`}
                >
                  <img
                    src={resolveAssetUrl(slide.image)}
                    alt={`NAGA Exhibition Slide ${index + 1}`}
                    className="w-full h-full object-cover object-center"
                    loading={index === 0 ? 'eager' : 'lazy'}
                    fetchPriority={index === 0 ? 'high' : 'auto'}
                    decoding={index === 0 ? 'sync' : 'async'}
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent pointer-events-none" />
                </div>
              ))}

              {/* Slider Controls Bar: Left & Right Arrow Buttons + Slide Index & Progress */}
              <div className="relative z-20 w-full px-3.5 sm:px-12 pb-3 sm:pb-6 mt-auto flex items-end justify-between gap-4">
                <div className="flex items-center gap-1.5 sm:gap-2">
                  <button
                    id="hero-slider-prev-btn"
                    onClick={prevSlide}
                    aria-label="Previous Slide"
                    className="w-9 h-9 sm:w-10 sm:h-10 border border-white/40 bg-black/75 hover:bg-white hover:text-black transition-colors flex items-center justify-center text-white active:scale-95"
                  >
                    <ChevronLeft size={17} />
                  </button>
                  <button
                    id="hero-slider-next-btn"
                    onClick={nextSlide}
                    aria-label="Next Slide"
                    className="w-9 h-9 sm:w-10 sm:h-10 border border-white/40 bg-black/75 hover:bg-white hover:text-black transition-colors flex items-center justify-center text-white active:scale-95"
                  >
                    <ChevronRight size={17} />
                  </button>
                </div>

                {/* Subtle Slide Counter & Progress Bars */}
                {HERO_SLIDES.length > 0 && (
                  <div className="bg-black/75 border border-white/30 px-2.5 py-1.5 flex flex-col items-end gap-1.5">
                    <div className="font-mono text-[11px] tabular-nums tracking-[0.2em] text-white/90 leading-none">
                      <span>{String((activeSlide % HERO_SLIDES.length) + 1).padStart(2, '0')}</span>
                      <span className="text-white/40 mx-1">/</span>
                      <span className="text-white/55">{String(HERO_SLIDES.length).padStart(2, '0')}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {HERO_SLIDES.map((s, idx) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setActiveSlide(idx)}
                          aria-label={`Slide ${idx + 1}`}
                          className={`h-1 transition-all duration-300 ${
                            idx === activeSlide
                              ? 'w-6 bg-white'
                              : 'w-2 bg-white/35 hover:bg-white/60'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* 
              ========================================================================
              MAIN FOOTER (배너 직하단 배치: 모바일에서 4:3 히어로 배너와 한 화면에 노출)
              Left: "NAGA™" & "National Alpine Guard Association."
              Right: INSTAGRAM, SEOUL, KOREA, etc.
              ========================================================================
            */}
            <footer
              id="main-footer"
              className="w-full bg-black border-t border-white/20 px-4 sm:px-12 py-5 sm:py-12 flex-1 flex items-center"
            >
              <div className="max-w-7xl w-full mx-auto flex flex-col lg:flex-row items-start justify-between gap-4 sm:gap-8 lg:gap-16">
                {/* Left Side: Bold Brand Typography */}
                <div className="space-y-1 sm:space-y-2 max-w-xl">
                  <h2 className="text-2xl sm:text-5xl font-syne font-extrabold uppercase tracking-tight text-white leading-none">
                    NAGA<span className="text-base sm:text-2xl font-sans align-top ml-1">™</span>
                  </h2>
                  <p className="text-base sm:text-2xl lg:text-3xl font-syne font-bold tracking-tight text-white leading-snug sm:leading-tight break-words">
                    National Alpine Guard Association.
                  </p>
                </div>

                {/* Right Side: Informational Column Right-Aligned */}
                <div className="font-mono text-[11px] sm:text-sm tracking-[0.14em] sm:tracking-[0.16em] text-white/80 uppercase pt-3 lg:pt-2 border-t border-white/10 lg:border-t-0 w-full lg:w-auto text-left lg:text-right lg:ml-auto">
                  <div className="space-y-1.5 sm:space-y-2.5">
                    <div className="break-words">
                      INSTAGRAM:{' '}
                      <a
                        href="https://instagram.com/nationalalpineguard"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline underline-offset-4 hover:text-white transition-colors"
                      >
                        @nationalalpineguard
                      </a>
                    </div>
                    <div>SEOUL, KOREA · EST. 2024</div>
                    <div className="pt-0.5">
                      <button
                        id="footer-admin-trigger-btn"
                        onClick={() => {
                          if (isAdminLoggedIn) {
                            setIsAdminConsoleOpen(true);
                          } else {
                            setIsAdminLoginOpen(true);
                          }
                        }}
                        className="text-[9px] font-mono tracking-[0.25em] text-white/20 hover:text-white/60 transition-colors uppercase cursor-pointer"
                        title="ADMINISTRATION"
                      >
                        {isAdminLoggedIn ? '[ CONSOLE ]' : '[ ADMIN ]'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </footer>
          </div>
        )}

        {/* ==================================================================== */}
        {/* VIEW: ABOUT (에디토리얼 문서 뷰)                                     */}
        {/* ==================================================================== */}
        {currentView === 'about' && (
          <div id="about-view" className="flex-1 flex flex-col max-w-4xl w-full mx-auto px-3.5 sm:px-8 py-6 sm:py-12">
            {/* View Header */}
            <div className="border-b border-white/20 pb-4 mb-8 sm:mb-10 flex items-end justify-between gap-4">
              <h2 className="text-2xl sm:text-4xl font-syne font-bold uppercase tracking-tight text-white">
                ABOUT
              </h2>
              {isAdminLoggedIn && (
                <button
                  type="button"
                  onClick={() => {
                    setAdminInitialTab('about');
                    setAdminInitialEditActivityId(null);
                    setIsAdminConsoleOpen(true);
                  }}
                  className="text-xs font-mono tracking-[0.16em] uppercase text-white/75 hover:text-black hover:bg-white border border-white/30 px-3.5 py-2 hover:border-white transition-colors min-h-[44px] flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Edit2 size={13} />
                  <span>EDIT PAGE</span>
                </button>
              )}
            </div>

            <article className="flex-1 flex flex-col max-w-3xl w-full mx-auto">
              {ABOUT_DATA.title?.trim() &&
                ABOUT_DATA.title.trim().toUpperCase() !== 'ABOUT' && (
                  <header className="mb-8 sm:mb-10">
                    <h1 className="text-2xl sm:text-3xl font-syne font-bold tracking-[-0.02em] text-white leading-snug break-keep">
                      {ABOUT_DATA.title}
                    </h1>
                  </header>
                )}

              <BlogPostBlocks
                blocks={ABOUT_DATA.blocks}
                titlePrefix={ABOUT_DATA.title || 'ABOUT'}
              />
            </article>

            {/* View Sub-footer */}
            <SubViewFooter
              isAdminLoggedIn={isAdminLoggedIn}
              onAdminClick={() => {
                if (isAdminLoggedIn) {
                  setIsAdminConsoleOpen(true);
                } else {
                  setIsAdminLoginOpen(true);
                }
              }}
            />
          </div>
        )}

        {/* ==================================================================== */}
        {/* VIEW: ACTIVITIES (시간순 활동 목록 & 블로그형 본문 포스트 뷰)          */}
        {/* ==================================================================== */}
        {currentView === 'activities' && (
          <div id="activities-view" className="flex-1 flex flex-col max-w-7xl w-full mx-auto px-3.5 sm:px-8 py-6 sm:py-12">
            {selectedActivity ? (
              /* ============================================================== */
              /* ACTIVITY BLOG POST VIEW (로케이션 · 누적고도 · 이동거리 + 본문 블록) */
              /* ============================================================== */
              (() => {
                const postBlocks = buildFallbackBlocks(
                  'act-fallback',
                  selectedActivity.blocks,
                  selectedActivity.images || [],
                  selectedActivity.description || ''
                );

                return (
                  <article
                    id="activity-blog-post"
                    className="flex-1 flex flex-col max-w-3xl w-full mx-auto"
                  >
                    {/* Top Back Navigation */}
                    <div className="mb-6 sm:mb-8 flex items-center justify-between gap-3">
                      <a
                        href={activitiesHref}
                        onClick={(e) => handleSpaLinkClick(e, activitiesHref)}
                        className="text-xs font-mono tracking-[0.18em] uppercase text-white/70 hover:text-black hover:bg-white border border-white/30 px-4 py-2 hover:border-white transition-colors min-h-[44px] flex items-center gap-2 whitespace-nowrap shrink-0"
                      >
                        <ArrowLeft size={13} />
                        <span>BACK TO ACTIVITIES</span>
                      </a>

                      {isAdminLoggedIn && (
                        <button
                          type="button"
                          onClick={() => {
                            setAdminInitialTab('activities');
                            setAdminInitialEditActivityId(selectedActivity.id);
                            setIsAdminConsoleOpen(true);
                          }}
                          className="text-xs font-mono tracking-[0.16em] uppercase text-white/75 hover:text-black hover:bg-white border border-white/30 px-3.5 py-2 hover:border-white transition-colors min-h-[44px] flex items-center gap-1.5 whitespace-nowrap shrink-0"
                        >
                          <Edit2 size={13} />
                          <span>EDIT POST</span>
                        </button>
                      )}
                    </div>

                    {/* Blog Post Header: 제목 · 날짜 · 로케이션 · 누적고도 · 이동거리 */}
                    <header className="border-b border-white/25 pb-6 sm:pb-8 mb-8 sm:mb-10 space-y-4 sm:space-y-5">
                      <div className="space-y-2.5">
                        {(selectedActivity.code || selectedActivity.date) && (
                          <div className="flex items-center gap-2.5 flex-wrap text-xs font-mono tracking-[0.16em] uppercase text-white/60 tabular-nums">
                            {selectedActivity.code && (
                              <span className="text-white/85 font-semibold">
                                {selectedActivity.code}
                              </span>
                            )}
                            {selectedActivity.code && selectedActivity.date && (
                              <span aria-hidden="true" className="text-white/30">
                                ·
                              </span>
                            )}
                            {selectedActivity.date && <time>{selectedActivity.date}</time>}
                          </div>
                        )}

                        <h1 className="text-2xl sm:text-4xl font-syne font-bold tracking-[-0.02em] text-white leading-snug break-keep">
                          {selectedActivity.title}
                        </h1>
                      </div>

                      {/* Activity Specs Strip: Location · Elevation · Distance */}
                      <dl className="grid grid-cols-1 sm:grid-cols-3 border border-white/20 bg-white/[0.02] divide-y sm:divide-y-0 sm:divide-x divide-white/15">
                        <div className="px-4 py-3 sm:py-3.5 space-y-1">
                          <dt className="text-[10px] font-mono tracking-[0.18em] text-white/45 uppercase">
                            LOCATION
                          </dt>
                          <dd className="text-xs sm:text-sm font-sans text-white font-medium break-keep leading-snug">
                            {selectedActivity.location || '-'}
                          </dd>
                        </div>
                        <div className="px-4 py-3 sm:py-3.5 space-y-1">
                          <dt className="text-[10px] font-mono tracking-[0.18em] text-white/45 uppercase">
                            ELEVATION
                          </dt>
                          <dd className="text-xs sm:text-sm font-mono text-white font-medium tabular-nums leading-snug">
                            {selectedActivity.elevation || '-'}
                          </dd>
                        </div>
                        <div className="px-4 py-3 sm:py-3.5 space-y-1">
                          <dt className="text-[10px] font-mono tracking-[0.18em] text-white/45 uppercase">
                            DISTANCE
                          </dt>
                          <dd className="text-xs sm:text-sm font-mono text-white font-medium tabular-nums leading-snug">
                            {selectedActivity.distance || '-'}
                          </dd>
                        </div>
                      </dl>
                    </header>

                    {/* Blog Post Body: 사용자가 배치한 순서대로 사진과 글이 스크롤되며 노출 (원본 비율 유지) */}
                    <BlogPostBlocks blocks={postBlocks} titlePrefix={selectedActivity.title} />

                    {/* Bottom Back Button */}
                    <div className="mt-12 sm:mt-16 pt-8 border-t border-white/20">
                      <a
                        href={activitiesHref}
                        onClick={(e) => handleSpaLinkClick(e, activitiesHref)}
                        className="w-full sm:w-auto sm:inline-flex px-6 py-3.5 border border-white/40 hover:border-white hover:bg-white hover:text-black text-white font-mono text-xs font-bold tracking-[0.18em] uppercase transition-colors flex items-center justify-center gap-2 min-h-[44px]"
                      >
                        <ArrowLeft size={13} />
                        <span>BACK TO ACTIVITIES</span>
                      </a>
                    </div>
                  </article>
                );
              })()
            ) : (
              /* ============================================================== */
              /* ACTIVITIES CHRONOLOGICAL LIST                                  */
              /* ============================================================== */
              <>
                {/* View Header with 1px border */}
                <div className="border-b border-white/20 pb-4 mb-6 sm:mb-8 flex items-end justify-between gap-4">
                  <h2 className="text-2xl sm:text-4xl font-syne font-bold uppercase tracking-tight text-white">
                    ACTIVITIES
                  </h2>
                </div>

                {/* Chronological Card List */}
                <div className="space-y-3 sm:space-y-4">
                  {ACTIVITIES_DATA.map((act) => {
                    const actHref = buildAppPath('activities', {
                      locale,
                      slug: getActivitySlug(act),
                      baseUrl: APP_BASE_URL,
                    });
                    return (
                      <a
                        key={act.id}
                        id={`activity-card-${act.id}`}
                        href={actHref}
                        onClick={(e) => handleSpaLinkClick(e, actHref)}
                        className="group cursor-pointer border border-white/20 hover:border-white bg-black p-4 sm:p-7 transition-all duration-200 flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 active:border-white/80"
                      >
                        <div className="flex-1 space-y-1.5 sm:space-y-2">
                          <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
                            <span className="font-mono text-xs font-semibold tracking-[0.18em] text-white border border-white/40 px-2 sm:px-2.5 py-0.5 bg-white/5 tabular-nums">
                              {act.code}
                            </span>
                            {act.date && (
                              <span className="font-mono text-xs text-white/80 tracking-[0.14em] uppercase tabular-nums">
                                {act.date}
                              </span>
                            )}
                            <span className="text-white/30">·</span>
                            <span className="font-mono text-xs text-white/60 tracking-[0.14em] uppercase tabular-nums">
                              {act.distance}
                            </span>
                          </div>

                          <h3 className="text-base sm:text-xl font-syne font-bold tracking-tight text-white group-hover:text-white/90">
                            {act.title}
                          </h3>
                        </div>

                        <div className="flex items-center gap-2 sm:gap-3 self-end md:self-center font-mono text-xs tracking-[0.18em] uppercase text-white/70 group-hover:text-white py-1 whitespace-nowrap shrink-0">
                          <span>READ POST</span>
                          <ArrowRight size={16} className="group-hover:translate-x-1 transition-transform" />
                        </div>
                      </a>
                    );
                  })}
                </div>
              </>
            )}

            {/* View Sub-footer */}
            <SubViewFooter
              isAdminLoggedIn={isAdminLoggedIn}
              onAdminClick={() => {
                if (isAdminLoggedIn) {
                  setIsAdminConsoleOpen(true);
                } else {
                  setIsAdminLoginOpen(true);
                }
              }}
            />
          </div>
        )}

        {/* ==================================================================== */}
        {/* VIEW: LOG (블로그형 미리보기 목록 & 스크롤형 본문 포스트 뷰)            */}
        {/* ==================================================================== */}
        {currentView === 'log' && (
          <div id="log-view" className="flex-1 flex flex-col max-w-7xl w-full mx-auto px-3.5 sm:px-8 py-6 sm:py-12">
            {selectedProduct ? (
              /* ============================================================== */
              /* LOG BLOG POST VIEW (스크롤하며 배치한 사진과 글을 읽는 블로그 본문) */
              /* ============================================================== */
              (() => {
                const postSubtitle =
                  selectedProduct.subtitle !== undefined
                    ? selectedProduct.subtitle
                    : selectedProduct.usage || selectedProduct.category || '';

                const postBlocks = buildFallbackBlocks(
                  'prod-fallback',
                  selectedProduct.blocks,
                  selectedProduct.images?.length
                    ? selectedProduct.images
                    : selectedProduct.image
                    ? [selectedProduct.image]
                    : [],
                  selectedProduct.detailDescription || selectedProduct.usage || ''
                );

                return (
                  <article
                    id="log-blog-post"
                    className="flex-1 flex flex-col max-w-3xl w-full mx-auto"
                  >
                    {/* Top Back & Admin Edit Navigation */}
                    <div className="mb-6 sm:mb-8 flex items-center justify-between gap-3">
                      <a
                        href={logHref}
                        onClick={(e) => handleSpaLinkClick(e, logHref)}
                        className="text-xs font-mono tracking-[0.18em] uppercase text-white/70 hover:text-black hover:bg-white border border-white/30 px-4 py-2 hover:border-white transition-colors min-h-[44px] flex items-center gap-2 whitespace-nowrap shrink-0"
                      >
                        <ArrowLeft size={13} />
                        <span>BACK TO LOG</span>
                      </a>

                      {isAdminLoggedIn && (
                        <button
                          type="button"
                          onClick={() => {
                            setAdminInitialTab('products');
                            setAdminInitialEditActivityId(null);
                            setAdminInitialEditProductId(selectedProduct.id);
                            setIsAdminConsoleOpen(true);
                          }}
                          className="text-xs font-mono tracking-[0.16em] uppercase text-white/75 hover:text-black hover:bg-white border border-white/30 px-3.5 py-2 hover:border-white transition-colors min-h-[44px] flex items-center gap-1.5 whitespace-nowrap shrink-0"
                        >
                          <Edit2 size={13} />
                          <span>EDIT POST</span>
                        </button>
                      )}
                    </div>

                    {/* Blog Post Header: 제목 (Title) & 작성 날짜 (Date) */}
                    <header className="border-b border-white/25 pb-6 sm:pb-8 mb-8 sm:mb-10 space-y-2.5 sm:space-y-3">
                      <h1 className="text-2xl sm:text-4xl font-syne font-bold tracking-[-0.02em] text-white leading-snug break-keep">
                        {selectedProduct.name}
                      </h1>
                      {postSubtitle && (
                        <time className="block text-xs sm:text-sm font-mono tracking-[0.16em] uppercase text-white/60 tabular-nums">
                          {postSubtitle}
                        </time>
                      )}
                    </header>

                    {/* Blog Post Body */}
                    <BlogPostBlocks blocks={postBlocks} titlePrefix={selectedProduct.name} />

                    {/* Bottom Back Button */}
                    <div className="mt-12 sm:mt-16 pt-8 border-t border-white/20">
                      <a
                        href={logHref}
                        onClick={(e) => handleSpaLinkClick(e, logHref)}
                        className="w-full sm:w-auto sm:inline-flex px-6 py-3.5 border border-white/40 hover:border-white hover:bg-white hover:text-black text-white font-mono text-xs font-bold tracking-[0.18em] uppercase transition-colors flex items-center justify-center gap-2 min-h-[44px]"
                      >
                        <ArrowLeft size={13} />
                        <span>BACK TO LOG</span>
                      </a>
                    </div>
                  </article>
                );
              })()
            ) : (
              /* ============================================================== */
              /* LOG BLOG PREVIEW LIST (대표사진 + 제목 + 날짜 미리보기 카드)       */
              /* ============================================================== */
              <>
                {/* View Header */}
                <div className="border-b border-white/20 pb-4 mb-6 sm:mb-8 flex items-end justify-between gap-4">
                  <h2 className="text-2xl sm:text-4xl font-syne font-bold uppercase tracking-tight text-white">
                    LOG
                  </h2>
                </div>

                {/* 2-Column Blog Preview Grid: 대표사진 + 제목 + 날짜 */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8 lg:gap-12">
                  {PRODUCTS_DATA.map((prod) => {
                    const previewSubtitle =
                      prod.subtitle !== undefined
                        ? prod.subtitle
                        : prod.usage || prod.category || '';
                    const prodHref = buildAppPath('log', {
                      locale,
                      slug: getProductSlug(prod),
                      baseUrl: APP_BASE_URL,
                    });
                    return (
                      <article
                        key={prod.id}
                        id={`product-card-${prod.id}`}
                        className="border border-white/20 hover:border-white bg-black flex flex-col transition-all duration-300 group"
                      >
                        <a
                          href={prodHref}
                          onClick={(e) => handleSpaLinkClick(e, prodHref)}
                          className="flex flex-col flex-1 focus:outline-none"
                        >
                          {/* 대표사진 (Cover Photo on Top) */}
                          <div className="relative w-full aspect-[4/3] bg-zinc-900 overflow-hidden border-b border-white/20">
                            <img
                              src={resolveAssetUrl(prod.image)}
                              alt={prod.name}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                            />
                          </div>

                          {/* 제목 (Title) & 날짜 (Date) */}
                          <div className="p-4 sm:p-6 flex-1 flex flex-col justify-between space-y-4">
                            <div className="space-y-1.5 sm:space-y-2">
                              <h3 className="text-xl sm:text-2xl font-syne font-bold tracking-[-0.02em] leading-snug text-white group-hover:text-white/90 break-keep">
                                {prod.name}
                              </h3>
                              {previewSubtitle && (
                                <time className="block text-xs font-mono tracking-[0.16em] uppercase text-white/55 tabular-nums">
                                  {previewSubtitle}
                                </time>
                              )}
                            </div>

                            <div className="pt-3 sm:pt-4 border-t border-white/10 flex items-center justify-between font-mono text-xs tracking-[0.18em] uppercase text-white/70 group-hover:text-white">
                              <span>READ POST</span>
                              <ArrowRight
                                size={15}
                                className="group-hover:translate-x-1 transition-transform"
                              />
                            </div>
                          </div>
                        </a>
                      </article>
                    );
                  })}
                </div>
              </>
            )}

            {/* View Sub-footer */}
            <SubViewFooter
              isAdminLoggedIn={isAdminLoggedIn}
              onAdminClick={() => {
                if (isAdminLoggedIn) {
                  setIsAdminConsoleOpen(true);
                } else {
                  setIsAdminLoginOpen(true);
                }
              }}
            />
          </div>
        )}

        {/* ==================================================================== */}
        {/* VIEW: JOIN (모집 안내 및 참가 신청서 페이지)                         */}
        {/* ==================================================================== */}
        {currentView === 'join' && (
          <div id="join-view" className="flex-1 flex flex-col max-w-4xl w-full mx-auto px-3.5 sm:px-8 py-6 sm:py-12">
            {/* View Header */}
            <div className="border-b border-white/20 pb-4 mb-6 sm:mb-8 flex items-end justify-between gap-4">
              <h2 className="text-2xl sm:text-4xl font-syne font-bold uppercase tracking-tight text-white">
                JOIN
              </h2>
            </div>

            {/* Multi-Session Selector Tab Bar: 2개 이상 세션이 활성화된 경우에만 표시하여 중복 제거 */}
            {activeJoinSessions.length > 1 && (
              <div className="mb-6 sm:mb-8">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-mono tracking-[0.15em] text-white/50 uppercase">
                    SELECT SESSION ({activeJoinSessions.length})
                  </span>
                </div>
                <div
                  role="tablist"
                  aria-label="Active Sessions"
                  className="flex flex-col sm:flex-row sm:overflow-x-auto no-scrollbar gap-2.5"
                >
                  {activeJoinSessions.map((session, idx) => {
                    const isSelected = session.id === currentJoinSession.id;
                    const sessionHref = buildAppPath('join', {
                      locale,
                      slug: session.id,
                      baseUrl: APP_BASE_URL,
                    });
                    return (
                      <a
                        key={session.id}
                        role="tab"
                        aria-selected={isSelected}
                        href={sessionHref}
                        onClick={(e) => handleSpaLinkClick(e, sessionHref)}
                        className={`text-left border p-3.5 sm:p-4 transition-all flex flex-col justify-between gap-1.5 sm:min-w-[240px] sm:flex-1 ${
                          isSelected
                            ? 'bg-white text-black border-white'
                            : 'bg-black text-white border-white/25 hover:border-white/70 hover:bg-white/[0.03]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 w-full">
                          <span
                            className={`text-[10px] font-mono tracking-[0.18em] uppercase tabular-nums ${
                              isSelected ? 'text-black/65 font-bold' : 'text-white/50'
                            }`}
                          >
                            {session.tag || `SESSION ${String(idx + 1).padStart(2, '0')}`}
                          </span>
                          <span
                            className={`text-[9px] font-mono tracking-[0.18em] px-1.5 py-0.5 uppercase font-bold shrink-0 ${
                              isSelected
                                ? 'bg-black text-white'
                                : 'border border-white/25 text-white/60'
                            }`}
                          >
                            {isSelected ? 'SELECTED' : 'OPEN'}
                          </span>
                        </div>
                        <div
                          className={`text-sm sm:text-base font-syne font-bold uppercase tracking-tight leading-snug break-keep ${
                            isSelected ? 'text-black' : 'text-white'
                          }`}
                        >
                          {session.title}
                        </div>
                      </a>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Content: 현재 선택된 모집 세션 안내 */}
            <div className="border border-white/20 bg-white/[0.03] p-4 sm:p-6 mb-6 sm:mb-8 space-y-4">
              <div>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[10px] font-mono tracking-[0.22em] text-white/50 uppercase block">
                    {currentJoinSession.tag || 'UPCOMING SESSION'}
                  </span>
                  {activeJoinSessions.length > 1 && (
                    <span className="text-[10px] font-mono tracking-[0.2em] text-white/40 uppercase tabular-nums">
                      SESSION {String(activeJoinSessions.findIndex((s) => s.id === currentJoinSession.id) + 1).padStart(2, '0')} / {String(activeJoinSessions.length).padStart(2, '0')}
                    </span>
                  )}
                </div>
                <h3 className="text-xl sm:text-3xl font-syne font-bold uppercase tracking-tight text-white mt-1.5 leading-snug break-keep">
                  {currentJoinSession.title}
                </h3>
                <p className="text-xs sm:text-sm font-mono tracking-[0.08em] text-white/85 mt-1 break-keep">
                  {currentJoinSession.sub}
                </p>
                <p className="mt-2.5 text-xs font-mono tracking-[0.06em] text-white/60 leading-relaxed break-keep">
                  {currentJoinSession.description}
                </p>
              </div>

              {/* Course Photo (가로 4:3 비율 코스 사진 · 사진 위 불필요한 텍스트 오버레이 제거) */}
              <div className="relative w-full aspect-[4/3] max-h-[440px] bg-zinc-900 border border-white/20 overflow-hidden">
                <img
                  src={resolveAssetUrl(currentJoinSession.coursePhoto)}
                  alt={currentJoinSession.title}
                  className="w-full h-full object-cover"
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                />
              </div>
            </div>

            {/* Application Form */}
            {formSubmitted ? (
              <div
                id="submission-success-card"
                className="border border-white bg-black p-6 sm:p-8 text-center space-y-6"
              >
                <div className="w-12 h-12 border border-white mx-auto flex items-center justify-center">
                  <Check size={24} className="text-white" />
                </div>
                <div className="space-y-2">
                  <h4 className="text-lg sm:text-xl font-syne font-bold uppercase tracking-tight text-white">
                    APPLICATION SUBMITTED
                  </h4>
                  <p className="text-xs font-mono tracking-[0.1em] text-white/80 max-w-md mx-auto leading-relaxed break-keep">
                    {formName} 님의 [{currentJoinSession.title}] 참가 신청서가 접수되었습니다. 기재하신 연락처({formPhone})로 세부 일정 안내가 발송됩니다.
                  </p>
                </div>
                <div className="pt-4 flex flex-col sm:flex-row justify-center gap-3 sm:gap-4">
                  <button
                    onClick={resetForm}
                    className="border border-white/40 px-6 py-3 font-mono text-xs tracking-[0.2em] uppercase hover:bg-white hover:text-black transition-colors"
                  >
                    SUBMIT ANOTHER APPLICATION
                  </button>
                  <a
                    href={activitiesHref}
                    onClick={(e) => handleSpaLinkClick(e, activitiesHref)}
                    className="bg-white text-black px-6 py-3 font-mono text-xs font-bold tracking-[0.2em] uppercase hover:bg-white/90 transition-colors inline-flex items-center justify-center"
                  >
                    CHECK ACTIVITIES
                  </a>
                </div>
              </div>
            ) : (
              <form
                name="apply"
                action="https://formspree.io/f/xzezejbr"
                method="POST"
                onSubmit={handleFormSubmit}
                className="border border-white/20 p-4 sm:p-8 space-y-5 sm:space-y-6 bg-black"
              >
                {/* Form Header (단순화: APPLICATION 타이틀만 표시, 하단 설명 제거) */}
                <div className="border-b border-white/20 pb-3 sm:pb-4 flex items-center justify-between gap-2">
                  <h3 className="text-lg sm:text-2xl font-syne font-bold uppercase tracking-tight text-white">
                    APPLICATION
                  </h3>
                  <span className="text-[10px] font-mono tracking-[0.2em] text-white/45 uppercase">
                    * REQUIRED
                  </span>
                </div>

                {formError && (
                  <div className="border border-white bg-white/10 px-4 py-2.5 text-xs font-mono tracking-[0.15em] text-white uppercase">
                    ※ {formError}
                  </div>
                )}

                {/* 선택된 신청 세션 표시 (간결 1줄 확인 배너) */}
                <div className="border border-white/25 bg-white/[0.04] px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[10px] font-mono tracking-[0.2em] text-white/50 uppercase">
                    SELECTED SESSION
                  </span>
                  <span className="text-xs sm:text-sm font-syne font-bold uppercase tracking-tight text-white break-keep">
                    {currentJoinSession.title}
                  </span>
                  <input
                    type="hidden"
                    name="sessions"
                    value={TARGET_EXPEDITION_SESSION}
                  />
                  <input
                    type="hidden"
                    name="targetExpedition"
                    value={currentJoinSession.title}
                  />
                </div>

                {/* 이름 (Input Text, 필수) */}
                <div className="space-y-1.5">
                  <label htmlFor={nameInputId} className="block">
                    <span className="block text-xs font-mono font-bold tracking-[0.2em] uppercase text-white">
                      NAME <span className="text-white">*</span>
                    </span>
                    <span className="block text-[11px] font-mono tracking-[0.1em] text-white/50">
                      이름
                    </span>
                  </label>
                  <input
                    id={nameInputId}
                    type="text"
                    name="name"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="홍길동"
                    className="w-full bg-black border border-white/30 focus:border-white px-3.5 sm:px-4 py-3 text-sm font-mono text-white placeholder-white/30 focus:outline-none transition-colors min-h-[44px]"
                  />
                </div>

                {/* 연락처 (Input Tel, 필수) */}
                <div className="space-y-1.5">
                  <label htmlFor={phoneInputId} className="block">
                    <span className="block text-xs font-mono font-bold tracking-[0.2em] uppercase text-white">
                      PHONE <span className="text-white">*</span>
                    </span>
                    <span className="block text-[11px] font-mono tracking-[0.1em] text-white/50">
                      연락처
                    </span>
                  </label>
                  <input
                    id={phoneInputId}
                    type="tel"
                    name="phone"
                    required
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="010-0000-0000"
                    className="w-full bg-black border border-white/30 focus:border-white px-3.5 sm:px-4 py-3 text-sm font-mono text-white placeholder-white/30 focus:outline-none transition-colors min-h-[44px]"
                  />
                </div>

                {/* 인스타그램 계정 (Input Text, 선택) */}
                <div className="space-y-1.5">
                  <label htmlFor={instagramInputId} className="block">
                    <span className="block text-xs font-mono font-bold tracking-[0.2em] uppercase text-white">
                      INSTAGRAM
                    </span>
                    <span className="block text-[11px] font-mono tracking-[0.1em] text-white/50">
                      인스타그램 계정 (선택)
                    </span>
                  </label>
                  <input
                    id={instagramInputId}
                    type="text"
                    name="instagram"
                    value={formInstagram}
                    onChange={(e) => setFormInstagram(e.target.value)}
                    placeholder="@your_account"
                    className="w-full bg-black border border-white/30 focus:border-white px-3.5 sm:px-4 py-3 text-sm font-mono text-white placeholder-white/30 focus:outline-none transition-colors min-h-[44px]"
                  />
                </div>

                {/* 장비 및 건강 특이사항 (Textarea, 선택) */}
                <div className="space-y-1.5">
                  <label htmlFor="gear-notes-input" className="block">
                    <span className="block text-xs font-mono font-bold tracking-[0.2em] uppercase text-white">
                      NOTES
                    </span>
                    <span className="block text-[11px] font-mono tracking-[0.1em] text-white/50">
                      장비 보유 여부 및 특이사항 (선택)
                    </span>
                  </label>
                  <textarea
                    id="gear-notes-input"
                    rows={2}
                    value={formGearNote}
                    onChange={(e) => setFormGearNote(e.target.value)}
                    placeholder="장비 보유 여부 및 특이사항 등"
                    className="w-full bg-black border border-white/30 focus:border-white px-3.5 sm:px-4 py-2.5 text-xs font-mono text-white placeholder-white/30 focus:outline-none transition-colors resize-none"
                  />
                </div>

                {/* 제출 버튼 */}
                <div className="pt-3 sm:pt-4">
                  <button
                    type="submit"
                    id="submit-application-btn"
                    disabled={isSubmitting}
                    className="w-full py-3.5 sm:py-4 bg-white text-black font-mono text-xs sm:text-sm font-bold tracking-[0.2em] sm:tracking-[0.25em] uppercase hover:bg-white/90 disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.99] transition-all flex items-center justify-center gap-3 border border-white min-h-[46px]"
                  >
                    {isSubmitting ? (
                      <span className="animate-pulse">SUBMITTING...</span>
                    ) : (
                      <>
                        <span>SUBMIT APPLICATION</span>
                        <ArrowRight size={15} />
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}

            {/* View Sub-footer */}
            <SubViewFooter
              isAdminLoggedIn={isAdminLoggedIn}
              onAdminClick={() => {
                if (isAdminLoggedIn) {
                  setIsAdminConsoleOpen(true);
                } else {
                  setIsAdminLoginOpen(true);
                }
              }}
            />
          </div>
        )}
      </main>

      {/* ==================================================================== */}
      {/* ADMIN AUTHENTICATION MODAL */}
      {/* ==================================================================== */}
      <AdminLoginModal
        isOpen={isAdminLoginOpen}
        onClose={handleCloseAdminLogin}
        onLoginSuccess={handleAdminLoginSuccess}
      />

      {/* ==================================================================== */}
      {/* ADMIN MANAGEMENT CONSOLE MODAL */}
      {/* ==================================================================== */}
      <AdminConsoleModal
        isOpen={isAdminConsoleOpen}
        onClose={handleCloseAdminConsole}
        onLogout={handleAdminLogout}
        initialData={appData}
        adminToken={adminToken}
        initialTab={adminInitialTab}
        initialEditActivityId={adminInitialEditActivityId}
        initialEditProductId={adminInitialEditProductId}
        onSaveData={handleSaveAppData}
      />
    </div>
  );
}
