import React from 'react';
import { Plus, Upload, ArrowUp, ArrowDown, Trash2, Heading2 } from 'lucide-react';
import { RecoveryContentBlock } from '../types';
import { resolveAssetUrl } from '../githubDirect';

interface BlogBlockListEditorProps {
  idPrefix: string;
  blocks: RecoveryContentBlock[];
  description: string;
  captionPlaceholder: string;
  uploadingField: string | null;
  onAddHeadingBlock: () => void;
  onAddTextBlock: () => void;
  onUploadImageBlock: (e: React.ChangeEvent<HTMLInputElement>, fieldKey: string) => void;
  onReplaceBlockImage: (
    e: React.ChangeEvent<HTMLInputElement>,
    blockIdx: number,
    fieldKey: string
  ) => void;
  onUpdateBlock: (blockIdx: number, updates: Partial<RecoveryContentBlock>) => void;
  onMoveBlock: (blockIdx: number, direction: 'up' | 'down') => void;
  onDeleteBlock: (blockIdx: number) => void;
}

export function BlogBlockListEditor({
  idPrefix,
  blocks,
  description,
  captionPlaceholder,
  uploadingField,
  onAddHeadingBlock,
  onAddTextBlock,
  onUploadImageBlock,
  onReplaceBlockImage,
  onUpdateBlock,
  onMoveBlock,
  onDeleteBlock,
}: BlogBlockListEditorProps) {
  const topUploadField = `${idPrefix}-add-block-img`;
  const bottomUploadField = `${idPrefix}-add-block-img-bottom`;

  return (
    <div className="border border-white/20 bg-white/[0.01] p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/15 pb-3">
        <div>
          <span className="font-mono text-xs font-bold tracking-[0.18em] text-white uppercase block">
            본문 구성 (BODY · 소제목 · 글 · 사진을 원하는 순서대로 배치)
          </span>
          <p className="text-[11px] font-mono text-white/45 mt-0.5">{description}</p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={onAddHeadingBlock}
            className="px-3 py-2 bg-white/15 hover:bg-white hover:text-black text-white font-mono text-[11px] font-bold tracking-[0.12em] uppercase transition-colors flex items-center gap-1.5 border border-white/50"
          >
            <Heading2 size={13} />
            <span>+ 소제목 추가</span>
          </button>

          <button
            type="button"
            onClick={onAddTextBlock}
            className="px-3 py-2 bg-white text-black hover:bg-white/90 font-mono text-[11px] font-bold tracking-[0.12em] uppercase transition-colors flex items-center gap-1.5 border border-white"
          >
            <Plus size={13} />
            <span>+ 글(텍스트) 추가</span>
          </button>

          <label className="px-3 py-2 bg-white/10 hover:bg-white hover:text-black text-white font-mono text-[11px] font-bold tracking-[0.12em] uppercase cursor-pointer transition-colors flex items-center gap-1.5 border border-white/40">
            <Upload size={13} />
            <span>
              {uploadingField === topUploadField ? '사진 업로드 중...' : '+ 사진 업로드 추가'}
            </span>
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => onUploadImageBlock(e, topUploadField)}
            />
          </label>
        </div>
      </div>

      {/* Sequential Blocks List */}
      <div className="space-y-4">
        {blocks.map((block, blockIdx) => {
          const blockFieldKey = `${idPrefix}-block-${blockIdx}`;
          const badgeStyle =
            block.type === 'heading'
              ? 'border-white bg-white text-black font-bold'
              : block.type === 'image'
              ? 'border-white/50 bg-white/10 text-white font-bold'
              : 'border-white/30 bg-white/[0.03] text-white/80';
          const badgeLabel =
            block.type === 'heading'
              ? '소제목 (SUBHEADING)'
              : block.type === 'image'
              ? '사진 (PHOTO)'
              : '글 (TEXT)';

          return (
            <div key={block.id || blockIdx} className="border border-white/25 bg-black p-3.5 sm:p-4 space-y-3">
              {/* Block Top Bar */}
              <div className="flex items-center justify-between gap-2 flex-wrap border-b border-white/10 pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] font-bold text-white/80 tracking-[0.15em] tabular-nums">
                    #{String(blockIdx + 1).padStart(2, '0')}
                  </span>
                  <span className={`font-mono text-[10px] px-2 py-0.5 border uppercase tracking-wider ${badgeStyle}`}>
                    {badgeLabel}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 font-mono text-[11px] flex-wrap">
                  <button
                    type="button"
                    onClick={() => onMoveBlock(blockIdx, 'up')}
                    disabled={blockIdx === 0}
                    title="위 순서로 이동"
                    className="p-1 border border-white/25 hover:border-white disabled:opacity-30 text-white transition-colors"
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onMoveBlock(blockIdx, 'down')}
                    disabled={blockIdx === blocks.length - 1}
                    title="아래 순서로 이동"
                    className="p-1 border border-white/25 hover:border-white disabled:opacity-30 text-white transition-colors"
                  >
                    <ArrowDown size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteBlock(blockIdx)}
                    title="이 블록 삭제"
                    className="p-1 border border-red-500/40 text-red-400 hover:bg-red-950/60 transition-colors"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              {/* Block Content Editor */}
              {block.type === 'heading' ? (
                <div>
                  <input
                    type="text"
                    value={block.content}
                    onChange={(e) => onUpdateBlock(blockIdx, { content: e.target.value })}
                    placeholder="본문 중간에 들어갈 소제목을 입력하세요"
                    className="w-full bg-neutral-950 border border-white/35 focus:border-white px-3 py-2.5 text-white text-sm sm:text-base font-syne font-bold placeholder:font-sans placeholder:font-normal placeholder:text-white/30"
                  />
                </div>
              ) : block.type === 'text' ? (
                <div>
                  <textarea
                    rows={4}
                    value={block.content}
                    onChange={(e) => onUpdateBlock(blockIdx, { content: e.target.value })}
                    placeholder="여기에 본문 글을 작성하세요. 엔터(줄바꿈)가 블로그 본문에 그대로 반영됩니다."
                    className="w-full bg-neutral-950 border border-white/30 focus:border-white p-3 text-white text-xs sm:text-sm font-sans resize-y leading-relaxed"
                  />
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start font-mono text-xs">
                  {/* Left: Photo Preview + Caption directly underneath */}
                  <div className="sm:col-span-6 space-y-2">
                    <div className="relative aspect-[4/3] bg-neutral-900 border border-white/20 overflow-hidden">
                      {block.content ? (
                        <img
                          src={resolveAssetUrl(block.content)}
                          alt={block.caption || `본문 사진 #${blockIdx + 1}`}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-white/30">
                          사진 없음
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="block text-[10px] text-white/50 mb-1">
                        사진 아래 캡션 (선택사항 · 사진 바로 밑에 표시)
                      </label>
                      <input
                        type="text"
                        value={block.caption || ''}
                        onChange={(e) => onUpdateBlock(blockIdx, { caption: e.target.value })}
                        placeholder={captionPlaceholder}
                        className="w-full bg-neutral-950 border border-white/25 focus:border-white px-2.5 py-2 text-xs text-white font-sans text-center placeholder:text-white/30"
                      />
                    </div>
                  </div>

                  {/* Right: Upload & Direct URL */}
                  <div className="sm:col-span-6 space-y-2.5">
                    <label className="block w-full py-2.5 px-3 bg-white/10 hover:bg-white hover:text-black border border-white/30 text-center font-mono text-xs uppercase cursor-pointer transition-colors">
                      <span>
                        {uploadingField === blockFieldKey
                          ? '업로드 중...'
                          : '내 기기에서 이 사진 변경'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        onChange={(e) => onReplaceBlockImage(e, blockIdx, blockFieldKey)}
                      />
                    </label>

                    <div>
                      <label className="block text-[10px] text-white/40 mb-1">
                        이미지 경로 직접 입력 (선택)
                      </label>
                      <input
                        type="text"
                        value={block.content}
                        onChange={(e) => onUpdateBlock(blockIdx, { content: e.target.value })}
                        placeholder="/uploads/photo.jpg"
                        className="w-full bg-black border border-white/20 p-1.5 text-[10px] text-white/60"
                      />
                    </div>

                    <p className="text-[11px] font-sans text-white/40 leading-relaxed pt-1">
                      왼쪽 사진 바로 아래 입력한 캡션은 실제 블로그 글에서도 사진 밑에 동일한 위치로 표시됩니다.
                    </p>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Bottom Quick Add Block Bar */}
      <div className="pt-2 flex items-center justify-center sm:justify-start gap-2.5 flex-wrap">
        <button
          type="button"
          onClick={onAddHeadingBlock}
          className="px-4 py-2.5 bg-white/15 hover:bg-white hover:text-black text-white font-mono text-xs font-bold tracking-[0.14em] uppercase transition-colors flex items-center gap-1.5 border border-white/50"
        >
          <Heading2 size={14} />
          <span>+ 하단에 소제목 추가</span>
        </button>

        <button
          type="button"
          onClick={onAddTextBlock}
          className="px-4 py-2.5 bg-white text-black hover:bg-white/90 font-mono text-xs font-bold tracking-[0.14em] uppercase transition-colors flex items-center gap-1.5 border border-white"
        >
          <Plus size={14} />
          <span>+ 하단에 글(텍스트) 추가</span>
        </button>

        <label className="px-4 py-2.5 bg-white/10 hover:bg-white hover:text-black text-white font-mono text-xs font-bold tracking-[0.14em] uppercase cursor-pointer transition-colors flex items-center gap-1.5 border border-white/40">
          <Upload size={14} />
          <span>
            {uploadingField === bottomUploadField
              ? '사진 업로드 중...'
              : '+ 하단에 사진 업로드 추가'}
          </span>
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => onUploadImageBlock(e, bottomUploadField)}
          />
        </label>
      </div>
    </div>
  );
}
