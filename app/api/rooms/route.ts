import { NextRequest, NextResponse } from 'next/server';
import { buildRoomSnapshot, createRoomRecord } from '@/lib/room-store';
import type { Quiz, RoomSettings } from '@/lib/types';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const quiz = body.quiz as Quiz | undefined;
    const settings = (body.settings || {}) as Partial<RoomSettings>;

    if (!quiz || !Array.isArray(quiz.questions) || quiz.questions.length === 0) {
      return NextResponse.json({ error: 'Bộ đề cần có ít nhất 1 câu hỏi.' }, { status: 400 });
    }

    const { code, hostToken, room } = await createRoomRecord(quiz, settings);
    return NextResponse.json({
      code,
      hostToken,
      snapshot: buildRoomSnapshot(room, 'host'),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Không thể tạo phòng.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
