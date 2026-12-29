import React from 'react';
import { BlockAlign, BlockTextSize, RecoveryContentBlock } from '../types';
import { resolveAssetUrl } from '../githubDirect';

export function getSafeExternalHref(raw: string | undefined | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^(javascript:|vbscript:|data:)/i.test(trimmed)) return null;

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
  } catch {
    return null;
  }
  return null;
}

const INLINE_TOKEN_RE =
  /(\[([^\]\n]+)\]\(([^)\s]+)\)|\*\*([^*\n]+)\*\*|==([^=\n]+)==|__([^_\n]+)__|~~([^~\n]+)~~|\*([^*\n]+)\*)/g;

export function renderRichInlineLine(line: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let tokenIdx = 0;

  INLINE_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = INLINE_TOKEN_RE.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(line.slice(lastIndex, match.index));
    }

    const tokenKey = `${keyPrefix}-t-${tokenIdx++}`;

    if (match[2] !== undefined && match[3] !== undefined) {
      const safeHref = getSafeExternalHref(match[3]);
      if (safeHref) {
        nodes.push(
          <a
            key={tokenKey}
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-4 decoration-white/60 hover:decoration-white text-white transition-colors"
          >
            {match[2]}
          </a>
        );
      } else {
        nodes.push(match[2]);
      }
    } else if (match[4] !== undefined) {
      nodes.push(
        <strong key={tokenKey} className="font-bold text-white">
          {match[4]}
        </strong>
      );
    } else if (match[5] !== undefined) {
      nodes.push(
        <mark
          key={tokenKey}
          className="bg-white text-black px-1 py-0.5 font-medium rounded-none"
        >
          {match[5]}
        </mark>
      );
    } else if (match[6] !== undefined) {
      nodes.push(
        <span key={tokenKey} className="underline underline-offset-4 decoration-white/75">
          {match[6]}
        </span>
      );
    } else if (match[7] !== undefined) {
      nodes.push(
        <span key={tokenKey} className="line-through text-white/45">
          {match[7]}
        </span>
      );
    } else if (match[8] !== undefined) {
      nodes.push(
        <em key={tokenKey} className="italic text-white/95">
          {match[8]}
        </em>
      );
    }

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < line.length) {
    nodes.push(line.slice(lastIndex));
  }

  return nodes.length > 0 ? nodes : [line];
}

export function renderRichMultilineText(text: string, keyPrefix: string): React.ReactNode {
  const lines = text.split('\n');
  return lines.map((line, lineIdx) => (
    <React.Fragment key={`${keyPrefix}-l-${lineIdx}`}>
      {line.length > 0 ? renderRichInlineLine(line, `${keyPrefix}-l-${lineIdx}`) : '\u00A0'}
      {lineIdx < lines.length - 1 && <br />}
    </React.Fragment>
  ));
}

function getAlignClass(align?: BlockAlign): string {
  if (align === 'center') return 'text-center';
  if (align === 'right') return 'text-right';
  return 'text-left';
}

function getTextSizeClass(size?: BlockTextSize): string {
  if (size === 'sm') return 'text-xs sm:text-sm leading-relaxed';
  if (size === 'lg') return 'text-base sm:text-lg leading-relaxed sm:leading-loose';
  if (size === 'xl') return 'text-lg sm:text-xl leading-relaxed';
  return 'text-sm sm:text-base leading-relaxed sm:leading-loose';
}

export interface BlogPostBlocksProps {
  blocks: RecoveryContentBlock[];
  titlePrefix: string;
}

export function BlogPostBlocks({ blocks, titlePrefix }: BlogPostBlocksProps) {
  return (
    <div className="space-y-6 sm:space-y-8">
      {blocks.map((block, idx) => {
        const key = block.id || `block-${idx}`;
        const alignClass = getAlignClass(block.align);

        if (block.type === 'divider') {
          if (block.dividerStyle === 'short') {
            return (
              <div key={key} className="py-3 sm:py-4 flex justify-center" aria-hidden="true">
                <span className="w-16 h-px bg-white/45 block" />
              </div>
            );
          }
          if (block.dividerStyle === 'dots') {
            return (
              <div
                key={key}
                className="py-3 sm:py-4 flex items-center justify-center gap-3 text-white/45 font-mono text-sm select-none"
                aria-hidden="true"
              >
                <span>·</span>
                <span>·</span>
                <span>·</span>
              </div>
            );
          }
          return (
            <hr
              key={key}
              className="border-0 border-t border-white/20 my-3 sm:my-4"
            />
          );
        }

        if (block.type === 'heading') {
          if (!block.content?.trim()) return null;
          const level = block.headingLevel || 2;
          const headingSizeClass =
            level === 1
              ? 'text-2xl sm:text-3xl font-syne font-bold tracking-[-0.02em]'
              : level === 3
              ? 'text-base sm:text-lg font-syne font-semibold tracking-[-0.01em] text-white/95'
              : 'text-xl sm:text-2xl font-syne font-bold tracking-[-0.015em]';

          return (
            <h2
              key={key}
              className={`${headingSizeClass} ${alignClass} text-white pt-3 sm:pt-5 first:pt-0 leading-snug break-keep whitespace-pre-line`}
            >
              {renderRichMultilineText(block.content, key)}
            </h2>
          );
        }

        if (block.type === 'quote') {
          if (!block.content?.trim()) return null;
          const quoteStyle = block.quoteStyle || 'bar';

          if (quoteStyle === 'centered') {
            return (
              <blockquote
                key={key}
                className="py-5 sm:py-7 px-4 sm:px-8 text-center space-y-3"
              >
                <span
                  aria-hidden="true"
                  className="block font-syne text-3xl sm:text-4xl leading-none text-white/30 select-none"
                >
                  “
                </span>
                <p className="text-base sm:text-xl font-sans font-medium text-white leading-relaxed break-keep">
                  {renderRichMultilineText(block.content, key)}
                </p>
                {block.caption?.trim() && (
                  <footer className="text-xs font-mono tracking-[0.16em] text-white/50 uppercase pt-1">
                    — {block.caption}
                  </footer>
                )}
              </blockquote>
            );
          }

          if (quoteStyle === 'card') {
            return (
              <blockquote
                key={key}
                className={`border border-white/25 bg-white/[0.03] px-5 sm:px-7 py-5 sm:py-6 space-y-2.5 ${alignClass}`}
              >
                <p className="text-sm sm:text-base font-sans text-white/95 leading-relaxed sm:leading-loose break-keep">
                  {renderRichMultilineText(block.content, key)}
                </p>
                {block.caption?.trim() && (
                  <footer className="text-xs font-mono tracking-[0.14em] text-white/50">
                    — {block.caption}
                  </footer>
                )}
              </blockquote>
            );
          }

          return (
            <blockquote
              key={key}
              className={`border-t border-b border-white/25 py-5 sm:py-6 px-2 sm:px-4 space-y-2.5 ${alignClass}`}
            >
              <p className="text-base sm:text-lg font-sans font-medium text-white/95 leading-relaxed break-keep">
                {renderRichMultilineText(block.content, key)}
              </p>
              {block.caption?.trim() && (
                <footer className="text-xs font-mono tracking-[0.14em] text-white/50">
                  — {block.caption}
                </footer>
              )}
            </blockquote>
          );
        }

        if (block.type === 'list') {
          const items = block.content
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean);
          if (items.length === 0) return null;
          const isNumbered = block.listStyle === 'number';
          const sizeClass = getTextSizeClass(block.textSize);

          return isNumbered ? (
            <ol key={key} className={`space-y-2 sm:space-y-2.5 font-sans text-white/90 ${sizeClass}`}>
              {items.map((item, itemIdx) => (
                <li key={`${key}-li-${itemIdx}`} className="flex items-start gap-3 break-keep">
                  <span className="font-mono text-xs text-white/50 tabular-nums pt-1 shrink-0 min-w-[1.75rem]">
                    {String(itemIdx + 1).padStart(2, '0')}.
                  </span>
                  <span className="flex-1">{renderRichInlineLine(item, `${key}-li-${itemIdx}`)}</span>
                </li>
              ))}
            </ol>
          ) : (
            <ul key={key} className={`space-y-2 sm:space-y-2.5 font-sans text-white/90 ${sizeClass}`}>
              {items.map((item, itemIdx) => (
                <li key={`${key}-li-${itemIdx}`} className="flex items-start gap-3 break-keep">
                  <span className="text-white/45 font-mono pt-0.5 shrink-0 select-none" aria-hidden="true">
                    —
                  </span>
                  <span className="flex-1">{renderRichInlineLine(item, `${key}-li-${itemIdx}`)}</span>
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === 'callout') {
          if (!block.content?.trim() && !block.caption?.trim()) return null;
          const safeHref = getSafeExternalHref(block.linkUrl);
          return (
            <aside
              key={key}
              className={`border border-white/25 bg-white/[0.03] px-5 sm:px-6 py-4 sm:py-5 space-y-2 ${alignClass}`}
            >
              {block.caption?.trim() && (
                <div className="font-mono text-xs font-bold tracking-[0.16em] text-white uppercase">
                  {block.caption}
                </div>
              )}
              {block.content?.trim() && (
                <div className={`font-sans text-white/85 break-keep ${getTextSizeClass(block.textSize)}`}>
                  {renderRichMultilineText(block.content, key)}
                </div>
              )}
              {safeHref && (
                <div className="pt-1">
                  <a
                    href={safeHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block font-mono text-xs tracking-[0.14em] text-white underline underline-offset-4 hover:text-white/80 transition-colors break-all"
                  >
                    {safeHref}
                  </a>
                </div>
              )}
            </aside>
          );
        }

        if (block.type === 'image') {
          if (!block.content) return null;
          const widthClass =
            block.imageWidth === 'medium'
              ? 'w-full sm:w-2/3'
              : block.imageWidth === 'wide'
              ? 'w-full sm:w-5/6'
              : 'w-full';
          const posClass =
            block.imageWidth && block.imageWidth !== 'full'
              ? block.align === 'left'
                ? 'mr-auto'
                : block.align === 'right'
                ? 'ml-auto'
                : 'mx-auto'
              : '';
          const safeHref = getSafeExternalHref(block.linkUrl);

          const imgElement = (
            <img
              src={resolveAssetUrl(block.content)}
              alt={block.caption || `${titlePrefix} 본문 사진 ${idx + 1}`}
              className="w-full h-auto object-contain block"
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
            />
          );

          return (
            <figure key={key} className={`space-y-2 ${widthClass} ${posClass}`}>
              <div className="w-full border border-white/20 bg-zinc-900 overflow-hidden">
                {safeHref ? (
                  <a
                    href={safeHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block hover:opacity-95 transition-opacity"
                  >
                    {imgElement}
                  </a>
                ) : (
                  imgElement
                )}
              </div>
              {block.caption?.trim() && (
                <figcaption
                  className={`text-xs font-mono text-white/55 tracking-wider pt-0.5 break-keep ${
                    block.align === 'left'
                      ? 'text-left'
                      : block.align === 'right'
                      ? 'text-right'
                      : 'text-center'
                  }`}
                >
                  {block.caption}
                </figcaption>
              )}
            </figure>
          );
        }

        if (!block.content?.trim()) return null;

        return (
          <div
            key={key}
            className={`font-sans text-white/90 break-keep ${getTextSizeClass(block.textSize)} ${alignClass}`}
          >
            {renderRichMultilineText(block.content, key)}
          </div>
        );
      })}
    </div>
  );
}
