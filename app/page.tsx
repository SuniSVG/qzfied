'use client';

import { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Check,
  Eye,
  Play,
  Plus,
  QrCode,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { CHOICE_META } from '@/components/AnswerTileIcon';
import {
  deleteLocalQuiz,
  loadLocalQuizzes,
  saveHostToken,
  saveLocalQuiz,
} from '@/lib/quiz-storage';
import { normalizeRoomCode } from '@/lib/profanity';
import type { Quiz } from '@/lib/types';
import heroArenaImg from '@/src/assets/images/quizroom_hero_arena_1797498393657.jpg';

type LibraryFilter = 'all' | 'history' | 'science_math' | 'tech' | 'culture_en' | 'custom';

function matchesCategory(quiz: Quiz, filter: LibraryFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'custom') return !quiz.id.startsWith('starter-');
  if (filter === 'history') return quiz.id.includes('history');
  if (filter === 'science_math') return quiz.id.includes('science') || quiz.id.includes('math');
  if (filter === 'tech') return quiz.id.includes('tech');
  if (filter === 'culture_en') return quiz.id.includes('culture') || quiz.id.includes('english');
  return true;
}

export default function HomePage() {
  const router = useRouter();
  const [joinCode, setJoinCode] = useState('');
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [previewQuiz, setPreviewQuiz] = useState<Quiz | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);

  const [launchingId, setLaunchingId] = useState<string | null>(null);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    const id = setTimeout(() => {
      setQuizzes(loadLocalQuizzes());
    }, 0);
    return () => clearTimeout(id);
  }, []);

  const filteredQuizzes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return quizzes.filter((quiz) => {
      if (!matchesCategory(quiz, filter)) return false;
      if (!q) return true;
      const hay = [
        quiz.title,
        quiz.source.label,
        ...(quiz.analysisSummary?.topics || []),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [quizzes, filter, searchQuery]);

  const handleQuickJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeRoomCode(joinCode);
    if (cleaned.length >= 4) {
      router.push(`/r/${cleaned}`);
    } else {
      router.push('/join');
    }
  };

  const handleLaunchRoom = async (quiz: Quiz) => {
    setLaunchingId(quiz.id);
    setLaunchError(null);
    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          quiz,
          settings: {
            musicMood: 'energetic',
            lateJoinAllowed: true,
            adaptiveDifficulty: true,
            maxPlayers: 100,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Không thể mở phòng.');
      }
      saveHostToken(data.code, data.hostToken);
      router.push(`/host/${data.code}`);
    } catch (err: unknown) {
      setLaunchError(err instanceof Error ? err.message : 'Có lỗi xảy ra khi mở phòng.');
      setLaunchingId(null);
    }
  };

  const handleDeleteQuiz = (id: string) => {
    setQuizzes(deleteLocalQuiz(id));
    if (previewQuiz?.id === id) setPreviewQuiz(null);
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Quiz;
      if (!parsed.title || !Array.isArray(parsed.questions) || parsed.questions.length === 0) {
        throw new Error('Tệp JSON không đúng cấu trúc bộ đề qxfied.');
      }
      const imported: Quiz = {
        ...parsed,
        id: `quiz-${Date.now()}`,
        source: {
          type: 'manual',
          label: `Nhập từ ${file.name}`,
          hash: String(Date.now()),
        },
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      setQuizzes(saveLocalQuiz(imported));
      setImportNotice(`Đã nhập bộ đề "${imported.title}" (${imported.questions.length} câu).`);
      setTimeout(() => setImportNotice(null), 4000);
    } catch (err: unknown) {
      setLaunchError(err instanceof Error ? err.message : 'Không đọc được tệp JSON.');
    }
    e.target.value = '';
  };

  const filterTabs: { id: LibraryFilter; label: string }[] = [
    { id: 'all', label: 'Tất cả' },
    { id: 'history', label: 'Lịch sử' },
    { id: 'science_math', label: 'Khoa học & Toán' },
    { id: 'tech', label: 'Công nghệ' },
    { id: 'culture_en', label: 'Văn hóa & Anh ngữ' },
    { id: 'custom', label: 'Bộ đề của tôi' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Navbar />

      <main className="flex-1">
        {/* Hero Section */}
        <section className="mx-auto max-w-6xl px-6 pt-12 pb-16 lg:pt-16 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-sm font-medium text-indigo-600 mb-3">
                Quiz trực tiếp miễn phí · Không cần tài khoản
              </p>
              <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 leading-[1.12] text-balance">
                Biến tài liệu thành đấu trường quiz sống động trong vài giây.
              </h1>
              <p className="mt-5 text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                Tải PDF, Word, ảnh chụp trang sách hoặc nhập chủ đề. AI tự phân tích, sinh bộ câu hỏi và kiểm định chất lượng. Người chơi chỉ cần quét QR trên điện thoại để tham gia ngay.
              </p>

              <div className="mt-8 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <Link
                  href="/host/create"
                  className="inline-flex items-center justify-center gap-2 px-6 py-3.5 text-sm font-semibold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 transition-colors whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tạo quiz mới với AI</span>
                </Link>

                <form onSubmit={handleQuickJoin} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={joinCode}
                    onChange={(e) => setJoinCode(normalizeRoomCode(e.target.value))}
                    placeholder="Nhập mã 6 ký tự"
                    maxLength={6}
                    aria-label="Mã phòng 6 ký tự"
                    className="w-40 px-4 py-3.5 text-sm font-mono font-semibold uppercase tracking-widest bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-transparent"
                  />
                  <button
                    type="submit"
                    className="px-4 py-3.5 text-sm font-semibold text-slate-900 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 transition-colors whitespace-nowrap inline-flex items-center gap-1.5"
                  >
                    <span>Vào phòng</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              </div>

              <div className="mt-8 pt-6 border-t border-slate-200 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-500">
                <span>Hỗ trợ PDF, DOCX, TXT, Ảnh chụp</span>
                <span aria-hidden="true">·</span>
                <span>Tối đa 100 người chơi/phòng</span>
                <span aria-hidden="true">·</span>
                <span>Nhạc nền &amp; Podium trực tiếp</span>
              </div>
            </div>

            <div className="lg:col-span-6 flex">
              <div className="relative w-full min-h-[280px] lg:h-full rounded-2xl overflow-hidden border border-slate-200 bg-slate-100">
                {!imgFailed ? (
                  <Image
                    src={heroArenaImg}
                    alt="Minh họa đấu trường qxfied với bốn ô đáp án hình học và bục vinh quang"
                    fill
                    priority
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 bg-gradient-to-br from-indigo-50 to-slate-100 text-slate-700">
                    <QrCode className="w-14 h-14 text-indigo-600 mb-3" />
                    <p className="font-semibold">qxfied Live Arena</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section className="border-y border-slate-200 bg-white">
          <div className="mx-auto max-w-6xl px-6 py-14">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">
              Quy trình 3 bước từ tài liệu đến bục vinh quang
            </h2>
            <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-8">
              <div className="p-6 rounded-2xl border border-slate-200 bg-slate-50/70">
                <Upload className="w-6 h-6 text-indigo-600 mb-4" />
                <h3 className="text-lg font-semibold text-slate-900">01. Nạp nguồn &amp; AI kiểm định</h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Tải tài liệu hoặc nhập chủ đề. AI phân tích ý chính, sinh câu hỏi và chạy bước kiểm định chéo để loại bỏ câu mơ hồ trước khi bạn duyệt.
                </p>
              </div>
              <div className="p-6 rounded-2xl border border-slate-200 bg-slate-50/70">
                <QrCode className="w-6 h-6 text-indigo-600 mb-4" />
                <h3 className="text-lg font-semibold text-slate-900">02. Quét QR vào phòng khách</h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Host chiếu mã phòng 6 ký tự và QR lớn. Người chơi quét bằng camera điện thoại, nhập biệt danh và tham gia ngay không cần đăng ký.
                </p>
              </div>
              <div className="p-6 rounded-2xl border border-slate-200 bg-slate-50/70">
                <Sparkles className="w-6 h-6 text-indigo-600 mb-4" />
                <h3 className="text-lg font-semibold text-slate-900">03. Chơi live &amp; tự điều chỉnh</h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Chấm điểm tốc độ theo server, bảng xếp hạng trượt trực tiếp, nhạc nền theo từng pha và độ khó tự thích ứng theo tỷ lệ đúng của cả lớp.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Local Quiz Library */}
        <section id="thu-vien" className="mx-auto max-w-6xl px-6 py-16 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                Thư viện bộ đề
              </h2>
              <p className="mt-1 text-sm text-slate-600 tabular-nums">
                {quizzes.length} bộ đề · {quizzes.reduce((sum, item) => sum + item.questions.length, 0)} câu hỏi sẵn sàng mở phòng live.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 cursor-pointer transition-colors whitespace-nowrap">
                <Upload className="w-3.5 h-3.5" />
                <span>Nhập bộ đề JSON</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={handleImportJson}
                  className="hidden"
                />
              </label>
              <Link
                href="/host/create"
                className="text-sm font-semibold text-indigo-600 hover:text-indigo-700 whitespace-nowrap inline-flex items-center gap-1"
              >
                <span>Tạo bộ đề mới</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>

          {/* Search & Category Filter */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
              {filterTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    filter === tab.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative md:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm bộ đề hoặc chủ đề..."
                aria-label="Tìm bộ đề"
                className="w-full pl-9 pr-4 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
          </div>

          {importNotice && (
            <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50 text-sm text-emerald-800">
              {importNotice}
            </div>
          )}

          {launchError && (
            <div className="p-4 rounded-xl border border-rose-200 bg-rose-50 text-sm text-rose-800">
              {launchError}
            </div>
          )}

          {filteredQuizzes.length === 0 ? (
            <div className="p-10 rounded-2xl border border-slate-200 bg-white text-center text-sm text-slate-500">
              Không tìm thấy bộ đề phù hợp với từ khóa hoặc bộ lọc hiện tại.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {filteredQuizzes.map((quiz) => {
                const isStarter = quiz.id.startsWith('starter-');
                return (
                  <div
                    key={quiz.id}
                    className="p-6 rounded-2xl border border-slate-200 bg-white flex flex-col justify-between gap-6"
                  >
                    <div>
                      <h3 className="text-lg font-bold text-slate-900 leading-snug">
                        {quiz.title}
                      </h3>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                        <span>{quiz.questions.length} câu hỏi</span>
                        <span aria-hidden="true">·</span>
                        <span>{quiz.language === 'vi' ? 'Tiếng Việt' : 'English'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{quiz.source.label}</span>
                      </div>
                      {quiz.analysisSummary?.topics && quiz.analysisSummary.topics.length > 0 && (
                        <p className="mt-3 text-sm text-slate-600 line-clamp-2">
                          Chủ đề: {quiz.analysisSummary.topics.slice(0, 4).join(', ')}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setPreviewQuiz(quiz)}
                          className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 hover:text-indigo-700 transition-colors"
                        >
                          <Eye className="w-4 h-4" />
                          <span>Xem câu hỏi</span>
                        </button>
                        <Link
                          href={`/host/create?edit=${encodeURIComponent(quiz.id)}`}
                          className="text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors"
                        >
                          Chỉnh sửa
                        </Link>
                        {!isStarter && (
                          <button
                            type="button"
                            onClick={() => handleDeleteQuiz(quiz.id)}
                            aria-label={`Xóa ${quiz.title}`}
                            className="text-slate-400 hover:text-rose-600 transition-colors p-1"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={launchingId === quiz.id}
                        onClick={() => handleLaunchRoom(quiz)}
                        className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap"
                      >
                        <Play className="w-4 h-4" />
                        <span>{launchingId === quiz.id ? 'Đang tạo phòng...' : 'Mở phòng live'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* Preview Quiz Questions Modal */}
      {previewQuiz && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="preview-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-2xl max-w-3xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h3 id="preview-modal-title" className="text-lg font-bold text-slate-900">
                  {previewQuiz.title}
                </h3>
                <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                  {previewQuiz.questions.length} câu hỏi · {previewQuiz.source.label}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewQuiz(null)}
                aria-label="Đóng xem trước"
                className="p-2 text-slate-400 hover:text-slate-900 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 flex-1">
              {previewQuiz.questions.map((q, idx) => (
                <div key={q.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 tabular-nums">
                    <span className="font-bold text-slate-900">Câu {idx + 1}</span>
                    <span>
                      {q.topic} · Độ khó {q.difficulty}/5 · {q.timeLimitSec}s
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-slate-900">{q.text}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {q.choices.map((c, cIdx) => {
                      const isCorrect = q.correctIndex === cIdx;
                      const meta = CHOICE_META[cIdx];
                      return (
                        <div
                          key={cIdx}
                          className={`px-3 py-2 rounded-lg text-xs flex items-center gap-2 border ${
                            isCorrect
                              ? 'bg-emerald-50 border-emerald-400 text-emerald-950 font-semibold'
                              : 'bg-white border-slate-200 text-slate-700'
                          }`}
                        >
                          <span className="font-bold">{meta.letter}.</span>
                          <span className="flex-1">{c}</span>
                          {isCorrect && <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                        </div>
                      );
                    })}
                  </div>
                  {(q.explanation || q.sourceRef) && (
                    <div className="text-xs text-slate-600 space-y-0.5 pt-1">
                      {q.explanation && <p><strong>Giải thích:</strong> {q.explanation}</p>}
                      {q.sourceRef && <p className="text-slate-500">Nguồn: {q.sourceRef}</p>}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-end gap-3">
              <Link
                href={`/host/create?edit=${encodeURIComponent(previewQuiz.id)}`}
                className="px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 transition-colors"
              >
                Chỉnh sửa bộ đề
              </Link>
              <button
                type="button"
                disabled={launchingId === previewQuiz.id}
                onClick={() => handleLaunchRoom(previewQuiz)}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 disabled:opacity-60 transition-colors"
              >
                <Play className="w-4 h-4" />
                <span>{launchingId === previewQuiz.id ? 'Đang mở phòng...' : 'Mở phòng live ngay'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <span>qxfied · Nền tảng quiz trực tiếp cho khách</span>
          <span>Dữ liệu phòng tạm thời tự động xóa sau khi kết thúc và hết hạn phiên.</span>
        </div>
      </footer>
    </div>
  );
}
