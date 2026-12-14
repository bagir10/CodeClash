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
  Copy,
  Check,
  Radio,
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
  const [generatedPrivateCode, setGeneratedPrivateCode] = useState('');
  const [copiedPrivateCode, setCopiedPrivateCode] = useState(false);

  const handleCreate1v1Room = async (navigateImmediately = true) => {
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
        if (navigateImmediately) {
          navigate(`/room/${data.room.room_code}`);
        } else {
          setGeneratedPrivateCode(data.room.room_code);
          try {
            await navigator.clipboard.writeText(data.room.room_code);
          } catch {
            // Clipboard fallback ignored
          }
          setCopiedPrivateCode(true);
          setTimeout(() => setCopiedPrivateCode(false), 2500);
        }
      } else {
        alert(data?.error || '1vs1 otaq yaradıla bilmədi.');
      }
    } catch (err) {
      alert(`Şəbəkə xətası: ${err.message}`);
    } finally {
      setIsCreating1v1(false);
    }
  };

  const handleCopyGeneratedCode = async () => {
    if (!generatedPrivateCode) {
      await handleCreate1v1Room(false);
      return;
    }
    try {
      await navigator.clipboard.writeText(generatedPrivateCode);
    } catch {
      // Clipboard fallback ignored
    }
    setCopiedPrivateCode(true);
    setTimeout(() => setCopiedPrivateCode(false), 2500);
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
    <div className="min-h-screen bg-[#181715] text-white font-sans select-none">
      {/* Persistent Tactical Sidebar (Desktop) & Top/Drawer/Bottom Nav (Mobile) */}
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
      <div className="md:pl-[240px] min-h-screen flex flex-col pb-24 md:pb-8">
        <main className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 md:p-8">
          {/* =================================================================
              TAB 1: ⚔️ 1v1 ONLINE LOBBY (ASYMMETRIC BENTO GRID)
          ================================================================== */}
          {activeTab === 'duel' && (
            <div className="space-y-5">
              {/* Top Greeting Strip */}
              <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3 flex-wrap">
                  <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
                    Xoş gəldin, <span className="text-[#81b64c]">{user.username}</span>
                  </h1>
                </div>

                {/* Live Stats Strip */}
                <div className="flex items-center gap-2.5 shrink-0">
                  <div className="bg-[#2a2825] border border-white/[0.08] rounded-xl px-3.5 py-2 flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#81b64c] animate-pulse" />
                    <span className="text-xs font-mono font-bold text-white">
                      {onlineCount} Onlayn
                    </span>
                  </div>

                  <div className="bg-[#2a2825] border border-white/[0.08] rounded-xl px-3.5 py-2 flex items-center gap-2">
                    <Trophy className="w-4 h-4 text-[#f59e0b]" />
                    <span className="text-xs font-mono font-extrabold text-[#8fc458]">
                      {userElo} Elo
                    </span>
                  </div>

                  <div className="bg-[#2a2825] border border-white/[0.08] rounded-xl px-3.5 py-2 flex items-center gap-1.5">
                    <Flame className="w-4 h-4 text-[#f59e0b]" />
                    <span className="text-xs font-mono font-extrabold text-[#f59e0b]">
                      {streakState.current_streak} gün
                    </span>
                  </div>
                </div>
              </div>

              {/* BENTO ROW 1: Hero Online 1v1 (7 cols) + Friend Duel & Bot Quick Stack (5 cols) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                {/* HERO CARD — ONLINE 1v1 MATCHMAKING */}
                <div className="lg:col-span-7 bg-[#21201d] border border-white/[0.08] rounded-2xl p-6 flex flex-col justify-between shadow-xl relative overflow-hidden">
                  <div
                    className="pointer-events-none absolute -top-24 -right-24 w-64 h-64 rounded-full opacity-10 blur-3xl"
                    style={{ background: 'radial-gradient(circle, #81b64c, transparent 70%)' }}
                  />

                  <div className="relative z-10">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-[#2a2825] border border-white/[0.08] flex items-center justify-center text-[#81b64c] shrink-0">
                          <Globe className="w-5 h-5" />
                        </div>
                        <h2 className="text-lg font-extrabold text-white tracking-tight">
                          Online 1v1
                        </h2>
                      </div>

                      <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#181715] border border-white/[0.08] text-[11px] font-mono">
                        <span className="w-2 h-2 rounded-full bg-[#81b64c] animate-pulse" />
                        <span className="text-white font-bold">{onlineStats.onlineCount} Aktiv</span>
                        <span className="text-white/20">•</span>
                        <span className="text-[#8fc458] font-bold">
                          {onlineStats.waitingBlitz + onlineStats.waitingClassic} Növbədə
                        </span>
                      </div>
                    </div>

                    {/* Matched Transition Flash */}
                    {matchedInfo && (
                      <div className="my-6 p-6 rounded-2xl bg-[#2a2825] border border-[#81b64c]/45 text-center space-y-2 shadow-xl">
                        <span className="inline-block px-3 py-1 rounded-full bg-[#81b64c]/20 text-[#8fc458] text-xs font-mono font-bold">
                          ⚔️ RƏQİB TAPILDI
                        </span>
                        <h3 className="text-xl font-extrabold text-white">
                          {matchedInfo.opponent?.username || 'Rəqib'} ({matchedInfo.opponent?.elo || 1200} Elo)
                        </h3>
                        <p className="text-xs text-[#bababa] font-mono">Arena açılır...</p>
                      </div>
                    )}

                    {/* Searching State: Multi-Ring Radar Animation */}
                    {isSearching && !matchedInfo ? (
                      <div className="my-3 p-6 rounded-2xl bg-[#181715] border border-[#81b64c]/45 text-center space-y-5">
                        <div className="relative w-24 h-24 mx-auto flex items-center justify-center">
                          <span className="absolute inset-0 rounded-full border border-[#81b64c]/40 animate-ping" />
                          <span className="absolute inset-2 rounded-full border border-[#81b64c]/60 animate-pulse" />
                          <div className="w-14 h-14 rounded-full bg-[#2a2825] border-2 border-[#81b64c] flex items-center justify-center relative z-10">
                            <Radio className="w-6 h-6 text-[#81b64c] animate-pulse" />
                          </div>
                        </div>

                        <div className="space-y-1">
                          <div className="text-lg font-extrabold text-white font-mono">
                            Rəqib axtarılır • {formatSearchTimer(searchSeconds)}
                          </div>
                          <div className="text-xs font-mono text-[#bababa]">
                            {matchmakingMode === 'classic'
                              ? '♟️ Klassik · 5 Sual / 25 Dəq'
                              : '⚡ Blitz · 3 Sual / 15 Dəq'}
                          </div>
                        </div>

                        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-[#21201d] border border-white/[0.08] text-xs font-mono">
                          <span className="text-[#8fc458] font-bold">{userElo} Elo</span>
                          <span className="text-white/20">•</span>
                          <span className="text-[#bababa]">
                            {searchSeconds >= 10
                              ? 'Geniş diapazon'
                              : `±200 Elo (${10 - searchSeconds}s)`}
                          </span>
                        </div>

                        <div>
                          <button
                            type="button"
                            onClick={handleCancelMatchmaking}
                            className="px-6 py-2.5 rounded-xl bg-[#2a2825] hover:bg-[#ef4444]/15 border border-white/[0.08] hover:border-[#ef4444]/50 text-white hover:text-rose-200 font-bold text-xs uppercase tracking-wider transition-all inline-flex items-center gap-1.5"
                          >
                            <X className="w-4 h-4 text-[#ef4444]" />
                            <span>Axtarışı Ləğv Et</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      !matchedInfo && (
                        <>
                          {/* Segmented Mode Selector */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-1.5 rounded-2xl bg-[#181715] border border-white/[0.08]">
                            <button
                              type="button"
                              onClick={() => setMatchmakingMode('blitz')}
                              className={`p-3.5 rounded-xl text-left transition-all border ${
                                matchmakingMode === 'blitz'
                                  ? 'bg-[#2a2825] border-[#81b64c]/45 shadow-sm'
                                  : 'bg-transparent border-transparent hover:bg-[#2a2825]/60'
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span className="text-sm font-extrabold text-white">
                                  ⚡ Blitz · 3 Sual / 15 Dəq
                                </span>
                                {matchmakingMode === 'blitz' && (
                                  <span className="w-2 h-2 rounded-full bg-[#81b64c]" />
                                )}
                              </div>
                              <div className="text-[11px] font-mono text-[#bababa] mt-1">
                                {onlineStats.waitingBlitz} növbədə
                              </div>
                            </button>

                            <button
                              type="button"
                              onClick={() => setMatchmakingMode('classic')}
                              className={`p-3.5 rounded-xl text-left transition-all border ${
                                matchmakingMode === 'classic'
                                  ? 'bg-[#2a2825] border-[#81b64c]/45 shadow-sm'
                                  : 'bg-transparent border-transparent hover:bg-[#2a2825]/60'
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span className="text-sm font-extrabold text-white">
                                  ♟️ Klassik · 5 Sual / 25 Dəq
                                </span>
                                {matchmakingMode === 'classic' && (
                                  <span className="w-2 h-2 rounded-full bg-[#81b64c]" />
                                )}
                              </div>
                              <div className="text-[11px] font-mono text-[#bababa] mt-1">
                                {onlineStats.waitingClassic} növbədə
                              </div>
                            </button>
                          </div>

                          {/* Elo & Anti-Repeat Strip */}
                          <div className="mt-4 bg-[#181715] border border-white/[0.08] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                            <span className="text-[#bababa]">
                              Elo: <strong className="text-[#8fc458]">{userElo}</strong> (±200 ilk 10s)
                            </span>
                            <span className="text-[#81b64c] font-bold flex items-center gap-1.5">
                              <ShieldCheck className="w-3.5 h-3.5" />
                              <span>Anti-Təkrar (Son 25 sual) ✓</span>
                            </span>
                          </div>
                        </>
                      )
                    )}

                    {searchError && (
                      <div className="mt-3 p-2.5 rounded-xl bg-[#ef4444]/10 border border-[#ef4444]/40 text-rose-200 text-xs font-mono">
                        {searchError}
                      </div>
                    )}
                  </div>

                  {!isSearching && !matchedInfo && (
                    <button
                      type="button"
                      onClick={handleStartMatchmaking}
                      className="mt-5 w-full py-4 px-6 rounded-xl font-extrabold text-base uppercase tracking-wider bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] active:translate-y-[1px] text-white shadow-lg transition-all flex items-center justify-center gap-2.5"
                    >
                      <Play className="w-5 h-5 fill-current" />
                      <span>▶ PLAY — RƏQİB TAP</span>
                    </button>
                  )}
                </div>

                {/* RIGHT 5 COLS: BENTO STACK — BOTLA DUEL + DOSTLA 1v1 */}
                <div className="lg:col-span-5 flex flex-col gap-5">
                  {/* 🤖 BOTLA DUEL */}
                  <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl p-5 flex flex-col justify-between gap-3.5 shadow-lg">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-[#2a2825] border border-white/[0.08] flex items-center justify-center text-[#81b64c]">
                          <Bot className="w-5 h-5" />
                        </div>
                        <h3 className="text-base font-extrabold text-white">🤖 Botla Duel</h3>
                      </div>
                      <span className="px-2 py-0.5 rounded-md bg-[#181715] border border-white/[0.08] text-[10px] font-mono text-[#bababa]">
                        Elo dəyişmir
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { id: 'easy', label: 'Asan', elo: '800', dot: 'bg-[#81b64c]', text: 'text-[#8fc458]' },
                        { id: 'medium', label: 'Orta', elo: '1250', dot: 'bg-[#f59e0b]', text: 'text-[#f59e0b]' },
                        { id: 'hard', label: 'Çətin', elo: '1700', dot: 'bg-[#ef4444]', text: 'text-rose-400' },
                      ].map((lvl) => (
                        <button
                          key={lvl.id}
                          type="button"
                          onClick={() => setBotDifficulty(lvl.id)}
                          className={`p-2.5 rounded-xl border text-left transition-all ${
                            botDifficulty === lvl.id
                              ? 'bg-[#2a2825] border-[#81b64c]/45'
                              : 'bg-[#181715] border-white/[0.08] hover:bg-[#2a2825]'
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            <span className={`w-2 h-2 rounded-full ${lvl.dot}`} />
                            <span className="text-xs font-extrabold text-white">{lvl.label}</span>
                          </div>
                          <span className={`text-[11px] font-mono font-bold block mt-0.5 ${lvl.text}`}>
                            {lvl.elo}
                          </span>
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="grid grid-cols-2 gap-1.5 bg-[#181715] border border-white/[0.08] p-1 rounded-xl shrink-0">
                        <button
                          type="button"
                          onClick={() => setBotMatchLength('blitz')}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-bold ${
                            botMatchLength === 'blitz'
                              ? 'bg-[#2a2825] text-[#8fc458]'
                              : 'text-[#bababa] hover:text-white'
                          }`}
                        >
                          3 Sual
                        </button>
                        <button
                          type="button"
                          onClick={() => setBotMatchLength('classic')}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-bold ${
                            botMatchLength === 'classic'
                              ? 'bg-[#2a2825] text-[#8fc458]'
                              : 'text-[#bababa] hover:text-white'
                          }`}
                        >
                          5 Sual
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={handleStartBotDuel}
                        disabled={isCreatingBotDuel}
                        className="flex-1 py-2.5 px-4 rounded-xl font-extrabold text-xs uppercase tracking-wider bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] active:translate-y-[1px] text-white transition-all flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        <Bot className="w-4 h-4" />
                        <span>{isCreatingBotDuel ? 'Açılır...' : 'Başla'}</span>
                      </button>
                    </div>
                  </div>

                  {/* 🤝 DOSTLA 1v1 (ÖZƏL OTAQ) */}
                  <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl p-5 flex-1 flex flex-col justify-between gap-3.5 shadow-lg">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-[#2a2825] border border-white/[0.08] flex items-center justify-center text-[#81b64c]">
                          <Users className="w-5 h-5" />
                        </div>
                        <h3 className="text-base font-extrabold text-white">🤝 Dostla 1v1</h3>
                      </div>

                      <div className="flex items-center gap-1 bg-[#181715] border border-white/[0.08] p-0.5 rounded-lg text-[10px] font-mono font-bold">
                        <button
                          type="button"
                          onClick={() => setDuelLength('blitz')}
                          className={`px-2 py-1 rounded-md ${
                            duelLength === 'blitz' ? 'bg-[#2a2825] text-[#8fc458]' : 'text-[#bababa]'
                          }`}
                        >
                          3Q
                        </button>
                        <button
                          type="button"
                          onClick={() => setDuelLength('classic')}
                          className={`px-2 py-1 rounded-md ${
                            duelLength === 'classic' ? 'bg-[#2a2825] text-[#8fc458]' : 'text-[#bababa]'
                          }`}
                        >
                          5Q
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCreate1v1Room(true)}
                        disabled={isCreating1v1}
                        className="flex-1 py-2.5 px-4 rounded-xl font-extrabold text-xs uppercase tracking-wider bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] active:translate-y-[1px] text-white transition-all flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        <Swords className="w-4 h-4" />
                        <span>{isCreating1v1 ? 'Yaradılır...' : 'Otaq Yarat'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleCopyGeneratedCode}
                        disabled={isCreating1v1}
                        className="px-3 py-2.5 rounded-xl bg-[#2a2825] hover:bg-[#33302c] border border-white/[0.08] text-xs font-mono font-bold text-[#8fc458] flex items-center gap-1.5 transition-all shrink-0"
                        title="Otaq kodu yarat və kopyala"
                      >
                        {copiedPrivateCode ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#81b64c]" />
                            <span>✓ Kopyalandı</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>{generatedPrivateCode || 'Kodu Kopyala'}</span>
                          </>
                        )}
                      </button>
                    </div>

                    {generatedPrivateCode && (
                      <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-[#181715] border border-[#81b64c]/45 text-xs font-mono">
                        <span className="text-[#bababa]">
                          Kod: <strong className="text-[#8fc458]">{generatedPrivateCode}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => navigate(`/room/${generatedPrivateCode}`)}
                          className="text-[#81b64c] hover:text-[#8fc458] font-bold"
                        >
                          Otağa Gir →
                        </button>
                      </div>
                    )}

                    <form onSubmit={handleJoinByCode} className="flex items-center gap-2">
                      <div className="relative flex-1 flex items-center">
                        <KeyRound className="w-3.5 h-3.5 text-[#bababa] absolute left-3 pointer-events-none" />
                        <input
                          type="text"
                          maxLength={6}
                          value={joinCode}
                          onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                          placeholder="OTAQ KODU"
                          className="w-full bg-[#181715] border border-white/[0.08] rounded-xl pl-8 pr-3 py-2.5 text-center text-xs tracking-[0.2em] font-mono font-extrabold text-[#8fc458] uppercase placeholder-[#6d6963] focus:outline-none focus:border-[#81b64c]"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={joinCode.trim().length !== 6}
                        className="px-4 py-2.5 rounded-xl font-extrabold text-xs uppercase bg-[#2a2825] hover:bg-[#33302c] border border-white/[0.08] hover:border-[#81b64c]/45 text-white transition-all disabled:opacity-40"
                      >
                        Qoşul
                      </button>
                    </form>
                  </div>
                </div>
              </div>

              {/* BENTO ROW 2: 🔥 GÜNDƏLİK MƏSƏLƏ (7 cols) + QUICK PORTAL TILES (5 cols) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                {/* 🔥 GÜNDƏLİK MƏSƏLƏ */}
                <div className="lg:col-span-7 bg-[#21201d] border border-[#81b64c]/45 rounded-2xl p-5 sm:p-6 shadow-lg flex flex-col justify-between gap-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-[#2a2825] border border-[#81b64c]/45 flex items-center justify-center text-xl">
                        🔥
                      </div>
                      <h3 className="text-base font-extrabold text-white">Gündəlik Məsələ</h3>
                    </div>

                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#f59e0b]/15 border border-[#f59e0b]/35 text-[#f59e0b] font-mono text-xs font-bold">
                      <Flame className="w-3.5 h-3.5" />
                      <span>{streakState.current_streak} gün</span>
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="flex-1 bg-[#181715] border border-white/[0.08] rounded-xl px-4 py-3 flex items-center justify-between gap-2 min-w-0">
                      <span className="text-sm font-extrabold text-white truncate">
                        {dailyQuestion ? dailyQuestion.title : 'Günün məsələsi yüklənir...'}
                      </span>
                      {dailyQuestion &&
                        (streakState.solvedToday ||
                          getSolvedQuestionsSet(user?.id).has(dailyQuestion.id)) && (
                          <span className="px-2 py-0.5 rounded bg-[#81b64c]/20 border border-[#81b64c]/45 text-[#8fc458] text-[10px] font-bold shrink-0">
                            ✓ Həll edilib
                          </span>
                        )}
                    </div>

                    <button
                      type="button"
                      onClick={handleStartDailyChallenge}
                      disabled={!dailyQuestion || launchingDaily}
                      className="px-6 py-3 rounded-xl font-extrabold text-xs uppercase tracking-wider bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] active:translate-y-[1px] text-white transition-all flex items-center justify-center gap-2 shrink-0 disabled:opacity-50"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>{launchingDaily ? 'Açılır...' : 'Həll Et'}</span>
                    </button>
                  </div>
                </div>

                {/* QUICK PORTAL BENTO GRID */}
                <div className="lg:col-span-5 grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => handleSelectTab('practice')}
                    className="p-4 rounded-2xl bg-[#2a2825] hover:bg-[#33302c] border border-white/[0.08] hover:border-[#81b64c]/45 flex flex-col justify-between text-left transition-all group"
                  >
                    <Puzzle className="w-5 h-5 text-[#81b64c]" />
                    <div className="mt-4 flex items-center justify-between">
                      <span className="text-xs font-extrabold text-white">Fərdi Məşq</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#bababa] group-hover:text-[#81b64c]" />
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectTab('olympiad')}
                    className="p-4 rounded-2xl bg-[#2a2825] hover:bg-[#33302c] border border-white/[0.08] hover:border-[#f59e0b]/45 flex flex-col justify-between text-left transition-all group"
                  >
                    <Trophy className="w-5 h-5 text-[#f59e0b]" />
                    <div className="mt-4 flex items-center justify-between">
                      <span className="text-xs font-extrabold text-white">Olimpiada</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#bababa] group-hover:text-[#f59e0b]" />
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectTab('lessons')}
                    className="p-4 rounded-2xl bg-[#2a2825] hover:bg-[#33302c] border border-white/[0.08] hover:border-[#38bdf8]/45 flex flex-col justify-between text-left transition-all group"
                  >
                    <PlayCircle className="w-5 h-5 text-[#38bdf8]" />
                    <div className="mt-4 flex items-center justify-between">
                      <span className="text-xs font-extrabold text-white">Video Dərslər</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#bababa] group-hover:text-[#38bdf8]" />
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectTab('tournament')}
                    className="p-4 rounded-2xl bg-[#2a2825] hover:bg-[#33302c] border border-white/[0.08] hover:border-[#81b64c]/45 flex flex-col justify-between text-left transition-all group"
                  >
                    <BarChart3 className="w-5 h-5 text-[#8fc458]" />
                    <div className="mt-4 flex items-center justify-between">
                      <span className="text-xs font-extrabold text-white">Turnir</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#bababa] group-hover:text-[#81b64c]" />
                    </div>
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
              <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-xl bg-[#2a2825] border border-white/[0.08] flex items-center justify-center text-2xl shrink-0">
                    🏟️
                  </div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="text-xl sm:text-2xl font-extrabold text-white">
                      Turnir Mərkəzi
                    </h2>
                    <span className="px-2.5 py-0.5 rounded-md text-[10px] font-bold uppercase bg-[#81b64c]/15 text-[#8fc458] border border-[#81b64c]/40">
                      30+ İştirakçı Dəstəyi
                    </span>
                  </div>
                </div>

                {/* Quick Tournament Room Join */}
                <form
                  onSubmit={handleJoinByCode}
                  className="flex items-center space-x-2 bg-[#181715] border border-white/[0.08] p-1.5 rounded-xl shrink-0"
                >
                  <input
                    type="text"
                    maxLength={6}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="TURNİR KODU"
                    className="w-32 bg-transparent px-3 py-1.5 text-xs font-mono font-extrabold text-[#8fc458] uppercase placeholder-[#6d6963] focus:outline-none tracking-widest"
                  />
                  <button
                    type="submit"
                    disabled={joinCode.trim().length !== 6}
                    className="px-4 py-2 rounded-lg bg-[#81b64c] hover:bg-[#8fc458] border-b-2 border-[#5d8734] text-white font-bold text-xs uppercase tracking-wider disabled:opacity-40 transition-colors"
                  >
                    Qoşul
                  </button>
                </form>
              </div>

              {/* Tournament Builder Panel */}
              <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl p-5 sm:p-6 shadow-xl">
                <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/[0.08]">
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
                    <div className="flex items-center space-x-2 bg-[#181715] border border-white/[0.08] px-3 py-1.5 rounded-xl">
                      <Clock className="w-4 h-4 text-[#81b64c]" />
                      <span className="text-[#bababa]">Müddət (Dəq):</span>
                      <input
                        type="number"
                        min="5"
                        max="180"
                        value={durationMinutes}
                        onChange={(e) => setDurationMinutes(e.target.value)}
                        className="w-14 bg-[#2a2825] border border-white/[0.08] rounded px-1.5 py-0.5 text-center text-white font-bold focus:outline-none focus:border-[#81b64c]"
                      />
                    </div>
                  </div>
                </div>

                {/* Quick Load from Official 30-Question Bank */}
                <div className="mt-4 p-3.5 bg-[#181715] border border-white/[0.08] rounded-xl flex flex-wrap items-center justify-between gap-3">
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
                      className="px-3 py-1.5 rounded-lg bg-[#2a2825] hover:bg-[#33302c] border border-white/[0.08] text-[#8fc458] text-xs font-mono font-bold transition-all"
                    >
                      + 3 Sual (Blitz)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddFromQuestionBank(5)}
                      className="px-3 py-1.5 rounded-lg bg-[#2a2825] hover:bg-[#33302c] border border-white/[0.08] text-white text-xs font-mono font-bold transition-all"
                    >
                      + 5 Sual (Klassik)
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-6">
                  {/* Left 7 Cols */}
                  <div className="lg:col-span-7 bg-[#181715] border border-white/[0.08] rounded-2xl p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#81b64c] flex items-center space-x-1.5">
                        <FileText className="w-4 h-4" />
                        <span>Yeni Sual Əlavə Et</span>
                      </h4>
                      <span className="text-[11px] font-mono text-[#bababa]">Python 3</span>
                    </div>

                    <div>
                      <label className="text-[11px] font-mono text-[#bababa] font-semibold">
                        Sualın Başlığı:
                      </label>
                      <input
                        type="text"
                        value={qTitle}
                        onChange={(e) => setQTitle(e.target.value)}
                        placeholder="Məs: Ədədlərin Cəmi və ya Two Sum"
                        className="w-full bg-[#21201d] border border-white/[0.08] rounded-xl p-2.5 text-xs text-white font-mono mt-1 focus:outline-none focus:border-[#81b64c] transition-colors"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-mono text-[#bababa] font-semibold">
                        Məsələnin Şərti (Problem Statement):
                      </label>
                      <textarea
                        rows={5}
                        value={qStatement}
                        onChange={(e) => setQStatement(e.target.value)}
                        placeholder="Məsələnin mətnini, qaydalarını və məhdudiyyətlərini qeyd edin..."
                        className="w-full bg-[#21201d] border border-white/[0.08] rounded-xl p-2.5 text-xs text-[#e5e5e5] mt-1 focus:outline-none focus:border-[#81b64c] font-sans whitespace-pre-wrap resize-y leading-relaxed"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-mono text-[#bababa] font-semibold">
                        Başlanğıc Kodu (Starter Code):
                      </label>
                      <textarea
                        rows={3}
                        value={qBaseCode}
                        onChange={(e) => setQBaseCode(e.target.value)}
                        className="w-full bg-[#21201d] border border-white/[0.08] rounded-xl p-2.5 text-xs text-[#8fc458] font-mono mt-1 focus:outline-none focus:border-[#81b64c]"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label className="text-[11px] font-mono text-[#bababa] font-semibold flex items-center space-x-1.5">
                          <Code2 className="w-3.5 h-3.5 text-[#81b64c]" />
                          <span>Yoxlama Testləri ({qTestCases.length}):</span>
                        </label>
                        <button
                          type="button"
                          onClick={handleAddTestCase}
                          className="text-[11px] font-mono text-[#8fc458] hover:text-white flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-[#2a2825] border border-white/[0.08] hover:border-[#81b64c]/45 transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Test Əlavə Et</span>
                        </button>
                      </div>

                      <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
                        {qTestCases.map((tc, idx) => (
                          <div
                            key={idx}
                            className="bg-[#21201d] border border-white/[0.08] rounded-xl p-3 space-y-2"
                          >
                            <div className="flex items-center justify-between border-b border-white/[0.08] pb-1.5">
                              <span className="text-[11px] font-mono text-[#81b64c] font-bold">
                                Test #{idx + 1}
                              </span>
                              {qTestCases.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveTestCase(idx)}
                                  className="text-[#bababa] hover:text-[#ef4444] p-1 transition-colors rounded"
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
                                  className="w-full bg-[#181715] border border-white/[0.08] rounded-lg p-2 text-xs font-mono text-white focus:outline-none focus:border-[#81b64c] whitespace-pre resize-y"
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
                                  className="w-full bg-[#181715] border border-white/[0.08] rounded-lg p-2 text-xs font-mono text-[#8fc458] focus:outline-none focus:border-[#81b64c] whitespace-pre resize-y"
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
                      className="w-full py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider bg-[#2a2825] hover:bg-[#33302c] border border-white/[0.08] text-white transition-colors flex items-center justify-center space-x-1.5"
                    >
                      <Plus className="w-4 h-4 text-[#81b64c]" />
                      <span>Sualı Turnir Siyahısına Əlavə Et</span>
                    </button>
                  </div>

                  {/* Right 5 Cols */}
                  <div className="lg:col-span-5 flex flex-col justify-between bg-[#181715] border border-white/[0.08] rounded-2xl p-5">
                    <div>
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#bababa] pb-3 border-b border-white/[0.08] flex items-center justify-between">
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
                              className="bg-[#2a2825] border border-white/[0.08] rounded-xl p-3 flex items-center justify-between"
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
                                className="text-[#bababa] hover:text-[#ef4444] p-1 transition-colors shrink-0"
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
                      className="mt-6 w-full py-3.5 rounded-xl font-extrabold text-xs uppercase tracking-wider bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] active:translate-y-[1px] text-white shadow-lg transition-all flex items-center justify-center space-x-2 disabled:opacity-40"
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
