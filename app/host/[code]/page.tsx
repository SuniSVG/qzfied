'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import QRCode from 'qrcode';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowRight,
  Award,
  Check,
  Copy,
  Download,
  Globe,
  Loader2,
  Music,
  Play,
  Plus,
  Sparkles,
  Trophy,
  UserX,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CHOICE_META, ChoiceShapeIcon } from '@/components/AnswerTileIcon';
import { quizAudio } from '@/lib/audio';
import { applyAndSavePostGameRec, getHostToken } from '@/lib/quiz-storage';
import type {
  MusicMood,
  PostGameAnalysis,
  PostGameRecommendation,
  Question,
  RoomSnapshot,
} from '@/lib/types';

export default function HostRoomPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const code = String(params.code || '').toUpperCase();

  const versionRef = useRef<number>(-1);
  const lastSecondTickRef = useRef<number>(-1);
  const prevPhaseRef = useRef<string | null>(null);
  const prevPlayerCountRef = useRef<number>(0);

  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(true);

  const [qrBaseUrl, setQrBaseUrl] = useState<string>('');
  const [editingQrBase, setEditingQrBase] = useState(false);
  const [qrBaseDraft, setQrBaseDraft] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [joinUrl, setJoinUrl] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const [muted, setMuted] = useState(false);
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [customMp3Name, setCustomMp3Name] = useState<string>('');
  const [remainingSec, setRemainingSec] = useState<number>(0);

  const [leaderboardMode, setLeaderboardMode] = useState<'top5' | 'bottom10'>('top5');
  const [suggestingNext, setSuggestingNext] = useState(false);
  const [suggestedPreview, setSuggestedPreview] = useState<Question | null>(null);

  const [postAnalysis, setPostAnalysis] = useState<PostGameAnalysis | null>(null);
  const [analyzingPost, setAnalyzingPost] = useState(false);
  const [appliedRecs, setAppliedRecs] = useState<Set<number>>(new Set());

  const sendAction = useCallback(
    async (payload: Record<string, unknown>) => {
      const token = getHostToken(code);
      if (!token) {
        setError('Không tìm thấy quyền điều khiển phòng trên trình duyệt này.');
        return;
      }
      try {
        const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/action`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...payload, hostToken: token }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || 'Không thể thực hiện thao tác.');
          return;
        }
        setError(null);
        setConnected(true);
        if (data.snapshot) {
          const snap = data.snapshot as RoomSnapshot;
          versionRef.current = snap.version;
          setSnapshot(snap);
        }
      } catch {
        setConnected(false);
      }
    },
    [code]
  );

  // Initialize QR Base URL (Netlify public origin or custom override)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const id = setTimeout(() => {
      const envBase = process.env.NEXT_PUBLIC_QR_BASE_URL || '';
      const savedBase = window.localStorage.getItem('quizroom_qr_base_url') || '';
      const initial = (envBase || savedBase || window.location.origin).replace(/\/+$/, '');
      setQrBaseUrl(initial);
      setQrBaseDraft(initial);
    }, 0);
    return () => clearTimeout(id);
  }, []);

  // Generate crisp QR Code whenever qrBaseUrl or code changes
  useEffect(() => {
    if (!qrBaseUrl || !code) return;
    const url = `${qrBaseUrl.replace(/\/+$/, '')}/r/${code}`;
    QRCode.toDataURL(url, {
      width: 420,
      margin: 4,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((dataUrl) => {
        setJoinUrl(url);
        setQrDataUrl(dataUrl);
      })
      .catch(() => {});
  }, [qrBaseUrl, code]);

  // Adaptive serverless-safe polling
  useEffect(() => {
    const token = getHostToken(code);
    if (!token) {
      const id = setTimeout(() => {
        setError('Không tìm thấy quyền điều khiển phòng trên trình duyệt này.');
      }, 0);
      return () => clearTimeout(id);
    }

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const poll = async () => {
      if (cancelled) return;
      try {
        const res = await fetch(
          `/api/rooms/${encodeURIComponent(code)}/state?role=host&sinceVersion=${versionRef.current}`,
          {
            headers: { 'x-host-token': token },
            cache: 'no-store',
          }
        );
        const data = await res.json();
        if (cancelled) return;

        if (!res.ok) {
          if (res.status === 404 || res.status === 403) {
            setError(data.error || 'Phòng không tồn tại hoặc đã đóng.');
            return;
          }
          setConnected(false);
        } else {
          setConnected(true);
          if (!data.unchanged && data.snapshot) {
            const snap = data.snapshot as RoomSnapshot;
            versionRef.current = snap.version;
            if (
              audioUnlocked &&
              snap.status === 'LOBBY' &&
              snap.players.length > prevPlayerCountRef.current
            ) {
              quizAudio.playJoinPop();
            }
            prevPlayerCountRef.current = snap.players.length;
            setSnapshot(snap);
          }
        }
      } catch {
        if (!cancelled) setConnected(false);
      }

      if (!cancelled) {
        const status = prevPhaseRef.current;
        const interval = status === 'QUESTION' || status === 'REVEAL' ? 650 : 1100;
        if (status !== 'ENDED') {
          timer = setTimeout(poll, interval);
        }
      }
    };

    poll();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      quizAudio.stopMusic();
    };
  }, [code, audioUnlocked]);

  // Sync audio & SFX on phase changes
  useEffect(() => {
    if (!snapshot) return;
    if (audioUnlocked) {
      quizAudio.syncPhaseMusic(snapshot.status, snapshot.settings.musicMood);
      if (prevPhaseRef.current !== snapshot.status) {
        if (snapshot.status === 'REVEAL') {
          quizAudio.playDing();
        } else if (snapshot.status === 'ENDED') {
          quizAudio.playFanfare();
        }
      }
    }
    prevPhaseRef.current = snapshot.status;
  }, [snapshot, audioUnlocked]);

  // Countdown timer synced to server phaseStartedAt
  useEffect(() => {
    if (!snapshot || snapshot.status !== 'QUESTION' || !snapshot.currentQuestion) {
      lastSecondTickRef.current = -1;
      return;
    }

    const totalMs = snapshot.currentQuestion.timeLimitSec * 1000;
    const updateTimer = () => {
      const elapsed = Date.now() - snapshot.phaseStartedAt;
      const leftSec = Math.max(0, Math.ceil((totalMs - elapsed) / 1000));
      setRemainingSec(leftSec);

      if (audioUnlocked && leftSec > 0 && leftSec <= 5 && lastSecondTickRef.current !== leftSec) {
        lastSecondTickRef.current = leftSec;
        quizAudio.playTick(leftSec <= 3);
      }
    };

    updateTimer();
    const id = setInterval(updateTimer, 150);
    return () => clearInterval(id);
  }, [snapshot, audioUnlocked]);

  // Host keyboard shortcuts (Space: advance phase)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!snapshot) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (snapshot.status === 'LOBBY') sendAction({ type: 'ROOM_START' });
        else if (snapshot.status === 'QUESTION') sendAction({ type: 'REVEAL' });
        else if (snapshot.status === 'REVEAL') sendAction({ type: 'SHOW_LEADERBOARD' });
        else if (snapshot.status === 'LEADERBOARD') sendAction({ type: 'NEXT_QUESTION' });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [snapshot, sendAction]);

  const handleToggleAudio = () => {
    if (!audioUnlocked) {
      quizAudio.unlock();
      setAudioUnlocked(true);
      setMuted(false);
      quizAudio.setMuted(false);
      if (snapshot) {
        quizAudio.syncPhaseMusic(snapshot.status, snapshot.settings.musicMood);
      }
    } else {
      const nextMuted = !muted;
      setMuted(nextMuted);
      quizAudio.setMuted(nextMuted);
    }
  };

  const handleMp3Upload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError('Tệp MP3 nhạc nền không được vượt quá 10MB.');
      return;
    }
    quizAudio.unlock();
    setAudioUnlocked(true);
    setMuted(false);
    quizAudio.setMuted(false);
    quizAudio.setCustomMp3(file);
    setCustomMp3Name(file.name);
  };

  const handleSaveQrBase = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = qrBaseDraft.trim().replace(/\/+$/, '');
    if (!cleaned.startsWith('http://') && !cleaned.startsWith('https://')) {
      setError('URL gốc phải bắt đầu bằng https:// hoặc http://');
      return;
    }
    setError(null);
    setQrBaseUrl(cleaned);
    window.localStorage.setItem('quizroom_qr_base_url', cleaned);
    setEditingQrBase(false);
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `qxfied-${code}-QR.png`;
    a.click();
  };

  const handleCopyLink = () => {
    if (!joinUrl) return;
    navigator.clipboard.writeText(joinUrl).then(() => {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    });
  };

  const handleSuggestNextQuestion = async () => {
    if (!snapshot) return;
    setSuggestingNext(true);
    try {
      const res = await fetch('/api/quiz/regenerate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: snapshot.currentQuestion?.topic || snapshot.quizTitle,
          quizTitle: snapshot.quizTitle,
          language: snapshot.language,
          timeLimitSec: snapshot.currentQuestion?.timeLimitSec || 20,
          instruction: 'Tạo câu hỏi mới bổ sung trực tiếp trong trận đấu, góc nhìn thú vị.',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không thể gợi ý câu hỏi.');
      setSuggestedPreview(data.question);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Lỗi khi gợi ý câu hỏi.');
    } finally {
      setSuggestingNext(false);
    }
  };

  const handleApproveSuggestedQuestion = () => {
    if (!suggestedPreview) return;
    sendAction({ type: 'ADD_LIVE_QUESTION', question: suggestedPreview });
    setSuggestedPreview(null);
  };

  const handleExportCsv = async () => {
    const token = getHostToken(code);
    if (!token) return;
    const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/export`, {
      headers: { 'x-host-token': token },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `qxfied-${code}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopySummary = () => {
    if (!snapshot) return;
    const top3 = snapshot.leaderboard
      .slice(0, 3)
      .map((e) => `#${e.rank} ${e.nickname}: ${e.score} điểm`)
      .join('\n');
    const txt = `Kết quả qxfied (${snapshot.quizTitle} · Phòng ${code}):\n${top3}`;
    navigator.clipboard.writeText(txt).then(() => {
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2000);
    });
  };

  const handleRunPostAnalysis = async () => {
    const token = getHostToken(code);
    if (!token) return;
    setAnalyzingPost(true);
    try {
      const res = await fetch('/api/quiz/post-game', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-host-token': token,
        },
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không thể phân tích sau trận.');
      setPostAnalysis(data.analysis);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Lỗi khi phân tích.');
    } finally {
      setAnalyzingPost(false);
    }
  };

  const handleApplyRecommendation = (rec: PostGameRecommendation, idx: number) => {
    if (!snapshot) return;
    applyAndSavePostGameRec(snapshot.quizTitle, rec);
    setAppliedRecs((prev) => new Set(prev).add(idx));
  };

  if (error && !snapshot) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6 text-center">
        <h1 className="text-2xl font-bold mb-2">Không thể mở màn hình Host</h1>
        <p className="text-sm text-slate-400 max-w-md mb-6">{error}</p>
        <Link
          href="/"
          className="px-5 py-2.5 text-sm font-semibold bg-indigo-600 rounded-xl hover:bg-indigo-500 transition-colors"
        >
          Về trang chủ
        </Link>
      </div>
    );
  }

  if (!snapshot) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center gap-3 text-sm">
        <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
        <span>Đang kết nối phòng {code}...</span>
      </div>
    );
  }

  const displayedLeaderboard =
    leaderboardMode === 'top5'
      ? snapshot.leaderboard.slice(0, 5)
      : snapshot.leaderboard.slice(-10);

  const isLocalOrDevOrigin =
    qrBaseUrl.includes('localhost') ||
    qrBaseUrl.includes('127.0.0.1') ||
    qrBaseUrl.includes('ais-dev-');

  return (
    <div
      onClick={() => {
        if (!audioUnlocked) {
          quizAudio.unlock();
          setAudioUnlocked(true);
        }
      }}
      className="min-h-screen flex flex-col bg-slate-950 text-slate-50"
    >
      {/* Top Arena Control Bar */}
      <header className="border-b border-slate-800 bg-slate-900/90 px-6 py-3.5">
        <div className="mx-auto max-w-7xl flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <button
              type="button"
              onClick={() => router.push('/')}
              className="text-lg font-extrabold tracking-tight text-white whitespace-nowrap shrink-0"
            >
              qxfied
            </button>
            <span className="text-slate-600" aria-hidden="true">|</span>
            <span className="text-sm text-slate-300 truncate max-w-xs sm:max-w-md">
              {snapshot.quizTitle}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              Mã: <strong className="text-white text-sm tracking-widest">{snapshot.code}</strong>
            </span>
            <span className="text-slate-700" aria-hidden="true">·</span>
            <span className="text-xs text-slate-300 tabular-nums inline-flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-slate-400" />
              {snapshot.players.length} người chơi
            </span>
            {!connected && (
              <span className="text-xs text-amber-400">Đang đồng bộ lại...</span>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleToggleAudio();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg border border-slate-700 transition-colors whitespace-nowrap"
            >
              {!audioUnlocked || muted ? (
                <>
                  <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                  <span>{audioUnlocked ? 'Đang tắt tiếng' : 'Bật nhạc nền'}</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Âm thanh bật</span>
                </>
              )}
            </button>

            {snapshot.status !== 'LOBBY' && snapshot.status !== 'ENDED' && (
              <button
                type="button"
                onClick={() => sendAction({ type: 'END_ROOM' })}
                className="px-3 py-1.5 text-xs font-medium text-rose-300 bg-rose-950/50 border border-rose-900 rounded-lg hover:bg-rose-900/60 transition-colors whitespace-nowrap"
              >
                Kết thúc trận
              </button>
            )}
          </div>
        </div>
      </header>

      {error && (
        <div className="mx-auto max-w-5xl w-full mt-4 px-6">
          <div className="p-3 rounded-xl bg-rose-950/80 border border-rose-800 text-sm text-rose-200">
            {error}
          </div>
        </div>
      )}

      {/* Main Arena Body */}
      <main className="flex-1 mx-auto max-w-7xl w-full px-6 py-8 flex flex-col justify-center">
        {/* LOBBY PHASE */}
        {snapshot.status === 'LOBBY' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left: Join Code & QR */}
            <div className="lg:col-span-5 p-8 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col items-center text-center space-y-5">
              <div>
                <p className="text-xs font-medium text-slate-400">
                  Quét mã QR bằng camera điện thoại hoặc nhập mã phòng
                </p>
                <div className="mt-2 text-5xl sm:text-6xl font-mono font-extrabold tracking-[0.18em] text-white tabular-nums">
                  {snapshot.code}
                </div>
              </div>

              {qrDataUrl && (
                <div className="p-4 bg-white rounded-2xl">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={qrDataUrl}
                    alt={`Mã QR vào phòng ${snapshot.code}`}
                    className="w-56 h-56"
                  />
                </div>
              )}

              <div className="w-full space-y-2">
                <p className="text-xs font-mono text-slate-400 break-all px-2">{joinUrl}</p>
                {isLocalOrDevOrigin && (
                  <p className="text-xs text-amber-300 leading-relaxed">
                    Lưu ý: Tên miền hiện tại là localhost/preview nội bộ. Để điện thoại quét trực tiếp không cần đăng nhập, hãy triển khai lên Netlify hoặc đổi tên miền công khai bên dưới.
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5 w-full">
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg border border-slate-700 transition-colors"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedLink ? 'Đã sao chép' : 'Sao chép link'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadQr}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg border border-slate-700 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Tải QR (PNG)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditingQrBase((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg border border-slate-700 transition-colors"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Đổi URL QR</span>
                </button>
              </div>

              {editingQrBase && (
                <form onSubmit={handleSaveQrBase} className="w-full flex items-center gap-2 pt-1">
                  <input
                    type="url"
                    value={qrBaseDraft}
                    onChange={(e) => setQrBaseDraft(e.target.value)}
                    placeholder="https://qxfied.netlify.app"
                    className="flex-1 px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <button
                    type="submit"
                    className="px-3 py-2 text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg"
                  >
                    Lưu
                  </button>
                </form>
              )}

              {/* Lobby Audio & Room Controls */}
              <div className="w-full pt-5 border-t border-slate-800 space-y-3 text-left">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
                    <Music className="w-3.5 h-3.5 text-indigo-400" />
                    Nhạc nền
                  </span>
                  <select
                    value={snapshot.settings.musicMood}
                    onChange={(e) =>
                      sendAction({ type: 'SET_SETTINGS', musicMood: e.target.value as MusicMood })
                    }
                    className="px-2.5 py-1.5 text-xs bg-slate-800 border border-slate-700 rounded-lg text-slate-100"
                  >
                    <option value="energetic">Sôi động</option>
                    <option value="focused">Tập trung</option>
                    <option value="chill">Nhẹ nhàng</option>
                    <option value="dramatic">Kịch tính</option>
                  </select>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <label className="text-xs text-slate-300 cursor-pointer inline-flex items-center gap-2">
                    <span className="underline hover:text-white">
                      {customMp3Name ? `MP3 riêng: ${customMp3Name}` : 'Tải MP3 riêng (tối đa 10MB)'}
                    </span>
                    <input
                      type="file"
                      accept="audio/mpeg,audio/mp3"
                      onChange={handleMp3Upload}
                      className="hidden"
                    />
                  </label>
                  {customMp3Name && (
                    <button
                      type="button"
                      onClick={() => {
                        quizAudio.setCustomMp3(null);
                        setCustomMp3Name('');
                      }}
                      className="text-xs text-rose-400 hover:underline"
                    >
                      Gỡ MP3
                    </button>
                  )}
                </div>

                <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                  <span>Thích ứng độ khó theo tỷ lệ đúng của lớp</span>
                  <input
                    type="checkbox"
                    checked={snapshot.settings.adaptiveDifficulty}
                    onChange={(e) =>
                      sendAction({ type: 'SET_SETTINGS', adaptiveDifficulty: e.target.checked })
                    }
                    className="accent-indigo-500"
                  />
                </label>

                <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                  <span>Cho phép người chơi vào giữa trận</span>
                  <input
                    type="checkbox"
                    checked={snapshot.settings.lateJoinAllowed}
                    onChange={(e) =>
                      sendAction({ type: 'SET_SETTINGS', lateJoinAllowed: e.target.checked })
                    }
                    className="accent-indigo-500"
                  />
                </label>
              </div>
            </div>

            {/* Right: Waiting Players & Start CTA */}
            <div className="lg:col-span-7 p-8 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col justify-between min-h-[460px] space-y-6">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-800">
                  <div>
                    <h1 className="text-2xl font-bold text-white">Phòng chờ trực tiếp</h1>
                    <p className="mt-1 text-sm text-slate-400 tabular-nums">
                      {snapshot.totalQuestions} câu hỏi · Tối đa {snapshot.settings.maxPlayers} người chơi
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => sendAction({ type: 'ROOM_START' })}
                    className="inline-flex items-center gap-2 px-6 py-3.5 text-base font-bold text-white bg-indigo-600 rounded-xl hover:bg-indigo-500 transition-colors whitespace-nowrap"
                  >
                    <Play className="w-5 h-5" />
                    <span>Bắt đầu trận</span>
                  </button>
                </div>

                {snapshot.players.length === 0 ? (
                  <div className="py-16 text-center text-slate-400 text-sm">
                    Đang chờ người chơi quét QR hoặc nhập mã <strong className="font-mono text-white">{snapshot.code}</strong> để tham gia...
                  </div>
                ) : (
                  <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    <AnimatePresence>
                      {snapshot.players.map((p) => (
                        <motion.div
                          key={p.id}
                          initial={{ opacity: 0, scale: 0.9 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.85 }}
                          transition={{ duration: 0.18 }}
                          className="group flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-800 border border-slate-700"
                        >
                          <span className="text-sm font-semibold text-white truncate">
                            {p.nickname}
                          </span>
                          <button
                            type="button"
                            title="Mời ra và khóa biệt danh"
                            onClick={() =>
                              sendAction({ type: 'KICK_PLAYER', playerId: p.id, banNickname: true })
                            }
                            className="opacity-60 group-hover:opacity-100 text-slate-400 hover:text-rose-400 transition-colors shrink-0"
                          >
                            <UserX className="w-4 h-4" />
                          </button>
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </div>
                )}
              </div>

              <p className="text-xs text-slate-500">
                Mẹo: Bạn có thể nhấn phím Space hoặc bấm Bắt đầu trận bất kỳ lúc nào; nếu bật chế độ cho phép vào muộn, người đến sau vẫn có thể tham gia.
              </p>
            </div>
          </div>
        )}

        {/* QUESTION PHASE */}
        {snapshot.status === 'QUESTION' && snapshot.currentQuestion && (
          <div className="space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400 tabular-nums">
                  <span className="font-bold text-white">
                    Câu {snapshot.currentQuestion.index + 1} / {snapshot.totalQuestions}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{snapshot.currentQuestion.topic}</span>
                  <span aria-hidden="true">·</span>
                  <span>Độ khó {snapshot.currentQuestion.difficulty}/5</span>
                </div>
                <div className="flex items-center gap-1 pt-1" aria-hidden="true">
                  {Array.from({ length: snapshot.totalQuestions }).map((_, i) => (
                    <span
                      key={i}
                      className={`h-1.5 rounded-full transition-all ${
                        i < snapshot.currentQuestion!.index
                          ? 'w-5 bg-emerald-500'
                          : i === snapshot.currentQuestion!.index
                          ? 'w-8 bg-indigo-400'
                          : 'w-3 bg-slate-800'
                      }`}
                    />
                  ))}
                </div>
                {snapshot.currentQuestion.adaptiveNote && (
                  <p className="text-xs text-amber-300 font-medium">
                    Thích ứng tự động: {snapshot.currentQuestion.adaptiveNote}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-6">
                <div className="text-right tabular-nums">
                  <div className="text-2xl font-bold text-white">
                    {snapshot.answeredCount} / {snapshot.players.length}
                  </div>
                  <div className="text-xs text-slate-400">đã trả lời</div>
                </div>

                <div
                  className={`w-16 h-16 rounded-2xl flex items-center justify-center font-mono text-3xl font-extrabold tabular-nums border ${
                    remainingSec <= 5
                      ? 'bg-rose-600/20 border-rose-500 text-rose-300'
                      : 'bg-slate-900 border-slate-700 text-white'
                  }`}
                >
                  {remainingSec}
                </div>
              </div>
            </div>

            <div className="p-8 sm:p-10 rounded-2xl bg-slate-900 border border-slate-800 text-center">
              <h2 className="text-2xl sm:text-4xl font-bold text-white leading-snug text-balance">
                {snapshot.currentQuestion.text}
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {snapshot.currentQuestion.choices.map((choice, idx) => {
                const meta = CHOICE_META[idx];
                return (
                  <div
                    key={idx}
                    className={`p-6 rounded-2xl ${meta.bg} text-white flex items-center gap-4`}
                  >
                    <div className="w-11 h-11 rounded-xl bg-black/20 flex items-center justify-center shrink-0">
                      <ChoiceShapeIcon index={idx} className="w-5 h-5" />
                    </div>
                    <div className="text-lg sm:text-xl font-bold leading-snug">
                      <span className="mr-2 opacity-80">{meta.letter}.</span>
                      {choice}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
              <button
                type="button"
                disabled={suggestingNext}
                onClick={handleSuggestNextQuestion}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-indigo-200 bg-slate-900 border border-slate-700 rounded-xl hover:bg-slate-800 disabled:opacity-50 transition-colors"
              >
                {suggestingNext ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>AI gợi ý thêm 1 câu tiếp theo</span>
              </button>

              <button
                type="button"
                onClick={() => sendAction({ type: 'REVEAL' })}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-bold text-slate-950 bg-white rounded-xl hover:bg-slate-200 transition-colors"
              >
                <span>Chốt &amp; Hiện đáp án</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            {suggestedPreview && (
              <div className="p-5 rounded-2xl bg-slate-900 border border-indigo-500/50 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-indigo-300">
                    Đề xuất câu hỏi bổ sung từ AI ({suggestedPreview.topic})
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSuggestedPreview(null)}
                      className="px-3 py-1 text-xs text-slate-400 hover:text-white"
                    >
                      Bỏ qua
                    </button>
                    <button
                      type="button"
                      onClick={handleApproveSuggestedQuestion}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-indigo-600 text-white rounded-lg hover:bg-indigo-500"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Thêm vào hàng đợi trận</span>
                    </button>
                  </div>
                </div>
                <p className="text-sm font-semibold text-white">{suggestedPreview.text}</p>
              </div>
            )}
          </div>
        )}

        {/* REVEAL PHASE */}
        {snapshot.status === 'REVEAL' && snapshot.currentQuestion && snapshot.reveal && (
          <div className="space-y-8">
            <div className="flex items-center justify-between gap-4">
              <span className="text-sm text-slate-400 tabular-nums">
                Kết quả Câu {snapshot.currentQuestion.index + 1} / {snapshot.totalQuestions}
              </span>
              <button
                type="button"
                onClick={() => sendAction({ type: 'SHOW_LEADERBOARD' })}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-bold text-white bg-indigo-600 rounded-xl hover:bg-indigo-500 transition-colors"
              >
                <span>
                  {snapshot.currentQuestion.index + 1 >= snapshot.totalQuestions
                    ? 'Xem bục vinh quang'
                    : 'Xem bảng xếp hạng'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-2.5">
              <h2 className="text-xl sm:text-2xl font-bold text-white">
                {snapshot.currentQuestion.text}
              </h2>
              {snapshot.reveal.explanation && (
                <p className="text-sm text-emerald-300 leading-relaxed">
                  <strong>Giải thích:</strong> {snapshot.reveal.explanation}
                </p>
              )}
              {snapshot.hostQuestionDetail?.sourceRef && (
                <p className="text-xs text-slate-400">
                  Trích dẫn nguồn: {snapshot.hostQuestionDetail.sourceRef}
                </p>
              )}
            </div>

            {/* Answer Distribution Bar Chart */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {snapshot.currentQuestion.choices.map((choice, idx) => {
                const count = snapshot.reveal!.counts[idx] || 0;
                const total = Math.max(1, snapshot.reveal!.totalAnswered);
                const pct = Math.round((count / total) * 100);
                const isCorrect = snapshot.reveal!.correctIndex === idx;
                const meta = CHOICE_META[idx];

                return (
                  <div
                    key={idx}
                    className={`p-5 rounded-2xl border flex flex-col justify-between gap-4 ${
                      isCorrect
                        ? 'bg-emerald-950/60 border-emerald-500'
                        : 'bg-slate-900 border-slate-800 opacity-75'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className={`inline-flex items-center gap-2 text-xs font-bold px-2.5 py-1 rounded-lg ${meta.bg} text-white`}>
                          <ChoiceShapeIcon index={idx} className="w-3.5 h-3.5" />
                          <span>{meta.letter}</span>
                        </span>
                        {isCorrect && (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-400">
                            <Check className="w-4 h-4" />
                            <span>Đáp án đúng</span>
                          </span>
                        )}
                      </div>
                      <p className="text-base font-semibold text-white">{choice}</p>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs text-slate-300 tabular-nums">
                        <span>{count} người chọn</span>
                        <span>{pct}%</span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full ${isCorrect ? 'bg-emerald-500' : meta.bar}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* LEADERBOARD PHASE */}
        {snapshot.status === 'LEADERBOARD' && (
          <div className="max-w-3xl mx-auto w-full space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-extrabold text-white">Bảng xếp hạng trực tiếp</h2>
                <p className="text-sm text-slate-400 tabular-nums">
                  Sau câu {snapshot.currentQuestionIndex + 1} / {snapshot.totalQuestions}
                </p>
              </div>

              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setLeaderboardMode('top5')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                      leaderboardMode === 'top5' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Top 5 dẫn đầu
                  </button>
                  <button
                    type="button"
                    onClick={() => setLeaderboardMode('bottom10')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                      leaderboardMode === 'bottom10' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    10 người cuối
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => sendAction({ type: 'NEXT_QUESTION' })}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-white bg-indigo-600 rounded-xl hover:bg-indigo-500 transition-colors"
                >
                  <span>Câu tiếp theo</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {displayedLeaderboard.map((entry) => (
                <motion.div
                  key={entry.playerId}
                  layout
                  transition={{ type: 'spring', stiffness: 320, damping: 28 }}
                  className="flex items-center justify-between gap-4 px-5 py-4 rounded-2xl bg-slate-900 border border-slate-800"
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-slate-800 font-mono font-bold text-sm text-slate-200 flex items-center justify-center tabular-nums shrink-0">
                      #{entry.rank}
                    </span>
                    <div className="min-w-0">
                      <div className="text-base font-bold text-white truncate">{entry.nickname}</div>
                      <div className="text-xs text-slate-400 tabular-nums">
                        {entry.correctCount} câu đúng · Chuỗi {entry.streak}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0 tabular-nums">
                    {entry.delta !== 0 && (
                      <span
                        className={`text-xs font-semibold ${
                          entry.delta > 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {entry.delta > 0 ? `▲ +${entry.delta}` : `▼ ${entry.delta}`}
                      </span>
                    )}
                    <span className="font-mono text-xl font-extrabold text-white">
                      {entry.score.toLocaleString('vi-VN')}
                    </span>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        )}

        {/* ENDED / PODIUM PHASE */}
        {snapshot.status === 'ENDED' && (
          <div className="space-y-10 max-w-5xl mx-auto w-full">
            <div className="text-center space-y-2">
              <h1 className="text-3xl sm:text-4xl font-extrabold text-white">
                Bục vinh quang qxfied
              </h1>
              <p className="text-sm text-slate-400">
                {snapshot.quizTitle} · {snapshot.players.length} người tham gia
              </p>
            </div>

            {snapshot.leaderboard.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end pt-4">
                {snapshot.leaderboard[1] && (
                  <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.15 }}
                    className="order-2 sm:order-1 p-6 rounded-2xl bg-slate-900 border border-slate-700 text-center space-y-2 sm:h-48 flex flex-col justify-center"
                  >
                    <Award className="w-7 h-7 text-slate-300 mx-auto" />
                    <div className="text-xs font-mono text-slate-400">HẠNG 2</div>
                    <div className="text-xl font-bold text-white truncate">
                      {snapshot.leaderboard[1].nickname}
                    </div>
                    <div className="font-mono text-lg font-bold text-indigo-300 tabular-nums">
                      {snapshot.leaderboard[1].score.toLocaleString('vi-VN')} điểm
                    </div>
                  </motion.div>
                )}

                <motion.div
                  initial={{ opacity: 0, y: 24 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.3 }}
                  className="order-1 sm:order-2 p-6 rounded-2xl bg-indigo-950/70 border border-indigo-400 text-center space-y-2 sm:h-60 flex flex-col justify-center"
                >
                  <Trophy className="w-9 h-9 text-amber-400 mx-auto" />
                  <div className="text-xs font-mono text-amber-300">QUÁN QUÂN · HẠNG 1</div>
                  <div className="text-2xl font-extrabold text-white truncate">
                    {snapshot.leaderboard[0].nickname}
                  </div>
                  <div className="font-mono text-2xl font-extrabold text-amber-300 tabular-nums">
                    {snapshot.leaderboard[0].score.toLocaleString('vi-VN')} điểm
                  </div>
                </motion.div>

                {snapshot.leaderboard[2] && (
                  <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.05 }}
                    className="order-3 p-6 rounded-2xl bg-slate-900 border border-slate-700 text-center space-y-2 sm:h-40 flex flex-col justify-center"
                  >
                    <Award className="w-6 h-6 text-amber-600 mx-auto" />
                    <div className="text-xs font-mono text-slate-400">HẠNG 3</div>
                    <div className="text-lg font-bold text-white truncate">
                      {snapshot.leaderboard[2].nickname}
                    </div>
                    <div className="font-mono text-base font-bold text-indigo-300 tabular-nums">
                      {snapshot.leaderboard[2].score.toLocaleString('vi-VN')} điểm
                    </div>
                  </motion.div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-slate-800 border border-slate-700 rounded-xl hover:bg-slate-700 transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Xuất kết quả CSV</span>
              </button>

              <button
                type="button"
                onClick={handleCopySummary}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-slate-800 border border-slate-700 rounded-xl hover:bg-slate-700 transition-colors"
              >
                {copiedSummary ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                <span>{copiedSummary ? 'Đã sao chép kết quả' : 'Chia sẻ tóm tắt'}</span>
              </button>

              <button
                type="button"
                disabled={analyzingPost}
                onClick={handleRunPostAnalysis}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-indigo-600 rounded-xl hover:bg-indigo-500 disabled:opacity-60 transition-colors"
              >
                {analyzingPost ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>AI phân tích &amp; cải thiện bộ đề</span>
              </button>
            </div>

            {postAnalysis && (
              <div className="p-6 rounded-2xl bg-slate-900 border border-indigo-500/40 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-lg font-bold text-white">Đề xuất cải tiến bộ đề từ AI</h3>
                  <span className="text-sm font-mono text-indigo-300 tabular-nums">
                    Độ chính xác trung bình: {postAnalysis.overallAccuracy}%
                  </span>
                </div>
                <p className="text-sm text-slate-300 leading-relaxed">{postAnalysis.summary}</p>
                {postAnalysis.weakTopics.length > 0 && (
                  <p className="text-xs text-amber-300">
                    Chủ đề cần củng cố: {postAnalysis.weakTopics.join(', ')}
                  </p>
                )}

                <div className="space-y-3">
                  {postAnalysis.recommendations.map((rec, idx) => (
                    <div
                      key={idx}
                      className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="text-xs font-semibold text-indigo-300">
                          {rec.actionType === 'adjust_difficulty'
                            ? `Điều chỉnh độ khó → ${rec.newDifficulty}/5`
                            : rec.actionType === 'rewrite_distractors'
                            ? 'Viết lại đáp án gây nhiễu hợp lý hơn'
                            : 'Thêm câu hỏi ôn tập'}
                        </div>
                        <p className="text-sm text-slate-200">{rec.reason}</p>
                        {rec.suggestedQuestion && (
                          <p className="text-xs text-slate-400">
                            Câu mới: {rec.suggestedQuestion.text}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={appliedRecs.has(idx)}
                        onClick={() => handleApplyRecommendation(rec, idx)}
                        className="px-3.5 py-2 text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 disabled:bg-emerald-700 text-white rounded-lg shrink-0 whitespace-nowrap"
                      >
                        {appliedRecs.has(idx) ? 'Đã áp dụng vào máy' : 'Áp dụng & lưu'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-800 font-bold text-white">
                Bảng điểm đầy đủ
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="px-6 py-3">Hạng</th>
                      <th className="px-6 py-3">Người chơi</th>
                      <th className="px-6 py-3 text-right">Câu đúng</th>
                      <th className="px-6 py-3 text-right">Tổng thời gian đúng</th>
                      <th className="px-6 py-3 text-right">Điểm</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 tabular-nums">
                    {snapshot.leaderboard.map((e) => (
                      <tr key={e.playerId} className="hover:bg-slate-800/40">
                        <td className="px-6 py-3 font-mono font-bold text-slate-300">#{e.rank}</td>
                        <td className="px-6 py-3 font-semibold text-white">{e.nickname}</td>
                        <td className="px-6 py-3 text-right text-slate-300">{e.correctCount}</td>
                        <td className="px-6 py-3 text-right font-mono text-slate-400">
                          {(e.totalCorrectTimeMs / 1000).toFixed(1)}s
                        </td>
                        <td className="px-6 py-3 text-right font-mono font-bold text-white">
                          {e.score.toLocaleString('vi-VN')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
