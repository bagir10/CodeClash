import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  AZERBAIJAN_REGIONS,
  EDUCATION_OFFICES,
  MANUAL_OVERRIDE_OFFICES,
  getEducationOfficeByRegion,
} from '../utils/azerbaijanRegions';
import {
  API_URL,
  STORAGE_TOKEN_KEY,
  STORAGE_ACTIVE_EXAM_KEY,
  formatMMSS,
  formatDurationText,
  renderHighlightedPython,
  submissionStatusMeta,
  violationTypeToLabel,
} from '../utils/olympiadHelpers';
import {
  UserCheck,
  UserPlus,
  Clock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Play,
  RefreshCw,
  X,
  Lock,
  KeyRound,
  BookOpen,
  Building2,
  User,
  Maximize2,
  Ban,
} from 'lucide-react';

export default function OlympiadStudentPanel() {
  // Student session state
  const [studentToken, setStudentToken] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_TOKEN_KEY) || '';
    } catch {
      return '';
    }
  });
  const [student, setStudent] = useState(null);

  // Student Auth & Recovery forms state
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'register'
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authSuccess, setAuthSuccess] = useState('');
  const [loginUtis, setLoginUtis] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Forgot Password modal state
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotForm, setForgotForm] = useState({
    utis_code: '',
    email: '',
    phone: '',
    new_password: '',
  });
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState('');

  const [regForm, setRegForm] = useState({
    first_name: '',
    last_name: '',
    father_name: '',
    city: '',
    education_office: '',
    school: '',
    grade: '9',
    phone: '',
    email: '',
    utis_code: '',
    password: '',
  });
  const [citySearchOpen, setCitySearchOpen] = useState(false);
  const cityDropdownRef = useRef(null);

  // Student Multi-Exam Dashboard state
  const [examsList, setExamsList] = useState([]);
  const [examsLoading, setExamsLoading] = useState(false);
  const [examsError, setExamsError] = useState('');

  // Access Code Modal state
  const [selectedExamForEntry, setSelectedExamForEntry] = useState(null);
  const [accessCodeInput, setAccessCodeInput] = useState('');
  const [entryLoading, setEntryLoading] = useState(false);
  const [entryError, setEntryError] = useState('');

  // Active Exam + Anti-Cheat state
  const [examPhase, setExamPhase] = useState('list'); // 'list' | 'active' | 'summary'
  const [activeExam, setActiveExam] = useState(null);
  const [examQuestions, setExamQuestions] = useState([]);
  const [examAnswers, setExamAnswers] = useState({});
  const [currentQIndex, setCurrentQIndex] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [saveStatus, setSaveStatus] = useState('idle'); // 'idle' | 'saving' | 'saved' | 'error'
  const [saveError, setSaveError] = useState('');
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [isSubmittingExam, setIsSubmittingExam] = useState(false);
  const [examSummary, setExamSummary] = useState(null);

  // Anti-cheat violation & fullscreen state
  const [violationCount, setViolationCount] = useState(0);
  const [warningModal, setWarningModal] = useState(null); // { count, max, type }
  const [fullscreenBlocked, setFullscreenBlocked] = useState(false);
  const [fullscreenPromptReason, setFullscreenPromptReason] = useState('exit'); // 'exit' | 'resume'

  const answersRef = useRef(examAnswers);
  const saveTimerRef = useRef(null);
  const autoSubmittedRef = useRef(false);
  const wasFullscreenRef = useRef(false);
  const lastViolationAtRef = useRef(0);
  const isTerminatingRef = useRef(false);

  useEffect(() => {
    answersRef.current = examAnswers;
  }, [examAnswers]);

  useEffect(() => {
    const onDocClick = (e) => {
      if (cityDropdownRef.current && !cityDropdownRef.current.contains(e.target)) {
        setCitySearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const filteredRegions = useMemo(() => {
    const q = regForm.city.trim().toLowerCase();
    if (!q) return AZERBAIJAN_REGIONS;
    return AZERBAIJAN_REGIONS.filter((r) => r.toLowerCase().includes(q));
  }, [regForm.city]);

  const requestFullscreenSafe = useCallback(async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
        wasFullscreenRef.current = true;
        setFullscreenBlocked(false);
        return true;
      }
      if (document.fullscreenElement) {
        wasFullscreenRef.current = true;
        setFullscreenBlocked(false);
        return true;
      }
    } catch {
      // Browser may block without user gesture on F5 reload
    }
    return false;
  }, []);

  const exitFullscreenSafe = useCallback(() => {
    try {
      wasFullscreenRef.current = false;
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    } catch {
      // Ignore
    }
  }, []);

  // Fetch active exams list
  const fetchActiveExams = useCallback(async (overrideToken = null) => {
    const tok = overrideToken || studentToken;
    if (!tok) return;
    setExamsLoading(true);
    setExamsError('');
    try {
      const res = await fetch(`${API_URL}/api/olympiad/exams`, {
        headers: { Authorization: `Bearer ${tok}` },
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setExamsList(data.exams || []);
      } else {
        setExamsError(data.error || 'Aktiv imtahanlar yüklənmədi.');
      }
    } catch {
      setExamsError('Şəbəkə xətası: imtahan siyahısı yüklənmədi.');
    } finally {
      setExamsLoading(false);
    }
  }, [studentToken]);

  // Resume active exam on F5 reload if stored
  const resumeStoredSession = useCallback(
    async (tok, examId) => {
      if (!tok || !examId) return;
      try {
        const res = await fetch(`${API_URL}/api/olympiad/exams/${examId}/session`, {
          headers: { Authorization: `Bearer ${tok}` },
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          localStorage.removeItem(STORAGE_ACTIVE_EXAM_KEY);
          return;
        }

        setActiveExam(data.exam || null);

        if (data.status && data.status !== 'in_progress') {
          localStorage.removeItem(STORAGE_ACTIVE_EXAM_KEY);
          setExamSummary({
            submission: data.submission,
            review: data.review || null,
            exam: data.exam,
          });
          setExamPhase('summary');
          return;
        }

        setExamQuestions(data.questions || []);
        setExamAnswers(data.submission?.answers || {});
        setViolationCount(data.submission?.violation_count || 0);
        setCurrentQIndex(0);
        setRemainingSeconds(data.remaining_seconds || 0);
        setSaveStatus('saved');
        isTerminatingRef.current = false;
        autoSubmittedRef.current = false;
        setExamPhase('active');

        const enteredFs = await requestFullscreenSafe();
        if (!enteredFs && !document.fullscreenElement) {
          setFullscreenPromptReason('resume');
          setFullscreenBlocked(true);
        }
      } catch {
        // Ignore transient network error
      }
    },
    [requestFullscreenSafe]
  );

  // Restore Student Session on mount
  useEffect(() => {
    if (!studentToken) return;
    let cancelled = false;

    async function restoreStudentSession() {
      try {
        const res = await fetch(`${API_URL}/api/olympiad/me`, {
          headers: { Authorization: `Bearer ${studentToken}` },
        });
        const data = await res.json();
        if (cancelled) return;

        if (res.ok && data?.success && data.student) {
          setStudent(data.student);
          fetchActiveExams(studentToken);
          const storedExamId = localStorage.getItem(STORAGE_ACTIVE_EXAM_KEY);
          if (storedExamId) {
            resumeStoredSession(studentToken, storedExamId);
          }
        } else if (res.status === 401) {
          localStorage.removeItem(STORAGE_TOKEN_KEY);
          localStorage.removeItem(STORAGE_ACTIVE_EXAM_KEY);
          setStudentToken('');
          setStudent(null);
        }
      } catch {
        // Ignore transient failure
      }
    }

    restoreStudentSession();
    return () => {
      cancelled = true;
    };
  }, [studentToken, fetchActiveExams, resumeStoredSession]);

  // Student Login / Register / Forgot Password handlers
  const handleStudentLogin = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    setAuthLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/olympiad/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ utis_code: loginUtis, password: loginPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setAuthError(data?.error || `Giriş xətası (HTTP ${res.status})`);
      } else {
        localStorage.setItem(STORAGE_TOKEN_KEY, data.token);
        setStudentToken(data.token);
        setStudent(data.student);
        setExamPhase('list');
        fetchActiveExams(data.token);
      }
    } catch (err) {
      setAuthError(
        err?.message ? `Şəbəkə xətası: ${err.message}` : 'Serverlə əlaqə yaradılmadı.'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleStudentRegister = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    setAuthLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/olympiad/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...regForm,
          grade: parseInt(String(regForm.grade), 10),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setAuthError(data?.error || `Qeydiyyat xətası (HTTP ${res.status})`);
      } else {
        localStorage.setItem(STORAGE_TOKEN_KEY, data.token);
        setStudentToken(data.token);
        setStudent(data.student);
        setExamPhase('list');
        fetchActiveExams(data.token);
      }
    } catch (err) {
      setAuthError(
        err?.message ? `Şəbəkə xətası: ${err.message}` : 'Serverlə əlaqə yaradılmadı.'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleStudentForgotSubmit = async (e) => {
    e.preventDefault();
    setForgotError('');
    setForgotLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/olympiad/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(forgotForm),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setForgotError(data?.error || 'Daxil edilən məlumatlar uyğun gəlmir');
        return;
      }
      setShowForgotModal(false);
      setForgotForm({ utis_code: '', email: '', phone: '', new_password: '' });
      setAuthError('');
      setAuthSuccess(data.message || 'Şifrəniz uğurla yeniləndi');
    } catch {
      setForgotError('Şəbəkə xətası baş verdi.');
    } finally {
      setForgotLoading(false);
    }
  };

  const handleStudentLogout = () => {
    exitFullscreenSafe();
    localStorage.removeItem(STORAGE_TOKEN_KEY);
    localStorage.removeItem(STORAGE_ACTIVE_EXAM_KEY);
    setStudentToken('');
    setStudent(null);
    setExamsList([]);
    setActiveExam(null);
    setExamPhase('list');
    setExamQuestions([]);
    setExamAnswers({});
    setExamSummary(null);
    setWarningModal(null);
    setFullscreenBlocked(false);
    autoSubmittedRef.current = false;
  };

  // Enter Exam via Access Code Modal
  const handleEnterExam = async (e) => {
    e.preventDefault();
    if (!selectedExamForEntry || !studentToken) return;
    setEntryError('');
    setEntryLoading(true);

    // Request fullscreen synchronously inside the click/submit gesture!
    await requestFullscreenSafe();

    try {
      const res = await fetch(`${API_URL}/api/olympiad/exams/${selectedExamForEntry.id}/enter`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${studentToken}`,
        },
        body: JSON.stringify({ access_code: accessCodeInput }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        exitFullscreenSafe();
        const errMsg = [data?.error || `İmtahana daxil olmaq mümkün olmadı (HTTP ${res.status})`, data?.details || '']
          .filter(Boolean)
          .join(' ');
        setEntryError(errMsg);
        return;
      }

      if (data.alreadyFinished && data.submission) {
        exitFullscreenSafe();
        localStorage.removeItem(STORAGE_ACTIVE_EXAM_KEY);
        setSelectedExamForEntry(null);
        setAccessCodeInput('');
        setExamSummary({
          submission: data.submission,
          review: data.review || null,
          exam: data.exam || selectedExamForEntry,
        });
        setExamPhase('summary');
        fetchActiveExams();
        return;
      }

      localStorage.setItem(STORAGE_ACTIVE_EXAM_KEY, data.exam.id);
      setSelectedExamForEntry(null);
      setAccessCodeInput('');
      setActiveExam(data.exam);
      setExamQuestions(data.questions || []);
      setExamAnswers(data.submission?.answers || {});
      setViolationCount(data.submission?.violation_count || 0);
      setCurrentQIndex(0);
      setRemainingSeconds(data.remaining_seconds || 0);
      setSaveStatus('saved');
      setSaveError('');
      setWarningModal(null);
      setFullscreenBlocked(false);
      isTerminatingRef.current = false;
      autoSubmittedRef.current = false;
      setExamPhase('active');
    } catch (err) {
      exitFullscreenSafe();
      setEntryError(err?.message ? `Şəbəkə xətası: ${err.message}` : 'Şəbəkə xətası: serverlə əlaqə yaradılmadı.');
    } finally {
      setEntryLoading(false);
    }
  };

  // Save Progress Helper
  const saveProgressToServer = useCallback(
    async (nextAnswers) => {
      if (!studentToken || !activeExam?.id || examPhase !== 'active') return;
      setSaveStatus('saving');
      setSaveError('');
      try {
        const res = await fetch(`${API_URL}/api/olympiad/exams/${activeExam.id}/save-progress`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${studentToken}`,
          },
          body: JSON.stringify({ answers: nextAnswers }),
        });
        const data = await res.json().catch(() => ({}));
        if (data?.expired && data.submission) {
          localStorage.removeItem(STORAGE_ACTIVE_EXAM_KEY);
          exitFullscreenSafe();
          setExamSummary({
            submission: data.submission,
            review: data.review || null,
            exam: activeExam,
          });
          setExamPhase('summary');
          fetchActiveExams();
          return;
        }
        if (res.ok && data.success) {
          setSaveStatus('saved');
          setSaveError('');
        } else {
          setSaveStatus('error');
          setSaveError(data?.error || `Yadda saxlama xətası (HTTP ${res.status})`);
        }
      } catch (err) {
        setSaveStatus('error');
        setSaveError(err?.message || 'Şəbəkə xətası: cavab saxlanılmadı.');
      }
    },
    [studentToken, activeExam, examPhase, exitFullscreenSafe, fetchActiveExams]
  );

  // Backup auto-save every 15 seconds while exam active
  useEffect(() => {
    if (examPhase !== 'active') return;
    const id = setInterval(() => {
      saveProgressToServer(answersRef.current);
    }, 15000);
    return () => clearInterval(id);
  }, [examPhase, saveProgressToServer]);

  // Final Submit (Manual or Timeout)
  const handleFinalSubmit = useCallback(
    async (reason = 'manual') => {
      if (!studentToken || !activeExam?.id || isSubmittingExam) return;
      if (reason === 'timeout' && autoSubmittedRef.current) return;
      if (reason === 'timeout') autoSubmittedRef.current = true;

      setIsSubmittingExam(true);
      setShowConfirmModal(false);

      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);

      try {
        const res = await fetch(`${API_URL}/api/olympiad/exams/${activeExam.id}/submit`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${studentToken}`,
          },
          body: JSON.stringify({
            answers: answersRef.current,
            reason,
          }),
        });
        const data = await res.json();
        if (res.ok && data.success) {
          localStorage.removeItem(STORAGE_ACTIVE_EXAM_KEY);
          exitFullscreenSafe();
          setWarningModal(null);
          setFullscreenBlocked(false);
          setExamSummary({
            submission: data.submission,
            review: data.review || null,
            exam: data.exam || activeExam,
          });
          setExamPhase('summary');
          fetchActiveExams();
        }
      } finally {
        setIsSubmittingExam(false);
      }
    },
    [studentToken, activeExam, isSubmittingExam, exitFullscreenSafe, fetchActiveExams]
  );

  // Active Exam Countdown Timer
  useEffect(() => {
    if (examPhase !== 'active') return;
    const id = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          handleFinalSubmit('timeout');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [examPhase, handleFinalSubmit]);

  // ===========================================================================
  // OLYMPIAD-GRADE ANTI-CHEAT ENGINE (Active During Exam)
  // ===========================================================================
  const recordViolation = useCallback(
    async (violationType) => {
      if (examPhase !== 'active' || !activeExam?.id || !studentToken || isTerminatingRef.current) {
        return;
      }

      const now = Date.now();
      // Cooldown prevents one Esc / Alt+Tab from triggering duplicate blur + fullscreen + visibility counts
      if (now - lastViolationAtRef.current < 1200) {
        return;
      }
      lastViolationAtRef.current = now;

      try {
        const res = await fetch(`${API_URL}/api/olympiad/exams/${activeExam.id}/violation`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${studentToken}`,
          },
          body: JSON.stringify({
            type: violationType,
            answers: answersRef.current,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) return;

        setViolationCount(data.violation_count || 0);

        if (data.terminated) {
          isTerminatingRef.current = true;
          localStorage.removeItem(STORAGE_ACTIVE_EXAM_KEY);
          exitFullscreenSafe();
          setWarningModal(null);
          setFullscreenBlocked(false);
          setExamSummary({
            submission: data.submission,
            review: data.review || null,
            exam: data.exam || activeExam,
          });
          setExamPhase('summary');
          fetchActiveExams();
        } else {
          setWarningModal({
            count: data.violation_count,
            max: data.max_violations || activeExam.max_violations || 3,
            type: violationType,
          });
        }
      } catch {
        // Non-fatal
      }
    },
    [examPhase, activeExam, studentToken, exitFullscreenSafe, fetchActiveExams]
  );

  // Listeners: Fullscreen exit, visibilitychange, window.blur, copy/paste/contextmenu/DevTools shortcuts
  useEffect(() => {
    if (examPhase !== 'active') return;

    const onFullscreenChange = () => {
      if (document.fullscreenElement) {
        wasFullscreenRef.current = true;
        setFullscreenBlocked(false);
      } else if (wasFullscreenRef.current && !isTerminatingRef.current) {
        setFullscreenPromptReason('exit');
        setFullscreenBlocked(true);
        recordViolation('fullscreen_exit');
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        recordViolation('tab_switch');
      }
    };

    const onWindowBlur = () => {
      recordViolation('window_blur');
    };

    const preventDefaultEvent = (e) => {
      e.preventDefault();
      return false;
    };

    const onKeyDown = (e) => {
      const key = String(e.key || '').toUpperCase();
      const ctrlOrMeta = e.ctrlKey || e.metaKey;
      const isDevTools =
        key === 'F12' ||
        key === 'PRINTSCREEN' ||
        (ctrlOrMeta && e.shiftKey && (key === 'I' || key === 'J' || key === 'C')) ||
        (ctrlOrMeta && (key === 'U' || key === 'C' || key === 'V' || key === 'X'));

      if (isDevTools) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('contextmenu', preventDefaultEvent);
    document.addEventListener('copy', preventDefaultEvent);
    document.addEventListener('cut', preventDefaultEvent);
    document.addEventListener('paste', preventDefaultEvent);
    window.addEventListener('keydown', onKeyDown, true);

    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('contextmenu', preventDefaultEvent);
      document.removeEventListener('copy', preventDefaultEvent);
      document.removeEventListener('cut', preventDefaultEvent);
      document.removeEventListener('paste', preventDefaultEvent);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [examPhase, recordViolation]);

  const handleSelectOption = (questionId, optionKey) => {
    if (examPhase !== 'active' || fullscreenBlocked) return;
    const next = { ...examAnswers, [questionId]: optionKey };
    setExamAnswers(next);
    setSaveStatus('saving');

    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      saveProgressToServer(next);
    }, 500);
  };

  const handleOpenAnswerChange = (questionId, textValue) => {
    if (examPhase !== 'active' || fullscreenBlocked) return;
    const next = { ...examAnswers };
    if (String(textValue).trim().length > 0) {
      next[questionId] = textValue;
    } else {
      delete next[questionId];
    }
    setExamAnswers(next);
    setSaveStatus('saving');

    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      saveProgressToServer(next);
    }, 550);
  };

  const handleOpenAnswerBlur = () => {
    if (examPhase !== 'active') return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveProgressToServer(answersRef.current);
  };

  const activeQuestion = examQuestions[currentQIndex] || null;
  const answeredCount = Object.values(examAnswers).filter(
    (v) => String(v ?? '').trim().length > 0
  ).length;

  // ===========================================================================
  // RENDER: NOT LOGGED IN (Auth + Registration + Forgot Password Modal)
  // ===========================================================================
  if (!student) {
    return (
      <>
        <div className="max-w-3xl mx-auto bg-[#21201d] border border-white/[0.08] rounded-2xl p-6 shadow-xl space-y-6">
          <div className="grid grid-cols-2 gap-2 bg-[#181715] p-1.5 rounded-xl border border-white/[0.08]">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setAuthError('');
                setAuthSuccess('');
              }}
              className={`py-2.5 rounded-lg text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 transition-all ${
                authMode === 'login'
                  ? 'bg-[#81b64c] text-white border-b-2 border-[#5d8734]'
                  : 'text-[#bababa] hover:text-white'
              }`}
            >
              <UserCheck className="w-4 h-4" />
              <span>Giriş (UTİS Kodu)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('register');
                setAuthError('');
                setAuthSuccess('');
              }}
              className={`py-2.5 rounded-lg text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 transition-all ${
                authMode === 'register'
                  ? 'bg-[#81b64c] text-white border-b-2 border-[#5d8734]'
                  : 'text-[#bababa] hover:text-white'
              }`}
            >
              <UserPlus className="w-4 h-4" />
              <span>Yeni Qeydiyyat</span>
            </button>
          </div>

          {authSuccess && (
            <div className="p-3.5 rounded-xl bg-[#81b64c]/15 border border-[#81b64c]/50 text-[#8fc458] text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{authSuccess}</span>
            </div>
          )}

          {authError && (
            <div className="p-3.5 rounded-xl bg-rose-950/60 border border-rose-500/50 text-rose-200 text-xs font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{authError}</span>
            </div>
          )}

          {authMode === 'login' ? (
            <form onSubmit={handleStudentLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#bababa] mb-1.5">
                  UTİS Kodu
                </label>
                <input
                  type="text"
                  inputMode="text"
                  maxLength={20}
                  required
                  value={loginUtis}
                  onChange={(e) => setLoginUtis(e.target.value.replace(/[^a-zA-Z0-9]/g, ''))}
                  placeholder="1234567"
                  className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-4 py-3 text-sm font-mono text-white focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#bababa] mb-1.5">Şifrə</label>
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••"
                  className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-4 py-3 text-sm text-white focus:outline-none"
                />
                <div className="flex justify-end mt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setForgotError('');
                      setShowForgotModal(true);
                    }}
                    className="text-xs font-bold text-[#8fc458] hover:underline flex items-center gap-1"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Şifrəmi unutdum?</span>
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-3.5 rounded-xl font-extrabold text-sm uppercase tracking-wider bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] active:translate-y-[1px] text-white transition-all disabled:opacity-50"
              >
                {authLoading ? 'Yoxlanılır...' : 'Daxil Ol'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleStudentRegister} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#bababa] mb-1.5">Ad *</label>
                  <input
                    type="text"
                    required
                    value={regForm.first_name}
                    onChange={(e) => setRegForm({ ...regForm, first_name: e.target.value })}
                    placeholder="Əli"
                    className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#bababa] mb-1.5">Soyad *</label>
                  <input
                    type="text"
                    required
                    value={regForm.last_name}
                    onChange={(e) => setRegForm({ ...regForm, last_name: e.target.value })}
                    placeholder="Məmmədov"
                    className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#bababa] mb-1.5">
                    Ata adı *
                  </label>
                  <input
                    type="text"
                    required
                    value={regForm.father_name}
                    onChange={(e) => setRegForm({ ...regForm, father_name: e.target.value })}
                    placeholder="Vəli"
                    className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div ref={cityDropdownRef} className="relative">
                  <label className="block text-xs font-bold text-[#bababa] mb-1.5">
                    Şəhər / Rayon *
                  </label>
                  <input
                    type="text"
                    required
                    value={regForm.city}
                    onFocus={() => setCitySearchOpen(true)}
                    onChange={(e) => {
                      const nextCity = e.target.value;
                      const matchedOffice = getEducationOfficeByRegion(nextCity);
                      setRegForm((prev) => ({
                        ...prev,
                        city: nextCity,
                        education_office:
                          matchedOffice && !MANUAL_OVERRIDE_OFFICES.has(prev.education_office)
                            ? matchedOffice
                            : prev.education_office,
                      }));
                      setCitySearchOpen(true);
                    }}
                    placeholder="Axtar və ya yaz (məs: Bakı)"
                    className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
                  />
                  {citySearchOpen && filteredRegions.length > 0 && (
                    <div className="absolute left-0 right-0 mt-1 max-h-48 overflow-y-auto bg-[#181715] border border-white/[0.08] rounded-xl shadow-2xl z-30">
                      {filteredRegions.map((region) => (
                        <button
                          key={region}
                          type="button"
                          onClick={() => {
                            const matchedOffice = getEducationOfficeByRegion(region);
                            setRegForm((prev) => ({
                              ...prev,
                              city: region,
                              education_office:
                                matchedOffice && !MANUAL_OVERRIDE_OFFICES.has(prev.education_office)
                                  ? matchedOffice
                                  : prev.education_office,
                            }));
                            setCitySearchOpen(false);
                          }}
                          className="w-full text-left px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#2a2825] hover:text-[#8fc458] transition-colors"
                        >
                          {region}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#bababa] mb-1.5">
                    Tabe olduğu qurum (Regional Təhsil İdarəsi) *
                  </label>
                  <select
                    required
                    value={regForm.education_office}
                    onChange={(e) => setRegForm({ ...regForm, education_office: e.target.value })}
                    className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
                  >
                    <option value="">Təhsil idarəsini seçin...</option>
                    {EDUCATION_OFFICES.map((office) => (
                      <option key={office} value={office}>
                        {office}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#bababa] mb-1.5">
                  Məktəb adı / nömrəsi *
                </label>
                <input
                  type="text"
                  required
                  value={regForm.school}
                  onChange={(e) => setRegForm({ ...regForm, school: e.target.value })}
                  placeholder="Məs: Bakı 132-134 nömrəli məktəb"
                  className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#bababa] mb-1.5">Sinif *</label>
                  <select
                    value={regForm.grade}
                    onChange={(e) => setRegForm({ ...regForm, grade: e.target.value })}
                    className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
                  >
                    {[6, 7, 8, 9, 10, 11].map((g) => (
                      <option key={g} value={String(g)}>
                        {g}-cı sinif
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#bababa] mb-1.5">
                    Telefon nömrəsi *
                  </label>
                  <input
                    type="tel"
                    required
                    value={regForm.phone}
                    onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })}
                    placeholder="+994 50 123 45 67"
                    className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#bababa] mb-1.5">Email *</label>
                  <input
                    type="email"
                    required
                    value={regForm.email}
                    onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                    placeholder="shagird@mail.az"
                    className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#bababa] mb-1.5">
                    UTİS kodu (Məktəb / Şagird ID-si) *
                  </label>
                  <input
                    type="text"
                    inputMode="text"
                    maxLength={20}
                    required
                    value={regForm.utis_code}
                    onChange={(e) =>
                      setRegForm({
                        ...regForm,
                        utis_code: e.target.value.replace(/[^a-zA-Z0-9]/g, ''),
                      })
                    }
                    placeholder="1234567"
                    className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#bababa] mb-1.5">
                    Şifrə (min. 4 simvol) *
                  </label>
                  <input
                    type="password"
                    minLength={4}
                    required
                    value={regForm.password}
                    onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                    placeholder="••••••"
                    className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-3.5 rounded-xl font-extrabold text-sm uppercase tracking-wider bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] active:translate-y-[1px] text-white transition-all disabled:opacity-50"
              >
                {authLoading ? 'Qeydiyyat Aparılır...' : 'Qeydiyyatı Tamamla'}
              </button>
            </form>
          )}
        </div>

        {/* Student Forgot Password Modal */}
        {showForgotModal && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                <h3 className="text-base font-black text-white flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-[#81b64c]" />
                  <span>Şifrə Bərpası (Şagird)</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setShowForgotModal(false)}
                  className="p-1.5 rounded-lg bg-[#2a2825] text-[#bababa] hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {forgotError && (
                <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/50 text-rose-200 text-xs font-bold">
                  {forgotError}
                </div>
              )}

              <form onSubmit={handleStudentForgotSubmit} className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-[#bababa] mb-1">
                    UTİS kodu *
                  </label>
                  <input
                    type="text"
                    inputMode="text"
                    maxLength={20}
                    required
                    value={forgotForm.utis_code}
                    onChange={(e) =>
                      setForgotForm({
                        ...forgotForm,
                        utis_code: e.target.value.replace(/[^a-zA-Z0-9]/g, ''),
                      })
                    }
                    placeholder="1234567"
                    className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#bababa] mb-1">
                    Qeydiyyat Email-i *
                  </label>
                  <input
                    type="email"
                    required
                    value={forgotForm.email}
                    onChange={(e) => setForgotForm({ ...forgotForm, email: e.target.value })}
                    placeholder="shagird@mail.az"
                    className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#bababa] mb-1">
                    Qeydiyyat Telefon Nömrəsi *
                  </label>
                  <input
                    type="tel"
                    required
                    value={forgotForm.phone}
                    onChange={(e) => setForgotForm({ ...forgotForm, phone: e.target.value })}
                    placeholder="+994 50 123 45 67"
                    className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#bababa] mb-1">
                    Yeni şifrə (min. 4 simvol) *
                  </label>
                  <input
                    type="password"
                    minLength={4}
                    required
                    value={forgotForm.new_password}
                    onChange={(e) =>
                      setForgotForm({ ...forgotForm, new_password: e.target.value })
                    }
                    placeholder="••••••"
                    className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowForgotModal(false)}
                    className="px-4 py-2.5 rounded-xl bg-[#2a2825] border border-white/[0.08] text-xs font-bold text-white"
                  >
                    Ləğv et
                  </button>
                  <button
                    type="submit"
                    disabled={forgotLoading}
                    className="px-5 py-2.5 rounded-xl bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] text-xs font-extrabold text-white disabled:opacity-50"
                  >
                    {forgotLoading ? 'Yenilənir...' : 'Şifrəni Yenilə'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </>
    );
  }

  // ===========================================================================
  // RENDER: LOGGED-IN STUDENT FLOW (Exam Cards List -> Active Exam -> Summary)
  // ===========================================================================
  return (
    <div className="space-y-5">
      {/* Compact Logged-in Student Header (Hidden during active fullscreen exam lock if needed, kept compact) */}
      {examPhase !== 'active' && (
        <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#81b64c]/20 border border-[#81b64c]/50 flex items-center justify-center text-[#8fc458] font-black text-sm shrink-0">
              {student.first_name?.charAt(0)}
              {student.last_name?.charAt(0)}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-white truncate">
                {student.first_name} {student.last_name} {student.father_name}
              </div>
              <div className="text-[11px] font-mono text-[#bababa] truncate">
                UTİS: <span className="text-[#8fc458]">{student.utis_code}</span> •{' '}
                {student.city} • {student.school} ({student.grade}-ci sinif)
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {examPhase === 'summary' && (
              <button
                type="button"
                onClick={() => {
                  setExamSummary(null);
                  setExamPhase('list');
                  fetchActiveExams();
                }}
                className="px-3.5 py-2 rounded-lg bg-[#2a2825] hover:bg-[#33302c] border border-white/[0.08] text-xs font-bold text-white flex items-center gap-1.5"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>İmtahanlara Qayıt</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleStudentLogout}
              className="px-3.5 py-2 rounded-lg bg-[#2a2825] hover:bg-[#181715] border border-white/[0.08] text-xs font-bold text-rose-400 flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Çıxış</span>
            </button>
          </div>
        </div>
      )}

      {/* PHASE 1: ACTIVE EXAMS CARDS DASHBOARD */}
      {examPhase === 'list' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-black text-white">Aktiv İmtahanlar</h2>
            <button
              type="button"
              onClick={() => fetchActiveExams()}
              className="px-3.5 py-2 rounded-xl bg-[#21201d] hover:bg-[#33302c] border border-white/[0.08] text-xs font-bold text-white flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${examsLoading ? 'animate-spin' : ''}`} />
              <span>Yenilə</span>
            </button>
          </div>

          {examsError && (
            <div className="p-4 rounded-xl bg-rose-950/60 border border-rose-500/50 text-rose-200 text-xs font-bold">
              {examsError}
            </div>
          )}

          {examsList.length === 0 && !examsLoading ? (
            <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl p-10 text-center space-y-2">
              <BookOpen className="w-8 h-8 text-[#bababa] mx-auto opacity-70" />
              <div className="text-sm font-bold text-white">
                Hazırda aktiv imtahan mövcud deyil
              </div>
              <p className="text-xs text-[#bababa]">
                Müəlliminiz yeni imtahan aktiv etdikdə burada görünəcək.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {examsList.map((exam) => {
                const sub = exam.my_submission;
                const statusInfo = sub ? submissionStatusMeta(sub.status) : null;
                const isInProgress = sub?.status === 'in_progress';
                const isDone = sub && sub.status !== 'in_progress';

                return (
                  <div
                    key={exam.id}
                    className="bg-[#21201d] border border-white/[0.08] hover:border-[#81b64c]/45 rounded-2xl p-5 flex flex-col justify-between gap-4 transition-all shadow-lg"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <span className="px-2.5 py-1 rounded-lg bg-[#81b64c]/15 border border-[#81b64c]/40 text-[#8fc458] text-[11px] font-extrabold">
                          {exam.subject || 'İnformatika'}
                        </span>
                        {statusInfo && (
                          <span
                            className={`px-2.5 py-1 rounded-lg border text-[10px] font-extrabold ${statusInfo.badgeClass}`}
                          >
                            {statusInfo.label}
                          </span>
                        )}
                      </div>

                      <h3 className="text-base font-black text-white leading-snug">
                        {exam.title}
                      </h3>

                      {exam.description && (
                        <p className="text-xs text-[#bababa] line-clamp-2">{exam.description}</p>
                      )}

                      <div className="space-y-1.5 text-xs text-[#bababa] pt-1">
                        {exam.school_name && (
                          <div className="flex items-center gap-2">
                            <Building2 className="w-3.5 h-3.5 text-[#81b64c] shrink-0" />
                            <span className="truncate">{exam.school_name}</span>
                          </div>
                        )}
                        <div className="flex items-center gap-2">
                          <User className="w-3.5 h-3.5 text-[#81b64c] shrink-0" />
                          <span className="truncate">Müəllim: {exam.teacher_name}</span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-2">
                        <div className="bg-[#2a2825] border border-white/[0.08] rounded-xl px-3 py-2 text-center">
                          <span className="text-[10px] uppercase text-[#bababa] block">
                            Suallar
                          </span>
                          <span className="text-sm font-black font-mono text-white">
                            {exam.question_count} Sual
                          </span>
                        </div>
                        <div className="bg-[#2a2825] border border-white/[0.08] rounded-xl px-3 py-2 text-center">
                          <span className="text-[10px] uppercase text-[#bababa] block">
                            Müddət
                          </span>
                          <span className="text-sm font-black font-mono text-[#8fc458]">
                            {exam.duration_minutes} dəq
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setEntryError('');
                        setAccessCodeInput('');
                        setSelectedExamForEntry(exam);
                      }}
                      className={`w-full py-3 rounded-xl font-extrabold text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2 ${
                        isDone
                          ? 'bg-[#2a2825] hover:bg-[#33302c] border border-white/[0.08] text-[#bababa]'
                          : 'bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] active:translate-y-[1px] text-white'
                      }`}
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>
                        {isInProgress
                          ? 'İmtahana Davam Et'
                          : isDone
                          ? 'İmtahana Qoşul (Bitirilib)'
                          : 'İmtahana Qoşul'}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Access Code Modal */}
          {selectedExamForEntry && (
            <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
                <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                  <h3 className="text-base font-black text-white flex items-center gap-2">
                    <Lock className="w-4 h-4 text-[#81b64c]" />
                    <span>Giriş kodunu daxil edin</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setSelectedExamForEntry(null)}
                    className="p-1.5 rounded-lg bg-[#2a2825] text-[#bababa] hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="bg-[#2a2825] border border-white/[0.08] rounded-xl p-3 text-xs space-y-1">
                  <div className="font-bold text-white">{selectedExamForEntry.title}</div>
                  <div className="text-[#bababa]">
                    Müddət: {selectedExamForEntry.duration_minutes} dəqiqə • Maks. pozuntu:{' '}
                    {selectedExamForEntry.max_violations || 3}
                  </div>
                </div>

                {entryError && (
                  <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/50 text-rose-200 text-xs font-bold flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{entryError}</span>
                  </div>
                )}

                <form onSubmit={handleEnterExam} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-[#bababa] mb-1.5">
                      İmtahan Giriş Kodu
                    </label>
                    <input
                      type="text"
                      required
                      autoFocus
                      value={accessCodeInput}
                      onChange={(e) => setAccessCodeInput(e.target.value.toUpperCase())}
                      placeholder="Məs: A9K4TX"
                      className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-4 py-3 text-base font-mono uppercase tracking-[0.2em] text-center text-[#8fc458] focus:outline-none"
                    />
                  </div>

                  <p className="text-[11px] text-[#bababa] leading-relaxed">
                    İmtahan tam ekran rejimində açılacaq. Tab dəyişdirmək, kopyalamaq və tam ekrandan
                    çıxmaq qayda pozuntusu kimi qeydə alınır.
                  </p>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedExamForEntry(null)}
                      className="px-4 py-2.5 rounded-xl bg-[#2a2825] border border-white/[0.08] text-xs font-bold text-white"
                    >
                      Ləğv et
                    </button>
                    <button
                      type="submit"
                      disabled={entryLoading}
                      className="px-5 py-2.5 rounded-xl bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] text-xs font-extrabold text-white disabled:opacity-50"
                    >
                      {entryLoading ? 'Yoxlanılır...' : 'İmtahana Başla'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* PHASE 2: ACTIVE EXAM WITH ANTI-CHEAT ENGINE */}
      {examPhase === 'active' && activeExam && (
        <div className="space-y-4 select-none">
          {/* Top Sticky Exam Bar with Timer, Violation Counter & Save Status */}
          <div className="sticky top-2 z-30 bg-[#181715]/95 backdrop-blur border border-white/[0.08] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-xl">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="px-3 py-1 rounded-lg bg-[#21201d] border border-white/[0.08] text-xs font-extrabold text-white">
                Sual {currentQIndex + 1} / {examQuestions.length}
              </span>
              <span className="text-xs font-mono text-[#bababa] hidden sm:inline">
                {answeredCount}/{examQuestions.length} cavablandırılıb
              </span>
              <span
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono font-bold flex items-center gap-1 ${
                  violationCount > 0
                    ? 'bg-rose-950/70 border-rose-500/60 text-rose-300'
                    : 'bg-[#2a2825] border-white/[0.08] text-[#bababa]'
                }`}
              >
                <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
                <span>
                  Pozuntu: {violationCount} / {activeExam.max_violations || 3}
                </span>
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <span
                className={`text-[11px] font-mono px-2.5 py-1 rounded-md border ${
                  saveStatus === 'saving'
                    ? 'text-amber-300 border-amber-500/40 bg-amber-950/30'
                    : saveStatus === 'error'
                    ? 'text-rose-300 border-rose-500/40 bg-rose-950/30'
                    : 'text-[#8fc458] border-[#81b64c]/40 bg-[#81b64c]/15'
                }`}
              >
                {saveStatus === 'saving'
                  ? 'Yadda saxlanır...'
                  : saveStatus === 'error'
                  ? saveError || 'Yadda saxlanılmadı'
                  : '✓ Yadda saxlanıldı'}
              </span>

              <div
                className={`px-3.5 py-1.5 rounded-xl border font-mono text-base font-black flex items-center gap-1.5 ${
                  remainingSeconds < 180
                    ? 'text-rose-300 bg-rose-950/70 border-rose-500/60 animate-pulse'
                    : 'text-white bg-[#2a2825] border-white/[0.08]'
                }`}
              >
                <Clock className="w-4 h-4 text-[#81b64c]" />
                <span>{formatMMSS(remainingSeconds)}</span>
              </div>

              <button
                type="button"
                onClick={() => setShowConfirmModal(true)}
                disabled={isSubmittingExam}
                className="px-4 py-2 rounded-xl font-extrabold text-xs uppercase tracking-wider bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] text-white"
              >
                ✓ İmtahanı Bitir
              </button>
            </div>
          </div>

          {/* Question & Navigator Split (Blurred if fullscreen exited) */}
          <div
            className={`grid grid-cols-1 lg:grid-cols-12 gap-5 transition-all ${
              fullscreenBlocked ? 'blur-lg pointer-events-none opacity-25' : ''
            }`}
          >
            {/* Main Question Card */}
            <div className="lg:col-span-8 bg-[#21201d] border border-white/[0.08] rounded-2xl p-6 space-y-5 shadow-lg">
              {activeQuestion && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-1 rounded-md bg-[#2a2825] border border-white/[0.08] text-xs font-bold text-[#8fc458]">
                        {activeQuestion.topic || activeExam.subject || 'Ümumi'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          activeQuestion.question_type === 'open'
                            ? 'bg-sky-950/60 border border-sky-500/40 text-sky-300'
                            : 'bg-[#2a2825] border border-white/[0.08] text-[#bababa]'
                        }`}
                      >
                        {activeQuestion.question_type === 'open' ? 'Açıq Sual' : 'Qapalı Sual'}
                      </span>
                    </div>
                    <span className="text-xs font-mono font-bold text-amber-300">
                      {activeQuestion.points} Bal
                    </span>
                  </div>

                  <div className="text-base font-semibold text-white leading-relaxed whitespace-pre-line select-none">
                    {activeQuestion.question_text}
                  </div>

                  {activeQuestion.code_snippet && (
                    <pre className="bg-[#181715] border border-white/[0.08] rounded-xl p-4 overflow-x-auto text-xs font-mono select-none">
                      <code>{renderHighlightedPython(activeQuestion.code_snippet)}</code>
                    </pre>
                  )}

                  {activeQuestion.question_type === 'open' ? (
                    <div className="pt-2 space-y-2">
                      <label className="block text-xs font-bold text-[#bababa]">
                        Cavabınız (Yalnız əl ilə yazın — yapışdırma qadağandır):
                      </label>
                      <textarea
                        rows={5}
                        value={examAnswers[activeQuestion.id] || ''}
                        onChange={(e) =>
                          handleOpenAnswerChange(activeQuestion.id, e.target.value)
                        }
                        onBlur={handleOpenAnswerBlur}
                        onPaste={(e) => e.preventDefault()}
                        onCopy={(e) => e.preventDefault()}
                        onCut={(e) => e.preventDefault()}
                        onDrop={(e) => e.preventDefault()}
                        placeholder="Cavabınızı buraya yazın..."
                        className="w-full bg-[#181715] border-2 border-white/[0.08] focus:border-[#81b64c] rounded-xl px-4 py-3 text-sm font-mono text-white focus:outline-none select-text"
                      />
                    </div>
                  ) : (
                    <div className="space-y-3 pt-2 select-none">
                      {(activeQuestion.display_options?.length
                        ? activeQuestion.display_options
                        : [
                            { key: 'A', text: activeQuestion.option_a },
                            { key: 'B', text: activeQuestion.option_b },
                            { key: 'C', text: activeQuestion.option_c },
                            { key: 'D', text: activeQuestion.option_d },
                          ]
                      ).map((opt, displayIdx) => {
                        const displayLetter = ['A', 'B', 'C', 'D'][displayIdx] || opt.key;
                        const isSelected = examAnswers[activeQuestion.id] === opt.key;
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => handleSelectOption(activeQuestion.id, opt.key)}
                            className={`w-full text-left p-4 rounded-xl border-2 transition-all flex items-center gap-3.5 select-none ${
                              isSelected
                                ? 'bg-[#81b64c]/20 border-[#81b64c] text-white shadow-md'
                                : 'bg-[#2a2825] border-white/[0.08] hover:border-white/[0.16] text-[#e5e5e5]'
                            }`}
                          >
                            <span
                              className={`w-8 h-8 rounded-lg font-mono font-black text-sm flex items-center justify-center shrink-0 ${
                                isSelected
                                  ? 'bg-[#81b64c] text-white'
                                  : 'bg-[#21201d] text-[#bababa] border border-white/[0.08]'
                              }`}
                            >
                              {displayLetter}
                            </span>
                            <span className="text-sm font-medium whitespace-pre-wrap select-none">
                              {opt.text}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-4 border-t border-white/[0.08]">
                    <button
                      type="button"
                      disabled={currentQIndex === 0}
                      onClick={() => setCurrentQIndex((i) => Math.max(0, i - 1))}
                      className="px-4 py-2.5 rounded-xl bg-[#2a2825] hover:bg-[#181715] border border-white/[0.08] text-xs font-bold text-white disabled:opacity-35 flex items-center gap-1.5"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      <span>Əvvəlki</span>
                    </button>
                    <button
                      type="button"
                      disabled={currentQIndex >= examQuestions.length - 1}
                      onClick={() =>
                        setCurrentQIndex((i) => Math.min(examQuestions.length - 1, i + 1))
                      }
                      className="px-4 py-2.5 rounded-xl bg-[#81b64c] hover:bg-[#8fc458] border-b-2 border-[#5d8734] text-xs font-extrabold text-white disabled:opacity-35 flex items-center gap-1.5"
                    >
                      <span>Növbəti</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </>
              )}
            </div>

            {/* Question Navigator Grid */}
            <div className="lg:col-span-4 bg-[#21201d] border border-white/[0.08] rounded-2xl p-5 space-y-4 h-fit">
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                <span className="text-xs font-extrabold uppercase tracking-wider text-white">
                  Sual Naviqatoru
                </span>
                <span className="text-xs font-mono text-[#8fc458]">
                  {answeredCount}/{examQuestions.length}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-2">
                {examQuestions.map((q, idx) => {
                  const answered = String(examAnswers[q.id] ?? '').trim().length > 0;
                  const isCurrent = idx === currentQIndex;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setCurrentQIndex(idx)}
                      className={`py-2.5 rounded-lg font-mono text-xs font-black border transition-all ${
                        answered
                          ? 'bg-[#81b64c] border-[#5d8734] text-white'
                          : 'bg-[#2a2825] border-white/[0.08] text-[#bababa] hover:text-white'
                      } ${isCurrent ? 'ring-2 ring-white' : ''}`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Mandatory Fullscreen Blocking Modal */}
          {fullscreenBlocked && (
            <div className="fixed inset-0 z-[70] bg-black/90 backdrop-blur-md flex items-center justify-center p-4">
              <div className="bg-[#21201d] border-2 border-rose-500 rounded-2xl max-w-md w-full p-6 text-center space-y-5 shadow-2xl">
                <div className="w-16 h-16 rounded-2xl bg-rose-950/80 border-2 border-rose-500 mx-auto flex items-center justify-center text-rose-400">
                  <Maximize2 className="w-8 h-8" />
                </div>
                <h3 className="text-lg font-black text-white">
                  {fullscreenPromptReason === 'resume'
                    ? 'Tam Ekran Rejimini Bərpa Edin'
                    : 'Tam ekran rejimindən çıxdınız!'}
                </h3>
                <p className="text-xs text-rose-200 leading-relaxed font-semibold">
                  {fullscreenPromptReason === 'resume'
                    ? 'İmtahana davam etmək üçün tam ekran rejiminə qayıdın.'
                    : 'Tam ekran rejimindən çıxdınız! Bu qayda pozuntusu kimi qeydə alındı.'}
                </p>
                <div className="text-xs font-mono text-amber-300 font-bold">
                  Cari pozuntu: {violationCount} / {activeExam.max_violations || 3}
                </div>
                <button
                  type="button"
                  onClick={() => requestFullscreenSafe()}
                  className="w-full py-3.5 rounded-xl font-extrabold text-xs uppercase tracking-wider bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] text-white flex items-center justify-center gap-2"
                >
                  <Maximize2 className="w-4 h-4" />
                  <span>Tam ekrana qayıt</span>
                </button>
              </div>
            </div>
          )}

          {/* Anti-Cheat Violation Warning Modal */}
          {warningModal && !fullscreenBlocked && (
            <div className="fixed inset-0 z-[65] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-[#21201d] border-2 border-rose-500 rounded-2xl max-w-md w-full p-6 text-center space-y-4 shadow-2xl">
                <div className="w-14 h-14 rounded-xl bg-rose-950/80 border border-rose-500 mx-auto flex items-center justify-center text-rose-400 animate-pulse">
                  <ShieldAlert className="w-8 h-8" />
                </div>
                <h3 className="text-lg font-black text-rose-300 uppercase">
                  Qayda Pozuntusu Xəbərdarlığı!
                </h3>
                <div className="p-3.5 rounded-xl bg-[#181715] border border-rose-500/40 text-xs font-bold text-white space-y-1">
                  <div>Növ: {violationTypeToLabel(warningModal.type)}</div>
                  <div className="text-amber-300 font-mono text-sm">
                    Cari pozuntu: {warningModal.count} / {warningModal.max}
                  </div>
                </div>
                <p className="text-[11px] text-[#bababa] leading-relaxed">
                  Limitə çatdıqda imtahanınız avtomatik dayandırılacaq və mövcud cavablar
                  göndəriləcək.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setWarningModal(null);
                    requestFullscreenSafe();
                  }}
                  className="w-full py-3 rounded-xl font-extrabold text-xs uppercase bg-rose-600 hover:bg-rose-500 border-b-4 border-rose-800 text-white"
                >
                  Başa düşdüm, imtahana qayıt
                </button>
              </div>
            </div>
          )}

          {/* Early Submit Confirmation Modal */}
          {showConfirmModal && (
            <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
              <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl p-6 max-w-md w-full space-y-4 shadow-2xl">
                <h3 className="text-lg font-black text-white">
                  İmtahanı Bitirmək İstəyirsiniz?
                </h3>
                <p className="text-xs text-[#bababa] leading-relaxed">
                  Cavablandırılmış suallar:{' '}
                  <strong className="text-[#8fc458]">
                    {answeredCount} / {examQuestions.length}
                  </strong>
                  . Təsdiqlədikdən sonra cavabları dəyişmək mümkün olmayacaq.
                </p>
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowConfirmModal(false)}
                    className="px-4 py-2.5 rounded-xl bg-[#2a2825] border border-white/[0.08] text-xs font-bold text-white"
                  >
                    Geri Qayıt
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFinalSubmit('manual')}
                    disabled={isSubmittingExam}
                    className="px-5 py-2.5 rounded-xl bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] text-xs font-extrabold text-white"
                  >
                    {isSubmittingExam ? 'Göndərilir...' : 'Bəli, Təsdiqlə'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* PHASE 3: SUMMARY / TERMINATION SCREEN */}
      {examPhase === 'summary' && examSummary?.submission && (
        <div className="max-w-4xl mx-auto space-y-6">
          {examSummary.submission.status === 'terminated' && (
            <div className="bg-rose-950/40 border-2 border-rose-500 rounded-2xl p-6 text-center space-y-3 shadow-xl">
              <div className="w-14 h-14 rounded-full bg-rose-950/90 border border-rose-500 mx-auto flex items-center justify-center text-rose-400">
                <Ban className="w-7 h-7" />
              </div>
              <h2 className="text-lg font-black text-rose-300">
                Qayda pozuntusu limiti aşıldığı üçün imtahanınız avtomatik dayandırıldı
              </h2>
              <p className="text-xs text-rose-200">
                Qeydə alınan pozuntu sayı: {examSummary.submission.violation_count} /{' '}
                {examSummary.exam?.max_violations || 3}
              </p>
            </div>
          )}

          <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl p-6 space-y-5 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
              <h2 className="text-xl font-black text-white">
                {examSummary.exam?.title || 'Yekun İmtahan Nəticəsi'}
              </h2>
              <span
                className={`px-3 py-1.5 rounded-lg border text-xs font-extrabold ${
                  submissionStatusMeta(examSummary.submission.status).badgeClass
                }`}
              >
                {submissionStatusMeta(examSummary.submission.status).label}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="col-span-2 sm:col-span-1 bg-[#2a2825] border border-[#81b64c]/60 rounded-xl p-4 text-center">
                <span className="text-[11px] uppercase text-[#bababa] block">Toplam Bal</span>
                <span className="text-2xl font-black text-[#8fc458] font-mono">
                  {examSummary.submission.score}/{examSummary.submission.max_score}
                </span>
              </div>
              <div className="bg-[#2a2825] border border-white/[0.08] rounded-xl p-4 text-center">
                <span className="text-[11px] uppercase text-[#bababa] block">Qapalı Bal</span>
                <span className="text-2xl font-black text-white font-mono">
                  {examSummary.submission.closed_score ?? examSummary.submission.score}
                </span>
              </div>
              <div className="bg-[#2a2825] border border-white/[0.08] rounded-xl p-4 text-center">
                <span className="text-[11px] uppercase text-[#bababa] block">Düzgün</span>
                <span className="text-2xl font-black text-[#81b64c] font-mono">
                  {examSummary.submission.correct_count}
                </span>
              </div>
              <div className="bg-[#2a2825] border border-white/[0.08] rounded-xl p-4 text-center">
                <span className="text-[11px] uppercase text-[#bababa] block">Səhv</span>
                <span className="text-2xl font-black text-rose-400 font-mono">
                  {examSummary.submission.wrong_count}
                </span>
              </div>
              <div className="bg-[#2a2825] border border-white/[0.08] rounded-xl p-4 text-center">
                <span className="text-[11px] uppercase text-[#bababa] block">Müddət</span>
                <span className="text-sm font-black text-white font-mono mt-1.5 block">
                  {formatDurationText(examSummary.submission.duration_seconds)}
                </span>
              </div>
            </div>
          </div>

          {Array.isArray(examSummary.review) ? (
            <div className="space-y-3">
              {examSummary.review.map((item, idx) => (
                <div
                  key={item.id}
                  className={`bg-[#21201d] border rounded-2xl p-5 space-y-3 ${
                    item.question_type === 'open'
                      ? 'border-sky-500/40'
                      : item.is_correct
                      ? 'border-[#81b64c]/60'
                      : item.chosen_option
                      ? 'border-rose-500/50'
                      : 'border-white/[0.08]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-white">
                      Sual #{idx + 1} • {item.topic} (
                      {item.question_type === 'open' ? 'Açıq' : 'Qapalı'})
                    </span>
                    {item.question_type === 'open' ? (
                      <span className="text-xs font-bold text-sky-300">
                        {item.awarded_points !== null
                          ? `${item.awarded_points} / ${item.points} bal`
                          : 'Müəllim tərəfindən yoxlanılacaq'}
                      </span>
                    ) : item.is_correct ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-[#8fc458]">
                        <CheckCircle2 className="w-4 h-4" /> +{item.points} bal ({item.chosen_option})
                      </span>
                    ) : item.chosen_option ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-400">
                        <XCircle className="w-4 h-4" /> Səhv ({item.chosen_option} → Düzgün:{' '}
                        {item.correct_option})
                      </span>
                    ) : (
                      <span className="text-xs font-mono text-[#bababa]">
                        Boş (Düzgün: {item.correct_option})
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-white">{item.question_text}</p>
                  {item.code_snippet && (
                    <pre className="bg-[#181715] border border-white/[0.08] rounded-lg p-3 overflow-x-auto text-xs font-mono">
                      <code>{renderHighlightedPython(item.code_snippet)}</code>
                    </pre>
                  )}
                  {item.question_type === 'open' && item.chosen_option && (
                    <div className="bg-[#181715] border border-white/[0.08] rounded-lg p-3 text-xs font-mono text-[#e5e5e5] whitespace-pre-wrap">
                      <span className="text-[#bababa] block mb-1">Cavabınız:</span>
                      {item.chosen_option}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="bg-[#21201d] border border-white/[0.08] rounded-xl p-5 text-center text-xs text-[#bababa]">
              Cavabların təfərrüatlı yoxlanışı müəllim tərəfindən elan ediləcək.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
