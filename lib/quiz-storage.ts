import { STARTER_QUIZZES } from './starter-quizzes';
import type { PostGameRecommendation, Quiz } from './types';

const QUIZZES_KEY = 'quizroom_local_quizzes_v1';

export function loadLocalQuizzes(): Quiz[] {
  if (typeof window === 'undefined') return STARTER_QUIZZES;
  try {
    const raw = window.localStorage.getItem(QUIZZES_KEY);
    if (!raw) return STARTER_QUIZZES;
    const saved = JSON.parse(raw) as Quiz[];
    const savedIds = new Set(saved.map((q) => q.id));
    const merged = [...saved, ...STARTER_QUIZZES.filter((s) => !savedIds.has(s.id))];
    return merged.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return STARTER_QUIZZES;
  }
}

export function saveLocalQuiz(quiz: Quiz): Quiz[] {
  const existingCustom = (() => {
    try {
      const raw = window.localStorage.getItem(QUIZZES_KEY);
      return raw ? (JSON.parse(raw) as Quiz[]) : [];
    } catch {
      return [];
    }
  })();

  const filtered = existingCustom.filter((q) => q.id !== quiz.id);
  const updated = [{ ...quiz, updatedAt: Date.now() }, ...filtered];
  try {
    window.localStorage.setItem(QUIZZES_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors
  }
  return loadLocalQuizzes();
}

export function applyAndSavePostGameRec(
  quizTitle: string,
  rec: PostGameRecommendation
) {
  const all = loadLocalQuizzes();
  const targetQuiz = all.find((q) => q.title === quizTitle) || all[0];
  if (!targetQuiz) return;

  const updatedQuestions = [...targetQuiz.questions];
  if (rec.actionType === 'adjust_difficulty' && rec.questionId && rec.newDifficulty) {
    const qi = updatedQuestions.findIndex((q) => q.id === rec.questionId);
    if (qi >= 0) {
      updatedQuestions[qi] = { ...updatedQuestions[qi], difficulty: rec.newDifficulty };
    }
  } else if (rec.actionType === 'rewrite_distractors' && rec.questionId && rec.suggestedQuestion) {
    const qi = updatedQuestions.findIndex((q) => q.id === rec.questionId);
    if (qi >= 0) {
      updatedQuestions[qi] = { ...rec.suggestedQuestion, id: rec.questionId };
    }
  } else if (rec.actionType === 'add_review_question' && rec.suggestedQuestion) {
    updatedQuestions.push(rec.suggestedQuestion);
  }

  const now = Date.now();
  saveLocalQuiz({
    ...targetQuiz,
    id: targetQuiz.id.startsWith('starter-') ? `quiz-${now}` : targetQuiz.id,
    questions: updatedQuestions,
    updatedAt: now,
  });
}

export function deleteLocalQuiz(quizId: string): Quiz[] {
  try {
    const raw = window.localStorage.getItem(QUIZZES_KEY);
    const existing = raw ? (JSON.parse(raw) as Quiz[]) : [];
    const filtered = existing.filter((q) => q.id !== quizId);
    window.localStorage.setItem(QUIZZES_KEY, JSON.stringify(filtered));
  } catch {
    // Ignore
  }
  return loadLocalQuizzes();
}

export function saveHostToken(code: string, token: string) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`quizroom_host_${code.toUpperCase()}`, token);
  } catch {
    // Ignore
  }
}

export function getHostToken(code: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(`quizroom_host_${code.toUpperCase()}`);
  } catch {
    return null;
  }
}

export function getOrCreatePlayerToken(code: string): string {
  if (typeof window === 'undefined') return '';
  const key = `quizroom_player_${code.toUpperCase()}`;
  try {
    const existing = window.localStorage.getItem(key);
    if (existing && existing.length >= 8) return existing;
    const created =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    window.localStorage.setItem(key, created);
    return created;
  } catch {
    return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  }
}
