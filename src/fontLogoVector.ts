import type { Font, Path } from 'opentype.js';

export type FontLogoLayout = 'banner' | 'compact' | 'centered';
export type FontLogoTheme =
  | 'transparent-white'
  | 'transparent-black'
  | 'solid-black'
  | 'solid-white';

export interface FontLogoOptions {
  mainText: string;
  subText: string;
  showTrademark: boolean;
  layout: FontLogoLayout;
  theme: FontLogoTheme;
  letterSpacing?: number; // em offset around -0.025 (tracking-tight)
  lineGapRatio?: number; // gap below mainText relative to main cap height
  subScaleRatio?: number; // for banner/centered layout
  squareAspect?: boolean; // force 1:1 bounding artboard (e.g. Instagram avatar)
  paddingRatio?: number;
}

export interface FontSet {
  syneExtraBold: Font;
  syneBold: Font;
  spaceGroteskBold: Font;
}

export interface GeneratedFontLogo {
  svg: string;
  width: number;
  height: number;
  foreground: string;
  background: string | null;
  paths: string[];
}

export function getThemeColors(theme: FontLogoTheme): {
  foreground: string;
  background: string | null;
} {
  switch (theme) {
    case 'transparent-white':
      return { foreground: '#FFFFFF', background: null };
    case 'transparent-black':
      return { foreground: '#000000', background: null };
    case 'solid-black':
      return { foreground: '#FFFFFF', background: '#000000' };
    case 'solid-white':
      return { foreground: '#000000', background: '#FFFFFF' };
  }
}

function measurePathBox(path: Path) {
  const box = path.getBoundingBox();
  const width = Math.max(0, box.x2 - box.x1);
  const height = Math.max(0, box.y2 - box.y1);
  return { ...box, width, height };
}

function getAlignedPath(
  font: Font,
  text: string,
  fontSize: number,
  targetLeftX: number,
  baselineY: number,
  letterSpacing: number
): { path: Path; box: ReturnType<typeof measurePathBox> } {
  const raw = font.getPath(text, 0, baselineY, fontSize, {
    kerning: true,
    letterSpacing,
  });
  const rawBox = measurePathBox(raw);
  const shiftX = targetLeftX - rawBox.x1;
  const aligned = font.getPath(text, shiftX, baselineY, fontSize, {
    kerning: true,
    letterSpacing,
  });
  return { path: aligned, box: measurePathBox(aligned) };
}

export function generateFontLogoSvg(
  fonts: FontSet,
  opts: FontLogoOptions
): GeneratedFontLogo {
  const mainText = (opts.mainText || 'NAGA').trim() || 'NAGA';
  const subText = opts.subText.trim();
  const letterSpacing = opts.letterSpacing ?? -0.025;
  const lineGapRatio = opts.lineGapRatio ?? 0.34;
  const { foreground, background } = getThemeColors(opts.theme);

  const mainFontSize = 200;
  const renderMain = getAlignedPath(
    fonts.syneExtraBold,
    mainText,
    mainFontSize,
    0,
    200,
    letterSpacing
  );

  // Build ™ mark aligned optically with top-right of main wordmark
  let tmPath: Path | null = null;
  let tmBox: ReturnType<typeof measurePathBox> | null = null;
  if (opts.showTrademark) {
    const tmSize = Math.round(mainFontSize * 0.42);
    const tmProbe = fonts.spaceGroteskBold.getPath('™', 0, 0, tmSize, {
      kerning: true,
    });
    const probeBox = measurePathBox(tmProbe);
    const tmGap = Math.round(mainFontSize * 0.055);
    const tmLeft = renderMain.box.x2 + tmGap;
    const tmShiftX = tmLeft - probeBox.x1;
    // Align top of ™ slightly above cap-height top of main wordmark (clean editorial superscript)
    const tmShiftY = renderMain.box.y1 - probeBox.y1 - mainFontSize * 0.015;
    tmPath = fonts.spaceGroteskBold.getPath('™', tmShiftX, tmShiftY, tmSize, {
      kerning: true,
    });
    tmBox = measurePathBox(tmPath);
  }

  const line1X1 = renderMain.box.x1;
  const line1X2 = tmBox ? Math.max(renderMain.box.x2, tmBox.x2) : renderMain.box.x2;
  const line1Width = line1X2 - line1X1;
  const line1Height = renderMain.box.height;

  // Build subline ("National Alpine Guard Association.")
  let subPath: Path | null = null;
  let subBox: ReturnType<typeof measurePathBox> | null = null;

  if (subText) {
    let subFontSize: number;
    if (opts.layout === 'compact') {
      // Fit subText width cleanly to match main wordmark width (or NAGA™ width)
      const targetWidth = opts.showTrademark
        ? renderMain.box.width + (line1Width - renderMain.box.width) * 0.5
        : renderMain.box.width;
      const unitProbe = fonts.syneBold.getPath(subText, 0, 0, 100, {
        kerning: true,
        letterSpacing,
      });
      const unitWidth = Math.max(1, measurePathBox(unitProbe).width);
      subFontSize = Math.max(18, Math.min(140, (targetWidth / unitWidth) * 100));
    } else {
      const ratio = opts.subScaleRatio ?? (opts.layout === 'centered' ? 0.36 : 0.48);
      subFontSize = Math.round(mainFontSize * ratio);
    }

    const probeSub = fonts.syneBold.getPath(subText, 0, 0, subFontSize, {
      kerning: true,
      letterSpacing,
    });
    const probeSubBox = measurePathBox(probeSub);
    const desiredSubTop = renderMain.box.y2 + line1Height * lineGapRatio;
    const subBaselineY = desiredSubTop - probeSubBox.y1;

    let subLeftX = 0;
    if (opts.layout === 'centered') {
      const line1Center = (line1X1 + line1X2) / 2;
      subLeftX = line1Center - probeSubBox.width / 2;
    } else {
      subLeftX = line1X1;
    }

    const alignedSub = getAlignedPath(
      fonts.syneBold,
      subText,
      subFontSize,
      subLeftX,
      subBaselineY,
      letterSpacing
    );
    subPath = alignedSub.path;
    subBox = alignedSub.box;
  }

  // Compute overall union bounding box of all glyphs
  const boxes = [renderMain.box];
  if (tmBox) boxes.push(tmBox);
  if (subBox) boxes.push(subBox);

  const minX = Math.min(...boxes.map((b) => b.x1));
  const minY = Math.min(...boxes.map((b) => b.y1));
  const maxX = Math.max(...boxes.map((b) => b.x2));
  const maxY = Math.max(...boxes.map((b) => b.y2));

  const contentW = Math.max(1, maxX - minX);
  const contentH = Math.max(1, maxY - minY);

  const padRatio = opts.paddingRatio ?? (opts.squareAspect ? 0.16 : 0.12);
  let artW: number;
  let artH: number;
  let offsetX: number;
  let offsetY: number;

  if (opts.squareAspect) {
    const maxDim = Math.max(contentW, contentH);
    const side = Math.ceil(maxDim / (1 - padRatio * 2));
    artW = side;
    artH = side;
    offsetX = (side - contentW) / 2 - minX;
    offsetY = (side - contentH) / 2 - minY;
  } else {
    const padX = Math.round(Math.max(contentH * 0.35, contentW * (padRatio * 0.45)));
    const padY = Math.round(contentH * 0.32);
    artW = Math.ceil(contentW + padX * 2);
    artH = Math.ceil(contentH + padY * 2);
    offsetX = padX - minX;
    offsetY = padY - minY;
  }

  // Re-generate final translated paths cleanly with zero transform wrapper
  const finalPaths: string[] = [];

  const mainFinal = fonts.syneExtraBold.getPath(
    mainText,
    offsetX + (0 - (fonts.syneExtraBold.getPath(mainText, 0, 200, mainFontSize, { kerning: true, letterSpacing }).getBoundingBox().x1)),
    200 + offsetY,
    mainFontSize,
    { kerning: true, letterSpacing }
  );
  finalPaths.push(mainFinal.toPathData(2));

  if (opts.showTrademark && tmPath) {
    const tmSize = Math.round(mainFontSize * 0.42);
    const tmProbe = fonts.spaceGroteskBold.getPath('™', 0, 0, tmSize, { kerning: true });
    const probeBox = measurePathBox(tmProbe);
    const tmGap = Math.round(mainFontSize * 0.055);
    const tmLeft = renderMain.box.x2 + tmGap;
    const tmShiftX = offsetX + tmLeft - probeBox.x1;
    const tmShiftY = offsetY + renderMain.box.y1 - probeBox.y1 - mainFontSize * 0.015;
    const tmFinal = fonts.spaceGroteskBold.getPath('™', tmShiftX, tmShiftY, tmSize, {
      kerning: true,
    });
    finalPaths.push(tmFinal.toPathData(2));
  }

  if (subText && subPath && subBox) {
    let subFontSize: number;
    if (opts.layout === 'compact') {
      const targetWidth = opts.showTrademark
        ? renderMain.box.width + (line1Width - renderMain.box.width) * 0.5
        : renderMain.box.width;
      const unitProbe = fonts.syneBold.getPath(subText, 0, 0, 100, {
        kerning: true,
        letterSpacing,
      });
      const unitWidth = Math.max(1, measurePathBox(unitProbe).width);
      subFontSize = Math.max(18, Math.min(140, (targetWidth / unitWidth) * 100));
    } else {
      const ratio = opts.subScaleRatio ?? (opts.layout === 'centered' ? 0.36 : 0.48);
      subFontSize = Math.round(mainFontSize * ratio);
    }

    const probeSub = fonts.syneBold.getPath(subText, 0, 0, subFontSize, {
      kerning: true,
      letterSpacing,
    });
    const probeSubBox = measurePathBox(probeSub);
    const desiredSubTop = renderMain.box.y2 + line1Height * lineGapRatio;
    const subBaselineY = desiredSubTop - probeSubBox.y1;

    let subLeftX = line1X1;
    if (opts.layout === 'centered') {
      const line1Center = (line1X1 + line1X2) / 2;
      subLeftX = line1Center - probeSubBox.width / 2;
    }

    const subFinal = fonts.syneBold.getPath(
      subText,
      offsetX + (subLeftX - probeSubBox.x1),
      offsetY + subBaselineY,
      subFontSize,
      { kerning: true, letterSpacing }
    );
    finalPaths.push(subFinal.toPathData(2));
  }

  const bgRect = background
    ? `  <rect width="${artW}" height="${artH}" fill="${background}"/>\n`
    : '';
  const pathElements = finalPaths
    .map((d) => `  <path d="${d}" fill="${foreground}"/>`)
    .join('\n');

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${artW} ${artH}" width="${artW}" height="${artH}" fill="none">`,
    `  <title>${escapeXml(mainText)}${opts.showTrademark ? '™' : ''} — ${escapeXml(subText)}</title>`,
    `${bgRect}${pathElements}`,
    `</svg>`,
  ].join('\n');

  return {
    svg,
    width: artW,
    height: artH,
    foreground,
    background,
    paths: finalPaths,
  };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
