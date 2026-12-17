import { NextRequest, NextResponse } from 'next/server';
import { loadRoom, saveRoom, syncRoomTimer } from '@/lib/room-store';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  try {
    const room = await loadRoom(code);
    if (!room) {
      return NextResponse.json({ exists: false }, { status: 404 });
    }

    if (syncRoomTimer(room)) {
      await saveRoom(room);
    }

    return NextResponse.json({
      exists: true,
      code: room.code,
      quizTitle: room.quiz.title,
      status: room.status,
      playerCount: Object.keys(room.players).length,
      maxPlayers: room.settings.maxPlayers,
      lateJoinAllowed: room.settings.lateJoinAllowed,
    });
  } catch (err) {
    console.error('[rooms/code] storage error:', err);
    return NextResponse.json(
      { exists: false, error: 'Không đọc được dữ liệu phòng từ máy chủ.', code: 'STORAGE_ERROR' },
      { status: 503 }
    );
  }
}
