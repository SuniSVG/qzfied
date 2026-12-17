import { NextRequest, NextResponse } from 'next/server';
import { generateRoomCsv, hashToken, loadRoom } from '@/lib/room-store';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  try {
    const room = await loadRoom(code);
    if (!room) {
      return NextResponse.json({ error: 'Phòng không tồn tại.' }, { status: 404 });
    }

    const hostToken = req.headers.get('x-host-token') || '';
    if (!hostToken || hashToken(hostToken) !== room.hostTokenHash) {
      return NextResponse.json({ error: 'Không có quyền xuất kết quả.' }, { status: 403 });
    }

    const csv = generateRoomCsv(room);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="qxfied-${room.code}.csv"`,
      },
    });
  } catch (err) {
    console.error('[rooms/export] error:', err);
    return NextResponse.json({ error: 'Không xuất được kết quả phòng.' }, { status: 503 });
  }
}
