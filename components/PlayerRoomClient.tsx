'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Award,
  CheckCircle2,
  Flame,
  Loader2,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { CHOICE_META, ChoiceShapeIcon } from '@/components/AnswerTileIcon';
import { quizAudio } from '@/lib/audio';
import { getOrCreatePlayerToken } from '@/lib/quiz-storage';
import type { RoomSnapshot } from '@/lib/types';

interface RoomCheckMeta {
  exists: boolean;
  code: string;
  quizTitle: string;
  status: string;
  playerCount: number;
  maxPlayers: number;
  lateJoinAllowed: boolean;
}

export function PlayerRoomClient({ code }: { code: string }) {
  const upperCode = code.toUpperCase().trim();
  const versionRef = useRef<number>(-1);
  const prevPhaseRef = useRef<string | null>(null);

  const [checking, setChecking] = useState(true);
  const [roomMeta, setRoomMeta] = useState<RoomCheckMeta | null>(null);
  const [notFound, setNotFound] = useState(false);

  const [nickname, setNickname] = useState('');
  const [joining, setJoining] = useState(false);
  const [kickedMsg, setKickedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [localSelectedChoice, setLocalSelectedChoice] = useState<number | null>(null);
  const [remainingSec, setRemainingSec] = useState(0);
  const [muted, setMuted] = useState(false);

  const applySnapshot = useCallback((snap: RoomSnapshot) => {
    versionRef.current = snap.version;
    setSnapshot(snap);
    if (snap.selfPlayer?.selectedChoice !== undefined && snap.selfPlayer?.selectedChoice !== null) {
      setLocalSelectedChoice(snap.selfPlayer.selectedChoice);
    } else if (snap.status === 'QUESTION' && prevPhaseRef.current !== 'QUESTION') {
      setLocalSelectedChoice(null);
    }
  }, []);

  // Check room availability & attempt seamless reconnect if token exists
  useEffect(() => {
    let active = true;
    fetch(`/api/rooms/${encodeURIComponent(upperCode)}`, { cache: 'no-store' })
      .then(async (res) => {
        if (!active) return;
        if (!res.ok) {
          setNotFound(true);
          setChecking(false);
          return;
        }
        const data = (await res.json()) as RoomCheckMeta;
        setRoomMeta(data);

        const key = `quizroom_player_${upperCode}`;
        const existingToken = typeof window !== 'undefined' ? window.localStorage.getItem(key) : null;
        if (existingToken && existingToken.length >= 8) {
          try {
            const recRes = await fetch(`/api/rooms/${encodeURIComponent(upperCode)}/action`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                type: 'RECONNECT',
                playerToken: existingToken,
              }),
            });
            const recData = await recRes.json();
            if (active && recRes.ok && recData.snapshot) {
              applySnapshot(recData.snapshot as RoomSnapshot);
            } else if (active && recData.code === 'KICKED') {
              setKickedMsg(recData.error || 'Bạn đã bị mời khỏi phòng.');
            }
          } catch {
            // Stay on nickname screen if reconnect fails
          }
        }
        if (active) setChecking(false);
      })
      .catch(() => {
        if (active) {
          setNotFound(true);
          setChecking(false);
        }
      });

    return () => {
      active = false;
    };
  }, [upperCode, applySnapshot]);

  // Adaptive serverless-safe polling once player has joined
  const hasJoined = Boolean(snapshot?.selfPlayer);
  useEffect(() => {
    if (!hasJoined || kickedMsg) return;

    const token = getOrCreatePlayerToken(upperCode);
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const poll = async () => {
      if (cancelled) return;
      try {
        const res = await fetch(
          `/api/rooms/${encodeURIComponent(upperCode)}/state?role=player&sinceVersion=${versionRef.current}`,
          {
            headers: { 'x-player-token': token },
            cache: 'no-store',
          }
        );
        const data = await res.json();
        if (cancelled) return;

        if (!res.ok) {
          if (data.code === 'ROOM_NOT_FOUND') {
            setNotFound(true);
            return;
          }
          if (data.code === 'KICKED') {
            setKickedMsg(data.error || 'Bạn đã bị mời khỏi phòng.');
            return;
          }
        } else if (!data.unchanged && data.snapshot) {
          applySnapshot(data.snapshot as RoomSnapshot);
        }
      } catch {
        // Retry gracefully
      }

      if (!cancelled && prevPhaseRef.current !== 'ENDED') {
        const status = prevPhaseRef.current;
        const interval = status === 'QUESTION' || status === 'REVEAL' ? 650 : 1200;
        timer = setTimeout(poll, interval);
      }
    };

    timer = setTimeout(poll, 700);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [hasJoined, kickedMsg, upperCode, applySnapshot]);

  // Countdown timer & SFX
  useEffect(() => {
    if (!snapshot) return;
    if (prevPhaseRef.current !== snapshot.status) {
      if (snapshot.status === 'REVEAL' && snapshot.reveal?.playerResult) {
        if (snapshot.reveal.playerResult.isCorrect) {
          quizAudio.playDing();
        } else {
          quizAudio.playBuzz();
        }
      } else if (snapshot.status === 'ENDED') {
        quizAudio.playFanfare();
      }
      prevPhaseRef.current = snapshot.status;
    }

    if (snapshot.status !== 'QUESTION' || !snapshot.currentQuestion) return;
    const totalMs = snapshot.currentQuestion.timeLimitSec * 1000;
    const tick = () => {
      const left = Math.max(0, Math.ceil((totalMs - (Date.now() - snapshot.phaseStartedAt)) / 1000));
      setRemainingSec(left);
    };
    tick();
    const id = setInterval(tick, 150);
    return () => clearInterval(id);
  }, [snapshot]);

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    quizAudio.unlock();
    setErrorMsg(null);
    setJoining(true);

    try {
      const token = getOrCreatePlayerToken(upperCode);
      const res = await fetch(`/api/rooms/${encodeURIComponent(upperCode)}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'JOIN',
          playerToken: token,
          nickname,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.code === 'ROOM_NOT_FOUND') {
          setNotFound(true);
          return;
        }
        setErrorMsg(data.error || 'Không thể tham gia phòng.');
        setJoining(false);
        return;
      }
      if (data.snapshot) {
        applySnapshot(data.snapshot as RoomSnapshot);
      }
      setJoining(false);
    } catch {
      setErrorMsg('Lỗi mạng khi kết nối tới phòng.');
      setJoining(false);
    }
  };

  const handleAnswer = async (choiceIdx: 0 | 1 | 2 | 3) => {
    if (!snapshot || snapshot.status !== 'QUESTION') return;
    if (localSelectedChoice !== null || snapshot.selfPlayer?.answeredCurrent) return;
    quizAudio.unlock();
    setLocalSelectedChoice(choiceIdx);

    try {
      const token = getOrCreatePlayerToken(upperCode);
      const res = await fetch(`/api/rooms/${encodeURIComponent(upperCode)}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'ANSWER',
          playerToken: token,
          choiceIndex: choiceIdx,
        }),
      });
      const data = await res.json();
      if (res.ok && data.snapshot) {
        applySnapshot(data.snapshot as RoomSnapshot);
      }
    } catch {
      // Poller will reconcile
    }
  };

  const toggleMute = () => {
    quizAudio.unlock();
    const next = !muted;
    setMuted(next);
    quizAudio.setMuted(next);
  };

  if (checking) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center gap-3 text-sm">
        <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
        <span>Đang kiểm tra phòng {upperCode}...</span>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col items-center justify-center p-6 text-center">
        <div className="max-w-md w-full p-8 rounded-2xl bg-white border border-slate-200 space-y-5">
          <h1 className="text-2xl font-extrabold text-slate-900">Phòng không tồn tại</h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Mã phòng <strong className="font-mono">{upperCode}</strong> không đúng hoặc đã tự động đóng sau khi kết thúc.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
            <Link
              href="/join"
              className="px-5 py-2.5 text-sm font-semibold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 transition-colors"
            >
              Nhập mã phòng khác
            </Link>
            <Link
              href="/"
              className="px-5 py-2.5 text-sm font-semibold text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200 transition-colors"
            >
              Về trang chủ
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (kickedMsg) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6 text-center">
        <div className="max-w-md w-full p-8 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
          <XCircle className="w-10 h-10 text-rose-400 mx-auto" />
          <h1 className="text-xl font-bold">{kickedMsg}</h1>
          <Link
            href="/join"
            className="inline-block px-5 py-2.5 text-sm font-semibold bg-indigo-600 rounded-xl hover:bg-indigo-500"
          >
            Tham gia phòng khác
          </Link>
        </div>
      </div>
    );
  }

  // Step: Enter Nickname
  if (!snapshot || !snapshot.selfPlayer) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6">
        <div className="max-w-md w-full p-8 rounded-2xl bg-slate-900 border border-slate-800 space-y-6">
          <div className="text-center space-y-1.5">
            <div className="text-xs font-mono text-indigo-300 tracking-widest">
              PHÒNG {upperCode}
            </div>
            <h1 className="text-2xl font-extrabold text-white">
              {roomMeta?.quizTitle || 'Tham gia qxfied'}
            </h1>
            <p className="text-xs text-slate-400 tabular-nums">
              {roomMeta?.playerCount ?? 0} người đang trong phòng
            </p>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-800 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleJoinSubmit} className="space-y-4">
            <div>
              <label htmlFor="nickname-input" className="block text-sm font-medium text-slate-300 mb-1.5">
                Nhập biệt danh của bạn
              </label>
              <input
                id="nickname-input"
                type="text"
                required
                minLength={2}
                maxLength={20}
                autoFocus
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="Ví dụ: Minh Anh, Đội Sao Hỏa..."
                className="w-full px-4 py-3.5 text-base font-semibold bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <button
              type="submit"
              disabled={joining}
              className="w-full py-3.5 text-base font-bold text-white bg-indigo-600 rounded-xl hover:bg-indigo-500 disabled:opacity-60 transition-colors"
            >
              {joining ? 'Đang vào phòng...' : 'Vào phòng ngay'}
            </button>
          </form>

          <p className="text-center text-xs text-slate-500">
            Không cần đăng ký tài khoản · Phiên chơi tự lưu để kết nối lại nếu rớt mạng.
          </p>
        </div>
      </div>
    );
  }

  const self = snapshot.selfPlayer;
  const chosen = localSelectedChoice ?? self.selectedChoice;

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-white">
      <header className="px-4 py-3 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="font-bold text-sm text-white truncate">{self.nickname}</span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="font-mono text-xs font-semibold text-indigo-300 tabular-nums shrink-0">
            {self.score.toLocaleString('vi-VN')} đ
          </span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <span className="text-xs font-mono text-slate-400 tabular-nums">
            Hạng #{self.rank}
          </span>
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
            className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="flex-1 flex flex-col justify-center p-4 sm:p-6 max-w-2xl mx-auto w-full">
        {snapshot.status === 'LOBBY' && (
          <div className="p-8 rounded-2xl bg-slate-900 border border-slate-800 text-center space-y-5">
            <div className="w-12 h-12 rounded-2xl bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center mx-auto">
              <Users className="w-6 h-6 text-indigo-300" />
            </div>
            <div className="space-y-2">
              <h1 className="text-2xl font-extrabold text-white">Bạn đã vào phòng!</h1>
              <p className="text-sm text-slate-300">
                Hãy nhìn lên màn hình chính của Host để theo dõi khi trận đấu bắt đầu.
              </p>
            </div>
            <div className="pt-2 text-xs text-slate-400 tabular-nums">
              {snapshot.players.length} người chơi đã sẵn sàng · Mã phòng {snapshot.code}
            </div>
          </div>
        )}

        {snapshot.status === 'QUESTION' && snapshot.currentQuestion && (
          <div className="space-y-5">
            <div className="flex items-center justify-between text-xs text-slate-400 tabular-nums">
              <span>
                Câu {snapshot.currentQuestion.index + 1} / {snapshot.totalQuestions}
              </span>
              <span
                className={`font-mono text-lg font-extrabold px-3 py-1 rounded-lg ${
                  remainingSec <= 5 ? 'bg-rose-600/20 text-rose-300' : 'bg-slate-900 text-white'
                }`}
              >
                {remainingSec}s
              </span>
            </div>

            <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800">
              <h2 className="text-lg sm:text-xl font-bold text-white leading-snug">
                {snapshot.currentQuestion.text}
              </h2>
            </div>

            {chosen !== null && chosen !== undefined ? (
              <div className="p-8 rounded-2xl bg-slate-900 border border-indigo-500/40 text-center space-y-3">
                <Loader2 className="w-7 h-7 animate-spin text-indigo-400 mx-auto" />
                <div className="text-lg font-bold text-white">
                  Đã chốt đáp án {CHOICE_META[chosen]?.letter}
                </div>
                <p className="text-xs text-slate-400">
                  Đang chờ hết giờ hoặc Host mở đáp án...
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {snapshot.currentQuestion.choices.map((choice, idx) => {
                  const meta = CHOICE_META[idx];
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleAnswer(idx as 0 | 1 | 2 | 3)}
                      className={`min-h-[84px] p-4 rounded-2xl ${meta.bg} ${meta.hover} active:scale-[0.98] transition-transform text-left flex items-center gap-3.5 text-white`}
                    >
                      <div className="w-10 h-10 rounded-xl bg-black/20 flex items-center justify-center shrink-0">
                        <ChoiceShapeIcon index={idx} className="w-5 h-5" />
                      </div>
                      <span className="text-base font-bold leading-snug">
                        <span className="mr-1.5 opacity-80">{meta.letter}.</span>
                        {choice}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {snapshot.status === 'REVEAL' && snapshot.reveal && (
          <div className="space-y-5">
            {(() => {
              const res = snapshot.reveal.playerResult;
              const isCorrect = Boolean(res?.isCorrect);
              return (
                <div
                  className={`p-7 rounded-2xl border text-center space-y-3 ${
                    isCorrect
                      ? 'bg-emerald-950/60 border-emerald-500'
                      : 'bg-rose-950/50 border-rose-500/70'
                  }`}
                >
                  {isCorrect ? (
                    <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
                  ) : (
                    <XCircle className="w-12 h-12 text-rose-400 mx-auto" />
                  )}
                  <h2 className="text-2xl font-extrabold text-white">
                    {isCorrect
                      ? 'Chính xác!'
                      : res?.choiceIndex === null
                      ? 'Hết giờ!'
                      : 'Chưa chính xác'}
                  </h2>
                  <div className="font-mono text-lg font-bold tabular-nums text-slate-100">
                    {isCorrect ? `+${res?.pointsEarned ?? 0} điểm` : '0 điểm'}
                  </div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                    <Flame className="w-4 h-4" />
                    <span>Chuỗi đúng liên tiếp: {self.streak}</span>
                  </div>
                </div>
              );
            })()}

            <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
              <div className="text-xs font-semibold text-emerald-400">
                Đáp án đúng: {CHOICE_META[snapshot.reveal.correctIndex]?.letter}.{' '}
                {snapshot.currentQuestion?.choices[snapshot.reveal.correctIndex]}
              </div>
              {snapshot.reveal.explanation && (
                <p className="text-sm text-slate-300 leading-relaxed">
                  {snapshot.reveal.explanation}
                </p>
              )}
            </div>
          </div>
        )}

        {snapshot.status === 'LEADERBOARD' && (
          <div className="p-8 rounded-2xl bg-slate-900 border border-slate-800 text-center space-y-4">
            <Award className="w-10 h-10 text-indigo-400 mx-auto" />
            <div className="text-xs font-mono text-slate-400">THỨ HẠNG HIỆN TẠI</div>
            <div className="text-5xl font-mono font-extrabold text-white tabular-nums">
              #{self.rank}
            </div>
            <div className="text-lg font-bold text-indigo-300 tabular-nums">
              {self.score.toLocaleString('vi-VN')} điểm
            </div>
            {self.gapToAbove !== null && self.aboveNickname ? (
              <p className="text-sm text-slate-300 tabular-nums">
                Còn thiếu <strong>{self.gapToAbove.toLocaleString('vi-VN')} điểm</strong> để vượt qua{' '}
                <strong>{self.aboveNickname}</strong>
              </p>
            ) : (
              <p className="text-sm text-amber-300 font-semibold">
                Bạn đang giữ vị trí dẫn đầu!
              </p>
            )}
          </div>
        )}

        {snapshot.status === 'ENDED' && (
          <div className="p-8 rounded-2xl bg-slate-900 border border-indigo-500/40 text-center space-y-5">
            <Trophy className="w-12 h-12 text-amber-400 mx-auto" />
            <div className="space-y-1">
              <div className="text-xs font-mono text-indigo-300">KẾT QUẢ CHUNG CUỘC</div>
              <h1 className="text-3xl font-extrabold text-white tabular-nums">
                Hạng #{self.rank} / {snapshot.players.length}
              </h1>
              <p className="text-lg font-mono font-bold text-amber-300 tabular-nums">
                {self.score.toLocaleString('vi-VN')} điểm
              </p>
            </div>

            {snapshot.leaderboard.length > 0 && (
              <div className="pt-4 border-t border-slate-800 space-y-2 text-left">
                <div className="text-xs font-semibold text-slate-400 mb-2">Top 3 phòng thi</div>
                {snapshot.leaderboard.slice(0, 3).map((e) => (
                  <div
                    key={e.playerId}
                    className="flex items-center justify-between text-sm py-1.5 px-3 rounded-lg bg-slate-950/70 tabular-nums"
                  >
                    <span>
                      <strong className="font-mono mr-2">#{e.rank}</strong>
                      {e.nickname}
                    </span>
                    <span className="font-mono font-bold text-indigo-300">
                      {e.score.toLocaleString('vi-VN')}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <Link
              href="/join"
              className="inline-block w-full py-3 text-sm font-bold text-white bg-indigo-600 rounded-xl hover:bg-indigo-500 transition-colors"
            >
              Tham gia phòng khác
            </Link>
          </div>
        )}
      </main>
    </div>
  );
}
