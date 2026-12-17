'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Download,
  FileText,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { CHOICE_META } from '@/components/AnswerTileIcon';
import { loadLocalQuizzes, saveHostToken, saveLocalQuiz } from '@/lib/quiz-storage';
import type {
  DifficultyLevel,
  MusicMood,
  Question,
  Quiz,
  QuizLanguage,
} from '@/lib/types';

function createBlankQuestion(defaultTime: number): Question {
  return {
    id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    text: '',
    choices: ['', '', '', ''],
    correctIndex: 0,
    explanation: '',
    difficulty: 3,
    topic: 'Tổng hợp',
    timeLimitSec: defaultTime,
    qcStatus: 'edited',
  };
}

function HostCreateStudioInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get('edit');

  const [sourceMode, setSourceMode] = useState<'topic' | 'text' | 'file'>('topic');
  const [topicInput, setTopicInput] = useState('');
  const [textInput, setTextInput] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileExtractedText, setFileExtractedText] = useState('');
  const [fileBase64, setFileBase64] = useState<string | undefined>(undefined);
  const [fileMimeType, setFileMimeType] = useState<string | undefined>(undefined);
  const [fileReading, setFileReading] = useState(false);

  const [count, setCount] = useState(10);
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('mixed');
  const [language, setLanguage] = useState<QuizLanguage>('vi');
  const [timeLimitSec, setTimeLimitSec] = useState(20);
  const [musicMood, setMusicMood] = useState<MusicMood>('energetic');
  const [adaptiveDifficulty, setAdaptiveDifficulty] = useState(true);
  const [lateJoinAllowed, setLateJoinAllowed] = useState(true);

  const [generating, setGenerating] = useState(false);
  const [pipelineStage, setPipelineStage] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [regenLoadingId, setRegenLoadingId] = useState<string | null>(null);

  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [creatingRoom, setCreatingRoom] = useState(false);

  useEffect(() => {
    if (!editId) return;
    const id = setTimeout(() => {
      const all = loadLocalQuizzes();
      const found = all.find((q) => q.id === editId);
      if (found) {
        setQuiz({
          ...found,
          id: found.id.startsWith('starter-') ? `quiz-${Date.now()}` : found.id,
          questions: found.questions.map((item) => ({ ...item })),
        });
        setLanguage(found.language);
      }
    }, 0);
    return () => clearTimeout(id);
  }, [editId]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 15 * 1024 * 1024) {
      setErrorMsg('Tệp vượt quá giới hạn 15MB.');
      return;
    }

    setErrorMsg(null);
    setFileReading(true);
    setFileName(file.name);
    setFileExtractedText('');
    setFileBase64(undefined);
    setFileMimeType(undefined);

    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.txt') || lower.endsWith('.md')) {
        const text = await file.text();
        setFileExtractedText(text);
      } else if (lower.endsWith('.docx')) {
        const mammoth = await import('mammoth');
        const arrayBuf = await file.arrayBuffer();
        const result = await mammoth.extractRawText({ arrayBuffer: arrayBuf });
        setFileExtractedText(result.value || '');
      } else if (
        lower.endsWith('.pdf') ||
        file.type === 'application/pdf' ||
        file.type.startsWith('image/')
      ) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error('Không thể đọc tệp'));
          reader.readAsDataURL(file);
        });
        const base64 = dataUrl.split(',')[1] || '';
        setFileBase64(base64);
        setFileMimeType(file.type || (lower.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'));
      } else {
        setErrorMsg('Định dạng chưa hỗ trợ. Vui lòng chọn PDF, DOCX, TXT, MD hoặc ảnh PNG/JPG.');
        setFileName('');
      }
    } catch {
      setErrorMsg('Không thể trích xuất nội dung từ tệp này.');
    } finally {
      setFileReading(false);
    }
  };

  const handleGenerateAi = async () => {
    setErrorMsg(null);
    setGenerating(true);
    setPipelineStage('Đang phân tích nguồn nội dung...');

    const stageTimer1 = setTimeout(() => {
      setPipelineStage('Đang sinh bộ câu hỏi trắc nghiệm...');
    }, 2500);
    const stageTimer2 = setTimeout(() => {
      setPipelineStage('Đang kiểm định chất lượng và loại bỏ câu mơ hồ...');
    }, 6500);

    try {
      const res = await fetch('/api/quiz/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceType: sourceMode,
          topic: sourceMode === 'topic' ? topicInput : undefined,
          text:
            sourceMode === 'text'
              ? textInput
              : sourceMode === 'file' && fileExtractedText
              ? fileExtractedText
              : undefined,
          fileDataBase64: sourceMode === 'file' ? fileBase64 : undefined,
          fileMimeType: sourceMode === 'file' ? fileMimeType : undefined,
          fileName: sourceMode === 'file' ? fileName : undefined,
          count,
          difficulty,
          language,
          timeLimitSec,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Không thể sinh bộ câu hỏi.');
      }

      const newQuiz: Quiz = {
        id: `quiz-${Date.now()}`,
        title: data.title || (topicInput ? `Quiz: ${topicInput}` : 'Bộ câu hỏi AI'),
        language,
        source: {
          type: sourceMode,
          label:
            sourceMode === 'topic'
              ? `Chủ đề: ${topicInput}`
              : sourceMode === 'file'
              ? `Tài liệu: ${fileName}`
              : 'Văn bản dán trực tiếp',
          hash: data.sourceHash || String(Date.now()),
        },
        analysisSummary: data.analysisSummary,
        questions: data.questions || [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };

      setQuiz(newQuiz);
      saveLocalQuiz(newQuiz);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Có lỗi xảy ra khi gọi AI.');
    } finally {
      clearTimeout(stageTimer1);
      clearTimeout(stageTimer2);
      setGenerating(false);
      setPipelineStage('');
    }
  };

  const handleStartManual = () => {
    setErrorMsg(null);
    const blank: Quiz = {
      id: `quiz-${Date.now()}`,
      title: topicInput.trim() || 'Bộ câu hỏi mới',
      language,
      source: {
        type: 'manual',
        label: 'Soạn thủ công',
        hash: String(Date.now()),
      },
      questions: [createBlankQuestion(timeLimitSec)],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    setQuiz(blank);
  };

  const updateQuestion = (index: number, patch: Partial<Question>) => {
    if (!quiz) return;
    const next = [...quiz.questions];
    next[index] = { ...next[index], ...patch, qcStatus: 'edited' };
    setQuiz({ ...quiz, questions: next });
  };

  const updateChoice = (qIndex: number, cIndex: number, val: string) => {
    if (!quiz) return;
    const next = [...quiz.questions];
    const choices = [...next[qIndex].choices] as [string, string, string, string];
    choices[cIndex] = val;
    next[qIndex] = { ...next[qIndex], choices, qcStatus: 'edited' };
    setQuiz({ ...quiz, questions: next });
  };

  const moveQuestion = (index: number, dir: -1 | 1) => {
    if (!quiz) return;
    const target = index + dir;
    if (target < 0 || target >= quiz.questions.length) return;
    const next = [...quiz.questions];
    [next[index], next[target]] = [next[target], next[index]];
    setQuiz({ ...quiz, questions: next });
  };

  const deleteQuestion = (index: number) => {
    if (!quiz) return;
    const next = quiz.questions.filter((_, i) => i !== index);
    setQuiz({ ...quiz, questions: next });
  };

  const handleRegenerateSingle = async (index: number) => {
    if (!quiz) return;
    const target = quiz.questions[index];
    setRegenLoadingId(target.id);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/quiz/regenerate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: target.topic || topicInput || quiz.title,
          quizTitle: quiz.title,
          existingQuestion: target,
          language: quiz.language,
          timeLimitSec: target.timeLimitSec,
          avoidTexts: quiz.questions.map((q) => q.text),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không thể sinh lại câu hỏi.');
      const next = [...quiz.questions];
      next[index] = data.question;
      setQuiz({ ...quiz, questions: next });
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi khi sinh lại câu hỏi.');
    } finally {
      setRegenLoadingId(null);
    }
  };

  const handleSave = () => {
    if (!quiz) return;
    saveLocalQuiz(quiz);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleExportJson = () => {
    if (!quiz) return;
    const blob = new Blob([JSON.stringify(quiz, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${quiz.title.toLowerCase().replace(/[^a-z0-9]+/gi, '-').slice(0, 40) || 'qxfied'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleLaunchRoom = async () => {
    if (!quiz) return;
    const validQuestions = quiz.questions.filter(
      (q) => q.text.trim().length > 0 && q.choices.every((c) => c.trim().length > 0)
    );
    if (validQuestions.length === 0) {
      setErrorMsg('Cần ít nhất 1 câu hỏi có đủ nội dung và 4 đáp án trước khi mở phòng.');
      return;
    }

    const cleanQuiz: Quiz = { ...quiz, questions: validQuestions };
    saveLocalQuiz(cleanQuiz);
    setCreatingRoom(true);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          quiz: cleanQuiz,
          settings: {
            musicMood,
            lateJoinAllowed,
            adaptiveDifficulty,
            maxPlayers: 100,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không thể tạo phòng.');
      saveHostToken(data.code, data.hostToken);
      router.push(`/host/${data.code}`);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi khi tạo phòng.');
      setCreatingRoom(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Navbar />

      <main className="mx-auto max-w-6xl w-full px-6 py-10 space-y-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
              {quiz ? 'Duyệt & Chỉnh sửa Bộ câu hỏi' : 'Tạo bộ câu hỏi mới'}
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              {quiz
                ? 'Kiểm tra từng câu hỏi, chỉnh sửa nội dung hoặc nhờ AI sinh lại trước khi mở phòng.'
                : 'Chọn tài liệu, văn bản hoặc chủ đề để AI phân tích, sinh câu hỏi và kiểm định chất lượng.'}
            </p>
          </div>
          {quiz && (
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setQuiz(null)}
                className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 transition-colors"
              >
                Tạo bộ khác
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-800 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Xuất JSON</span>
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-800 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 transition-colors"
              >
                {savedNotice ? <Check className="w-4 h-4 text-emerald-600" /> : <Save className="w-4 h-4" />}
                <span>{savedNotice ? 'Đã lưu' : 'Lưu vào máy'}</span>
              </button>
              <button
                type="button"
                disabled={creatingRoom}
                onClick={handleLaunchRoom}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 disabled:opacity-60 transition-colors"
              >
                <Play className="w-4 h-4" />
                <span>{creatingRoom ? 'Đang mở phòng...' : 'Tạo phòng live'}</span>
              </button>
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="p-4 rounded-xl border border-rose-200 bg-rose-50 text-sm text-rose-800">
            {errorMsg}
          </div>
        )}

        {!quiz ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left: Source Input */}
            <div className="lg:col-span-7 p-6 sm:p-8 rounded-2xl border border-slate-200 bg-white space-y-6">
              <div>
                <label className="block text-sm font-semibold text-slate-900 mb-3">
                  01. Chọn nguồn nội dung
                </label>
                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setSourceMode('topic')}
                    className={`py-2.5 px-3 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                      sourceMode === 'topic'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Nhập chủ đề
                  </button>
                  <button
                    type="button"
                    onClick={() => setSourceMode('file')}
                    className={`py-2.5 px-3 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                      sourceMode === 'file'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Tải tài liệu
                  </button>
                  <button
                    type="button"
                    onClick={() => setSourceMode('text')}
                    className={`py-2.5 px-3 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                      sourceMode === 'text'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Dán văn bản
                  </button>
                </div>
              </div>

              {sourceMode === 'topic' && (
                <div className="space-y-3">
                  <label htmlFor="topic-input" className="block text-sm font-medium text-slate-700">
                    Chủ đề hoặc bài học bạn muốn kiểm tra
                  </label>
                  <input
                    id="topic-input"
                    type="text"
                    value={topicInput}
                    onChange={(e) => setTopicInput(e.target.value)}
                    placeholder="Ví dụ: Lịch sử nhà Trần, Quang hợp ở thực vật, Kiến trúc Microservices..."
                    className="w-full px-4 py-3 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                  <p className="text-xs text-slate-500">
                    Mẹo: Mô tả thêm đối tượng người chơi (VD: học sinh lớp 10, sinh viên năm nhất) để AI căn chỉnh mức độ chính xác hơn.
                  </p>
                </div>
              )}

              {sourceMode === 'file' && (
                <div className="space-y-4">
                  <label
                    htmlFor="file-upload"
                    className="flex flex-col items-center justify-center p-8 border-2 border-dashed border-slate-300 rounded-2xl bg-slate-50 hover:bg-slate-100/70 transition-colors cursor-pointer text-center"
                  >
                    <Upload className="w-8 h-8 text-indigo-600 mb-3" />
                    <span className="text-sm font-semibold text-slate-900">
                      {fileReading ? 'Đang đọc tài liệu...' : fileName || 'Chọn tài liệu PDF, DOCX, TXT, MD hoặc ảnh chụp trang sách'}
                    </span>
                    <span className="mt-1 text-xs text-slate-500">
                      Tối đa 15MB · Ảnh chụp và PDF scan được AI đọc trực tiếp · Không chia sẻ công khai
                    </span>
                    <input
                      id="file-upload"
                      type="file"
                      accept=".pdf,.docx,.txt,.md,image/png,image/jpeg,image/webp"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>

                  {fileExtractedText && (
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="flex items-center gap-2 text-xs font-medium text-slate-600 mb-1.5">
                        <FileText className="w-4 h-4" />
                        <span>Đã trích xuất {fileExtractedText.length.toLocaleString('vi-VN')} ký tự từ {fileName}</span>
                      </div>
                      <p className="text-xs text-slate-500 line-clamp-3">{fileExtractedText}</p>
                    </div>
                  )}

                  {fileBase64 && (
                    <p className="text-xs text-slate-600">
                      Tệp <strong>{fileName}</strong> đã sẵn sàng để Gemini phân tích đa phương thức.
                    </p>
                  )}
                </div>
              )}

              {sourceMode === 'text' && (
                <div className="space-y-2">
                  <label htmlFor="text-input" className="block text-sm font-medium text-slate-700">
                    Dán nội dung bài giảng, ghi chú hoặc tài liệu tham khảo
                  </label>
                  <textarea
                    id="text-input"
                    rows={8}
                    value={textInput}
                    onChange={(e) => setTextInput(e.target.value)}
                    placeholder="Dán đoạn văn bản từ giáo trình, slide hoặc tài liệu học tập tại đây (tối thiểu 30 ký tự)..."
                    className="w-full px-4 py-3 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600 leading-relaxed"
                  />
                  <div className="text-xs text-slate-500 tabular-nums text-right">
                    {textInput.length.toLocaleString('vi-VN')} ký tự
                  </div>
                </div>
              )}

              <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={handleStartManual}
                  className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 transition-colors"
                >
                  Tự soạn thủ công
                </button>

                <button
                  type="button"
                  disabled={generating || fileReading}
                  onClick={handleGenerateAi}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 disabled:opacity-60 transition-colors"
                >
                  {generating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{pipelineStage || 'Đang xử lý...'}</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>AI Phân tích &amp; Sinh câu hỏi</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Right: Configuration */}
            <div className="lg:col-span-5 p-6 sm:p-8 rounded-2xl border border-slate-200 bg-white space-y-6">
              <h2 className="text-base font-bold text-slate-900">02. Cấu hình bộ câu hỏi &amp; phòng</h2>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-sm">
                  <label htmlFor="count-range" className="font-medium text-slate-700">
                    Số lượng câu hỏi
                  </label>
                  <span className="font-mono font-bold text-indigo-600 tabular-nums">{count} câu</span>
                </div>
                <input
                  id="count-range"
                  type="range"
                  min={5}
                  max={50}
                  step={1}
                  value={count}
                  onChange={(e) => setCount(Number(e.target.value))}
                  className="w-full accent-indigo-600"
                />
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {[5, 7, 10, 15, 20, 30, 50].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setCount(preset)}
                      className={`px-2.5 py-1 text-xs font-mono font-semibold rounded-lg border transition-colors tabular-nums ${
                        count === preset
                          ? 'bg-indigo-600 border-indigo-600 text-white'
                          : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="difficulty-select" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Độ khó
                  </label>
                  <select
                    id="difficulty-select"
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
                    className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  >
                    <option value="mixed">Hỗn hợp (khuyên dùng)</option>
                    <option value="easy">Dễ</option>
                    <option value="medium">Trung bình</option>
                    <option value="hard">Khó</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="lang-select" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Ngôn ngữ câu hỏi
                  </label>
                  <select
                    id="lang-select"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as QuizLanguage)}
                    className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  >
                    <option value="vi">Tiếng Việt</option>
                    <option value="en">English</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="time-select" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Thời gian mỗi câu
                  </label>
                  <select
                    id="time-select"
                    value={timeLimitSec}
                    onChange={(e) => setTimeLimitSec(Number(e.target.value))}
                    className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  >
                    <option value={10}>10 giây (Tốc độ)</option>
                    <option value={20}>20 giây (Chuẩn)</option>
                    <option value={30}>30 giây (Suy luận)</option>
                    <option value={60}>60 giây (Bài tính)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="mood-select" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Nhạc nền mặc định
                  </label>
                  <select
                    id="mood-select"
                    value={musicMood}
                    onChange={(e) => setMusicMood(e.target.value as MusicMood)}
                    className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  >
                    <option value="energetic">Sôi động</option>
                    <option value="focused">Tập trung</option>
                    <option value="chill">Nhẹ nhàng</option>
                    <option value="dramatic">Kịch tính</option>
                  </select>
                </div>
              </div>

              <div className="space-y-3 pt-2 border-t border-slate-100">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={adaptiveDifficulty}
                    onChange={(e) => setAdaptiveDifficulty(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
                  />
                  <span className="text-sm text-slate-700">
                    <strong className="font-semibold text-slate-900">Thích ứng độ khó trong trận:</strong> Tự động chọn câu khó hơn khi lớp đúng trên 85% hoặc câu dễ hơn khi dưới 35%.
                  </span>
                </label>

                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={lateJoinAllowed}
                    onChange={(e) => setLateJoinAllowed(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
                  />
                  <span className="text-sm text-slate-700">
                    <strong className="font-semibold text-slate-900">Cho phép vào giữa trận:</strong> Người chơi vào muộn vẫn tham gia được các câu tiếp theo.
                  </span>
                </label>
              </div>
            </div>
          </div>
        ) : (
          /* Question Editor */
          <div className="space-y-6">
            <div className="p-6 rounded-2xl border border-slate-200 bg-white space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                <div className="md:col-span-7">
                  <label htmlFor="quiz-title-input" className="block text-xs font-semibold text-slate-500 mb-1.5">
                    Tên bộ đề
                  </label>
                  <input
                    id="quiz-title-input"
                    type="text"
                    value={quiz.title}
                    onChange={(e) => setQuiz({ ...quiz, title: e.target.value })}
                    className="w-full px-4 py-2.5 text-lg font-bold bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                <div className="md:col-span-5 flex flex-wrap items-center gap-3 text-xs text-slate-600 pb-2 tabular-nums">
                  <span>{quiz.questions.length} câu hỏi</span>
                  <span aria-hidden="true">·</span>
                  <span>{quiz.language === 'vi' ? 'Tiếng Việt' : 'English'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{quiz.source.label}</span>
                </div>
              </div>

              {quiz.analysisSummary && quiz.analysisSummary.topics.length > 0 && (
                <div className="pt-3 border-t border-slate-100 text-xs text-slate-600">
                  <span className="font-semibold text-slate-800">Chủ đề đã phân tích: </span>
                  {quiz.analysisSummary.topics.join(' · ')}
                </div>
              )}
            </div>

            <div className="space-y-5">
              {quiz.questions.map((q, qIdx) => (
                <div
                  key={q.id}
                  className="p-6 rounded-2xl border border-slate-200 bg-white space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                      <span className="font-bold text-sm text-slate-900">Câu {qIdx + 1}</span>
                      <span aria-hidden="true">·</span>
                      <span>Độ khó {q.difficulty}/5</span>
                      <span aria-hidden="true">·</span>
                      <span>{q.timeLimitSec} giây</span>
                      <span aria-hidden="true">·</span>
                      <span>{q.topic}</span>
                      {q.qcNote && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className={q.qcStatus === 'flagged' ? 'text-amber-700 font-medium' : 'text-emerald-700'}>
                            QC: {q.qcNote}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={regenLoadingId === q.id}
                        onClick={() => handleRegenerateSingle(qIdx)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 rounded-lg hover:bg-indigo-100 disabled:opacity-50 transition-colors whitespace-nowrap"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${regenLoadingId === q.id ? 'animate-spin' : ''}`} />
                        <span>AI sinh lại câu này</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => moveQuestion(qIdx, -1)}
                        disabled={qIdx === 0}
                        aria-label="Di chuyển lên"
                        className="p-1.5 text-slate-500 hover:text-slate-900 disabled:opacity-30"
                      >
                        <ArrowUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveQuestion(qIdx, 1)}
                        disabled={qIdx === quiz.questions.length - 1}
                        aria-label="Di chuyển xuống"
                        className="p-1.5 text-slate-500 hover:text-slate-900 disabled:opacity-30"
                      >
                        <ArrowDown className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteQuestion(qIdx)}
                        aria-label="Xóa câu hỏi"
                        className="p-1.5 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <textarea
                    rows={2}
                    value={q.text}
                    onChange={(e) => updateQuestion(qIdx, { text: e.target.value })}
                    placeholder="Nhập nội dung câu hỏi..."
                    className="w-full px-4 py-2.5 text-base font-semibold bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {q.choices.map((choice, cIdx) => {
                      const isCorrect = q.correctIndex === cIdx;
                      const meta = CHOICE_META[cIdx];
                      return (
                        <div
                          key={cIdx}
                          className={`flex items-center gap-2.5 p-2.5 rounded-xl border ${
                            isCorrect
                              ? 'border-emerald-500 bg-emerald-50/50'
                              : 'border-slate-200 bg-white'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => updateQuestion(qIdx, { correctIndex: cIdx as 0 | 1 | 2 | 3 })}
                            aria-label={`Đặt đáp án ${meta.letter} là đúng`}
                            className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 transition-colors ${
                              isCorrect
                                ? 'bg-emerald-600 text-white'
                                : `${meta.bg} text-white opacity-80 hover:opacity-100`
                            }`}
                          >
                            {isCorrect ? <Check className="w-4 h-4" /> : meta.letter}
                          </button>
                          <input
                            type="text"
                            value={choice}
                            onChange={(e) => updateChoice(qIdx, cIdx, e.target.value)}
                            placeholder={`Đáp án ${meta.letter}`}
                            className="flex-1 text-sm bg-transparent focus:outline-none text-slate-900"
                          />
                        </div>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-1">
                    <div className="md:col-span-6">
                      <input
                        type="text"
                        value={q.explanation}
                        onChange={(e) => updateQuestion(qIdx, { explanation: e.target.value })}
                        placeholder="Giải thích ngắn sau khi mở đáp án..."
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <select
                        value={q.timeLimitSec}
                        onChange={(e) => updateQuestion(qIdx, { timeLimitSec: Number(e.target.value) })}
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                      >
                        <option value={10}>10 giây</option>
                        <option value={20}>20 giây</option>
                        <option value={30}>30 giây</option>
                        <option value={60}>60 giây</option>
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <select
                        value={q.difficulty}
                        onChange={(e) =>
                          updateQuestion(qIdx, { difficulty: Number(e.target.value) as 1 | 2 | 3 | 4 | 5 })
                        }
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                      >
                        <option value={1}>Mức 1 (Rất dễ)</option>
                        <option value={2}>Mức 2 (Dễ)</option>
                        <option value={3}>Mức 3 (Vừa)</option>
                        <option value={4}>Mức 4 (Khó)</option>
                        <option value={5}>Mức 5 (Rất khó)</option>
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <input
                        type="text"
                        value={q.sourceRef || ''}
                        onChange={(e) => updateQuestion(qIdx, { sourceRef: e.target.value })}
                        placeholder="Trích dẫn nguồn"
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
              <button
                type="button"
                onClick={() =>
                  setQuiz({
                    ...quiz,
                    questions: [...quiz.questions, createBlankQuestion(timeLimitSec)],
                  })
                }
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Thêm câu hỏi thủ công</span>
              </button>

              <button
                type="button"
                disabled={creatingRoom}
                onClick={handleLaunchRoom}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 disabled:opacity-60 transition-colors"
              >
                <Play className="w-4 h-4" />
                <span>{creatingRoom ? 'Đang mở phòng...' : 'Tạo phòng live ngay'}</span>
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default function HostCreatePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">
          Đang tải trình tạo quiz...
        </div>
      }
    >
      <HostCreateStudioInner />
    </Suspense>
  );
}
