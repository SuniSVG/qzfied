export type DifficultyLevel = 'easy' | 'medium' | 'hard' | 'mixed';
export type QuizLanguage = 'vi' | 'en';
export type MusicMood = 'energetic' | 'focused' | 'chill' | 'dramatic';

export type RoomStatus = 'LOBBY' | 'QUESTION' | 'REVEAL' | 'LEADERBOARD' | 'ENDED';

export interface Question {
  id: string;
  text: string;
  choices: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
  explanation: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
  topic: string;
  timeLimitSec: number;
  sourceRef?: string;
  qcStatus?: 'passed' | 'flagged' | 'edited';
  qcNote?: string;
}

export interface QuizAnalysisSummary {
  topics: string[];
  keyConcepts: string[];
  terminology: string[];
  level: string;
  detectedLanguage: QuizLanguage;
}

export interface Quiz {
  id: string;
  title: string;
  language: QuizLanguage;
  source: {
    type: 'file' | 'text' | 'topic' | 'manual';
    label: string;
    hash: string;
  };
  analysisSummary?: QuizAnalysisSummary;
  questions: Question[];
  createdAt: number;
  updatedAt: number;
}

export interface RoomSettings {
  musicMood: MusicMood;
  maxPlayers: number;
  lateJoinAllowed: boolean;
  adaptiveDifficulty: boolean;
}

export interface Player {
  id: string;
  nickname: string;
  score: number;
  streak: number;
  bestStreak: number;
  correctCount: number;
  totalCorrectTimeMs: number;
  joinedAt: number;
  connected: boolean;
}

export interface LeaderboardEntry {
  playerId: string;
  nickname: string;
  score: number;
  streak: number;
  correctCount: number;
  totalCorrectTimeMs: number;
  rank: number;
  prevRank: number;
  delta: number;
}

export interface QuestionStats {
  questionId: string;
  questionText: string;
  topic: string;
  difficulty: number;
  counts: [number, number, number, number];
  correctIndex: 0 | 1 | 2 | 3;
  totalAnswered: number;
  correctCount: number;
  avgTimeMs: number;
}

export interface PostGameRecommendation {
  questionId?: string;
  actionType: 'adjust_difficulty' | 'rewrite_distractors' | 'add_review_question';
  reason: string;
  suggestedQuestion?: Question;
  newDifficulty?: 1 | 2 | 3 | 4 | 5;
}

export interface PostGameAnalysis {
  overallAccuracy: number;
  summary: string;
  weakTopics: string[];
  recommendations: PostGameRecommendation[];
}

export interface ClientQuestionPayload {
  index: number;
  total: number;
  id: string;
  text: string;
  choices: [string, string, string, string];
  topic: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
  timeLimitSec: number;
  adaptiveNote?: string;
}

export interface RevealPayload {
  questionId: string;
  correctIndex: 0 | 1 | 2 | 3;
  explanation: string;
  counts: [number, number, number, number];
  totalAnswered: number;
  playerResult?: {
    choiceIndex: number | null;
    isCorrect: boolean;
    pointsEarned: number;
    streak: number;
    totalScore: number;
  };
}

export interface RoomSnapshot {
  code: string;
  version: number;
  quizTitle: string;
  language: QuizLanguage;
  status: RoomStatus;
  phaseStartedAt: number;
  settings: RoomSettings;
  currentQuestionIndex: number;
  totalQuestions: number;
  players: Player[];
  answeredCount: number;
  currentQuestion: ClientQuestionPayload | null;
  reveal: RevealPayload | null;
  leaderboard: LeaderboardEntry[];
  hostQuestionDetail?: Question | null;
  questionStatsHistory?: QuestionStats[];
  selfPlayer?: {
    id: string;
    nickname: string;
    score: number;
    streak: number;
    rank: number;
    gapToAbove: number | null;
    aboveNickname: string | null;
    answeredCurrent: boolean;
    selectedChoice: number | null;
  } | null;
}
