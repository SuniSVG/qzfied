import { PlayerRoomClient } from '@/components/PlayerRoomClient';

export default async function RoomJoinRoute({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  return <PlayerRoomClient code={code} />;
}
