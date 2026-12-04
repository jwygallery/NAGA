import React, { useEffect, useMemo, useState } from 'react';
import opentype from 'opentype.js';
import { ArrowLeft, Download, RotateCcw } from 'lucide-react';
import { resolveAssetUrl } from '../githubDirect';
import {
  FontLogoLayout,
  FontLogoTheme,
  FontSet,
  generateFontLogoSvg,
} from '../fontLogoVector';

interface FontLogoStudioProps {
  onBack: () => void;
}

const DEFAULT_MAIN_TEXT = 'NAGA';
const DEFAULT_SUB_TEXT = 'National Alpine Guard Association.';

const LAYOUT_OPTIONS: { id: FontLogoLayout; label: string; desc: string }[] = [
  {
    id: 'banner',
    label: 'MAIN BANNER',
    desc: '메인배너 원형 · 좌측 정렬',
  },
  {
    id: 'compact',
    label: 'COMPACT LOCKUP',
    desc: '상하 폭 맞춤 · 워드마크',
  },
  {
    id: 'centered',
    label: 'CENTERED',
    desc: '중앙 정렬 · 프로필/패치',
  },
];

const THEME_OPTIONS: { id: FontLogoTheme; label: string; swatchClass: string }[] = [
  {
    id: 'transparent-white',
    label: '투명 · 화이트',
    swatchClass: 'bg-zinc-900 text-white border-white/30',
  },
  {
    id: 'transparent-black',
    label: '투명 · 블랙',
    swatchClass: 'bg-zinc-100 text-black border-black/30',
  },
  {
    id: 'solid-black',
    label: '블랙 배경',
    swatchClass: 'bg-black text-white border-white/40',
  },
  {
    id: 'solid-white',
    label: '화이트 배경',
    swatchClass: 'bg-white text-black border-white',
  },
];

let cachedFontSetPromise: Promise<FontSet> | null = null;

async function loadBrandFonts(): Promise<FontSet> {
  if (!cachedFontSetPromise) {
    cachedFontSetPromise = (async () => {
      const fetchFont = async (path: string) => {
        const res = await fetch(resolveAssetUrl(path));
        if (!res.ok) {
          throw new Error(`폰트 파일을 불러오지 못했습니다: ${path}`);
        }
        const buf = await res.arrayBuffer();
        return opentype.parse(buf);
      };
      const [syneExtraBold, syneBold, spaceGroteskBold] = await Promise.all([
        fetchFont('/fonts/Syne-ExtraBold.ttf'),
        fetchFont('/fonts/Syne-Bold.ttf'),
        fetchFont('/fonts/SpaceGrotesk-Bold.ttf'),
      ]);
      return { syneExtraBold, syneBold, spaceGroteskBold };
    })();
  }
  return cachedFontSetPromise;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function FontLogoStudio({ onBack }: FontLogoStudioProps) {
  const [fonts, setFonts] = useState<FontSet | null>(null);
  const [fontError, setFontError] = useState<string | null>(null);

  const [mainText, setMainText] = useState(DEFAULT_MAIN_TEXT);
  const [subText, setSubText] = useState(DEFAULT_SUB_TEXT);
  const [showTrademark, setShowTrademark] = useState(true);
  const [layout, setLayout] = useState<FontLogoLayout>('banner');
  const [theme, setTheme] = useState<FontLogoTheme>('transparent-white');
  const [letterSpacing, setLetterSpacing] = useState<number>(-0.025);
  const [lineGapRatio, setLineGapRatio] = useState<number>(0.34);
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    loadBrandFonts()
      .then((loaded) => {
        if (active) setFonts(loaded);
      })
      .catch((err) => {
        if (active) {
          setFontError(
            err instanceof Error ? err.message : '폰트 로딩 중 오류가 발생했습니다.'
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const generatedWide = useMemo(() => {
    if (!fonts) return null;
    return generateFontLogoSvg(fonts, {
      mainText,
      subText,
      showTrademark,
      layout,
      theme,
      letterSpacing,
      lineGapRatio,
      squareAspect: false,
    });
  }, [fonts, mainText, subText, showTrademark, layout, theme, letterSpacing, lineGapRatio]);

  const handleReset = () => {
    setMainText(DEFAULT_MAIN_TEXT);
    setSubText(DEFAULT_SUB_TEXT);
    setShowTrademark(true);
    setLayout('banner');
    setTheme('transparent-white');
    setLetterSpacing(-0.025);
    setLineGapRatio(0.34);
    setExportStatus('메인배너 기본 설정으로 초기화되었습니다.');
  };

  const handleDownloadSvg = () => {
    if (!generatedWide) return;
    const blob = new Blob([generatedWide.svg], { type: 'image/svg+xml;charset=utf-8' });
    triggerDownload(blob, `naga-font-logo-${layout}-${theme}.svg`);
    setExportStatus('벡터 아웃라인 SVG 파일이 다운로드되었습니다 (일러스트레이터/피그마 호환).');
  };

  const handleDownloadPng = async (squareMode: boolean) => {
    if (!fonts) return;
    const targetLogo = squareMode
      ? generateFontLogoSvg(fonts, {
          mainText,
          subText,
          showTrademark,
          layout: layout === 'banner' ? 'centered' : layout,
          theme,
          letterSpacing,
          lineGapRatio,
          squareAspect: true,
          paddingRatio: 0.14,
        })
      : generatedWide;

    if (!targetLogo) return;

    try {
      const targetWidth = squareMode ? 2400 : 3200;
      const targetHeight = squareMode
        ? 2400
        : Math.max(200, Math.round((targetLogo.height / targetLogo.width) * targetWidth));

      const svgBlob = new Blob([targetLogo.svg], { type: 'image/svg+xml;charset=utf-8' });
      const svgUrl = URL.createObjectURL(svgBlob);

      await new Promise<void>((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            canvas.width = targetWidth;
            canvas.height = targetHeight;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              reject(new Error('Canvas context unavailable'));
              return;
            }
            ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
            canvas.toBlob((pngBlob) => {
              URL.revokeObjectURL(svgUrl);
              if (!pngBlob) {
                reject(new Error('PNG conversion failed'));
                return;
              }
              const suffix = squareMode ? 'square-2400px' : 'wide-3200px';
              triggerDownload(pngBlob, `naga-font-logo-${layout}-${theme}-${suffix}.png`);
              setExportStatus(
                squareMode
                  ? '1:1 정사각형 고해상도 PNG(2400×2400)가 다운로드되었습니다.'
                  : `고해상도 PNG(${targetWidth}×${targetHeight})가 다운로드되었습니다.`
              );
              resolve();
            }, 'image/png');
          } catch (err) {
            URL.revokeObjectURL(svgUrl);
            reject(err);
          }
        };
        img.onerror = () => {
          URL.revokeObjectURL(svgUrl);
          reject(new Error('SVG 이미지 렌더링에 실패했습니다.'));
        };
        img.src = svgUrl;
      });
    } catch {
      setExportStatus('PNG 변환 중 오류가 발생했습니다. SVG 다운로드를 이용해 주세요.');
    }
  };

  const isLightPreviewBg =
    theme === 'transparent-black' || theme === 'solid-white';

  return (
    <div
      id="logo-studio-view"
      className="flex-1 flex flex-col max-w-6xl w-full mx-auto px-3.5 sm:px-8 py-6 sm:py-12"
    >
      {/* Top Header */}
      <div className="border-b border-white/20 pb-4 mb-6 sm:mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-4xl font-syne font-bold uppercase tracking-tight text-white">
            BRAND FONT LOGO
          </h2>
          <p className="text-xs font-mono tracking-[0.12em] text-white/55 mt-1.5 break-keep">
            메인배너 시그니처 폰트(Syne ExtraBold · Bold) 기반 벡터 아웃라인 로고 생성 및 다운로드
          </p>
        </div>
        <button
          type="button"
          onClick={onBack}
          className="text-xs font-mono tracking-[0.18em] uppercase text-white/65 hover:text-white border border-white/25 px-3.5 py-2 self-start sm:self-auto hover:border-white transition-colors min-h-[44px] flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <ArrowLeft size={13} />
          <span>BACK TO HOME</span>
        </button>
      </div>

      {/* Preview Canvas Stage */}
      <section className="border border-white/25 mb-6 sm:mb-8">
        <div
          className={`relative min-h-[240px] sm:min-h-[340px] w-full flex items-center justify-center p-6 sm:p-12 overflow-hidden ${
            theme === 'solid-black'
              ? 'bg-black'
              : theme === 'solid-white'
              ? 'bg-white'
              : isLightPreviewBg
              ? 'bg-zinc-200'
              : 'bg-zinc-950'
          }`}
          style={
            theme.startsWith('transparent-')
              ? {
                  backgroundImage: isLightPreviewBg
                    ? 'linear-gradient(45deg, #e4e4e7 25%, transparent 25%), linear-gradient(-45deg, #e4e4e7 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e4e4e7 75%), linear-gradient(-45deg, transparent 75%, #e4e4e7 75%)'
                    : 'linear-gradient(45deg, #141416 25%, transparent 25%), linear-gradient(-45deg, #141416 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #141416 75%), linear-gradient(-45deg, transparent 75%, #141416 75%)',
                  backgroundSize: '24px 24px',
                  backgroundPosition: '0 0, 0 12px, 12px -12px, -12px 0',
                }
              : undefined
          }
        >
          {fontError ? (
            <div className="text-xs font-mono text-red-400 text-center">{fontError}</div>
          ) : generatedWide ? (
            <svg
              viewBox={`0 0 ${generatedWide.width} ${generatedWide.height}`}
              className="w-full max-w-3xl h-auto max-h-[280px]"
              role="img"
              aria-label={`${mainText} ${subText}`}
            >
              {generatedWide.paths.map((d, idx) => (
                <path key={idx} d={d} fill={generatedWide.foreground} />
              ))}
            </svg>
          ) : (
            <div className="text-xs font-mono tracking-[0.2em] text-white/50 uppercase">
              LOADING SYNE VECTOR FONT...
            </div>
          )}

          <div
            className={`absolute bottom-2.5 right-3 text-[10px] font-mono tracking-[0.16em] uppercase tabular-nums ${
              isLightPreviewBg ? 'text-black/45' : 'text-white/40'
            }`}
          >
            {generatedWide ? `${generatedWide.width} × ${generatedWide.height} VECTOR` : ''}
          </div>
        </div>

        {/* Direct Export Action Strip */}
        <div className="border-t border-white/20 bg-black p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs font-mono text-white/60 tracking-[0.1em] break-keep">
            {exportStatus || 'SVG는 글꼴 파일이 없는 PC에서도 깨지지 않는 순수 패스(Outline)로 저장됩니다.'}
          </div>
          <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap shrink-0">
            <button
              type="button"
              disabled={!generatedWide}
              onClick={handleDownloadSvg}
              className="px-4 py-2.5 bg-white text-black hover:bg-white/90 disabled:opacity-40 font-mono text-xs font-bold tracking-[0.14em] uppercase transition-colors flex items-center gap-2 border border-white whitespace-nowrap min-h-[44px]"
            >
              <Download size={14} />
              <span>SVG 벡터 저장</span>
            </button>
            <button
              type="button"
              disabled={!generatedWide}
              onClick={() => handleDownloadPng(false)}
              className="px-4 py-2.5 bg-black text-white hover:bg-white hover:text-black disabled:opacity-40 font-mono text-xs font-bold tracking-[0.14em] uppercase transition-colors flex items-center gap-2 border border-white/40 hover:border-white whitespace-nowrap min-h-[44px]"
            >
              <Download size={14} />
              <span>PNG 고화질 (3200px)</span>
            </button>
            <button
              type="button"
              disabled={!generatedWide}
              onClick={() => handleDownloadPng(true)}
              className="px-4 py-2.5 bg-black text-white hover:bg-white hover:text-black disabled:opacity-40 font-mono text-xs tracking-[0.14em] uppercase transition-colors flex items-center gap-2 border border-white/30 hover:border-white whitespace-nowrap min-h-[44px]"
            >
              <Download size={14} />
              <span>1:1 프로필 PNG</span>
            </button>
          </div>
        </div>
      </section>

      {/* Customization Controls Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 font-mono text-xs">
        {/* Left: Presets & Theme */}
        <div className="lg:col-span-6 border border-white/20 bg-black p-4 sm:p-6 space-y-5">
          <div>
            <span className="block text-[11px] font-bold tracking-[0.18em] text-white/55 uppercase mb-2.5">
              1. LAYOUT PRESET (배열 형태)
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {LAYOUT_OPTIONS.map((opt) => {
                const active = layout === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLayout(opt.id)}
                    className={`p-3 border text-left transition-colors ${
                      active
                        ? 'bg-white text-black border-white'
                        : 'bg-black text-white border-white/25 hover:border-white/70'
                    }`}
                  >
                    <div className="font-bold tracking-[0.1em] text-[11px] uppercase">
                      {opt.label}
                    </div>
                    <div
                      className={`text-[10px] mt-1 font-sans ${
                        active ? 'text-black/75' : 'text-white/50'
                      }`}
                    >
                      {opt.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="block text-[11px] font-bold tracking-[0.18em] text-white/55 uppercase mb-2.5">
              2. COLOR & BACKGROUND (색상 / 투명도)
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {THEME_OPTIONS.map((opt) => {
                const active = theme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTheme(opt.id)}
                    className={`p-2.5 border text-center transition-colors ${
                      active
                        ? 'border-white ring-1 ring-white bg-white/10 text-white font-bold'
                        : 'border-white/25 text-white/70 hover:border-white/60 hover:text-white'
                    }`}
                  >
                    <div
                      className={`w-full h-6 border mb-1.5 flex items-center justify-center font-syne font-extrabold text-[11px] ${opt.swatchClass}`}
                    >
                      NAGA
                    </div>
                    <span className="text-[10px] font-sans block">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Text & Typography Tuning */}
        <div className="lg:col-span-6 border border-white/20 bg-black p-4 sm:p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-white/15 pb-2.5">
            <span className="text-[11px] font-bold tracking-[0.18em] text-white/55 uppercase">
              3. WORDMARK & SPACING (문구 및 자간)
            </span>
            <button
              type="button"
              onClick={handleReset}
              className="text-[10px] tracking-[0.14em] uppercase text-white/55 hover:text-white flex items-center gap-1"
            >
              <RotateCcw size={12} />
              <span>기본값</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-8">
              <label className="block text-[10px] text-white/55 mb-1 uppercase tracking-wider">
                상단 로고 텍스트 (Syne ExtraBold 800)
              </label>
              <input
                type="text"
                value={mainText}
                onChange={(e) => setMainText(e.target.value)}
                className="w-full bg-black border border-white/30 focus:border-white p-2.5 text-white font-syne font-extrabold text-sm"
              />
            </div>
            <div className="sm:col-span-4">
              <button
                type="button"
                onClick={() => setShowTrademark((prev) => !prev)}
                className={`w-full py-2.5 px-3 border font-mono text-xs tracking-[0.12em] uppercase transition-colors ${
                  showTrademark
                    ? 'bg-white text-black border-white font-bold'
                    : 'bg-black text-white/70 border-white/30 hover:border-white'
                }`}
              >
                ™ 마크: {showTrademark ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="text-[10px] text-white/55 uppercase tracking-wider">
                하단 풀네임 (Syne Bold 700)
              </label>
              <div className="flex items-center gap-2 text-[10px]">
                <button
                  type="button"
                  onClick={() => setSubText('National Alpine Guard Association.')}
                  className="text-white/55 hover:text-white underline underline-offset-2"
                >
                  기본형
                </button>
                <button
                  type="button"
                  onClick={() => setSubText('National Alpine Guard Association')}
                  className="text-white/55 hover:text-white underline underline-offset-2"
                >
                  마침표 제외
                </button>
                <button
                  type="button"
                  onClick={() => setSubText('NATIONAL ALPINE GUARD ASSOCIATION')}
                  className="text-white/55 hover:text-white underline underline-offset-2"
                >
                  전체 대문자
                </button>
              </div>
            </div>
            <input
              type="text"
              value={subText}
              onChange={(e) => setSubText(e.target.value)}
              className="w-full bg-black border border-white/30 focus:border-white p-2.5 text-white font-syne font-bold text-xs sm:text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div>
              <div className="flex items-center justify-between text-[10px] text-white/55 mb-1">
                <span>자간 (LETTER SPACING)</span>
                <span className="tabular-nums text-white/80">
                  {letterSpacing.toFixed(3)}em
                </span>
              </div>
              <input
                type="range"
                min={-0.06}
                max={0.05}
                step={0.005}
                value={letterSpacing}
                onChange={(e) => setLetterSpacing(parseFloat(e.target.value))}
                className="w-full accent-white cursor-pointer"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-[10px] text-white/55 mb-1">
                <span>상하 행간 (LINE GAP)</span>
                <span className="tabular-nums text-white/80">
                  {Math.round(lineGapRatio * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.14}
                max={0.7}
                step={0.02}
                value={lineGapRatio}
                onChange={(e) => setLineGapRatio(parseFloat(e.target.value))}
                className="w-full accent-white cursor-pointer"
              />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
