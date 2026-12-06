import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  ArrowRight,
  ShieldCheck,
  AlertCircle,
  Smartphone,
  Copy,
  Check,
  RefreshCw,
  Eye,
  EyeOff,
} from 'lucide-react';
import {
  cleanGitHubRepoInput,
  getApiBaseUrl,
  getGitHubDirectConfig,
  resolveApiUrl,
  saveGitHubDirectConfig,
} from '../githubDirect';

interface AdminLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoginSuccess: (token: string) => void;
}

type AuthMode = 'checking' | 'login' | 'setup' | 'github-static' | 'backend-error';

interface OtpSetupData {
  setupId: string;
  secret: string;
  qrDataUrl: string;
  issuer: string;
  account: string;
}

function formatBase32Groups(secret: string): string {
  return secret.replace(/(.{4})/g, '$1 ').trim();
}

export function AdminLoginModal({ isOpen, onClose, onLoginSuccess }: AdminLoginModalProps) {
  const [authMode, setAuthMode] = useState<AuthMode>('checking');
  const [otpCode, setOtpCode] = useState('');
  const [setupData, setSetupData] = useState<OtpSetupData | null>(null);
  const [isInitializingSetup, setIsInitializingSetup] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);

  // Static GitHub Pages fallback fields (when no backend server exists)
  const [staticRepo, setStaticRepo] = useState(() => getGitHubDirectConfig().repo);
  const [staticToken, setStaticToken] = useState('');
  const [showStaticToken, setShowStaticToken] = useState(false);

  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const otpInputRef = useRef<HTMLInputElement>(null);
  const tokenInputRef = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const initOtpSetup = useCallback(async () => {
    setIsInitializingSetup(true);
    setError('');
    try {
      const res = await fetch(resolveApiUrl('/api/auth/setup/init'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => ({}))) as Partial<OtpSetupData> & {
        success?: boolean;
        message?: string;
      };
      if (
        res.ok &&
        data.success &&
        data.setupId &&
        data.secret &&
        typeof data.qrDataUrl === 'string' &&
        data.qrDataUrl.startsWith('data:image/png;base64,')
      ) {
        setSetupData({
          setupId: data.setupId,
          secret: data.secret,
          qrDataUrl: data.qrDataUrl,
          issuer: data.issuer || 'NAGA Admin',
          account: data.account || 'admin',
        });
        setOtpCode('');
        return;
      }
      if (res.status === 403) {
        setAuthMode('login');
        setSetupData(null);
        return;
      }
      setError(data.message || 'QR 코드를 생성할 수 없습니다. 잠시 후 다시 시도해 주세요.');
    } catch {
      setError('인증 서버와 통신할 수 없습니다.');
    } finally {
      setIsInitializingSetup(false);
    }
  }, []);

  const checkAuthMode = useCallback(async (cancelledCheck?: () => boolean) => {
    setAuthMode('checking');
    setError('');
    try {
      const res = await fetch(resolveApiUrl(`/api/auth/status?t=${Date.now()}`), {
        cache: 'no-store',
      });
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const data = (await res.json()) as { success?: boolean; needsSetup?: boolean };
        if (!cancelledCheck?.()) {
          if (data?.needsSetup) {
            setAuthMode('setup');
            void initOtpSetup();
          } else {
            setAuthMode('login');
          }
        }
        return;
      }
    } catch {
      // Backend unreachable -> static hosting or CORS/URL issue
    }

    if (!cancelledCheck?.()) {
      if (getApiBaseUrl()) {
        setAuthMode('backend-error');
        setError(
          '백엔드 서버에 연결할 수 없습니다. 백엔드 URL(VITE_API_BASE_URL)과 서버의 허용 도메인(ALLOWED_ORIGINS)을 확인해 주세요.'
        );
      } else {
        setAuthMode('github-static');
      }
    }
  }, [initOtpSetup]);

  // Reset form fields and check server auth status ONLY when `isOpen` transitions to true
  useEffect(() => {
    if (!isOpen) return;

    setError('');
    setOtpCode('');
    setSetupData(null);
    setCopiedSecret(false);
    setStaticToken('');
    setShowStaticToken(false);
    setStaticRepo(getGitHubDirectConfig().repo || 'jwygallery/NAGA');

    let isCancelled = false;
    void checkAuthMode(() => isCancelled);

    return () => {
      isCancelled = true;
    };
  }, [isOpen, checkAuthMode]);

  // Auto-focus active input when mode resolves
  useEffect(() => {
    if (!isOpen || authMode === 'checking') return;
    const timer = setTimeout(() => {
      if (authMode === 'github-static') {
        tokenInputRef.current?.focus();
      } else {
        otpInputRef.current?.focus();
      }
    }, 80);
    return () => clearTimeout(timer);
  }, [isOpen, authMode, setupData]);

  // Body scroll lock and Escape key handling
  useEffect(() => {
    if (!isOpen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleOtpInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 6);
    setOtpCode(digitsOnly);
    if (error) setError('');
  };

  const handleCopySecret = async () => {
    if (!setupData?.secret) return;
    try {
      await navigator.clipboard.writeText(setupData.secret);
      setCopiedSecret(true);
      setTimeout(() => setCopiedSecret(false), 2000);
    } catch {
      setError('클립보드 복사에 실패했습니다. 키를 직접 드래그해 복사해 주세요.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (authMode === 'github-static') {
      if (!staticToken.trim()) {
        setError('GitHub Personal Access Token을 입력해 주세요.');
        return;
      }
      setIsLoading(true);
      setError('');
      try {
        const cleanedRepo = cleanGitHubRepoInput(staticRepo || 'jwygallery/NAGA') || 'jwygallery/NAGA';
        const token = staticToken.trim();
        const ghRes = await fetch(`https://api.github.com/repos/${cleanedRepo}`, {
          method: 'GET',
          headers: {
            Accept: 'application/vnd.github+json',
            Authorization: `Bearer ${token}`,
            'X-GitHub-Api-Version': '2022-11-28',
          },
          cache: 'no-store',
        });

        if (!ghRes.ok) {
          setError('유효하지 않은 GitHub Token이거나 저장소 접근 권한이 없습니다.');
          return;
        }

        const repoJson = (await ghRes.json()) as { permissions?: { push?: boolean } };
        if (repoJson?.permissions && repoJson.permissions.push === false) {
          setError('해당 저장소에 쓰기(Contents: Read and write) 권한이 있는 토큰이 필요합니다.');
          return;
        }

        const existingCfg = getGitHubDirectConfig();
        saveGitHubDirectConfig({
          token,
          repo: cleanedRepo,
          branch: existingCfg.branch || 'main',
        });
        onLoginSuccess('github-direct-verified');
        onCloseRef.current();
      } catch {
        setError('GitHub 서버와 통신할 수 없습니다. 잠시 후 다시 시도해 주세요.');
      } finally {
        setIsLoading(false);
      }
      return;
    }

    const cleanedCode = otpCode.replace(/\D/g, '');
    if (cleanedCode.length !== 6) {
      setError('구글 OTP 앱에 표시된 6자리 숫자를 입력해 주세요.');
      return;
    }

    if (authMode === 'setup' && !setupData?.setupId) {
      setError('QR 코드 정보를 불러오는 중입니다. 잠시 후 다시 시도해 주세요.');
      return;
    }

    setIsLoading(true);
    setError('');

    try {
      const endpoint = authMode === 'setup' ? '/api/auth/setup/verify' : '/api/auth/login';
      const bodyPayload =
        authMode === 'setup'
          ? { setupId: setupData?.setupId, code: cleanedCode }
          : { code: cleanedCode };

      const res = await fetch(resolveApiUrl(endpoint), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });

      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json')
        ? ((await res.json().catch(() => ({}))) as {
            success?: boolean;
            token?: string;
            needsSetup?: boolean;
            expired?: boolean;
            message?: string;
          })
        : {};

      if (res.ok && data.success && data.token) {
        onLoginSuccess(data.token);
        onCloseRef.current();
        return;
      }

      if (data.needsSetup) {
        setAuthMode('setup');
        setOtpCode('');
        void initOtpSetup();
        return;
      }

      if (data.expired) {
        void initOtpSetup();
      }

      setOtpCode('');
      setError(data.message || 'OTP 코드가 올바르지 않습니다.');
      otpInputRef.current?.focus();
    } catch {
      setError('인증 서버와 통신할 수 없습니다. 잠시 후 다시 시도해 주세요.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
      onClick={() => onCloseRef.current()}
    >
      <div
        className="border border-white/40 bg-black max-w-md w-full shadow-2xl relative my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/20 bg-white/5">
          <div className="flex items-center gap-2">
            <Smartphone size={16} className="text-white" />
            <span className="text-xs font-mono tracking-[0.2em] text-white uppercase font-bold">
              {authMode === 'setup' ? 'GOOGLE OTP SETUP' : 'GOOGLE OTP LOGIN'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onCloseRef.current()}
            className="w-9 h-9 border border-white/20 hover:border-white flex items-center justify-center text-white/70 hover:text-white transition-colors"
            aria-label="닫기"
          >
            <X size={16} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5 font-mono">
          <div className="space-y-1">
            <span className="text-[10px] tracking-[0.2em] text-white/50 uppercase block">
              {authMode === 'setup'
                ? 'FIRST-TIME AUTHENTICATOR REGISTRATION'
                : authMode === 'github-static'
                ? 'STATIC HOSTING VERIFICATION'
                : 'GOOGLE AUTHENTICATOR (TOTP)'}
            </span>
            <h3 className="text-lg font-syne font-bold uppercase tracking-tight text-white">
              {authMode === 'setup' ? 'REGISTER GOOGLE OTP' : 'NAGA™ ADMIN ACCESS'}
            </h3>
            <p className="text-xs text-white/60 tracking-[0.03em] leading-relaxed font-sans">
              {authMode === 'setup'
                ? 'Google Authenticator(구글 OTP) 앱으로 아래 QR 코드를 스캔한 뒤, 앱에 생성되는 6자리 숫자를 입력해 최초 등록을 완료하세요.'
                : authMode === 'github-static'
                ? '정적 호스팅(github.io) 환경입니다. 저장소 쓰기 권한이 있는 GitHub Personal Access Token을 입력해 인증하세요.'
                : '구글 OTP(Google Authenticator) 앱에 표시된 6자리 일회용 인증 코드를 입력하세요.'}
            </p>
          </div>

          {error && (
            <div className="flex items-start gap-2 p-3 bg-white/10 border border-white text-xs text-white font-sans leading-relaxed">
              <AlertCircle size={14} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {authMode === 'checking' ? (
            <div className="py-8 text-center text-xs text-white/50 tracking-[0.18em] uppercase">
              CHECKING OTP STATUS...
            </div>
          ) : authMode === 'backend-error' ? (
            <div className="space-y-3 py-2">
              <button
                type="button"
                onClick={() => void checkAuthMode()}
                className="w-full py-2.5 bg-white text-black font-mono text-xs font-bold tracking-[0.16em] uppercase hover:bg-white/90 transition-colors flex items-center justify-center gap-2 border border-white min-h-[42px]"
              >
                <RefreshCw size={13} />
                <span>백엔드 연결 다시 시도</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setAuthMode('github-static');
                }}
                className="w-full py-2 border border-white/25 text-white/65 hover:text-white hover:border-white text-[11px] font-mono tracking-wider uppercase transition-colors"
              >
                임시로 GitHub Token으로 로그인
              </button>
            </div>
          ) : authMode === 'github-static' ? (
            <div className="space-y-3.5">
              <div>
                <label className="block text-[11px] tracking-[0.15em] uppercase text-white/70 mb-1.5">
                  REPOSITORY (owner/repo)
                </label>
                <input
                  type="text"
                  required
                  value={staticRepo}
                  onChange={(e) => setStaticRepo(e.target.value)}
                  placeholder="jwygallery/NAGA"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  className="w-full bg-black border border-white/30 focus:border-white px-3.5 py-2.5 text-xs text-white placeholder-white/30 focus:outline-none transition-colors min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-[11px] tracking-[0.15em] uppercase text-white/70 mb-1.5">
                  GITHUB ACCESS TOKEN (ghp_... / github_pat_...)
                </label>
                <div className="relative flex items-center">
                  <input
                    ref={tokenInputRef}
                    type={showStaticToken ? 'text' : 'password'}
                    required
                    value={staticToken}
                    onChange={(e) => setStaticToken(e.target.value)}
                    placeholder="ghp_xxxxxxxxxxxx"
                    autoComplete="off"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    className="w-full bg-black border border-white/30 focus:border-white px-3.5 pr-10 py-2.5 text-xs text-white placeholder-white/30 focus:outline-none transition-colors min-h-[44px]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowStaticToken((prev) => !prev)}
                    className="absolute right-2.5 text-white/50 hover:text-white p-1"
                    aria-label={showStaticToken ? '토큰 숨기기' : '토큰 보기'}
                  >
                    {showStaticToken ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* First-time QR code setup section */}
              {authMode === 'setup' && (
                <div className="border border-white/25 bg-white/[0.03] p-4 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] tracking-[0.14em] uppercase text-white/80 font-bold">
                      STEP 1 · SCAN QR CODE
                    </span>
                    <button
                      type="button"
                      onClick={() => void initOtpSetup()}
                      disabled={isInitializingSetup}
                      className="text-[10px] tracking-[0.12em] uppercase text-white/55 hover:text-white flex items-center gap-1 transition-colors disabled:opacity-40"
                    >
                      <RefreshCw size={11} className={isInitializingSetup ? 'animate-spin' : ''} />
                      <span>새 키 발급</span>
                    </button>
                  </div>

                  {isInitializingSetup || !setupData ? (
                    <div className="h-[200px] flex items-center justify-center border border-white/15 bg-black text-xs text-white/45 tracking-widest">
                      GENERATING QR...
                    </div>
                  ) : (
                    <>
                      <div className="flex justify-center">
                        <div className="bg-white p-2.5 inline-block border border-white/40">
                          <img
                            src={setupData.qrDataUrl}
                            alt="Google OTP QR Code"
                            className="w-44 h-44 sm:w-48 sm:h-48 block"
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5 pt-1 border-t border-white/15">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] text-white/55 uppercase tracking-[0.12em]">
                            수동 입력 키 (SECRET KEY)
                          </span>
                          <button
                            type="button"
                            onClick={handleCopySecret}
                            className="px-2 py-1 border border-white/30 hover:border-white hover:bg-white hover:text-black text-[10px] uppercase tracking-wider flex items-center gap-1 transition-colors"
                          >
                            {copiedSecret ? <Check size={11} /> : <Copy size={11} />}
                            <span>{copiedSecret ? 'COPIED' : 'COPY KEY'}</span>
                          </button>
                        </div>
                        <div className="bg-black border border-white/20 px-2.5 py-2 text-[11px] text-white/90 tracking-[0.12em] break-all select-all text-center">
                          {formatBase32Groups(setupData.secret)}
                        </div>
                        <p className="text-[11px] font-sans text-white/50 leading-relaxed">
                          재배포 후에도 같은 OTP를 유지하려면 위 키를 환경변수 <span className="font-mono text-white/75">ADMIN_OTP_SECRET</span>에 보관해 두세요.
                        </p>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* 6-digit Google OTP code input */}
              <div>
                <label className="block text-[11px] tracking-[0.15em] uppercase text-white/75 mb-1.5">
                  {authMode === 'setup'
                    ? 'STEP 2 · 6-DIGIT VERIFICATION CODE'
                    : '6-DIGIT OTP CODE (6자리 인증 코드)'}
                </label>
                <input
                  ref={otpInputRef}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  value={otpCode}
                  onChange={handleOtpInputChange}
                  placeholder="000000"
                  autoComplete="one-time-code"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  className="w-full bg-black border border-white/35 focus:border-white px-4 py-3 text-2xl sm:text-3xl font-mono text-white text-center tracking-[0.4em] tabular-nums placeholder:text-white/20 focus:outline-none transition-colors min-h-[54px]"
                />
              </div>
            </div>
          )}

          <div className="pt-1 flex flex-col gap-2">
            {authMode !== 'backend-error' && (
              <button
                type="submit"
                disabled={
                  isLoading ||
                  authMode === 'checking' ||
                  (authMode === 'setup' && (isInitializingSetup || !setupData))
                }
                className="w-full py-3 bg-white text-black font-mono text-xs font-bold tracking-[0.2em] uppercase hover:bg-white/90 disabled:opacity-50 transition-all flex items-center justify-center gap-2 border border-white min-h-[44px]"
              >
                {isLoading ? (
                  <span>VERIFYING...</span>
                ) : (
                  <>
                    <ShieldCheck size={14} />
                    <span>
                      {authMode === 'setup'
                        ? 'COMPLETE OTP SETUP & LOGIN'
                        : authMode === 'github-static'
                        ? 'VERIFY & LOGIN'
                        : 'VERIFY OTP & LOGIN'}
                    </span>
                    <ArrowRight size={14} />
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => onCloseRef.current()}
              className="w-full py-2.5 border border-white/20 text-white/60 hover:text-white hover:border-white text-xs tracking-[0.15em] uppercase transition-colors min-h-[42px]"
            >
              CANCEL (취소)
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
