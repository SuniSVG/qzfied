import { NextRequest, NextResponse } from 'next/server';
import { analyzePostGameWithAi } from '@/lib/gemini';
import { hashToken, loadRoom } from '@/lib/room-store';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const code = String(body.code || '').toUpperCase().trim();
    const hostToken = req.headers.get('x-host-token') || String(body.hostToken || '');

    const room = await loadRoom(code);
    if (!room) {
      return NextResponse.json({ error: 'Phòng không tồn tại.' }, { status: 404 });
    }
    if (!hostToken || hashToken(hostToken) !== room.hostTokenHash) {
      return NextResponse.json({ error: 'Không có quyền phân tích phòng này.' }, { status: 403 });
    }
    if (room.questionStatsHistory.length === 0) {
      return NextResponse.json({ error: 'Chưa có dữ liệu câu hỏi đã trả lời để phân tích.' }, { status: 400 });
    }

    const analysis = await analyzePostGameWithAi({
      quizTitle: room.quiz.title,
      language: room.quiz.language,
      stats: room.questionStatsHistory,
      questions: room.quiz.questions,
    });

    return NextResponse.json({ analysis });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Không thể phân tích sau trận.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
