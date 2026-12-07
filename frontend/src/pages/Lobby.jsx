import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import { supabase } from '../supabaseClient';
import soundManager from '../utils/soundManager';
import {
  selectDailyQuestion,
  getStoredStreak,
  syncStreakFromSupabase,
  getSolvedQuestionsSet,
} from '../utils/dailyChallenge';
import AppSidebar from '../components/AppSidebar';
import SoloPractice from '../components/SoloPractice';
import VideoLessons from '../components/VideoLessons';
import LeaderboardView from '../components/LeaderboardView';
import PlayerProfileModal from '../components/PlayerProfileModal';
import OlympiadView from '../components/OlympiadView';
import {
  Swords,
  KeyRound,
  Trophy,
  ArrowRight,
  Plus,
  Trash2,
  Clock,
  FileText,
  ShieldCheck,
  Sparkles,
  Code2,
  Zap,
  Users,
  PlayCircle,
  BarChart3,
  Globe,
  Play,
  X,
  Bot,
  Flame,
  Puzzle,
} from 'lucide-react';

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/+$/, '');

const DEFAULT_PYTHON_STARTER = `def solution(nums, target):
    # Python 3 həllinizi buraya yazın
    pass
`;

export default function Lobby() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTab = searchParams.get('tab');
  const resolveTabFromLocation = () => {
    if (
      typeof window !== 'undefined' &&
      window.location.pathname.toLowerCase().startsWith('/olimpiada')
    ) {
      return 'olympiad';
    }
    const raw =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('tab')
        : initialTab;
    if (raw === 'olimpiada' || raw === 'olympiad') return 'olympiad';
    return ['duel', 'practice', 'tournament', 'lessons', 'leaderboard'].includes(raw)
      ? raw
      : 'duel';
  };

  const [activeTab, setActiveTab] = useState(resolveTabFromLocation);

  useEffect(() => {
    const onPopState = () => {
      setActiveTab(resolveTabFromLocation());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleSelectTab = (tab) => {
    if (tab === 'olympiad') {
      if (typeof window !== 'undefined' && window.location.pathname !== '/olimpiada') {
        window.history.pushState(null, '', '/olimpiada');
      }
      navigate('/olimpiada', { replace: true });
      return;
    }
    setActiveTab(tab);
    setSearchParams(tab === 'duel' ? {} : { tab }, { replace: true });
  };

  // ---------------------------------------------------------------------------
  // 1. USER SESSION & ELO PROFILE (Synchronized from Supabase)
  // ---------------------------------------------------------------------------
  const [user] = useState(() => {
    try {
      const saved =
        sessionStorage.getItem('codeclash_user') ||
        localStorage.getItem('codeclash_user');
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.warn('Failed to parse user session:', e);
    }
    return {
      id: 'guest',
      username: 'Oyunçu',
      email: '',
    };
  });

  const [userElo, setUserElo] = useState(() => {
    try {
      const cachedElo = localStorage.getItem(`codeclash_elo_${user.id}`);
      return cachedElo ? Number(cachedElo) || 1200 : 1200;
    } catch {
      return 1200;
    }
  });

  const [onlineStats, setOnlineStats] = useState({
    onlineCount: 1,
    waitingBlitz: 0,
    waitingClassic: 0,
  });

  const onlineCount = onlineStats.onlineCount;

  useEffect(() => {
    let mounted = true;

    async function loadUserStatsAndHealth() {
      // Fetch backend health for active rooms / live activity
      try {
        const res = await fetch(`${API_URL}/health`);
        const data = await res.json();
        if (mounted && data) {
          setOnlineStats((prev) => ({
            onlineCount:
              typeof data.onlineCount === 'number'
                ? Math.max(1, data.onlineCount)
                : Math.max(prev.onlineCount, (Number(data.activeRooms) || 0) * 2 + 1),
            waitingBlitz:
              typeof data.waitingBlitz === 'number'
                ? data.waitingBlitz
                : prev.waitingBlitz,
            waitingClassic:
              typeof data.waitingClassic === 'number'
                ? data.waitingClassic
                : prev.waitingClassic,
          }));
        }
      } catch {
        // Silent fallback
      }

      // Fetch user wins from Supabase profiles to derive/sync Elo
      if (user?.id && user.id !== 'guest') {
        try {
          const { data: profile } = await supabase
            .from('profiles')
            .select('total_wins')
            .eq('id', user.id)
            .single();

          if (mounted && profile) {
            const wins = Number(profile.total_wins) || 0;
            const syncedElo = 1200 + wins * 16;
            setUserElo((prev) => {
              const best = Math.max(prev, syncedElo);
              localStorage.setItem(`codeclash_elo_${user.id}`, String(best));
              return best;
            });
          }
        } catch {
          // Optional query fallback
        }
      }
    }

    loadUserStatsAndHealth();
    const interval = setInterval(loadUserStatsAndHealth, 25000);
    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, [user?.id]);

  // ---------------------------------------------------------------------------
  // 2. ONLINE 1v1 RANDOM MATCHMAKING (SOCKET.IO)
  // ---------------------------------------------------------------------------
  const socketRef = useRef(null);
  const [matchmakingMode, setMatchmakingMode] = useState('blitz'); // 'blitz' | 'classic'
  const [isSearching, setIsSearching] = useState(false);
  const [searchSeconds, setSearchSeconds] = useState(0);
  const [searchError, setSearchError] = useState('');
  const [matchedInfo, setMatchedInfo] = useState(null);

  useEffect(() => {
    const socket = io(API_URL, {
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 5,
    });
    socketRef.current = socket;

    socket.on('online_stats', (stats) => {
      if (stats && typeof stats === 'object') {
        setOnlineStats({
          onlineCount: Math.max(1, Number(stats.onlineCount) || 1),
          waitingBlitz: Number(stats.waitingBlitz) || 0,
          waitingClassic: Number(stats.waitingClassic) || 0,
        });
      }
    });

    socket.on('match_found', (data) => {
      setIsSearching(false);
      setSearchSeconds(0);
      setSearchError('');
      setMatchedInfo(data);
      soundManager.playMatchFound();

      const targetRoom = data?.roomId || data?.roomCode;
      if (targetRoom) {
        setTimeout(() => {
          navigate(`/room/${targetRoom}`);
        }, 450);
      }
    });

    return () => {
      socket.emit('cancel_matchmaking');
      socket.disconnect();
      socketRef.current = null;
    };
  }, [navigate]);

  useEffect(() => {
    if (!isSearching) return;
    const timer = setInterval(() => {
      setSearchSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isSearching]);

  const formatSearchTimer = (secs) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const handleStartMatchmaking = () => {
    setSearchError('');
    if (!socketRef.current || !socketRef.current.connected) {
      setSearchError('Serverlə bağlantı qurulur, zəhmət olmasa bir neçə saniyə gözləyin.');
      return;
    }

    socketRef.current.emit(
      'join_matchmaking',
      {
        mode: matchmakingMode,
        user: {
          id: user.id,
          username: user.username,
          elo: userElo,
        },
      },
      (ack) => {
        if (ack?.success) {
          setIsSearching(true);
          setSearchSeconds(0);
        } else {
          setSearchError(ack?.error || 'Rəqib axtarışına qoşulmaq mümkün olmadı.');
        }
      }
    );
  };

  const handleCancelMatchmaking = () => {
    socketRef.current?.emit('cancel_matchmaking');
    setIsSearching(false);
    setSearchSeconds(0);
    setSearchError('');
  };

  const handleLogout = async () => {
    try {
      socketRef.current?.emit('cancel_matchmaking');
      await supabase.auth.signOut();
      sessionStorage.removeItem('codeclash_user');
      localStorage.removeItem('codeclash_user');
    } catch (err) {
      console.error('Çıxış xətası:', err);
    }
  };

  // ---------------------------------------------------------------------------
  // 2B. DAILY CHALLENGE, STREAK, BOT DUEL & PLAYER PROFILE MODAL STATE
  // ---------------------------------------------------------------------------
  const [streakState, setStreakState] = useState(() => getStoredStreak(user?.id));
  const [dailyQuestion, setDailyQuestion] = useState(null);
  const [launchingDaily, setLaunchingDaily] = useState(false);

  const [botDifficulty, setBotDifficulty] = useState('medium'); // 'easy' | 'medium' | 'hard'
  const [botMatchLength, setBotMatchLength] = useState('blitz'); // 'blitz' | 'classic'
  const [isCreatingBotDuel, setIsCreatingBotDuel] = useState(false);

  const [selectedProfilePlayer, setSelectedProfilePlayer] = useState(null);

  useEffect(() => {
    let mounted = true;
    async function loadDailyAndStreak() {
      const synced = await syncStreakFromSupabase(user?.id);
      if (mounted) setStreakState(synced);

      try {
        const res = await fetch(`${API_URL}/api/questions`);
        const data = await res.json();
        if (mounted && data?.success && Array.isArray(data.questions)) {
          setDailyQuestion(selectDailyQuestion(data.questions));
        }
      } catch {
        // Silent fallback
      }
    }

    loadDailyAndStreak();

    const onStreakUpdated = (e) => {
      if (mounted && e?.detail) {
        setStreakState(e.detail);
      } else if (mounted) {
        setStreakState(getStoredStreak(user?.id));
      }
    };
    window.addEventListener('codeclash_streak_updated', onStreakUpdated);

    return () => {
      mounted = false;
      window.removeEventListener('codeclash_streak_updated', onStreakUpdated);
    };
  }, [user?.id]);

  const handleStartDailyChallenge = async () => {
    if (!dailyQuestion || launchingDaily) return;
    try {
      setLaunchingDaily(true);
      const res = await fetch(`${API_URL}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'practice',
          questionId: dailyQuestion.id,
          questionTitle: dailyQuestion.title,
          creator_id: user.id,
        }),
      });
      const data = await res.json();
      if (data?.success && data.room?.room_code) {
        navigate(`/room/${data.room.room_code}`, {
          state: {
            isSoloPractice: true,
            isDailyChallenge: true,
            dailyQuestionId: dailyQuestion.id,
            dailyQuestionTitle: dailyQuestion.title,
          },
        });
      } else {
        alert(data?.error || 'Gündəlik məsələ açıla bilmədi.');
      }
    } catch (err) {
      alert(`Şəbəkə xətası: ${err.message}`);
    } finally {
      setLaunchingDaily(false);
    }
  };

  const handleStartBotDuel = async () => {
    if (isCreatingBotDuel) return;
    try {
      setIsCreatingBotDuel(true);
      const res = await fetch(`${API_URL}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'bot',
          botDifficulty,
          matchLength: botMatchLength,
          creator_id: user.id,
        }),
      });
      const data = await res.json();
      if (data?.success && data.room?.room_code) {
        navigate(`/room/${data.room.room_code}`, {
          state: { isBotDuel: true, botDifficulty },
        });
      } else {
        alert(data?.error || 'Bot dueli yaradıla bilmədi.');
      }
    } catch (err) {
      alert(`Şəbəkə xətası: ${err.message}`);
    } finally {
      setIsCreatingBotDuel(false);
    }
  };

  // ---------------------------------------------------------------------------
  // 3. PRIVATE FRIEND DUEL ROOM STATE
  // ---------------------------------------------------------------------------
  const [isCreating1v1, setIsCreating1v1] = useState(false);
  const [duelLength, setDuelLength] = useState('blitz'); // 'blitz' (3Q / 15m) or 'classic' (5Q / 25m)

  const handleCreate1v1Room = async () => {
    try {
      setIsCreating1v1(true);
      const res = await fetch(`${API_URL}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: '1v1',
          creator_id: user.id,
          matchLength: duelLength,
        }),
      });

      const data = await res.json();
      if (data?.success && data.room?.room_code) {
        navigate(`/room/${data.room.room_code}`);
      } else {
        alert(data?.error || '1vs1 otaq yaradıla bilmədi.');
      }
    } catch (err) {
      alert(`Şəbəkə xətası: ${err.message}`);
    } finally {
      setIsCreating1v1(false);
    }
  };

  // ---------------------------------------------------------------------------
  // 3. JOIN BY CODE STATE
  // ---------------------------------------------------------------------------
  const [joinCode, setJoinCode] = useState('');

  const handleJoinByCode = (e) => {
    e.preventDefault();
    const cleanCode = joinCode.toUpperCase().trim();
    if (!cleanCode) return;
    navigate(`/room/${cleanCode}`);
  };

  // ---------------------------------------------------------------------------
  // 4. TOURNAMENT BUILDER STATE
  // ---------------------------------------------------------------------------
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [isCreatingTournament, setIsCreatingTournament] = useState(false);
  const [tournamentQuestions, setTournamentQuestions] = useState([]);

  const [qTitle, setQTitle] = useState('');
  const [qStatement, setQStatement] = useState('');
  const [qBaseCode, setQBaseCode] = useState(DEFAULT_PYTHON_STARTER);
  const [qTestCases, setQTestCases] = useState([
    { input: '5\n1 2 3 4 5', expectedOutput: '15' },
    { input: '3\n10 20 30', expectedOutput: '60' },
  ]);

  const handleAddTestCase = () => {
    setQTestCases((prev) => [...prev, { input: '', expectedOutput: '' }]);
  };

  const handleUpdateTestCase = (index, field, value) => {
    setQTestCases((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };
      return copy;
    });
  };

  const handleRemoveTestCase = (index) => {
    if (qTestCases.length <= 1) return;
    setQTestCases((prev) => prev.filter((_, i) => i !== index));
  };

  const handleAddQuestionToTournament = (e) => {
    e.preventDefault();
    if (!qTitle.trim() || !qStatement.trim()) {
      alert('Zəhmət olmasa sualın başlığını və şərtini doldurun.');
      return;
    }

    const validTestCases = qTestCases.filter(
      (tc) => tc.input.trim() !== '' && tc.expectedOutput.trim() !== ''
    );

    if (validTestCases.length === 0) {
      alert('Ən azı 1 tam test nümunəsi (Giriş və Gözlənilən Çıxış) daxil edin.');
      return;
    }

    const cleanStatement = qStatement.replace(/\r\n/g, '\n').trim();

    const newQuestion = {
      title: qTitle.trim(),
      problem_statement: cleanStatement,
      base_code: qBaseCode,
      test_cases: validTestCases,
    };

    setTournamentQuestions((prev) => [...prev, newQuestion]);

    setQTitle('');
    setQStatement('');
    setQBaseCode(DEFAULT_PYTHON_STARTER);
    setQTestCases([
      { input: '', expectedOutput: '' },
      { input: '', expectedOutput: '' },
    ]);
  };

  const handleRemoveQuestionFromTournament = (index) => {
    setTournamentQuestions((prev) => prev.filter((_, i) => i !== index));
  };

  const handleAddFromQuestionBank = async (count = 3) => {
    try {
      const res = await fetch(`${API_URL}/api/questions`);
      const data = await res.json();
      if (data?.success && Array.isArray(data.questions) && data.questions.length > 0) {
        const existingTitles = new Set(tournamentQuestions.map((q) => q.title));
        const available = data.questions.filter((q) => !existingTitles.has(q.title));
        const pool = available.length >= count ? available : data.questions;

        const shuffled = [...pool].sort(() => 0.5 - Math.random());
        const selected = shuffled.slice(0, count).map((q) => ({
          title: q.title,
          problem_statement: q.problem_statement,
          base_code: q.starter_code || q.base_code || DEFAULT_PYTHON_STARTER,
          test_cases:
            Array.isArray(q.test_cases) && q.test_cases.length > 0
              ? q.test_cases
              : q.visible_tests || [],
        }));
        setTournamentQuestions((prev) => [...prev, ...selected]);
      } else {
        alert('Sual bankından suallar yüklənə bilmədi.');
      }
    } catch {
      alert('Sual bankına qoşularkən xəta baş verdi.');
    }
  };

  const handleCreateTournament = async () => {
    if (tournamentQuestions.length === 0) {
      alert('Zəhmət olmasa yarış üçün ən azı 1 sual əlavə edin.');
      return;
    }

    try {
      setIsCreatingTournament(true);
      const res = await fetch(`${API_URL}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'tournament',
          duration_minutes: Number(durationMinutes) || 30,
          customQuestions: tournamentQuestions,
          creator_id: user.id,
        }),
      });

      const data = await res.json();
      if (data?.success && data.room?.room_code) {
        navigate(`/room/${data.room.room_code}`);
      } else {
        alert(data?.error || 'Turnir otağı yaradıla bilmədi.');
      }
    } catch (err) {
      alert(`Şəbəkə xətası: ${err.message}`);
    } finally {
      setIsCreatingTournament(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#262421] text-white font-sans select-none">
      {/* Persistent Chess.com-style Sidebar (Desktop) & Top/Bottom Nav (Mobile) */}
      <AppSidebar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        user={user}
        userElo={userElo}
        streakCount={streakState.current_streak}
        onlineCount={onlineCount}
        onOpenMyProfile={() =>
          setSelectedProfilePlayer({
            id: user.id,
            username: user.username,
            elo: userElo,
          })
        }
        onLogout={handleLogout}
      />

      {/* Main Content Container */}
      <div className="md:pl-[240px] min-h-screen flex flex-col pb-20 md:pb-8">
        <main className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 md:p-8">
          {/* =================================================================
              TAB 1: ⚔️ 1v1 ONLINE LOBBY
          ================================================================== */}
          {activeTab === 'duel' && (
            <div className="space-y-6">
              {/* Chess.com-style Play Header */}
              <div className="bg-[#312e2b] border border-[#3d3a36] rounded-xl p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-3 flex-wrap">
                  <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                    Xoş gəldin, <span className="text-[#81b64c]">{user.username}</span>
                  </h1>
                  <div className="inline-flex items-center space-x-2 px-2.5 py-1 rounded bg-[#262421] border border-[#3d3a36] text-[#81b64c] text-xs font-bold">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Real-Time Python Kod Dueli</span>
                  </div>
                </div>

                {/* Live Online & Elo Status Badges */}
                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <div className="bg-[#262421] border border-[#3d3a36] rounded-lg px-4 py-2.5 flex items-center space-x-2.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#81b64c] animate-pulse" />
                    <div>
                      <span className="text-[10px] text-[#bababa] uppercase font-bold block leading-none">
                        Onlayn
                      </span>
                      <span className="text-sm font-extrabold text-white font-mono">
                        {onlineCount} Oyunçu
                      </span>
                    </div>
                  </div>

                  <div className="bg-[#262421] border border-[#3d3a36] rounded-lg px-4 py-2.5 flex items-center space-x-2.5">
                    <Trophy className="w-5 h-5 text-[#81b64c]" />
                    <div>
                      <span className="text-[10px] text-[#bababa] uppercase font-bold block leading-none">
                        Elo Reytinq
                      </span>
                      <span className="text-sm font-extrabold text-[#95c662] font-mono">
                        {userElo}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* 2-Column Main Action Area (Chess.com Play Grid) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* LEFT 7 COLS: PRIMARY CARD — 🌐 ONLINE 1v1 (RƏQİB TAP) */}
                <div className="lg:col-span-7 bg-[#312e2b] border border-[#3d3a36] rounded-xl p-6 flex flex-col justify-between shadow-lg relative overflow-hidden">
                  <div>
                    {/* Card Header & Live Waiting Badge */}
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-lg bg-[#262421] border border-[#3d3a36] flex items-center justify-center text-[#81b64c] shrink-0">
                          <Globe className="w-6 h-6" />
                        </div>
                        <h2 className="text-lg font-extrabold text-white">
                          🌐 Online 1v1 (Rəqib Tap)
                        </h2>
                      </div>

                      <div className="flex items-center space-x-2 px-2.5 py-1 rounded-lg bg-[#262421] border border-[#3d3a36] text-[11px] font-mono">
                        <span className="w-2 h-2 rounded-full bg-[#81b64c] animate-pulse" />
                        <span className="text-white font-bold">{onlineStats.onlineCount} Onlayn</span>
                        <span className="text-[#3d3a36]">•</span>
                        <span className="text-[#95c662] font-bold">
                          {onlineStats.waitingBlitz + onlineStats.waitingClassic} Gözləyir
                        </span>
                      </div>
                    </div>

                    {/* Matched Transition Flash */}
                    {matchedInfo && (
                      <div className="my-6 p-6 rounded-xl bg-[#262421] border-2 border-[#81b64c] text-center space-y-2 shadow-xl">
                        <span className="inline-block px-3 py-1 rounded-full bg-[#769656]/25 text-[#95c662] text-xs font-mono font-bold">
                          ⚔️ RƏQİB TAPILDI!
                        </span>
                        <h3 className="text-xl font-extrabold text-white">
                          {matchedInfo.opponent?.username || 'Rəqib'} ({matchedInfo.opponent?.elo || 1200} Elo)
                        </h3>
                        <p className="text-xs text-[#bababa] font-mono">
                          Arena açılır...
                        </p>
                      </div>
                    )}

                    {/* Active Matchmaking Search Overlay / Panel */}
                    {isSearching && !matchedInfo ? (
                      <div className="my-4 p-6 rounded-xl bg-[#262421] border-2 border-[#81b64c]/70 text-center space-y-4 shadow-inner">
                        <div className="w-16 h-16 rounded-full bg-[#312e2b] border-2 border-[#81b64c] mx-auto flex items-center justify-center relative">
                          <span className="absolute inset-0 rounded-full border-2 border-[#81b64c] animate-ping opacity-40" />
                          <Swords className="w-7 h-7 text-[#81b64c]" />
                        </div>

                        <div className="space-y-1">
                          <p className="text-lg font-extrabold text-white font-mono">
                            Rəqib axtarılır... {formatSearchTimer(searchSeconds)}
                          </p>
                          <p className="text-xs text-[#bababa]">
                            Rejim:{' '}
                            <strong className="text-[#95c662]">
                              {matchmakingMode === 'classic'
                                ? '♟️ Klassik (5 Sual · 25 Dəq)'
                                : '⚡ Blitz (3 Sual · 15 Dəq)'}
                            </strong>
                          </p>
                        </div>

                        <div className="inline-flex items-center space-x-2 px-3.5 py-1.5 rounded-lg bg-[#1f1e1b] border border-[#3d3a36] text-xs font-mono">
                          <span className="text-[#bababa]">Sizin Elo:</span>
                          <strong className="text-[#95c662]">{userElo}</strong>
                          <span className="text-[#3d3a36]">•</span>
                          <span className="text-[#bababa]">
                            {searchSeconds >= 10
                              ? 'Bütün Elo aralığı axtarılır'
                              : `±200 Elo prioriteti (${10 - searchSeconds}s)`}
                          </span>
                        </div>

                        <div>
                          <button
                            type="button"
                            onClick={handleCancelMatchmaking}
                            className="px-6 py-2.5 rounded-xl bg-[#312e2b] hover:bg-rose-950/70 border border-[#3d3a36] hover:border-rose-500/60 text-white hover:text-rose-200 font-bold text-xs uppercase tracking-wider transition-all inline-flex items-center space-x-1.5"
                          >
                            <X className="w-4 h-4 text-rose-400" />
                            <span>✕ Ləğv et</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      !matchedInfo && (
                        <>
                          {/* Mode Toggle Pills: Blitz vs Classic */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-5">
                            <button
                              type="button"
                              onClick={() => setMatchmakingMode('blitz')}
                              className={`p-4 rounded-xl border-2 text-left transition-all ${
                                matchmakingMode === 'blitz'
                                  ? 'bg-[#262421] border-[#81b64c] shadow-md'
                                  : 'bg-[#262421]/60 border-[#3d3a36] hover:border-[#524e48]'
                              }`}
                            >
                              <div className="flex items-center justify-between mb-1.5">
                                <span className="text-sm font-extrabold text-white">
                                  ⚡ Blitz (3 Sual · 15 Dəq)
                                </span>
                                {matchmakingMode === 'blitz' && (
                                  <span className="w-2.5 h-2.5 rounded-full bg-[#81b64c]" />
                                )}
                              </div>
                              <div className="text-[11px] font-mono text-[#bababa]">
                                {onlineStats.waitingBlitz} növbədə
                              </div>
                            </button>

                            <button
                              type="button"
                              onClick={() => setMatchmakingMode('classic')}
                              className={`p-4 rounded-xl border-2 text-left transition-all ${
                                matchmakingMode === 'classic'
                                  ? 'bg-[#262421] border-[#81b64c] shadow-md'
                                  : 'bg-[#262421]/60 border-[#3d3a36] hover:border-[#524e48]'
                              }`}
                            >
                              <div className="flex items-center justify-between mb-1.5">
                                <span className="text-sm font-extrabold text-white">
                                  ♟️ Klassik (5 Sual · 25 Dəq)
                                </span>
                                {matchmakingMode === 'classic' && (
                                  <span className="w-2.5 h-2.5 rounded-full bg-[#81b64c]" />
                                )}
                              </div>
                              <div className="text-[11px] font-mono text-[#bababa]">
                                {onlineStats.waitingClassic} növbədə
                              </div>
                            </button>
                          </div>

                          {/* Matchmaking Rules Summary */}
                          <div className="mt-4 bg-[#262421] border border-[#3d3a36] rounded-lg p-3.5 space-y-1.5 text-xs font-mono">
                            <div className="flex items-center justify-between">
                              <span className="text-[#bababa]">Elo uyğunlaşması:</span>
                              <span className="font-bold text-white">±200 Elo (ilk 10 saniyə)</span>
                            </div>
                            <div className="flex items-center justify-between">
                              <span className="text-[#bababa]">Anti-Təkrar Sistemi:</span>
                              <span className="font-bold text-[#81b64c]">Son 25 sual istisna edilir ✓</span>
                            </div>
                            <div className="flex items-center justify-between">
                              <span className="text-[#bababa]">Sizin Reytinq:</span>
                              <span className="font-bold text-[#95c662]">{userElo} Elo</span>
                            </div>
                          </div>
                        </>
                      )
                    )}

                    {searchError && (
                      <div className="mt-3 p-2.5 rounded-lg bg-rose-950/60 border border-rose-500/50 text-rose-300 text-xs font-mono">
                        {searchError}
                      </div>
                    )}
                  </div>

                  {/* Prominent Green PLAY Button */}
                  {!isSearching && !matchedInfo && (
                    <button
                      type="button"
                      onClick={handleStartMatchmaking}
                      className="mt-6 w-full py-4 px-6 rounded-xl font-extrabold text-base uppercase tracking-wider bg-[#81b64c] hover:bg-[#95c662] border-b-4 border-[#5d8734] active:border-b-0 active:translate-y-[3px] text-white shadow-lg transition-all flex items-center justify-center space-x-2.5"
                    >
                      <Play className="w-5 h-5 fill-current" />
                      <span>▶ PLAY — RƏQİB TAP</span>
                    </button>
                  )}
                </div>

                {/* RIGHT 5 COLS: SECONDARY CARD — 🤝 DOSTLA DUEL (ÖZƏL OTAQ) + QUICK LINKS */}
                <div className="lg:col-span-5 space-y-5 flex flex-col justify-between">
                  {/* 🤝 Dostla Duel (Özəl Otaq) */}
                  <div className="bg-[#312e2b] border border-[#3d3a36] rounded-xl p-6 shadow-lg space-y-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-[#262421] border border-[#3d3a36] flex items-center justify-center text-[#81b64c] shrink-0">
                        <Users className="w-5 h-5" />
                      </div>
                      <h3 className="text-base font-extrabold text-white">
                        🤝 Dostla Duel (Özəl Otaq)
                      </h3>
                    </div>

                    {/* Private Room Format Pills + Create Button */}
                    <div className="bg-[#262421] border border-[#3d3a36] rounded-lg p-3 space-y-2.5">
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setDuelLength('blitz')}
                          className={`py-1.5 px-2 rounded-md text-[11px] font-mono font-bold border transition-all ${
                            duelLength === 'blitz'
                              ? 'bg-[#312e2b] border-[#81b64c] text-[#95c662]'
                              : 'bg-[#1f1e1b] border-[#3d3a36] text-[#bababa] hover:text-white'
                          }`}
                        >
                          ⚡ Blitz (3Q · 15m)
                        </button>
                        <button
                          type="button"
                          onClick={() => setDuelLength('classic')}
                          className={`py-1.5 px-2 rounded-md text-[11px] font-mono font-bold border transition-all ${
                            duelLength === 'classic'
                              ? 'bg-[#312e2b] border-[#81b64c] text-[#95c662]'
                              : 'bg-[#1f1e1b] border-[#3d3a36] text-[#bababa] hover:text-white'
                          }`}
                        >
                          ♟️ Klassik (5Q · 25m)
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={handleCreate1v1Room}
                        disabled={isCreating1v1}
                        className="w-full py-2.5 px-4 rounded-lg font-extrabold text-xs uppercase tracking-wider bg-[#81b64c] hover:bg-[#95c662] border-b-4 border-[#5d8734] active:border-b-0 active:translate-y-[2px] text-white transition-all flex items-center justify-center space-x-2 disabled:opacity-50"
                      >
                        {isCreating1v1 ? (
                          <>
                            <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                            <span>Otaq Yaradılır...</span>
                          </>
                        ) : (
                          <>
                            <Swords className="w-4 h-4" />
                            <span>Otaq Yarat</span>
                          </>
                        )}
                      </button>
                    </div>

                    {/* Join by 6-char Room Code */}
                    <form onSubmit={handleJoinByCode} className="space-y-2 pt-1 border-t border-[#3d3a36]">
                      <label className="text-[11px] font-mono text-[#bababa] font-semibold flex items-center space-x-1.5">
                        <KeyRound className="w-3.5 h-3.5 text-[#81b64c]" />
                        <span>Otaq Kodu ilə Qoşul:</span>
                      </label>
                      <div className="flex items-center space-x-2">
                        <input
                          type="text"
                          maxLength={6}
                          value={joinCode}
                          onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                          placeholder="8X4K9L"
                          className="flex-1 bg-[#262421] border border-[#3d3a36] rounded-lg px-3 py-2.5 text-center text-sm tracking-[0.2em] font-mono font-extrabold text-[#95c662] uppercase placeholder-[#6d6963] focus:outline-none focus:border-[#81b64c]"
                        />
                        <button
                          type="submit"
                          disabled={joinCode.trim().length !== 6}
                          className="px-4 py-2.5 rounded-lg font-extrabold text-xs uppercase tracking-wider bg-[#262421] hover:bg-[#3d3a36] border border-[#3d3a36] hover:border-[#81b64c] text-white transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          Qoşul
                        </button>
                      </div>
                    </form>
                  </div>

                  {/* Quick Jump Cards: Practice, Tournament, Video Lessons, Leaderboard */}
                  <div className="bg-[#312e2b] border border-[#3d3a36] rounded-xl p-4 space-y-2.5">
                    <button
                      type="button"
                      onClick={() => handleSelectTab('practice')}
                      className="w-full p-3 rounded-lg bg-[#262421] hover:bg-[#1f1e1b] border border-[#3d3a36] flex items-center justify-between transition-colors group"
                    >
                      <div className="flex items-center gap-3 text-left">
                        <Puzzle className="w-5 h-5 text-[#81b64c] shrink-0" />
                        <span className="text-xs font-extrabold text-white">
                          Fərdi Məşq (30 Sual)
                        </span>
                      </div>
                      <ArrowRight className="w-4 h-4 text-[#bababa] group-hover:text-[#81b64c]" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSelectTab('tournament')}
                      className="w-full p-3 rounded-lg bg-[#262421] hover:bg-[#1f1e1b] border border-[#3d3a36] flex items-center justify-between transition-colors group"
                    >
                      <div className="flex items-center gap-3 text-left">
                        <Trophy className="w-5 h-5 text-amber-400 shrink-0" />
                        <span className="text-xs font-extrabold text-white">
                          30 Nəfərlik Turnir Təşkil Et
                        </span>
                      </div>
                      <ArrowRight className="w-4 h-4 text-[#bababa] group-hover:text-[#81b64c]" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSelectTab('lessons')}
                      className="w-full p-3 rounded-lg bg-[#262421] hover:bg-[#1f1e1b] border border-[#3d3a36] flex items-center justify-between transition-colors group"
                    >
                      <div className="flex items-center gap-3 text-left">
                        <PlayCircle className="w-5 h-5 text-[#81b64c] shrink-0" />
                        <span className="text-xs font-extrabold text-white">
                          Video Dərslər & Taktikalar
                        </span>
                      </div>
                      <ArrowRight className="w-4 h-4 text-[#bababa] group-hover:text-[#81b64c]" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSelectTab('leaderboard')}
                      className="w-full p-3 rounded-lg bg-[#262421] hover:bg-[#1f1e1b] border border-[#3d3a36] flex items-center justify-between transition-colors group"
                    >
                      <div className="flex items-center gap-3 text-left">
                        <BarChart3 className="w-5 h-5 text-[#95c662] shrink-0" />
                        <span className="text-xs font-extrabold text-white">
                          Canlı Elo Liderlik Cədvəli
                        </span>
                      </div>
                      <ArrowRight className="w-4 h-4 text-[#bababa] group-hover:text-[#81b64c]" />
                    </button>
                  </div>
                </div>
              </div>

              {/* BOTTOM ROW: 🔥 GÜNDƏLİK MƏSƏLƏ & 🤖 BOTLA DUEL */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* 🤖 BOTLA DUEL (Zero-RAM AI Opponent) */}
                <div className="lg:col-span-7 bg-[#312e2b] border border-[#3d3a36] rounded-xl p-6 shadow-lg flex flex-col justify-between space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-lg bg-[#262421] border border-[#3d3a36] flex items-center justify-center text-[#81b64c] shrink-0">
                        <Bot className="w-6 h-6" />
                      </div>
                      <h2 className="text-lg font-extrabold text-white">
                        🤖 Botla Duel
                      </h2>
                    </div>

                    <span className="px-2.5 py-1 rounded bg-[#262421] border border-[#3d3a36] text-[11px] font-mono font-bold text-[#bababa]">
                      Elo dəyişmir
                    </span>
                  </div>

                  {/* Bot Difficulty Selection */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setBotDifficulty('easy')}
                      className={`p-3 rounded-xl border-2 text-left transition-all ${
                        botDifficulty === 'easy'
                          ? 'bg-[#262421] border-[#81b64c]'
                          : 'bg-[#262421]/60 border-[#3d3a36] hover:border-[#524e48]'
                      }`}
                    >
                      <span className="text-xs font-extrabold text-white block">
                        🟢 Asan Bot
                      </span>
                      <span className="text-[11px] font-mono font-bold text-[#95c662]">
                        800 Elo
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setBotDifficulty('medium')}
                      className={`p-3 rounded-xl border-2 text-left transition-all ${
                        botDifficulty === 'medium'
                          ? 'bg-[#262421] border-[#81b64c]'
                          : 'bg-[#262421]/60 border-[#3d3a36] hover:border-[#524e48]'
                      }`}
                    >
                      <span className="text-xs font-extrabold text-white block">
                        🟡 Orta Bot
                      </span>
                      <span className="text-[11px] font-mono font-bold text-amber-300">
                        1250 Elo
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setBotDifficulty('hard')}
                      className={`p-3 rounded-xl border-2 text-left transition-all ${
                        botDifficulty === 'hard'
                          ? 'bg-[#262421] border-[#81b64c]'
                          : 'bg-[#262421]/60 border-[#3d3a36] hover:border-[#524e48]'
                      }`}
                    >
                      <span className="text-xs font-extrabold text-white block">
                        🔴 Çətin Bot
                      </span>
                      <span className="text-[11px] font-mono font-bold text-rose-400">
                        1700 Elo
                      </span>
                    </button>
                  </div>

                  {/* Bot Format + Start CTA */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <div className="grid grid-cols-2 gap-2 sm:w-56 shrink-0">
                      <button
                        type="button"
                        onClick={() => setBotMatchLength('blitz')}
                        className={`py-2.5 px-2 rounded-lg text-[11px] font-mono font-bold border transition-all ${
                          botMatchLength === 'blitz'
                            ? 'bg-[#262421] border-[#81b64c] text-[#95c662]'
                            : 'bg-[#1f1e1b] border-[#3d3a36] text-[#bababa] hover:text-white'
                        }`}
                      >
                        ⚡ 3 Sual
                      </button>
                      <button
                        type="button"
                        onClick={() => setBotMatchLength('classic')}
                        className={`py-2.5 px-2 rounded-lg text-[11px] font-mono font-bold border transition-all ${
                          botMatchLength === 'classic'
                            ? 'bg-[#262421] border-[#81b64c] text-[#95c662]'
                            : 'bg-[#1f1e1b] border-[#3d3a36] text-[#bababa] hover:text-white'
                        }`}
                      >
                        ♟️ 5 Sual
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handleStartBotDuel}
                      disabled={isCreatingBotDuel}
                      className="flex-1 py-3 px-5 rounded-xl font-extrabold text-xs uppercase tracking-wider bg-[#81b64c] hover:bg-[#95c662] border-b-4 border-[#5d8734] active:border-b-0 active:translate-y-[2px] text-white transition-all flex items-center justify-center space-x-2 disabled:opacity-50"
                    >
                      {isCreatingBotDuel ? (
                        <>
                          <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                          <span>Bot Hazırlanır...</span>
                        </>
                      ) : (
                        <>
                          <Bot className="w-4 h-4" />
                          <span>Botla Duelə Başla</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* 🔥 GÜNDƏLİK MƏSƏLƏ & STREAK CARD */}
                <div className="lg:col-span-5 bg-[#312e2b] border border-[#81b64c]/60 rounded-xl p-6 shadow-lg flex flex-col justify-between space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-lg bg-[#262421] border border-[#81b64c]/50 flex items-center justify-center text-2xl shrink-0">
                        🔥
                      </div>
                      <h3 className="text-base font-extrabold text-white">
                        Gündəlik Məsələ
                      </h3>
                    </div>

                    <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-amber-950/60 border border-amber-500/40 text-amber-300 font-mono text-xs font-bold">
                      <Flame className="w-3.5 h-3.5 text-amber-400" />
                      <span>{streakState.current_streak} gün</span>
                    </span>
                  </div>

                  {dailyQuestion ? (
                    <div className="bg-[#262421] border border-[#3d3a36] rounded-lg p-3.5 flex items-center justify-between gap-2">
                      <span className="text-sm font-extrabold text-white truncate">
                        {dailyQuestion.title}
                      </span>
                      {(streakState.solvedToday ||
                        getSolvedQuestionsSet(user?.id).has(dailyQuestion.id)) && (
                        <span className="px-2 py-0.5 rounded bg-[#769656]/25 border border-[#81b64c]/60 text-[#95c662] text-[10px] font-bold shrink-0">
                          ✓ Həll edilib
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="bg-[#262421] border border-[#3d3a36] rounded-lg p-3.5 text-xs font-mono text-[#bababa]">
                      Günün məsələsi yüklənir...
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleStartDailyChallenge}
                    disabled={!dailyQuestion || launchingDaily}
                    className="w-full py-3 px-5 rounded-xl font-extrabold text-xs uppercase tracking-wider bg-[#81b64c] hover:bg-[#95c662] border-b-4 border-[#5d8734] active:border-b-0 active:translate-y-[2px] text-white transition-all flex items-center justify-center space-x-2 disabled:opacity-50"
                  >
                    {launchingDaily ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>Açılır...</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4 fill-current" />
                        <span>Gündəlik Məsələni Həll Et</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
              TAB 1B: 🧩 FƏRDİ MƏŞQ (SOLO PRACTICE)
          ================================================================== */}
          {activeTab === 'practice' && (
            <SoloPractice
              user={user}
              streakCount={streakState.current_streak}
              solvedDailyToday={streakState.solvedToday}
            />
          )}

          {/* =================================================================
              TAB 2: 🏆 TOURNAMENT LOBBY & CUSTOM BUILDER
          ================================================================== */}
          {activeTab === 'tournament' && (
            <div className="space-y-6">
              {/* Tournament Top Banner & Quick Join */}
              <div className="bg-[#312e2b] border border-[#3d3a36] rounded-xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-lg bg-[#262421] border border-[#3d3a36] flex items-center justify-center text-2xl shrink-0">
                    🏆
                  </div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="text-xl sm:text-2xl font-extrabold text-white">
                      Turnir Mərkəzi
                    </h2>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-[#769656]/25 text-[#95c662] border border-[#769656]/50">
                      30+ İştirakçı Dəstəyi
                    </span>
                  </div>
                </div>

                {/* Quick Tournament Room Join */}
                <form
                  onSubmit={handleJoinByCode}
                  className="flex items-center space-x-2 bg-[#262421] border border-[#3d3a36] p-1.5 rounded-lg shrink-0"
                >
                  <input
                    type="text"
                    maxLength={6}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="TURNİR KODU"
                    className="w-32 bg-transparent px-3 py-1.5 text-xs font-mono font-extrabold text-[#95c662] uppercase placeholder-[#6d6963] focus:outline-none tracking-widest"
                  />
                  <button
                    type="submit"
                    disabled={joinCode.trim().length !== 6}
                    className="px-4 py-2 rounded-md bg-[#81b64c] hover:bg-[#95c662] text-white font-bold text-xs uppercase tracking-wider disabled:opacity-40 transition-colors"
                  >
                    Qoşul
                  </button>
                </form>
              </div>

              {/* Tournament Builder Panel */}
              <div className="bg-[#312e2b] border border-[#3d3a36] rounded-xl p-5 sm:p-6 shadow-xl">
                <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#3d3a36]">
                  <div className="flex items-center space-x-2.5">
                    <Sparkles className="w-5 h-5 text-[#81b64c]" />
                    <h3 className="text-lg font-extrabold text-white">
                      Xüsusi Turnir Yaradıcısı
                    </h3>
                  </div>

                  <div className="flex items-center space-x-3 text-xs font-mono">
                    <div className="flex items-center space-x-1.5 text-[#bababa]">
                      <Users className="w-4 h-4 text-[#81b64c]" />
                      <span>Maks: 100 Oyunçu</span>
                    </div>
                    <div className="flex items-center space-x-2 bg-[#262421] border border-[#3d3a36] px-3 py-1.5 rounded-lg">
                      <Clock className="w-4 h-4 text-[#81b64c]" />
                      <span className="text-[#bababa]">Müddət (Dəq):</span>
                      <input
                        type="number"
                        min="5"
                        max="180"
                        value={durationMinutes}
                        onChange={(e) => setDurationMinutes(e.target.value)}
                        className="w-14 bg-[#1f1e1b] border border-[#3d3a36] rounded px-1.5 py-0.5 text-center text-white font-bold focus:outline-none focus:border-[#81b64c]"
                      />
                    </div>
                  </div>
                </div>

                {/* Quick Load from Official 30-Question Bank */}
                <div className="mt-4 p-3.5 bg-[#262421] border border-[#3d3a36] rounded-lg flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center space-x-2 text-xs text-[#e5e5e5]">
                    <Zap className="w-4 h-4 text-[#81b64c] shrink-0" />
                    <span>
                      Rəsmi Sual Bankından (30 sual) turnirə hazır sual əlavə et:
                    </span>
                  </div>
                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      onClick={() => handleAddFromQuestionBank(3)}
                      className="px-3 py-1.5 rounded-lg bg-[#312e2b] hover:bg-[#3d3a36] border border-[#3d3a36] text-[#95c662] text-xs font-mono font-bold transition-all"
                    >
                      + 3 Sual (Blitz)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddFromQuestionBank(5)}
                      className="px-3 py-1.5 rounded-lg bg-[#312e2b] hover:bg-[#3d3a36] border border-[#3d3a36] text-white text-xs font-mono font-bold transition-all"
                    >
                      + 5 Sual (Klassik)
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-6">
                  {/* Left 7 Cols: Question Form (Title, Problem Statement, Starter Code, Test Cases) */}
                  <div className="lg:col-span-7 bg-[#262421] border border-[#3d3a36] rounded-xl p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#81b64c] flex items-center space-x-1.5">
                        <FileText className="w-4 h-4" />
                        <span>Yeni Sual Əlavə Et</span>
                      </h4>
                      <span className="text-[11px] font-mono text-[#bababa]">Python 3</span>
                    </div>

                    {/* Title */}
                    <div>
                      <label className="text-[11px] font-mono text-[#bababa] font-semibold">
                        Sualın Başlığı:
                      </label>
                      <input
                        type="text"
                        value={qTitle}
                        onChange={(e) => setQTitle(e.target.value)}
                        placeholder="Məs: Ədədlərin Cəmi və ya Two Sum"
                        className="w-full bg-[#1f1e1b] border border-[#3d3a36] rounded-lg p-2.5 text-xs text-white font-mono mt-1 focus:outline-none focus:border-[#81b64c] transition-colors"
                      />
                    </div>

                    {/* Problem Statement */}
                    <div>
                      <label className="text-[11px] font-mono text-[#bababa] font-semibold">
                        Məsələnin Şərti (Problem Statement):
                      </label>
                      <textarea
                        rows={5}
                        value={qStatement}
                        onChange={(e) => setQStatement(e.target.value)}
                        placeholder="Məsələnin mətnini, qaydalarını və məhdudiyyətlərini qeyd edin..."
                        className="w-full bg-[#1f1e1b] border border-[#3d3a36] rounded-lg p-2.5 text-xs text-[#e5e5e5] mt-1 focus:outline-none focus:border-[#81b64c] font-sans whitespace-pre-wrap resize-y leading-relaxed"
                      />
                    </div>

                    {/* Starter Code */}
                    <div>
                      <label className="text-[11px] font-mono text-[#bababa] font-semibold">
                        Başlanğıc Kodu (Starter Code):
                      </label>
                      <textarea
                        rows={3}
                        value={qBaseCode}
                        onChange={(e) => setQBaseCode(e.target.value)}
                        className="w-full bg-[#1f1e1b] border border-[#3d3a36] rounded-lg p-2.5 text-xs text-[#95c662] font-mono mt-1 focus:outline-none focus:border-[#81b64c]"
                      />
                    </div>

                    {/* Test Cases */}
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label className="text-[11px] font-mono text-[#bababa] font-semibold flex items-center space-x-1.5">
                          <Code2 className="w-3.5 h-3.5 text-[#81b64c]" />
                          <span>Yoxlama Testləri ({qTestCases.length}):</span>
                        </label>
                        <button
                          type="button"
                          onClick={handleAddTestCase}
                          className="text-[11px] font-mono text-[#95c662] hover:text-white flex items-center space-x-1 px-2.5 py-1 rounded bg-[#312e2b] border border-[#3d3a36] hover:border-[#81b64c] transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Test Əlavə Et</span>
                        </button>
                      </div>

                      <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
                        {qTestCases.map((tc, idx) => (
                          <div
                            key={idx}
                            className="bg-[#1f1e1b] border border-[#3d3a36] rounded-lg p-3 space-y-2"
                          >
                            <div className="flex items-center justify-between border-b border-[#3d3a36] pb-1.5">
                              <span className="text-[11px] font-mono text-[#81b64c] font-bold">
                                Test #{idx + 1}
                              </span>
                              {qTestCases.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveTestCase(idx)}
                                  className="text-[#bababa] hover:text-rose-400 p-1 transition-colors rounded"
                                  title="Testi sil"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div>
                                <label className="text-[10px] font-mono text-[#bababa] mb-1 block">
                                  Giriş (Input):
                                </label>
                                <textarea
                                  rows={2}
                                  value={tc.input}
                                  onChange={(e) =>
                                    handleUpdateTestCase(idx, 'input', e.target.value)
                                  }
                                  placeholder={`5\n1 2 3 4 5`}
                                  className="w-full bg-[#262421] border border-[#3d3a36] rounded-lg p-2 text-xs font-mono text-white focus:outline-none focus:border-[#81b64c] whitespace-pre resize-y"
                                />
                              </div>

                              <div>
                                <label className="text-[10px] font-mono text-[#bababa] mb-1 block">
                                  Gözlənilən Çıxış:
                                </label>
                                <textarea
                                  rows={2}
                                  value={tc.expectedOutput}
                                  onChange={(e) =>
                                    handleUpdateTestCase(idx, 'expectedOutput', e.target.value)
                                  }
                                  placeholder="15"
                                  className="w-full bg-[#262421] border border-[#3d3a36] rounded-lg p-2 text-xs font-mono text-[#95c662] focus:outline-none focus:border-[#81b64c] whitespace-pre resize-y"
                                />
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleAddQuestionToTournament}
                      className="w-full py-2.5 rounded-lg font-bold text-xs uppercase tracking-wider bg-[#312e2b] hover:bg-[#3d3a36] border border-[#3d3a36] text-white transition-colors flex items-center justify-center space-x-1.5"
                    >
                      <Plus className="w-4 h-4 text-[#81b64c]" />
                      <span>Sualı Turnir Siyahısına Əlavə Et</span>
                    </button>
                  </div>

                  {/* Right 5 Cols: Added Questions & Launch Button */}
                  <div className="lg:col-span-5 flex flex-col justify-between bg-[#262421] border border-[#3d3a36] rounded-xl p-5">
                    <div>
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#bababa] pb-3 border-b border-[#3d3a36] flex items-center justify-between">
                        <span>Turnir Sualları</span>
                        <span className="text-[#81b64c] font-mono">
                          {tournamentQuestions.length} Sual
                        </span>
                      </h4>

                      {tournamentQuestions.length === 0 ? (
                        <div className="py-12 text-center text-[#bababa] text-xs font-mono leading-relaxed">
                          Hələ sual əlavə edilməyib. Yuxarıdan rəsmi sual bankından sual yükləyin və ya soldakı formdan əlavə edin.
                        </div>
                      ) : (
                        <div className="space-y-2.5 mt-3 max-h-80 overflow-y-auto pr-1">
                          {tournamentQuestions.map((q, idx) => (
                            <div
                              key={idx}
                              className="bg-[#312e2b] border border-[#3d3a36] rounded-lg p-3 flex items-center justify-between"
                            >
                              <div className="min-w-0 pr-2">
                                <span className="text-xs font-bold text-white block truncate">
                                  #{idx + 1}. {q.title}
                                </span>
                                <span className="text-[10px] font-mono text-[#bababa]">
                                  {q.test_cases?.length || 0} Test Nümunəsi
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRemoveQuestionFromTournament(idx)}
                                className="text-[#bababa] hover:text-rose-400 p-1 transition-colors shrink-0"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={handleCreateTournament}
                      disabled={isCreatingTournament || tournamentQuestions.length === 0}
                      className="mt-6 w-full py-3.5 rounded-xl font-extrabold text-xs uppercase tracking-wider bg-[#81b64c] hover:bg-[#95c662] border-b-4 border-[#5d8734] active:border-b-0 active:translate-y-[3px] text-white shadow-lg transition-all flex items-center justify-center space-x-2 disabled:opacity-40"
                    >
                      {isCreatingTournament ? (
                        <>
                          <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                          <span>Turnir Yaradılır...</span>
                        </>
                      ) : (
                        <>
                          <span>Yarışı Yarat ({tournamentQuestions.length} Sual)</span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
              TAB: 🏆 OLIMPIADA
          ================================================================== */}
          {activeTab === 'olympiad' && <OlympiadView />}

          {/* =================================================================
              TAB 3: 🎬 VIDEO DƏRSLƏR
          ================================================================== */}
          {activeTab === 'lessons' && <VideoLessons user={user} />}

          {/* =================================================================
              TAB 4: 📊 CANLI ELO LİDERLİK
          ================================================================== */}
          {activeTab === 'leaderboard' && (
            <LeaderboardView
              user={user}
              userElo={userElo}
              onlineCount={onlineCount}
              onSelectPlayer={(player) => setSelectedProfilePlayer(player)}
            />
          )}
        </main>
      </div>

      {/* Player Profile & Match History Modal */}
      {selectedProfilePlayer && (
        <PlayerProfileModal
          player={selectedProfilePlayer}
          currentUser={user}
          onClose={() => setSelectedProfilePlayer(null)}
        />
      )}
    </div>
  );
}
