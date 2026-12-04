import React, { useState, useEffect, useRef } from 'react';
import { X, Lock, ArrowRight, ShieldCheck, AlertCircle, Eye, EyeOff } from 'lucide-react';
import {
  cleanGitHubRepoInput,
  getGitHubDirectConfig,
  saveGitHubDirectConfig,
} from '../githubDirect';

interface AdminLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoginSuccess: (token: string) => void;
}

type AuthMode = 'checking' | 'login' | 'setup' | 'github-static';

export function AdminLoginModal({ isOpen, onClose, onLoginSuccess }: AdminLoginModalProps) {
  const [authMode, setAuthMode] = useState<AuthMode>('checking');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [staticRepo, setStaticRepo] = useState(() => getGitHubDirectConfig().repo);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Reset form fields and check server auth status ONLY when `isOpen` transitions to true
  useEffect(() => {
    if (!isOpen) return;

    setError('');
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setStaticRepo(getGitHubDirectConfig().repo || 'jwygallery/NAGA');
    setAuthMode('checking');

    let isCancelled = false;

    const checkAuthMode = async () => {
      try {
        const res = await fetch(`/api/auth/status?t=${Date.now()}`, { cache: 'no-store' });
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.includes('application/json')) {
          const data = (await res.json()) as { success?: boolean; needsSetup?: boolean };
          if (!isCancelled) {
            setAuthMode(data?.needsSetup ? 'setup' : 'login');
          }
          return;
        }
      } catch {
        // Backend unreachable -> static hosting (e.g. GitHub Pages)
      }

      if (!isCancelled) {
        setAuthMode('github-static');
      }
    };

    checkAuthMode();

    const focusTimer = setTimeout(() => inputRef.current?.focus(), 120);
    return () => {
      isCancelled = true;
      clearTimeout(focusTimer);
    };
  }, [isOpen]);

  // Refocus password input once auth mode resolves
  useEffect(() => {
    if (isOpen && authMode !== 'checking') {
      const timer = setTimeout(() => inputRef.current?.focus(), 60);
      return () => clearTimeout(timer);
    }
  }, [isOpen, authMode]);

  // Body scroll lock and Escape key handling (uses ref so parent re-renders never reset inputs)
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError(
        authMode === 'github-static'
          ? 'GitHub Personal Access Token을 입력해 주세요.'
          : '비밀번호를 입력해 주세요.'
      );
      return;
    }

    if (authMode === 'setup') {
      if (password.length < 6) {
        setError('비밀번호는 최소 6자 이상으로 입력해 주세요.');
        return;
      }
      if (password !== confirmPassword) {
        setError('비밀번호 확인이 일치하지 않습니다.');
        return;
      }
    }

    setIsLoading(true);
    setError('');

    try {
      // Static GitHub Pages mode: verify live GitHub Personal Access Token push access to the repository
      if (authMode === 'github-static') {
        const cleanedRepo = cleanGitHubRepoInput(staticRepo || 'jwygallery/NAGA') || 'jwygallery/NAGA';
        const token = password.trim();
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
        return;
      }

      const endpoint = authMode === 'setup' ? '/api/auth/setup' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });

      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json')
        ? ((await res.json().catch(() => ({}))) as {
            success?: boolean;
            token?: string;
            needsSetup?: boolean;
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
        setConfirmPassword('');
        setError('아직 관리자 비밀번호가 설정되지 않았습니다. 아래에서 최초 비밀번호를 설정해 주세요.');
        return;
      }

      setError(data.message || '비밀번호가 올바르지 않습니다.');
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
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
      onClick={() => onCloseRef.current()}
    >
      <div
        className="border border-white/40 bg-black max-w-md w-full shadow-2xl relative"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/20 bg-white/5">
          <div className="flex items-center gap-2">
            <Lock size={16} className="text-white" />
            <span className="text-xs font-mono tracking-[0.2em] text-white uppercase font-bold">
              {authMode === 'setup' ? 'FIRST-TIME ADMIN SETUP' : 'ADMIN AUTHENTICATION'}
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
                ? 'INITIAL PASSCODE REGISTRATION'
                : authMode === 'github-static'
                ? 'STATIC HOSTING VERIFICATION'
                : 'SECURE ACCESS PORTAL'}
            </span>
            <h3 className="text-lg font-syne font-bold uppercase tracking-tight text-white">
              {authMode === 'setup' ? 'SET ADMIN PASSWORD' : 'NAGA™ SYSTEM LOGIN'}
            </h3>
            <p className="text-xs text-white/60 tracking-[0.04em] leading-relaxed font-sans">
              {authMode === 'setup'
                ? '최초 1회 관리자 비밀번호를 설정하면 서버에 안전하게 암호화 저장되며, 이후 비밀번호만으로 로그인할 수 있습니다.'
                : authMode === 'github-static'
                ? '정적 호스팅(github.io) 환경입니다. 저장소 쓰기 권한이 있는 GitHub Personal Access Token을 입력하면 인증과 연동이 한 번에 완료됩니다.'
                : '관리자 비밀번호만 입력하면 액티비티, 메인 배너 슬라이드, 리커버리 포스트 및 모집 세션을 관리할 수 있습니다.'}
            </p>
          </div>

          {error && (
            <div className="flex items-center gap-2 p-3 bg-white/10 border border-white text-xs text-white font-sans">
              <AlertCircle size={14} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {authMode === 'checking' ? (
            <div className="py-6 text-center text-xs text-white/50 tracking-[0.18em] uppercase">
              CHECKING AUTH STATUS...
            </div>
          ) : (
            <div className="space-y-3.5">
              {authMode === 'github-static' && (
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
              )}

              <div>
                <label className="block text-[11px] tracking-[0.15em] uppercase text-white/70 mb-1.5">
                  {authMode === 'setup'
                    ? 'NEW PASSWORD (새 관리자 비밀번호 · 6자 이상)'
                    : authMode === 'github-static'
                    ? 'GITHUB ACCESS TOKEN (ghp_... / github_pat_...)'
                    : 'PASSWORD (비밀번호)'}
                </label>
                <div className="relative flex items-center">
                  <input
                    ref={inputRef}
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={authMode === 'github-static' ? 'ghp_xxxxxxxxxxxx' : '••••••••'}
                    autoComplete={authMode === 'setup' ? 'new-password' : 'current-password'}
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    className="w-full bg-black border border-white/30 focus:border-white px-3.5 pr-10 py-2.5 text-xs text-white placeholder-white/30 focus:outline-none transition-colors min-h-[44px]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 text-white/50 hover:text-white p-1"
                    aria-label={showPassword ? '비밀번호 숨기기' : '비밀번호 보기'}
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              {authMode === 'setup' && (
                <div>
                  <label className="block text-[11px] tracking-[0.15em] uppercase text-white/70 mb-1.5">
                    CONFIRM PASSWORD (비밀번호 확인)
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    autoComplete="new-password"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    className="w-full bg-black border border-white/30 focus:border-white px-3.5 py-2.5 text-xs text-white placeholder-white/30 focus:outline-none transition-colors min-h-[44px]"
                  />
                </div>
              )}
            </div>
          )}

          <div className="pt-2 flex flex-col gap-2">
            <button
              type="submit"
              disabled={isLoading || authMode === 'checking'}
              className="w-full py-3 bg-white text-black font-mono text-xs font-bold tracking-[0.2em] uppercase hover:bg-white/90 disabled:opacity-50 transition-all flex items-center justify-center gap-2 border border-white min-h-[44px]"
            >
              {isLoading ? (
                <span>VERIFYING...</span>
              ) : (
                <>
                  <ShieldCheck size={14} />
                  <span>
                    {authMode === 'setup' ? 'SAVE PASSWORD & LOGIN' : 'LOGIN TO CONSOLE'}
                  </span>
                  <ArrowRight size={14} />
                </>
              )}
            </button>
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
