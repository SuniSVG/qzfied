import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import type {
  ClientQuestionPayload,
  LeaderboardEntry,
  MusicMood,
  Player,
  Question,
  QuestionStats,
  Quiz,
  QuizAnalysisSummary,
  RevealPayload,
  RoomSettings,
  RoomSnapshot,
  RoomStatus,
} from './types';
import { generateRoomCode, validateNickname } from './profanity';

export interface AnswerRecord {
  playerId: string;
  questionId: string;
  choiceIndex: 0 | 1 | 2 | 3;
  receivedAt: number;
  elapsedMs: number;
  points: number;
  isCorrect: boolean;
}

export interface InternalPlayer extends Player {
  tokenHash: string;
  prevRank: number;
  lastSeenAt: number;
}

export interface RoomRecord {
  code: string;
  version: number;
  status: RoomStatus;
  hostTokenHash: string;
  quiz: Quiz;
  settings: RoomSettings;
  createdAt: number;
  lastActivityAt: number;
  phaseStartedAt: number;
  currentQuestionIndex: number;
  askedQuestionIds: string[];
  activeQuestion: Question | null;
  activeAdaptiveNote?: string;
  answersByQuestion: Record<string, Record<string, AnswerRecord>>;
  questionStatsHistory: QuestionStats[];
  players: Record<string, InternalPlayer>;
  bannedNicknames: string[];
}

interface GlobalMemoryState {
  rooms: Map<string, RoomRecord>;
  analysisCache: Map<string, { summary: QuizAnalysisSummary; cachedAt: number }>;
  rateLimits: Map<string, { count: number; resetAt: number }>;
  locks: Map<string, Promise<unknown>>;
}

declare global {
  var __quizRoomServerlessStore: GlobalMemoryState | undefined;
}

const TMP_DIR = path.join('/tmp', 'quizroom-rooms');

export function getGlobalStore(): GlobalMemoryState {
  if (!globalThis.__quizRoomServerlessStore) {
    globalThis.__quizRoomServerlessStore = {
      rooms: new Map(),
      analysisCache: new Map(),
      rateLimits: new Map(),
      locks: new Map(),
    };
  }
  return globalThis.__quizRoomServerlessStore;
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; remaining: number; retryAfterSec: number } {
  const store = getGlobalStore();
  const now = Date.now();
  const existing = store.rateLimits.get(key);
  if (!existing || now > existing.resetAt) {
    store.rateLimits.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: maxRequests - 1, retryAfterSec: Math.ceil(windowMs / 1000) };
  }
  if (existing.count >= maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }
  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - existing.count),
    retryAfterSec: Math.ceil((existing.resetAt - now) / 1000),
  };
}

const BLOB_STORE_NAME = 'quizroom-rooms';

// On Netlify, serverless instances do NOT share /tmp or memory. A room created
// on one instance is invisible to the others, so rooms must live in Netlify
// Blobs there. Local dev falls back to /tmp + memory.
function usesSharedStorage(): boolean {
  return Boolean(process.env.NETLIFY || process.env.NETLIFY_BLOBS_CONTEXT);
}

async function getNetlifyBlobStore() {
  const { getStore } = await import('@netlify/blobs');
  return getStore({ name: BLOB_STORE_NAME, consistency: 'strong' });
}

export async function saveRoom(room: RoomRecord): Promise<void> {
  const code = room.code.toUpperCase();
  getGlobalStore().rooms.set(code, room);

  if (usesSharedStorage()) {
    try {
      const store = await getNetlifyBlobStore();
      await store.setJSON(code, room);
    } catch (err) {
      // Do not silently fall back: players on other instances could never find the room.
      console.error('[room-store] Failed to save room to Netlify Blobs:', err);
      throw new Error('Không thể lưu phòng lên máy chủ. Vui lòng thử lại sau ít phút.');
    }
    return;
  }

  try {
    await fs.mkdir(TMP_DIR, { recursive: true });
    await fs.writeFile(path.join(TMP_DIR, `${code}.json`), JSON.stringify(room), 'utf8');
  } catch {
    // Local dev: in-memory copy is already populated
  }
}

export async function deleteRoom(code: string): Promise<void> {
  const upper = code.toUpperCase();
  getGlobalStore().rooms.delete(upper);

  if (usesSharedStorage()) {
    try {
      const store = await getNetlifyBlobStore();
      await store.delete(upper);
    } catch (err) {
      console.warn('[room-store] Failed to delete room blob:', err);
    }
    return;
  }

  try {
    await fs.unlink(path.join(TMP_DIR, `${upper}.json`));
  } catch {
    // Ignore
  }
}

export async function loadRoom(code: string): Promise<RoomRecord | null> {
  const upper = code.toUpperCase().trim();
  if (!upper) return null;

  let room: RoomRecord | null = null;

  if (usesSharedStorage()) {
    // Read straight from Blobs (no per-instance cache). A missing blob means the room does not exist.
    const store = await getNetlifyBlobStore();
    room = ((await store.get(upper, { type: 'json' })) as RoomRecord | null) ?? null;
  } else {
    try {
      const raw = await fs.readFile(path.join(TMP_DIR, `${upper}.json`), 'utf8');
      room = JSON.parse(raw) as RoomRecord;
    } catch {
      room = getGlobalStore().rooms.get(upper) || null;
    }
  }

  if (!room) return null;
  getGlobalStore().rooms.set(upper, room);

  // Enforce 2-hour inactivity TTL
  if (Date.now() - room.lastActivityAt > 2 * 60 * 60 * 1000) {
    await deleteRoom(upper);
    return null;
  }

  return room;
}

export async function withRoomLock<T>(code: string, fn: () => Promise<T>): Promise<T> {
  const upper = code.toUpperCase();
  const locks = getGlobalStore().locks;
  const prev = locks.get(upper) || Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((res) => {
    release = res;
  });
  locks.set(upper, next);
  try {
    await prev;
    return await fn();
  } finally {
    release();
    if (locks.get(upper) === next) {
      locks.delete(upper);
    }
  }
}

export async function createRoomRecord(
  quiz: Quiz,
  settings: Partial<RoomSettings> = {}
): Promise<{ code: string; hostToken: string; room: RoomRecord }> {
  const store = getGlobalStore();
  const existingCodes = new Set(store.rooms.keys());
  let code = generateRoomCode(existingCodes);

  // Ensure code does not collide in persistent storage
  for (let i = 0; i < 8; i++) {
    const existing = await loadRoom(code);
    if (!existing) break;
    existingCodes.add(code);
    code = generateRoomCode(existingCodes);
  }

  const hostToken = crypto.randomBytes(24).toString('hex');
  const now = Date.now();

  const room: RoomRecord = {
    code,
    version: 1,
    status: 'LOBBY',
    hostTokenHash: hashToken(hostToken),
    quiz: {
      ...quiz,
      questions: quiz.questions.map((q) => ({ ...q })),
    },
    settings: {
      musicMood: settings.musicMood ?? 'energetic',
      maxPlayers: Math.min(100, Math.max(2, settings.maxPlayers ?? 100)),
      lateJoinAllowed: settings.lateJoinAllowed ?? true,
      adaptiveDifficulty: settings.adaptiveDifficulty ?? true,
    },
    createdAt: now,
    lastActivityAt: now,
    phaseStartedAt: now,
    currentQuestionIndex: -1,
    askedQuestionIds: [],
    activeQuestion: null,
    answersByQuestion: {},
    questionStatsHistory: [],
    players: {},
    bannedNicknames: [],
  };

  await saveRoom(room);
  return { code, hostToken, room };
}

export function buildQuestionCounts(room: RoomRecord, questionId: string): [number, number, number, number] {
  const counts: [number, number, number, number] = [0, 0, 0, 0];
  const answers = room.answersByQuestion[questionId];
  if (!answers) return counts;
  for (const ans of Object.values(answers)) {
    if (ans.choiceIndex >= 0 && ans.choiceIndex <= 3) {
      counts[ans.choiceIndex] += 1;
    }
  }
  return counts;
}

export function computeLeaderboard(room: RoomRecord): LeaderboardEntry[] {
  const sorted = Object.values(room.players).sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.totalCorrectTimeMs !== b.totalCorrectTimeMs) {
      return a.totalCorrectTimeMs - b.totalCorrectTimeMs;
    }
    return a.joinedAt - b.joinedAt;
  });

  return sorted.map((p, idx) => {
    const rank = idx + 1;
    const prevRank = p.prevRank || rank;
    return {
      playerId: p.id,
      nickname: p.nickname,
      score: p.score,
      streak: p.streak,
      correctCount: p.correctCount,
      totalCorrectTimeMs: p.totalCorrectTimeMs,
      rank,
      prevRank,
      delta: prevRank - rank,
    };
  });
}

function snapshotRanksBeforeQuestion(room: RoomRecord) {
  const current = computeLeaderboard(room);
  for (const entry of current) {
    const p = room.players[entry.playerId];
    if (p) p.prevRank = entry.rank;
  }
}

export function selectNextQuestion(room: RoomRecord): {
  question: Question | null;
  adaptiveNote?: string;
} {
  const asked = new Set(room.askedQuestionIds);
  const remaining = room.quiz.questions.filter((q) => !asked.has(q.id));
  if (remaining.length === 0) return { question: null };

  if (!room.settings.adaptiveDifficulty || room.questionStatsHistory.length === 0) {
    return { question: remaining[0] };
  }

  const recent = room.questionStatsHistory.slice(-2);
  const totalAnswered = recent.reduce((acc, s) => acc + s.totalAnswered, 0);
  const totalCorrect = recent.reduce((acc, s) => acc + s.correctCount, 0);

  if (totalAnswered === 0) return { question: remaining[0] };
  const accuracy = totalCorrect / totalAnswered;

  if (accuracy > 0.85) {
    const harder =
      remaining.find((q) => q.difficulty >= 4) ||
      remaining.reduce((best, q) => (q.difficulty > best.difficulty ? q : best), remaining[0]);
    if (harder && harder.id !== remaining[0].id) {
      return {
        question: harder,
        adaptiveNote: `Tăng độ khó (lớp đúng ${Math.round(accuracy * 100)}%)`,
      };
    }
  } else if (accuracy < 0.35) {
    const easier =
      remaining.find((q) => q.difficulty <= 2) ||
      remaining.reduce((best, q) => (q.difficulty < best.difficulty ? q : best), remaining[0]);
    if (easier && easier.id !== remaining[0].id) {
      return {
        question: easier,
        adaptiveNote: `Điều chỉnh câu dễ hơn để ôn tập (lớp đúng ${Math.round(accuracy * 100)}%)`,
      };
    }
  }

  return { question: remaining[0] };
}

export function revealCurrentQuestion(room: RoomRecord, revealTimestamp = Date.now()): boolean {
  if (room.status !== 'QUESTION' || !room.activeQuestion) return false;

  const q = room.activeQuestion;
  const answersMap = room.answersByQuestion[q.id] || {};
  const counts = buildQuestionCounts(room, q.id);
  const answerValues = Object.values(answersMap);
  const totalAnswered = answerValues.length;

  let correctCount = 0;
  let totalTimeMs = 0;
  for (const ans of answerValues) {
    if (ans.isCorrect) correctCount += 1;
    totalTimeMs += ans.elapsedMs;
  }

  for (const player of Object.values(room.players)) {
    if (!answersMap[player.id]) {
      player.streak = 0;
    }
  }

  const stats: QuestionStats = {
    questionId: q.id,
    questionText: q.text,
    topic: q.topic,
    difficulty: q.difficulty,
    counts,
    correctIndex: q.correctIndex,
    totalAnswered,
    correctCount,
    avgTimeMs: totalAnswered > 0 ? Math.round(totalTimeMs / totalAnswered) : 0,
  };

  const existingIdx = room.questionStatsHistory.findIndex((s) => s.questionId === q.id);
  if (existingIdx >= 0) {
    room.questionStatsHistory[existingIdx] = stats;
  } else {
    room.questionStatsHistory.push(stats);
  }

  room.status = 'REVEAL';
  room.phaseStartedAt = revealTimestamp;
  room.lastActivityAt = Date.now();
  room.version += 1;
  return true;
}

export function syncRoomTimer(room: RoomRecord): boolean {
  const now = Date.now();
  let changed = false;

  // Refresh player connected flags based on recent heartbeat/poll (25s window)
  for (const p of Object.values(room.players)) {
    const isOnline = now - p.lastSeenAt <= 25_000;
    if (p.connected !== isOnline) {
      p.connected = isOnline;
      changed = true;
    }
  }

  if (room.status === 'QUESTION' && room.activeQuestion) {
    const limitMs = room.activeQuestion.timeLimitSec * 1000;
    const deadline = room.phaseStartedAt + limitMs;
    const answersCount = Object.keys(room.answersByQuestion[room.activeQuestion.id] || {}).length;
    const connectedPlayers = Object.values(room.players).filter((p) => p.connected).length;

    if (now >= deadline) {
      revealCurrentQuestion(room, deadline);
      return true;
    }
    if (connectedPlayers > 0 && answersCount >= connectedPlayers) {
      revealCurrentQuestion(room, now);
      return true;
    }
  }

  if (changed) {
    room.version += 1;
  }
  return changed;
}

function startQuestionPhase(room: RoomRecord, question: Question, adaptiveNote?: string) {
  snapshotRanksBeforeQuestion(room);
  room.currentQuestionIndex += 1;
  room.askedQuestionIds.push(question.id);
  room.activeQuestion = question;
  room.activeAdaptiveNote = adaptiveNote;
  room.answersByQuestion[question.id] = {};
  room.status = 'QUESTION';
  room.phaseStartedAt = Date.now();
  room.lastActivityAt = Date.now();
  room.version += 1;
}

export function toPublicPlayers(room: RoomRecord): Player[] {
  return Object.values(room.players).map((p) => ({
    id: p.id,
    nickname: p.nickname,
    score: p.score,
    streak: p.streak,
    bestStreak: p.bestStreak,
    correctCount: p.correctCount,
    totalCorrectTimeMs: p.totalCorrectTimeMs,
    joinedAt: p.joinedAt,
    connected: p.connected,
  }));
}

export function buildRoomSnapshot(
  room: RoomRecord,
  role: 'host' | 'player',
  playerId?: string
): RoomSnapshot {
  const q = room.activeQuestion;
  const currentQuestion: ClientQuestionPayload | null = q
    ? {
        index: room.currentQuestionIndex,
        total: room.quiz.questions.length,
        id: q.id,
        text: q.text,
        choices: q.choices,
        topic: q.topic,
        difficulty: q.difficulty,
        timeLimitSec: q.timeLimitSec,
        adaptiveNote: room.activeAdaptiveNote,
      }
    : null;

  const answeredMap = q ? room.answersByQuestion[q.id] || {} : {};
  const answeredCount = Object.keys(answeredMap).length;

  let reveal: RevealPayload | null = null;
  if (q && (room.status === 'REVEAL' || room.status === 'LEADERBOARD' || room.status === 'ENDED')) {
    const counts = buildQuestionCounts(room, q.id);
    const pAns = playerId ? answeredMap[playerId] : undefined;
    const playerObj = playerId ? room.players[playerId] : undefined;

    reveal = {
      questionId: q.id,
      correctIndex: q.correctIndex,
      explanation: q.explanation,
      counts,
      totalAnswered: answeredCount,
      playerResult:
        role === 'player' && playerObj
          ? {
              choiceIndex: pAns ? pAns.choiceIndex : null,
              isCorrect: pAns ? pAns.isCorrect : false,
              pointsEarned: pAns ? pAns.points : 0,
              streak: playerObj.streak,
              totalScore: playerObj.score,
            }
          : undefined,
    };
  }

  const leaderboard = computeLeaderboard(room);

  let selfPlayer: RoomSnapshot['selfPlayer'] = null;
  if (role === 'player' && playerId) {
    const p = room.players[playerId];
    if (p) {
      const idx = leaderboard.findIndex((e) => e.playerId === playerId);
      const rank = idx >= 0 ? leaderboard[idx].rank : leaderboard.length + 1;
      const above = idx > 0 ? leaderboard[idx - 1] : null;
      const pAns = q ? answeredMap[playerId] : undefined;
      selfPlayer = {
        id: p.id,
        nickname: p.nickname,
        score: p.score,
        streak: p.streak,
        rank,
        gapToAbove: above ? Math.max(0, above.score - p.score) : null,
        aboveNickname: above ? above.nickname : null,
        answeredCurrent: Boolean(pAns),
        selectedChoice: pAns ? pAns.choiceIndex : null,
      };
    }
  }

  return {
    code: room.code,
    version: room.version,
    quizTitle: room.quiz.title,
    language: room.quiz.language,
    status: room.status,
    phaseStartedAt: room.phaseStartedAt,
    settings: room.settings,
    currentQuestionIndex: room.currentQuestionIndex,
    totalQuestions: room.quiz.questions.length,
    players: toPublicPlayers(room),
    answeredCount,
    currentQuestion,
    reveal,
    leaderboard,
    hostQuestionDetail: role === 'host' ? q : undefined,
    questionStatsHistory: role === 'host' ? room.questionStatsHistory : undefined,
    selfPlayer,
  };
}

export interface ActionResult {
  status: number;
  error?: string;
  errorCode?: string;
  playerId?: string;
  snapshot?: RoomSnapshot;
}

export function applyRoomAction(room: RoomRecord, body: Record<string, unknown>): ActionResult {
  const type = String(body.type || '');
  room.lastActivityAt = Date.now();

  // Player actions
  if (type === 'JOIN' || type === 'RECONNECT') {
    const clientToken = String(body.playerToken || '').trim();
    if (!clientToken || clientToken.length < 8) {
      return { status: 400, error: 'Thiếu mã phiên người chơi.' };
    }
    const tokenHash = hashToken(clientToken);
    const existing = Object.values(room.players).find((p) => p.tokenHash === tokenHash);

    if (existing) {
      if (room.bannedNicknames.includes(existing.nickname.toLowerCase())) {
        return { status: 403, errorCode: 'KICKED', error: 'Bạn đã bị mời khỏi phòng này.' };
      }
      existing.connected = true;
      existing.lastSeenAt = Date.now();
      room.version += 1;
      return {
        status: 200,
        playerId: existing.id,
        snapshot: buildRoomSnapshot(room, 'player', existing.id),
      };
    }

    if (type === 'RECONNECT') {
      return { status: 404, errorCode: 'SESSION_NOT_FOUND', error: 'Phiên chơi cũ không còn trong phòng.' };
    }

    if (room.status === 'ENDED') {
      return { status: 400, error: 'Phòng này đã kết thúc.' };
    }

    if (room.status !== 'LOBBY' && !room.settings.lateJoinAllowed) {
      return { status: 400, error: 'Phòng đang chơi và không cho phép vào muộn.' };
    }

    if (Object.keys(room.players).length >= room.settings.maxPlayers) {
      return { status: 400, error: `Phòng đã đạt giới hạn ${room.settings.maxPlayers} người chơi.` };
    }

    const nickCheck = validateNickname(String(body.nickname || ''));
    if (!nickCheck.valid) {
      return { status: 400, error: nickCheck.error || 'Biệt danh không hợp lệ.' };
    }

    const lowerNick = nickCheck.cleaned.toLowerCase();
    if (room.bannedNicknames.includes(lowerNick)) {
      return { status: 403, error: 'Biệt danh này đã bị khóa trong phòng.' };
    }

    const duplicate = Object.values(room.players).some(
      (p) => p.nickname.toLowerCase() === lowerNick
    );
    if (duplicate) {
      return { status: 409, error: 'Biệt danh đã có người dùng trong phòng, hãy chọn tên khác.' };
    }

    const playerId = crypto.randomUUID();
    const now = Date.now();
    room.players[playerId] = {
      id: playerId,
      tokenHash,
      nickname: nickCheck.cleaned,
      score: 0,
      streak: 0,
      bestStreak: 0,
      correctCount: 0,
      totalCorrectTimeMs: 0,
      joinedAt: now,
      connected: true,
      lastSeenAt: now,
      prevRank: Object.keys(room.players).length + 1,
    };
    room.version += 1;

    return {
      status: 200,
      playerId,
      snapshot: buildRoomSnapshot(room, 'player', playerId),
    };
  }

  if (type === 'ANSWER') {
    const clientToken = String(body.playerToken || '').trim();
    const tokenHash = clientToken ? hashToken(clientToken) : '';
    const player = Object.values(room.players).find((p) => p.tokenHash === tokenHash);
    if (!player) {
      return { status: 403, errorCode: 'KICKED', error: 'Phiên người chơi không tồn tại trong phòng.' };
    }
    player.lastSeenAt = Date.now();
    player.connected = true;

    syncRoomTimer(room);
    if (room.status !== 'QUESTION' || !room.activeQuestion) {
      return { status: 200, playerId: player.id, snapshot: buildRoomSnapshot(room, 'player', player.id) };
    }

    const q = room.activeQuestion;
    const answersMap = (room.answersByQuestion[q.id] = room.answersByQuestion[q.id] || {});
    if (answersMap[player.id]) {
      return { status: 200, playerId: player.id, snapshot: buildRoomSnapshot(room, 'player', player.id) };
    }

    const choiceIndex = Number(body.choiceIndex);
    if (![0, 1, 2, 3].includes(choiceIndex)) {
      return { status: 400, error: 'Đáp án không hợp lệ.' };
    }

    const receivedAt = Date.now();
    const limitMs = q.timeLimitSec * 1000;
    if (receivedAt > room.phaseStartedAt + limitMs + 450) {
      syncRoomTimer(room);
      return { status: 200, playerId: player.id, snapshot: buildRoomSnapshot(room, 'player', player.id) };
    }

    const elapsedMs = Math.max(0, Math.min(limitMs, receivedAt - room.phaseStartedAt));
    const isCorrect = choiceIndex === q.correctIndex;
    let points = 0;

    if (isCorrect) {
      const speedScore = Math.round(1000 * (1 - elapsedMs / limitMs / 2));
      player.streak += 1;
      player.bestStreak = Math.max(player.bestStreak, player.streak);
      player.correctCount += 1;
      player.totalCorrectTimeMs += elapsedMs;
      const streakBonus = Math.min((player.streak - 1) * 50, 250);
      points = Math.max(500, speedScore) + streakBonus;
      player.score += points;
    } else {
      player.streak = 0;
    }

    answersMap[player.id] = {
      playerId: player.id,
      questionId: q.id,
      choiceIndex: choiceIndex as 0 | 1 | 2 | 3,
      receivedAt,
      elapsedMs,
      points,
      isCorrect,
    };
    room.version += 1;

    // Auto reveal if all connected players answered
    syncRoomTimer(room);

    return {
      status: 200,
      playerId: player.id,
      snapshot: buildRoomSnapshot(room, 'player', player.id),
    };
  }

  // Host actions
  const hostToken = String(body.hostToken || '');
  if (!hostToken || hashToken(hostToken) !== room.hostTokenHash) {
    return { status: 403, error: 'Không có quyền điều khiển phòng này.' };
  }

  if (type === 'ROOM_START') {
    if (room.status !== 'LOBBY') {
      return { status: 200, snapshot: buildRoomSnapshot(room, 'host') };
    }
    const { question, adaptiveNote } = selectNextQuestion(room);
    if (!question) {
      return { status: 400, error: 'Bộ đề chưa có câu hỏi nào.' };
    }
    startQuestionPhase(room, question, adaptiveNote);
    return { status: 200, snapshot: buildRoomSnapshot(room, 'host') };
  }

  if (type === 'REVEAL') {
    revealCurrentQuestion(room);
    return { status: 200, snapshot: buildRoomSnapshot(room, 'host') };
  }

  if (type === 'SHOW_LEADERBOARD') {
    if (room.status !== 'REVEAL') {
      return { status: 200, snapshot: buildRoomSnapshot(room, 'host') };
    }
    const remaining = room.quiz.questions.length - room.askedQuestionIds.length;
    if (remaining <= 0) {
      room.status = 'ENDED';
    } else {
      room.status = 'LEADERBOARD';
    }
    room.phaseStartedAt = Date.now();
    room.version += 1;
    return { status: 200, snapshot: buildRoomSnapshot(room, 'host') };
  }

  if (type === 'NEXT_QUESTION') {
    if (room.status !== 'REVEAL' && room.status !== 'LEADERBOARD') {
      return { status: 200, snapshot: buildRoomSnapshot(room, 'host') };
    }
    const { question, adaptiveNote } = selectNextQuestion(room);
    if (!question) {
      room.status = 'ENDED';
      room.phaseStartedAt = Date.now();
      room.version += 1;
      return { status: 200, snapshot: buildRoomSnapshot(room, 'host') };
    }
    startQuestionPhase(room, question, adaptiveNote);
    return { status: 200, snapshot: buildRoomSnapshot(room, 'host') };
  }

  if (type === 'END_ROOM') {
    room.status = 'ENDED';
    room.phaseStartedAt = Date.now();
    room.version += 1;
    return { status: 200, snapshot: buildRoomSnapshot(room, 'host') };
  }

  if (type === 'SET_SETTINGS') {
    if (body.musicMood && ['energetic', 'focused', 'chill', 'dramatic'].includes(String(body.musicMood))) {
      room.settings.musicMood = body.musicMood as MusicMood;
    }
    if (typeof body.lateJoinAllowed === 'boolean') {
      room.settings.lateJoinAllowed = body.lateJoinAllowed;
    }
    if (typeof body.adaptiveDifficulty === 'boolean') {
      room.settings.adaptiveDifficulty = body.adaptiveDifficulty;
    }
    room.version += 1;
    return { status: 200, snapshot: buildRoomSnapshot(room, 'host') };
  }

  if (type === 'KICK_PLAYER') {
    const targetId = String(body.playerId || '');
    const banNickname = Boolean(body.banNickname);
    const target = room.players[targetId];
    if (target) {
      if (banNickname && !room.bannedNicknames.includes(target.nickname.toLowerCase())) {
        room.bannedNicknames.push(target.nickname.toLowerCase());
      }
      delete room.players[targetId];
      room.version += 1;
    }
    return { status: 200, snapshot: buildRoomSnapshot(room, 'host') };
  }

  if (type === 'ADD_LIVE_QUESTION') {
    const q = body.question as Question | undefined;
    if (!q || !q.text || !Array.isArray(q.choices) || q.choices.length !== 4) {
      return { status: 400, error: 'Câu hỏi bổ sung không hợp lệ.' };
    }
    const safeQ: Question = {
      id: q.id || crypto.randomUUID(),
      text: String(q.text).slice(0, 300),
      choices: [
        String(q.choices[0]).slice(0, 140),
        String(q.choices[1]).slice(0, 140),
        String(q.choices[2]).slice(0, 140),
        String(q.choices[3]).slice(0, 140),
      ],
      correctIndex: ([0, 1, 2, 3].includes(Number(q.correctIndex)) ? Number(q.correctIndex) : 0) as 0 | 1 | 2 | 3,
      explanation: String(q.explanation || '').slice(0, 400),
      difficulty: ([1, 2, 3, 4, 5].includes(Number(q.difficulty)) ? Number(q.difficulty) : 3) as 1 | 2 | 3 | 4 | 5,
      topic: String(q.topic || 'Bổ sung').slice(0, 60),
      timeLimitSec: Math.min(60, Math.max(10, Number(q.timeLimitSec) || 20)),
      sourceRef: String(q.sourceRef || 'AI gợi ý'),
      qcStatus: 'passed',
    };
    room.quiz.questions.push(safeQ);
    room.version += 1;
    return { status: 200, snapshot: buildRoomSnapshot(room, 'host') };
  }

  return { status: 400, error: 'Lệnh không được hỗ trợ.' };
}

export function generateRoomCsv(room: RoomRecord): string {
  const leaderboard = computeLeaderboard(room);
  const headers = ['Hạng', 'Biệt danh', 'Điểm', 'Số câu đúng', 'Chuỗi tốt nhất', 'Tổng thời gian đúng (giây)'];
  const rows = leaderboard.map((entry) => {
    const p = room.players[entry.playerId];
    const safeNick = `"${entry.nickname.replace(/"/g, '""')}"`;
    return [
      entry.rank,
      safeNick,
      entry.score,
      entry.correctCount,
      p?.bestStreak ?? entry.streak,
      (entry.totalCorrectTimeMs / 1000).toFixed(2),
    ].join(',');
  });
  return '\uFEFF' + [headers.join(','), ...rows].join('\n');
}
