import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import {
  Play,
  CheckCircle2,
  Circle,
  Search,
  Clock,
  Code2,
  BookOpen,
  Sparkles,
  Filter,
  ChevronRight,
  PanelRightClose,
  PanelRightOpen,
} from 'lucide-react';

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/+$/, '');

const TOPIC_CATEGORIES = [
  'Hamısı',
  'Python Əsasları',
  'Massivlər və Sətirlər',
  'Alqoritmlər',
  'Duel Taktikaları',
];

const FALLBACK_LESSONS = [
  {
    id: 'lesson-py-basics-1',
    title: 'Python Dəyişənlər, Döngülər və Funksiyalar',
    category: 'Python Əsasları',
    difficulty: 'Asan',
    duration: '12:40',
    video_url: 'https://www.youtube.com/embed/kqtD5dpn9C8',
    summary:
      'CodeClash duellərində sürətli kod yazmaq üçün Python 3 funksiyaları, `for`/`while` döngüləri, siyahı anlayışları (list comprehension) və təmiz `return` strukturlarını öyrənin.',
    practiceTopics: ['Math', 'Logic'],
    practiceDifficulty: 'easy',
    practiceKeyword: 'FizzBuzz',
  },
  {
    id: 'lesson-py-basics-2',
    title: 'Riyazi Əməliyyatlar, Modul (%) və Rəqəm Məntiqi',
    category: 'Python Əsasları',
    difficulty: 'Asan',
    duration: '09:15',
    video_url: 'https://www.youtube.com/embed/khKv-8q7YmY',
    summary:
      'Tam bölmə (`//`), qalıq (`%`), faktorial və sadə ədədlərin yoxlanılması zamanı vaxt limitini (3 saniyə TLE) aşmamaq üçün optimal riyazi üsullar.',
    practiceTopics: ['Math'],
    practiceDifficulty: 'easy',
    practiceKeyword: 'Faktorial',
  },
  {
    id: 'lesson-arr-str-1',
    title: 'Massivlər və HashMap (Dict) ilə O(n) Həllər (Two Sum)',
    category: 'Massivlər və Sətirlər',
    difficulty: 'Asan',
    duration: '11:20',
    video_url: 'https://www.youtube.com/embed/KLlXCFG5TnA',
    summary:
      'İkiqat döngü ($O(n^2)$) əvəzinə Python `dict` və `set` strukturlarından istifadə edərək axtarış əməliyyatlarını $O(1)$ vaxtda yerinə yetirməyin sirləri.',
    practiceTopics: ['Arrays'],
    practiceDifficulty: 'easy',
    practiceKeyword: 'Two Sum',
  },
  {
    id: 'lesson-arr-str-2',
    title: 'Sətirlər, Slicing (`[::-1]`) və Polindrom Taktikaları',
    category: 'Massivlər və Sətirlər',
    difficulty: 'Orta',
    duration: '10:05',
    video_url: 'https://www.youtube.com/embed/jTYiNjTdHko',
    summary:
      'Python-da sətirlərin emalı, `isalnum()`, `collections.Counter` və Sliding Window yanaşması ilə sətir məsələlərini saniyələr içində həll edin.',
    practiceTopics: ['Strings'],
    practiceDifficulty: 'medium',
    practiceKeyword: 'Polindrom',
  },
  {
    id: 'lesson-algo-1',
    title: 'İkili Axtarış (Binary Search) və İki Göstərici (Two Pointers)',
    category: 'Alqoritmlər',
    difficulty: 'Orta',
    duration: '14:50',
    video_url: 'https://www.youtube.com/embed/s4DPM8ct1pI',
    summary:
      'Sıralanmış massivlərdə $O(\\log n)$ sürəti ilə axtarış aparmaq və sərhəd şərtlərində (`left <= right`) sonsuz döngüyə düşməmək üçün praktiki şablon.',
    practiceTopics: ['Algorithms'],
    practiceDifficulty: 'medium',
    practiceKeyword: 'Binary Search',
  },
  {
    id: 'lesson-algo-2',
    title: 'Stack, İntervallar və Dinamik Proqramlaşdırmaya Giriş',
    category: 'Alqoritmlər',
    difficulty: 'Çətin',
    duration: '18:30',
    video_url: 'https://www.youtube.com/embed/44H3cEC2fFM',
    summary:
      'Yığın (Stack) məntiqi ilə qonşu elementlərin təmizlənməsi, intervalların sıralanıb birləşdirilməsi və Kadane alqoritmi ilə maksimum alt massivin tapılması.',
    practiceTopics: ['Algorithms', 'Arrays'],
    practiceDifficulty: 'hard',
    practiceKeyword: 'Merge Intervals',
  },
  {
    id: 'lesson-duel-1',
    title: '1v1 Kod Duelində Vaxt İdarəsi və Edge-Case Testləri',
    category: 'Duel Taktikaları',
    difficulty: 'Orta',
    duration: '08:45',
    video_url: 'https://www.youtube.com/embed/rfscVS0vtbw',
    summary:
      'Gizli testlərdə (hidden tests) ən çox xəta yaradan boş massiv `[]`, mənfi ədədlər və tək elementli halları əvvəlcədən necə tutmalı?',
    practiceTopics: ['Arrays', 'Logic'],
    practiceDifficulty: 'medium',
    practiceKeyword: 'Stock',
  },
  {
    id: 'lesson-duel-2',
    title: 'Blitz vs Klassik Duel: Sürətli Debug və AST Qaydaları',
    category: 'Duel Taktikaları',
    difficulty: 'Çətin',
    duration: '07:55',
    video_url: 'https://www.youtube.com/embed/8DvywoWv6fI',
    summary:
      '3 suallıq Blitz duellərində rəqibdən öndə olmaq üçün funksiyanı düzgün `return` etmək, standart girişləri oxumaq və gizli testlərdən tam bal toplamaq.',
    practiceTopics: ['Strings', 'Algorithms'],
    practiceDifficulty: 'medium',
    practiceKeyword: 'Longest',
  },
];

function normalizeDifficulty(diff) {
  const raw = String(diff || '').toLowerCase();
  if (raw === 'easy' || raw === 'asan') return 'Asan';
  if (raw === 'hard' || raw === 'çətin' || raw === 'cetin') return 'Çətin';
  return 'Orta';
}

function getDifficultyBadgeClass(diffLabel) {
  if (diffLabel === 'Asan') {
    return 'bg-[#769656]/20 text-[#95c662] border border-[#769656]/50';
  }
  if (diffLabel === 'Çətin') {
    return 'bg-rose-950/70 text-rose-300 border border-rose-500/40';
  }
  return 'bg-amber-950/60 text-amber-300 border border-amber-500/40';
}

function isDirectVideoFile(url) {
  if (!url) return false;
  const clean = url.split('?')[0].toLowerCase();
  return clean.endsWith('.mp4') || clean.endsWith('.webm') || clean.endsWith('.ogg');
}

function getYouTubeEmbedUrl(url) {
  if (!url) return '';
  if (url.includes('youtube.com/embed/') || url.includes('youtube-nocookie.com/embed/')) {
    return url;
  }
  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes('youtu.be')) {
      const id = parsed.pathname.replace('/', '').trim();
      return id ? `https://www.youtube.com/embed/${id}` : url;
    }
    if (parsed.hostname.includes('youtube.com')) {
      const v = parsed.searchParams.get('v');
      if (v) return `https://www.youtube.com/embed/${v}`;
    }
  } catch {
    // Fallback to raw URL
  }
  return url;
}

export default function VideoLessons({ user }) {
  const navigate = useNavigate();
  const storageKey = `codeclash_watched_lessons_${user?.id || 'guest'}`;

  const [lessons, setLessons] = useState(FALLBACK_LESSONS);
  const [selectedLessonId, setSelectedLessonId] = useState(FALLBACK_LESSONS[0].id);
  const [selectedCategory, setSelectedCategory] = useState('Hamısı');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLaunchingPractice, setIsLaunchingPractice] = useState(false);
  const [playlistCollapsed, setPlaylistCollapsed] = useState(false);

  const [watchedIds, setWatchedIds] = useState(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  // Load lessons from Supabase `video_lessons` table if it exists, otherwise keep curated fallback
  useEffect(() => {
    let mounted = true;
    async function loadLessonsFromSupabase() {
      try {
        const { data, error } = await supabase
          .from('video_lessons')
          .select('*')
          .order('order_index', { ascending: true });

        if (!error && Array.isArray(data) && data.length > 0 && mounted) {
          const normalized = data.map((row, idx) => ({
            id: row.id || `sb-lesson-${idx}`,
            title: row.title || 'Python Dərsi',
            category: row.category || row.topic || 'Python Əsasları',
            difficulty: normalizeDifficulty(row.difficulty),
            duration: row.duration || '10:00',
            video_url: row.video_url || row.embed_url || FALLBACK_LESSONS[0].video_url,
            summary: row.summary || row.description || '',
            practiceTopics: Array.isArray(row.practice_topics)
              ? row.practice_topics
              : row.practice_topic
              ? [row.practice_topic]
              : ['Arrays'],
            practiceDifficulty: row.practice_difficulty || 'easy',
            practiceKeyword: row.practice_keyword || '',
          }));
          setLessons(normalized);
          setSelectedLessonId(normalized[0].id);
        }
      } catch {
        // Silent fallback to built-in lessons
      }
    }

    async function loadSupabaseProgress() {
      if (!user?.id || user.id === 'guest') return;
      try {
        const { data, error } = await supabase
          .from('video_lesson_progress')
          .select('lesson_id')
          .eq('user_id', user.id);

        if (!error && Array.isArray(data) && data.length > 0 && mounted) {
          const remoteIds = data.map((d) => d.lesson_id).filter(Boolean);
          setWatchedIds((prev) => {
            const merged = Array.from(new Set([...prev, ...remoteIds]));
            localStorage.setItem(storageKey, JSON.stringify(merged));
            return merged;
          });
        }
      } catch {
        // Optional table may not exist; localStorage handles persistence
      }
    }

    loadLessonsFromSupabase();
    loadSupabaseProgress();

    return () => {
      mounted = false;
    };
  }, [storageKey, user?.id]);

  const filteredLessons = useMemo(() => {
    return lessons.filter((lesson) => {
      const matchCat =
        selectedCategory === 'Hamısı' || lesson.category === selectedCategory;
      const q = searchQuery.trim().toLowerCase();
      const matchQuery =
        !q ||
        lesson.title.toLowerCase().includes(q) ||
        lesson.category.toLowerCase().includes(q) ||
        (lesson.summary && lesson.summary.toLowerCase().includes(q));
      return matchCat && matchQuery;
    });
  }, [lessons, selectedCategory, searchQuery]);

  const activeLesson = useMemo(() => {
    return (
      lessons.find((l) => l.id === selectedLessonId) ||
      filteredLessons[0] ||
      lessons[0]
    );
  }, [lessons, filteredLessons, selectedLessonId]);

  const groupedFilteredLessons = useMemo(() => {
    const groups = {};
    for (const item of filteredLessons) {
      if (!groups[item.category]) groups[item.category] = [];
      groups[item.category].push(item);
    }
    return groups;
  }, [filteredLessons]);

  const toggleWatched = async (lessonId) => {
    const isCurrentlyWatched = watchedIds.includes(lessonId);
    const nextWatched = isCurrentlyWatched
      ? watchedIds.filter((id) => id !== lessonId)
      : [...watchedIds, lessonId];

    setWatchedIds(nextWatched);
    try {
      localStorage.setItem(storageKey, JSON.stringify(nextWatched));
    } catch {
      // Ignore storage quota errors
    }

    // Optional Supabase sync
    if (user?.id && user.id !== 'guest') {
      try {
        if (!isCurrentlyWatched) {
          await supabase.from('video_lesson_progress').upsert({
            user_id: user.id,
            lesson_id: lessonId,
            watched_at: new Date().toISOString(),
          });
        } else {
          await supabase
            .from('video_lesson_progress')
            .delete()
            .eq('user_id', user.id)
            .eq('lesson_id', lessonId);
        }
      } catch {
        // Optional table sync failure is non-blocking
      }
    }
  };

  // Mark lesson watched automatically when video ends (for MP4) or via manual toggle
  const markWatched = (lessonId) => {
    if (!watchedIds.includes(lessonId)) {
      toggleWatched(lessonId);
    }
  };

  // Jump straight into a matching topic practice problem in the Arena
  const handleStartTopicPractice = async () => {
    if (!activeLesson || isLaunchingPractice) return;

    try {
      setIsLaunchingPractice(true);
      const qRes = await fetch(`${API_URL}/api/questions`);
      const qData = await qRes.json();

      const allQuestions =
        qData?.success && Array.isArray(qData.questions) ? qData.questions : [];

      if (allQuestions.length === 0) {
        alert('Məşq sualları yüklənə bilmədi. Zəhmət olmasa bir daha yoxlayın.');
        return;
      }

      // Find best matching practice question for this lesson's topic
      const keyword = (activeLesson.practiceKeyword || '').toLowerCase();
      const topics = (activeLesson.practiceTopics || []).map((t) =>
        t.toLowerCase()
      );

      let matchedQuestion = null;

      if (keyword) {
        matchedQuestion = allQuestions.find(
          (q) =>
            (q.title && q.title.toLowerCase().includes(keyword)) ||
            (q.problem_statement &&
              q.problem_statement.toLowerCase().includes(keyword))
        );
      }

      if (!matchedQuestion && topics.length > 0) {
        const topicMatches = allQuestions.filter(
          (q) => q.topic && topics.includes(q.topic.toLowerCase())
        );
        if (topicMatches.length > 0) {
          matchedQuestion =
            topicMatches[Math.floor(Math.random() * topicMatches.length)];
        }
      }

      if (!matchedQuestion) {
        matchedQuestion =
          allQuestions[Math.floor(Math.random() * allQuestions.length)];
      }

      const roomRes = await fetch(`${API_URL}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'tournament',
          duration_minutes: 20,
          customQuestions: [
            {
              title: matchedQuestion.title,
              difficulty: matchedQuestion.difficulty || 'easy',
              problem_statement: matchedQuestion.problem_statement,
              starter_code:
                matchedQuestion.starter_code || matchedQuestion.base_code,
              base_code:
                matchedQuestion.base_code || matchedQuestion.starter_code,
              test_cases:
                Array.isArray(matchedQuestion.test_cases) &&
                matchedQuestion.test_cases.length > 0
                  ? matchedQuestion.test_cases
                  : matchedQuestion.visible_tests || [],
            },
          ],
          creator_id: user?.id || 'guest',
        }),
      });

      const roomData = await roomRes.json();
      if (roomData?.success && roomData.room?.room_code) {
        navigate(`/room/${roomData.room.room_code}`, {
          state: {
            autoStartPractice: true,
            practiceLessonTitle: activeLesson.title,
          },
        });
      } else {
        alert(roomData?.error || 'Məşq otağı yaradıla bilmədi.');
      }
    } catch (err) {
      alert(`Məşqə keçid zamanı xəta: ${err.message}`);
    } finally {
      setIsLaunchingPractice(false);
    }
  };

  const watchedCount = watchedIds.filter((id) =>
    lessons.some((l) => l.id === id)
  ).length;
  const progressPercent =
    lessons.length > 0 ? Math.round((watchedCount / lessons.length) * 100) : 0;

  const isWatched = activeLesson ? watchedIds.includes(activeLesson.id) : false;
  const isMp4 = activeLesson ? isDirectVideoFile(activeLesson.video_url) : false;

  return (
    <div className="space-y-5 select-none">
      {/* Top Header Banner (Single-Line Heading, No Subtitle) */}
      <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#2a2825] border border-white/[0.08] flex items-center justify-center text-xl shrink-0">
            🎬
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
            Video Dərslər
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Course Completion Bar */}
          <div className="bg-[#181715] border border-white/[0.08] rounded-xl px-4 py-2.5 min-w-[210px]">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-[#bababa] font-semibold">Tamamlanma</span>
              <span className="font-mono font-bold text-[#8fc458]">
                {watchedCount}/{lessons.length} ({progressPercent}%)
              </span>
            </div>
            <div className="w-full h-2 bg-[#2a2825] rounded-full overflow-hidden border border-white/[0.08]">
              <div
                className="h-full bg-[#81b64c] transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setPlaylistCollapsed((prev) => !prev)}
            className="hidden lg:flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#2a2825] hover:bg-[#33302c] border border-white/[0.08] text-xs font-bold text-[#bababa] hover:text-white transition-colors"
          >
            {playlistCollapsed ? (
              <>
                <PanelRightOpen className="w-4 h-4 text-[#81b64c]" />
                <span>Siyahını Aç</span>
              </>
            ) : (
              <>
                <PanelRightClose className="w-4 h-4 text-[#81b64c]" />
                <span>Teatr Rejimi</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main Split Layout: Theater Video Player + Collapsible Playlist */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className={`${playlistCollapsed ? 'lg:col-span-12' : 'lg:col-span-8'} space-y-4`}>
          <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl overflow-hidden shadow-xl">
            <div className="aspect-video w-full bg-black relative">
              {activeLesson && isMp4 ? (
                <video
                  key={activeLesson.video_url}
                  src={activeLesson.video_url}
                  controls
                  onEnded={() => markWatched(activeLesson.id)}
                  className="w-full h-full object-contain bg-black"
                />
              ) : (
                <iframe
                  key={activeLesson?.video_url}
                  src={getYouTubeEmbedUrl(activeLesson?.video_url)}
                  title={activeLesson?.title || 'Video Dərs'}
                  className="w-full h-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                />
              )}
            </div>

            {activeLesson && (
              <div className="p-5 bg-[#2a2825] border-t border-white/[0.08] space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-md bg-[#181715] border border-white/[0.08] text-[11px] font-bold text-[#bababa]">
                        {activeLesson.category}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold ${getDifficultyBadgeClass(
                          activeLesson.difficulty
                        )}`}
                      >
                        {activeLesson.difficulty}
                      </span>
                      <span className="inline-flex items-center space-x-1 text-[11px] font-mono text-[#bababa]">
                        <Clock className="w-3.5 h-3.5 text-[#81b64c]" />
                        <span>{activeLesson.duration}</span>
                      </span>
                    </div>
                    <h3 className="text-lg sm:text-xl font-extrabold text-white leading-snug">
                      {activeLesson.title}
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleWatched(activeLesson.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 border transition-all ${
                      isWatched
                        ? 'bg-[#81b64c]/20 border-[#81b64c]/45 text-[#8fc458]'
                        : 'bg-[#181715] border-white/[0.08] text-[#bababa] hover:text-white hover:bg-[#33302c]'
                    }`}
                  >
                    {isWatched ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-[#81b64c]" />
                        <span>İzlənildi</span>
                      </>
                    ) : (
                      <>
                        <Circle className="w-4 h-4" />
                        <span>İzlənildi Kimi İşarələ</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="bg-[#181715] border border-white/[0.08] rounded-xl p-4 space-y-1.5">
                  <div className="flex items-center space-x-1.5 text-xs font-bold text-[#bababa] uppercase tracking-wider">
                    <BookOpen className="w-3.5 h-3.5 text-[#81b64c]" />
                    <span>Dərsin Xülasəsi</span>
                  </div>
                  <p className="text-sm text-[#e6e6e6] leading-relaxed select-text">
                    {activeLesson.summary}
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <div className="flex items-center space-x-2 text-xs text-[#bababa]">
                    <Sparkles className="w-4 h-4 text-[#81b64c] shrink-0" />
                    <span>
                      Nəzəriyyəni bitirdin? Bu mövzuya uyğun kodlaşdırma məsələsini dərhal həll et.
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={handleStartTopicPractice}
                    disabled={isLaunchingPractice}
                    className="px-5 py-3 rounded-xl bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] active:translate-y-[1px] text-white font-extrabold text-xs sm:text-sm tracking-wide transition-all flex items-center justify-center space-x-2 shrink-0 shadow-lg disabled:opacity-50"
                  >
                    {isLaunchingPractice ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>Məşq Hazırlanır...</span>
                      </>
                    ) : (
                      <>
                        <Code2 className="w-4 h-4" />
                        <span>💻 Bu Mövzuda Kod Yaz</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* COLLAPSIBLE PLAYLIST SIDEBAR */}
        {!playlistCollapsed && (
          <div className="lg:col-span-4 bg-[#21201d] border border-white/[0.08] rounded-2xl overflow-hidden flex flex-col max-h-[680px]">
            <div className="p-4 bg-[#1b1a17] border-b border-white/[0.08] space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-extrabold text-white flex items-center space-x-2">
                  <Play className="w-4 h-4 text-[#81b64c] fill-current" />
                  <span>Dərs Proqramı</span>
                </h4>
                <span className="text-xs font-mono text-[#bababa]">
                  {filteredLessons.length} Dərs
                </span>
              </div>

              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-[#bababa] absolute left-3 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Dərs və ya mövzu axtar..."
                  className="w-full bg-[#181715] border border-white/[0.08] rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-[#8a8680] focus:outline-none focus:border-[#81b64c]"
                />
              </div>

              <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 scrollbar-none">
                <Filter className="w-3.5 h-3.5 text-[#bababa] shrink-0 mr-0.5" />
                {TOPIC_CATEGORIES.map((cat) => {
                  const isSelected = selectedCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 transition-all border ${
                        isSelected
                          ? 'bg-[#81b64c] border-[#5d8734] text-white'
                          : 'bg-[#181715] border-white/[0.08] text-[#bababa] hover:text-white'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-4">
              {filteredLessons.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#bababa]">
                  Axtarışa uyğun video dərs tapılmadı.
                </div>
              ) : (
                Object.entries(groupedFilteredLessons).map(([catName, catLessons]) => (
                  <div key={catName} className="space-y-1.5">
                    <div className="px-2 flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-[#bababa]">
                      <span>{catName}</span>
                      <span className="font-mono text-[#8a8680]">{catLessons.length}</span>
                    </div>

                    <div className="space-y-1.5">
                      {catLessons.map((lesson) => {
                        const isActive = activeLesson?.id === lesson.id;
                        const done = watchedIds.includes(lesson.id);

                        return (
                          <button
                            key={lesson.id}
                            type="button"
                            onClick={() => setSelectedLessonId(lesson.id)}
                            className={`w-full text-left p-3 rounded-xl border transition-all flex items-start space-x-2.5 group ${
                              isActive
                                ? 'bg-[#2a2825] border-[#81b64c]/45 shadow-sm'
                                : 'bg-[#181715] border-white/[0.08] hover:bg-[#2a2825]'
                            }`}
                          >
                            <div className="mt-0.5 shrink-0">
                              {done ? (
                                <CheckCircle2 className="w-4 h-4 text-[#81b64c]" />
                              ) : isActive ? (
                                <Play className="w-4 h-4 text-[#81b64c] fill-current" />
                              ) : (
                                <Circle className="w-4 h-4 text-[#6d6963] group-hover:text-[#bababa]" />
                              )}
                            </div>

                            <div className="flex-1 min-w-0">
                              <p
                                className={`text-xs font-bold leading-snug line-clamp-2 ${
                                  isActive ? 'text-white' : 'text-[#e5e5e5]'
                                }`}
                              >
                                {lesson.title}
                              </p>
                              <div className="flex items-center space-x-2 mt-1.5 text-[10px]">
                                <span
                                  className={`px-1.5 py-0.5 rounded font-bold ${getDifficultyBadgeClass(
                                    lesson.difficulty
                                  )}`}
                                >
                                  {lesson.difficulty}
                                </span>
                                <span className="text-[#bababa] font-mono">
                                  {lesson.duration}
                                </span>
                              </div>
                            </div>

                            <ChevronRight
                              className={`w-4 h-4 shrink-0 mt-1 transition-transform ${
                                isActive
                                  ? 'text-[#81b64c] translate-x-0.5'
                                  : 'text-[#5c5852] group-hover:text-[#bababa]'
                              }`}
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
