import { NextRequest, NextResponse } from 'next/server';
import { analyzeSourceWithCache, generateQuizQuestions, runQcPass } from '@/lib/gemini';
import { checkRateLimit } from '@/lib/room-store';
import type { DifficultyLevel, QuizLanguage } from '@/lib/types';

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'guest';
    const rl = checkRateLimit(`gen:${ip}`, 10, 60 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        {
          error: `Bạn đã đạt giới hạn tạo bộ câu hỏi AI theo giờ. Vui lòng thử lại sau ${Math.ceil(rl.retryAfterSec / 60)} phút hoặc tạo thủ công.`,
        },
        { status: 429 }
      );
    }

    const body = await req.json();
    const sourceType = body.sourceType as 'file' | 'text' | 'topic';
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
    const fileDataBase64 = typeof body.fileDataBase64 === 'string' ? body.fileDataBase64 : undefined;
    const fileMimeType = typeof body.fileMimeType === 'string' ? body.fileMimeType : undefined;
    const fileName = typeof body.fileName === 'string' ? body.fileName : undefined;

    if (sourceType === 'topic' && topic.length < 2) {
      return NextResponse.json({ error: 'Vui lòng nhập chủ đề ít nhất 2 ký tự.' }, { status: 400 });
    }
    if (sourceType === 'text' && text.length < 30) {
      return NextResponse.json({ error: 'Văn bản nguồn cần ít nhất 30 ký tự để tạo câu hỏi chính xác.' }, { status: 400 });
    }
    if (sourceType === 'file' && !fileDataBase64 && text.length < 30) {
      return NextResponse.json({ error: 'Không đọc được nội dung tài liệu tải lên.' }, { status: 400 });
    }

    if (fileDataBase64 && fileDataBase64.length > 14 * 1024 * 1024) {
      return NextResponse.json({ error: 'Tệp tải lên vượt quá giới hạn cho phép.' }, { status: 400 });
    }

    const count = Math.min(50, Math.max(5, Number(body.count) || 10));
    const difficulty = (['easy', 'medium', 'hard', 'mixed'].includes(body.difficulty)
      ? body.difficulty
      : 'mixed') as DifficultyLevel;
    const language = (body.language === 'en' ? 'en' : 'vi') as QuizLanguage;
    const timeLimitSec = [10, 20, 30, 60].includes(Number(body.timeLimitSec))
      ? Number(body.timeLimitSec)
      : 20;

    // Step 1: Analyze (with cache & multimodal OCR if image/PDF)
    const analysis = await analyzeSourceWithCache(
      { sourceType, text, topic, fileDataBase64, fileMimeType, fileName },
      language
    );

    // Step 2: Generate structured questions
    const generated = await generateQuizQuestions({
      summary: analysis.summary,
      contextText: analysis.extractedContext,
      count,
      difficulty,
      language,
      timeLimitSec,
    });

    // Step 3: QC pass
    const verifiedQuestions = await runQcPass({
      questions: generated.questions,
      contextText: analysis.extractedContext,
      language,
    });

    return NextResponse.json({
      title: generated.title,
      language,
      sourceHash: analysis.contentHash,
      cacheHit: analysis.cacheHit,
      analysisSummary: analysis.summary,
      questions: verifiedQuestions,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Lỗi khi gọi Gemini AI.';
    console.error('Quiz generate error:', err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
