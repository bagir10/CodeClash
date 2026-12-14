import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import Editor from '@monaco-editor/react';
import { io } from 'socket.io-client';
import {
  Swords,
  Users,
  Clock,
  Trophy,
  Copy,
  Check,
  Play,
  Send,
  AlertTriangle,
  Code2,
  Terminal as TerminalIcon,
  CheckCircle2,
  XCircle,
  ArrowLeft,
  Medal,
  Ban,
  ShieldAlert,
  Volume2,
  VolumeX,
  RotateCcw,
  Zap,
  Eye,
  ChevronDown,
  ChevronUp,
  MessageSquare,
} from 'lucide-react';
import soundManager from '../utils/soundManager';
import {
  markQuestionSolved,
  recordDailyChallengeSolved,
  saveLocalMatchHistory,
} from '../utils/dailyChallenge';
import MobileCodeEditor from './MobileCodeEditor';

const QUICK_REACTIONS = [
  'Əla oyun idi!',
  'Təkrar duel?',
  'Çox sürətli həll!',
  'Uğurlar!',
];

const BOT_REACTION_REPLIES = {
  'Əla oyun idi!': 'Təşəkkürlər! Çox maraqlı kod dueli idi! 🤖',
  'Təkrar duel?': 'Mən həmişə hazıram! Lobbidən yeni duel başlat! ⚡',
  'Çox sürətli həll!': 'Sənin alqoritmik sürətin də əla idi! 👏',
  'Uğurlar!': 'Sənə də kodlaşdırmada uğurlar! 🔥',
};

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/+$/, '');

export default function Arena({
  roomId: propRoomCode,
  serverUrl = API_URL,
}) {
  const { roomId: urlRoomCode } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const autoStartPractice = Boolean(location.state?.autoStartPractice);
  const isDailyChallenge = Boolean(location.state?.isDailyChallenge);
  const dailyQuestionId = location.state?.dailyQuestionId || null;
  const dailyQuestionTitle = location.state?.dailyQuestionTitle || null;
  const roomCode = (urlRoomCode || propRoomCode || '').toUpperCase().trim();

  // ---------------------------------------------------------------------------
  // 1. USER IDENTITY (sessionStorage & localStorage: 'codeclash_user')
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
    const fallback = {
      id: crypto.randomUUID(),
      username: `Oyunçu_${Math.floor(1000 + Math.random() * 9000)}`,
    };
    sessionStorage.setItem('codeclash_user', JSON.stringify(fallback));
    localStorage.setItem('codeclash_user', JSON.stringify(fallback));
    return fallback;
  });

  // ---------------------------------------------------------------------------
  // 2. ROOM & QUESTIONS STATE
  // ---------------------------------------------------------------------------
  const [room, setRoom] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [activeQuestionIndex, setActiveQuestionIndex] = useState(0);

  // Map of code per question: { [questionId]: "source_code" }
  const [codeMap, setCodeMap] = useState({});

  // Room lifecycle status: 'loading' | 'waiting' | 'active' | 'finished' | 'error'
  const [status, setStatus] = useState('loading');
  const [remainingSeconds, setRemainingSeconds] = useState(900);
  const [, setDurationSeconds] = useState(900);

  // Participants & Leaderboard
  const [participants, setParticipants] = useState([]);
  const [userSolvedIds, setUserSolvedIds] = useState([]);
  const [copiedCode, setCopiedCode] = useState(false);

  // Opponent Live Tracking
  const [opponentStatus, setOpponentStatus] = useState({}); // { [userId]: { statusText, activeQuestionIndex } }
  const [opponentProgress, setOpponentProgress] = useState({}); // { [userId]: { solvedCount, totalQuestions } }

  // Sound Mute State
  const [isMuted, setIsMuted] = useState(() => soundManager.isMuted());

  // ---------------------------------------------------------------------------
  // 3. RESPONSIVE MOBILE VIEW STATES (< 768px)
  // ---------------------------------------------------------------------------
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth < 768;
    }
    return false;
  });

  const [mobileTab, setMobileTab] = useState('question'); // 'question' | 'code' | 'terminal'
  const [showMobileLeaderboard, setShowMobileLeaderboard] = useState(false);

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // ---------------------------------------------------------------------------
  // 4. ANTI-CHEAT & DISQUALIFICATION STATE & REFS
  // ---------------------------------------------------------------------------
  const [warningCount, setWarningCount] = useState(0);
  const [showWarningModal, setShowWarningModal] = useState(null); // { count: number }
  const [isDisqualified, setIsDisqualified] = useState(false);
  const [kickedNotification, setKickedNotification] = useState(null);

  // Anti-cheat refs to prevent rapid double-counting & stale closures
  const warningCountRef = useRef(0);
  const lastViolationTimeRef = useRef(0);
  const isDisqualifiedRef = useRef(false);

  // Execution Output Console & 2-Tab View
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [outputConsole, setOutputConsole] = useState(null);
  const [consoleTab, setConsoleTab] = useState('testcases'); // 'testcases' | 'raw'
  const [selectedTestCaseIndex, setSelectedTestCaseIndex] = useState(0);

  // Monaco Editor Ref
  const editorRef = useRef(null);

  // Post-Match Review Tabs & Quick Reactions State
  const [finalResults, setFinalResults] = useState(null);
  const [postMatchTab, setPostMatchTab] = useState('scoreboard'); // 'scoreboard' | 'inspect'
  const [inspectQuestionIndex, setInspectQuestionIndex] = useState(0);
  const [incomingReaction, setIncomingReaction] = useState(null); // { senderName, message, timestamp }
  const [sentReactionMsg, setSentReactionMsg] = useState(null);
  const [reactionCooldown, setReactionCooldown] = useState(false);
  const [dailyCompletedToast, setDailyCompletedToast] = useState(null);

  // Socket & Room Mode Refs
  const socketRef = useRef(null);
  const roomModeRef = useRef(null);
  useEffect(() => {
    roomModeRef.current = room?.mode || null;
  }, [room?.mode]);

  // ---------------------------------------------------------------------------
  // 5. SOUND TOGGLE HANDLER
  // ---------------------------------------------------------------------------
  const handleToggleMute = () => {
    const nextMuted = soundManager.toggleMute();
    setIsMuted(nextMuted);
  };

  // ---------------------------------------------------------------------------
  // 6. INITIAL ROOM FETCH
  // ---------------------------------------------------------------------------
  useEffect(() => {
    async function fetchRoom() {
      if (!roomCode) {
        setStatus('error');
        return;
      }

      try {
        const res = await fetch(`${serverUrl}/api/rooms/${roomCode}`);
        const data = await res.json();

        if (data?.success && data.room) {
          const r = data.room;
          setRoom(r);
          setStatus(r.status || 'waiting');
          setDurationSeconds(r.duration_seconds || 900);
          setRemainingSeconds(r.remainingSeconds || r.duration_seconds || 900);

          if (Array.isArray(r.questions) && r.questions.length > 0) {
            setQuestions(r.questions);
            const initialMap = {};
            r.questions.forEach((q) => {
              initialMap[q.id] = q.starter_code || q.base_code || 'def solution():\n    pass\n';
            });
            setCodeMap(initialMap);
          }

          if (Array.isArray(r.participants)) {
            setParticipants(r.participants);
          }

          if (r.status === 'finished') {
            setFinalResults({
              leaderboard: r.leaderboard || r.participants,
              winner: r.winner,
              eloDeltas: r.eloDeltas,
              codeSubmissions: r.codeSubmissions,
            });
          }
        } else {
          setStatus('error');
        }
      } catch (err) {
        console.error('Error fetching room:', err);
        setStatus('error');
      }
    }

    fetchRoom();
  }, [roomCode, serverUrl]);

  // ---------------------------------------------------------------------------
  // 7. SOCKET.IO INTEGRATION & REALTIME EVENTS
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (!roomCode) return;

    const socket = io(serverUrl, {
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 5,
    });

    socketRef.current = socket;

    socket.on('connect', () => {
      socket.emit(
        'join_room',
        {
          roomCode,
          userId: user.id,
          username: user.username,
        },
        (ack) => {
          if (ack?.success) {
            setStatus(ack.status);
            setDurationSeconds(ack.durationSeconds || 900);
            setRemainingSeconds(ack.remainingSeconds || ack.durationSeconds || 900);
            if (Array.isArray(ack.questions) && ack.questions.length > 0) {
              setQuestions(ack.questions);
              setCodeMap((prev) => {
                const updated = { ...prev };
                ack.questions.forEach((q) => {
                  const savedCode = ack.myParticipant?.submittedCodes?.[q.id];
                  if (savedCode) {
                    updated[q.id] = savedCode;
                  } else if (!updated[q.id]) {
                    updated[q.id] = q.starter_code || q.base_code || 'def solution():\n    pass\n';
                  }
                });
                return updated;
              });
            }
            if (Array.isArray(ack.participants)) {
              setParticipants(ack.participants);
            }
            // Restore user's solved state and disqualification flag on reconnect
            if (Array.isArray(ack.myParticipant?.solvedQuestionIds)) {
              setUserSolvedIds(ack.myParticipant.solvedQuestionIds);
            }
            if (ack.myParticipant?.disqualified) {
              setIsDisqualified(true);
              isDisqualifiedRef.current = true;
            }
            // If launched straight from Video Lessons ("Bu Mövzuda Kod Yaz"), auto-start practice match
            if (autoStartPractice && ack.status === 'waiting') {
              socket.emit('start_match', { roomCode });
            }
          } else {
            alert(ack?.error || 'Otağa qoşularkən xəta baş verdi.');
            navigate('/');
          }
        }
      );
    });

    socket.on('roster_update', (roster) => {
      if (Array.isArray(roster)) {
        setParticipants(roster);
      }
    });

    socket.on('match_started', (data) => {
      setStatus('active');
      if (Array.isArray(data.questions)) {
        setQuestions(data.questions);
        setCodeMap((prev) => {
          const updated = { ...prev };
          data.questions.forEach((q) => {
            if (!updated[q.id]) {
              updated[q.id] = q.starter_code || q.base_code || 'def solution():\n    pass\n';
            }
          });
          return updated;
        });
      }
      if (data.durationSeconds) {
        setDurationSeconds(data.durationSeconds);
        setRemainingSeconds(data.durationSeconds);
      }
      if (Array.isArray(data.participants)) {
        setParticipants(data.participants);
      }
    });

    socket.on('timer_tick', (data) => {
      setRemainingSeconds(data.remainingSeconds);
      if (data.durationSeconds) setDurationSeconds(data.durationSeconds);

      // Web Audio 30s Countdown Warning
      if (data.remainingSeconds <= 30 && data.remainingSeconds > 0) {
        soundManager.playCountdownWarning();
      }
    });

    socket.on('scoreboard_update', (leaderboard) => {
      if (Array.isArray(leaderboard)) {
        setParticipants(leaderboard);
        const me = leaderboard.find((p) => p.userId === user.id);
        if (me && Array.isArray(me.solvedQuestionIds)) {
          setUserSolvedIds(me.solvedQuestionIds);
        }
      }
    });

    // Realtime Opponent Editor Activity
    socket.on('opponent_status', ({ userId: oppId, statusText, activeQuestionIndex: oppIdx }) => {
      if (oppId !== user.id) {
        setOpponentStatus((prev) => ({
          ...prev,
          [oppId]: { statusText, activeQuestionIndex: oppIdx, timestamp: Date.now() },
        }));
      }
    });

    // Realtime Opponent Solved Count Progress
    socket.on('opponent_progress', (data) => {
      if (data.userId !== user.id) {
        setOpponentProgress((prev) => ({
          ...prev,
          [data.userId]: data,
        }));
      }
    });

    // Received when any player gets kicked / disqualified
    socket.on('player_kicked', ({ userId: kickedUserId, username: kickedUsername }) => {
      if (kickedUserId !== user.id) {
        setKickedNotification(`⚠️ ${kickedUsername} qaydaları pozduğu üçün oyundan kənarlaşdırıldı!`);
        setTimeout(() => {
          setKickedNotification((prev) => (prev?.includes(kickedUsername) ? null : prev));
        }, 5000);
      }
    });

    socket.on('match_ended', (data) => {
      setStatus('finished');
      setFinalResults(data);

      // Persist updated Elo rating locally for Lobby/Sidebar badge
      const myElo = data?.eloDeltas?.[user.id]?.newElo;
      if (typeof myElo === 'number') {
        try {
          localStorage.setItem(`codeclash_elo_${user.id}`, String(myElo));
        } catch {
          // Ignore storage error
        }
      }

      // Save match summary locally for Player Profile Modal (1v1 or Bot Duel)
      const resolvedMode = data?.mode || roomModeRef.current || '1v1';
      if (resolvedMode === '1v1' || resolvedMode === 'bot') {
        const opp = (data?.participants || []).find((p) => p.userId !== user.id);
        const won = Boolean(data?.winner && data.winner.userId === user.id);
        saveLocalMatchHistory(user.id, {
          id: `${roomCode}-${Date.now()}`,
          opponentName: opp?.username || 'Rəqib',
          opponentElo: opp?.elo || 1200,
          result: won ? 'win' : 'loss',
          eloDelta: data?.eloDeltas?.[user.id]?.delta || 0,
          eloAfter: typeof myElo === 'number' ? myElo : 1200,
          mode: resolvedMode,
          playedAt: new Date().toISOString(),
        });
      }

      // Play Victory or Defeat Sound
      const isWinner = data.winner && data.winner.userId === user.id;
      if (isWinner) {
        soundManager.playVictory();
      } else {
        soundManager.playDefeat();
      }
    });

    // Post-match quick reactions listener
    socket.on('post_match_reaction', (reaction) => {
      if (reaction && reaction.userId !== user.id) {
        setIncomingReaction(reaction);
        soundManager.playReactionPop();
      }
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [roomCode, serverUrl, user.id, user.username, autoStartPractice, navigate]);

  const isSoloPractice =
    Boolean(location.state?.isSoloPractice) || room?.mode === 'practice';
  const isBotDuel =
    Boolean(location.state?.isBotDuel) || room?.mode === 'bot';

  // ---------------------------------------------------------------------------
  // 8. RELIABLE ANTI-CHEAT VIOLATION HANDLER (1200ms COOLDOWN & 3-STRIKE KICK)
  // ---------------------------------------------------------------------------
  const handleViolation = useCallback(
    (reason = 'WINDOW_BLUR_OR_ALT_TAB') => {
      // Activate anti-cheat listeners ONLY in competitive matches (not Solo Practice)
      if (status !== 'active' || isDisqualifiedRef.current || isSoloPractice) return;

      const now = Date.now();
      // 1200ms timestamp cooldown: a single Alt+Tab press will only count as 1 warning
      if (now - lastViolationTimeRef.current < 1200) {
        return;
      }
      lastViolationTimeRef.current = now;

      const nextCount = warningCountRef.current + 1;
      warningCountRef.current = nextCount;
      setWarningCount(nextCount);

      if (nextCount < 3) {
        // Warning 1 & 2: Emit cheat_detected & show prominent red warning overlay
        socketRef.current?.emit('cheat_detected', {
          roomCode,
          userId: user.id,
          username: user.username,
          count: nextCount,
          violationType: reason,
        });

        setShowWarningModal({ count: nextCount });
      } else {
        // Warning 3 (nextCount >= 3): Disqualification!
        isDisqualifiedRef.current = true;
        setIsDisqualified(true);
        setShowWarningModal(null);

        // Immediately emit player_disqualified
        socketRef.current?.emit('player_disqualified', {
          roomCode,
          userId: user.id,
          username: user.username,
        });

        // After 2.5 seconds, redirect the kicked user back to / (Lobby)
        setTimeout(() => {
          navigate('/');
        }, 2500);
      }
    },
    [status, roomCode, user, navigate]
  );

  // Attach BOTH window blur & document visibilitychange ONLY when match is active & not Solo Practice
  useEffect(() => {
    if (status !== 'active' || isDisqualified || isSoloPractice) return;

    const onBlur = () => {
      handleViolation('WINDOW_BLUR_OR_ALT_TAB');
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        handleViolation('TAB_SWITCH_OR_MINIMIZE');
      }
    };

    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [status, isDisqualified, handleViolation]);

  // ---------------------------------------------------------------------------
  // 9. CODE SUBMISSION & RESET HANDLERS
  // ---------------------------------------------------------------------------
  const handleCopyCode = () => {
    navigator.clipboard.writeText(roomCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleStartTournamentMatch = () => {
    socketRef.current?.emit('start_match', { roomCode }, (ack) => {
      if (!ack?.success) {
        alert(ack?.error || 'Yarış başladılarkən xəta baş verdi.');
      }
    });
  };

  const currentQuestion = questions[activeQuestionIndex] || null;
  const currentCode =
    (currentQuestion && codeMap[currentQuestion.id]) ||
    currentQuestion?.starter_code ||
    currentQuestion?.base_code ||
    'def solution():\n    pass\n';

  const handleEditorChange = (newVal) => {
    if (currentQuestion?.id) {
      setCodeMap((prev) => ({ ...prev, [currentQuestion.id]: newVal || '' }));

      // Send subtle editor status update to opponent
      if (socketRef.current && status === 'active') {
        socketRef.current.emit('update_editor_status', {
          roomCode,
          userId: user.id,
          statusText: `Sual ${activeQuestionIndex + 1} kodlayır`,
          activeQuestionIndex,
        });
      }
    }
  };

  // Reset Code button handler: restores question's default starter code
  const handleResetCode = () => {
    if (!currentQuestion?.id) return;
    const starter =
      currentQuestion.starter_code ||
      currentQuestion.base_code ||
      'def solution():\n    pass\n';

    setCodeMap((prev) => ({
      ...prev,
      [currentQuestion.id]: starter,
    }));
  };

  const handleSubmitCode = useCallback(() => {
    if (status !== 'active' || !currentQuestion || isDisqualified || isSubmitting) return;

    // Automatically switch to Terminal tab on mobile so test execution is seen immediately!
    if (isMobile) {
      setMobileTab('terminal');
    }

    setIsSubmitting(true);
    setOutputConsole(null);
    setSelectedTestCaseIndex(0);

    socketRef.current?.emit(
      'submit_code',
      {
        roomCode,
        questionId: currentQuestion.id,
        code: currentCode,
        userId: user.id,
      },
      (ack) => {
        setIsSubmitting(false);
        if (ack) {
          setOutputConsole(ack);

          if (ack.isCorrect) {
            // Full solve fanfare
            soundManager.playQuestionSolved();
            if (!userSolvedIds.includes(currentQuestion.id)) {
              setUserSolvedIds((prev) => [...prev, currentQuestion.id]);
            }

            // Persist solved question for Fərdi Məşq & update Daily Challenge streak if applicable
            markQuestionSolved(user.id, currentQuestion);
            const matchesDaily =
              isDailyChallenge ||
              (dailyQuestionId && currentQuestion.id === dailyQuestionId) ||
              (dailyQuestionTitle && currentQuestion.title === dailyQuestionTitle);
            if (matchesDaily) {
              recordDailyChallengeSolved(user.id).then((resStreak) => {
                setDailyCompletedToast(`🔥 Gündəlik məsələ tamamlandı! Streak: ${resStreak.current_streak} gün`);
              });
            }
          } else if ((ack.totalPassedTests || 0) > 0) {
            // Partial test passed chime
            soundManager.playTestPassed();
          }
        }
      }
    );
  }, [status, currentQuestion, isDisqualified, isSubmitting, roomCode, currentCode, user.id, userSolvedIds, isMobile, isDailyChallenge, dailyQuestionId, dailyQuestionTitle]);

  const handleSendQuickReaction = (message) => {
    if (!message || reactionCooldown) return;
    setReactionCooldown(true);
    setSentReactionMsg(message);
    soundManager.playReactionPop();

    setTimeout(() => {
      setReactionCooldown(false);
    }, 2000);

    if (isBotDuel) {
      const botName = opponentParticipant?.username || 'Bot';
      const reply = BOT_REACTION_REPLIES[message] || 'Əla oyun idi! 🤖';
      setTimeout(() => {
        setIncomingReaction({
          senderName: botName,
          message: reply,
          timestamp: new Date().toISOString(),
        });
        soundManager.playReactionPop();
      }, 500);
      return;
    }

    socketRef.current?.emit('post_match_reaction', {
      roomId: roomCode,
      message,
      senderName: user.username,
      userId: user.id,
    });
  };

  // Keep ref up to date for Monaco keyboard shortcuts
  const submitRef = useRef(handleSubmitCode);
  submitRef.current = handleSubmitCode;

  // Monaco Editor Mounting & Shortcut bindings (Ctrl+Enter / Ctrl+Shift+Enter)
  const handleEditorDidMount = (editor, monaco) => {
    editorRef.current = editor;

    // Ctrl + Enter (Run & Test)
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      submitRef.current();
    });

    // Ctrl + Shift + Enter (Submit Solution)
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.Enter, () => {
      submitRef.current();
    });
  };

  // Global keydown fallback for Ctrl+Enter / Cmd+Enter on desktop
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        submitRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const formatTimer = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  /**
   * Cleans problem statement: normalizes \r\n to \n and removes stray markdown headers
   */
  const formatProblemStatement = (raw) => {
    if (!raw) return '';
    return String(raw)
      .replace(/\r\n/g, '\n')
      .replace(/^###\s+/gm, '')
      .trim();
  };

  // Identify opponent in 1v1 mode
  const opponentParticipant = participants.find((p) => p.userId !== user.id) || null;
  const oppProg = opponentParticipant
    ? opponentProgress[opponentParticipant.userId]
    : null;
  const oppStat = opponentParticipant
    ? opponentStatus[opponentParticipant.userId]
    : null;

  const opponentSolvedCount =
    oppProg?.solvedCount ??
    (opponentParticipant?.solvedQuestionIds?.length || 0);

  // ---------------------------------------------------------------------------
  // 10. REUSABLE SUB-PANEL RENDERERS (LEADERBOARD & TERMINAL)
  // ---------------------------------------------------------------------------
  const renderLeaderboardList = () => (
    <div className="space-y-2">
      {participants.map((p, idx) => {
        const solvedCount = p.solvedQuestionIds?.length || 0;
        const isMe = p.userId === user.id;

        return (
          <div
            key={p.userId}
            className={`p-2.5 rounded-lg border flex items-center justify-between text-xs font-mono ${
              isMe
                ? 'bg-[#769656]/20 border-[#81b64c]/60 text-white'
                : 'bg-[#1f1e1b] border-[#3d3a36] text-[#bababa]'
            }`}
          >
            <div className="flex items-center space-x-2">
              <span className="text-[10px] font-bold text-[#8a8680]">#{idx + 1}</span>
              <span
                className={`font-bold truncate max-w-[120px] ${
                  p.disqualified ? 'line-through text-rose-400' : 'text-white'
                }`}
              >
                {p.username} {isMe && '(Siz)'}
              </span>
            </div>

            <div className="flex items-center space-x-3">
              {p.disqualified ? (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-rose-950 text-rose-400 border border-rose-700/60 font-bold">
                  Kənarlaşdırıldı
                </span>
              ) : (
                <span
                  className={`font-bold ${
                    solvedCount === questions.length
                      ? 'text-[#81b64c]'
                      : solvedCount > 0
                      ? 'text-[#95c662]'
                      : 'text-[#8a8680]'
                  }`}
                >
                  {solvedCount} / {questions.length}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );

  const renderTerminalPanel = () => (
    <div className="flex-1 flex flex-col bg-[#181715] h-full overflow-hidden border border-white/[0.08] rounded-xl">
      {/* Tab Navigation Header */}
      <div className="h-9 bg-[#21201d] px-3 sm:px-4 flex items-center justify-between border-b border-white/[0.08] shrink-0">
        <div className="flex items-center space-x-2">
          <button
            type="button"
            onClick={() => setConsoleTab('testcases')}
            className={`flex items-center space-x-1.5 px-2.5 sm:px-3 py-1 rounded-lg text-xs font-mono font-bold transition-all ${
              consoleTab === 'testcases'
                ? 'bg-[#81b64c]/20 text-[#8fc458] border border-[#81b64c]/45'
                : 'text-[#bababa] hover:text-white'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-[#81b64c]" />
            <span>Test Nümunələri</span>
            {outputConsole?.testResults && (
              <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#181715] text-[#8fc458] border border-white/[0.08]">
                {outputConsole.totalPassedTests || 0}/{outputConsole.totalTests || outputConsole.testResults.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setConsoleTab('raw')}
            className={`flex items-center space-x-1.5 px-2.5 sm:px-3 py-1 rounded-lg text-xs font-mono font-bold transition-all ${
              consoleTab === 'raw'
                ? 'bg-[#2a2825] text-white border border-white/[0.08]'
                : 'text-[#bababa] hover:text-white'
            }`}
          >
            <TerminalIcon className="w-3.5 h-3.5 text-[#81b64c]" />
            <span>Konsol / Xətalar</span>
          </button>
        </div>

        {outputConsole && (
          <button
            type="button"
            onClick={() => setOutputConsole(null)}
            className="text-[10px] font-mono text-[#bababa] hover:text-white"
          >
            Təmizlə
          </button>
        )}
      </div>

      {/* Tab 1: Test Cases Viewer */}
      {consoleTab === 'testcases' && (
        <div className="flex-1 p-3.5 font-mono text-xs overflow-y-auto">
          {!outputConsole ? (
            <div className="text-[#bababa] flex flex-col items-center justify-center h-full space-y-1 text-center">
              <p>
                Həllinizi test etmək üçün "Kodu Yoxla"
                <span className="hidden sm:inline"> (Ctrl+Enter)</span> düyməsinə klikləyin.
              </p>
              <p className="text-[11px] text-[#8a8680]">Bütün açıq və gizli testlər avtomatik yoxlanılacaq.</p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between pb-2 border-b border-white/[0.08] gap-2">
                <div className="flex items-center space-x-2">
                  {outputConsole.isCorrect ? (
                    <div className="flex items-center space-x-1.5 text-[#81b64c] font-bold">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>DÜZGÜNDÜR! Bütün test nümunələri uğurla keçdi.</span>
                    </div>
                  ) : (
                    <div className="flex items-center space-x-1.5 text-[#ef4444] font-bold">
                      <XCircle className="w-4 h-4 shrink-0" />
                      <span>SƏHV! Bəzi testlər gözlənilən nəticəni vermədi.</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center space-x-2 text-[#bababa] text-[11px]">
                  <span>
                    Keçdi: <strong className="text-white">{outputConsole.totalPassedTests || 0} / {outputConsole.totalTests || (outputConsole.testResults?.length || 1)}</strong>
                  </span>
                  <span>•</span>
                  <span>İcra: <strong className="text-white">{outputConsole.executionTimeMs}ms</strong></span>
                </div>
              </div>

              {Array.isArray(outputConsole.testResults) && outputConsole.testResults.length > 0 && (
                <div className="flex items-center space-x-2 overflow-x-auto pb-1 scrollbar-none">
                  {outputConsole.testResults.map((tc, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setSelectedTestCaseIndex(idx)}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-mono font-bold flex items-center space-x-1.5 transition-all shrink-0 ${
                        selectedTestCaseIndex === idx
                          ? 'bg-[#2a2825] border-[#81b64c]/60 text-white shadow-sm'
                          : 'bg-[#21201d] border-white/[0.08] text-[#bababa] hover:text-white'
                      }`}
                    >
                      <span>Test #{tc.testNum || tc.index || idx + 1} {tc.isHidden ? '(Gizli)' : ''}</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.2 rounded font-black ${
                          tc.passed
                            ? 'bg-[#81b64c]/20 text-[#8fc458] border border-[#81b64c]/45'
                            : 'bg-[#ef4444]/15 text-rose-300 border border-[#ef4444]/40'
                        }`}
                      >
                        {tc.passed ? '✓ Keçdi' : '✕ Xəta'}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {(() => {
                const activeTc =
                  outputConsole.testResults?.[selectedTestCaseIndex] ||
                  outputConsole.testResults?.[0];

                if (!activeTc) {
                  return <div className="text-[#bababa] text-xs">Test nəticəsi mövcud deyil.</div>;
                }

                return (
                  <div className="bg-[#21201d] border border-white/[0.08] rounded-xl p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between pb-1.5 border-b border-white/[0.08]">
                      <span className="font-bold text-white">
                        Test #{activeTc.testNum || activeTc.index || selectedTestCaseIndex + 1} Detalları {activeTc.isHidden ? '(Gizli Test)' : ''}
                      </span>
                      <span
                        className={`font-black text-xs ${
                          activeTc.passed ? 'text-[#81b64c]' : 'text-[#ef4444]'
                        }`}
                      >
                        {activeTc.passed ? 'PASSED (KEÇDİ)' : 'FAILED (UĞURSUZ)'}
                      </span>
                    </div>

                    {activeTc.isHidden ? (
                      <div className="p-4 bg-[#181715] border border-white/[0.08] rounded-lg text-center space-y-2 font-sans">
                        <div className="text-sm font-semibold text-white flex items-center justify-center space-x-2">
                          <span>🔒 Gizli test — giriş və gözlənilən cavab gizlədilib</span>
                        </div>
                        <div className="text-xs text-[#bababa]">
                          Nəticə:{' '}
                          <span
                            className={`px-2 py-0.5 rounded font-black text-xs ${
                              activeTc.passed
                                ? 'bg-[#81b64c]/20 text-[#8fc458] border border-[#81b64c]/45'
                                : 'bg-[#ef4444]/15 text-rose-300 border border-[#ef4444]/40'
                            }`}
                          >
                            {activeTc.passed ? '✓ Keçdi' : '✕ Xəta'}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 font-mono">
                        <div>
                          <span className="text-[10px] text-[#bababa] uppercase tracking-widest block font-bold">
                            Giriş (Input):
                          </span>
                          <pre className="bg-[#181715] border border-white/[0.08] p-2 rounded-lg mt-1 text-white text-[11px] overflow-x-auto whitespace-pre-wrap select-text">
                            {activeTc.input}
                          </pre>
                        </div>

                        <div>
                          <span className="text-[10px] text-[#bababa] uppercase tracking-widest block font-bold">
                            Gözlənilən Çıxış:
                          </span>
                          <pre className="bg-[#181715] border border-white/[0.08] p-2 rounded-lg mt-1 text-[#8fc458] text-[11px] overflow-x-auto whitespace-pre-wrap select-text">
                            {activeTc.expected}
                          </pre>
                        </div>

                        <div>
                          <span className="text-[10px] text-[#bababa] uppercase tracking-widest block font-bold">
                            Sənin Çıxışın:
                          </span>
                          <pre
                            className={`bg-[#181715] border p-2 rounded-lg mt-1 text-[11px] overflow-x-auto whitespace-pre-wrap select-text ${
                              activeTc.passed
                                ? 'border-[#81b64c]/45 text-[#8fc458]'
                                : 'border-[#ef4444]/45 text-rose-300'
                            }`}
                          >
                            {activeTc.actual || '(Çıxış yoxdur)'}
                          </pre>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Raw Console & Standard Errors */}
      {consoleTab === 'raw' && (
        <div className="flex-1 p-3.5 font-mono text-xs overflow-y-auto">
          {!outputConsole ? (
            <div className="text-[#bababa] flex flex-col items-center justify-center h-full">
              <p>Konsol çıxışını görmək üçün kodu işə salın.</p>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-widest block text-[#81b64c] font-bold">
                  Standart Çıxış (stdout):
                </span>
                <pre className="text-white bg-[#21201d] border border-white/[0.08] p-2.5 rounded-lg mt-1 font-mono text-xs overflow-x-auto whitespace-pre-wrap select-text">
                  {outputConsole.output ? outputConsole.output : '(Çıxış yoxdur / print edilməyib)'}
                </pre>
              </div>

              {outputConsole.error && (
                <div>
                  <span className="text-[10px] font-mono text-[#ef4444] uppercase tracking-widest block font-bold">
                    Xəta / Traceback (stderr):
                  </span>
                  <pre className="text-rose-300 bg-[#ef4444]/10 border border-[#ef4444]/40 p-2.5 rounded-lg mt-1 font-mono text-xs overflow-x-auto whitespace-pre-wrap select-text">
                    {outputConsole.error}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );

  // ---------------------------------------------------------------------------
  // 11. LOADING & ERROR SCREENS
  // ---------------------------------------------------------------------------
  if (status === 'loading') {
    return (
      <div className="h-screen w-screen bg-[#181715] flex flex-col items-center justify-center text-[#bababa] font-mono select-none">
        <div className="w-10 h-10 border-2 border-[#81b64c]/30 border-t-[#81b64c] rounded-full animate-spin mb-4" />
        <p className="text-sm">Otağa qoşulur [{roomCode}]...</p>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="h-screen w-screen bg-[#181715] flex flex-col items-center justify-center text-white space-y-4 select-none">
        <AlertTriangle className="w-12 h-12 text-[#ef4444] animate-bounce" />
        <h2 className="text-xl font-bold">Otaq Tapılmadı və ya Müddəti Bitib</h2>
        <p className="text-xs text-[#bababa] font-mono">Kod: {roomCode}</p>
        <button
          onClick={() => navigate('/')}
          className="px-6 py-2.5 rounded-xl bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] active:translate-y-[1px] text-white font-mono text-xs font-bold transition-all"
        >
          Lobbiyə Qayıt
        </button>
      </div>
    );
  }

  // ===========================================================================
  // 12. FINAL RESULTS SCREEN (status === 'finished') WITH ELO & CODE REVIEW
  // ===========================================================================
  if (status === 'finished') {
    const rawList = Array.isArray(finalResults)
      ? finalResults
      : finalResults?.leaderboard ||
        finalResults?.participants ||
        Array.from(participants);

    const sortedLeaderboard = [...rawList].sort((a, b) => {
      if (a.disqualified && !b.disqualified) return 1;
      if (!a.disqualified && b.disqualified) return -1;
      const bSolved = b.solvedQuestionIds?.length || 0;
      const aSolved = a.solvedQuestionIds?.length || 0;
      if (bSolved !== aSolved) return bSolved - aSolved;
      return (a.totalTimeMs || 0) - (b.totalTimeMs || 0);
    });

    const totalQCount = questions.length || 3;
    const winner =
      finalResults?.winner ||
      sortedLeaderboard.find((p) => !p.disqualified) ||
      sortedLeaderboard[0] ||
      null;

    const myEloInfo = finalResults?.eloDeltas?.[user.id] || null;
    const opponent = sortedLeaderboard.find((p) => p.userId !== user.id) || null;
    const opponentCodeSubmissions =
      (opponent && finalResults?.codeSubmissions?.[opponent.userId]) || {};

    const inspectQ = questions[inspectQuestionIndex] || questions[0];
    const opponentCodeForInspect =
      inspectQ && opponentCodeSubmissions[inspectQ.id]
        ? opponentCodeSubmissions[inspectQ.id]
        : '# Rəqib bu sual üzrə həll kodu təqdim etməyib.';

    return (
      <div className="min-h-screen bg-[#181715] text-white flex flex-col font-sans select-none">
        <header className="h-16 border-b border-white/[0.08] bg-[#21201d] px-6 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <Trophy className="w-6 h-6 text-[#f59e0b] animate-pulse" />
            <h1 className="text-lg font-extrabold text-white tracking-wide">YARIŞIN NƏTİCƏLƏRİ</h1>
          </div>
          <button
            onClick={() => navigate('/')}
            className="px-4 py-2 rounded-xl bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] active:translate-y-[1px] text-white font-mono text-xs font-extrabold transition-all"
          >
            Lobbiyə Qayıt
          </button>
        </header>

        <main className="flex-1 max-w-4xl w-full mx-auto p-6 md:p-8 flex flex-col items-center">
          {/* Winner Banner */}
          <div className="text-center my-4">
            <div className="w-20 h-20 rounded-full bg-[#2a2825] border-2 border-[#81b64c] mx-auto flex items-center justify-center text-[#f59e0b] shadow-2xl mb-3">
              <Medal className="w-10 h-10 animate-bounce" />
            </div>
            <h2 className="text-3xl font-extrabold text-white">
              {winner ? `${winner.username} Qalib Gəldi!` : 'Yarış Başa Çatdı!'}
            </h2>
            <p className="text-xs text-[#bababa] font-mono mt-1">Otaq Kodu: {roomCode}</p>

            {/* Elo Delta Rating Display (Ranked 1v1 vs Unranked Bot Duel) */}
            {myEloInfo ? (
              <div className="mt-4 inline-flex items-center space-x-3 px-4 py-2 rounded-xl bg-[#2a2825] border border-white/[0.08] font-mono shadow-lg">
                <span className="text-xs text-[#bababa]">Elo Reytinqi:</span>
                <span className="text-xs text-white font-bold">{myEloInfo.oldElo}</span>
                <span className="text-[#8a8680]">→</span>
                <span className="text-sm font-extrabold text-white">{myEloInfo.newElo}</span>
                <span
                  className={`px-2 py-0.5 rounded-lg text-xs font-bold ${
                    myEloInfo.delta >= 0
                      ? 'bg-[#81b64c]/20 text-[#8fc458] border border-[#81b64c]/45'
                      : 'bg-[#ef4444]/15 text-[#ef4444] border border-[#ef4444]/40'
                  }`}
                >
                  {myEloInfo.delta >= 0 ? `+${myEloInfo.delta}` : myEloInfo.delta} Elo
                </span>
              </div>
            ) : (isBotDuel || finalResults?.isUnranked) && (
              <div className="mt-4 inline-flex items-center space-x-2 px-4 py-2 rounded-xl bg-[#2a2825] border border-white/[0.08] font-mono text-xs text-[#bababa] shadow-lg">
                <span>🤖 Botla Duel — Elo dəyişmir (Unranked)</span>
              </div>
            )}
          </div>

          {/* Highlighted Incoming Quick Reaction Banner */}
          {incomingReaction && (
            <div className="w-full mb-4 p-3.5 rounded-xl bg-[#2a2825] border-2 border-[#81b64c] flex items-center justify-between gap-3 shadow-lg">
              <div className="flex items-center space-x-2.5 text-xs">
                <MessageSquare className="w-4 h-4 text-[#81b64c] shrink-0" />
                <span className="font-extrabold text-[#8fc458]">
                  {incomingReaction.senderName}:
                </span>
                <span className="font-bold text-white">
                  "{incomingReaction.message}"
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIncomingReaction(null)}
                className="text-xs text-[#bababa] hover:text-white"
              >
                ✕
              </button>
            </div>
          )}

          {/* Sub-Tabs: Scoreboard vs Inspect Opponent's Code */}
          <div className="w-full flex items-center justify-center space-x-2 my-5">
            <button
              onClick={() => setPostMatchTab('scoreboard')}
              className={`px-5 py-2 rounded-xl text-xs font-mono font-bold transition-all ${
                postMatchTab === 'scoreboard'
                  ? 'bg-[#81b64c] text-white border-b-4 border-[#5d8734]'
                  : 'bg-[#2a2825] border border-white/[0.08] text-[#bababa] hover:text-white hover:bg-[#33302c]'
              }`}
            >
              Nəticələr Cədvəli
            </button>
            {opponent && (
              <button
                onClick={() => setPostMatchTab('inspect')}
                className={`flex items-center space-x-1.5 px-5 py-2 rounded-xl text-xs font-mono font-bold transition-all ${
                  postMatchTab === 'inspect'
                    ? 'bg-[#81b64c] text-white border-b-4 border-[#5d8734]'
                    : 'bg-[#2a2825] border border-white/[0.08] text-[#bababa] hover:text-white hover:bg-[#33302c]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Rəqibin Kodunu İncələ ({opponent.username})</span>
              </button>
            )}
          </div>

          {postMatchTab === 'scoreboard' ? (
            /* Results Table */
            <div className="w-full bg-[#21201d] border border-white/[0.08] rounded-xl overflow-hidden shadow-2xl">
              <div className="bg-[#181715] px-6 py-3.5 border-b border-white/[0.08] flex items-center justify-between text-xs font-mono font-bold text-[#bababa] uppercase tracking-wider">
                <span>Sıra & Oyunçu</span>
                <div className="flex items-center space-x-8">
                  <span>Həll Edildi</span>
                  <span>Ümumi Vaxt</span>
                </div>
              </div>

              <div className="divide-y divide-white/[0.06]">
                {sortedLeaderboard.map((player, idx) => {
                  const isMe = player.userId === user.id;
                  const solvedCount = player.solvedQuestionIds?.length || 0;
                  const totalSeconds = ((player.totalTimeMs || 0) / 1000).toFixed(1);

                  return (
                    <div
                      key={player.userId}
                      className={`px-6 py-4 flex items-center justify-between transition-colors ${
                        isMe ? 'bg-[#81b64c]/15' : 'hover:bg-[#2a2825]/60'
                      }`}
                    >
                      <div className="flex items-center space-x-4">
                        <span
                          className={`w-7 h-7 rounded-md flex items-center justify-center font-bold text-xs font-mono ${
                            player.disqualified
                              ? 'bg-[#ef4444]/15 text-[#ef4444] border border-[#ef4444]/40'
                              : idx === 0
                              ? 'bg-[#f59e0b] text-black'
                              : idx === 1
                              ? 'bg-gray-300 text-black'
                              : idx === 2
                              ? 'bg-amber-700 text-white'
                              : 'bg-[#2a2825] text-[#bababa] border border-white/[0.08]'
                          }`}
                        >
                          {player.disqualified ? '✕' : idx + 1}
                        </span>
                        <div>
                          <span className="text-sm font-bold text-white flex items-center space-x-2">
                            <span className={player.disqualified ? 'line-through text-[#8a8680]' : ''}>
                              {player.username}
                            </span>
                            {isMe && (
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#81b64c] text-white font-bold">
                                Siz
                              </span>
                            )}
                            {player.disqualified && (
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#ef4444]/15 text-[#ef4444] border border-[#ef4444]/40 font-bold">
                                Kənarlaşdırıldı
                              </span>
                            )}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center space-x-12 text-sm font-mono font-bold">
                        {player.disqualified ? (
                          <span className="text-[#ef4444] text-xs font-mono font-bold uppercase">
                            Diskvalifikasiya
                          </span>
                        ) : (
                          <span
                            className={
                              solvedCount === totalQCount
                                ? 'text-[#81b64c] font-extrabold'
                                : solvedCount > 0
                                ? 'text-[#8fc458]'
                                : 'text-[#8a8680]'
                            }
                          >
                            {solvedCount} / {totalQCount}
                          </span>
                        )}
                        <span className="text-[#bababa] text-xs w-16 text-right">
                          {player.disqualified ? '-' : `${totalSeconds}s`}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            /* Inspect Opponent's Code View */
            <div className="w-full bg-[#21201d] border border-white/[0.08] rounded-xl overflow-hidden shadow-2xl flex flex-col">
              <div className="bg-[#181715] px-6 py-3 border-b border-white/[0.08] flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <Code2 className="w-4 h-4 text-[#81b64c]" />
                  <span className="text-xs font-mono font-bold text-white">
                    {opponent?.username} tərəfindən göndərilən həll
                  </span>
                </div>
                {/* Question selector tabs */}
                <div className="flex items-center space-x-1.5">
                  {questions.map((q, idx) => (
                    <button
                      key={q.id}
                      onClick={() => setInspectQuestionIndex(idx)}
                      className={`px-3 py-1 rounded-lg text-xs font-mono font-bold transition-all ${
                        inspectQuestionIndex === idx
                          ? 'bg-[#81b64c] text-white shadow-sm'
                          : 'bg-[#2a2825] text-[#bababa] hover:text-white border border-white/[0.08]'
                      }`}
                    >
                      Sual {idx + 1}
                    </button>
                  ))}
                </div>
              </div>

              <div className="h-96 w-full relative">
                {isMobile ? (
                  <pre className="p-4 text-xs font-mono text-[#8fc458] bg-[#181715] h-full overflow-y-auto whitespace-pre select-text">
                    {opponentCodeForInspect}
                  </pre>
                ) : (
                  <Editor
                    height="100%"
                    defaultLanguage="python"
                    theme="vs-dark"
                    value={opponentCodeForInspect}
                    options={{
                      readOnly: true,
                      minimap: { enabled: false },
                      fontSize: 13,
                      lineNumbers: 'on',
                      scrollBeyondLastLine: false,
                      automaticLayout: true,
                      tabSize: 4,
                      padding: { top: 12 },
                      fontFamily: '"JetBrains Mono", Consolas, Monaco, monospace',
                    }}
                  />
                )}
              </div>
            </div>
          )}

          {/* Post-Match Quick Reaction Chips */}
          <div className="w-full mt-6 bg-[#21201d] border border-white/[0.08] rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between text-xs font-bold text-[#bababa]">
              <span className="flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-[#81b64c]" />
                <span>Sürətli Reaksiyalar</span>
              </span>
              {sentReactionMsg && (
                <span className="text-[11px] font-mono text-[#8fc458]">
                  Göndərildi: "{sentReactionMsg}"
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {QUICK_REACTIONS.map((msg) => (
                <button
                  key={msg}
                  type="button"
                  disabled={reactionCooldown}
                  onClick={() => handleSendQuickReaction(msg)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-bold border transition-all ${
                    sentReactionMsg === msg
                      ? 'bg-[#81b64c]/20 border-[#81b64c] text-[#8fc458]'
                      : 'bg-[#2a2825] hover:bg-[#33302c] border-white/[0.08] text-white'
                  } disabled:opacity-50 disabled:cursor-not-allowed`}
                >
                  {msg}
                </button>
              ))}
            </div>
          </div>

          <button
            onClick={() => navigate('/')}
            className="mt-6 px-8 py-3.5 rounded-xl font-extrabold text-xs uppercase tracking-wider bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] active:translate-y-[1px] text-white shadow-lg transition-all"
          >
            Əsas Lobbiyə Qayıt
          </button>
        </main>
      </div>
    );
  }

  // ===========================================================================
  // 13. WAITING ROOM SCREEN (status === 'waiting')
  // ===========================================================================
  if (status === 'waiting') {
    const isHost = user.id === room?.creator_id;
    const isTournament = room?.mode === 'tournament';

    return (
      <div className="min-h-screen bg-[#181715] text-white flex flex-col font-sans select-none">
        <header className="h-16 border-b border-white/[0.08] bg-[#21201d] px-4 sm:px-6 flex items-center justify-between">
          <button
            onClick={() => navigate('/')}
            className="flex items-center space-x-2 text-xs font-mono text-[#bababa] hover:text-white"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Lobbiyə Qayıt</span>
          </button>

          <div className="flex items-center space-x-3">
            <button
              onClick={handleToggleMute}
              title={isMuted ? 'Səsi Aç' : 'Səsi Söndür'}
              className="p-2 rounded-xl bg-[#2a2825] hover:bg-[#33302c] border border-white/[0.08] text-[#bababa] hover:text-white transition-all"
            >
              {isMuted ? <VolumeX className="w-4 h-4 text-[#ef4444]" /> : <Volume2 className="w-4 h-4 text-[#81b64c]" />}
            </button>
            <div className="flex items-center space-x-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#81b64c] animate-ping" />
              <span className="text-xs font-mono font-bold text-[#8fc458]">GÖZLƏMƏ ZALI</span>
            </div>
          </div>
        </header>

        <main className="flex-1 max-w-2xl w-full mx-auto p-4 sm:p-6 md:p-10 flex flex-col items-center justify-center text-center">
          <div className="w-16 h-16 rounded-xl bg-[#2a2825] border border-white/[0.08] flex items-center justify-center text-[#81b64c] mb-6 shadow-xl">
            {isTournament ? <Trophy className="w-8 h-8" /> : <Swords className="w-8 h-8" />}
          </div>

          <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
            {isTournament ? 'Turnir Gözləmə Otağı' : '1vs1 Duel Otağı'}
          </h2>

          <p className="text-xs text-[#bababa] mt-2 max-w-md px-2">
            {isTournament
              ? 'Kodu iştirakçılarla paylaşın. Bütün oyunçular qoşulduqdan sonra yarışı başladın.'
              : 'İkinci oyunçu bu kodu daxil edən kimi yarış avtomatik başlayacaq.'}
          </p>

          {/* Big 6-Character Code Display */}
          <div className="mt-8 bg-[#21201d] border border-white/[0.08] rounded-xl p-4 sm:p-5 flex items-center justify-between w-full max-w-md shadow-xl">
            <div className="text-left font-mono">
              <span className="text-[10px] text-[#bababa] uppercase tracking-widest block font-bold">
                Otaq Kodu
              </span>
              <span className="text-2xl font-black text-[#8fc458] tracking-[0.2em]">{roomCode}</span>
            </div>

            <button
              onClick={handleCopyCode}
              className="flex items-center space-x-1.5 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl bg-[#2a2825] hover:bg-[#33302c] border border-white/[0.08] hover:border-[#81b64c]/45 text-[#8fc458] font-mono text-xs font-bold transition-all"
            >
              {copiedCode ? (
                <>
                  <Check className="w-4 h-4 text-[#81b64c]" />
                  <span className="text-[#81b64c]">Kopyalandı!</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>Kodu Kopyala</span>
                </>
              )}
            </button>
          </div>

          {/* Live Roster List */}
          <div className="mt-8 w-full max-w-md bg-[#21201d] border border-white/[0.08] rounded-xl p-4 sm:p-5 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08] text-xs font-mono">
              <span className="text-white font-bold flex items-center space-x-1.5">
                <Users className="w-4 h-4 text-[#81b64c]" />
                <span>Qoşulan Oyunçular ({participants.length})</span>
              </span>
              <span className="text-[#8fc458] font-bold">{questions.length} Sual</span>
            </div>

            <div className="mt-3 space-y-2 max-h-48 overflow-y-auto pr-1">
              {participants.map((p) => (
                <div
                  key={p.userId}
                  className="bg-[#2a2825] border border-white/[0.08] rounded-lg p-2.5 flex items-center justify-between"
                >
                  <div className="flex items-center space-x-2.5">
                    <div className="w-7 h-7 rounded-md bg-[#181715] border border-white/[0.08] flex items-center justify-center font-bold text-xs text-[#81b64c]">
                      {p.username.slice(0, 2).toUpperCase()}
                    </div>
                    <span className="text-xs font-bold text-white font-mono">{p.username}</span>
                  </div>
                  {p.userId === user.id && (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#81b64c]/20 text-[#8fc458] font-bold">
                      Siz
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Tournament Host "Yarışı Başlat" Button */}
          {isTournament && isHost && (
            <button
              onClick={handleStartTournamentMatch}
              className="mt-8 px-8 py-3.5 rounded-xl font-extrabold text-xs uppercase tracking-wider bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] active:translate-y-[1px] text-white shadow-xl transition-all flex items-center space-x-2"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Yarışı Başlat ({participants.length} Oyunçu)</span>
            </button>
          )}

          {isTournament && !isHost && (
            <p className="text-xs font-mono text-[#bababa] mt-6 animate-pulse">
              Təşkilatçının yarışı başlatması gözlənilir...
            </p>
          )}

          {!isTournament && (
            <p className="text-xs font-mono text-[#bababa] mt-6 animate-pulse">
              İkinci oyunçunun qoşulması gözlənilir...
            </p>
          )}
        </main>
      </div>
    );
  }

  // ===========================================================================
  // 14. ACTIVE ARENA SCREEN (status === 'active')
  // ===========================================================================
  return (
    <div className="flex flex-col min-h-screen md:h-screen w-full bg-[#181715] text-white font-sans select-none md:overflow-hidden relative pb-16 md:pb-0">
      {/* ---------------------------------------------------------------------
          PROMINENT HIGH-VISIBILITY WARNING OVERLAY (WARNING 1 & 2)
      ---------------------------------------------------------------------- */}
      {showWarningModal && !isDisqualified && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-md flex items-center justify-center z-50 p-6">
          <div className="bg-[#21201d] border-2 border-[#ef4444] rounded-2xl max-w-lg w-full p-8 text-center space-y-5 shadow-2xl">
            <div className="w-16 h-16 rounded-xl bg-[#ef4444]/15 border-2 border-[#ef4444] mx-auto flex items-center justify-center text-[#ef4444] animate-pulse">
              <ShieldAlert className="w-9 h-9" />
            </div>

            <h3 className="text-xl font-black text-rose-300 tracking-wider uppercase font-mono">
              ⚠️ Xəbərdarlıq ({showWarningModal.count}/3)
            </h3>

            <div className="p-4 bg-[#181715] border border-[#ef4444]/50 rounded-xl text-xs font-mono text-rose-100 font-bold leading-relaxed">
              ⚠️ XƏBƏRDARLIQ ({showWarningModal.count}/3): Pəncərəni tərk etmək qadağandır! 3-cü xəbərdarlıqda oyundan atılacaqsınız.
            </div>

            <p className="text-[11px] text-[#bababa] font-mono">
              Alt+Tab basmaq, pəncərəni kiçiltmək və ya başqa taba keçmək dərhal xəbərdarlıq kimi qeydə alınır.
            </p>

            <button
              onClick={() => setShowWarningModal(null)}
              className="w-full py-3.5 rounded-xl font-bold text-xs uppercase tracking-wider bg-[#ef4444] hover:bg-rose-500 border-b-4 border-rose-800 text-white shadow-xl transition-all active:scale-95"
            >
              Başa düşdüm, oyuna qayıt
            </button>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------
          FULL-SCREEN DISQUALIFICATION NOTICE (WARNING 3)
      ---------------------------------------------------------------------- */}
      {isDisqualified && (
        <div className="fixed inset-0 bg-black/95 backdrop-blur-xl flex items-center justify-center z-[100] p-6">
          <div className="bg-[#21201d] border-2 border-[#ef4444] rounded-2xl max-w-lg w-full p-8 text-center space-y-6 shadow-2xl">
            <div className="w-20 h-20 rounded-full bg-[#ef4444]/15 border-2 border-[#ef4444] mx-auto flex items-center justify-center text-[#ef4444] animate-bounce">
              <Ban className="w-10 h-10 text-[#ef4444]" />
            </div>

            <h2 className="text-2xl font-black text-[#ef4444] tracking-wider font-mono">
              DİSKVALİFİKASİYA OLUNDUNUZ!
            </h2>

            <div className="p-4 bg-[#181715] border border-[#ef4444]/60 rounded-xl text-sm font-mono text-rose-100 font-bold leading-relaxed">
              🚫 3 xəbərdarlıq limitini aşdığınız üçün oyundan kənarlaşdırıldınız!
            </div>

            <div className="flex items-center justify-center space-x-2.5 text-xs font-mono text-[#bababa] pt-2">
              <div className="w-4 h-4 border-2 border-[#ef4444]/30 border-t-[#ef4444] rounded-full animate-spin" />
              <span>Əsas menyuya yönləndirilirsiniz (2.5 saniyə)...</span>
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------
          PLAYER KICKED NOTIFICATION BANNER (FOR REMAINING PLAYERS)
      ---------------------------------------------------------------------- */}
      {kickedNotification && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-40 bg-[#21201d] border border-[#ef4444] text-rose-200 px-5 py-2.5 rounded-xl shadow-2xl flex items-center space-x-3 text-xs font-mono font-bold">
          <AlertTriangle className="w-4 h-4 text-[#ef4444] shrink-0 animate-bounce" />
          <span>{kickedNotification}</span>
          <button
            onClick={() => setKickedNotification(null)}
            className="text-[#ef4444] hover:text-white ml-2 text-sm"
          >
            ✕
          </button>
        </div>
      )}

      {/* Daily Challenge Completed Toast */}
      {dailyCompletedToast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-40 bg-[#21201d] border-2 border-[#81b64c] text-[#8fc458] px-5 py-2.5 rounded-xl shadow-2xl flex items-center space-x-3 text-xs font-mono font-bold">
          <span>{dailyCompletedToast}</span>
          <button
            type="button"
            onClick={() => setDailyCompletedToast(null)}
            className="text-white ml-2 text-sm"
          >
            ✕
          </button>
        </div>
      )}

      {/* ---------------------------------------------------------------------
          TOP BAR: BRANDING, OPPONENT PROGRESS, QUESTION TABS & TIMER
      ---------------------------------------------------------------------- */}
      <header className="h-14 border-b border-white/[0.08] bg-[#21201d] px-3 sm:px-4 flex items-center justify-between shrink-0 shadow-md sticky top-0 z-30">
        {/* Left: Branding & Room Code (or Back to Practice List button) */}
        <div className="flex items-center space-x-2 sm:space-x-3 shrink-0">
          {isSoloPractice ? (
            <button
              type="button"
              onClick={() => navigate('/?tab=practice')}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-[#2a2825] hover:bg-[#33302c] border border-white/[0.08] text-xs font-bold text-white transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#81b64c]" />
              <span>← Məşq Siyahısına Qayıt</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => navigate('/')}
                title="Lobbiyə Qayıt"
                className="flex items-center justify-center w-8 h-8 rounded-lg bg-[#81b64c] border-b-2 border-[#5d8734] text-sm hover:bg-[#8fc458] transition-colors"
              >
                <span>⚔️</span>
              </button>
              <div>
                <h1 className="text-xs sm:text-sm font-extrabold tracking-tight text-white leading-tight">
                  Code<span className="text-[#81b64c]">Clash</span>
                </h1>
                <span className="text-[10px] font-mono text-[#8fc458] font-bold tracking-wider">
                  {roomCode}
                </span>
              </div>
            </>
          )}

          {/* Opponent Live Status & Solved Progress (Desktop) */}
          {!isSoloPractice && opponentParticipant && (
            <div className="hidden lg:flex items-center space-x-2 pl-3 border-l border-white/[0.08]">
              <div className="flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-[#2a2825] border border-white/[0.08] text-white text-xs font-mono">
                <Zap className="w-3.5 h-3.5 text-[#81b64c] animate-pulse" />
                <span className="font-bold">
                  Rəqib: <span className="text-[#8fc458]">{opponentSolvedCount}/{questions.length}</span>
                </span>
              </div>
              {oppStat?.statusText && (
                <span className="text-[10px] text-[#bababa] font-mono italic animate-pulse">
                  {oppStat.statusText}
                </span>
              )}
            </div>
          )}

          {!isSoloPractice && warningCount > 0 && (
            <div className="flex items-center space-x-1 px-2 py-0.5 rounded-full bg-[#ef4444]/15 text-[#ef4444] border border-[#ef4444]/40 text-[10px] font-mono font-bold">
              <AlertTriangle className="w-3 h-3" />
              <span>{warningCount}/3</span>
            </div>
          )}
        </div>

        {/* Center: Question Tabs (Sual 1, Sual 2, Sual 3...) */}
        <div className="flex items-center space-x-1 sm:space-x-1.5 bg-[#181715] p-1 rounded-xl border border-white/[0.08] overflow-x-auto scrollbar-none max-w-[125px] xs:max-w-[180px] sm:max-w-none">
          {questions.map((q, idx) => {
            const isSolved = userSolvedIds.includes(q.id);
            const isActive = activeQuestionIndex === idx;

            return (
              <button
                key={q.id}
                onClick={() => {
                  setActiveQuestionIndex(idx);
                  setOutputConsole(null);
                  setSelectedTestCaseIndex(0);
                }}
                className={`px-2.5 sm:px-3 py-1 rounded-lg text-xs font-mono font-bold flex items-center space-x-1 sm:space-x-1.5 transition-all shrink-0 ${
                  isActive
                    ? 'bg-[#81b64c] text-white shadow-sm'
                    : 'text-[#bababa] hover:text-white hover:bg-[#2a2825]'
                }`}
              >
                {isSolved ? (
                  <CheckCircle2 className={`w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 ${isActive ? 'text-white' : 'text-[#81b64c]'}`} />
                ) : (
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${isActive ? 'bg-white' : 'bg-[#6d6963]'}`} />
                )}
                <span>Sual {idx + 1}</span>
              </button>
            );
          })}
        </div>

        {/* Right: Sound Toggle, Timer & Desktop Submit Button */}
        <div className="flex items-center space-x-2 sm:space-x-3 shrink-0">
          <button
            onClick={handleToggleMute}
            title={isMuted ? 'Səsi Aç' : 'Səsi Söndür'}
            className="p-1.5 sm:p-2 rounded-lg bg-[#2a2825] border border-white/[0.08] text-[#bababa] hover:text-white transition-all"
          >
            {isMuted ? (
              <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#ef4444]" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#81b64c]" />
            )}
          </button>

          {isSoloPractice ? (
            <div className="hidden sm:flex items-center space-x-1.5 text-xs font-mono font-bold text-[#8fc458] bg-[#181715] px-3 py-1.5 rounded-lg border border-white/[0.08]">
              <span>{isDailyChallenge ? '🔥 Gündəlik Məsələ' : '🧩 Fərdi Məşq'}</span>
            </div>
          ) : (
            <div
              className={`flex items-center space-x-1 sm:space-x-1.5 text-xs sm:text-sm font-mono font-bold px-2.5 sm:px-3 py-1.5 rounded-lg border ${
                remainingSeconds <= 60
                  ? 'bg-[#ef4444]/15 border-[#ef4444]/50 text-[#ef4444] animate-pulse'
                  : 'bg-[#181715] border-white/[0.08] text-white'
              }`}
            >
              <Clock
                className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${
                  remainingSeconds <= 60 ? 'text-[#ef4444]' : 'text-[#81b64c]'
                }`}
              />
              <span>{formatTimer(remainingSeconds)}</span>
            </div>
          )}

          {/* Desktop "Göndər" Button */}
          <button
            onClick={handleSubmitCode}
            disabled={isSubmitting || status !== 'active' || isDisqualified}
            title="Kodu Yoxla və Göndər (Ctrl + Enter)"
            className={`hidden md:flex items-center space-x-2 px-5 py-2 rounded-xl font-extrabold text-xs uppercase tracking-wider transition-all shadow-md ${
              isSubmitting
                ? 'bg-[#f59e0b] text-black cursor-wait'
                : 'bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] active:translate-y-[1px] text-white disabled:opacity-40 disabled:cursor-not-allowed'
            }`}
          >
            {isSubmitting ? (
              <>
                <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Yoxlanılır...</span>
              </>
            ) : (
              <>
                <Send className="w-3.5 h-3.5" />
                <span>✓ Göndər</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* ---------------------------------------------------------------------
          MOBILE 3-TAB SEGMENTED SWITCHER (< 768px): Məsələ / Kod / Nəticə
      ---------------------------------------------------------------------- */}
      <div className="md:hidden flex items-center border-b border-white/[0.08] bg-[#21201d] px-2 py-1.5 shrink-0 sticky top-14 z-20 gap-1">
        <button
          type="button"
          onClick={() => setMobileTab('question')}
          className={`flex-1 py-2 px-2 rounded-xl text-xs font-mono font-bold flex items-center justify-center space-x-1.5 transition-all border ${
            mobileTab === 'question'
              ? 'bg-[#2a2825] text-[#8fc458] border-[#81b64c]/45'
              : 'text-[#bababa] border-transparent hover:text-white'
          }`}
        >
          <span>📄 Məsələ</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileTab('code')}
          className={`flex-1 py-2 px-2 rounded-xl text-xs font-mono font-bold flex items-center justify-center space-x-1.5 transition-all border ${
            mobileTab === 'code'
              ? 'bg-[#2a2825] text-[#8fc458] border-[#81b64c]/45'
              : 'text-[#bababa] border-transparent hover:text-white'
          }`}
        >
          <span>💻 Kod</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileTab('terminal')}
          className={`flex-1 py-2 px-2 rounded-xl text-xs font-mono font-bold flex items-center justify-center space-x-1.5 transition-all relative border ${
            mobileTab === 'terminal'
              ? 'bg-[#2a2825] text-[#8fc458] border-[#81b64c]/45'
              : 'text-[#bababa] border-transparent hover:text-white'
          }`}
        >
          <span>🖥️ Nəticə</span>
          {outputConsole && (
            <span
              className={`w-2 h-2 rounded-full absolute top-1.5 right-2 ${
                outputConsole.isCorrect ? 'bg-[#81b64c]' : 'bg-[#ef4444]'
              }`}
            />
          )}
        </button>
      </div>

      {/* MOBILE LAYOUT TABS (< 768px) */}
      <div className="md:hidden flex-1 flex flex-col overflow-y-auto bg-[#181715]">
        {mobileTab === 'question' && (
          <div className="p-4 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-white/[0.08]">
              <span className="text-xs font-mono font-bold text-[#bababa]">
                Sual {activeQuestionIndex + 1} / {questions.length} • {currentQuestion?.topic || 'Python'}
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded font-bold uppercase bg-[#81b64c]/20 text-[#8fc458] border border-[#81b64c]/45">
                Python 3.10
              </span>
            </div>

            <h2 className="text-base font-extrabold text-white tracking-wide">
              {currentQuestion?.title || 'Sual Yüklənir...'}
            </h2>

            {!isSoloPractice && opponentParticipant && (
              <div className="bg-[#21201d] border border-white/[0.08] rounded-xl p-3 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-[#bababa]">{opponentParticipant.username}</span>
                  <span className="text-[#8fc458] font-bold">
                    {opponentSolvedCount}/{questions.length}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-[#181715] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#81b64c] transition-all duration-300"
                    style={{
                      width: `${questions.length ? (opponentSolvedCount / questions.length) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>
            )}

            <div className="whitespace-pre-wrap break-words font-sans text-sm leading-7 text-[#e6e6e6] select-text">
              {formatProblemStatement(currentQuestion?.problem_statement)}
            </div>

            <div className="mt-6 pt-4 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() => setShowMobileLeaderboard((prev) => !prev)}
                className="w-full flex items-center justify-between p-3 rounded-xl bg-[#21201d] border border-white/[0.08] text-xs font-mono font-bold text-white"
              >
                <span className="flex items-center space-x-2">
                  <Trophy className="w-4 h-4 text-[#81b64c]" />
                  <span>Canlı Liderlik Cədvəli ({participants.length} Oyunçu)</span>
                </span>
                {showMobileLeaderboard ? (
                  <ChevronUp className="w-4 h-4 text-[#bababa]" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#bababa]" />
                )}
              </button>

              {showMobileLeaderboard && (
                <div className="mt-2.5 space-y-2">{renderLeaderboardList()}</div>
              )}
            </div>
          </div>
        )}

        {mobileTab === 'code' && (
          <div className="p-2 sm:p-3 flex-1 flex flex-col min-h-[420px]">
            <MobileCodeEditor
              value={currentCode}
              onChange={handleEditorChange}
              onReset={handleResetCode}
              activeQuestionIndex={activeQuestionIndex}
            />
          </div>
        )}

        {mobileTab === 'terminal' && (
          <div className="p-2 sm:p-3 flex-1 flex flex-col min-h-[400px]">
            {renderTerminalPanel()}
          </div>
        )}
      </div>

      {/* ---------------------------------------------------------------------
          DESKTOP MAIN ARENA SPLIT VIEW (>= 768px)
      ---------------------------------------------------------------------- */}
      <div className="hidden md:flex flex-1 flex-row overflow-hidden">
        {/* Left Panel: Problem Statement, Opponent Progress Bar & Live Scoreboard */}
        <section className="w-[38%] border-r border-white/[0.08] flex flex-col bg-[#21201d] overflow-hidden">
          <div className="h-10 border-b border-white/[0.08] bg-[#1b1a17] px-4 flex items-center justify-between">
            <span className="text-xs font-mono font-bold text-[#bababa]">
              Sual {activeQuestionIndex + 1} / {questions.length} • {currentQuestion?.topic || 'Python'}
            </span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded font-bold uppercase bg-[#81b64c]/20 text-[#8fc458] border border-[#81b64c]/45">
              Python 3.10
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            <h2 className="text-base font-extrabold text-white tracking-wide">
              {currentQuestion?.title || 'Sual Yüklənir...'}
            </h2>

            {/* Opponent Live Progress Bar */}
            {!isSoloPractice && opponentParticipant && (
              <div className="bg-[#181715] border border-white/[0.08] rounded-xl p-3 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-[#bababa] font-bold">
                    Rəqib: <span className="text-white">{opponentParticipant.username}</span>
                  </span>
                  <span className="text-[#8fc458] font-extrabold">
                    {opponentSolvedCount}/{questions.length}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-[#2a2825] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#81b64c] transition-all duration-300"
                    style={{
                      width: `${questions.length ? (opponentSolvedCount / questions.length) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>
            )}

            <div className="whitespace-pre-wrap break-words font-sans text-sm leading-7 text-[#e6e6e6] select-text">
              {formatProblemStatement(currentQuestion?.problem_statement)}
            </div>

            <div className="mt-8 pt-4 border-t border-white/[0.08]">
              <h3 className="text-xs font-mono font-bold uppercase text-[#bababa] mb-3 flex items-center justify-between">
                <span>Canlı Liderlik Cədvəli</span>
                <span className="text-[10px] text-[#8a8680]">{participants.length} Oyunçu</span>
              </h3>

              {renderLeaderboardList()}
            </div>
          </div>
        </section>

        {/* Right Panel: Monaco Editor (Top 62%) & Docked Terminal (Bottom 38%) */}
        <section className="flex-1 flex flex-col bg-[#181715] overflow-hidden">
          <div className="h-[62%] flex flex-col border-b border-white/[0.08] relative">
            <div className="h-10 bg-[#21201d] px-4 flex items-center justify-between border-b border-white/[0.08]">
              <div className="flex items-center space-x-2">
                <Code2 className="w-3.5 h-3.5 text-[#81b64c]" />
                <span className="text-xs font-mono text-white font-semibold">
                  solution_{activeQuestionIndex + 1}.py
                </span>
                <span className="text-[10px] font-mono text-[#bababa] hidden sm:inline">
                  • Ctrl+Enter ilə yoxla
                </span>
              </div>

              <div className="flex items-center space-x-2.5">
                <button
                  type="button"
                  onClick={handleSubmitCode}
                  disabled={isSubmitting || status !== 'active' || isDisqualified}
                  className="flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-[#2a2825] hover:bg-[#33302c] border border-white/[0.08] text-[#8fc458] text-[11px] font-mono font-bold transition-all disabled:opacity-40"
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>▶ Test Et</span>
                </button>

                <button
                  type="button"
                  onClick={handleResetCode}
                  title="Başlanğıc koda geri qaytar"
                  className="flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-[#2a2825] hover:bg-[#33302c] border border-white/[0.08] text-[#bababa] hover:text-white text-[11px] font-mono transition-all"
                >
                  <RotateCcw className="w-3 h-3 text-[#81b64c]" />
                  <span>Kodu Sıfırla</span>
                </button>
              </div>
            </div>

            <div className="flex-1 relative">
              <Editor
                height="100%"
                defaultLanguage="python"
                theme="vs-dark"
                value={currentCode}
                onChange={handleEditorChange}
                onMount={handleEditorDidMount}
                loading={
                  <div className="flex flex-col items-center justify-center h-full text-[#bababa] font-mono text-xs space-y-2">
                    <div className="w-5 h-5 border-2 border-[#81b64c]/30 border-t-[#81b64c] rounded-full animate-spin" />
                    <span>Redaktor hazırlanır...</span>
                  </div>
                }
                options={{
                  minimap: { enabled: false },
                  fontSize: 14,
                  lineNumbers: 'on',
                  scrollBeyondLastLine: false,
                  automaticLayout: true,
                  tabSize: 4,
                  padding: { top: 12 },
                  renderLineHighlight: 'all',
                  fontFamily: '"JetBrains Mono", Consolas, Monaco, monospace',
                }}
              />
            </div>
          </div>

          <div className="h-[38%] flex flex-col bg-[#181715] p-2">
            {renderTerminalPanel()}
          </div>
        </section>
      </div>

      {/* STICKY BOTTOM ACTION BAR ON MOBILE (< 768px) */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#21201d]/95 backdrop-blur-md border-t border-white/[0.08] p-2.5 flex items-center space-x-2.5 shadow-2xl">
        <button
          type="button"
          onClick={handleSubmitCode}
          disabled={isSubmitting || status !== 'active' || isDisqualified}
          className="flex-1 py-3 px-3 rounded-xl font-extrabold text-xs uppercase tracking-wider bg-[#2a2825] hover:bg-[#33302c] border border-white/[0.08] active:translate-y-[1px] text-white flex items-center justify-center space-x-1.5 disabled:opacity-40 transition-all"
        >
          {isSubmitting ? (
            <>
              <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              <span>Yoxlanılır...</span>
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5 fill-current text-[#81b64c]" />
              <span>▶ Test Et</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={handleSubmitCode}
          disabled={isSubmitting || status !== 'active' || isDisqualified}
          className="flex-1 py-3 px-3 rounded-xl font-extrabold text-xs uppercase tracking-wider bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] active:translate-y-[1px] text-white flex items-center justify-center space-x-1.5 shadow-lg disabled:opacity-40 transition-all"
        >
          {isSubmitting ? (
            <>
              <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              <span>Göndərilir...</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>✓ Göndər</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
