import { NextRequest, NextResponse } from 'next/server';
import {
  buildRoomSnapshot,
  hashToken,
  loadRoom,
  saveRoom,
  syncRoomTimer,
  withRoomLock,
} from '@/lib/room-store';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const role = req.nextUrl.searchParams.get('role') === 'host' ? 'host' : 'player';
  const sinceVersion = Number(req.nextUrl.searchParams.get('sinceVersion') || '-1');
  const hostToken = req.headers.get('x-host-token') || '';
  const playerToken = req.headers.get('x-player-token') || '';

  try {
  return await withRoomLock(code, async () => {
    const room = await loadRoom(code);
    if (!room) {
      return NextResponse.json(
        { error: 'Phòng không tồn tại hoặc đã đóng.', code: 'ROOM_NOT_FOUND' },
        { status: 404 }
      );
    }

    let playerId: string | undefined;
    if (role === 'host') {
      if (!hostToken || hashToken(hostToken) !== room.hostTokenHash) {
        return NextResponse.json(
          { error: 'Không có quyền điều khiển phòng này.', code: 'UNAUTHORIZED' },
          { status: 403 }
        );
      }
    } else {
      if (!playerToken) {
        return NextResponse.json(
          { error: 'Thiếu mã phiên người chơi.', code: 'UNAUTHORIZED' },
          { status: 401 }
        );
      }
      const tokenHash = hashToken(playerToken);
      const player = Object.values(room.players).find((p) => p.tokenHash === tokenHash);
      if (!player) {
        return NextResponse.json(
          { error: 'Bạn đã rời hoặc bị mời khỏi phòng.', code: 'KICKED' },
          { status: 403 }
        );
      }
      playerId = player.id;
      const now = Date.now();
      // Keep lastSeenAt fresh without bumping version unnecessarily unless offline->online
      const wasOffline = !player.connected;
      player.lastSeenAt = now;
      player.connected = true;
      if (wasOffline) {
        room.version += 1;
        await saveRoom(room);
      }
    }

    if (syncRoomTimer(room)) {
      await saveRoom(room);
    }

    if (sinceVersion === room.version) {
      return NextResponse.json({ unchanged: true, version: room.version });
    }

    return NextResponse.json({
      unchanged: false,
      version: room.version,
      snapshot: buildRoomSnapshot(room, role, playerId),
    });
  });
  } catch (err) {
    console.error('[rooms/state] storage error:', err);
    return NextResponse.json(
      { error: 'Không đọc được dữ liệu phòng từ máy chủ. Vui lòng tải lại trang.', code: 'STORAGE_ERROR' },
      { status: 503 }
    );
  }
}
