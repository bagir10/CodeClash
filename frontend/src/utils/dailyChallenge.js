import { supabase } from '../supabaseClient';

export function getTodayDateKey() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getYesterdayDateKey() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Deterministic daily problem selector: hashes YYYY-MM-DD and picks index mod questions.length
 * Sorts questions by title first so all players get the exact same problem regardless of DB row order.
 */
export function selectDailyQuestion(questions = []) {
  if (!Array.isArray(questions) || questions.length === 0) return null;

  const sorted = [...questions].sort((a, b) =>
    String(a.title || a.id || '').localeCompare(String(b.title || b.id || ''))
  );

  const dateKey = getTodayDateKey();
  let hash = 0;
  for (let i = 0; i < dateKey.length; i++) {
    hash = (hash * 31 + dateKey.charCodeAt(i)) >>> 0;
  }

  const idx = hash % sorted.length;
  return sorted[idx] || sorted[0];
}

export function getStoredStreak(userId) {
  const key = `codeclash_streak_${userId || 'guest'}`;
  const today = getTodayDateKey();
  const yesterday = getYesterdayDateKey();

  try {
    const raw = localStorage.getItem(key);
    if (!raw) return { current_streak: 0, last_solved_date: null, solvedToday: false };
    const parsed = JSON.parse(raw);
    const savedStreak = Number(parsed?.current_streak) || 0;
    const lastDate = parsed?.last_solved_date || null;

    if (lastDate === today) {
      return { current_streak: savedStreak, last_solved_date: lastDate, solvedToday: true };
    }
    if (lastDate === yesterday) {
      return { current_streak: savedStreak, last_solved_date: lastDate, solvedToday: false };
    }
    return { current_streak: 0, last_solved_date: lastDate, solvedToday: false };
  } catch {
    return { current_streak: 0, last_solved_date: null, solvedToday: false };
  }
}

export async function syncStreakFromSupabase(userId) {
  const local = getStoredStreak(userId);
  if (!userId || userId === 'guest') return local;

  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('current_streak, last_solved_date')
      .eq('id', userId)
      .single();

    if (!error && data && typeof data.current_streak === 'number') {
      const today = getTodayDateKey();
      const yesterday = getYesterdayDateKey();
      const lastDate = data.last_solved_date || null;
      const effectiveStreak =
        lastDate === today || lastDate === yesterday ? data.current_streak : 0;

      const synced = {
        current_streak: effectiveStreak,
        last_solved_date: lastDate,
        solvedToday: lastDate === today,
      };
      localStorage.setItem(
        `codeclash_streak_${userId}`,
        JSON.stringify({
          current_streak: effectiveStreak,
          last_solved_date: lastDate,
        })
      );
      return synced;
    }
  } catch {
    // Graceful fallback to localStorage if Supabase columns don't exist
  }

  return local;
}

export async function recordDailyChallengeSolved(userId) {
  const key = `codeclash_streak_${userId || 'guest'}`;
  const today = getTodayDateKey();
  const yesterday = getYesterdayDateKey();
  const current = getStoredStreak(userId);

  let nextStreak = current.current_streak || 0;
  if (current.last_solved_date === today) {
    return current;
  } else if (current.last_solved_date === yesterday) {
    nextStreak = nextStreak + 1;
  } else {
    nextStreak = 1;
  }

  const nextState = {
    current_streak: nextStreak,
    last_solved_date: today,
    solvedToday: true,
  };

  try {
    localStorage.setItem(
      key,
      JSON.stringify({
        current_streak: nextStreak,
        last_solved_date: today,
      })
    );
    window.dispatchEvent(new CustomEvent('codeclash_streak_updated', { detail: nextState }));
  } catch {
    // Ignore storage quota errors
  }

  if (userId && userId !== 'guest') {
    try {
      await supabase
        .from('profiles')
        .update({
          current_streak: nextStreak,
          last_solved_date: today,
        })
        .eq('id', userId);
    } catch {
      // Optional Supabase columns may not exist; localStorage fallback persists
    }
  }

  return nextState;
}

export function getSolvedQuestionsSet(userId) {
  const key = `codeclash_solved_questions_${userId || 'guest'}`;
  try {
    const raw = localStorage.getItem(key);
    const list = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(list) ? list : []);
  } catch {
    return new Set();
  }
}

export async function markQuestionSolved(userId, question) {
  if (!question) return;
  const key = `codeclash_solved_questions_${userId || 'guest'}`;
  const set = getSolvedQuestionsSet(userId);
  if (question.id) set.add(question.id);
  if (question.title) set.add(question.title);

  try {
    localStorage.setItem(key, JSON.stringify(Array.from(set)));
    window.dispatchEvent(new CustomEvent('codeclash_solved_updated'));
  } catch {
    // Ignore storage errors
  }

  if (userId && userId !== 'guest') {
    try {
      await supabase.from('practice_progress').upsert({
        user_id: userId,
        question_id: question.id,
        question_title: question.title,
        solved_at: new Date().toISOString(),
      });
    } catch {
      // Optional Supabase table
    }
  }
}

export function saveLocalMatchHistory(userId, matchEntry) {
  if (!userId || !matchEntry) return;
  const key = `codeclash_match_history_${userId}`;
  try {
    const raw = localStorage.getItem(key);
    const list = raw ? JSON.parse(raw) : [];
    const filtered = (Array.isArray(list) ? list : []).filter(
      (item) => item.id !== matchEntry.id
    );
    filtered.unshift(matchEntry);
    localStorage.setItem(key, JSON.stringify(filtered.slice(0, 25)));
  } catch {
    // Ignore storage errors
  }
}

export function getLocalMatchHistory(userId) {
  if (!userId) return [];
  const key = `codeclash_match_history_${userId}`;
  try {
    const raw = localStorage.getItem(key);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
