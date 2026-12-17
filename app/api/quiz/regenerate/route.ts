import { NextRequest, NextResponse } from 'next/server';
import { regenerateSingleQuestion } from '@/lib/gemini';
import { checkRateLimit } from '@/lib/room-store';
import type { QuizLanguage } from '@/lib/types';

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'guest';
    const rl = checkRateLimit(`regen:${ip}`, 30, 60 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Đã chạm giới hạn sinh lại câu hỏi trong giờ này. Bạn có thể tự chỉnh sửa trực tiếp.' },
        { status: 429 }
      );
    }

    const body = await req.json();
    const question = await regenerateSingleQuestion({
      topic: String(body.topic || 'Kiến thức chung'),
      quizTitle: String(body.quizTitle || 'qxfied'),
      existingQuestion: body.existingQuestion,
      instruction: typeof body.instruction === 'string' ? body.instruction : undefined,
      language: (body.language === 'en' ? 'en' : 'vi') as QuizLanguage,
      timeLimitSec: Number(body.timeLimitSec) || 20,
      avoidTexts: Array.isArray(body.avoidTexts) ? body.avoidTexts : undefined,
    });

    return NextResponse.json({ question });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Không thể sinh lại câu hỏi.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
