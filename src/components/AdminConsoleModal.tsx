import React, { useState } from 'react';
import {
  X,
  Upload,
  Plus,
  Trash2,
  Edit2,
  Check,
  RotateCcw,
  LogOut,
  ArrowUp,
  ArrowDown,
  Sparkles,
  Save,
  Eye,
  EyeOff,
  CopyPlus,
  KeyRound,
} from 'lucide-react';
import {
  ActivityItem,
  HeroSlideItem,
  ProductItem,
  RecoveryContentBlock,
  JoinNoticeItem,
  NagaAppData,
} from '../types';
import { DEFAULT_JOIN_NOTICES, DEFAULT_NAGA_DATA } from '../defaultData';
import {
  GitHubDirectConfig,
  cacheUploadPreview,
  compressImageFile,
  uploadImageViaGitHubDirect,
  resolveAssetUrl,
  resolveApiUrl,
  getGitHubDirectConfig,
  saveGitHubDirectConfig,
  clearGitHubDirectConfig,
  hasGitHubDirectConfig,
} from '../githubDirect';

export interface SaveDataResult {
  success: boolean;
  githubSynced?: boolean;
  githubConfigured?: boolean;
  needsGitHubConfig?: boolean;
  githubCommitUrl?: string | null;
  message?: string;
}

interface AdminConsoleModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLogout: () => void;
  initialData: NagaAppData;
  adminToken?: string | null;
  initialTab?: AdminTab | null;
  initialEditActivityId?: string | null;
  onSaveData: (updatedData: NagaAppData) => Promise<SaveDataResult | boolean>;
}

type AdminTab = 'activities' | 'hero' | 'products' | 'notice';

export function AdminConsoleModal({
  isOpen,
  onClose,
  onLogout,
  initialData,
  adminToken,
  initialTab,
  initialEditActivityId,
  onSaveData,
}: AdminConsoleModalProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('activities');
  const [data, setData] = useState<NagaAppData>(initialData);
  const [isSaving, setIsSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<string | null>(null);
  const [editingActivityId, setEditingActivityId] = useState<string | null>(null);
  const [activityForm, setActivityForm] = useState<Partial<ActivityItem>>({});
  const [isCreatingNewActivity, setIsCreatingNewActivity] = useState(false);
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [ghConfig, setGhConfig] = useState<GitHubDirectConfig>(() => getGitHubDirectConfig());
  const [ghConfigured, setGhConfigured] = useState<boolean>(() => hasGitHubDirectConfig());
  const [isGitHubSettingsOpen, setIsGitHubSettingsOpen] = useState<boolean>(false);
  const [showGhToken, setShowGhToken] = useState<boolean>(false);

  const onCloseRef = React.useRef(onClose);
  onCloseRef.current = onClose;

  const getActivityBlocks = (act: Partial<ActivityItem>): RecoveryContentBlock[] => {
    if (Array.isArray(act.blocks) && act.blocks.length > 0) {
      return act.blocks;
    }
    const fallbackBlocks: RecoveryContentBlock[] = [];
    const imgs = Array.isArray(act.images) ? act.images.filter(Boolean) : [];
    const idPrefix = act.id || 'act';
    if (imgs[0]) {
      fallbackBlocks.push({
        id: `${idPrefix}-block-img-0`,
        type: 'image',
        content: imgs[0],
        caption: '',
      });
    }
    if (act.description && act.description.trim()) {
      fallbackBlocks.push({
        id: `${idPrefix}-block-txt-0`,
        type: 'text',
        content: act.description,
        caption: '',
      });
    }
    for (let i = 1; i < imgs.length; i++) {
      fallbackBlocks.push({
        id: `${idPrefix}-block-img-${i}`,
        type: 'image',
        content: imgs[i],
        caption: '',
      });
    }
    return fallbackBlocks;
  };

  React.useEffect(() => {
    if (!isOpen) return;
    setGhConfig(getGitHubDirectConfig());
    setGhConfigured(hasGitHubDirectConfig());
    if (initialTab) {
      setActiveTab(initialTab);
    }
    if (initialEditActivityId) {
      const target = initialData.activities.find((a) => a.id === initialEditActivityId);
      if (target) {
        setActiveTab('activities');
        setActivityForm({
          ...target,
          images: [...(target.images || [])],
          blocks: getActivityBlocks(target).map((b) => ({ ...b })),
        });
        setEditingActivityId(target.id);
        setIsCreatingNewActivity(false);
      }
    }
  }, [isOpen, initialTab, initialEditActivityId, initialData.activities]);

  React.useEffect(() => {
    if (!isOpen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isGitHubSettingsOpen) {
        setIsGitHubSettingsOpen(false);
        return;
      }
      const activeTag = document.activeElement?.tagName;
      if (activeTag && ['INPUT', 'TEXTAREA', 'SELECT'].includes(activeTag)) {
        (document.activeElement as HTMLElement).blur();
        return;
      }
      onCloseRef.current();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, isGitHubSettingsOpen]);

  // Sync with initialData when opened or updated
  React.useEffect(() => {
    setData({
      ...initialData,
      joinNotices:
        Array.isArray(initialData.joinNotices) && initialData.joinNotices.length > 0
          ? initialData.joinNotices
          : initialData.joinNotice
          ? [
              {
                ...initialData.joinNotice,
                id: initialData.joinNotice.id || 'join-session-1',
                isActive: initialData.joinNotice.isActive !== false,
              },
            ]
          : DEFAULT_JOIN_NOTICES,
    });
  }, [initialData]);

  if (!isOpen) return null;

  const joinNoticesList: JoinNoticeItem[] =
    Array.isArray(data.joinNotices) && data.joinNotices.length > 0
      ? data.joinNotices
      : DEFAULT_JOIN_NOTICES;

  const handleSaveGitHubSettings = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const saved = saveGitHubDirectConfig(ghConfig);
    setGhConfig(saved);
    const configured = hasGitHubDirectConfig();
    setGhConfigured(configured);
    if (configured) {
      setSaveStatus(`GitHub 연동 설정이 저장되었습니다 (${saved.repo}@${saved.branch}).`);
      setIsGitHubSettingsOpen(false);
    } else {
      setSaveStatus('GitHub Personal Access Token과 저장소(owner/repo)를 올바르게 입력해 주세요.');
    }
  };

  const handleClearGitHubSettings = () => {
    clearGitHubDirectConfig();
    setGhConfig(getGitHubDirectConfig());
    setGhConfigured(false);
    setSaveStatus('GitHub 연동 설정이 초기화되었습니다.');
  };

  // --------------------------------------------------------------------------
  // Image Upload Helper (Canvas Compress <=1600px JPEG 0.82 -> Direct GitHub or /api/upload)
  // --------------------------------------------------------------------------
  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    onUploaded: (url: string, filename?: string) => void,
    fieldKey: string
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingField(fieldKey);
    setSaveStatus('사진을 최적화하여 업로드하는 중...');

    try {
      const base64 = await compressImageFile(file, 1600, 0.82);

      const isServerSession = Boolean(adminToken && adminToken !== 'github-direct-verified');

      // 1. If logged in via static GitHub Direct Token only, upload directly to GitHub Contents API
      if (hasGitHubDirectConfig() && !isServerSession) {
        const ghRes = await uploadImageViaGitHubDirect(base64, file.name);
        if (ghRes.ok && ghRes.url) {
          onUploaded(ghRes.url, file.name);
          setSaveStatus(`${ghRes.message} 상단의 [SAVE ALL]을 눌러 반영하세요.`);
        } else {
          setSaveStatus(ghRes.message);
        }
        return;
      }

      // 2. Otherwise use Cloud Run / Express backend `/api/upload`
      try {
        const uploadHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
        if (adminToken) {
          uploadHeaders.Authorization = `Bearer ${adminToken}`;
        }
        const res = await fetch(resolveApiUrl('/api/upload'), {
          method: 'POST',
          headers: uploadHeaders,
          body: JSON.stringify({
            imageBase64: base64,
            filename: file.name,
          }),
        });
        const contentType = res.headers.get('content-type') || '';
        const resData = contentType.includes('application/json') ? await res.json() : null;
        if (res.status === 401) {
          setSaveStatus(resData?.message || '관리자 세션이 만료되었습니다. 로그아웃 후 다시 로그인해 주세요.');
          return;
        }
        if (res.ok && resData?.url) {
          cacheUploadPreview(resData.url, base64);
          onUploaded(resData.url, file.name);
          setSaveStatus('사진이 업로드되었습니다. 상단의 [SAVE ALL]을 눌러 반영하세요.');
          return;
        }
        if (isServerSession) {
          setSaveStatus(resData?.message || '사진 업로드 중 서버 오류가 발생했습니다.');
          return;
        }
      } catch {
        if (isServerSession) {
          setSaveStatus('백엔드 서버에 연결할 수 없어 사진을 업로드하지 못했습니다.');
          return;
        }
      }

      // 3. Serverless (github.io) fallback when no backend & no token configured yet
      setIsGitHubSettingsOpen(true);
      setSaveStatus(
        '정적 호스팅(github.io) 환경입니다. 상단 [GITHUB API] 설정에서 GitHub Token(ghp_...)을 저장한 뒤 다시 업로드해 주세요.'
      );
    } catch {
      setSaveStatus('사진 처리 중 오류가 발생했습니다.');
    } finally {
      setUploadingField(null);
      e.target.value = '';
    }
  };

  // --------------------------------------------------------------------------
  // Global Save, GitHub Push & Reset
  // --------------------------------------------------------------------------
  const buildFullActivityFromForm = (form: Partial<ActivityItem>): ActivityItem => {
    const blocks = getActivityBlocks(form);
    const blockImages = blocks
      .filter((b) => b.type === 'image' && b.content.trim())
      .map((b) => b.content.trim());
    const blockTexts = blocks
      .filter((b) => b.type === 'text' && b.content.trim())
      .map((b) => b.content);

    const updatedImages =
      blockImages.length > 0
        ? blockImages
        : form.images && form.images.length > 0
        ? form.images
        : ['/images/activity_02_slide_1.jpg'];

    return {
      id: form.id || `act-${Date.now()}`,
      code: form.code || '[UPCOMING]',
      date: form.date || '2027.01',
      title: (form.title || 'NEW ALPINE ACTIVITY').trim(),
      distance: form.distance || '10km',
      elevation: form.elevation || '+500m',
      location: form.location || '서울 산악 코스',
      keyPoints: form.keyPoints || '',
      gearRequired: form.gearRequired || '',
      recoveryProtocol: form.recoveryProtocol || '',
      description: blockTexts.join('\n\n') || form.description || '',
      images: updatedImages,
      blocks,
    };
  };

  const buildCurrentPayload = (): NagaAppData => {
    let finalActivities = [...data.activities];

    // If an Activity create/edit form is currently open, automatically include its latest text/comment edits!
    if (isCreatingNewActivity && activityForm.id) {
      const created = buildFullActivityFromForm(activityForm);
      const exists = finalActivities.some((a) => a.id === created.id);
      finalActivities = exists
        ? finalActivities.map((a) => (a.id === created.id ? created : a))
        : [created, ...finalActivities];
    } else if (editingActivityId && activityForm.id) {
      const updated = buildFullActivityFromForm(activityForm);
      finalActivities = finalActivities.map((a) => (a.id === editingActivityId ? updated : a));
    }

    const activeFirst =
      joinNoticesList.find((n) => n.isActive) || joinNoticesList[0] || DEFAULT_JOIN_NOTICES[0];
    return {
      ...data,
      activities: finalActivities,
      joinNotice: activeFirst,
      joinNotices: joinNoticesList,
    };
  };

  const handleSaveAll = async () => {
    setIsSaving(true);
    setSaveStatus('변경사항을 저장하는 중...');
    const payload = buildCurrentPayload();
    setData(payload);
    setEditingActivityId(null);
    setIsCreatingNewActivity(false);
    const rawResult = await onSaveData(payload);
    setIsSaving(false);

    const result: SaveDataResult =
      typeof rawResult === 'boolean' ? { success: rawResult } : rawResult;

    if (result.needsGitHubConfig) {
      setIsGitHubSettingsOpen(true);
      setSaveStatus(
        result.message ||
          '정적 호스팅(github.io) 환경입니다. 상단 [GITHUB API]에 GitHub Token을 설정한 뒤 다시 저장해 주세요.'
      );
      return;
    }

    if (result.success) {
      if (result.githubConfigured && result.githubSynced) {
        setSaveStatus(result.message || '모든 변경사항이 성공적으로 저장되었습니다!');
      } else if (result.githubConfigured && result.githubSynced === false) {
        setSaveStatus(
          result.message || '서버에는 저장되었으나 GitHub 반영 중 오류가 발생했습니다.'
        );
      } else {
        setSaveStatus(result.message || '모든 변경사항이 성공적으로 저장되었습니다!');
      }
      setTimeout(() => setSaveStatus(null), 5000);
    } else {
      setSaveStatus(result.message || '저장 중 오류가 발생했습니다. 다시 시도해 주세요.');
    }
  };

  const handleResetToDefault = async () => {
    if (
      !window.confirm(
        '모든 데이터를 초기 기본값으로 리셋하시겠습니까? 등록된 새 게시물과 수정 내역이 초기화됩니다.'
      )
    ) {
      return;
    }
    setIsSaving(true);
    try {
      const isServerSession = Boolean(adminToken && adminToken !== 'github-direct-verified');
      if (!hasGitHubDirectConfig() || isServerSession) {
        try {
          const resetHeaders: Record<string, string> = {};
          if (adminToken) {
            resetHeaders.Authorization = `Bearer ${adminToken}`;
          }
          const res = await fetch(resolveApiUrl('/api/data/reset'), {
            method: 'POST',
            headers: resetHeaders,
          });
          const contentType = res.headers.get('content-type') || '';
          const resData = contentType.includes('application/json') ? await res.json() : null;
          if (res.status === 401) {
            setSaveStatus(resData?.message || '관리자 세션이 만료되었습니다. 다시 로그인해 주세요.');
            return;
          }
          if (res.ok && resData?.data) {
            setData(resData.data);
            setSaveStatus(resData.message || '기본 데이터로 초기화되었습니다.');
            return;
          }
        } catch {
          // Fall back to direct client reset for static hosting
        }
      }

      setData(DEFAULT_NAGA_DATA);
      const saveRes = await onSaveData(DEFAULT_NAGA_DATA);
      const parsed: SaveDataResult =
        typeof saveRes === 'boolean' ? { success: saveRes } : saveRes;
      if (parsed.needsGitHubConfig) {
        setIsGitHubSettingsOpen(true);
        setSaveStatus(parsed.message || '상단 [GITHUB API]에 GitHub Token을 설정해 주세요.');
      } else {
        setSaveStatus(parsed.message || '기본 데이터로 초기화되었습니다.');
      }
    } catch {
      setSaveStatus('초기화 중 오류가 발생했습니다.');
    } finally {
      setIsSaving(false);
    }
  };

  // --------------------------------------------------------------------------
  // Activities Management Handlers (Blog Format: Location · Elevation · Distance + Blocks)
  // --------------------------------------------------------------------------
  const handleStartCreateActivity = () => {
    const newId = `act-${Date.now()}`;
    const defaultImg = '/images/activity_02_slide_1.jpg';
    const initialBlocks: RecoveryContentBlock[] = [
      {
        id: `${newId}-block-1`,
        type: 'image',
        content: defaultImg,
        caption: '',
      },
      {
        id: `${newId}-block-2`,
        type: 'text',
        content: '여기에 첫 번째 본문 문단을 작성하세요. 아래 버튼으로 사진과 글을 원하는 순서대로 자유롭게 추가하고 배치할 수 있습니다.',
        caption: '',
      },
    ];
    setActivityForm({
      id: newId,
      code: '[UPCOMING]',
      date: `${new Date().getFullYear()}.${String(new Date().getMonth() + 1).padStart(2, '0')}`,
      title: 'NEW ALPINE ACTIVITY',
      distance: '10km',
      elevation: '+500m 누적고도',
      location: '서울 및 근교 산악 트레일',
      keyPoints: '',
      gearRequired: '',
      recoveryProtocol: '',
      description: initialBlocks[1].content,
      images: [defaultImg],
      blocks: initialBlocks,
    });
    setIsCreatingNewActivity(true);
    setEditingActivityId(null);
  };

  const handleStartEditActivity = (act: ActivityItem) => {
    setActivityForm({
      ...act,
      images: [...(act.images || [])],
      blocks: getActivityBlocks(act).map((b) => ({ ...b })),
    });
    setEditingActivityId(act.id);
    setIsCreatingNewActivity(false);
  };

  const updateActivityForm = (updates: Partial<ActivityItem>) => {
    setActivityForm((prevForm) => {
      const nextForm = { ...prevForm, ...updates };
      if (editingActivityId) {
        const fullUpdated = buildFullActivityFromForm(nextForm);
        setData((prevData) => ({
          ...prevData,
          activities: prevData.activities.map((a) =>
            a.id === editingActivityId ? fullUpdated : a
          ),
        }));
      }
      return nextForm;
    });
  };

  const handleAddActivityBlock = (type: 'text' | 'image', initialContent?: string) => {
    const currentBlocks = [...getActivityBlocks(activityForm)];
    const actId = activityForm.id || 'act';
    const newBlock: RecoveryContentBlock = {
      id: `${actId}-block-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type,
      content:
        initialContent !== undefined
          ? initialContent
          : type === 'image'
          ? '/images/activity_02_slide_1.jpg'
          : '',
      caption: '',
    };
    updateActivityForm({ blocks: [...currentBlocks, newBlock] });
  };

  const handleUpdateActivityBlock = (
    blockIdx: number,
    updates: Partial<RecoveryContentBlock>
  ) => {
    const nextBlocks = [...getActivityBlocks(activityForm)];
    if (!nextBlocks[blockIdx]) return;
    nextBlocks[blockIdx] = { ...nextBlocks[blockIdx], ...updates };
    updateActivityForm({ blocks: nextBlocks });
  };

  const handleMoveActivityBlock = (blockIdx: number, direction: 'up' | 'down') => {
    const nextBlocks = [...getActivityBlocks(activityForm)];
    const targetIdx = direction === 'up' ? blockIdx - 1 : blockIdx + 1;
    if (targetIdx < 0 || targetIdx >= nextBlocks.length) return;
    const temp = nextBlocks[blockIdx];
    nextBlocks[blockIdx] = nextBlocks[targetIdx];
    nextBlocks[targetIdx] = temp;
    updateActivityForm({ blocks: nextBlocks });
  };

  const handleDeleteActivityBlock = (blockIdx: number) => {
    const currentBlocks = getActivityBlocks(activityForm);
    if (currentBlocks.length <= 1) {
      setSaveStatus('본문에는 최소 1개 이상의 블록(사진 또는 글)이 있어야 합니다.');
      return;
    }
    const nextBlocks = currentBlocks.filter((_, idx) => idx !== blockIdx);
    updateActivityForm({ blocks: nextBlocks });
  };

  const handleSaveActivityForm = () => {
    if (!activityForm.title?.trim()) {
      setSaveStatus('액티비티 제목을 입력해 주세요.');
      return;
    }

    const fullActivity = buildFullActivityFromForm(activityForm);

    if (isCreatingNewActivity) {
      setData((prev) => ({
        ...prev,
        activities: [fullActivity, ...prev.activities],
      }));
    } else {
      setData((prev) => ({
        ...prev,
        activities: prev.activities.map((a) => (a.id === editingActivityId ? fullActivity : a)),
      }));
    }

    setEditingActivityId(null);
    setIsCreatingNewActivity(false);
    setActivityForm({});
    setSaveStatus('액티비티가 반영되었습니다. 상단의 [SAVE ALL] 버튼을 눌러 확정하세요.');
  };

  const handleDeleteActivity = (id: string, title: string) => {
    if (!window.confirm(`"${title}" 액티비티를 삭제하시겠습니까?`)) return;
    setData((prev) => ({
      ...prev,
      activities: prev.activities.filter((a) => a.id !== id),
    }));
    setSaveStatus('액티비티가 삭제되었습니다. 상단의 [SAVE ALL] 버튼을 눌러 확정하세요.');
  };

  const handleMoveActivity = (index: number, direction: 'up' | 'down') => {
    const newIdx = direction === 'up' ? index - 1 : index + 1;
    if (newIdx < 0 || newIdx >= data.activities.length) return;
    const newActs = [...data.activities];
    const temp = newActs[index];
    newActs[index] = newActs[newIdx];
    newActs[newIdx] = temp;
    setData((prev) => ({ ...prev, activities: newActs }));
  };

  // --------------------------------------------------------------------------
  // Hero Slide Handlers (Pure Photo Exhibition: Upload, Reorder, Replace, Delete)
  // --------------------------------------------------------------------------
  const handleUpdateHeroSlide = (id: string, updates: Partial<HeroSlideItem>) => {
    setData((prev) => ({
      ...prev,
      heroSlides: prev.heroSlides.map((s) => (s.id === id ? { ...s, ...updates } : s)),
    }));
  };

  const handleAddHeroSlideWithImage = (imageUrl: string) => {
    const newSlide: HeroSlideItem = {
      id: `slide-${Date.now()}`,
      image: imageUrl,
    };
    setData((prev) => ({
      ...prev,
      heroSlides: [...prev.heroSlides, newSlide],
    }));
    setSaveStatus(
      `새 히어로 전시 사진(#${data.heroSlides.length + 1})이 추가되었습니다. [전체 저장]을 눌러 반영하세요.`
    );
  };

  const handleMoveHeroSlide = (index: number, direction: 'up' | 'down') => {
    const newIdx = direction === 'up' ? index - 1 : index + 1;
    if (newIdx < 0 || newIdx >= data.heroSlides.length) return;
    const nextSlides = [...data.heroSlides];
    const temp = nextSlides[index];
    nextSlides[index] = nextSlides[newIdx];
    nextSlides[newIdx] = temp;
    setData((prev) => ({ ...prev, heroSlides: nextSlides }));
  };

  const handleDeleteHeroSlide = (id: string) => {
    if (data.heroSlides.length <= 1) {
      alert('히어로 슬라이드는 최소 1개 이상 유지되어야 합니다.');
      return;
    }
    setData((prev) => ({
      ...prev,
      heroSlides: prev.heroSlides.filter((s) => s.id !== id),
    }));
    setSaveStatus('슬라이드 사진이 삭제되었습니다. [전체 저장]을 눌러 확정하세요.');
  };

  // --------------------------------------------------------------------------
  // Recovery Blog Post Handlers (Cover Photo + Title + Subtitle + Body Blocks)
  // --------------------------------------------------------------------------
  const getProductBlocks = (prod: ProductItem): RecoveryContentBlock[] => {
    if (Array.isArray(prod.blocks) && prod.blocks.length > 0) {
      return prod.blocks;
    }
    const fallbackBlocks: RecoveryContentBlock[] = [];
    const imgs =
      Array.isArray(prod.images) && prod.images.length > 0
        ? prod.images
        : prod.image
        ? [prod.image]
        : [];
    if (imgs[0]) {
      fallbackBlocks.push({
        id: `${prod.id}-block-img-0`,
        type: 'image',
        content: imgs[0],
        caption: '',
      });
    }
    const textContent = prod.detailDescription || prod.usage || '';
    if (textContent.trim()) {
      fallbackBlocks.push({
        id: `${prod.id}-block-txt-0`,
        type: 'text',
        content: textContent,
      });
    }
    for (let i = 1; i < imgs.length; i++) {
      fallbackBlocks.push({
        id: `${prod.id}-block-img-${i}`,
        type: 'image',
        content: imgs[i],
        caption: '',
      });
    }
    return fallbackBlocks;
  };

  const syncProductFromBlocks = (
    prod: ProductItem,
    nextBlocks: RecoveryContentBlock[]
  ): ProductItem => {
    const textBlocks = nextBlocks
      .filter((b) => b.type === 'text' && b.content.trim())
      .map((b) => b.content);
    const imageBlocks = nextBlocks
      .filter((b) => b.type === 'image' && b.content.trim())
      .map((b) => b.content);
    return {
      ...prod,
      blocks: nextBlocks,
      detailDescription: textBlocks.join('\n\n') || prod.detailDescription || '',
      images: imageBlocks.length > 0 ? imageBlocks : prod.image ? [prod.image] : [],
    };
  };

  const handleUpdateProduct = (id: string, updates: Partial<ProductItem>) => {
    setData((prev) => ({
      ...prev,
      products: prev.products.map((p) => (p.id === id ? { ...p, ...updates } : p)),
    }));
  };

  const handleAddProduct = () => {
    const defaultImg = '/images/product_02_alpine_shake.jpg';
    const prodId = `prod-${Date.now()}`;
    const todayStr = `${new Date().getFullYear()}.${String(new Date().getMonth() + 1).padStart(2, '0')}.${String(new Date().getDate()).padStart(2, '0')}`;
    const newProd: ProductItem = {
      id: prodId,
      name: '새 리커버리 블로그 포스트 제목',
      subtitle: todayStr,
      category: todayStr,
      image: defaultImg,
      usage: todayStr,
      detailDescription: '여기에 본문 내용을 작성하세요.',
      images: [defaultImg],
      blocks: [
        {
          id: `${prodId}-block-1`,
          type: 'image',
          content: defaultImg,
          caption: '',
        },
        {
          id: `${prodId}-block-2`,
          type: 'text',
          content: '여기에 첫 번째 본문 문단을 작성하세요. 아래 버튼으로 사진과 글을 원하는 순서대로 자유롭게 추가하고 배치할 수 있습니다.',
        },
      ],
    };
    setData((prev) => ({
      ...prev,
      products: [newProd, ...prev.products],
    }));
    setSaveStatus('새 리커버리 블로그 글이 추가되었습니다. 작성 후 상단의 [전체 저장]을 눌러주세요.');
  };

  const handleMoveProduct = (index: number, direction: 'up' | 'down') => {
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= data.products.length) return;
    const nextProducts = [...data.products];
    const temp = nextProducts[index];
    nextProducts[index] = nextProducts[targetIdx];
    nextProducts[targetIdx] = temp;
    setData((prev) => ({
      ...prev,
      products: nextProducts,
    }));
  };

  const handleDeleteProduct = (id: string) => {
    if (data.products.length <= 1) {
      alert('리커버리 글은 최소 1개 이상 유지되어야 합니다.');
      return;
    }
    if (!window.confirm('이 리커버리 블로그 글을 삭제하시겠습니까?')) return;
    setData((prev) => ({
      ...prev,
      products: prev.products.filter((p) => p.id !== id),
    }));
  };

  const handleAddProductBlock = (
    prodId: string,
    type: 'text' | 'image',
    initialContent?: string,
    insertAfterIndex?: number
  ) => {
    setData((prev) => ({
      ...prev,
      products: prev.products.map((p) => {
        if (p.id !== prodId) return p;
        const currentBlocks = [...getProductBlocks(p)];
        const newBlock: RecoveryContentBlock = {
          id: `${prodId}-block-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type,
          content:
            initialContent !== undefined
              ? initialContent
              : type === 'image'
              ? '/images/product_02_alpine_shake.jpg'
              : '',
          caption: '',
        };
        if (
          insertAfterIndex !== undefined &&
          insertAfterIndex >= 0 &&
          insertAfterIndex < currentBlocks.length
        ) {
          currentBlocks.splice(insertAfterIndex + 1, 0, newBlock);
        } else {
          currentBlocks.push(newBlock);
        }
        return syncProductFromBlocks(p, currentBlocks);
      }),
    }));
  };

  const handleUpdateProductBlock = (
    prodId: string,
    blockIdx: number,
    updates: Partial<RecoveryContentBlock>
  ) => {
    setData((prev) => ({
      ...prev,
      products: prev.products.map((p) => {
        if (p.id !== prodId) return p;
        const nextBlocks = [...getProductBlocks(p)];
        if (!nextBlocks[blockIdx]) return p;
        nextBlocks[blockIdx] = { ...nextBlocks[blockIdx], ...updates };
        return syncProductFromBlocks(p, nextBlocks);
      }),
    }));
  };

  const handleMoveProductBlock = (
    prodId: string,
    blockIdx: number,
    direction: 'up' | 'down'
  ) => {
    setData((prev) => ({
      ...prev,
      products: prev.products.map((p) => {
        if (p.id !== prodId) return p;
        const nextBlocks = [...getProductBlocks(p)];
        const targetIdx = direction === 'up' ? blockIdx - 1 : blockIdx + 1;
        if (targetIdx < 0 || targetIdx >= nextBlocks.length) return p;
        const temp = nextBlocks[blockIdx];
        nextBlocks[blockIdx] = nextBlocks[targetIdx];
        nextBlocks[targetIdx] = temp;
        return syncProductFromBlocks(p, nextBlocks);
      }),
    }));
  };

  const handleDeleteProductBlock = (prodId: string, blockIdx: number) => {
    setData((prev) => ({
      ...prev,
      products: prev.products.map((p) => {
        if (p.id !== prodId) return p;
        const currentBlocks = getProductBlocks(p);
        if (currentBlocks.length <= 1) {
          alert('본문에는 최소 1개 이상의 블록(사진 또는 글)이 있어야 합니다.');
          return p;
        }
        const nextBlocks = currentBlocks.filter((_, idx) => idx !== blockIdx);
        return syncProductFromBlocks(p, nextBlocks);
      }),
    }));
  };

  // --------------------------------------------------------------------------
  // Multi-Session Join Notices Handlers
  // --------------------------------------------------------------------------
  const handleUpdateJoinSession = (id: string, updates: Partial<JoinNoticeItem>) => {
    const nextList = joinNoticesList.map((item) =>
      item.id === id ? { ...item, ...updates } : item
    );
    const activeFirst = nextList.find((n) => n.isActive) || nextList[0];
    setData((prev) => ({
      ...prev,
      joinNotice: activeFirst,
      joinNotices: nextList,
    }));
  };

  const handleAddJoinSession = () => {
    const newSession: JoinNoticeItem = {
      id: `join-session-${Date.now()}`,
      isActive: true,
      tag: 'OPEN SESSION · 2027',
      title: 'NEW SESSION',
      sub: '신규 모집 세션 (한글 소제목을 입력하세요)',
      description: '세션 상세 안내 설명을 입력하세요.',
      coursePhoto: '/images/activity_taebaek_slide_1.jpg',
      photoArchiveTag: '',
      photoTrailTag: '',
      targetSession: 'NEW SESSION [2027] - 신규 모집 세션',
    };
    const nextList = [...joinNoticesList, newSession];
    setData((prev) => ({
      ...prev,
      joinNotice: nextList.find((n) => n.isActive) || nextList[0],
      joinNotices: nextList,
    }));
    setSaveStatus('새 모집 세션이 추가되었습니다. 상단의 [전체 저장]을 눌러 반영하세요.');
  };

  const handleImportActivityToJoinSession = (act: ActivityItem) => {
    const importedSession: JoinNoticeItem = {
      id: `join-from-${act.id}-${Date.now()}`,
      isActive: true,
      tag: `OPEN RECRUITMENT · ${act.date}`,
      title: act.title,
      sub: `${act.keyPoints} (${act.distance} · ${act.elevation})`,
      description: act.description,
      coursePhoto: act.images?.[0] || '/images/activity_taebaek_slide_1.jpg',
      photoArchiveTag: 'COURSE ARCHIVE',
      photoTrailTag: `${act.title} · ${act.distance}`,
      targetSession: `${act.title} ${act.code} - ${act.keyPoints}`,
    };
    const nextList = [...joinNoticesList, importedSession];
    setData((prev) => ({
      ...prev,
      joinNotice: nextList.find((n) => n.isActive) || nextList[0],
      joinNotices: nextList,
    }));
    setSaveStatus(`"${act.title}" 세션이 모집 목록에 추가되었습니다. [전체 저장]을 눌러 확정하세요.`);
  };

  const handleMoveJoinSession = (index: number, direction: 'up' | 'down') => {
    const newIdx = direction === 'up' ? index - 1 : index + 1;
    if (newIdx < 0 || newIdx >= joinNoticesList.length) return;
    const nextList = [...joinNoticesList];
    const temp = nextList[index];
    nextList[index] = nextList[newIdx];
    nextList[newIdx] = temp;
    setData((prev) => ({
      ...prev,
      joinNotice: nextList.find((n) => n.isActive) || nextList[0],
      joinNotices: nextList,
    }));
  };

  const handleDeleteJoinSession = (id: string, title: string) => {
    if (joinNoticesList.length <= 1) {
      alert('모집 세션은 최소 1개 이상 유지되어야 합니다.');
      return;
    }
    if (!window.confirm(`"${title}" 모집 세션을 삭제하시겠습니까?`)) return;
    const nextList = joinNoticesList.filter((item) => item.id !== id);
    setData((prev) => ({
      ...prev,
      joinNotice: nextList.find((n) => n.isActive) || nextList[0],
      joinNotices: nextList,
    }));
    setSaveStatus('모집 세션이 삭제되었습니다. [전체 저장]을 눌러 확정하세요.');
  };

  const activeJoinCount = joinNoticesList.filter((s) => s.isActive).length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-black/95 backdrop-blur-md flex flex-col font-sans text-white overflow-hidden"
    >
      {/* ==================================================================== */}
      {/* TOP BAR: Console Control Header */}
      {/* ==================================================================== */}
      <header className="border-b border-white/20 bg-black px-4 sm:px-8 py-3.5 flex items-center justify-between gap-4 shrink-0">
        <div>
          <h2 className="text-sm sm:text-base font-syne font-bold uppercase tracking-tight text-white flex items-center gap-2.5">
            <span>NAGA™ MANAGEMENT CONSOLE</span>
            <span className="text-[10px] font-mono tracking-widest text-white/70 border border-white/30 px-2 py-0.5 bg-white/5">
              ADMIN
            </span>
          </h2>
          <p className="text-[10px] sm:text-[11px] font-mono text-white/50 tracking-wider mt-0.5">
            액티비티 · 히어로 슬라이드 · 리커버리 · 다중 세션 모집 통합 관리
          </p>
        </div>

        {/* Global Action Buttons */}
        <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap justify-end">
          <button
            type="button"
            onClick={() => setIsGitHubSettingsOpen((prev) => !prev)}
            title="GitHub 저장소 연동 설정"
            className={`px-3 py-2 font-mono text-xs tracking-[0.12em] uppercase transition-colors flex items-center gap-1.5 border whitespace-nowrap shrink-0 ${
              ghConfigured
                ? 'border-white/50 bg-white/10 text-white hover:bg-white hover:text-black'
                : 'border-white/25 text-white/70 hover:text-white hover:border-white'
            }`}
          >
            <KeyRound size={13} />
            <span>{ghConfigured ? 'GITHUB API ✓' : 'GITHUB API'}</span>
          </button>

          <button
            onClick={handleSaveAll}
            disabled={isSaving}
            className="px-3.5 sm:px-5 py-2 bg-white text-black font-mono text-xs font-bold tracking-[0.18em] uppercase hover:bg-white/90 disabled:opacity-50 transition-all flex items-center gap-2 border border-white active:scale-95 whitespace-nowrap shrink-0"
          >
            <Save size={14} />
            <span>{isSaving ? 'SAVING...' : 'SAVE ALL (전체 저장)'}</span>
          </button>

          <button
            onClick={handleResetToDefault}
            title="초기 기본 데이터로 되돌리기"
            className="p-2 border border-white/20 text-white/60 hover:text-white hover:border-white text-xs transition-colors"
          >
            <RotateCcw size={15} />
          </button>

          <button
            onClick={onLogout}
            title="관리자 로그아웃"
            className="flex items-center gap-1.5 px-3 py-2 border border-white/20 text-white/70 hover:text-white hover:border-white text-xs font-mono tracking-wider uppercase transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut size={14} />
            <span className="hidden sm:inline">LOGOUT</span>
          </button>

          <button
            onClick={onClose}
            aria-label="닫기"
            className="w-9 h-9 border border-white/20 hover:border-white flex items-center justify-center text-white/70 hover:text-white transition-colors shrink-0"
          >
            <X size={18} />
          </button>
        </div>
      </header>

      {/* Collapsible GitHub Direct REST API Config Panel (for github.io serverless persistence) */}
      {isGitHubSettingsOpen && (
        <form
          onSubmit={handleSaveGitHubSettings}
          className="border-b border-white/25 bg-neutral-950 px-4 sm:px-8 py-4 shrink-0 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-mono font-bold tracking-[0.16em] uppercase text-white flex items-center gap-2">
                <KeyRound size={13} />
                <span>GITHUB DIRECT API SETTINGS (정적 호스팅 / GITHUB.IO 직접 연동)</span>
              </h3>
              <p className="text-[11px] font-mono text-white/50 mt-0.5">
                Token은 현재 브라우저에만 저장되며, 사진 업로드와 콘텐츠 저장이 GitHub 저장소에 바로 반영됩니다.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsGitHubSettingsOpen(false)}
              className="text-[11px] font-mono text-white/50 hover:text-white self-end sm:self-center"
            >
              [ 닫기 ]
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 font-mono text-xs items-end">
            <div className="sm:col-span-5">
              <label className="block text-[10px] text-white/55 mb-1 uppercase tracking-wider">
                Personal Access Token (repo 권한 · ghp_...)
              </label>
              <div className="relative flex items-center">
                <input
                  type={showGhToken ? 'text' : 'password'}
                  value={ghConfig.token}
                  onChange={(e) => setGhConfig((prev) => ({ ...prev, token: e.target.value }))}
                  placeholder="ghp_xxxxxxxxxxxxxxxxxxxx"
                  autoComplete="off"
                  className="w-full bg-black border border-white/30 focus:border-white p-2 pr-9 text-white text-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowGhToken((prev) => !prev)}
                  className="absolute right-2 text-white/50 hover:text-white"
                  aria-label="토큰 보기 토글"
                >
                  {showGhToken ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </div>

            <div className="sm:col-span-3">
              <label className="block text-[10px] text-white/55 mb-1 uppercase tracking-wider">
                Repository (owner/repo)
              </label>
              <input
                type="text"
                value={ghConfig.repo}
                onChange={(e) => setGhConfig((prev) => ({ ...prev, repo: e.target.value }))}
                placeholder="jwygallery/NAGA"
                className="w-full bg-black border border-white/30 focus:border-white p-2 text-white text-xs"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[10px] text-white/55 mb-1 uppercase tracking-wider">
                Branch
              </label>
              <input
                type="text"
                value={ghConfig.branch}
                onChange={(e) => setGhConfig((prev) => ({ ...prev, branch: e.target.value }))}
                placeholder="main"
                className="w-full bg-black border border-white/30 focus:border-white p-2 text-white text-xs"
              />
            </div>

            <div className="sm:col-span-2 flex items-center gap-1.5">
              <button
                type="submit"
                className="flex-1 py-2 px-3 bg-white text-black font-bold uppercase tracking-wider hover:bg-white/90 border border-white text-xs transition-colors"
              >
                설정 저장
              </button>
              <button
                type="button"
                onClick={handleClearGitHubSettings}
                title="저장된 토큰 초기화"
                className="py-2 px-2.5 border border-white/25 text-white/60 hover:text-white hover:border-white text-xs transition-colors"
              >
                초기화
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Save Notification Banner */}
      {saveStatus && (
        <div className="bg-white/10 border-b border-white/20 px-4 py-2 text-xs font-mono tracking-wider text-center text-white flex items-center justify-center gap-2">
          <Sparkles size={13} className="text-white" />
          <span>{saveStatus}</span>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TABS NAVIGATION */}
      {/* ==================================================================== */}
      <div className="border-b border-white/15 bg-white/5 px-4 sm:px-8 py-2 flex items-center gap-2 sm:gap-3 overflow-x-auto shrink-0 font-mono text-xs tracking-[0.15em] uppercase">
        <button
          onClick={() => {
            setActiveTab('activities');
            setIsCreatingNewActivity(false);
            setEditingActivityId(null);
          }}
          className={`px-3.5 py-2 border transition-all whitespace-nowrap shrink-0 ${
            activeTab === 'activities'
              ? 'bg-white text-black font-bold border-white'
              : 'border-transparent text-white/70 hover:text-white hover:border-white/30'
          }`}
        >
          1. ACTIVITIES ({data.activities.length})
        </button>
        <button
          onClick={() => setActiveTab('hero')}
          className={`px-3.5 py-2 border transition-all whitespace-nowrap shrink-0 ${
            activeTab === 'hero'
              ? 'bg-white text-black font-bold border-white'
              : 'border-transparent text-white/70 hover:text-white hover:border-white/30'
          }`}
        >
          2. HERO SLIDES ({data.heroSlides.length})
        </button>
        <button
          onClick={() => setActiveTab('products')}
          className={`px-3.5 py-2 border transition-all whitespace-nowrap shrink-0 ${
            activeTab === 'products'
              ? 'bg-white text-black font-bold border-white'
              : 'border-transparent text-white/70 hover:text-white hover:border-white/30'
          }`}
        >
          3. RECOVERY ({data.products.length})
        </button>
        <button
          onClick={() => setActiveTab('notice')}
          className={`px-3.5 py-2 border transition-all whitespace-nowrap shrink-0 ${
            activeTab === 'notice'
              ? 'bg-white text-black font-bold border-white'
              : 'border-transparent text-white/70 hover:text-white hover:border-white/30'
          }`}
        >
          4. JOIN SESSIONS (모집중 {activeJoinCount} / 전체 {joinNoticesList.length})
        </button>
      </div>

      {/* ==================================================================== */}
      {/* MAIN VIEWPORT: TAB CONTENT */}
      {/* ==================================================================== */}
      <main className="flex-1 overflow-y-auto p-4 sm:p-8 max-w-7xl w-full mx-auto space-y-6">
        {/* ================================================================== */}
        {/* TAB 1: ACTIVITIES */}
        {/* ================================================================== */}
        {activeTab === 'activities' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/20 pb-4">
              <div>
                <h3 className="text-xl sm:text-2xl font-syne font-bold uppercase tracking-tight text-white">
                  ACTIVITIES BLOG EDITOR
                </h3>
                <p className="text-xs font-mono text-white/50 tracking-wider mt-1">
                  각 액티비티의 [로케이션 · 누적고도 · 이동거리]와 클릭 시 스크롤하며 읽는 [본문(사진+글 자유 배치)]을 블로그 형식으로 관리합니다.
                </p>
              </div>
              {!isCreatingNewActivity && !editingActivityId && (
                <button
                  onClick={handleStartCreateActivity}
                  className="px-4 py-2.5 bg-white text-black font-mono text-xs font-bold tracking-[0.2em] uppercase hover:bg-white/90 transition-all flex items-center gap-2 border border-white self-start sm:self-auto whitespace-nowrap shrink-0"
                >
                  <Plus size={15} />
                  <span>새 액티비티 글 작성</span>
                </button>
              )}
            </div>

            {/* CREATE / EDIT ACTIVITY BLOG FORM */}
            {(isCreatingNewActivity || editingActivityId) && (() => {
              const activityBlocks = getActivityBlocks(activityForm);
              return (
                <div className="border border-white/40 bg-black p-4 sm:p-6 space-y-6">
                  <div className="flex items-center justify-between border-b border-white/20 pb-3.5 gap-3 flex-wrap">
                    <span className="text-xs font-mono font-bold tracking-[0.2em] text-white uppercase flex items-center gap-2">
                      <Edit2 size={14} />
                      {isCreatingNewActivity ? '새 액티비티 블로그 글 작성' : '액티비티 블로그 글 수정'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setIsCreatingNewActivity(false);
                        setEditingActivityId(null);
                      }}
                      className="text-xs font-mono text-white/60 hover:text-white uppercase tracking-wider"
                    >
                      [ 닫기 취소 ]
                    </button>
                  </div>

                  {/* SECTION 1: HEADER & SPECS (제목 · 날짜 · 로케이션 · 누적고도 · 이동거리) */}
                  <div className="border border-white/20 bg-white/[0.02] p-4 sm:p-5 space-y-4 font-mono text-xs">
                    <div className="border-b border-white/15 pb-2">
                      <span className="font-mono text-xs font-bold tracking-[0.18em] text-white uppercase">
                        1. 기본 정보 및 코스 스펙 (로케이션 · 누적고도 · 이동거리)
                      </span>
                      <p className="text-[11px] font-mono text-white/45 mt-0.5">
                        액티비티 목록 카드와 블로그 글 상단 헤더에 표시되는 핵심 정보입니다.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      <div>
                        <label className="block text-white/65 mb-1">일정 형태</label>
                        <select
                          value={
                            activityForm.code === '[ARCHIVE]' || activityForm.code === '[UPCOMING]'
                              ? activityForm.code
                              : activityForm.code || '[UPCOMING]'
                          }
                          onChange={(e) => updateActivityForm({ code: e.target.value })}
                          className="w-full bg-black border border-white/30 focus:border-white p-2.5 text-white"
                        >
                          <option value="[UPCOMING]">UPCOMING</option>
                          <option value="[ARCHIVE]">ARCHIVE</option>
                          {activityForm.code &&
                            activityForm.code !== '[UPCOMING]' &&
                            activityForm.code !== '[ARCHIVE]' && (
                              <option value={activityForm.code}>{activityForm.code}</option>
                            )}
                        </select>
                      </div>
                      <div>
                        <label className="block text-white/65 mb-1">일정 날짜 (DATE)</label>
                        <input
                          type="text"
                          value={activityForm.date || ''}
                          onChange={(e) => updateActivityForm({ date: e.target.value })}
                          placeholder="예: JUL, 2027"
                          className="w-full bg-black border border-white/30 focus:border-white p-2.5 text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-white font-bold mb-1">이동거리 (DISTANCE)</label>
                        <input
                          type="text"
                          value={activityForm.distance || ''}
                          onChange={(e) => updateActivityForm({ distance: e.target.value })}
                          placeholder="예: 20km"
                          className="w-full bg-black border border-white/35 focus:border-white p-2.5 text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-white font-bold mb-1">누적고도 (ELEVATION)</label>
                        <input
                          type="text"
                          value={activityForm.elevation || ''}
                          onChange={(e) => updateActivityForm({ elevation: e.target.value })}
                          placeholder="예: +2,000m 누적고도"
                          className="w-full bg-black border border-white/35 focus:border-white p-2.5 text-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-white font-bold mb-1">제목 (TITLE)</label>
                      <input
                        type="text"
                        value={activityForm.title || ''}
                        onChange={(e) => updateActivityForm({ title: e.target.value })}
                        placeholder="예: 2027 SEOUL DO-BUK MAIN CHALLENGE"
                        className="w-full bg-black border border-white/35 focus:border-white p-3 text-white text-sm sm:text-base font-syne font-bold"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-white font-bold mb-1">로케이션 (LOCATION)</label>
                        <input
                          type="text"
                          value={activityForm.location || ''}
                          onChange={(e) => updateActivityForm({ location: e.target.value })}
                          placeholder="예: 도봉산 ~ 북한산 종주 트레일"
                          className="w-full bg-black border border-white/35 focus:border-white p-2.5 text-white font-sans"
                        />
                      </div>
                      <div>
                        <label className="block text-white/65 mb-1">목록 한줄 요약 (KEY POINTS · 선택)</label>
                        <input
                          type="text"
                          value={activityForm.keyPoints || ''}
                          onChange={(e) => updateActivityForm({ keyPoints: e.target.value })}
                          placeholder="예: 서울 최고봉 북한산과 도봉산 등반"
                          className="w-full bg-black border border-white/30 focus:border-white p-2.5 text-white font-sans"
                        />
                      </div>
                    </div>
                  </div>

                  {/* SECTION 2: BLOG BODY BLOCKS (본문 — 사진과 글 자유 배치) */}
                  <div className="border border-white/20 bg-white/[0.01] p-4 sm:p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/15 pb-3">
                      <div>
                        <span className="font-mono text-xs font-bold tracking-[0.18em] text-white uppercase block">
                          2. 본문 구성 (BODY · 사진과 글을 원하는 순서대로 배치)
                        </span>
                        <p className="text-[11px] font-mono text-white/45 mt-0.5">
                          리커버리 블로그와 동일하게 위에서 아래로 스크롤되는 순서 그대로 사진 블록과 글 블록을 배치하세요.
                        </p>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => handleAddActivityBlock('text')}
                          className="px-3 py-2 bg-white text-black hover:bg-white/90 font-mono text-[11px] font-bold tracking-[0.12em] uppercase transition-colors flex items-center gap-1.5 border border-white"
                        >
                          <Plus size={13} />
                          <span>+ 글(텍스트) 블록 추가</span>
                        </button>

                        <label className="px-3 py-2 bg-white/10 hover:bg-white hover:text-black text-white font-mono text-[11px] font-bold tracking-[0.12em] uppercase cursor-pointer transition-colors flex items-center gap-1.5 border border-white/40">
                          <Upload size={13} />
                          <span>
                            {uploadingField === 'act-add-block-img'
                              ? '사진 업로드 중...'
                              : '+ 사진 업로드로 블록 추가'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            className="sr-only"
                            onChange={(e) =>
                              handleFileUpload(
                                e,
                                (newUrl) => handleAddActivityBlock('image', newUrl),
                                'act-add-block-img'
                              )
                            }
                          />
                        </label>
                      </div>
                    </div>

                    {/* Sequential Blocks List */}
                    <div className="space-y-4">
                      {activityBlocks.map((block, blockIdx) => {
                        const blockFieldKey = `act-block-${blockIdx}`;
                        return (
                          <div
                            key={block.id || blockIdx}
                            className="border border-white/25 bg-black p-3.5 sm:p-4 space-y-3"
                          >
                            {/* Block Top Bar */}
                            <div className="flex items-center justify-between gap-2 flex-wrap border-b border-white/10 pb-2.5">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-[11px] font-bold text-white/80 tracking-[0.15em] tabular-nums">
                                  #{String(blockIdx + 1).padStart(2, '0')}
                                </span>
                                <span
                                  className={`font-mono text-[10px] px-2 py-0.5 border uppercase tracking-wider ${
                                    block.type === 'image'
                                      ? 'border-white/50 bg-white/10 text-white font-bold'
                                      : 'border-white/30 bg-white/[0.03] text-white/80'
                                  }`}
                                >
                                  {block.type === 'image' ? '사진 (PHOTO)' : '글 (TEXT)'}
                                </span>
                              </div>

                              <div className="flex items-center gap-1.5 font-mono text-[11px] flex-wrap">
                                <button
                                  type="button"
                                  onClick={() => handleMoveActivityBlock(blockIdx, 'up')}
                                  disabled={blockIdx === 0}
                                  title="위 순서로 이동"
                                  className="p-1 border border-white/25 hover:border-white disabled:opacity-30 text-white transition-colors"
                                >
                                  <ArrowUp size={13} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleMoveActivityBlock(blockIdx, 'down')}
                                  disabled={blockIdx === activityBlocks.length - 1}
                                  title="아래 순서로 이동"
                                  className="p-1 border border-white/25 hover:border-white disabled:opacity-30 text-white transition-colors"
                                >
                                  <ArrowDown size={13} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteActivityBlock(blockIdx)}
                                  title="이 블록 삭제"
                                  className="p-1 border border-red-500/40 text-red-400 hover:bg-red-950/60 transition-colors"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </div>

                            {/* Block Content Editor */}
                            {block.type === 'text' ? (
                              <div>
                                <textarea
                                  rows={4}
                                  value={block.content}
                                  onChange={(e) =>
                                    handleUpdateActivityBlock(blockIdx, {
                                      content: e.target.value,
                                    })
                                  }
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
                                      onChange={(e) =>
                                        handleUpdateActivityBlock(blockIdx, {
                                          caption: e.target.value,
                                        })
                                      }
                                      placeholder="예: 백운대 정상 능선 구간"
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
                                      onChange={(e) =>
                                        handleFileUpload(
                                          e,
                                          (newUrl) =>
                                            handleUpdateActivityBlock(blockIdx, {
                                              content: newUrl,
                                            }),
                                          blockFieldKey
                                        )
                                      }
                                    />
                                  </label>

                                  <div>
                                    <label className="block text-[10px] text-white/40 mb-1">
                                      이미지 경로 직접 입력 (선택)
                                    </label>
                                    <input
                                      type="text"
                                      value={block.content}
                                      onChange={(e) =>
                                        handleUpdateActivityBlock(blockIdx, {
                                          content: e.target.value,
                                        })
                                      }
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
                        onClick={() => handleAddActivityBlock('text')}
                        className="px-4 py-2.5 bg-white text-black hover:bg-white/90 font-mono text-xs font-bold tracking-[0.14em] uppercase transition-colors flex items-center gap-1.5 border border-white"
                      >
                        <Plus size={14} />
                        <span>+ 본문 하단에 글(텍스트) 추가</span>
                      </button>

                      <label className="px-4 py-2.5 bg-white/10 hover:bg-white hover:text-black text-white font-mono text-xs font-bold tracking-[0.14em] uppercase cursor-pointer transition-colors flex items-center gap-1.5 border border-white/40">
                        <Upload size={14} />
                        <span>
                          {uploadingField === 'act-add-block-img-bottom'
                            ? '사진 업로드 중...'
                            : '+ 본문 하단에 사진 업로드 추가'}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          className="sr-only"
                          onChange={(e) =>
                            handleFileUpload(
                              e,
                              (newUrl) => handleAddActivityBlock('image', newUrl),
                              'act-add-block-img-bottom'
                            )
                          }
                        />
                      </label>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 pt-3 border-t border-white/20">
                    <button
                      type="button"
                      onClick={handleSaveActivityForm}
                      className="px-5 py-2.5 bg-white text-black font-mono text-xs font-bold tracking-[0.2em] uppercase hover:bg-white/90 transition-all flex items-center gap-2 border border-white"
                    >
                      <Check size={14} />
                      <span>{isCreatingNewActivity ? '새 액티비티 추가' : '수정 완료'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsCreatingNewActivity(false);
                        setEditingActivityId(null);
                      }}
                      className="px-4 py-2.5 border border-white/20 text-white/70 hover:text-white font-mono text-xs uppercase transition-colors"
                    >
                      취소
                    </button>
                  </div>
                </div>
              );
            })()}

            {/* ACTIVITIES LIST */}
            <div className="space-y-3">
              {data.activities.map((act, index) => {
                const actBlockCount = getActivityBlocks(act).length;
                return (
                <div
                  key={act.id}
                  className="border border-white/20 hover:border-white/50 bg-black p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 transition-all"
                >
                  <div className="flex-1 space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap font-mono text-xs">
                      <span className="border border-white/40 px-2 py-0.5 text-white font-bold bg-white/5">
                        {act.code}
                      </span>
                      <span className="text-white/60">{act.date}</span>
                      <span className="text-white/40">·</span>
                      <span className="text-white/60">{act.distance}</span>
                      <span className="text-white/40">·</span>
                      <span className="text-white/60">{act.elevation}</span>
                    </div>

                    <h4 className="text-base sm:text-lg font-syne font-bold text-white uppercase tracking-tight">
                      {act.title}
                    </h4>

                    <p className="text-xs font-mono text-white/70 line-clamp-1">
                      {act.location}
                      {act.keyPoints ? ` · ${act.keyPoints}` : ''}
                    </p>

                    <div className="flex items-center gap-2 flex-wrap pt-1">
                      {(act.images || []).map((img, i) => (
                        <div
                          key={i}
                          className="w-14 h-10 border border-white/20 bg-neutral-900 overflow-hidden shrink-0"
                        >
                          <img src={resolveAssetUrl(img)} alt={`Preview ${i + 1}`} className="w-full h-full object-cover" />
                        </div>
                      ))}
                      <span className="text-[10px] font-mono text-white/45">
                        본문 블록 {actBlockCount}개 · 사진 {act.images?.length || 0}장
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 self-end md:self-center font-mono text-xs shrink-0">
                    <button
                      onClick={() => handleMoveActivity(index, 'up')}
                      disabled={index === 0}
                      title="위로 이동 (순서 변경)"
                      className="p-2 border border-white/20 hover:border-white disabled:opacity-30 disabled:border-white/10 text-white transition-colors"
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      onClick={() => handleMoveActivity(index, 'down')}
                      disabled={index === data.activities.length - 1}
                      title="아래로 이동 (순서 변경)"
                      className="p-2 border border-white/20 hover:border-white disabled:opacity-30 disabled:border-white/10 text-white transition-colors"
                    >
                      <ArrowDown size={14} />
                    </button>
                    <button
                      onClick={() => handleStartEditActivity(act)}
                      className="px-3 py-2 border border-white/40 hover:border-white text-white hover:bg-white hover:text-black uppercase tracking-wider flex items-center gap-1.5 transition-colors"
                    >
                      <Edit2 size={13} />
                      <span>수정</span>
                    </button>
                    <button
                      onClick={() => handleDeleteActivity(act.id, act.title)}
                      className="px-2.5 py-2 border border-red-500/40 text-red-400 hover:bg-red-950/60 transition-colors"
                      title="삭제"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ================================================================== */}
        {/* TAB 2: HERO BANNER SLIDES (단순 사진 전시 전용 관리: 제목/소제목 없음) */}
        {/* ================================================================== */}
        {activeTab === 'hero' && (
          <div className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/20 pb-4">
              <div>
                <h3 className="text-xl sm:text-2xl font-syne font-bold uppercase tracking-tight text-white">
                  HERO BANNER PHOTO EXHIBITION
                </h3>
                <p className="text-xs font-mono text-white/50 tracking-wider mt-1">
                  메인 화면에 전시되는 히어로 슬라이드 전용 사진 아카이브입니다 (가로 4:3 비율 권장). 세션과 무관하게 순수 사진 전시용으로만 관리됩니다.
                </p>
              </div>
              <div className="flex items-center gap-2.5 flex-wrap">
                {/* Direct Photo Upload to Add New Hero Slide */}
                <label className="px-4 py-2.5 bg-white text-black font-mono text-xs font-bold tracking-[0.18em] uppercase hover:bg-white/90 transition-all flex items-center gap-2 border border-white cursor-pointer whitespace-nowrap shrink-0">
                  <Upload size={14} />
                  <span>
                    {uploadingField === 'new-hero-slide'
                      ? '사진 업로드 중...'
                      : '+ 사진 업로드로 새 슬라이드 추가'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) =>
                      handleFileUpload(
                        e,
                        (newUrl) => handleAddHeroSlideWithImage(newUrl),
                        'new-hero-slide'
                      )
                    }
                  />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {data.heroSlides.map((slide, idx) => (
                <div key={slide.id} className="border border-white/20 bg-black p-4 space-y-3.5">
                  <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                    <span className="font-mono text-xs font-bold text-white tracking-[0.2em]">
                      PHOTO #{String(idx + 1).padStart(2, '0')} / {String(data.heroSlides.length).padStart(2, '0')}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => handleMoveHeroSlide(idx, 'up')}
                        disabled={idx === 0}
                        title="앞 순서로 이동"
                        className="p-1.5 border border-white/20 hover:border-white disabled:opacity-30 text-white transition-colors"
                      >
                        <ArrowUp size={13} />
                      </button>
                      <button
                        onClick={() => handleMoveHeroSlide(idx, 'down')}
                        disabled={idx === data.heroSlides.length - 1}
                        title="뒤 순서로 이동"
                        className="p-1.5 border border-white/20 hover:border-white disabled:opacity-30 text-white transition-colors"
                      >
                        <ArrowDown size={13} />
                      </button>
                      <button
                        onClick={() => handleDeleteHeroSlide(slide.id)}
                        className="p-1.5 border border-red-500/40 text-red-400 hover:bg-red-950/60 transition-colors"
                        title="슬라이드 삭제"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  {/* Slide Image Preview (4:3) */}
                  <div className="relative aspect-[4/3] bg-neutral-900 border border-white/20 overflow-hidden">
                    <img
                      src={resolveAssetUrl(slide.image)}
                      alt={`Hero Exhibition Photo ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                  </div>

                  {/* Local File Upload for Replacing Slide Photo */}
                  <label className="block w-full py-2.5 px-3 bg-white/10 hover:bg-white hover:text-black border border-white/30 text-center font-mono text-xs tracking-[0.15em] uppercase cursor-pointer transition-colors">
                    <span>
                      {uploadingField === `hero-${slide.id}`
                        ? '업로드 중...'
                        : '내 기기에서 이 전시 사진 변경'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) =>
                        handleFileUpload(
                          e,
                          (newUrl) => handleUpdateHeroSlide(slide.id, { image: newUrl }),
                          `hero-${slide.id}`
                        )
                      }
                    />
                  </label>

                  <div className="font-mono text-xs">
                    <label className="block text-white/40 mb-1 text-[10px]">
                      이미지 파일 경로 직접 입력 (선택)
                    </label>
                    <input
                      type="text"
                      value={slide.image}
                      onChange={(e) => handleUpdateHeroSlide(slide.id, { image: e.target.value })}
                      className="w-full bg-black border border-white/20 p-1.5 text-[11px] text-white/70"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ================================================================== */}
        {/* TAB 3: RECOVERY BLOG POST EDITOR (대표사진 · 제목 · 날짜 입력 · 본문 블록 배치) */}
        {/* ================================================================== */}
        {activeTab === 'products' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/20 pb-4">
              <div>
                <h3 className="text-xl sm:text-2xl font-syne font-bold uppercase tracking-tight text-white">
                  RECOVERY BLOG EDITOR
                </h3>
                <p className="text-xs font-mono text-white/50 tracking-wider mt-1">
                  리커버리 페이지 미리보기용 [대표사진 · 제목 · 작성 날짜]와 클릭 시 스크롤하며 읽는 [본문(사진+글 자유 배치)]을 블로그 형식으로 관리합니다.
                </p>
              </div>
              <button
                onClick={handleAddProduct}
                className="px-4 py-2.5 bg-white text-black font-mono text-xs font-bold tracking-[0.2em] uppercase hover:bg-white/90 transition-all flex items-center gap-2 border border-white whitespace-nowrap shrink-0"
              >
                <Plus size={15} />
                <span>+ 새 블로그 글 작성</span>
              </button>
            </div>

            <div className="space-y-10">
              {data.products.map((prod, prodIdx) => {
                const blocks = getProductBlocks(prod);
                const currentSubtitle =
                  prod.subtitle !== undefined
                    ? prod.subtitle
                    : prod.usage || prod.category || '';
                const coverUploadField = `prod-cover-${prod.id}`;

                return (
                  <div
                    key={prod.id}
                    className="border border-white/30 bg-black p-4 sm:p-6 space-y-6"
                  >
                    {/* Post Card Header */}
                    <div className="flex items-center justify-between border-b border-white/15 pb-3.5 gap-3 flex-wrap">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="font-mono text-xs text-black bg-white px-2.5 py-0.5 font-bold tracking-[0.15em] uppercase">
                          POST #{String(prodIdx + 1).padStart(2, '0')}
                        </span>
                        <span className="font-syne font-bold text-base sm:text-lg text-white">
                          {prod.name || '제목 없음'}
                        </span>
                        <span className="text-[11px] font-mono text-white/45">
                          (본문 블록 {blocks.length}개)
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 font-mono text-xs">
                        <button
                          type="button"
                          onClick={() => handleMoveProduct(prodIdx, 'up')}
                          disabled={prodIdx === 0}
                          title="포스트 순서 위로 이동"
                          className="p-1.5 border border-white/25 hover:border-white disabled:opacity-30 text-white transition-colors"
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveProduct(prodIdx, 'down')}
                          disabled={prodIdx === data.products.length - 1}
                          title="포스트 순서 아래로 이동"
                          className="p-1.5 border border-white/25 hover:border-white disabled:opacity-30 text-white transition-colors"
                        >
                          <ArrowDown size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteProduct(prod.id)}
                          className="px-2.5 py-1.5 border border-red-500/40 text-red-400 hover:bg-red-950/60 transition-colors flex items-center gap-1.5"
                          title="이 블로그 글 삭제"
                        >
                          <Trash2 size={13} />
                          <span>포스트 삭제</span>
                        </button>
                      </div>
                    </div>

                    {/* SECTION 1: PREVIEW & HEADER (대표사진 · 제목 · 날짜 입력) */}
                    <div className="border border-white/20 bg-white/[0.02] p-4 sm:p-5 space-y-4">
                      <div className="border-b border-white/15 pb-2">
                        <span className="font-mono text-xs font-bold tracking-[0.18em] text-white uppercase">
                          1. 미리보기 및 헤더 설정 (대표사진 · 제목 · 날짜 입력)
                        </span>
                        <p className="text-[11px] font-mono text-white/45 mt-0.5">
                          리커버리 페이지 첫 화면 카드에 대표사진과 제목, 작성 날짜가 표시되며, 글 상단 헤더에도 제목과 작성 날짜가 노출됩니다.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 font-mono text-xs">
                        {/* Left 4 Cols: Cover Photo (대표사진) */}
                        <div className="lg:col-span-4 space-y-2.5">
                          <label className="block text-white/70 font-bold uppercase tracking-wider">
                            대표 사진 (COVER PHOTO)
                          </label>
                          <div className="relative aspect-[4/3] bg-neutral-900 border border-white/25 overflow-hidden">
                            {prod.image ? (
                              <img
                                src={resolveAssetUrl(prod.image)}
                                alt={`${prod.name} 대표 사진`}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-white/30">
                                대표 사진 없음
                              </div>
                            )}
                          </div>

                          <label className="block w-full py-2 px-3 bg-white/10 hover:bg-white hover:text-black border border-white/30 text-center font-mono text-[11px] uppercase cursor-pointer transition-colors">
                            <span>
                              {uploadingField === coverUploadField
                                ? '업로드 중...'
                                : '내 기기에서 대표 사진 변경'}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              className="sr-only"
                              onChange={(e) =>
                                handleFileUpload(
                                  e,
                                  (newUrl) =>
                                    handleUpdateProduct(prod.id, { image: newUrl }),
                                  coverUploadField
                                )
                              }
                            />
                          </label>

                          <input
                            type="text"
                            value={prod.image || ''}
                            onChange={(e) =>
                              handleUpdateProduct(prod.id, { image: e.target.value })
                            }
                            placeholder="/uploads/cover.jpg or URL"
                            className="w-full bg-black border border-white/20 p-1.5 text-[10px] text-white/70"
                          />
                        </div>

                        {/* Right 8 Cols: Title (제목) & Date (날짜 입력) */}
                        <div className="lg:col-span-8 space-y-4 flex flex-col justify-center">
                          <div>
                            <label className="block text-white font-bold mb-1.5">
                              제목 (TITLE)
                            </label>
                            <input
                              type="text"
                              value={prod.name}
                              onChange={(e) =>
                                handleUpdateProduct(prod.id, { name: e.target.value })
                              }
                              placeholder="예: 더 단백 / CU 편의점 닭가슴살 5종 비교"
                              className="w-full bg-black border border-white/35 focus:border-white p-3 text-white text-base font-syne font-bold"
                            />
                          </div>

                          <div>
                            <label className="block text-white font-bold mb-1.5">
                              날짜 입력 (DATE)
                            </label>
                            <textarea
                              rows={2}
                              value={currentSubtitle}
                              onChange={(e) => {
                                const val = e.target.value;
                                handleUpdateProduct(prod.id, {
                                  subtitle: val,
                                  usage: val,
                                  category: val,
                                });
                              }}
                              placeholder="예: 2026.11.13"
                              className="w-full bg-black border border-white/35 focus:border-white p-3 text-white text-xs sm:text-sm font-sans resize-none leading-relaxed"
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* SECTION 2: BLOG BODY BLOCKS (본문 — 사진과 글 자유 배치) */}
                    <div className="border border-white/20 bg-white/[0.01] p-4 sm:p-5 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/15 pb-3">
                        <div>
                          <span className="font-mono text-xs font-bold tracking-[0.18em] text-white uppercase block">
                            2. 본문 구성 (BODY · 사진과 글을 원하는 순서대로 배치)
                          </span>
                          <p className="text-[11px] font-mono text-white/45 mt-0.5">
                            블로그 글을 읽을 때 위에서 아래로 스크롤되는 순서 그대로 사진 블록과 글 블록을 배치하세요.
                          </p>
                        </div>

                        {/* Top Quick Add Block Buttons */}
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => handleAddProductBlock(prod.id, 'text')}
                            className="px-3 py-2 bg-white text-black hover:bg-white/90 font-mono text-[11px] font-bold tracking-[0.12em] uppercase transition-colors flex items-center gap-1.5 border border-white"
                          >
                            <Plus size={13} />
                            <span>+ 글(텍스트) 블록 추가</span>
                          </button>

                          <label className="px-3 py-2 bg-white/10 hover:bg-white hover:text-black text-white font-mono text-[11px] font-bold tracking-[0.12em] uppercase cursor-pointer transition-colors flex items-center gap-1.5 border border-white/40">
                            <Upload size={13} />
                            <span>
                              {uploadingField === `prod-add-block-img-${prod.id}`
                                ? '사진 업로드 중...'
                                : '+ 사진 업로드로 블록 추가'}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              className="sr-only"
                              onChange={(e) =>
                                handleFileUpload(
                                  e,
                                  (newUrl) =>
                                    handleAddProductBlock(prod.id, 'image', newUrl),
                                  `prod-add-block-img-${prod.id}`
                                )
                              }
                            />
                          </label>
                        </div>
                      </div>

                      {/* Sequential Blocks List */}
                      <div className="space-y-4">
                        {blocks.map((block, blockIdx) => {
                          const blockFieldKey = `prod-${prod.id}-block-${blockIdx}`;
                          return (
                            <div
                              key={block.id || blockIdx}
                              className="border border-white/25 bg-black p-3.5 sm:p-4 space-y-3"
                            >
                              {/* Block Top Bar: Index, Type Badge, Reorder & Delete */}
                              <div className="flex items-center justify-between gap-2 flex-wrap border-b border-white/10 pb-2.5">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-[11px] font-bold text-white/80 tracking-[0.15em]">
                                    #{String(blockIdx + 1).padStart(2, '0')}
                                  </span>
                                  <span
                                    className={`font-mono text-[10px] px-2 py-0.5 border uppercase tracking-wider ${
                                      block.type === 'image'
                                        ? 'border-white/50 bg-white/10 text-white font-bold'
                                        : 'border-white/30 bg-white/[0.03] text-white/80'
                                    }`}
                                  >
                                    {block.type === 'image' ? '사진 (PHOTO)' : '글 (TEXT)'}
                                  </span>
                                </div>

                                <div className="flex items-center gap-1.5 font-mono text-[11px] flex-wrap">

                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleMoveProductBlock(prod.id, blockIdx, 'up')
                                    }
                                    disabled={blockIdx === 0}
                                    title="위 순서로 이동"
                                    className="p-1 border border-white/25 hover:border-white disabled:opacity-30 text-white transition-colors"
                                  >
                                    <ArrowUp size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleMoveProductBlock(prod.id, blockIdx, 'down')
                                    }
                                    disabled={blockIdx === blocks.length - 1}
                                    title="아래 순서로 이동"
                                    className="p-1 border border-white/25 hover:border-white disabled:opacity-30 text-white transition-colors"
                                  >
                                    <ArrowDown size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleDeleteProductBlock(prod.id, blockIdx)
                                    }
                                    title="이 블록 삭제"
                                    className="p-1 border border-red-500/40 text-red-400 hover:bg-red-950/60 transition-colors"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                              </div>

                              {/* Block Content Editor */}
                              {block.type === 'text' ? (
                                <div>
                                  <textarea
                                    rows={4}
                                    value={block.content}
                                    onChange={(e) =>
                                      handleUpdateProductBlock(prod.id, blockIdx, {
                                        content: e.target.value,
                                      })
                                    }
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
                                        onChange={(e) =>
                                          handleUpdateProductBlock(prod.id, blockIdx, {
                                            caption: e.target.value,
                                          })
                                        }
                                        placeholder="예: 성분표 비교 / 1팩당 단백질 20g 함유"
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
                                        onChange={(e) =>
                                          handleFileUpload(
                                            e,
                                            (newUrl) =>
                                              handleUpdateProductBlock(
                                                prod.id,
                                                blockIdx,
                                                { content: newUrl }
                                              ),
                                            blockFieldKey
                                          )
                                        }
                                      />
                                    </label>

                                    <div>
                                      <label className="block text-[10px] text-white/40 mb-1">
                                        이미지 경로 직접 입력 (선택)
                                      </label>
                                      <input
                                        type="text"
                                        value={block.content}
                                        onChange={(e) =>
                                          handleUpdateProductBlock(prod.id, blockIdx, {
                                            content: e.target.value,
                                          })
                                        }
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
                          onClick={() => handleAddProductBlock(prod.id, 'text')}
                          className="px-4 py-2.5 bg-white text-black hover:bg-white/90 font-mono text-xs font-bold tracking-[0.14em] uppercase transition-colors flex items-center gap-1.5 border border-white"
                        >
                          <Plus size={14} />
                          <span>+ 본문 하단에 글(텍스트) 추가</span>
                        </button>

                        <label className="px-4 py-2.5 bg-white/10 hover:bg-white hover:text-black text-white font-mono text-xs font-bold tracking-[0.14em] uppercase cursor-pointer transition-colors flex items-center gap-1.5 border border-white/40">
                          <Upload size={14} />
                          <span>
                            {uploadingField === `prod-add-block-img-bottom-${prod.id}`
                              ? '사진 업로드 중...'
                              : '+ 본문 하단에 사진 업로드 추가'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            className="sr-only"
                            onChange={(e) =>
                              handleFileUpload(
                                e,
                                (newUrl) =>
                                  handleAddProductBlock(prod.id, 'image', newUrl),
                                `prod-add-block-img-bottom-${prod.id}`
                              )
                            }
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ================================================================== */}
        {/* TAB 4: MULTI-SESSION JOIN RECRUITMENT (동시 다중 세션 모집 관리) */}
        {/* ================================================================== */}
        {activeTab === 'notice' && (
          <div className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/20 pb-4">
              <div>
                <h3 className="text-xl sm:text-2xl font-syne font-bold uppercase tracking-tight text-white">
                  MULTI-SESSION RECRUITMENT (다중 세션 동시 모집 관리)
                </h3>
                <p className="text-xs font-mono text-white/50 tracking-wider mt-1">
                  여러 개의 모집 세션을 동시에 활성화하면 3. JOIN 페이지 상단에 탭으로 표시되어 참가자가 원하는 세션을 선택해 신청할 수 있습니다.
                </p>
              </div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <button
                  onClick={handleAddJoinSession}
                  className="px-4 py-2.5 bg-white text-black font-mono text-xs font-bold tracking-[0.18em] uppercase hover:bg-white/90 transition-all flex items-center gap-2 border border-white whitespace-nowrap shrink-0"
                >
                  <Plus size={15} />
                  <span>+ 새 모집 세션 추가</span>
                </button>
              </div>
            </div>

            {/* Quick Import from Existing Activities */}
            <div className="border border-white/15 bg-white/5 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="font-mono text-xs">
                <span className="text-white font-bold uppercase tracking-wider block">
                  QUICK IMPORT FROM ACTIVITIES (액티비티에서 모집 세션 즉시 생성)
                </span>
                <span className="text-white/50 text-[11px]">
                  등록된 액티비티의 제목·설명·코스 사진을 그대로 가져와 새로운 모집 세션 탭으로 추가합니다.
                </span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {data.activities.map((act) => (
                  <button
                    key={act.id}
                    type="button"
                    onClick={() => handleImportActivityToJoinSession(act)}
                    className="px-3 py-1.5 border border-white/30 hover:border-white bg-black hover:bg-white hover:text-black text-[11px] font-mono tracking-wider uppercase transition-colors flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <CopyPlus size={12} />
                    <span>{act.title}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Sessions Grid */}
            <div className="space-y-6">
              {joinNoticesList.map((session, idx) => (
                <div
                  key={session.id}
                  className={`border p-4 sm:p-6 space-y-5 transition-colors ${
                    session.isActive
                      ? 'border-white/50 bg-black'
                      : 'border-white/15 bg-black/50 opacity-75'
                  }`}
                >
                  {/* Session Card Top Header */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/15 pb-3.5">
                    <div className="flex items-center gap-3 flex-wrap">
                      <span className="font-mono text-xs font-bold tracking-[0.2em] text-white border border-white/30 px-2.5 py-1 bg-white/5">
                        SESSION #{String(idx + 1).padStart(2, '0')}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateJoinSession(session.id, { isActive: !session.isActive })
                        }
                        className={`px-3 py-1 font-mono text-xs font-bold tracking-[0.15em] uppercase border flex items-center gap-1.5 transition-colors ${
                          session.isActive
                            ? 'bg-white text-black border-white'
                            : 'bg-transparent text-white/50 border-white/25 hover:border-white/60 hover:text-white'
                        }`}
                      >
                        {session.isActive ? (
                          <>
                            <Eye size={13} />
                            <span>모집 활성화됨 (JOIN 탭 노출)</span>
                          </>
                        ) : (
                          <>
                            <EyeOff size={13} />
                            <span>모집 대기/숨김 (클릭하여 활성화)</span>
                          </>
                        )}
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 self-end sm:self-auto">
                      <button
                        type="button"
                        onClick={() => handleMoveJoinSession(idx, 'up')}
                        disabled={idx === 0}
                        title="탭 순서 위로 이동"
                        className="p-2 border border-white/20 hover:border-white disabled:opacity-30 text-white transition-colors"
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveJoinSession(idx, 'down')}
                        disabled={idx === joinNoticesList.length - 1}
                        title="탭 순서 아래로 이동"
                        className="p-2 border border-white/20 hover:border-white disabled:opacity-30 text-white transition-colors"
                      >
                        <ArrowDown size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteJoinSession(session.id, session.title)}
                        title="세션 삭제"
                        className="p-2 border border-red-500/40 text-red-400 hover:bg-red-950/60 transition-colors"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  {/* Form Fields + Photo Upload Split */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 font-mono text-xs">
                    {/* Left 7 cols: Text Details */}
                    <div className="lg:col-span-7 space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-white/50 mb-1">상단 일정 태그 (TAG)</label>
                          <input
                            type="text"
                            value={session.tag}
                            onChange={(e) =>
                              handleUpdateJoinSession(session.id, { tag: e.target.value })
                            }
                            placeholder="OPEN SESSION · 2027.06"
                            className="w-full bg-black border border-white/30 focus:border-white p-2.5 text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-white/50 mb-1">
                            신청서 자동 기입 세션명 (TARGET SESSION)
                          </label>
                          <input
                            type="text"
                            value={session.targetSession}
                            onChange={(e) =>
                              handleUpdateJoinSession(session.id, {
                                targetSession: e.target.value,
                              })
                            }
                            className="w-full bg-black border border-white/30 focus:border-white p-2.5 text-white"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-white/50 mb-1">
                          세션 타이틀 (JOIN 탭 이름 & 공지 제목)
                        </label>
                        <input
                          type="text"
                          value={session.title}
                          onChange={(e) =>
                            handleUpdateJoinSession(session.id, { title: e.target.value })
                          }
                          className="w-full bg-black border border-white/30 focus:border-white p-2.5 text-white text-sm font-syne font-bold"
                        />
                      </div>

                      <div>
                        <label className="block text-white/50 mb-1">소제목 (SUBTITLE)</label>
                        <input
                          type="text"
                          value={session.sub}
                          onChange={(e) =>
                            handleUpdateJoinSession(session.id, { sub: e.target.value })
                          }
                          className="w-full bg-black border border-white/30 focus:border-white p-2.5 text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-white/50 mb-1">
                          모집 안내 설명 (DESCRIPTION)
                        </label>
                        <textarea
                          rows={3}
                          value={session.description}
                          onChange={(e) =>
                            handleUpdateJoinSession(session.id, { description: e.target.value })
                          }
                          className="w-full bg-black border border-white/30 focus:border-white p-2.5 text-white resize-none"
                        />
                      </div>
                    </div>

                    {/* Right 5 cols: 4:3 Course Photo Preview & Upload */}
                    <div className="lg:col-span-5 space-y-3">
                      <span className="block text-white/60 uppercase tracking-wider">
                        세션 대표 사진 (PHOTOS · 4:3 비율)
                      </span>
                      <div className="relative aspect-[4/3] w-full bg-neutral-900 border border-white/20 overflow-hidden">
                        <img
                          src={resolveAssetUrl(session.coursePhoto)}
                          alt={session.title}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      <label className="block w-full py-2.5 px-3 bg-white/10 hover:bg-white hover:text-black border border-white/30 text-center font-mono text-xs tracking-[0.15em] uppercase cursor-pointer transition-colors">
                        <span>
                          {uploadingField === `notice-course-${session.id}`
                            ? '업로드 중...'
                            : '내 기기에서 이 세션 코스 사진 변경'}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          className="sr-only"
                          onChange={(e) =>
                            handleFileUpload(
                              e,
                              (newUrl) =>
                                handleUpdateJoinSession(session.id, { coursePhoto: newUrl }),
                              `notice-course-${session.id}`
                            )
                          }
                        />
                      </label>

                      <div>
                        <label className="block text-white/40 mb-1 text-[11px]">
                          사진 파일 경로 직접 입력
                        </label>
                        <input
                          type="text"
                          value={session.coursePhoto}
                          onChange={(e) =>
                            handleUpdateJoinSession(session.id, { coursePhoto: e.target.value })
                          }
                          className="w-full bg-black border border-white/20 p-2 text-[11px] text-white/70"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
