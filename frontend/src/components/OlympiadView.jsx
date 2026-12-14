import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  AZERBAIJAN_REGIONS,
  EDUCATION_OFFICES,
  MANUAL_OVERRIDE_OFFICES,
  getEducationOfficeByRegion,
} from '../utils/azerbaijanRegions';
import { exportOlympiadWorkbook } from '../utils/olympiadExcelExport';
import {
  Trophy,
  UserCheck,
  UserPlus,
  Clock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Shield,
  FileSpreadsheet,
  Plus,
  Pencil,
  Trash2,
  Search,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Play,
  RefreshCw,
  Eye,
  X,
  Save,
  Lock,
} from 'lucide-react';

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/+$/, '');
const STORAGE_TOKEN_KEY = 'codeclash_olympiad_token';
const STORAGE_TEACHER_TOKEN_KEY = 'codeclash_olympiad_teacher_token';

function formatMMSS(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatDurationText(seconds) {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins} dəq ${secs} san`;
}

function createEmptyQuestionDraft(orderIndex = 1) {
  return {
    id: null,
    order_index: orderIndex,
    question_type: 'closed',
    topic: 'Alqoritmlər',
    points: 10,
    question_text: '',
    code_snippet: '',
    option_a: '',
    option_b: '',
    option_c: '',
    option_d: '',
    correct_option: 'A',
    correct_answer: '',
  };
}

function isOpenAnswerMatched(studentAns, expectedSpec) {
  const norm = String(studentAns ?? '').trim().toLowerCase();
  if (!norm) return false;
  const variants = String(expectedSpec ?? '')
    .split('|')
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);
  return variants.includes(norm);
}

function renderHighlightedPython(code) {
  if (!code) return null;
  const keywords = new Set([
    'def', 'return', 'if', 'elif', 'else', 'for', 'while', 'in', 'not',
    'and', 'or', 'True', 'False', 'None', 'import', 'from', 'as', 'pass',
    'break', 'continue', 'range', 'len', 'print',
  ]);
  return code.split('\n').map((line, lineIdx) => {
    const tokens = line.split(/(\s+|[()[\]{}:.,=+\-*/%<>!]+)/);
    return (
      <div key={lineIdx} className="leading-relaxed">
        <span className="inline-block w-7 text-right pr-3 select-none text-[#6e6b66]">
          {lineIdx + 1}
        </span>
        {tokens.map((tok, tokIdx) => {
          if (tok.startsWith('#')) {
            return (
              <span key={tokIdx} className="text-[#7e8c69] italic">
                {tok}
              </span>
            );
          }
          if (/^['"].*['"]$/.test(tok)) {
            return (
              <span key={tokIdx} className="text-[#a5d6a7]">
                {tok}
              </span>
            );
          }
          if (keywords.has(tok)) {
            return (
              <span key={tokIdx} className="text-[#8fc458] font-bold">
                {tok}
              </span>
            );
          }
          if (/^\d+$/.test(tok)) {
            return (
              <span key={tokIdx} className="text-amber-300">
                {tok}
              </span>
            );
          }
          return (
            <span key={tokIdx} className="text-[#e6e6e6]">
              {tok}
            </span>
          );
        })}
      </div>
    );
  });
}

export default function OlympiadView() {
  // Only 2 clean top tabs: 'student' (Şagird Girişi + Unified Exam Flow) and 'admin' (Müəllim Paneli)
  const [activeSubTab, setActiveSubTab] = useState('student');

  // Public status / window info
  const [olympiadStatus, setOlympiadStatus] = useState(null);
  const [untilStartSeconds, setUntilStartSeconds] = useState(0);

  // Student session state
  const [studentToken, setStudentToken] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_TOKEN_KEY) || '';
    } catch {
      return '';
    }
  });
  const [student, setStudent] = useState(null);
  const [attemptMeta, setAttemptMeta] = useState(null);

  // Student Auth forms state
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'register'
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [loginUtis, setLoginUtis] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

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

  // Unified Exam Arena state
  const [examPhase, setExamPhase] = useState('briefing'); // 'briefing' | 'active' | 'summary'
  const [examLoading, setExamLoading] = useState(false);
  const [examError, setExamError] = useState('');
  const [examQuestions, setExamQuestions] = useState([]);
  const [examAnswers, setExamAnswers] = useState({});
  const [currentQIndex, setCurrentQIndex] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [saveStatus, setSaveStatus] = useState('idle'); // 'idle' | 'saving' | 'saved' | 'error'
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [isSubmittingExam, setIsSubmittingExam] = useState(false);
  const [examSummary, setExamSummary] = useState(null);

  const answersRef = useRef(examAnswers);
  const saveTimerRef = useRef(null);
  const autoSubmittedRef = useRef(false);

  // Teacher Auth & Dashboard state
  const [teacherToken, setTeacherToken] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_TEACHER_TOKEN_KEY) || '';
    } catch {
      return '';
    }
  });
  const [teacher, setTeacher] = useState(null);
  const [teacherAuthMode, setTeacherAuthMode] = useState('login'); // 'login' | 'register'
  const [teacherAuthLoading, setTeacherAuthLoading] = useState(false);
  const [teacherAuthError, setTeacherAuthError] = useState('');
  const [teacherLoginForm, setTeacherLoginForm] = useState({ email: '', password: '' });
  const [teacherRegForm, setTeacherRegForm] = useState({
    first_name: '',
    last_name: '',
    school: '',
    email: '',
    password: '',
  });

  const [adminSubView, setAdminSubView] = useState('analytics'); // 'questions' | 'analytics'
  const [adminSchemaMissing, setAdminSchemaMissing] = useState(false);
  const [adminSettings, setAdminSettings] = useState({
    title: 'Respublika Məktəblərarası İnformatika Olimpiadası',
    window_start: '10:00',
    window_end: '18:00',
    duration_minutes: 60,
    is_active: true,
    show_results_immediately: true,
  });
  const [adminSettingsSaving, setAdminSettingsSaving] = useState(false);
  const [adminSettingsSavedMsg, setAdminSettingsSavedMsg] = useState('');
  const [adminQuestions, setAdminQuestions] = useState([]);
  const [questionDraft, setQuestionDraft] = useState(() => createEmptyQuestionDraft(1));
  const [questionSaving, setQuestionSaving] = useState(false);
  const [questionError, setQuestionError] = useState('');
  const [adminAnalytics, setAdminAnalytics] = useState(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [filterCity, setFilterCity] = useState('');
  const [filterEducationOffice, setFilterEducationOffice] = useState('');
  const [filterSchool, setFilterSchool] = useState('');
  const [filterGrade, setFilterGrade] = useState('');
  const [filterSearch, setFilterSearch] = useState('');
  const [selectedStudentRecord, setSelectedStudentRecord] = useState(null);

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

  const fetchPublicStatus = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/api/olympiad/status`);
      const data = await res.json();
      if (data?.success) {
        setOlympiadStatus(data);
        setUntilStartSeconds(data.secondsUntilStart || 0);
      }
    } catch {
      // Non-fatal network warning
    }
  }, []);

  useEffect(() => {
    fetchPublicStatus();
  }, [fetchPublicStatus]);

  // Start or Resume Exam
  const handleStartOrResumeExam = useCallback(
    async (overrideToken = null) => {
      const tok = overrideToken || studentToken;
      if (!tok) return;
      setExamError('');
      setExamLoading(true);
      autoSubmittedRef.current = false;

      try {
        const res = await fetch(`${API_URL}/api/olympiad/exam`, {
          headers: { Authorization: `Bearer ${tok}` },
        });
        const data = await res.json();

        if (!res.ok || !data.success) {
          setExamError(data.error || 'İmtahana başlamaq mümkün olmadı.');
          fetchPublicStatus();
          return;
        }

        setAttemptMeta(data.attempt || null);
        setExamQuestions(data.questions || []);

        if (data.status === 'submitted' || data.status === 'timeout') {
          setExamSummary({
            attempt: data.attempt,
            review: data.review || null,
            settings: data.settings,
          });
          setExamPhase('summary');
        } else {
          setExamAnswers(data.attempt?.answers || {});
          setCurrentQIndex(0);
          setRemainingSeconds(data.remaining_seconds || 0);
          setSaveStatus('saved');
          setExamPhase('active');
        }
      } catch {
        setExamError('İmtahan məlumatları yüklənərkən şəbəkə xətası baş verdi.');
      } finally {
        setExamLoading(false);
      }
    },
    [studentToken, fetchPublicStatus]
  );

  // Restore Student Session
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
          setAttemptMeta(data.attempt || null);
          setOlympiadStatus((prev) => ({ ...(prev || {}), ...data }));
          setUntilStartSeconds(data.secondsUntilStart || 0);

          if (data.attempt) {
            handleStartOrResumeExam(studentToken);
          }
        } else if (res.status === 401) {
          localStorage.removeItem(STORAGE_TOKEN_KEY);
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
  }, [studentToken, handleStartOrResumeExam]);

  // Pre-exam countdown tick when before_window
  useEffect(() => {
    if (olympiadStatus?.windowState !== 'before_window' || untilStartSeconds <= 0) return;
    const id = setInterval(() => {
      setUntilStartSeconds((prev) => {
        if (prev <= 1) {
          fetchPublicStatus();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [olympiadStatus?.windowState, untilStartSeconds, fetchPublicStatus]);

  // Student Authentication Handlers
  const handleStudentLogin = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/olympiad/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ utis_code: loginUtis, password: loginPassword }),
      });
      let data = {};
      try {
        data = await res.json();
      } catch {
        data = {};
      }
      if (!res.ok || !data.success) {
        const msg = data?.error
          ? [data.error, data.code ? `(Kod: ${data.code})` : '', data.details || '']
              .filter(Boolean)
              .join(' ')
          : `Giriş zamanı server xətası (HTTP ${res.status})`;
        setAuthError(msg);
      } else {
        localStorage.setItem(STORAGE_TOKEN_KEY, data.token);
        setStudentToken(data.token);
        setStudent(data.student);
        setAttemptMeta(data.attempt || null);
        setExamPhase('briefing');
        if (data.attempt) {
          handleStartOrResumeExam(data.token);
        }
      }
    } catch (err) {
      setAuthError(
        err?.message ? `Şəbəkə xətası: ${err.message}` : 'Serverlə əlaqə yaradılmadı. Yenidən cəhd edin.'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleStudentRegister = async (e) => {
    e.preventDefault();
    setAuthError('');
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
      let data = {};
      try {
        data = await res.json();
      } catch {
        data = {};
      }
      if (!res.ok || !data.success) {
        const msg = data?.error
          ? [data.error, data.code ? `(Kod: ${data.code})` : '', data.details || '']
              .filter(Boolean)
              .join(' ')
          : `Qeydiyyat zamanı server xətası (HTTP ${res.status})`;
        setAuthError(msg);
      } else {
        localStorage.setItem(STORAGE_TOKEN_KEY, data.token);
        setStudentToken(data.token);
        setStudent(data.student);
        setAttemptMeta(null);
        setExamPhase('briefing');
      }
    } catch (err) {
      setAuthError(
        err?.message ? `Şəbəkə xətası: ${err.message}` : 'Serverlə əlaqə yaradılmadı. Yenidən cəhd edin.'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleStudentLogout = () => {
    localStorage.removeItem(STORAGE_TOKEN_KEY);
    setStudentToken('');
    setStudent(null);
    setAttemptMeta(null);
    setExamPhase('briefing');
    setExamQuestions([]);
    setExamAnswers({});
    setExamSummary(null);
    setExamError('');
    autoSubmittedRef.current = false;
  };

  // Save Progress Helper
  const saveProgressToServer = useCallback(
    async (nextAnswers) => {
      if (!studentToken || examPhase !== 'active') return;
      setSaveStatus('saving');
      try {
        const res = await fetch(`${API_URL}/api/olympiad/save-progress`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${studentToken}`,
          },
          body: JSON.stringify({ answers: nextAnswers }),
        });
        const data = await res.json();
        if (data?.expired && data.attempt) {
          setAttemptMeta(data.attempt);
          setExamSummary({
            attempt: data.attempt,
            review: data.review || null,
            settings: olympiadStatus?.settings,
          });
          setExamPhase('summary');
          return;
        }
        if (res.ok && data.success) {
          setSaveStatus('saved');
        } else {
          setSaveStatus('error');
        }
      } catch {
        setSaveStatus('error');
      }
    },
    [studentToken, examPhase, olympiadStatus]
  );

  // Periodic backup auto-save every 15 seconds while exam is active
  useEffect(() => {
    if (examPhase !== 'active') return;
    const id = setInterval(() => {
      saveProgressToServer(answersRef.current);
    }, 15000);
    return () => clearInterval(id);
  }, [examPhase, saveProgressToServer]);

  // Submit Final Exam (Manual or Timeout Auto-Submit)
  const handleFinalSubmit = useCallback(
    async (reason = 'manual') => {
      if (!studentToken || isSubmittingExam) return;
      if (reason === 'timeout' && autoSubmittedRef.current) return;
      if (reason === 'timeout') autoSubmittedRef.current = true;

      setIsSubmittingExam(true);
      setShowConfirmModal(false);

      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }

      try {
        const res = await fetch(`${API_URL}/api/olympiad/submit`, {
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
          setAttemptMeta(data.attempt);
          setExamSummary({
            attempt: data.attempt,
            review: data.review || null,
            settings: data.settings,
          });
          setExamPhase('summary');
        } else {
          setExamError(data.error || 'İmtahan təsdiqlənərkən xəta baş verdi.');
        }
      } catch {
        setExamError('İmtahan göndərilərkən şəbəkə xətası baş verdi.');
      } finally {
        setIsSubmittingExam(false);
      }
    },
    [studentToken, isSubmittingExam]
  );

  // Active Exam Countdown Timer (Auto-submits at 00:00)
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

  const handleSelectOption = (questionId, optionKey) => {
    if (examPhase !== 'active') return;
    const next = { ...examAnswers, [questionId]: optionKey };
    setExamAnswers(next);
    setSaveStatus('saving');

    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = setTimeout(() => {
      saveProgressToServer(next);
    }, 550);
  };

  const handleOpenAnswerChange = (questionId, textValue) => {
    if (examPhase !== 'active') return;
    const next = { ...examAnswers };
    if (String(textValue).trim().length > 0) {
      next[questionId] = textValue;
    } else {
      delete next[questionId];
    }
    setExamAnswers(next);
    setSaveStatus('saving');

    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = setTimeout(() => {
      saveProgressToServer(next);
    }, 600);
  };

  const handleOpenAnswerBlur = () => {
    if (examPhase !== 'active') return;
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }
    saveProgressToServer(answersRef.current);
  };

  // ===========================================================================
  // TEACHER AUTH & ADMIN PANEL LOGIC
  // ===========================================================================
  const loadAdminBundle = useCallback(async (tok) => {
    if (!tok) return;
    setAnalyticsLoading(true);
    try {
      const headers = { Authorization: `Bearer ${tok}` };
      const [setRes, qRes, anaRes] = await Promise.all([
        fetch(`${API_URL}/api/olympiad/admin/settings`, { headers }),
        fetch(`${API_URL}/api/olympiad/admin/questions`, { headers }),
        fetch(`${API_URL}/api/olympiad/admin/analytics`, { headers }),
      ]);
      const [setData, qData, anaData] = await Promise.all([
        setRes.json(),
        qRes.json(),
        anaRes.json(),
      ]);

      if (setRes.status === 401) {
        localStorage.removeItem(STORAGE_TEACHER_TOKEN_KEY);
        setTeacherToken('');
        setTeacher(null);
        return;
      }

      if (setData?.success && setData.settings) {
        setAdminSettings(setData.settings);
        setAdminSchemaMissing(Boolean(setData.schemaMissing));
      }
      if (qData?.success) {
        const list = qData.questions || [];
        setAdminQuestions(list);
        setQuestionDraft((prev) =>
          prev.id ? prev : createEmptyQuestionDraft(list.length + 1)
        );
      }
      if (anaData?.success) {
        setAdminAnalytics(anaData);
      }
    } catch {
      // Ignore transient network error
    } finally {
      setAnalyticsLoading(false);
    }
  }, []);

  // Restore Teacher Session when opening Müəllim Paneli or on mount if token exists
  useEffect(() => {
    if (!teacherToken || teacher) return;
    let cancelled = false;

    fetch(`${API_URL}/api/olympiad/teacher/me`, {
      headers: { Authorization: `Bearer ${teacherToken}` },
    })
      .then((r) => r.json().then((d) => ({ status: r.status, data: d })))
      .then(({ status, data }) => {
        if (cancelled) return;
        if (status === 200 && data?.success && data.teacher) {
          setTeacher(data.teacher);
          loadAdminBundle(teacherToken);
        } else if (status === 401) {
          localStorage.removeItem(STORAGE_TEACHER_TOKEN_KEY);
          setTeacherToken('');
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [teacherToken, teacher, loadAdminBundle]);

  const handleTeacherLogin = async (e) => {
    e.preventDefault();
    setTeacherAuthError('');
    setTeacherAuthLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/olympiad/teacher/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(teacherLoginForm),
      });
      let data = {};
      try {
        data = await res.json();
      } catch {
        data = {};
      }
      if (!res.ok || !data.success) {
        setTeacherAuthError(data?.error || `Giriş xətası (HTTP ${res.status})`);
        return;
      }
      localStorage.setItem(STORAGE_TEACHER_TOKEN_KEY, data.token);
      setTeacherToken(data.token);
      setTeacher(data.teacher);
      setTeacherLoginForm({ email: '', password: '' });
      loadAdminBundle(data.token);
    } catch (err) {
      setTeacherAuthError(err?.message ? `Şəbəkə xətası: ${err.message}` : 'Serverlə əlaqə yaradılmadı.');
    } finally {
      setTeacherAuthLoading(false);
    }
  };

  const handleTeacherRegister = async (e) => {
    e.preventDefault();
    setTeacherAuthError('');
    setTeacherAuthLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/olympiad/teacher/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(teacherRegForm),
      });
      let data = {};
      try {
        data = await res.json();
      } catch {
        data = {};
      }
      if (!res.ok || !data.success) {
        setTeacherAuthError(data?.error || `Qeydiyyat xətası (HTTP ${res.status})`);
        return;
      }
      localStorage.setItem(STORAGE_TEACHER_TOKEN_KEY, data.token);
      setTeacherToken(data.token);
      setTeacher(data.teacher);
      setTeacherRegForm({ first_name: '', last_name: '', school: '', email: '', password: '' });
      loadAdminBundle(data.token);
    } catch (err) {
      setTeacherAuthError(err?.message ? `Şəbəkə xətası: ${err.message}` : 'Serverlə əlaqə yaradılmadı.');
    } finally {
      setTeacherAuthLoading(false);
    }
  };

  const handleTeacherLogout = () => {
    localStorage.removeItem(STORAGE_TEACHER_TOKEN_KEY);
    setTeacherToken('');
    setTeacher(null);
    setAdminAnalytics(null);
    setAdminQuestions([]);
  };

  const handleSaveAdminSettings = async (e) => {
    e.preventDefault();
    setAdminSettingsSaving(true);
    setAdminSettingsSavedMsg('');
    try {
      const res = await fetch(`${API_URL}/api/olympiad/admin/settings`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${teacherToken}`,
        },
        body: JSON.stringify(adminSettings),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setAdminSettings(data.settings);
        setAdminSettingsSavedMsg('✓ Parametrlər yadda saxlanıldı');
        fetchPublicStatus();
        setTimeout(() => setAdminSettingsSavedMsg(''), 3000);
      }
    } finally {
      setAdminSettingsSaving(false);
    }
  };

  const handleSaveQuestion = async (e) => {
    e.preventDefault();
    setQuestionSaving(true);
    setQuestionError('');
    try {
      const isEdit = Boolean(questionDraft.id);
      const url = isEdit
        ? `${API_URL}/api/olympiad/admin/questions/${questionDraft.id}`
        : `${API_URL}/api/olympiad/admin/questions`;
      const method = isEdit ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${teacherToken}`,
        },
        body: JSON.stringify(questionDraft),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setQuestionError(data?.error || 'Sual yadda saxlanılmadı.');
        return;
      }
      await loadAdminBundle(teacherToken);
      setQuestionDraft(createEmptyQuestionDraft(adminQuestions.length + (isEdit ? 1 : 2)));
      fetchPublicStatus();
    } catch {
      setQuestionError('Şəbəkə xətası baş verdi.');
    } finally {
      setQuestionSaving(false);
    }
  };

  const handleDeleteQuestion = async (qId) => {
    try {
      const res = await fetch(`${API_URL}/api/olympiad/admin/questions/${qId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${teacherToken}` },
      });
      if (res.ok) {
        await loadAdminBundle(teacherToken);
        fetchPublicStatus();
      }
    } catch {
      // Ignore error
    }
  };

  // Filtered records for Teacher Live Analytics Table
  const analyticsRecords = useMemo(() => adminAnalytics?.records || [], [adminAnalytics]);

  const availableCities = useMemo(() => {
    const set = new Set();
    analyticsRecords.forEach((r) => {
      if (r.student?.city) set.add(r.student.city);
    });
    return Array.from(set).sort();
  }, [analyticsRecords]);

  const availableEducationOffices = useMemo(() => {
    const set = new Set();
    analyticsRecords.forEach((r) => {
      if (r.student?.education_office) set.add(r.student.education_office);
    });
    return Array.from(set).sort();
  }, [analyticsRecords]);

  const availableSchools = useMemo(() => {
    const set = new Set();
    analyticsRecords.forEach((r) => {
      if (filterCity && r.student?.city !== filterCity) return;
      if (filterEducationOffice && r.student?.education_office !== filterEducationOffice) return;
      if (r.student?.school) set.add(r.student.school);
    });
    return Array.from(set).sort();
  }, [analyticsRecords, filterCity, filterEducationOffice]);

  const filteredRecords = useMemo(() => {
    const q = filterSearch.trim().toLowerCase();
    return analyticsRecords.filter((r) => {
      const st = r.student || {};
      if (filterCity && st.city !== filterCity) return false;
      if (filterEducationOffice && st.education_office !== filterEducationOffice) return false;
      if (filterSchool && st.school !== filterSchool) return false;
      if (filterGrade && String(st.grade) !== String(filterGrade)) return false;
      if (q) {
        const hay = `${st.utis_code} ${st.first_name} ${st.last_name} ${st.father_name} ${st.school} ${st.education_office || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [analyticsRecords, filterCity, filterEducationOffice, filterSchool, filterGrade, filterSearch]);

  const activeQuestion = examQuestions[currentQIndex] || null;
  const answeredCount = Object.values(examAnswers).filter(
    (v) => String(v ?? '').trim().length > 0
  ).length;

  return (
    <div className="space-y-6">
      {/* Top Section Header (Clean Single-Line Heading, No Subtitle, Only 2 Tabs) */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#81b64c] border-b-4 border-[#5d8734] flex items-center justify-center text-white shadow">
            <Trophy className="w-5 h-5" />
          </div>
          <h1 className="text-2xl font-black text-white tracking-tight">Olimpiada</h1>
        </div>

        {/* 2 Clean Main Tabs: Şagird Girişi & Müəllim Paneli */}
        <div className="flex flex-wrap items-center gap-2 bg-[#181715] border border-white/[0.08] p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setActiveSubTab('student')}
            className={`px-4 py-2 rounded-lg text-xs font-extrabold transition-all flex items-center gap-2 ${
              activeSubTab === 'student'
                ? 'bg-[#81b64c] text-white border-b-2 border-[#5d8734]'
                : 'text-[#bababa] hover:text-white hover:bg-[#21201d]'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>Şagird Girişi</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('admin')}
            className={`px-4 py-2 rounded-lg text-xs font-extrabold transition-all flex items-center gap-2 ${
              activeSubTab === 'admin'
                ? 'bg-[#81b64c] text-white border-b-2 border-[#5d8734]'
                : 'text-[#bababa] hover:text-white hover:bg-[#21201d]'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Müəllim Paneli</span>
          </button>
        </div>
      </div>

      {/* =====================================================================
          TAB 1: ŞAGİRD GİRİŞİ + UNIFIED EXAM FLOW
      ====================================================================== */}
      {activeSubTab === 'student' && (
        <div>
          {!student ? (
            <div className="max-w-3xl mx-auto bg-[#21201d] border border-white/[0.08] rounded-2xl p-6 shadow-xl space-y-6">
              {/* Toggle Login vs Register */}
              <div className="grid grid-cols-2 gap-2 bg-[#181715] p-1.5 rounded-xl border border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setAuthError('');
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
                      UTİS Kodu (7 rəqəm)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={7}
                      required
                      value={loginUtis}
                      onChange={(e) => setLoginUtis(e.target.value.replace(/\D/g, ''))}
                      placeholder="1234567"
                      className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-4 py-3 text-sm font-mono text-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#bababa] mb-1.5">
                      Şifrə
                    </label>
                    <input
                      type="password"
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="••••••"
                      className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-4 py-3 text-sm text-white focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={authLoading}
                    className="w-full py-3.5 rounded-xl font-extrabold text-sm uppercase tracking-wider bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] active:border-b-0 active:translate-y-[3px] text-white transition-all disabled:opacity-50"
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
                      <label className="block text-xs font-bold text-[#bababa] mb-1.5">
                        Soyad *
                      </label>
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
                              className="w-full text-left px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#21201d] hover:text-[#8fc458] transition-colors"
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
                        onChange={(e) =>
                          setRegForm({ ...regForm, education_office: e.target.value })
                        }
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
                      <label className="block text-xs font-bold text-[#bababa] mb-1.5">
                        Sinif *
                      </label>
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
                      <label className="block text-xs font-bold text-[#bababa] mb-1.5">
                        Email *
                      </label>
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
                        UTİS kodu (7-rəqəmli məktəb ID-si) *
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={7}
                        required
                        value={regForm.utis_code}
                        onChange={(e) =>
                          setRegForm({ ...regForm, utis_code: e.target.value.replace(/\D/g, '') })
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
                    className="w-full py-3.5 rounded-xl font-extrabold text-sm uppercase tracking-wider bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] active:border-b-0 active:translate-y-[3px] text-white transition-all disabled:opacity-50"
                  >
                    {authLoading ? 'Qeydiyyat Aparılır...' : 'Qeydiyyatı Tamamla'}
                  </button>
                </form>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              {/* Compact Logged-in Student Header with Çıxış button */}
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
                <button
                  type="button"
                  onClick={handleStudentLogout}
                  className="px-3.5 py-2 rounded-lg bg-[#2a2825] hover:bg-[#181715] border border-white/[0.08] text-xs font-bold text-rose-400 flex items-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Çıxış</span>
                </button>
              </div>

              {/* Seamless Student Exam Flow: Briefing -> Active Exam -> Summary */}
              {examPhase === 'briefing' && (
                <div className="max-w-3xl mx-auto bg-[#21201d] border border-white/[0.08] rounded-2xl p-6 space-y-6 shadow-xl">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
                    <h2 className="text-xl font-black text-white">
                      {olympiadStatus?.settings?.title ||
                        'Respublika Məktəblərarası İnformatika Olimpiadası'}
                    </h2>
                    <span className="px-3 py-1 rounded-lg bg-[#2a2825] border border-white/[0.08] text-xs font-mono text-[#8fc458]">
                      Bakı vaxtı: {olympiadStatus?.serverTimeBaku || '--:--'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="bg-[#2a2825] border border-white/[0.08] rounded-xl p-4">
                      <span className="text-[11px] uppercase tracking-wider text-[#bababa] block">
                        İmtahan Pəncərəsi
                      </span>
                      <span className="text-base font-black text-white font-mono">
                        {olympiadStatus?.settings?.window_start || '10:00'} –{' '}
                        {olympiadStatus?.settings?.window_end || '18:00'}
                      </span>
                    </div>
                    <div className="bg-[#2a2825] border border-white/[0.08] rounded-xl p-4">
                      <span className="text-[11px] uppercase tracking-wider text-[#bababa] block">
                        Müddət
                      </span>
                      <span className="text-base font-black text-white font-mono">
                        {olympiadStatus?.settings?.duration_minutes || 60} Dəqiqə
                      </span>
                    </div>
                    <div className="bg-[#2a2825] border border-white/[0.08] rounded-xl p-4">
                      <span className="text-[11px] uppercase tracking-wider text-[#bababa] block">
                        Sual Sayı
                      </span>
                      <span className="text-base font-black text-[#8fc458] font-mono">
                        {olympiadStatus?.questionCount ?? '—'} Sual
                      </span>
                    </div>
                  </div>

                  <div className="bg-[#2a2825] border border-white/[0.08] rounded-xl p-4 space-y-2 text-xs text-[#bababa]">
                    <div className="font-extrabold text-white uppercase tracking-wider">
                      İmtahan Qaydaları
                    </div>
                    <ul className="list-disc pl-5 space-y-1">
                      <li>Hər şagird UTİS kodu ilə yalnız 1 dəfə imtahanda iştirak edə bilər.</li>
                      <li>
                        Cavablarınız avtomatik yadda saxlanılır; səhifə yenilənsə də davam edə
                        bilərsiniz.
                      </li>
                      <li>
                        Taymer 00:00 olduqda və ya pəncərə bağlandıqda imtahan avtomatik
                        təsdiqlənir.
                      </li>
                    </ul>
                  </div>

                  {examError && (
                    <div className="p-3.5 rounded-xl bg-rose-950/60 border border-rose-500/50 text-rose-200 text-xs font-bold">
                      {examError}
                    </div>
                  )}

                  {attemptMeta && attemptMeta.status !== 'in_progress' ? (
                    <button
                      type="button"
                      onClick={() => handleStartOrResumeExam()}
                      disabled={examLoading}
                      className="w-full py-4 rounded-xl font-extrabold text-sm uppercase tracking-wider bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] text-white"
                    >
                      {examLoading ? 'Yüklənir...' : '📊 Yekun Nəticəmi Göstər'}
                    </button>
                  ) : olympiadStatus?.windowState === 'before_window' &&
                    attemptMeta?.status !== 'in_progress' ? (
                    <div className="bg-[#181715] border border-amber-500/40 rounded-xl p-5 text-center space-y-2">
                      <span className="text-xs font-bold text-amber-300 uppercase tracking-wider block">
                        İmtahan Pəncərəsinin Açılmasına Qalan Vaxt
                      </span>
                      <span className="text-3xl font-black font-mono text-white block">
                        {formatMMSS(untilStartSeconds)}
                      </span>
                    </div>
                  ) : (olympiadStatus?.windowState === 'after_window' ||
                      olympiadStatus?.windowState === 'inactive') &&
                    attemptMeta?.status !== 'in_progress' ? (
                    <div className="bg-rose-950/40 border border-rose-500/40 rounded-xl p-5 text-center text-sm font-bold text-rose-200">
                      {olympiadStatus?.windowState === 'inactive'
                        ? 'İmtahan hazırda müəllim tərəfindən deaktiv edilib.'
                        : `Bugünkü imtahan pəncərəsi (${olympiadStatus?.settings?.window_start}–${olympiadStatus?.settings?.window_end}) bağlanıb.`}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleStartOrResumeExam()}
                      disabled={examLoading}
                      className="w-full py-4 rounded-xl font-extrabold text-sm uppercase tracking-wider bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] active:border-b-0 active:translate-y-[3px] text-white transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>
                        {examLoading
                          ? 'İmtahan Hazırlanır...'
                          : attemptMeta?.status === 'in_progress'
                          ? 'İmtahana Davam Et'
                          : 'İmtahana Başla'}
                      </span>
                    </button>
                  )}
                </div>
              )}

              {examPhase === 'active' && (
                <div className="space-y-4">
                  {/* Top Sticky Control Bar */}
                  <div className="sticky top-2 z-30 bg-[#181715]/95 backdrop-blur border border-white/[0.08] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-xl">
                    <div className="flex items-center gap-3">
                      <span className="px-3 py-1 rounded-lg bg-[#21201d] border border-white/[0.08] text-xs font-extrabold text-white">
                        Sual {currentQIndex + 1} / {examQuestions.length}
                      </span>
                      <span className="text-xs font-mono text-[#bababa] hidden sm:inline">
                        {answeredCount}/{examQuestions.length} cavablandırılıb
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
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
                          ? 'Yenidən yoxlanılır'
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

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                    {/* Main Question Card */}
                    <div className="lg:col-span-8 bg-[#21201d] border border-white/[0.08] rounded-2xl p-6 space-y-5 shadow-lg">
                      {activeQuestion && (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
                            <div className="flex items-center gap-2">
                              <span className="px-2.5 py-1 rounded-md bg-[#2a2825] border border-white/[0.08] text-xs font-bold text-[#8fc458]">
                                {activeQuestion.topic || 'Alqoritmlər'}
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

                          <div className="text-base font-semibold text-white leading-relaxed whitespace-pre-line">
                            {activeQuestion.question_text}
                          </div>

                          {activeQuestion.code_snippet && (
                            <pre className="bg-[#181715] border border-white/[0.08] rounded-xl p-4 overflow-x-auto text-xs font-mono">
                              <code>{renderHighlightedPython(activeQuestion.code_snippet)}</code>
                            </pre>
                          )}

                          {activeQuestion.question_type === 'open' ? (
                            <div className="pt-2 space-y-2">
                              <label className="block text-xs font-bold text-[#bababa]">
                                Cavabınız (Mətn / Ədəd):
                              </label>
                              <input
                                type="text"
                                value={examAnswers[activeQuestion.id] || ''}
                                onChange={(e) =>
                                  handleOpenAnswerChange(activeQuestion.id, e.target.value)
                                }
                                onBlur={handleOpenAnswerBlur}
                                placeholder="Cavabınızı buraya yazın..."
                                className="w-full bg-[#181715] border-2 border-white/[0.08] focus:border-[#81b64c] rounded-xl px-4 py-3.5 text-sm font-mono text-white focus:outline-none"
                              />
                            </div>
                          ) : (
                            <div className="space-y-3 pt-2">
                              {[
                                { key: 'A', val: activeQuestion.option_a },
                                { key: 'B', val: activeQuestion.option_b },
                                { key: 'C', val: activeQuestion.option_c },
                                { key: 'D', val: activeQuestion.option_d },
                              ].map((opt) => {
                                const isSelected = examAnswers[activeQuestion.id] === opt.key;
                                return (
                                  <button
                                    key={opt.key}
                                    type="button"
                                    onClick={() => handleSelectOption(activeQuestion.id, opt.key)}
                                    className={`w-full text-left p-4 rounded-xl border-2 transition-all flex items-center gap-3.5 ${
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
                                      {opt.key}
                                    </span>
                                    <span className="text-sm font-medium whitespace-pre-wrap">
                                      {opt.val}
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

                    {/* Right Question Navigator Grid */}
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
                </div>
              )}

              {examPhase === 'summary' && (
                <div className="max-w-4xl mx-auto space-y-6">
                  {examSummary?.attempt && (
                    <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl p-6 space-y-5 shadow-xl">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
                        <h2 className="text-xl font-black text-white">Yekun İmtahan Nəticəsi</h2>
                        <span className="px-3 py-1.5 rounded-lg bg-[#81b64c]/20 border border-[#81b64c] text-xs font-extrabold text-[#8fc458]">
                          {examSummary.attempt.status === 'timeout' ? 'Vaxt Bitdi' : 'Təsdiqləndi'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                        <div className="col-span-2 sm:col-span-1 bg-[#2a2825] border border-[#81b64c]/60 rounded-xl p-4 text-center">
                          <span className="text-[11px] uppercase text-[#bababa] block">
                            Toplam Bal
                          </span>
                          <span className="text-2xl font-black text-[#8fc458] font-mono">
                            {examSummary.attempt.score}/{examSummary.attempt.max_score}
                          </span>
                        </div>
                        <div className="bg-[#2a2825] border border-white/[0.08] rounded-xl p-4 text-center">
                          <span className="text-[11px] uppercase text-[#bababa] block">Faiz</span>
                          <span className="text-2xl font-black text-white font-mono">
                            {examSummary.attempt.max_score > 0
                              ? Math.round(
                                  (examSummary.attempt.score / examSummary.attempt.max_score) * 100
                                )
                              : 0}
                            %
                          </span>
                        </div>
                        <div className="bg-[#2a2825] border border-white/[0.08] rounded-xl p-4 text-center">
                          <span className="text-[11px] uppercase text-[#bababa] block">Düzgün</span>
                          <span className="text-2xl font-black text-[#81b64c] font-mono">
                            {examSummary.attempt.correct_count}
                          </span>
                        </div>
                        <div className="bg-[#2a2825] border border-white/[0.08] rounded-xl p-4 text-center">
                          <span className="text-[11px] uppercase text-[#bababa] block">Səhv</span>
                          <span className="text-2xl font-black text-rose-400 font-mono">
                            {examSummary.attempt.wrong_count}
                          </span>
                        </div>
                        <div className="bg-[#2a2825] border border-white/[0.08] rounded-xl p-4 text-center">
                          <span className="text-[11px] uppercase text-[#bababa] block">Müddət</span>
                          <span className="text-sm font-black text-white font-mono mt-1.5 block">
                            {formatDurationText(examSummary.attempt.duration_seconds)}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {Array.isArray(examSummary?.review) ? (
                    <div className="space-y-3">
                      {examSummary.review.map((item, idx) => {
                        const expectedVal =
                          item.question_type === 'open' ? item.correct_answer : item.correct_option;
                        return (
                          <div
                            key={item.id}
                            className={`bg-[#21201d] border rounded-2xl p-5 space-y-3 ${
                              item.is_correct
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
                              {item.is_correct ? (
                                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#8fc458]">
                                  <CheckCircle2 className="w-4 h-4" /> +{item.points} bal (
                                  {item.chosen_option})
                                </span>
                              ) : item.chosen_option ? (
                                <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-400">
                                  <XCircle className="w-4 h-4" /> Səhv ({item.chosen_option} →
                                  Düzgün: {expectedVal})
                                </span>
                              ) : (
                                <span className="text-xs font-mono text-[#bababa]">
                                  Boş (Düzgün: {expectedVal})
                                </span>
                              )}
                            </div>
                            <p className="text-sm text-white">{item.question_text}</p>
                            {item.code_snippet && (
                              <pre className="bg-[#181715] border border-white/[0.08] rounded-lg p-3 overflow-x-auto text-xs font-mono">
                                <code>{renderHighlightedPython(item.code_snippet)}</code>
                              </pre>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="bg-[#21201d] border border-white/[0.08] rounded-xl p-5 text-center text-xs text-[#bababa]">
                      Cavabların təfərrüatlı yoxlanışı müəllim tərəfindən elan ediləcək.
                    </div>
                  )}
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
        </div>
      )}

      {/* =====================================================================
          TAB 2: MÜƏLLİM İDARƏETMƏ VƏ ANALİTİKA PANELİ (Email + Password Auth)
      ====================================================================== */}
      {activeSubTab === 'admin' && (
        <div>
          {!teacher ? (
            <div className="max-w-lg mx-auto bg-[#21201d] border border-white/[0.08] rounded-2xl p-6 space-y-5 shadow-xl">
              <div className="grid grid-cols-2 gap-2 bg-[#181715] p-1.5 rounded-xl border border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => {
                    setTeacherAuthMode('login');
                    setTeacherAuthError('');
                  }}
                  className={`py-2.5 rounded-lg text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 transition-all ${
                    teacherAuthMode === 'login'
                      ? 'bg-[#81b64c] text-white border-b-2 border-[#5d8734]'
                      : 'text-[#bababa] hover:text-white'
                  }`}
                >
                  <Lock className="w-4 h-4" />
                  <span>Müəllim Girişi</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTeacherAuthMode('register');
                    setTeacherAuthError('');
                  }}
                  className={`py-2.5 rounded-lg text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 transition-all ${
                    teacherAuthMode === 'register'
                      ? 'bg-[#81b64c] text-white border-b-2 border-[#5d8734]'
                      : 'text-[#bababa] hover:text-white'
                  }`}
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Yeni Müəllim Qeydiyyatı</span>
                </button>
              </div>

              {teacherAuthError && (
                <div className="p-3.5 rounded-xl bg-rose-950/60 border border-rose-500/50 text-rose-200 text-xs font-bold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{teacherAuthError}</span>
                </div>
              )}

              {teacherAuthMode === 'login' ? (
                <form onSubmit={handleTeacherLogin} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-[#bababa] mb-1.5">Email</label>
                    <input
                      type="email"
                      required
                      value={teacherLoginForm.email}
                      onChange={(e) =>
                        setTeacherLoginForm({ ...teacherLoginForm, email: e.target.value })
                      }
                      placeholder="muellim@mekteb.edu.az"
                      className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-4 py-3 text-sm text-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#bababa] mb-1.5">Şifrə</label>
                    <input
                      type="password"
                      required
                      value={teacherLoginForm.password}
                      onChange={(e) =>
                        setTeacherLoginForm({ ...teacherLoginForm, password: e.target.value })
                      }
                      placeholder="••••••"
                      className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-4 py-3 text-sm text-white focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={teacherAuthLoading}
                    className="w-full py-3.5 rounded-xl font-extrabold text-xs uppercase tracking-wider bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] text-white disabled:opacity-50"
                  >
                    {teacherAuthLoading ? 'Yoxlanılır...' : 'Panelə Daxil Ol'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleTeacherRegister} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[#bababa] mb-1.5">Ad *</label>
                      <input
                        type="text"
                        required
                        value={teacherRegForm.first_name}
                        onChange={(e) =>
                          setTeacherRegForm({ ...teacherRegForm, first_name: e.target.value })
                        }
                        placeholder="Kamran"
                        className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#bababa] mb-1.5">
                        Soyad *
                      </label>
                      <input
                        type="text"
                        required
                        value={teacherRegForm.last_name}
                        onChange={(e) =>
                          setTeacherRegForm({ ...teacherRegForm, last_name: e.target.value })
                        }
                        placeholder="Həsənov"
                        className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#bababa] mb-1.5">
                      Məktəb / Qurum *
                    </label>
                    <input
                      type="text"
                      required
                      value={teacherRegForm.school}
                      onChange={(e) =>
                        setTeacherRegForm({ ...teacherRegForm, school: e.target.value })
                      }
                      placeholder="Bakı 20 nömrəli məktəb-lisey"
                      className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#bababa] mb-1.5">Email *</label>
                    <input
                      type="email"
                      required
                      value={teacherRegForm.email}
                      onChange={(e) =>
                        setTeacherRegForm({ ...teacherRegForm, email: e.target.value })
                      }
                      placeholder="muellim@mekteb.edu.az"
                      className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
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
                      value={teacherRegForm.password}
                      onChange={(e) =>
                        setTeacherRegForm({ ...teacherRegForm, password: e.target.value })
                      }
                      placeholder="••••••"
                      className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={teacherAuthLoading}
                    className="w-full py-3.5 rounded-xl font-extrabold text-xs uppercase tracking-wider bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] text-white disabled:opacity-50"
                  >
                    {teacherAuthLoading ? 'Qeydiyyat Aparılır...' : 'Müəllim Hesabı Yarat'}
                  </button>
                </form>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              {/* Logged-in Teacher Header Bar */}
              <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#81b64c]/20 border border-[#81b64c]/50 flex items-center justify-center text-[#8fc458]">
                    <Shield className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-extrabold text-white">
                      {teacher.first_name} {teacher.last_name}
                    </div>
                    <div className="text-[11px] font-mono text-[#bababa]">
                      {teacher.school} • {teacher.email}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleTeacherLogout}
                  className="px-3.5 py-2 rounded-lg bg-[#2a2825] hover:bg-[#181715] border border-white/[0.08] text-xs font-bold text-rose-400 flex items-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Çıxış</span>
                </button>
              </div>

              {adminSchemaMissing && (
                <div className="p-4 rounded-xl bg-amber-950/50 border border-amber-500/50 text-amber-200 text-xs font-semibold">
                  Qeyd: Supabase bazasında Olympiad cədvəlləri hələ yaradılmadığı üçün müvəqqəti yaddaş rejimi işləyir. Daimi saxlanma üçün{' '}
                  <code className="font-mono text-white">olympiad_schema.sql</code> faylını Supabase SQL Editor-də icra edin.
                </div>
              )}

              {/* Sub-view Switcher + Excel Button */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 bg-[#181715] border border-white/[0.08] p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setAdminSubView('analytics')}
                    className={`px-4 py-2 rounded-lg text-xs font-extrabold ${
                      adminSubView === 'analytics'
                        ? 'bg-[#81b64c] text-white'
                        : 'text-[#bababa] hover:text-white'
                    }`}
                  >
                    📊 Canlı Nəticələr və Analitika
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdminSubView('questions')}
                    className={`px-4 py-2 rounded-lg text-xs font-extrabold ${
                      adminSubView === 'questions'
                        ? 'bg-[#81b64c] text-white'
                        : 'text-[#bababa] hover:text-white'
                    }`}
                  >
                    ⚙️ İmtahan və Suallar
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => loadAdminBundle(teacherToken)}
                    className="px-3.5 py-2.5 rounded-xl bg-[#21201d] hover:bg-[#33302c] border border-white/[0.08] text-xs font-bold text-white flex items-center gap-1.5"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${analyticsLoading ? 'animate-spin' : ''}`} />
                    <span>Yenilə</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      exportOlympiadWorkbook({
                        records: analyticsRecords,
                        questions: adminQuestions,
                        settings: adminSettings,
                      })
                    }
                    className="px-4 py-2.5 rounded-xl font-extrabold text-xs uppercase tracking-wider bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] text-white flex items-center gap-2 shadow-lg"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    <span>📥 Nəticələri Excel (.xlsx) Yüklə</span>
                  </button>
                </div>
              </div>

              {/* SUB-VIEW A: SETTINGS & QUESTION CRUD */}
              {adminSubView === 'questions' && (
                <div className="space-y-6">
                  {/* Exam Window & Settings Form */}
                  <form
                    onSubmit={handleSaveAdminSettings}
                    className="bg-[#21201d] border border-white/[0.08] rounded-2xl p-6 space-y-4"
                  >
                    <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                      <h3 className="text-base font-black text-white">İmtahan Vaxtı və Ayarlar</h3>
                      {adminSettingsSavedMsg && (
                        <span className="text-xs font-bold text-[#8fc458]">
                          {adminSettingsSavedMsg}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                      <div className="md:col-span-2">
                        <label className="block text-xs font-bold text-[#bababa] mb-1">
                          Olimpiada Başlığı
                        </label>
                        <input
                          type="text"
                          value={adminSettings.title}
                          onChange={(e) =>
                            setAdminSettings({ ...adminSettings, title: e.target.value })
                          }
                          className="w-full bg-[#181715] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-sm text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[#bababa] mb-1">
                          Başlama (Bakı HH:MM)
                        </label>
                        <input
                          type="text"
                          value={adminSettings.window_start}
                          onChange={(e) =>
                            setAdminSettings({ ...adminSettings, window_start: e.target.value })
                          }
                          placeholder="10:00"
                          className="w-full bg-[#181715] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-sm font-mono text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[#bababa] mb-1">
                          Bitmə (Bakı HH:MM)
                        </label>
                        <input
                          type="text"
                          value={adminSettings.window_end}
                          onChange={(e) =>
                            setAdminSettings({ ...adminSettings, window_end: e.target.value })
                          }
                          placeholder="18:00"
                          className="w-full bg-[#181715] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-sm font-mono text-white"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                      <div className="flex flex-wrap items-center gap-5">
                        <div className="flex items-center gap-2">
                          <label className="text-xs font-bold text-[#bababa]">Müddət (dəq):</label>
                          <input
                            type="number"
                            min={5}
                            max={360}
                            value={adminSettings.duration_minutes}
                            onChange={(e) =>
                              setAdminSettings({
                                ...adminSettings,
                                duration_minutes: Number(e.target.value) || 60,
                              })
                            }
                            className="w-20 bg-[#181715] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs font-mono text-white"
                          />
                        </div>

                        <label className="flex items-center gap-2 text-xs font-bold text-white cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(adminSettings.is_active)}
                            onChange={(e) =>
                              setAdminSettings({ ...adminSettings, is_active: e.target.checked })
                            }
                            className="accent-[#81b64c] w-4 h-4"
                          />
                          <span>İmtahan Aktivdir</span>
                        </label>

                        <label className="flex items-center gap-2 text-xs font-bold text-white cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(adminSettings.show_results_immediately)}
                            onChange={(e) =>
                              setAdminSettings({
                                ...adminSettings,
                                show_results_immediately: e.target.checked,
                              })
                            }
                            className="accent-[#81b64c] w-4 h-4"
                          />
                          <span>Bitirən kimi cavab təhlilini göstər</span>
                        </label>
                      </div>

                      <button
                        type="submit"
                        disabled={adminSettingsSaving}
                        className="px-5 py-2.5 rounded-xl font-extrabold text-xs uppercase bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] text-white flex items-center gap-1.5"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{adminSettingsSaving ? 'Saxlanır...' : 'Yadda Saxla'}</span>
                      </button>
                    </div>
                  </form>

                  {/* Question Editor (Closed & Open Support) + Live Preview */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                    <form
                      onSubmit={handleSaveQuestion}
                      className="lg:col-span-7 bg-[#21201d] border border-white/[0.08] rounded-2xl p-6 space-y-4"
                    >
                      <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                        <h3 className="text-base font-black text-white">
                          {questionDraft.id ? 'Sualı Redaktə Et' : 'Yeni Sual Əlavə Et'}
                        </h3>
                        {questionDraft.id && (
                          <button
                            type="button"
                            onClick={() =>
                              setQuestionDraft(createEmptyQuestionDraft(adminQuestions.length + 1))
                            }
                            className="text-xs font-bold text-[#bababa] hover:text-white"
                          >
                            Ləğv Et
                          </button>
                        )}
                      </div>

                      {/* Question Type Toggle: Qapalı (ABCD) vs Açıq (Yazılı) */}
                      <div>
                        <span className="block text-xs font-bold text-[#bababa] mb-1.5">
                          Sual Tipi
                        </span>
                        <div className="grid grid-cols-2 gap-2 bg-[#181715] p-1 rounded-xl border border-white/[0.08]">
                          <button
                            type="button"
                            onClick={() =>
                              setQuestionDraft({ ...questionDraft, question_type: 'closed' })
                            }
                            className={`py-2 px-3 rounded-lg text-xs font-extrabold transition-all ${
                              questionDraft.question_type !== 'open'
                                ? 'bg-[#81b64c] text-white border-b-2 border-[#5d8734]'
                                : 'text-[#bababa] hover:text-white'
                            }`}
                          >
                            Qapalı Sual (A / B / C / D)
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setQuestionDraft({ ...questionDraft, question_type: 'open' })
                            }
                            className={`py-2 px-3 rounded-lg text-xs font-extrabold transition-all ${
                              questionDraft.question_type === 'open'
                                ? 'bg-[#81b64c] text-white border-b-2 border-[#5d8734]'
                                : 'text-[#bababa] hover:text-white'
                            }`}
                          >
                            Açıq Sual (Yazılı Cavab)
                          </button>
                        </div>
                      </div>

                      {questionError && (
                        <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/50 text-rose-200 text-xs font-bold">
                          {questionError}
                        </div>
                      )}

                      <div className="grid grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-bold text-[#bababa] mb-1">
                            Mövzu
                          </label>
                          <input
                            type="text"
                            value={questionDraft.topic}
                            onChange={(e) =>
                              setQuestionDraft({ ...questionDraft, topic: e.target.value })
                            }
                            className="w-full bg-[#181715] border border-white/[0.08] rounded-xl px-3 py-2 text-xs text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-[#bababa] mb-1">
                            Sıra №
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={questionDraft.order_index}
                            onChange={(e) =>
                              setQuestionDraft({
                                ...questionDraft,
                                order_index: Number(e.target.value) || 1,
                              })
                            }
                            className="w-full bg-[#181715] border border-white/[0.08] rounded-xl px-3 py-2 text-xs font-mono text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-[#bababa] mb-1">Bal</label>
                          <input
                            type="number"
                            min={1}
                            value={questionDraft.points}
                            onChange={(e) =>
                              setQuestionDraft({
                                ...questionDraft,
                                points: Number(e.target.value) || 10,
                              })
                            }
                            className="w-full bg-[#181715] border border-white/[0.08] rounded-xl px-3 py-2 text-xs font-mono text-white"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-[#bababa] mb-1">
                          Sual Mətni *
                        </label>
                        <textarea
                          rows={3}
                          required
                          value={questionDraft.question_text}
                          onChange={(e) =>
                            setQuestionDraft({ ...questionDraft, question_text: e.target.value })
                          }
                          placeholder="Sualı daxil edin..."
                          className="w-full bg-[#181715] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-sm text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-[#bababa] mb-1">
                          Python Kod Parçası (İxtiyari)
                        </label>
                        <textarea
                          rows={3}
                          value={questionDraft.code_snippet}
                          onChange={(e) =>
                            setQuestionDraft({ ...questionDraft, code_snippet: e.target.value })
                          }
                          placeholder="x = [1, 2, 3]"
                          className="w-full bg-[#181715] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-xs font-mono text-[#8fc458]"
                        />
                      </div>

                      {questionDraft.question_type === 'open' ? (
                        <div>
                          <label className="block text-xs font-bold text-[#bababa] mb-1">
                            Düzgün Cavab (Açıq Mətn / Ədəd) *
                          </label>
                          <input
                            type="text"
                            required
                            value={questionDraft.correct_answer}
                            onChange={(e) =>
                              setQuestionDraft({ ...questionDraft, correct_answer: e.target.value })
                            }
                            placeholder="Məs: 42|42.0"
                            className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-3.5 py-2.5 text-sm font-mono text-[#8fc458]"
                          />
                          <p className="text-[11px] text-[#bababa] mt-1">
                            Bir neçə qəbul edilən cavab variantını <code className="text-white">|</code> işarəsi ilə ayıra bilərsiniz (məs: <code className="text-white">42|42.0</code>).
                          </p>
                        </div>
                      ) : (
                        <>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {['A', 'B', 'C', 'D'].map((opt) => {
                              const field = `option_${opt.toLowerCase()}`;
                              return (
                                <div key={opt}>
                                  <label className="block text-xs font-bold text-[#bababa] mb-1">
                                    Variant {opt} *
                                  </label>
                                  <input
                                    type="text"
                                    required
                                    value={questionDraft[field]}
                                    onChange={(e) =>
                                      setQuestionDraft({ ...questionDraft, [field]: e.target.value })
                                    }
                                    className="w-full bg-[#181715] border border-white/[0.08] rounded-xl px-3 py-2 text-xs text-white"
                                  />
                                </div>
                              );
                            })}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-[#bababa]">
                              Düzgün Cavab (A/B/C/D):
                            </span>
                            {['A', 'B', 'C', 'D'].map((opt) => (
                              <button
                                key={opt}
                                type="button"
                                onClick={() =>
                                  setQuestionDraft({ ...questionDraft, correct_option: opt })
                                }
                                className={`w-9 h-9 rounded-lg font-mono text-xs font-black border ${
                                  questionDraft.correct_option === opt
                                    ? 'bg-[#81b64c] border-[#5d8734] text-white'
                                    : 'bg-[#2a2825] border-white/[0.08] text-[#bababa]'
                                }`}
                              >
                                {opt}
                              </button>
                            ))}
                          </div>
                        </>
                      )}

                      <div className="flex justify-end pt-2">
                        <button
                          type="submit"
                          disabled={questionSaving}
                          className="px-5 py-2.5 rounded-xl font-extrabold text-xs uppercase bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] text-white flex items-center gap-1.5"
                        >
                          <Plus className="w-4 h-4" />
                          <span>{questionDraft.id ? 'Yenilə' : 'Sualı Əlavə Et'}</span>
                        </button>
                      </div>
                    </form>

                    {/* Live Preview + Existing Questions List */}
                    <div className="lg:col-span-5 space-y-4">
                      <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl p-5 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-extrabold uppercase tracking-wider text-[#8fc458]">
                            Canlı Önizləmə
                          </span>
                          <span className="px-2 py-0.5 rounded bg-[#2a2825] border border-white/[0.08] text-[10px] font-bold text-[#bababa]">
                            {questionDraft.question_type === 'open' ? 'Açıq Sual' : 'Qapalı Sual'}
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-white whitespace-pre-line">
                          {questionDraft.question_text || 'Sual mətni burada görünəcək...'}
                        </p>
                        {questionDraft.code_snippet && (
                          <pre className="bg-[#181715] border border-white/[0.08] rounded-lg p-3 overflow-x-auto text-xs font-mono">
                            <code>{renderHighlightedPython(questionDraft.code_snippet)}</code>
                          </pre>
                        )}
                        {questionDraft.question_type === 'open' ? (
                          <div className="bg-[#2a2825] border border-white/[0.08] rounded-lg px-3 py-2 text-xs font-mono text-[#6e6b66]">
                            Cavabınızı buraya yazın...
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                            {['A', 'B', 'C', 'D'].map((opt) => (
                              <div
                                key={opt}
                                className="bg-[#2a2825] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-[#bababa] truncate"
                              >
                                <strong className="text-white">{opt}:</strong>{' '}
                                {questionDraft[`option_${opt.toLowerCase()}`] || '—'}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl p-5 space-y-3">
                        <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
                          <span className="text-xs font-extrabold uppercase tracking-wider text-white">
                            Suallar ({adminQuestions.length})
                          </span>
                        </div>
                        <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                          {adminQuestions.map((q, idx) => {
                            const isOpen = q.question_type === 'open';
                            return (
                              <div
                                key={q.id}
                                className="bg-[#2a2825] border border-white/[0.08] rounded-xl p-3 flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                                        isOpen
                                          ? 'bg-sky-950/70 text-sky-300 border border-sky-500/40'
                                          : 'bg-[#21201d] text-[#8fc458] border border-white/[0.08]'
                                      }`}
                                    >
                                      {isOpen ? 'Açıq' : 'Qapalı'}
                                    </span>
                                    <span className="text-xs font-bold text-white truncate">
                                      #{idx + 1}. {q.question_text}
                                    </span>
                                  </div>
                                  <div className="text-[10px] font-mono text-[#bababa] mt-1">
                                    {q.topic} • {q.points} bal • Düzgün:{' '}
                                    {isOpen ? q.correct_answer : q.correct_option}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setQuestionDraft({
                                        id: q.id,
                                        order_index: q.order_index || idx + 1,
                                        question_type: isOpen ? 'open' : 'closed',
                                        topic: q.topic || 'Alqoritmlər',
                                        points: q.points || 10,
                                        question_text: q.question_text || '',
                                        code_snippet: q.code_snippet || '',
                                        option_a: q.option_a || '',
                                        option_b: q.option_b || '',
                                        option_c: q.option_c || '',
                                        option_d: q.option_d || '',
                                        correct_option: q.correct_option || 'A',
                                        correct_answer: q.correct_answer || '',
                                      })
                                    }
                                    className="p-1.5 rounded-lg bg-[#21201d] hover:bg-[#33302c] text-[#bababa] hover:text-white"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteQuestion(q.id)}
                                    className="p-1.5 rounded-lg bg-[#21201d] hover:bg-rose-950/60 text-[#bababa] hover:text-rose-400"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* SUB-VIEW B: LIVE RESULTS & ANALYTICS TABLE */}
              {adminSubView === 'analytics' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl p-4">
                      <span className="text-xs font-bold text-[#bababa] block">
                        Ümumi Qeydiyyat
                      </span>
                      <span className="text-2xl font-black text-white font-mono mt-1 block">
                        {adminAnalytics?.summary?.totalRegistered ?? 0}
                      </span>
                    </div>
                    <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl p-4">
                      <span className="text-xs font-bold text-[#bababa] block">
                        İmtahanda Olanlar
                      </span>
                      <span className="text-2xl font-black text-amber-300 font-mono mt-1 block">
                        {adminAnalytics?.summary?.inProgressCount ?? 0}
                      </span>
                    </div>
                    <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl p-4">
                      <span className="text-xs font-bold text-[#bababa] block">Bitirənlər</span>
                      <span className="text-2xl font-black text-[#8fc458] font-mono mt-1 block">
                        {adminAnalytics?.summary?.finishedCount ?? 0}
                      </span>
                    </div>
                    <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl p-4">
                      <span className="text-xs font-bold text-[#bababa] block">Orta Bal</span>
                      <span className="text-2xl font-black text-white font-mono mt-1 block">
                        {adminAnalytics?.summary?.averageScore ?? 0}
                      </span>
                    </div>
                  </div>

                  {/* Filters Bar */}
                  <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    <div className="relative">
                      <Search className="w-4 h-4 text-[#bababa] absolute left-3 top-3" />
                      <input
                        type="text"
                        value={filterSearch}
                        onChange={(e) => setFilterSearch(e.target.value)}
                        placeholder="UTİS kodu / Ad / Soyad..."
                        className="w-full bg-[#181715] border border-white/[0.08] rounded-xl pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-[#81b64c]"
                      />
                    </div>

                    <select
                      value={filterEducationOffice}
                      onChange={(e) => {
                        setFilterEducationOffice(e.target.value);
                        setFilterSchool('');
                      }}
                      className="bg-[#181715] border border-white/[0.08] rounded-xl px-3 py-2 text-xs text-white"
                    >
                      <option value="">Bütün Regional Təhsil İdarələri</option>
                      {(availableEducationOffices.length > 0
                        ? availableEducationOffices
                        : EDUCATION_OFFICES
                      ).map((office) => (
                        <option key={office} value={office}>
                          {office}
                        </option>
                      ))}
                    </select>

                    <select
                      value={filterCity}
                      onChange={(e) => {
                        setFilterCity(e.target.value);
                        setFilterSchool('');
                      }}
                      className="bg-[#181715] border border-white/[0.08] rounded-xl px-3 py-2 text-xs text-white"
                    >
                      <option value="">Bütün Şəhər / Rayonlar</option>
                      {availableCities.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>

                    <select
                      value={filterSchool}
                      onChange={(e) => setFilterSchool(e.target.value)}
                      className="bg-[#181715] border border-white/[0.08] rounded-xl px-3 py-2 text-xs text-white"
                    >
                      <option value="">Bütün Məktəblər</option>
                      {availableSchools.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>

                    <select
                      value={filterGrade}
                      onChange={(e) => setFilterGrade(e.target.value)}
                      className="bg-[#181715] border border-white/[0.08] rounded-xl px-3 py-2 text-xs text-white"
                    >
                      <option value="">Bütün Siniflər (6–11)</option>
                      {[6, 7, 8, 9, 10, 11].map((g) => (
                        <option key={g} value={String(g)}>
                          {g}-cı sinif
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Results Table */}
                  <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl overflow-hidden shadow-lg">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#181715] border-b border-white/[0.08] text-[#bababa] uppercase">
                          <tr>
                            <th className="px-4 py-3">Sıra</th>
                            <th className="px-4 py-3">UTİS</th>
                            <th className="px-4 py-3">Şagird</th>
                            <th className="px-4 py-3">Tabe Olduğu Qurum</th>
                            <th className="px-4 py-3">Şəhər / Məktəb</th>
                            <th className="px-4 py-3">Sinif</th>
                            <th className="px-4 py-3">Bal</th>
                            <th className="px-4 py-3">D / S / B</th>
                            <th className="px-4 py-3">Status</th>
                            <th className="px-4 py-3">Detal</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.06]">
                          {filteredRecords.length === 0 ? (
                            <tr>
                              <td colSpan={10} className="px-4 py-8 text-center text-[#bababa]">
                                Filtrə uyğun iştirakçı tapılmadı.
                              </td>
                            </tr>
                          ) : (
                            filteredRecords.map((rec, idx) => {
                              const st = rec.student;
                              return (
                                <tr
                                  key={st.id}
                                  onClick={() => setSelectedStudentRecord(rec)}
                                  className="hover:bg-[#2a2825] cursor-pointer transition-colors"
                                >
                                  <td className="px-4 py-3 font-mono text-[#bababa]">{idx + 1}</td>
                                  <td className="px-4 py-3 font-mono text-[#8fc458] font-bold">
                                    {st.utis_code}
                                  </td>
                                  <td className="px-4 py-3 font-bold text-white">
                                    {st.first_name} {st.last_name}
                                  </td>
                                  <td className="px-4 py-3 text-[#bababa] max-w-[200px] truncate" title={st.education_office || '—'}>
                                    {st.education_office || '—'}
                                  </td>
                                  <td className="px-4 py-3 text-[#bababa]">
                                    <span className="text-white">{st.city}</span> • {st.school}
                                  </td>
                                  <td className="px-4 py-3 font-mono text-white">{st.grade}</td>
                                  <td className="px-4 py-3 font-mono font-black text-[#8fc458]">
                                    {rec.score}/{rec.maxScore}
                                  </td>
                                  <td className="px-4 py-3 font-mono">
                                    <span className="text-[#81b64c]">{rec.correctCount}</span> /{' '}
                                    <span className="text-rose-400">{rec.wrongCount}</span> /{' '}
                                    <span className="text-[#bababa]">{rec.blankCount}</span>
                                  </td>
                                  <td className="px-4 py-3">
                                    <span
                                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                        rec.status === 'submitted'
                                          ? 'bg-[#81b64c]/20 text-[#8fc458]'
                                          : rec.status === 'timeout'
                                          ? 'bg-amber-950/60 text-amber-300'
                                          : rec.status === 'in_progress'
                                          ? 'bg-sky-950/60 text-sky-300'
                                          : 'bg-[#2a2825] text-[#bababa]'
                                      }`}
                                    >
                                      {rec.status === 'submitted'
                                        ? 'Bitirib'
                                        : rec.status === 'timeout'
                                        ? 'Vaxt Bitdi'
                                        : rec.status === 'in_progress'
                                        ? 'İmtahanda'
                                        : 'Gözləyir'}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3">
                                    <Eye className="w-4 h-4 text-[#bababa]" />
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Student Detail Breakdown Modal */}
          {selectedStudentRecord && (
            <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
              <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl">
                <div className="p-5 border-b border-white/[0.08] flex items-center justify-between">
                  <div>
                    <h3 className="text-lg font-black text-white">
                      {selectedStudentRecord.student.first_name}{' '}
                      {selectedStudentRecord.student.last_name}{' '}
                      {selectedStudentRecord.student.father_name}
                    </h3>
                    <span className="text-xs font-mono text-[#8fc458] block">
                      UTİS: {selectedStudentRecord.student.utis_code} •{' '}
                      {selectedStudentRecord.student.city} •{' '}
                      {selectedStudentRecord.student.school} ({selectedStudentRecord.student.grade}
                      -ci sinif)
                    </span>
                    {selectedStudentRecord.student.education_office && (
                      <span className="text-[11px] text-[#bababa] block mt-0.5">
                        Qurum: {selectedStudentRecord.student.education_office}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedStudentRecord(null)}
                    className="p-2 rounded-lg bg-[#2a2825] text-[#bababa] hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-5 overflow-y-auto space-y-2.5">
                  {adminQuestions.map((q, idx) => {
                    const isOpen = q.question_type === 'open';
                    const chosen = String(selectedStudentRecord.answers?.[q.id] ?? '').trim();
                    const isRight = isOpen
                      ? isOpenAnswerMatched(chosen, q.correct_answer)
                      : Boolean(
                          chosen &&
                            chosen.toUpperCase() ===
                              String(q.correct_option || '').trim().toUpperCase()
                        );
                    const expectedLabel = isOpen ? q.correct_answer : q.correct_option;

                    return (
                      <div
                        key={q.id}
                        className="bg-[#2a2825] border border-white/[0.08] rounded-xl p-3 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-bold text-white block truncate">
                            Sual #{idx + 1} ({isOpen ? 'Açıq' : 'Qapalı'}): {q.question_text}
                          </span>
                          <span className="text-[11px] font-mono text-[#bababa]">
                            Düzgün cavab: {expectedLabel}
                          </span>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-lg font-mono font-bold shrink-0 ${
                            !chosen
                              ? 'bg-[#21201d] text-[#bababa]'
                              : isRight
                              ? 'bg-[#81b64c]/25 text-[#8fc458]'
                              : 'bg-rose-950/60 text-rose-300'
                          }`}
                        >
                          {chosen ? (isRight ? `${chosen} ✓` : `${chosen} ✕`) : 'Boş'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
