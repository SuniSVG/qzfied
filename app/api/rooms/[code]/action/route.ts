import { NextRequest, NextResponse } from 'next/server';
import {
  applyRoomAction,
  loadRoom,
  saveRoom,
  syncRoomTimer,
  withRoomLock,
} from '@/lib/room-store';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Dữ liệu không hợp lệ.' }, { status: 400 });
  }

  return withRoomLock(code, async () => {
    const room = await loadRoom(code);
    if (!room) {
      return NextResponse.json(
        { error: 'Phòng không tồn tại hoặc đã đóng.', code: 'ROOM_NOT_FOUND' },
        { status: 404 }
      );
    }

    syncRoomTimer(room);
    const result = applyRoomAction(room, body);

    if (result.status >= 400) {
      return NextResponse.json(
        { error: result.error, code: result.errorCode },
        { status: result.status }
      );
    }

    await saveRoom(room);
    return NextResponse.json({
      ok: true,
      version: room.version,
      playerId: result.playerId,
      snapshot: result.snapshot,
    });
  });
}
