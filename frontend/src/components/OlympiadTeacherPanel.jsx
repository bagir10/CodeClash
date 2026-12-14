import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { EDUCATION_OFFICES } from '../utils/azerbaijanRegions';
import { exportOlympiadWorkbook } from '../utils/olympiadExcelExport';
import {
  API_URL,
  STORAGE_TEACHER_TOKEN_KEY,
  formatBakuDateTime,
  generateRandomAccessCode,
  createEmptyQuestionDraft,
  renderHighlightedPython,
  submissionStatusMeta,
  violationTypeToLabel,
} from '../utils/olympiadHelpers';
import {
  UserPlus,
  CheckCircle2,
  AlertTriangle,
  Shield,
  ShieldAlert,
  FileSpreadsheet,
  Plus,
  Pencil,
  Trash2,
  Search,
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  LogOut,
  RefreshCw,
  Eye,
  X,
  Save,
  Lock,
  KeyRound,
  Copy,
  Check,
  Wand2,
  BookOpen,
  BarChart3,
} from 'lucide-react';

function createEmptyExamDraft(defaultSchool = '') {
  return {
    id: null,
    title: '',
    subject: 'İnformatika',
    school_name: defaultSchool || '',
    description: '',
    duration_minutes: 45,
    access_code: generateRandomAccessCode(6),
    max_violations: 3,
    shuffle_questions: true,
    shuffle_options: true,
    is_active: true,
    show_results_immediately: true,
  };
}

export default function OlympiadTeacherPanel() {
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
  const [teacherAuthSuccess, setTeacherAuthSuccess] = useState('');
  const [teacherLoginForm, setTeacherLoginForm] = useState({ email: '', password: '' });
  const [teacherRegForm, setTeacherRegForm] = useState({
    first_name: '',
    last_name: '',
    school: '',
    email: '',
    password: '',
  });

  // Teacher Forgot Password modal
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotForm, setForgotForm] = useState({ email: '', school: '', new_password: '' });
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState('');

  // Teacher Workspace Views: 'exams' | 'questions' | 'results'
  const [workspaceView, setWorkspaceView] = useState('exams');
  const [teacherError, setTeacherError] = useState('');

  // Exams list + Create/Edit modal
  const [exams, setExams] = useState([]);
  const [examsLoading, setExamsLoading] = useState(false);
  const [showExamModal, setShowExamModal] = useState(false);
  const [examDraft, setExamDraft] = useState(() => createEmptyExamDraft(''));
  const [examSaving, setExamSaving] = useState(false);
  const [examFormError, setExamFormError] = useState('');
  const [copiedCodeExamId, setCopiedCodeExamId] = useState(null);

  // Selected Exam for Questions or Results
  const [selectedExam, setSelectedExam] = useState(null);

  // Scoped Questions state
  const [examQuestions, setExamQuestions] = useState([]);
  const [questionsLoading, setQuestionsLoading] = useState(false);
  const [questionDraft, setQuestionDraft] = useState(() => createEmptyQuestionDraft(1));
  const [questionSaving, setQuestionSaving] = useState(false);
  const [questionError, setQuestionError] = useState('');

  // Scoped Results & Manual Grading state
  const [resultsData, setResultsData] = useState(null);
  const [resultsLoading, setResultsLoading] = useState(false);
  const [filterEducationOffice, setFilterEducationOffice] = useState('');
  const [filterCity, setFilterCity] = useState('');
  const [filterSchool, setFilterSchool] = useState('');
  const [filterGrade, setFilterGrade] = useState('');
  const [filterSearch, setFilterSearch] = useState('');
  const [expandedViolationsId, setExpandedViolationsId] = useState(null);

  // Selected Submission Modal for Manual Open-Question Grading
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [openGradeInputs, setOpenGradeInputs] = useState({});
  const [gradingSaving, setGradingSaving] = useState(false);
  const [gradingMsg, setGradingMsg] = useState('');

  // Load Teacher Exams
  const fetchTeacherExams = useCallback(async (overrideToken = null) => {
    const tok = overrideToken || teacherToken;
    if (!tok) return;
    setExamsLoading(true);
    setTeacherError('');
    try {
      const res = await fetch(`${API_URL}/api/olympiad/teacher/exams`, {
        headers: { Authorization: `Bearer ${tok}` },
      });
      if (res.status === 401) {
        localStorage.removeItem(STORAGE_TEACHER_TOKEN_KEY);
        setTeacherToken('');
        setTeacher(null);
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setExams(data.exams || []);
      } else {
        setTeacherError(data?.error || `İmtahanlar yüklənmədi (HTTP ${res.status})`);
      }
    } catch (err) {
      setTeacherError(err?.message || 'Serverlə əlaqə yaradılmadı.');
    } finally {
      setExamsLoading(false);
    }
  }, [teacherToken]);

  // Restore Teacher Session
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
          fetchTeacherExams(teacherToken);
        } else if (status === 401) {
          localStorage.removeItem(STORAGE_TEACHER_TOKEN_KEY);
          setTeacherToken('');
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [teacherToken, teacher, fetchTeacherExams]);

  // Auth Handlers
  const handleTeacherLogin = async (e) => {
    e.preventDefault();
    setTeacherAuthError('');
    setTeacherAuthSuccess('');
    setTeacherAuthLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/olympiad/teacher/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(teacherLoginForm),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setTeacherAuthError(data?.error || `Giriş xətası (HTTP ${res.status})`);
        return;
      }
      localStorage.setItem(STORAGE_TEACHER_TOKEN_KEY, data.token);
      setTeacherToken(data.token);
      setTeacher(data.teacher);
      setTeacherLoginForm({ email: '', password: '' });
      setWorkspaceView('exams');
      fetchTeacherExams(data.token);
    } catch (err) {
      setTeacherAuthError(
        err?.message ? `Şəbəkə xətası: ${err.message}` : 'Serverlə əlaqə yaradılmadı.'
      );
    } finally {
      setTeacherAuthLoading(false);
    }
  };

  const handleTeacherRegister = async (e) => {
    e.preventDefault();
    setTeacherAuthError('');
    setTeacherAuthSuccess('');
    setTeacherAuthLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/olympiad/teacher/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(teacherRegForm),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setTeacherAuthError(data?.error || `Qeydiyyat xətası (HTTP ${res.status})`);
        return;
      }
      localStorage.setItem(STORAGE_TEACHER_TOKEN_KEY, data.token);
      setTeacherToken(data.token);
      setTeacher(data.teacher);
      setTeacherRegForm({ first_name: '', last_name: '', school: '', email: '', password: '' });
      setWorkspaceView('exams');
      fetchTeacherExams(data.token);
    } catch (err) {
      setTeacherAuthError(
        err?.message ? `Şəbəkə xətası: ${err.message}` : 'Serverlə əlaqə yaradılmadı.'
      );
    } finally {
      setTeacherAuthLoading(false);
    }
  };

  const handleTeacherForgotSubmit = async (e) => {
    e.preventDefault();
    setForgotError('');
    setForgotLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/olympiad/teacher/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: forgotForm.email,
          school: forgotForm.school,
          new_password: forgotForm.new_password,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setForgotError(data?.error || 'Daxil edilən məlumatlar uyğun gəlmir');
        return;
      }
      setShowForgotModal(false);
      setForgotForm({ email: '', school: '', new_password: '' });
      setTeacherAuthError('');
      setTeacherAuthSuccess(data.message || 'Şifrəniz uğurla yeniləndi');
    } catch {
      setForgotError('Şəbəkə xətası baş verdi.');
    } finally {
      setForgotLoading(false);
    }
  };

  const handleTeacherLogout = () => {
    localStorage.removeItem(STORAGE_TEACHER_TOKEN_KEY);
    setTeacherToken('');
    setTeacher(null);
    setExams([]);
    setSelectedExam(null);
    setWorkspaceView('exams');
  };

  // Multi-Exam CRUD Handlers
  const handleSaveExam = async (e) => {
    e.preventDefault();
    setExamFormError('');
    setExamSaving(true);
    try {
      const isEdit = Boolean(examDraft.id);
      const url = isEdit
        ? `${API_URL}/api/olympiad/teacher/exams/${examDraft.id}`
        : `${API_URL}/api/olympiad/teacher/exams`;
      const res = await fetch(url, {
        method: isEdit ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${teacherToken}`,
        },
        body: JSON.stringify(examDraft),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setExamFormError(data?.error || 'İmtahan yadda saxlanılmadı.');
        return;
      }
      setShowExamModal(false);
      await fetchTeacherExams();
    } catch {
      setExamFormError('Şəbəkə xətası baş verdi.');
    } finally {
      setExamSaving(false);
    }
  };

  const handleToggleExamActive = async (exam) => {
    setTeacherError('');
    try {
      const res = await fetch(`${API_URL}/api/olympiad/teacher/exams/${exam.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${teacherToken}`,
        },
        body: JSON.stringify({ is_active: !exam.is_active }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        await fetchTeacherExams();
      } else {
        setTeacherError(data?.error || `Status dəyişdirilmədi (HTTP ${res.status})`);
      }
    } catch (err) {
      setTeacherError(err?.message || 'Şəbəkə xətası baş verdi.');
    }
  };

  const handleDeleteExam = async (examId) => {
    setTeacherError('');
    try {
      const res = await fetch(`${API_URL}/api/olympiad/teacher/exams/${examId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${teacherToken}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        await fetchTeacherExams();
      } else {
        setTeacherError(data?.error || `İmtahan silinmədi (HTTP ${res.status})`);
      }
    } catch (err) {
      setTeacherError(err?.message || 'Şəbəkə xətası baş verdi.');
    }
  };

  const handleCopyAccessCode = (exam) => {
    navigator.clipboard?.writeText(exam.access_code).catch(() => {});
    setCopiedCodeExamId(exam.id);
    setTimeout(() => setCopiedCodeExamId(null), 2000);
  };

  // Scoped Question Management
  const openQuestionsForExam = useCallback(
    async (exam) => {
      setSelectedExam(exam);
      setWorkspaceView('questions');
      setQuestionsLoading(true);
      setQuestionError('');
      setTeacherError('');
      try {
        const res = await fetch(`${API_URL}/api/olympiad/teacher/exams/${exam.id}/questions`, {
          headers: { Authorization: `Bearer ${teacherToken}` },
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.success) {
          const list = data.questions || [];
          setExamQuestions(list);
          setQuestionDraft(createEmptyQuestionDraft(list.length + 1, exam.subject || 'Ümumi'));
        } else {
          setQuestionError(data?.error || `Suallar yüklənmədi (HTTP ${res.status})`);
        }
      } catch (err) {
        setQuestionError(err?.message || 'Şəbəkə xətası baş verdi.');
      } finally {
        setQuestionsLoading(false);
      }
    },
    [teacherToken]
  );

  const handleSaveQuestion = async (e) => {
    e.preventDefault();
    if (!selectedExam) return;
    setQuestionSaving(true);
    setQuestionError('');
    try {
      const isEdit = Boolean(questionDraft.id);
      const url = isEdit
        ? `${API_URL}/api/olympiad/teacher/exams/${selectedExam.id}/questions/${questionDraft.id}`
        : `${API_URL}/api/olympiad/teacher/exams/${selectedExam.id}/questions`;
      const res = await fetch(url, {
        method: isEdit ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${teacherToken}`,
        },
        body: JSON.stringify(questionDraft),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setQuestionError(data?.error || 'Sual yadda saxlanılmadı.');
        return;
      }
      await openQuestionsForExam(selectedExam);
      fetchTeacherExams();
    } catch {
      setQuestionError('Şəbəkə xətası baş verdi.');
    } finally {
      setQuestionSaving(false);
    }
  };

  const handleDeleteQuestion = async (qId) => {
    if (!selectedExam) return;
    setQuestionError('');
    try {
      const res = await fetch(
        `${API_URL}/api/olympiad/teacher/exams/${selectedExam.id}/questions/${qId}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${teacherToken}` },
        }
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        await openQuestionsForExam(selectedExam);
        fetchTeacherExams();
      } else {
        setQuestionError(data?.error || `Sual silinmədi (HTTP ${res.status})`);
      }
    } catch (err) {
      setQuestionError(err?.message || 'Şəbəkə xətası baş verdi.');
    }
  };

  // Scoped Results & Manual Grading
  const openResultsForExam = useCallback(
    async (exam) => {
      setSelectedExam(exam);
      setWorkspaceView('results');
      setResultsLoading(true);
      setTeacherError('');
      setFilterCity('');
      setFilterEducationOffice('');
      setFilterSchool('');
      setFilterGrade('');
      setFilterSearch('');
      setExpandedViolationsId(null);
      try {
        const res = await fetch(`${API_URL}/api/olympiad/teacher/exams/${exam.id}/results`, {
          headers: { Authorization: `Bearer ${teacherToken}` },
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.success) {
          setResultsData(data);
        } else {
          setTeacherError(data?.error || `Nəticələr yüklənmədi (HTTP ${res.status})`);
        }
      } catch (err) {
        setTeacherError(err?.message || 'Şəbəkə xətası baş verdi.');
      } finally {
        setResultsLoading(false);
      }
    },
    [teacherToken]
  );

  const openGradingModal = (rec) => {
    setSelectedRecord(rec);
    setGradingMsg('');
    const initInputs = {};
    (resultsData?.questions || []).forEach((q) => {
      if (q.question_type === 'open') {
        const existingVal = rec.openScores?.[q.id];
        initInputs[q.id] = existingVal !== undefined && existingVal !== null ? String(existingVal) : '';
      }
    });
    setOpenGradeInputs(initInputs);
  };

  const handleSaveManualGrades = async (e) => {
    e.preventDefault();
    if (!selectedExam || !selectedRecord?.submission?.id) return;
    setGradingSaving(true);
    setGradingMsg('');

    const numericOpenScores = {};
    Object.entries(openGradeInputs).forEach(([qId, raw]) => {
      if (String(raw).trim() !== '') {
        numericOpenScores[qId] = Math.max(0, Number(raw) || 0);
      }
    });

    try {
      const res = await fetch(
        `${API_URL}/api/olympiad/teacher/exams/${selectedExam.id}/submissions/${selectedRecord.submission.id}/grade`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${teacherToken}`,
          },
          body: JSON.stringify({ open_scores: numericOpenScores }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setGradingMsg('✓ Qiymətləndirmə yadda saxlanıldı və ümumi bal yeniləndi');
        await openResultsForExam(selectedExam);
        // Update modal record preview
        setSelectedRecord((prev) =>
          prev
            ? {
                ...prev,
                submission: data.submission,
                closedScore: data.submission.closed_score,
                openScore: data.submission.open_score,
                score: data.submission.score,
                openScores: data.submission.open_scores || {},
              }
            : null
        );
      } else {
        setGradingMsg(`✕ Xəta: ${data?.error || `HTTP ${res.status}`}`);
      }
    } catch (err) {
      setGradingMsg(`✕ Şəbəkə xətası: ${err?.message || 'Qiymət saxlanılmadı'}`);
    } finally {
      setGradingSaving(false);
    }
  };

  // Filtered Results for Results Table
  const resultsRecords = useMemo(() => resultsData?.records || [], [resultsData]);

  const availableCities = useMemo(() => {
    const set = new Set();
    resultsRecords.forEach((r) => {
      if (r.student?.city) set.add(r.student.city);
    });
    return Array.from(set).sort();
  }, [resultsRecords]);

  const availableOffices = useMemo(() => {
    const set = new Set();
    resultsRecords.forEach((r) => {
      if (r.student?.education_office) set.add(r.student.education_office);
    });
    return Array.from(set).sort();
  }, [resultsRecords]);

  const availableSchools = useMemo(() => {
    const set = new Set();
    resultsRecords.forEach((r) => {
      if (filterCity && r.student?.city !== filterCity) return;
      if (filterEducationOffice && r.student?.education_office !== filterEducationOffice) return;
      if (r.student?.school) set.add(r.student.school);
    });
    return Array.from(set).sort();
  }, [resultsRecords, filterCity, filterEducationOffice]);

  const filteredRecords = useMemo(() => {
    const q = filterSearch.trim().toLowerCase();
    return resultsRecords.filter((r) => {
      const st = r.student || {};
      if (filterCity && st.city !== filterCity) return false;
      if (filterEducationOffice && st.education_office !== filterEducationOffice) return false;
      if (filterSchool && st.school !== filterSchool) return false;
      if (filterGrade && String(st.grade) !== String(filterGrade)) return false;
      if (q) {
        const hay = `${st.utis_code || ''} ${st.first_name || ''} ${st.last_name || ''} ${
          st.father_name || ''
        } ${st.school || ''} ${st.education_office || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [resultsRecords, filterCity, filterEducationOffice, filterSchool, filterGrade, filterSearch]);

  // ===========================================================================
  // RENDER: NOT LOGGED IN (Teacher Login, Register + Forgot Password Modal)
  // ===========================================================================
  if (!teacher) {
    return (
      <>
        <div className="max-w-lg mx-auto bg-[#21201d] border border-white/[0.08] rounded-2xl p-6 space-y-5 shadow-xl">
          <div className="grid grid-cols-2 gap-2 bg-[#181715] p-1.5 rounded-xl border border-white/[0.08]">
            <button
              type="button"
              onClick={() => {
                setTeacherAuthMode('login');
                setTeacherAuthError('');
                setTeacherAuthSuccess('');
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
                setTeacherAuthSuccess('');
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

          {teacherAuthSuccess && (
            <div className="p-3.5 rounded-xl bg-[#81b64c]/15 border border-[#81b64c]/50 text-[#8fc458] text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{teacherAuthSuccess}</span>
            </div>
          )}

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
                  <label className="block text-xs font-bold text-[#bababa] mb-1.5">Soyad *</label>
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

        {/* Teacher Forgot Password Modal */}
        {showForgotModal && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                <h3 className="text-base font-black text-white flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-[#81b64c]" />
                  <span>Şifrə Bərpası (Müəllim)</span>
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

              <form onSubmit={handleTeacherForgotSubmit} className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-[#bababa] mb-1">
                    Qeydiyyat Email-i *
                  </label>
                  <input
                    type="email"
                    required
                    value={forgotForm.email}
                    onChange={(e) => setForgotForm({ ...forgotForm, email: e.target.value })}
                    placeholder="muellim@mekteb.edu.az"
                    className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#bababa] mb-1">
                    Məktəb / Qurum *
                  </label>
                  <input
                    type="text"
                    required
                    value={forgotForm.school}
                    onChange={(e) => setForgotForm({ ...forgotForm, school: e.target.value })}
                    placeholder="Bakı 20 nömrəli məktəb-lisey"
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
  // RENDER: LOGGED-IN TEACHER MULTI-EXAM DASHBOARD
  // ===========================================================================
  return (
    <div className="space-y-6">
      {/* Teacher Header Bar */}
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

      {teacherError && (
        <div className="p-4 rounded-xl bg-rose-950/60 border border-rose-500/50 text-rose-200 text-xs font-bold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{teacherError}</span>
        </div>
      )}

      {/* VIEW 1: MULTI-EXAM LIST */}
      {workspaceView === 'exams' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-black text-white">İmtahanlarım ({exams.length})</h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fetchTeacherExams()}
                className="px-3.5 py-2.5 rounded-xl bg-[#21201d] hover:bg-[#33302c] border border-white/[0.08] text-xs font-bold text-white flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${examsLoading ? 'animate-spin' : ''}`} />
                <span>Yenilə</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setExamFormError('');
                  setExamDraft(createEmptyExamDraft(teacher.school));
                  setShowExamModal(true);
                }}
                className="px-4 py-2.5 rounded-xl font-extrabold text-xs uppercase tracking-wider bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] text-white flex items-center gap-2 shadow-lg"
              >
                <Plus className="w-4 h-4" />
                <span>Yeni İmtahan Yarat</span>
              </button>
            </div>
          </div>

          {exams.length === 0 && !examsLoading ? (
            <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl p-10 text-center space-y-3">
              <BookOpen className="w-9 h-9 text-[#81b64c] mx-auto" />
              <div className="text-sm font-bold text-white">
                Hələ heç bir imtahan yaratmamısınız
              </div>
              <p className="text-xs text-[#bababa]">
                &quot;Yeni İmtahan Yarat&quot; düyməsinə klikləyərək ilk olimpiadanızı yaradın.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {exams.map((ex) => (
                <div
                  key={ex.id}
                  className={`bg-[#21201d] border rounded-2xl p-5 space-y-4 shadow-lg transition-all ${
                    ex.is_active ? 'border-white/[0.08]' : 'border-white/[0.04] opacity-75'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-md bg-[#81b64c]/15 border border-[#81b64c]/40 text-[#8fc458] text-[11px] font-extrabold">
                          {ex.subject}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                            ex.is_active
                              ? 'bg-[#81b64c]/20 border-[#81b64c]/40 text-[#8fc458]'
                              : 'bg-[#2a2825] border-white/[0.08] text-[#bababa]'
                          }`}
                        >
                          {ex.is_active ? 'Aktiv' : 'Deaktiv'}
                        </span>
                      </div>
                      <h3 className="text-base font-black text-white">{ex.title}</h3>
                      <div className="text-[11px] text-[#bababa]">{ex.school_name}</div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleExamActive(ex)}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-extrabold border transition-all ${
                        ex.is_active
                          ? 'bg-[#81b64c]/20 border-[#81b64c] text-[#8fc458]'
                          : 'bg-[#2a2825] border-white/[0.08] text-[#bababa] hover:text-white'
                      }`}
                    >
                      {ex.is_active ? 'Deaktiv Et' : 'Aktiv Et'}
                    </button>
                  </div>

                  {/* Exam Meta Badges */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="bg-[#2a2825] border border-white/[0.08] rounded-xl p-2.5">
                      <span className="text-[10px] text-[#bababa] block">Giriş Kodu</span>
                      <button
                        type="button"
                        onClick={() => handleCopyAccessCode(ex)}
                        className="mt-0.5 font-mono text-xs font-black text-[#8fc458] flex items-center gap-1"
                      >
                        <span>{ex.access_code}</span>
                        {copiedCodeExamId === ex.id ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <Copy className="w-3 h-3 text-[#bababa]" />
                        )}
                      </button>
                    </div>
                    <div className="bg-[#2a2825] border border-white/[0.08] rounded-xl p-2.5">
                      <span className="text-[10px] text-[#bababa] block">Müddət</span>
                      <span className="mt-0.5 font-mono text-xs font-black text-white block">
                        {ex.duration_minutes} dəq
                      </span>
                    </div>
                    <div className="bg-[#2a2825] border border-white/[0.08] rounded-xl p-2.5">
                      <span className="text-[10px] text-[#bababa] block">Suallar</span>
                      <span className="mt-0.5 font-mono text-xs font-black text-white block">
                        {ex.questionCount || 0} sual
                      </span>
                    </div>
                    <div className="bg-[#2a2825] border border-white/[0.08] rounded-xl p-2.5">
                      <span className="text-[10px] text-[#bababa] block">İştirakçı</span>
                      <span className="mt-0.5 font-mono text-xs font-black text-[#8fc458] block">
                        {ex.submissionCount || 0} şagird
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-[#bababa]">
                    <span className="px-2 py-0.5 rounded bg-[#181715] border border-white/[0.06]">
                      Maks. pozuntu: {ex.max_violations}
                    </span>
                    {ex.shuffle_questions && (
                      <span className="px-2 py-0.5 rounded bg-[#181715] border border-white/[0.06]">
                        Suallar qarışır
                      </span>
                    )}
                    {ex.shuffle_options && (
                      <span className="px-2 py-0.5 rounded bg-[#181715] border border-white/[0.06]">
                        Variantlar qarışır
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.08]">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openQuestionsForExam(ex)}
                        className="px-3.5 py-2 rounded-xl bg-[#2a2825] hover:bg-[#33302c] border border-white/[0.08] text-xs font-bold text-white flex items-center gap-1.5"
                      >
                        <BookOpen className="w-3.5 h-3.5 text-[#81b64c]" />
                        <span>Sualları İdarə Et</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openResultsForExam(ex)}
                        className="px-3.5 py-2 rounded-xl bg-[#81b64c] hover:bg-[#8fc458] border-b-2 border-[#5d8734] text-xs font-extrabold text-white flex items-center gap-1.5"
                      >
                        <BarChart3 className="w-3.5 h-3.5" />
                        <span>Nəticələr</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setExamFormError('');
                          setExamDraft({
                            id: ex.id,
                            title: ex.title || '',
                            subject: ex.subject || 'İnformatika',
                            school_name: ex.school_name || '',
                            description: ex.description || '',
                            duration_minutes: ex.duration_minutes || 45,
                            access_code: ex.access_code || '',
                            max_violations: ex.max_violations || 3,
                            shuffle_questions: Boolean(ex.shuffle_questions),
                            shuffle_options: Boolean(ex.shuffle_options),
                            is_active: Boolean(ex.is_active),
                            show_results_immediately:
                              ex.show_results_immediately !== undefined
                                ? Boolean(ex.show_results_immediately)
                                : true,
                          });
                          setShowExamModal(true);
                        }}
                        className="p-2 rounded-lg bg-[#2a2825] hover:bg-[#33302c] border border-white/[0.08] text-[#bababa] hover:text-white"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteExam(ex.id)}
                        className="p-2 rounded-lg bg-[#2a2825] hover:bg-rose-950/60 border border-white/[0.08] text-[#bababa] hover:text-rose-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: QUESTION EDITOR SCOPED TO SELECTED EXAM */}
      {workspaceView === 'questions' && selectedExam && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setWorkspaceView('exams');
                  setSelectedExam(null);
                }}
                className="px-3.5 py-2 rounded-xl bg-[#21201d] hover:bg-[#33302c] border border-white/[0.08] text-xs font-bold text-white flex items-center gap-1.5"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>İmtahanlara Qayıt</span>
              </button>
              <div>
                <h2 className="text-lg font-black text-white">{selectedExam.title}</h2>
                <span className="text-xs text-[#8fc458] font-mono">
                  {selectedExam.subject} • Kod: {selectedExam.access_code}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => openResultsForExam(selectedExam)}
              className="px-4 py-2 rounded-xl bg-[#2a2825] hover:bg-[#33302c] border border-white/[0.08] text-xs font-bold text-white flex items-center gap-1.5"
            >
              <BarChart3 className="w-3.5 h-3.5 text-[#81b64c]" />
              <span>Nəticələrə Bax</span>
            </button>
          </div>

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
                      setQuestionDraft(
                        createEmptyQuestionDraft(examQuestions.length + 1, selectedExam.subject)
                      )
                    }
                    className="text-xs font-bold text-[#bababa] hover:text-white"
                  >
                    Ləğv Et
                  </button>
                )}
              </div>

              <div>
                <span className="block text-xs font-bold text-[#bababa] mb-1.5">Sual Tipi</span>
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
                    onClick={() => setQuestionDraft({ ...questionDraft, question_type: 'open' })}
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
                  <label className="block text-xs font-bold text-[#bababa] mb-1">Mövzu</label>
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
                  <label className="block text-xs font-bold text-[#bababa] mb-1">Sıra №</label>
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
                  Kod Parçası (İxtiyari)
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
                    Nümunə / İstinad Cavab (İxtiyari — Nəticələr panelində əl ilə yoxlanılır)
                  </label>
                  <input
                    type="text"
                    value={questionDraft.correct_answer}
                    onChange={(e) =>
                      setQuestionDraft({ ...questionDraft, correct_answer: e.target.value })
                    }
                    placeholder="Məs: O(N log N) və ya qiymətləndirmə meyarı"
                    className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-3.5 py-2.5 text-sm font-mono text-[#8fc458]"
                  />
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
                        onClick={() => setQuestionDraft({ ...questionDraft, correct_option: opt })}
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

            {/* Live Preview & Scoped Question List */}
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
                    Şagird yazılı cavab yazacaq...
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
                    Bu İmtahanın Sualları ({examQuestions.length})
                  </span>
                  {questionsLoading && <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#81b64c]" />}
                </div>
                <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                  {examQuestions.length === 0 ? (
                    <div className="text-xs text-[#bababa] py-4 text-center">
                      Hələ sual əlavə edilməyib.
                    </div>
                  ) : (
                    examQuestions.map((q, idx) => {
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
                              {q.topic} • {q.points} bal
                              {!isOpen && ` • Düzgün: ${q.correct_option}`}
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
                                  topic: q.topic || selectedExam.subject || 'Ümumi',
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
                    })
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 3: RESULTS PANEL, MANUAL GRADING & EXCEL EXPORT */}
      {workspaceView === 'results' && selectedExam && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setWorkspaceView('exams');
                  setSelectedExam(null);
                  setResultsData(null);
                }}
                className="px-3.5 py-2 rounded-xl bg-[#21201d] hover:bg-[#33302c] border border-white/[0.08] text-xs font-bold text-white flex items-center gap-1.5"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>İmtahanlara Qayıt</span>
              </button>
              <div>
                <h2 className="text-lg font-black text-white">
                  Nəticələr: {selectedExam.title}
                </h2>
                <span className="text-xs text-[#8fc458] font-mono">
                  {selectedExam.subject} • Maks. bal: {resultsData?.summary?.totalMaxScore ?? 0}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openResultsForExam(selectedExam)}
                className="px-3.5 py-2.5 rounded-xl bg-[#21201d] hover:bg-[#33302c] border border-white/[0.08] text-xs font-bold text-white flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${resultsLoading ? 'animate-spin' : ''}`} />
                <span>Yenilə</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  exportOlympiadWorkbook({
                    records: resultsRecords,
                    questions: resultsData?.questions || [],
                    exam: selectedExam,
                  })
                }
                className="px-4 py-2.5 rounded-xl font-extrabold text-xs uppercase tracking-wider bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] text-white flex items-center gap-2 shadow-lg"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Excel-ə Yüklə (.xlsx)</span>
              </button>
            </div>
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl p-4">
              <span className="text-xs font-bold text-[#bababa] block">Ümumi İştirak</span>
              <span className="text-2xl font-black text-white font-mono mt-1 block">
                {resultsData?.summary?.totalSubmissions ?? 0}
              </span>
            </div>
            <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl p-4">
              <span className="text-xs font-bold text-[#bababa] block">Davam edir</span>
              <span className="text-2xl font-black text-sky-300 font-mono mt-1 block">
                {resultsData?.summary?.inProgressCount ?? 0}
              </span>
            </div>
            <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl p-4">
              <span className="text-xs font-bold text-[#bababa] block">Tamamlanıb</span>
              <span className="text-2xl font-black text-[#8fc458] font-mono mt-1 block">
                {resultsData?.summary?.finishedCount ?? 0}
              </span>
            </div>
            <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl p-4">
              <span className="text-xs font-bold text-[#bababa] block">Dayandırılıb</span>
              <span className="text-2xl font-black text-rose-400 font-mono mt-1 block">
                {resultsData?.summary?.terminatedCount ?? 0}
              </span>
            </div>
            <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl p-4">
              <span className="text-xs font-bold text-[#bababa] block">Orta Bal</span>
              <span className="text-2xl font-black text-white font-mono mt-1 block">
                {resultsData?.summary?.averageScore ?? 0}
              </span>
            </div>
          </div>

          {/* Filters */}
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
              {(availableOffices.length > 0 ? availableOffices : EDUCATION_OFFICES).map((office) => (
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
                    <th className="px-4 py-3">Ad Soyad / UTİS</th>
                    <th className="px-4 py-3">Məktəb / Sinif</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Qapalı Bal</th>
                    <th className="px-4 py-3">Açıq Bal</th>
                    <th className="px-4 py-3">Toplam Bal</th>
                    <th className="px-4 py-3">Pozuntu</th>
                    <th className="px-4 py-3">Əməliyyat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {filteredRecords.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-8 text-center text-[#bababa]">
                        Nəticə tapılmadı.
                      </td>
                    </tr>
                  ) : (
                    filteredRecords.map((rec, idx) => {
                      const st = rec.student || {};
                      const sub = rec.submission || {};
                      const statusMeta = submissionStatusMeta(rec.status);
                      const isExpanded = expandedViolationsId === sub.id;
                      const logs = rec.violationLogs || [];

                      return (
                        <React.Fragment key={sub.id || idx}>
                          <tr className="hover:bg-[#2a2825] transition-colors">
                            <td className="px-4 py-3 font-mono text-[#bababa]">{idx + 1}</td>
                            <td className="px-4 py-3">
                              <div className="font-bold text-white">
                                {st.first_name} {st.last_name} {st.father_name}
                              </div>
                              <div className="font-mono text-[11px] text-[#8fc458]">
                                UTİS: {st.utis_code}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-[#bababa]">
                              <div className="text-white">{st.school}</div>
                              <div className="text-[11px]">
                                {st.city} • {st.grade}-ci sinif
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`px-2 py-0.5 rounded border text-[10px] font-bold ${statusMeta.badgeClass}`}
                              >
                                {statusMeta.label}
                              </span>
                            </td>
                            <td className="px-4 py-3 font-mono text-white font-bold">
                              {rec.closedScore}
                            </td>
                            <td className="px-4 py-3 font-mono text-sky-300 font-bold">
                              {rec.openScore}
                            </td>
                            <td className="px-4 py-3 font-mono font-black text-[#8fc458]">
                              {rec.score}/{rec.maxScore}
                            </td>
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedViolationsId(isExpanded ? null : sub.id)
                                }
                                className={`px-2 py-1 rounded-lg border font-mono text-[11px] font-bold inline-flex items-center gap-1 ${
                                  rec.violationCount > 0
                                    ? 'bg-rose-950/60 border-rose-500/40 text-rose-300'
                                    : 'bg-[#181715] border-white/[0.08] text-[#bababa]'
                                }`}
                              >
                                <span>{rec.violationCount}</span>
                                {rec.violationCount > 0 &&
                                  (isExpanded ? (
                                    <ChevronUp className="w-3 h-3" />
                                  ) : (
                                    <ChevronDown className="w-3 h-3" />
                                  ))}
                              </button>
                            </td>
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                onClick={() => openGradingModal(rec)}
                                className="px-3 py-1.5 rounded-lg bg-[#2a2825] hover:bg-[#33302c] border border-white/[0.08] text-xs font-bold text-white flex items-center gap-1"
                              >
                                <Eye className="w-3.5 h-3.5 text-[#81b64c]" />
                                <span>Yoxla</span>
                              </button>
                            </td>
                          </tr>
                          {isExpanded && logs.length > 0 && (
                            <tr className="bg-[#181715]">
                              <td colSpan={9} className="px-4 py-3">
                                <div className="text-[11px] font-bold text-rose-300 mb-1.5 flex items-center gap-1.5">
                                  <ShieldAlert className="w-3.5 h-3.5" />
                                  <span>Qayda Pozuntusu Tarixçəsi:</span>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                  {logs.map((log, lIdx) => (
                                    <span
                                      key={lIdx}
                                      className="px-2.5 py-1 rounded-lg bg-rose-950/40 border border-rose-500/30 text-[11px] font-mono text-rose-200"
                                    >
                                      #{lIdx + 1} {violationTypeToLabel(log.type)} —{' '}
                                      {formatBakuDateTime(log.timestamp)}
                                    </span>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* CREATE / EDIT EXAM MODAL */}
      {showExamModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl">
            <div className="p-5 border-b border-white/[0.08] flex items-center justify-between">
              <h3 className="text-lg font-black text-white">
                {examDraft.id ? 'İmtahanı Redaktə Et' : 'Yeni İmtahan Yarat'}
              </h3>
              <button
                type="button"
                onClick={() => setShowExamModal(false)}
                className="p-2 rounded-lg bg-[#2a2825] text-[#bababa] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveExam} className="p-6 overflow-y-auto space-y-4">
              {examFormError && (
                <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/50 text-rose-200 text-xs font-bold">
                  {examFormError}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#bababa] mb-1">
                  İmtahanın adı *
                </label>
                <input
                  type="text"
                  required
                  value={examDraft.title}
                  onChange={(e) => setExamDraft({ ...examDraft, title: e.target.value })}
                  placeholder="Məs: Payız İnformatika Olimpiadası 2026"
                  className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#bababa] mb-1">Fənn *</label>
                  <input
                    type="text"
                    required
                    value={examDraft.subject}
                    onChange={(e) => setExamDraft({ ...examDraft, subject: e.target.value })}
                    placeholder="İnformatika, Riyaziyyat, Fizika..."
                    className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#bababa] mb-1">
                    Məktəb / Qurum *
                  </label>
                  <input
                    type="text"
                    required
                    value={examDraft.school_name}
                    onChange={(e) => setExamDraft({ ...examDraft, school_name: e.target.value })}
                    className="w-full bg-[#181715] border border-white/[0.08] focus:border-[#81b64c] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#bababa] mb-1">
                  Qısa təlimat (İxtiyari)
                </label>
                <textarea
                  rows={2}
                  value={examDraft.description}
                  onChange={(e) => setExamDraft({ ...examDraft, description: e.target.value })}
                  placeholder="Şagirdlər üçün əlavə qeydlər..."
                  className="w-full bg-[#181715] border border-white/[0.08] rounded-xl px-3.5 py-2 text-xs text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#bababa] mb-1">
                    Müddət (dəqiqə) *
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={360}
                    required
                    value={examDraft.duration_minutes}
                    onChange={(e) =>
                      setExamDraft({
                        ...examDraft,
                        duration_minutes: Number(e.target.value) || 45,
                      })
                    }
                    className="w-full bg-[#181715] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-sm font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#bababa] mb-1">
                    Maksimum Pozuntu Limiti *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    required
                    value={examDraft.max_violations}
                    onChange={(e) =>
                      setExamDraft({
                        ...examDraft,
                        max_violations: Number(e.target.value) || 3,
                      })
                    }
                    className="w-full bg-[#181715] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-sm font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#bababa] mb-1">
                    Giriş kodu *
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      required
                      value={examDraft.access_code}
                      onChange={(e) =>
                        setExamDraft({ ...examDraft, access_code: e.target.value.toUpperCase() })
                      }
                      className="w-full bg-[#181715] border border-white/[0.08] rounded-xl px-3 py-2 text-sm font-mono uppercase text-[#8fc458]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setExamDraft({ ...examDraft, access_code: generateRandomAccessCode(6) })
                      }
                      title="Kod yarat"
                      className="px-2.5 py-2 rounded-xl bg-[#2a2825] hover:bg-[#33302c] border border-white/[0.08] text-xs font-bold text-white shrink-0 flex items-center gap-1"
                    >
                      <Wand2 className="w-3.5 h-3.5 text-[#81b64c]" />
                      <span>Kod yarat</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <label className="flex items-center gap-2.5 bg-[#2a2825] border border-white/[0.08] rounded-xl p-3 text-xs font-bold text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(examDraft.shuffle_questions)}
                    onChange={(e) =>
                      setExamDraft({ ...examDraft, shuffle_questions: e.target.checked })
                    }
                    className="accent-[#81b64c] w-4 h-4"
                  />
                  <span>Sualları qarışdır</span>
                </label>
                <label className="flex items-center gap-2.5 bg-[#2a2825] border border-white/[0.08] rounded-xl p-3 text-xs font-bold text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(examDraft.shuffle_options)}
                    onChange={(e) =>
                      setExamDraft({ ...examDraft, shuffle_options: e.target.checked })
                    }
                    className="accent-[#81b64c] w-4 h-4"
                  />
                  <span>Variantları qarışdır</span>
                </label>
                <label className="flex items-center gap-2.5 bg-[#2a2825] border border-white/[0.08] rounded-xl p-3 text-xs font-bold text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(examDraft.is_active)}
                    onChange={(e) => setExamDraft({ ...examDraft, is_active: e.target.checked })}
                    className="accent-[#81b64c] w-4 h-4"
                  />
                  <span>Status: Aktivdir</span>
                </label>
                <label className="flex items-center gap-2.5 bg-[#2a2825] border border-white/[0.08] rounded-xl p-3 text-xs font-bold text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(examDraft.show_results_immediately)}
                    onChange={(e) =>
                      setExamDraft({ ...examDraft, show_results_immediately: e.target.checked })
                    }
                    className="accent-[#81b64c] w-4 h-4"
                  />
                  <span>Bitirən kimi təhlili göstər</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setShowExamModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-[#2a2825] border border-white/[0.08] text-xs font-bold text-white"
                >
                  Ləğv et
                </button>
                <button
                  type="submit"
                  disabled={examSaving}
                  className="px-5 py-2.5 rounded-xl bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] text-xs font-extrabold text-white flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{examSaving ? 'Saxlanır...' : 'Yadda Saxla'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* STUDENT SUBMISSION DETAIL & MANUAL OPEN-QUESTION GRADING MODAL */}
      {selectedRecord && resultsData && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl max-w-3xl w-full max-h-[88vh] flex flex-col shadow-2xl">
            <div className="p-5 border-b border-white/[0.08] flex items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-black text-white">
                  {selectedRecord.student?.first_name} {selectedRecord.student?.last_name}{' '}
                  {selectedRecord.student?.father_name}
                </h3>
                <div className="text-xs font-mono text-[#8fc458]">
                  UTİS: {selectedRecord.student?.utis_code} • {selectedRecord.student?.school} (
                  {selectedRecord.student?.grade}-ci sinif)
                </div>
                <div className="text-xs font-mono text-[#bababa] mt-1">
                  Qapalı: <strong className="text-white">{selectedRecord.closedScore}</strong> •
                  Açıq: <strong className="text-sky-300">{selectedRecord.openScore}</strong> •
                  Toplam: <strong className="text-[#8fc458]">{selectedRecord.score}/{selectedRecord.maxScore}</strong>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRecord(null)}
                className="p-2 rounded-lg bg-[#2a2825] text-[#bababa] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveManualGrades} className="p-5 overflow-y-auto space-y-4">
              {gradingMsg && (
                <div className="p-3 rounded-xl bg-[#81b64c]/15 border border-[#81b64c]/45 text-xs font-bold text-[#8fc458]">
                  {gradingMsg}
                </div>
              )}

              {/* Violation Log Details */}
              {(selectedRecord.violationLogs || []).length > 0 && (
                <div className="bg-rose-950/30 border border-rose-500/40 rounded-xl p-3.5 space-y-2">
                  <div className="text-xs font-bold text-rose-300 flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4" />
                    <span>
                      Qayda Pozuntuları ({selectedRecord.violationCount} dəfə)
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {selectedRecord.violationLogs.map((v, vIdx) => (
                      <span
                        key={vIdx}
                        className="px-2.5 py-1 rounded-lg bg-[#181715] border border-rose-500/30 text-[11px] font-mono text-rose-200"
                      >
                        #{vIdx + 1} {violationTypeToLabel(v.type)} ({formatBakuDateTime(v.timestamp)})
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Questions & Manual Open Grading Inputs */}
              <div className="space-y-3">
                {(resultsData.questions || []).map((q, idx) => {
                  const isOpen = q.question_type === 'open';
                  const chosen = String(selectedRecord.answers?.[q.id] ?? '').trim();

                  if (isOpen) {
                    return (
                      <div
                        key={q.id}
                        className="bg-[#2a2825] border border-sky-500/40 rounded-xl p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-sky-300">
                            Sual #{idx + 1} (Açıq Sual) — Maks. {q.points} bal
                          </span>
                          <div className="flex items-center gap-2">
                            <label className="text-xs font-bold text-[#bababa]">
                              Verilən Bal:
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={q.points}
                              step={1}
                              value={openGradeInputs[q.id] ?? ''}
                              onChange={(e) =>
                                setOpenGradeInputs({
                                  ...openGradeInputs,
                                  [q.id]: e.target.value,
                                })
                              }
                              placeholder={`0..${q.points}`}
                              className="w-24 bg-[#181715] border border-white/[0.12] focus:border-[#81b64c] rounded-lg px-2.5 py-1.5 text-xs font-mono text-[#8fc458] focus:outline-none"
                            />
                          </div>
                        </div>
                        <div className="text-xs font-semibold text-white">{q.question_text}</div>
                        {q.correct_answer && (
                          <div className="text-[11px] font-mono text-[#bababa]">
                            İstinad cavab: <span className="text-[#8fc458]">{q.correct_answer}</span>
                          </div>
                        )}
                        <div className="bg-[#181715] border border-white/[0.08] rounded-lg p-3 text-xs font-mono text-white whitespace-pre-wrap">
                          <span className="text-[#bababa] block mb-1">Şagirdin yazılı cavabı:</span>
                          {chosen || '(Boş buraxılıb)'}
                        </div>
                      </div>
                    );
                  }

                  const isRight = Boolean(
                    chosen &&
                      chosen.toUpperCase() === String(q.correct_option || '').trim().toUpperCase()
                  );

                  return (
                    <div
                      key={q.id}
                      className="bg-[#2a2825] border border-white/[0.08] rounded-xl p-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-bold text-white block truncate">
                          Sual #{idx + 1} (Qapalı • {q.points} bal): {q.question_text}
                        </span>
                        <span className="text-[11px] font-mono text-[#bababa]">
                          Düzgün variant: {q.correct_option}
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

              {(resultsData.questions || []).some((q) => q.question_type === 'open') && (
                <div className="flex justify-end gap-2 pt-3 border-t border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setSelectedRecord(null)}
                    className="px-4 py-2.5 rounded-xl bg-[#2a2825] border border-white/[0.08] text-xs font-bold text-white"
                  >
                    Bağla
                  </button>
                  <button
                    type="submit"
                    disabled={gradingSaving}
                    className="px-5 py-2.5 rounded-xl bg-[#81b64c] hover:bg-[#8fc458] border-b-4 border-[#5d8734] text-xs font-extrabold text-white flex items-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{gradingSaving ? 'Saxlanır...' : 'Qiymətləndirməni Yadda Saxla'}</span>
                  </button>
                </div>
              )}
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
