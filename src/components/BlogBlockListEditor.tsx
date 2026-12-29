import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Bold,
  Copy,
  Eye,
  GripVertical,
  Heading,
  Highlighter,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  PenLine,
  Plus,
  Quote,
  Redo2,
  SquareTerminal,
  Strikethrough,
  Trash2,
  Type,
  Underline,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import {
  BlockAlign,
  BlockTextSize,
  ContentBlockType,
  DividerStyle,
  ImageBlockWidth,
  ListStyle,
  QuoteStyle,
  RecoveryContentBlock,
} from '../types';
import { resolveAssetUrl } from '../githubDirect';
import { BlogPostBlocks } from './BlogPostBlocks';

export interface BlogBlockListEditorProps {
  idPrefix: string;
  blocks: RecoveryContentBlock[];
  description?: string;
  captionPlaceholder?: string;
  uploadingField: string | null;
  onChangeBlocks: (nextBlocks: RecoveryContentBlock[]) => void;
  onUploadImageFile: (file: File, fieldKey: string) => Promise<string | null>;
}

interface AutoResizeTextareaProps
  extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'ref'> {
  inputRef?: (el: HTMLTextAreaElement | null) => void;
  minRows?: number;
}

function AutoResizeTextarea({
  inputRef,
  minRows = 2,
  value,
  className,
  ...rest
}: AutoResizeTextareaProps) {
  const localRef = useRef<HTMLTextAreaElement | null>(null);

  useLayoutEffect(() => {
    const el = localRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(el.scrollHeight, minRows * 24)}px`;
  }, [value, minRows]);

  return (
    <textarea
      {...rest}
      ref={(el) => {
        localRef.current = el;
        if (inputRef) inputRef(el);
      }}
      rows={minRows}
      value={value}
      className={className}
    />
  );
}

const BLOCK_TYPE_LABELS: Record<ContentBlockType, string> = {
  heading: '소제목',
  text: '본문',
  image: '사진',
  quote: '인용구',
  list: '목록',
  callout: '강조박스',
  divider: '구분선',
};

function createNewBlock(
  idPrefix: string,
  type: ContentBlockType,
  initialContent = ''
): RecoveryContentBlock {
  const id = `${idPrefix}-blk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  if (type === 'heading') {
    return { id, type: 'heading', content: initialContent, headingLevel: 2, align: 'left' };
  }
  if (type === 'image') {
    return { id, type: 'image', content: initialContent, caption: '', imageWidth: 'full', align: 'center' };
  }
  if (type === 'quote') {
    return { id, type: 'quote', content: initialContent, caption: '', quoteStyle: 'bar', align: 'left' };
  }
  if (type === 'list') {
    return { id, type: 'list', content: initialContent, listStyle: 'bullet', textSize: 'base' };
  }
  if (type === 'callout') {
    return { id, type: 'callout', content: initialContent, caption: 'FIELD NOTE', align: 'left', textSize: 'base' };
  }
  if (type === 'divider') {
    return { id, type: 'divider', content: '', dividerStyle: 'line' };
  }
  return { id, type: 'text', content: initialContent, align: 'left', textSize: 'base' };
}

function getAlignClass(align?: BlockAlign): string {
  if (align === 'center') return 'text-center';
  if (align === 'right') return 'text-right';
  return 'text-left';
}

function getEditorTextSizeClass(size?: BlockTextSize): string {
  if (size === 'sm') return 'text-xs sm:text-sm leading-relaxed';
  if (size === 'lg') return 'text-base sm:text-lg leading-relaxed sm:leading-loose';
  if (size === 'xl') return 'text-lg sm:text-xl leading-relaxed';
  return 'text-sm sm:text-base leading-relaxed sm:leading-loose';
}

export function BlogBlockListEditor({
  idPrefix,
  blocks,
  description,
  captionPlaceholder = '사진 아래에 표시될 캡션을 입력하세요 (선택)',
  uploadingField,
  onChangeBlocks,
  onUploadImageFile,
}: BlogBlockListEditorProps) {
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const [activeBlockId, setActiveBlockId] = useState<string | null>(() => blocks[0]?.id || null);
  const [openInsertSlot, setOpenInsertSlot] = useState<number | null>(null);
  const [openImageMetaId, setOpenImageMetaId] = useState<string | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  // Undo / Redo local history stacks
  const [past, setPast] = useState<RecoveryContentBlock[][]>([]);
  const [future, setFuture] = useState<RecoveryContentBlock[][]>([]);

  // Link popover state (no window.prompt)
  const [isLinkPopoverOpen, setIsLinkPopoverOpen] = useState(false);
  const [linkLabelInput, setLinkLabelInput] = useState('');
  const [linkUrlInput, setLinkUrlInput] = useState('');

  // Keep refs to every block textarea for selection-aware inline formatting & focus
  const inputRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const pendingFocusIdRef = useRef<string | null>(null);

  // Focus newly inserted block once rendered
  useEffect(() => {
    const targetId = pendingFocusIdRef.current;
    if (!targetId) return;
    const el = inputRefs.current[targetId];
    if (el) {
      el.focus();
      const len = el.value.length;
      el.setSelectionRange(len, len);
      pendingFocusIdRef.current = null;
    }
  }, [blocks]);

  const activeBlockIndex = Math.max(
    0,
    blocks.findIndex((b) => b.id === activeBlockId)
  );
  const activeBlock: RecoveryContentBlock | null =
    blocks.find((b) => b.id === activeBlockId) || blocks[0] || null;

  const commitBlocks = (nextBlocks: RecoveryContentBlock[], recordHistory = true) => {
    if (recordHistory) {
      setPast((prev) => [...prev.slice(-29), blocks.map((b) => ({ ...b }))]);
      setFuture([]);
    }
    onChangeBlocks(nextBlocks);
  };

  const handleUndo = () => {
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    setPast((prev) => prev.slice(0, -1));
    setFuture((prev) => [blocks.map((b) => ({ ...b })), ...prev.slice(0, 29)]);
    onChangeBlocks(previous);
  };

  const handleRedo = () => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture((prev) => prev.slice(1));
    setPast((prev) => [...prev.slice(-29), blocks.map((b) => ({ ...b }))]);
    onChangeBlocks(next);
  };

  const insertBlockAt = (
    type: ContentBlockType,
    insertIndex: number,
    initialContent = ''
  ) => {
    const created = createNewBlock(idPrefix, type, initialContent);
    const next = [...blocks];
    const safeIdx = Math.max(0, Math.min(insertIndex, next.length));
    next.splice(safeIdx, 0, created);
    commitBlocks(next);
    setActiveBlockId(created.id);
    setOpenInsertSlot(null);
    if (type !== 'image' && type !== 'divider') {
      pendingFocusIdRef.current = created.id;
    }
  };

  const insertAfterActive = (type: ContentBlockType) => {
    const idx = activeBlock ? activeBlockIndex + 1 : blocks.length;
    insertBlockAt(type, idx);
  };

  const updateBlockByIndex = (
    blockIdx: number,
    updates: Partial<RecoveryContentBlock>,
    recordHistory = false
  ) => {
    const next = blocks.map((b, idx) => (idx === blockIdx ? { ...b, ...updates } : b));
    commitBlocks(next, recordHistory);
  };

  const moveBlock = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || toIdx < 0 || toIdx >= blocks.length) return;
    const next = [...blocks];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    commitBlocks(next, true);
  };

  const duplicateBlock = (blockIdx: number) => {
    const source = blocks[blockIdx];
    if (!source) return;
    const clone: RecoveryContentBlock = {
      ...source,
      id: `${idPrefix}-blk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    const next = [...blocks];
    next.splice(blockIdx + 1, 0, clone);
    commitBlocks(next, true);
    setActiveBlockId(clone.id);
  };

  const deleteBlock = (blockIdx: number) => {
    if (blocks.length <= 1) {
      const resetBlock = createNewBlock(idPrefix, 'text', '');
      commitBlocks([resetBlock], true);
      setActiveBlockId(resetBlock.id);
      return;
    }
    const next = blocks.filter((_, idx) => idx !== blockIdx);
    commitBlocks(next, true);
    const fallbackTarget = next[Math.max(0, blockIdx - 1)] || next[0];
    setActiveBlockId(fallbackTarget?.id || null);
  };

  const convertBlockType = (blockIdx: number, nextType: ContentBlockType) => {
    const current = blocks[blockIdx];
    if (!current || current.type === nextType || current.type === 'image') return;
    const updates: Partial<RecoveryContentBlock> = { type: nextType };
    if (nextType === 'heading' && !current.headingLevel) updates.headingLevel = 2;
    if (nextType === 'quote' && !current.quoteStyle) updates.quoteStyle = 'bar';
    if (nextType === 'list' && !current.listStyle) updates.listStyle = 'bullet';
    if (nextType === 'callout' && !current.caption) updates.caption = 'FIELD NOTE';
    updateBlockByIndex(blockIdx, updates, true);
  };

  // Multi-image upload handler (inserts sequentially at target index)
  const handleUploadNewImages = async (
    e: React.ChangeEvent<HTMLInputElement>,
    insertIndex: number,
    fieldKey: string
  ) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const files: File[] = Array.from(fileList);
    e.target.value = '';

    const uploadedBlocks: RecoveryContentBlock[] = [];
    for (let i = 0; i < files.length; i++) {
      const url = await onUploadImageFile(files[i], fieldKey);
      if (url) {
        uploadedBlocks.push(createNewBlock(idPrefix, 'image', url));
      }
    }

    if (uploadedBlocks.length > 0) {
      const next = [...blocks];
      const safeIdx = Math.max(0, Math.min(insertIndex, next.length));
      next.splice(safeIdx, 0, ...uploadedBlocks);
      commitBlocks(next, true);
      setActiveBlockId(uploadedBlocks[uploadedBlocks.length - 1].id);
      setOpenInsertSlot(null);
    }
  };

  const handleReplaceImage = async (
    e: React.ChangeEvent<HTMLInputElement>,
    blockIdx: number,
    fieldKey: string
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const url = await onUploadImageFile(file, fieldKey);
    if (url) {
      updateBlockByIndex(blockIdx, { content: url }, true);
    }
  };

  // Selection-aware inline formatting helper (safe with Korean IME)
  const applyInlineWrap = (marker: string, placeholder: string) => {
    if (!activeBlock || activeBlock.type === 'image' || activeBlock.type === 'divider') return;
    const el = inputRefs.current[activeBlock.id];
    const currentText = activeBlock.content || '';
    const blockIdx = blocks.findIndex((b) => b.id === activeBlock.id);
    if (blockIdx < 0) return;

    const start = el ? el.selectionStart : currentText.length;
    const end = el ? el.selectionEnd : currentText.length;
    const selected = currentText.slice(start, end);
    const mLen = marker.length;

    // Toggle off if selection is already wrapped with marker
    const before = currentText.slice(Math.max(0, start - mLen), start);
    const after = currentText.slice(end, end + mLen);
    if (selected && before === marker && after === marker) {
      const unwrapped =
        currentText.slice(0, start - mLen) + selected + currentText.slice(end + mLen);
      updateBlockByIndex(blockIdx, { content: unwrapped }, true);
      requestAnimationFrame(() => {
        if (el) {
          el.focus();
          el.setSelectionRange(start - mLen, end - mLen);
        }
      });
      return;
    }

    const inner = selected || placeholder;
    const nextText =
      currentText.slice(0, start) + marker + inner + marker + currentText.slice(end);
    updateBlockByIndex(blockIdx, { content: nextText }, true);

    requestAnimationFrame(() => {
      if (el) {
        el.focus();
        el.setSelectionRange(start + mLen, start + mLen + inner.length);
      }
    });
  };

  const handleOpenLinkPopover = () => {
    if (!activeBlock || activeBlock.type === 'image' || activeBlock.type === 'divider') return;
    const el = inputRefs.current[activeBlock.id];
    const currentText = activeBlock.content || '';
    const selected = el ? currentText.slice(el.selectionStart, el.selectionEnd) : '';
    setLinkLabelInput(selected || '');
    setLinkUrlInput('https://');
    setIsLinkPopoverOpen(true);
  };

  const handleConfirmInsertLink = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBlock || activeBlock.type === 'image' || activeBlock.type === 'divider') return;
    const url = linkUrlInput.trim();
    if (!url || url === 'https://') return;
    const label = linkLabelInput.trim() || url;
    const blockIdx = blocks.findIndex((b) => b.id === activeBlock.id);
    if (blockIdx < 0) return;

    const el = inputRefs.current[activeBlock.id];
    const currentText = activeBlock.content || '';
    const start = el ? el.selectionStart : currentText.length;
    const end = el ? el.selectionEnd : currentText.length;
    const token = `[${label}](${url})`;
    const nextText = currentText.slice(0, start) + token + currentText.slice(end);
    updateBlockByIndex(blockIdx, { content: nextText }, true);
    setIsLinkPopoverOpen(false);
    setLinkLabelInput('');
    setLinkUrlInput('');

    requestAnimationFrame(() => {
      if (el) {
        el.focus();
        const cursor = start + token.length;
        el.setSelectionRange(cursor, cursor);
      }
    });
  };

  const handleBlockKeyDown = (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
    block: RecoveryContentBlock,
    blockIdx: number
  ) => {
    const isMod = e.metaKey || e.ctrlKey;
    if (isMod && !e.shiftKey && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      applyInlineWrap('**', '굵은 텍스트');
      return;
    }
    if (isMod && !e.shiftKey && e.key.toLowerCase() === 'i') {
      e.preventDefault();
      applyInlineWrap('*', '기울임 텍스트');
      return;
    }
    if (isMod && !e.shiftKey && e.key.toLowerCase() === 'u') {
      e.preventDefault();
      applyInlineWrap('__', '밑줄 텍스트');
      return;
    }
    if (isMod && e.key.toLowerCase() === 'z' && e.shiftKey) {
      e.preventDefault();
      handleRedo();
      return;
    }
    if (
      block.type === 'heading' &&
      e.key === 'Enter' &&
      !e.shiftKey &&
      !e.nativeEvent.isComposing
    ) {
      e.preventDefault();
      insertBlockAt('text', blockIdx + 1, '');
      return;
    }
    if (
      e.key === 'Backspace' &&
      !block.content &&
      blocks.length > 1 &&
      blockIdx > 0 &&
      !e.nativeEvent.isComposing
    ) {
      e.preventDefault();
      const prevBlock = blocks[blockIdx - 1];
      deleteBlock(blockIdx);
      if (prevBlock && prevBlock.type !== 'image' && prevBlock.type !== 'divider') {
        pendingFocusIdRef.current = prevBlock.id;
      }
    }
  };

  const totalChars = blocks.reduce((acc, b) => {
    if (b.type === 'image' || b.type === 'divider') return acc;
    return acc + (b.content || '').replace(/\s+/g, '').length;
  }, 0);

  const isTextLikeActive = Boolean(
    activeBlock && activeBlock.type !== 'image' && activeBlock.type !== 'divider'
  );
  const topUploadField = `${idPrefix}-toolbar-img`;
  const bottomUploadField = `${idPrefix}-bottom-img`;

  return (
    <div className="border border-white/25 bg-black overflow-visible">
      {/* ==================================================================== */}
      {/* STICKY SMARTEDITOR TOP BAR (Naver Blog SmartEditor ONE-inspired)     */}
      {/* ==================================================================== */}
      <div className="sticky top-0 z-30 bg-neutral-950/95 backdrop-blur-md border-b border-white/20">
        {/* ROW 1: Insert Blocks + Edit/Preview Switch + Undo/Redo */}
        <div className="px-3 sm:px-4 py-2.5 border-b border-white/10 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap">
            {/* Multi-Photo Upload */}
            <label
              title="사진 업로드 (여러 장 동시 선택 가능)"
              className="px-2.5 py-1.5 bg-white text-black hover:bg-white/90 font-mono text-[11px] font-bold tracking-wider uppercase cursor-pointer transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ImageIcon size={13} />
              <span>{uploadingField === topUploadField ? '업로드 중...' : '사진'}</span>
              <input
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                onChange={(e) =>
                  handleUploadNewImages(
                    e,
                    activeBlock ? activeBlockIndex + 1 : blocks.length,
                    topUploadField
                  )
                }
              />
            </label>

            <button
              type="button"
              onClick={() => insertAfterActive('heading')}
              title="소제목 블록 추가"
              className="px-2.5 py-1.5 border border-white/25 hover:border-white hover:bg-white hover:text-black text-white font-mono text-[11px] tracking-wider transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Heading size={13} />
              <span>소제목</span>
            </button>

            <button
              type="button"
              onClick={() => insertAfterActive('text')}
              title="본문 문단 추가"
              className="px-2.5 py-1.5 border border-white/25 hover:border-white hover:bg-white hover:text-black text-white font-mono text-[11px] tracking-wider transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Type size={13} />
              <span>본문</span>
            </button>

            <button
              type="button"
              onClick={() => insertAfterActive('quote')}
              title="인용구 추가"
              className="px-2.5 py-1.5 border border-white/25 hover:border-white hover:bg-white hover:text-black text-white font-mono text-[11px] tracking-wider transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Quote size={13} />
              <span>인용구</span>
            </button>

            <button
              type="button"
              onClick={() => insertAfterActive('list')}
              title="목록(리스트) 추가"
              className="px-2.5 py-1.5 border border-white/25 hover:border-white hover:bg-white hover:text-black text-white font-mono text-[11px] tracking-wider transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <List size={13} />
              <span>목록</span>
            </button>

            <button
              type="button"
              onClick={() => insertAfterActive('callout')}
              title="강조 박스 / 노트 추가"
              className="px-2.5 py-1.5 border border-white/25 hover:border-white hover:bg-white hover:text-black text-white font-mono text-[11px] tracking-wider transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <SquareTerminal size={13} />
              <span>강조박스</span>
            </button>

            <button
              type="button"
              onClick={() => insertAfterActive('divider')}
              title="구분선 추가"
              className="px-2.5 py-1.5 border border-white/25 hover:border-white hover:bg-white hover:text-black text-white font-mono text-[11px] tracking-wider transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Minus size={13} />
              <span>구분선</span>
            </button>
          </div>

          {/* Right controls: Undo/Redo + Edit/Preview Segmented Toggle */}
          <div className="flex items-center gap-2 ml-auto shrink-0">
            <div className="hidden md:flex items-center gap-1.5 text-[11px] font-mono text-white/45 tabular-nums pr-1">
              <span>블록 {blocks.length}</span>
              <span aria-hidden="true">·</span>
              <span>{totalChars.toLocaleString()}자</span>
            </div>

            <div className="flex items-center border border-white/20">
              <button
                type="button"
                onClick={handleUndo}
                disabled={past.length === 0}
                title="실행 취소 (Undo)"
                className="p-1.5 text-white/80 hover:text-white hover:bg-white/10 disabled:opacity-25 transition-colors"
              >
                <Undo2 size={13} />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={future.length === 0}
                title="다시 실행 (Redo)"
                className="p-1.5 border-l border-white/20 text-white/80 hover:text-white hover:bg-white/10 disabled:opacity-25 transition-colors"
              >
                <Redo2 size={13} />
              </button>
            </div>

            <div className="flex items-center border border-white/30 bg-black p-0.5 font-mono text-[11px]">
              <button
                type="button"
                onClick={() => setMode('edit')}
                className={`px-2.5 py-1 flex items-center gap-1 transition-colors whitespace-nowrap ${
                  mode === 'edit' ? 'bg-white text-black font-bold' : 'text-white/65 hover:text-white'
                }`}
              >
                <PenLine size={12} />
                <span>편집</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('preview')}
                className={`px-2.5 py-1 flex items-center gap-1 transition-colors whitespace-nowrap ${
                  mode === 'preview'
                    ? 'bg-white text-black font-bold'
                    : 'text-white/65 hover:text-white'
                }`}
              >
                <Eye size={12} />
                <span>미리보기</span>
              </button>
            </div>
          </div>
        </div>

        {/* ROW 2: Contextual Formatting Bar (Only in Edit Mode) */}
        {mode === 'edit' && activeBlock && (
          <div className="px-3 sm:px-4 py-2 bg-black/70 flex items-center gap-2 sm:gap-3 flex-wrap text-xs font-mono">
            {/* Active Block Type Indicator */}
            <span className="text-[10px] tracking-[0.16em] text-white/50 uppercase whitespace-nowrap shrink-0">
              {BLOCK_TYPE_LABELS[activeBlock.type]}
            </span>

            <span className="h-4 w-px bg-white/15 shrink-0" aria-hidden="true" />

            {/* Text-like Block Formatting Controls */}
            {isTextLikeActive && (
              <>
                {/* Inline Formatting (Bold / Italic / Underline / Strike / Highlight / Link) */}
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => applyInlineWrap('**', '굵은 텍스트')}
                    title="굵게 (Ctrl/Cmd+B)"
                    className="w-7 h-7 flex items-center justify-center text-white/80 hover:text-black hover:bg-white transition-colors"
                  >
                    <Bold size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyInlineWrap('*', '기울임 텍스트')}
                    title="기울임 (Ctrl/Cmd+I)"
                    className="w-7 h-7 flex items-center justify-center text-white/80 hover:text-black hover:bg-white transition-colors"
                  >
                    <Italic size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyInlineWrap('__', '밑줄 텍스트')}
                    title="밑줄 (Ctrl/Cmd+U)"
                    className="w-7 h-7 flex items-center justify-center text-white/80 hover:text-black hover:bg-white transition-colors"
                  >
                    <Underline size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyInlineWrap('~~', '취소선')}
                    title="취소선"
                    className="w-7 h-7 flex items-center justify-center text-white/80 hover:text-black hover:bg-white transition-colors"
                  >
                    <Strikethrough size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyInlineWrap('==', '강조할 문구')}
                    title="형광펜 강조"
                    className="w-7 h-7 flex items-center justify-center text-white/80 hover:text-black hover:bg-white transition-colors"
                  >
                    <Highlighter size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenLinkPopover}
                    title="링크 삽입"
                    className="w-7 h-7 flex items-center justify-center text-white/80 hover:text-black hover:bg-white transition-colors"
                  >
                    <Link2 size={13} />
                  </button>
                </div>

                <span className="h-4 w-px bg-white/15 shrink-0" aria-hidden="true" />

                {/* Heading Level or Text Size */}
                {activeBlock.type === 'heading' ? (
                  <div className="flex items-center border border-white/20">
                    {([1, 2, 3] as const).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() =>
                          updateBlockByIndex(activeBlockIndex, { headingLevel: lvl }, true)
                        }
                        className={`px-2 py-1 text-[11px] transition-colors ${
                          (activeBlock.headingLevel || 2) === lvl
                            ? 'bg-white text-black font-bold'
                            : 'text-white/65 hover:text-white'
                        }`}
                      >
                        H{lvl}
                      </button>
                    ))}
                  </div>
                ) : activeBlock.type !== 'quote' ? (
                  <div className="flex items-center border border-white/20">
                    {(
                      [
                        { id: 'sm', label: '작게' },
                        { id: 'base', label: '보통' },
                        { id: 'lg', label: '크게' },
                        { id: 'xl', label: '특대' },
                      ] as Array<{ id: BlockTextSize; label: string }>
                    ).map((sz) => (
                      <button
                        key={sz.id}
                        type="button"
                        onClick={() =>
                          updateBlockByIndex(activeBlockIndex, { textSize: sz.id }, true)
                        }
                        className={`px-2 py-1 text-[10px] transition-colors whitespace-nowrap ${
                          (activeBlock.textSize || 'base') === sz.id
                            ? 'bg-white text-black font-bold'
                            : 'text-white/65 hover:text-white'
                        }`}
                      >
                        {sz.label}
                      </button>
                    ))}
                  </div>
                ) : null}

                {/* Quote Style Selector */}
                {activeBlock.type === 'quote' && (
                  <div className="flex items-center border border-white/20">
                    {(
                      [
                        { id: 'bar', label: '상하선' },
                        { id: 'card', label: '박스' },
                        { id: 'centered', label: '중앙강조' },
                      ] as Array<{ id: QuoteStyle; label: string }>
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() =>
                          updateBlockByIndex(activeBlockIndex, { quoteStyle: st.id }, true)
                        }
                        className={`px-2 py-1 text-[10px] transition-colors whitespace-nowrap ${
                          (activeBlock.quoteStyle || 'bar') === st.id
                            ? 'bg-white text-black font-bold'
                            : 'text-white/65 hover:text-white'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                )}

                {/* List Style Selector */}
                {activeBlock.type === 'list' && (
                  <div className="flex items-center border border-white/20">
                    {(
                      [
                        { id: 'bullet', label: '글머리', icon: List },
                        { id: 'number', label: '번호', icon: ListOrdered },
                      ] as Array<{ id: ListStyle; label: string; icon: typeof List }>
                    ).map((st) => {
                      const Icon = st.icon;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() =>
                            updateBlockByIndex(activeBlockIndex, { listStyle: st.id }, true)
                          }
                          className={`px-2 py-1 text-[10px] flex items-center gap-1 transition-colors whitespace-nowrap ${
                            (activeBlock.listStyle || 'bullet') === st.id
                              ? 'bg-white text-black font-bold'
                              : 'text-white/65 hover:text-white'
                          }`}
                        >
                          <Icon size={11} />
                          <span>{st.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Alignment (not needed for list) */}
                {activeBlock.type !== 'list' && (
                  <div className="flex items-center border border-white/20">
                    {(
                      [
                        { id: 'left', icon: AlignLeft, title: '왼쪽 정렬' },
                        { id: 'center', icon: AlignCenter, title: '가운데 정렬' },
                        { id: 'right', icon: AlignRight, title: '오른쪽 정렬' },
                      ] as Array<{ id: BlockAlign; icon: typeof AlignLeft; title: string }>
                    ).map((al) => {
                      const Icon = al.icon;
                      return (
                        <button
                          key={al.id}
                          type="button"
                          title={al.title}
                          onClick={() =>
                            updateBlockByIndex(activeBlockIndex, { align: al.id }, true)
                          }
                          className={`w-7 h-7 flex items-center justify-center transition-colors ${
                            (activeBlock.align || 'left') === al.id
                              ? 'bg-white text-black'
                              : 'text-white/65 hover:text-white'
                          }`}
                        >
                          <Icon size={13} />
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {/* Image Block Controls */}
            {activeBlock.type === 'image' && (
              <>
                <div className="flex items-center border border-white/20">
                  {(
                    [
                      { id: 'full', label: '전체 폭' },
                      { id: 'wide', label: '넓게' },
                      { id: 'medium', label: '보통' },
                    ] as Array<{ id: ImageBlockWidth; label: string }>
                  ).map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() =>
                        updateBlockByIndex(activeBlockIndex, { imageWidth: w.id }, true)
                      }
                      className={`px-2 py-1 text-[10px] transition-colors whitespace-nowrap ${
                        (activeBlock.imageWidth || 'full') === w.id
                          ? 'bg-white text-black font-bold'
                          : 'text-white/65 hover:text-white'
                      }`}
                    >
                      {w.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center border border-white/20">
                  {(
                    [
                      { id: 'left', icon: AlignLeft, title: '왼쪽 정렬' },
                      { id: 'center', icon: AlignCenter, title: '가운데 정렬' },
                      { id: 'right', icon: AlignRight, title: '오른쪽 정렬' },
                    ] as Array<{ id: BlockAlign; icon: typeof AlignLeft; title: string }>
                  ).map((al) => {
                    const Icon = al.icon;
                    return (
                      <button
                        key={al.id}
                        type="button"
                        title={al.title}
                        onClick={() =>
                          updateBlockByIndex(activeBlockIndex, { align: al.id }, true)
                        }
                        className={`w-7 h-7 flex items-center justify-center transition-colors ${
                          (activeBlock.align || 'center') === al.id
                            ? 'bg-white text-black'
                            : 'text-white/65 hover:text-white'
                        }`}
                      >
                        <Icon size={13} />
                      </button>
                    );
                  })}
                </div>

                <label className="px-2.5 py-1 border border-white/30 hover:border-white hover:bg-white hover:text-black text-white text-[10px] uppercase cursor-pointer transition-colors flex items-center gap-1 whitespace-nowrap">
                  <Upload size={11} />
                  <span>
                    {uploadingField === `${idPrefix}-img-${activeBlock.id}`
                      ? '업로드 중...'
                      : '사진 교체'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) =>
                      handleReplaceImage(e, activeBlockIndex, `${idPrefix}-img-${activeBlock.id}`)
                    }
                  />
                </label>

                <button
                  type="button"
                  onClick={() =>
                    setOpenImageMetaId((prev) => (prev === activeBlock.id ? null : activeBlock.id))
                  }
                  className={`px-2 py-1 border text-[10px] transition-colors whitespace-nowrap ${
                    openImageMetaId === activeBlock.id
                      ? 'bg-white text-black border-white font-bold'
                      : 'border-white/25 text-white/70 hover:text-white hover:border-white'
                  }`}
                >
                  경로·링크
                </button>
              </>
            )}

            {/* Divider Block Controls */}
            {activeBlock.type === 'divider' && (
              <div className="flex items-center border border-white/20">
                {(
                  [
                    { id: 'line', label: '전체 실선' },
                    { id: 'short', label: '짧은 강조선' },
                    { id: 'dots', label: '점선 (···)' },
                  ] as Array<{ id: DividerStyle; label: string }>
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() =>
                      updateBlockByIndex(activeBlockIndex, { dividerStyle: st.id }, true)
                    }
                    className={`px-2.5 py-1 text-[10px] transition-colors whitespace-nowrap ${
                      (activeBlock.dividerStyle || 'line') === st.id
                        ? 'bg-white text-black font-bold'
                        : 'text-white/65 hover:text-white'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Inline Link Insertion Bar */}
        {mode === 'edit' && isLinkPopoverOpen && (
          <form
            onSubmit={handleConfirmInsertLink}
            className="px-3 sm:px-4 py-2.5 bg-neutral-900 border-t border-white/20 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 font-mono text-xs"
          >
            <input
              type="text"
              value={linkLabelInput}
              onChange={(e) => setLinkLabelInput(e.target.value)}
              placeholder="표시할 링크 이름 (예: 공식 코스 지도)"
              className="bg-black border border-white/30 focus:border-white px-2.5 py-1.5 text-white text-xs sm:w-52"
              autoFocus
            />
            <input
              type="url"
              value={linkUrlInput}
              onChange={(e) => setLinkUrlInput(e.target.value)}
              placeholder="https://example.com"
              className="flex-1 bg-black border border-white/30 focus:border-white px-2.5 py-1.5 text-white text-xs"
              required
            />
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="submit"
                className="px-3 py-1.5 bg-white text-black font-bold text-[11px] hover:bg-white/90 transition-colors"
              >
                링크 삽입
              </button>
              <button
                type="button"
                onClick={() => setIsLinkPopoverOpen(false)}
                className="p-1.5 border border-white/25 text-white/70 hover:text-white"
                aria-label="닫기"
              >
                <X size={13} />
              </button>
            </div>
          </form>
        )}
      </div>

      {/* ==================================================================== */}
      {/* CANVAS AREA: 1:1 LIVE PREVIEW OR SEAMLESS DOCUMENT CANVAS            */}
      {/* ==================================================================== */}
      {mode === 'preview' ? (
        <div className="bg-black px-4 sm:px-10 py-8 sm:py-12">
          <div className="max-w-3xl mx-auto">
            <div className="font-mono text-[10px] tracking-[0.2em] text-white/40 uppercase border-b border-white/15 pb-3 mb-7">
              LIVE PREVIEW · 실제 독자에게 보이는 본문 화면
            </div>
            <BlogPostBlocks blocks={blocks} titlePrefix="미리보기" />
          </div>
        </div>
      ) : (
        <div className="bg-neutral-950/60 px-3 sm:px-8 py-6 sm:py-9">
          {description && (
            <p className="max-w-3xl mx-auto text-[11px] font-mono text-white/40 mb-5">
              {description}
            </p>
          )}

          {/* Editorial Document Paper Canvas */}
          <div className="max-w-3xl mx-auto space-y-1">
            {blocks.map((block, blockIdx) => {
              const isActive = activeBlock?.id === block.id;
              const isDragging = dragIndex === blockIdx;
              const isDragTarget = dragOverIndex === blockIdx && dragIndex !== blockIdx;
              const slotUploadKey = `${idPrefix}-slot-${blockIdx}`;
              const alignClass = getAlignClass(block.align);

              return (
                <React.Fragment key={block.id || blockIdx}>
                  {/* Draggable / Focusable Editorial Block */}
                  <div
                    draggable
                    onDragStart={(e) => {
                      setDragIndex(blockIdx);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', String(blockIdx));
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragOverIndex !== blockIdx) setDragOverIndex(blockIdx);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragIndex !== null && dragIndex !== blockIdx) {
                        moveBlock(dragIndex, blockIdx);
                      }
                      setDragIndex(null);
                      setDragOverIndex(null);
                    }}
                    onDragEnd={() => {
                      setDragIndex(null);
                      setDragOverIndex(null);
                    }}
                    onClick={() => setActiveBlockId(block.id)}
                    className={`group relative transition-all px-3 sm:px-4 py-2.5 sm:py-3 border ${
                      isActive
                        ? 'border-white/40 bg-black'
                        : 'border-transparent hover:border-white/15 bg-transparent'
                    } ${isDragging ? 'opacity-40' : ''} ${
                      isDragTarget ? 'border-t-2 border-t-white' : ''
                    }`}
                  >
                    {/* Floating / Compact Top Action Strip (visible on active or hover) */}
                    <div
                      className={`flex items-center justify-between gap-2 pb-2 mb-1.5 border-b border-white/10 transition-opacity ${
                        isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span
                          title="드래그해서 위치 이동"
                          className="cursor-grab active:cursor-grabbing text-white/40 hover:text-white p-0.5"
                        >
                          <GripVertical size={13} />
                        </span>

                        {block.type !== 'image' && block.type !== 'divider' ? (
                          <select
                            aria-label="블록 종류 변경"
                            value={block.type}
                            onChange={(e) =>
                              convertBlockType(blockIdx, e.target.value as ContentBlockType)
                            }
                            className="bg-black border border-white/20 hover:border-white/50 text-white/80 font-mono text-[10px] px-1.5 py-0.5 uppercase tracking-wider cursor-pointer"
                          >
                            <option value="text">본문</option>
                            <option value="heading">소제목</option>
                            <option value="quote">인용구</option>
                            <option value="list">목록</option>
                            <option value="callout">강조박스</option>
                          </select>
                        ) : (
                          <span className="font-mono text-[10px] text-white/50 uppercase tracking-wider">
                            {BLOCK_TYPE_LABELS[block.type]}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            moveBlock(blockIdx, blockIdx - 1);
                          }}
                          disabled={blockIdx === 0}
                          title="위로 이동"
                          className="p-1 text-white/60 hover:text-white hover:bg-white/10 disabled:opacity-25 transition-colors"
                        >
                          <ArrowUp size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            moveBlock(blockIdx, blockIdx + 1);
                          }}
                          disabled={blockIdx === blocks.length - 1}
                          title="아래로 이동"
                          className="p-1 text-white/60 hover:text-white hover:bg-white/10 disabled:opacity-25 transition-colors"
                        >
                          <ArrowDown size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            duplicateBlock(blockIdx);
                          }}
                          title="블록 복제"
                          className="p-1 text-white/60 hover:text-white hover:bg-white/10 transition-colors"
                        >
                          <Copy size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteBlock(blockIdx);
                          }}
                          title="블록 삭제"
                          className="p-1 text-red-400/75 hover:text-red-300 hover:bg-red-950/50 transition-colors"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>

                    {/* ========= BLOCK BODY BY TYPE ========= */}
                    {block.type === 'heading' && (
                      <AutoResizeTextarea
                        inputRef={(el) => {
                          inputRefs.current[block.id] = el;
                        }}
                        minRows={1}
                        value={block.content}
                        onFocus={() => setActiveBlockId(block.id)}
                        onChange={(e) => updateBlockByIndex(blockIdx, { content: e.target.value })}
                        onKeyDown={(e) => handleBlockKeyDown(e, block, blockIdx)}
                        placeholder="소제목을 입력하세요 (Enter 시 바로 본문 이어쓰기)"
                        className={`w-full bg-transparent focus:outline-none text-white font-syne font-bold resize-none leading-snug placeholder:font-sans placeholder:font-normal placeholder:text-white/25 ${alignClass} ${
                          (block.headingLevel || 2) === 1
                            ? 'text-2xl sm:text-3xl tracking-[-0.02em]'
                            : (block.headingLevel || 2) === 3
                            ? 'text-base sm:text-lg tracking-[-0.01em] text-white/95'
                            : 'text-xl sm:text-2xl tracking-[-0.015em]'
                        }`}
                      />
                    )}

                    {block.type === 'text' && (
                      <AutoResizeTextarea
                        inputRef={(el) => {
                          inputRefs.current[block.id] = el;
                        }}
                        minRows={2}
                        value={block.content}
                        onFocus={() => setActiveBlockId(block.id)}
                        onChange={(e) => updateBlockByIndex(blockIdx, { content: e.target.value })}
                        onKeyDown={(e) => handleBlockKeyDown(e, block, blockIdx)}
                        placeholder="본문 내용을 자유롭게 작성하세요. 텍스트를 드래그해 상단 툴바에서 굵게·형광펜·링크를 적용할 수 있습니다."
                        className={`w-full bg-transparent focus:outline-none text-white/90 font-sans resize-none placeholder:text-white/25 ${getEditorTextSizeClass(
                          block.textSize
                        )} ${alignClass}`}
                      />
                    )}

                    {block.type === 'quote' && (
                      <div
                        className={`${
                          block.quoteStyle === 'centered'
                            ? 'py-3 px-4 text-center space-y-2'
                            : block.quoteStyle === 'card'
                            ? 'border border-white/25 bg-white/[0.03] px-4 sm:px-6 py-4 space-y-2'
                            : 'border-t border-b border-white/25 py-4 px-2 space-y-2'
                        }`}
                      >
                        {block.quoteStyle === 'centered' && (
                          <span className="block font-syne text-3xl leading-none text-white/30 select-none">
                            “
                          </span>
                        )}
                        <AutoResizeTextarea
                          inputRef={(el) => {
                            inputRefs.current[block.id] = el;
                          }}
                          minRows={2}
                          value={block.content}
                          onFocus={() => setActiveBlockId(block.id)}
                          onChange={(e) =>
                            updateBlockByIndex(blockIdx, { content: e.target.value })
                          }
                          onKeyDown={(e) => handleBlockKeyDown(e, block, blockIdx)}
                          placeholder="강조하고 싶은 인용 문구를 입력하세요."
                          className={`w-full bg-transparent focus:outline-none text-white font-sans font-medium text-base sm:text-lg leading-relaxed resize-none placeholder:text-white/25 ${
                            block.quoteStyle === 'centered' ? 'text-center' : alignClass
                          }`}
                        />
                        <input
                          type="text"
                          value={block.caption || ''}
                          onFocus={() => setActiveBlockId(block.id)}
                          onChange={(e) =>
                            updateBlockByIndex(blockIdx, { caption: e.target.value })
                          }
                          placeholder="출처 또는 작성자 (선택)"
                          className={`w-full bg-transparent focus:outline-none text-xs font-mono text-white/55 placeholder:text-white/25 ${
                            block.quoteStyle === 'centered' ? 'text-center' : alignClass
                          }`}
                        />
                      </div>
                    )}

                    {block.type === 'list' && (
                      <div className="space-y-1.5">
                        <div className="text-[10px] font-mono text-white/35">
                          한 줄에 한 항목씩 입력하세요 ({block.listStyle === 'number' ? '01. 번호 목록' : '— 글머리 목록'})
                        </div>
                        <AutoResizeTextarea
                          inputRef={(el) => {
                            inputRefs.current[block.id] = el;
                          }}
                          minRows={3}
                          value={block.content}
                          onFocus={() => setActiveBlockId(block.id)}
                          onChange={(e) =>
                            updateBlockByIndex(blockIdx, { content: e.target.value })
                          }
                          onKeyDown={(e) => handleBlockKeyDown(e, block, blockIdx)}
                          placeholder={'첫 번째 항목\n두 번째 항목\n세 번째 항목'}
                          className={`w-full bg-white/[0.02] border border-white/15 focus:border-white/40 focus:outline-none p-3 text-white/90 font-sans resize-none placeholder:text-white/25 ${getEditorTextSizeClass(
                            block.textSize
                          )}`}
                        />
                      </div>
                    )}

                    {block.type === 'callout' && (
                      <div className="border border-white/25 bg-white/[0.03] px-4 sm:px-5 py-3.5 sm:py-4 space-y-2">
                        <input
                          type="text"
                          value={block.caption || ''}
                          onFocus={() => setActiveBlockId(block.id)}
                          onChange={(e) =>
                            updateBlockByIndex(blockIdx, { caption: e.target.value })
                          }
                          placeholder="강조박스 제목 (예: GEAR CHECK / FIELD TIP)"
                          className={`w-full bg-transparent focus:outline-none font-mono text-xs font-bold tracking-[0.16em] text-white uppercase placeholder:text-white/30 ${alignClass}`}
                        />
                        <AutoResizeTextarea
                          inputRef={(el) => {
                            inputRefs.current[block.id] = el;
                          }}
                          minRows={2}
                          value={block.content}
                          onFocus={() => setActiveBlockId(block.id)}
                          onChange={(e) =>
                            updateBlockByIndex(blockIdx, { content: e.target.value })
                          }
                          onKeyDown={(e) => handleBlockKeyDown(e, block, blockIdx)}
                          placeholder="핵심 요약, 준비물, 코스 팁 등 독자가 놓치지 말아야 할 내용을 적어주세요."
                          className={`w-full bg-transparent focus:outline-none text-white/85 font-sans resize-none placeholder:text-white/25 ${getEditorTextSizeClass(
                            block.textSize
                          )} ${alignClass}`}
                        />
                        <input
                          type="text"
                          value={block.linkUrl || ''}
                          onFocus={() => setActiveBlockId(block.id)}
                          onChange={(e) =>
                            updateBlockByIndex(blockIdx, { linkUrl: e.target.value })
                          }
                          placeholder="관련 링크 URL (선택 · 예: https://...)"
                          className="w-full bg-transparent border-t border-white/10 pt-2 focus:outline-none font-mono text-[11px] text-white/55 placeholder:text-white/25"
                        />
                      </div>
                    )}

                    {block.type === 'divider' && (
                      <div className="py-3">
                        {block.dividerStyle === 'short' ? (
                          <div className="flex justify-center">
                            <span className="w-16 h-px bg-white/50 block" />
                          </div>
                        ) : block.dividerStyle === 'dots' ? (
                          <div className="flex items-center justify-center gap-3 text-white/50 font-mono text-sm">
                            <span>·</span>
                            <span>·</span>
                            <span>·</span>
                          </div>
                        ) : (
                          <hr className="border-0 border-t border-white/25" />
                        )}
                      </div>
                    )}

                    {block.type === 'image' && (() => {
                      const imgWidthClass =
                        block.imageWidth === 'medium'
                          ? 'w-full sm:w-2/3'
                          : block.imageWidth === 'wide'
                          ? 'w-full sm:w-5/6'
                          : 'w-full';
                      const imgPosClass =
                        block.imageWidth && block.imageWidth !== 'full'
                          ? block.align === 'left'
                            ? 'mr-auto'
                            : block.align === 'right'
                            ? 'ml-auto'
                            : 'mx-auto'
                          : '';
                      const imgUploadKey = `${idPrefix}-img-${block.id}`;

                      return (
                        <div className="space-y-2.5">
                          <div className={`${imgWidthClass} ${imgPosClass} space-y-2`}>
                            <div className="relative bg-neutral-900 border border-white/20 overflow-hidden">
                              {block.content ? (
                                <img
                                  src={resolveAssetUrl(block.content)}
                                  alt={block.caption || `본문 사진 #${blockIdx + 1}`}
                                  className="w-full h-auto max-h-[520px] object-contain mx-auto block"
                                />
                              ) : (
                                <label className="h-44 flex flex-col items-center justify-center gap-2 text-white/45 hover:text-white cursor-pointer transition-colors">
                                  <Upload size={20} />
                                  <span className="font-mono text-xs">클릭해서 사진 업로드</span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="sr-only"
                                    onChange={(e) => handleReplaceImage(e, blockIdx, imgUploadKey)}
                                  />
                                </label>
                              )}
                            </div>

                            {/* Inline Caption directly below photo (matches published view) */}
                            <input
                              type="text"
                              value={block.caption || ''}
                              onFocus={() => setActiveBlockId(block.id)}
                              onChange={(e) =>
                                updateBlockByIndex(blockIdx, { caption: e.target.value })
                              }
                              placeholder={captionPlaceholder}
                              className={`w-full bg-transparent border-b border-transparent focus:border-white/30 focus:outline-none py-1 text-xs font-mono text-white/65 placeholder:text-white/25 ${
                                block.align === 'left'
                                  ? 'text-left'
                                  : block.align === 'right'
                                  ? 'text-right'
                                  : 'text-center'
                              }`}
                            />
                          </div>

                          {/* Collapsible Direct Image Path & Click Link Panel */}
                          {openImageMetaId === block.id && (
                            <div className="border border-white/15 bg-neutral-950 p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5 font-mono text-[11px]">
                              <div>
                                <label className="block text-[10px] text-white/45 mb-1">
                                  이미지 경로 / URL
                                </label>
                                <input
                                  type="text"
                                  value={block.content}
                                  onChange={(e) =>
                                    updateBlockByIndex(blockIdx, { content: e.target.value })
                                  }
                                  placeholder="/uploads/photo.jpg"
                                  className="w-full bg-black border border-white/20 focus:border-white px-2 py-1.5 text-white/80"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] text-white/45 mb-1">
                                  사진 클릭 시 이동 링크 (선택)
                                </label>
                                <input
                                  type="text"
                                  value={block.linkUrl || ''}
                                  onChange={(e) =>
                                    updateBlockByIndex(blockIdx, { linkUrl: e.target.value })
                                  }
                                  placeholder="https://..."
                                  className="w-full bg-black border border-white/20 focus:border-white px-2 py-1.5 text-white/80"
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  {/* ========= BETWEEN-BLOCK QUICK INSERTER ========= */}
                  <div className="relative py-1 flex items-center justify-center">
                    {openInsertSlot === blockIdx ? (
                      <div className="w-full border border-white/30 bg-black px-2.5 py-2 flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5 flex-wrap font-mono text-[11px]">
                          <label className="px-2 py-1 bg-white text-black font-bold cursor-pointer flex items-center gap-1 hover:bg-white/90">
                            <ImageIcon size={11} />
                            <span>
                              {uploadingField === slotUploadKey ? '업로드 중...' : '사진'}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              multiple
                              className="sr-only"
                              onChange={(e) =>
                                handleUploadNewImages(e, blockIdx + 1, slotUploadKey)
                              }
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => insertBlockAt('text', blockIdx + 1)}
                            className="px-2 py-1 border border-white/25 hover:border-white hover:bg-white hover:text-black text-white transition-colors"
                          >
                            + 본문
                          </button>
                          <button
                            type="button"
                            onClick={() => insertBlockAt('heading', blockIdx + 1)}
                            className="px-2 py-1 border border-white/25 hover:border-white hover:bg-white hover:text-black text-white transition-colors"
                          >
                            + 소제목
                          </button>
                          <button
                            type="button"
                            onClick={() => insertBlockAt('quote', blockIdx + 1)}
                            className="px-2 py-1 border border-white/25 hover:border-white hover:bg-white hover:text-black text-white transition-colors"
                          >
                            + 인용구
                          </button>
                          <button
                            type="button"
                            onClick={() => insertBlockAt('list', blockIdx + 1)}
                            className="px-2 py-1 border border-white/25 hover:border-white hover:bg-white hover:text-black text-white transition-colors"
                          >
                            + 목록
                          </button>
                          <button
                            type="button"
                            onClick={() => insertBlockAt('callout', blockIdx + 1)}
                            className="px-2 py-1 border border-white/25 hover:border-white hover:bg-white hover:text-black text-white transition-colors"
                          >
                            + 강조박스
                          </button>
                          <button
                            type="button"
                            onClick={() => insertBlockAt('divider', blockIdx + 1)}
                            className="px-2 py-1 border border-white/25 hover:border-white hover:bg-white hover:text-black text-white transition-colors"
                          >
                            + 구분선
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => setOpenInsertSlot(null)}
                          className="p-1 text-white/50 hover:text-white"
                          aria-label="삽입 메뉴 닫기"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setOpenInsertSlot(blockIdx)}
                        className="group/ins w-full flex items-center gap-2 py-0.5 opacity-25 hover:opacity-100 focus:opacity-100 transition-opacity"
                        title="이 위치에 새 블록 삽입"
                      >
                        <span className="flex-1 h-px bg-white/20 group-hover/ins:bg-white/40 transition-colors" />
                        <span className="font-mono text-[10px] text-white/70 group-hover/ins:text-white border border-white/25 group-hover/ins:border-white px-2 py-0.5 flex items-center gap-1 bg-black">
                          <Plus size={10} />
                          <span>여기에 추가</span>
                        </span>
                        <span className="flex-1 h-px bg-white/20 group-hover/ins:bg-white/40 transition-colors" />
                      </button>
                    )}
                  </div>
                </React.Fragment>
              );
            })}
          </div>

          {/* Bottom Quick Append Bar */}
          <div className="max-w-3xl mx-auto mt-6 pt-5 border-t border-white/15 flex items-center justify-center gap-2 flex-wrap font-mono text-[11px]">
            <button
              type="button"
              onClick={() => insertBlockAt('text', blocks.length)}
              className="px-3.5 py-2 bg-white text-black font-bold hover:bg-white/90 transition-colors flex items-center gap-1.5"
            >
              <Plus size={13} />
              <span>본문 추가</span>
            </button>
            <button
              type="button"
              onClick={() => insertBlockAt('heading', blocks.length)}
              className="px-3.5 py-2 border border-white/35 hover:border-white hover:bg-white hover:text-black text-white transition-colors flex items-center gap-1.5"
            >
              <Heading size={13} />
              <span>소제목 추가</span>
            </button>
            <label className="px-3.5 py-2 border border-white/35 hover:border-white hover:bg-white hover:text-black text-white cursor-pointer transition-colors flex items-center gap-1.5">
              <Upload size={13} />
              <span>
                {uploadingField === bottomUploadField ? '사진 업로드 중...' : '사진 여러 장 추가'}
              </span>
              <input
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                onChange={(e) => handleUploadNewImages(e, blocks.length, bottomUploadField)}
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
