import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import {
  selectDailyQuestion,
  getSolvedQuestionsSet,
} from '../utils/dailyChallenge';
import {
  CheckCircle2,
  Play,
  Search,
  Flame,
  Filter,
  Puzzle,
  ArrowRight,
} from 'lucide-react';

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/+$/, '');

const TOPIC_FILTERS = [
  { id: 'Hamısı', label: 'Hamısı', match: null },
  { id: 'Arrays', label: 'Massivlər', match: 'Arrays' },
  { id: 'Strings', label: 'Sətirlər', match: 'Strings' },
  { id: 'Math', label: 'Riyaziyyat', match: 'Math' },
  { id: 'Logic', label: 'Məntiq', match: 'Logic' },
  { id: 'Algorithms', label: 'Alqoritmlər', match: 'Algorithms' },
];

const DIFFICULTY_FILTERS = [
  { id: 'Hamısı', label: 'Hamısı' },
  { id: 'easy', label: 'Asan' },
  { id: 'medium', label: 'Orta' },
  { id: 'hard', label: 'Çətin' },
];

function getTopicLabel(topic) {
  const found = TOPIC_FILTERS.find((t) => t.match === topic);
  return found ? found.label : topic || 'Ümumi';
}

function getDifficultyLabel(diff) {
  const d = String(diff || '').toLowerCase();
  if (d === 'easy') return 'Asan';
  if (d === 'hard') return 'Çətin';
  return 'Orta';
}

function getDifficultyBadgeClass(diff) {
  const d = String(diff || '').toLowerCase();
  if (d === 'easy') {
    return 'bg-[#769656]/25 text-[#95c662] border border-[#769656]/50';
  }
  if (d === 'hard') {
    return 'bg-rose-950/70 text-rose-300 border border-rose-500/40';
  }
  return 'bg-amber-950/60 text-amber-300 border border-amber-500/40';
}

export default function SoloPractice({ user, streakCount = 0, solvedDailyToday = false }) {
  const navigate = useNavigate();

  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [launchingId, setLaunchingId] = useState(null);
  const [selectedTopic, setSelectedTopic] = useState('Hamısı');
  const [selectedDifficulty, setSelectedDifficulty] = useState('Hamısı');
  const [searchQuery, setSearchQuery] = useState('');
  const [solvedSet, setSolvedSet] = useState(() => getSolvedQuestionsSet(user?.id));

  useEffect(() => {
    let mounted = true;

    async function loadPracticeData() {
      setLoading(true);
      try {
        const res = await fetch(`${API_URL}/api/questions`);
        const data = await res.json();
        if (mounted && data?.success && Array.isArray(data.questions)) {
          setQuestions(data.questions);
        }
      } catch {
        // Graceful fallback
      } finally {
        if (mounted) setLoading(false);
      }

      // Optional Supabase user solved sync
      if (user?.id && user.id !== 'guest') {
        try {
          const { data: rows, error } = await supabase
            .from('practice_progress')
            .select('question_id, question_title')
            .eq('user_id', user.id);

          if (!error && Array.isArray(rows) && rows.length > 0 && mounted) {
            setSolvedSet((prev) => {
              const next = new Set(prev);
              for (const r of rows) {
                if (r.question_id) next.add(r.question_id);
                if (r.question_title) next.add(r.question_title);
              }
              return next;
            });
          }
        } catch {
          // Optional table fallback
        }
      }
    }

    loadPracticeData();

    const onSolvedUpdate = () => {
      if (mounted) {
        setSolvedSet(getSolvedQuestionsSet(user?.id));
      }
    };
    window.addEventListener('codeclash_solved_updated', onSolvedUpdate);

    return () => {
      mounted = false;
      window.removeEventListener('codeclash_solved_updated', onSolvedUpdate);
    };
  }, [user?.id]);

  const dailyQuestion = useMemo(() => selectDailyQuestion(questions), [questions]);

  const isQuestionSolved = (q) => {
    if (!q) return false;
    return solvedSet.has(q.id) || solvedSet.has(q.title);
  };

  const filteredQuestions = useMemo(() => {
    return questions.filter((q) => {
      const topicMatch =
        selectedTopic === 'Hamısı' ||
        String(q.topic || '').toLowerCase() === selectedTopic.toLowerCase();
      const diffMatch =
        selectedDifficulty === 'Hamısı' ||
        String(q.difficulty || '').toLowerCase() === selectedDifficulty.toLowerCase();
      const qStr = searchQuery.trim().toLowerCase();
      const searchMatch =
        !qStr ||
        String(q.title || '').toLowerCase().includes(qStr) ||
        getTopicLabel(q.topic).toLowerCase().includes(qStr);
      return topicMatch && diffMatch && searchMatch;
    });
  }, [questions, selectedTopic, selectedDifficulty, searchQuery]);

  const solvedTotalCount = useMemo(
    () => questions.filter((q) => isQuestionSolved(q)).length,
    [questions, solvedSet]
  );

  const handleOpenPracticeProblem = async (q) => {
    if (!q || launchingId) return;
    try {
      setLaunchingId(q.id);
      const res = await fetch(`${API_URL}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'practice',
          questionId: q.id,
          questionTitle: q.title,
          creator_id: user?.id || 'guest',
        }),
      });
      const data = await res.json();
      if (data?.success && data.room?.room_code) {
        const isDaily =
          dailyQuestion &&
          (q.id === dailyQuestion.id || q.title === dailyQuestion.title);
        navigate(`/room/${data.room.room_code}`, {
          state: {
            isSoloPractice: true,
            isDailyChallenge: Boolean(isDaily),
            dailyQuestionId: dailyQuestion?.id,
            dailyQuestionTitle: dailyQuestion?.title,
          },
        });
      } else {
        alert(data?.error || 'Məşq otağı açıla bilmədi.');
      }
    } catch (err) {
      alert(`Şəbəkə xətası: ${err.message}`);
    } finally {
      setLaunchingId(null);
    }
  };

  return (
    <div className="space-y-6 select-none">
      {/* Header Banner (Clean, No Subtitle) */}
      <div className="bg-[#312e2b] border border-[#3d3a36] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-lg bg-[#262421] border border-[#3d3a36] flex items-center justify-center text-2xl shrink-0">
            🧩
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
            Fərdi Məşq
          </h2>
        </div>

        <div className="flex items-center gap-3">
          <div className="bg-[#262421] border border-[#3d3a36] rounded-lg px-4 py-2 text-xs font-mono">
            <span className="text-[#bababa]">Həll edilib: </span>
            <strong className="text-[#81b64c]">
              {solvedTotalCount} / {questions.length || 30}
            </strong>
          </div>
        </div>
      </div>

      {/* 🔥 Daily Challenge Banner */}
      {dailyQuestion && (
        <div className="bg-[#312e2b] border-2 border-[#81b64c]/60 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-lg">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-xl bg-[#262421] border border-[#81b64c]/50 flex items-center justify-center text-2xl shrink-0">
              🔥
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#95c662]">
                  Gündəlik Məsələ
                </span>
                <span className="px-2 py-0.5 rounded bg-[#262421] border border-[#3d3a36] text-[10px] font-mono font-bold text-amber-300 flex items-center space-x-1">
                  <Flame className="w-3 h-3 text-amber-400" />
                  <span>{streakCount} gün</span>
                </span>
                {(solvedDailyToday || isQuestionSolved(dailyQuestion)) && (
                  <span className="px-2 py-0.5 rounded bg-[#769656]/25 border border-[#81b64c]/60 text-[#95c662] text-[10px] font-bold">
                    ✓ Tamamlandı
                  </span>
                )}
              </div>
              <h3 className="text-base sm:text-lg font-extrabold text-white truncate">
                {dailyQuestion.title}
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleOpenPracticeProblem(dailyQuestion)}
            disabled={Boolean(launchingId)}
            className="px-5 py-3 rounded-xl bg-[#81b64c] hover:bg-[#95c662] border-b-4 border-[#5d8734] active:border-b-0 active:translate-y-[2px] text-white font-extrabold text-xs uppercase tracking-wider transition-all flex items-center justify-center space-x-2 shrink-0 disabled:opacity-50"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Həll Et</span>
          </button>
        </div>
      )}

      {/* Filters Bar */}
      <div className="bg-[#312e2b] border border-[#3d3a36] rounded-xl p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Topic Filter Pills */}
          <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 scrollbar-none">
            <Filter className="w-3.5 h-3.5 text-[#81b64c] shrink-0 mr-1" />
            {TOPIC_FILTERS.map((topic) => (
              <button
                key={topic.id}
                type="button"
                onClick={() => setSelectedTopic(topic.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 transition-all ${
                  selectedTopic === topic.id
                    ? 'bg-[#81b64c] text-white'
                    : 'bg-[#262421] border border-[#3d3a36] text-[#bababa] hover:text-white'
                }`}
              >
                {topic.label}
              </button>
            ))}
          </div>

          {/* Search Input */}
          <div className="relative flex items-center w-full md:w-64">
            <Search className="w-3.5 h-3.5 text-[#bababa] absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Sual axtar..."
              className="w-full bg-[#262421] border border-[#3d3a36] rounded-lg pl-9 pr-3 py-2 text-xs text-white placeholder-[#8a8680] focus:outline-none focus:border-[#81b64c]"
            />
          </div>
        </div>

        {/* Difficulty Filter Pills */}
        <div className="flex items-center space-x-1.5 pt-2 border-t border-[#3d3a36]">
          <span className="text-[11px] font-bold text-[#bababa] mr-1">Çətinlik:</span>
          {DIFFICULTY_FILTERS.map((diff) => (
            <button
              key={diff.id}
              type="button"
              onClick={() => setSelectedDifficulty(diff.id)}
              className={`px-3 py-1 rounded-md text-[11px] font-bold transition-all ${
                selectedDifficulty === diff.id
                  ? 'bg-[#769656] text-white'
                  : 'bg-[#262421] border border-[#3d3a36] text-[#bababa] hover:text-white'
              }`}
            >
              {diff.label}
            </button>
          ))}
        </div>
      </div>

      {/* 30-Question Bank List */}
      {loading ? (
        <div className="bg-[#312e2b] border border-[#3d3a36] rounded-xl p-12 text-center text-xs font-mono text-[#bababa]">
          Suallar yüklənir...
        </div>
      ) : filteredQuestions.length === 0 ? (
        <div className="bg-[#312e2b] border border-[#3d3a36] rounded-xl p-12 text-center space-y-2">
          <Puzzle className="w-8 h-8 mx-auto text-[#8a8680]" />
          <p className="text-sm font-bold text-white">Uyğun məsələ tapılmadı</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredQuestions.map((q, idx) => {
            const solved = isQuestionSolved(q);
            const isLaunching = launchingId === q.id;
            const isDaily =
              dailyQuestion &&
              (q.id === dailyQuestion.id || q.title === dailyQuestion.title);

            return (
              <div
                key={q.id || idx}
                className={`bg-[#312e2b] border rounded-xl p-4 flex items-center justify-between gap-3 transition-all ${
                  solved
                    ? 'border-[#769656]/70'
                    : 'border-[#3d3a36] hover:border-[#524e48]'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-mono font-bold text-[#8a8680]">
                      #{idx + 1}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#262421] border border-[#3d3a36] text-[10px] font-bold text-[#bababa]">
                      {getTopicLabel(q.topic)}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${getDifficultyBadgeClass(
                        q.difficulty
                      )}`}
                    >
                      {getDifficultyLabel(q.difficulty)}
                    </span>
                    {isDaily && (
                      <span className="px-2 py-0.5 rounded bg-amber-950/60 border border-amber-500/40 text-amber-300 text-[10px] font-bold">
                        🔥 Gündəlik
                      </span>
                    )}
                    {solved && (
                      <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded bg-[#769656]/25 border border-[#81b64c]/60 text-[#95c662] text-[10px] font-bold">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>✓ Həll edilib</span>
                      </span>
                    )}
                  </div>

                  <h3 className="text-sm font-extrabold text-white truncate">
                    {q.title}
                  </h3>
                </div>

                <button
                  type="button"
                  onClick={() => handleOpenPracticeProblem(q)}
                  disabled={Boolean(launchingId)}
                  className="px-4 py-2.5 rounded-lg bg-[#81b64c] hover:bg-[#95c662] border-b-4 border-[#5d8734] active:border-b-0 active:translate-y-[2px] text-white font-extrabold text-xs transition-all flex items-center space-x-1.5 shrink-0 disabled:opacity-50"
                >
                  {isLaunching ? (
                    <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <>
                      <span>Həll Et</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
