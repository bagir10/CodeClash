import crypto from 'node:crypto';

const DEFAULT_ADMIN_PASSWORD = process.env.OLYMPIAD_ADMIN_PASSWORD || 'CodeClashAdmin2026';
const SESSION_SECRET =
  process.env.OLYMPIAD_JWT_SECRET ||
  process.env.JWT_SECRET ||
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  'codeclash-olympiad-secret-2026';

const VALID_OPTIONS = new Set(['A', 'B', 'C', 'D']);
const VALID_VIOLATION_TYPES = new Set(['tab_switch', 'window_blur', 'fullscreen_exit']);
const CACHE_TTL_SETTINGS_MS = 5000;
const CACHE_TTL_QUESTIONS_MS = 15000;

const DEFAULT_SETTINGS = {
  id: 1,
  title: 'Respublika Məktəblərarası İnformatika Olimpiadası',
  window_start: '10:00',
  window_end: '18:00',
  duration_minutes: 60,
  is_active: true,
  show_results_immediately: true,
  updated_at: new Date().toISOString(),
};

const INITIAL_SAMPLE_QUESTIONS = [
  {
    order_index: 1,
    topic: 'Python Əsasları',
    question_type: 'closed',
    question_text: 'Aşağıdakı Python kodunun ekrana çap edəcəyi nəticə nə olacaq?',
    code_snippet: 'nums = [2, 4, 6, 8]\nprint(nums[1:3])',
    option_a: '[2, 4]',
    option_b: '[4, 6]',
    option_c: '[4, 6, 8]',
    option_d: '[2, 4, 6]',
    correct_option: 'B',
    correct_answer: null,
    points: 10,
  },
  {
    order_index: 2,
    topic: 'Dövrlər',
    question_type: 'closed',
    question_text: 'Bu kod icra olunduqda `total` dəyişəninin son qiyməti neçə olacaq?',
    code_snippet: 'total = 0\nfor i in range(1, 6):\n    if i % 2 == 1:\n        total += i\nprint(total)',
    option_a: '6',
    option_b: '9',
    option_c: '10',
    option_d: '15',
    correct_option: 'B',
    correct_answer: null,
    points: 10,
  },
  {
    order_index: 3,
    topic: 'Sətirlər',
    question_type: 'closed',
    question_text: 'Python-da aşağıdakı ifadənin nəticəsi hansıdır?',
    code_snippet: 's = "Olimpiada"\nprint(s[::-1][:3])',
    option_a: 'ada',
    option_b: 'Oli',
    option_c: 'iad',
    option_d: 'daO',
    correct_option: 'A',
    correct_answer: null,
    points: 10,
  },
  {
    order_index: 4,
    topic: 'Say Sistemləri',
    question_type: 'closed',
    question_text: 'Onluq say sistemindəki 45 ədədinin ikilik (binary) yazılışı hansıdır?',
    code_snippet: null,
    option_a: '101101',
    option_b: '101110',
    option_c: '110101',
    option_d: '101011',
    correct_option: 'A',
    correct_answer: null,
    points: 10,
  },
  {
    order_index: 5,
    topic: 'Alqoritm Mürəkkəbliyi',
    question_type: 'closed',
    question_text: 'Sıralanmış N elementli massivdə İkili Axtarış (Binary Search) alqoritminin ən pis hal zaman mürəkkəbliyi nədir?',
    code_snippet: null,
    option_a: 'O(1)',
    option_b: 'O(N)',
    option_c: 'O(log N)',
    option_d: 'O(N log N)',
    correct_option: 'C',
    correct_answer: null,
    points: 10,
  },
];

// =============================================================================
// CRYPTO & HELPERS (scryptSync + HMAC-SHA256 Token)
// =============================================================================

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derivedBuf = crypto.scryptSync(String(password), salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derivedBuf.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, keyBuf);
}

function signStudentToken(student) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      studentId: student.id,
      utis_code: student.utis_code,
      exp: Date.now() + 24 * 60 * 60 * 1000,
    })
  ).toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`${header}.${payload}`)
    .digest('base64url');
  return `${header}.${payload}.${signature}`;
}

function verifyStudentToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, signature] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`${header}.${payload}`)
    .digest('base64url');

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!decoded?.studentId || !decoded?.exp || Date.now() > decoded.exp) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function signTeacherToken(teacher) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      role: 'teacher',
      teacherId: teacher.id,
      email: teacher.email,
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    })
  ).toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`${header}.${payload}`)
    .digest('base64url');
  return `${header}.${payload}.${signature}`;
}

function verifyTeacherToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, signature] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`${header}.${payload}`)
    .digest('base64url');

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (decoded?.role !== 'teacher' || !decoded?.teacherId || !decoded?.exp || Date.now() > decoded.exp) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function isAdminAuthorized(req) {
  const authHeader = String(req.headers.authorization || '');
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const teacherToken = String(req.headers['x-teacher-token'] || bearerToken || '');
  if (teacherToken) {
    const decoded = verifyTeacherToken(teacherToken);
    if (decoded) {
      req.olympiadTeacherPayload = decoded;
      return true;
    }
  }

  const provided = String(req.headers['x-admin-password'] || req.body?.adminPassword || '');
  const expected = String(process.env.OLYMPIAD_ADMIN_PASSWORD || DEFAULT_ADMIN_PASSWORD);
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

function normalizePhone(phone) {
  return String(phone || '').replace(/[\s\-().]/g, '').trim();
}

function fisherYatesShuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// =============================================================================
// ASIA/BAKU TIME WINDOW HELPERS (Legacy Support)
// =============================================================================

function parseTimeToSeconds(hhmm, fallbackSec) {
  const match = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return fallbackSec;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return fallbackSec;
  return h * 3600 + m * 60;
}

function getBakuClockInfo(now = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Baku',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = {};
  for (const p of formatter.formatToParts(now)) {
    parts[p.type] = p.value;
  }
  const hour = Number(parts.hour) % 24;
  const minute = Number(parts.minute);
  const second = Number(parts.second);
  return {
    dateStr: `${parts.year}-${parts.month}-${parts.day}`,
    timeStr: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}`,
    secondsSinceMidnight: hour * 3600 + minute * 60 + second,
  };
}

function evaluateExamWindow(settings, now = new Date()) {
  const baku = getBakuClockInfo(now);
  const startSec = parseTimeToSeconds(settings?.window_start, 10 * 3600);
  const endSec = parseTimeToSeconds(settings?.window_end, 18 * 3600);

  if (!settings?.is_active) {
    return {
      windowState: 'inactive',
      serverTimeBaku: baku.timeStr,
      serverDateBaku: baku.dateStr,
      secondsUntilStart: 0,
      secondsUntilWindowEnd: 0,
    };
  }

  if (endSec > startSec) {
    if (baku.secondsSinceMidnight < startSec) {
      return {
        windowState: 'before_window',
        serverTimeBaku: baku.timeStr,
        serverDateBaku: baku.dateStr,
        secondsUntilStart: startSec - baku.secondsSinceMidnight,
        secondsUntilWindowEnd: endSec - startSec,
      };
    }
    if (baku.secondsSinceMidnight >= endSec) {
      return {
        windowState: 'after_window',
        serverTimeBaku: baku.timeStr,
        serverDateBaku: baku.dateStr,
        secondsUntilStart: 0,
        secondsUntilWindowEnd: 0,
      };
    }
    return {
      windowState: 'open',
      serverTimeBaku: baku.timeStr,
      serverDateBaku: baku.dateStr,
      secondsUntilStart: 0,
      secondsUntilWindowEnd: endSec - baku.secondsSinceMidnight,
    };
  }

  const isOpen = baku.secondsSinceMidnight >= startSec || baku.secondsSinceMidnight < endSec;
  const secondsUntilWindowEnd = isOpen
    ? baku.secondsSinceMidnight < endSec
      ? endSec - baku.secondsSinceMidnight
      : 86400 - baku.secondsSinceMidnight + endSec
    : 0;
  return {
    windowState: isOpen ? 'open' : 'before_window',
    serverTimeBaku: baku.timeStr,
    serverDateBaku: baku.dateStr,
    secondsUntilStart: isOpen ? 0 : startSec - baku.secondsSinceMidnight,
    secondsUntilWindowEnd,
  };
}

// =============================================================================
// SANITIZERS & GRADING HELPERS
// =============================================================================

function sanitizeStudent(student) {
  if (!student) return null;
  const { password_hash, ...safe } = student;
  return safe;
}

function sanitizeTeacher(teacher) {
  if (!teacher) return null;
  const { password_hash, ...safe } = teacher;
  return safe;
}

function sanitizeExamForStudent(exam) {
  if (!exam) return null;
  const { access_code, ...safe } = exam;
  return safe;
}

function sanitizeQuestionForStudent(q, index, optionOrder = null) {
  if (!q) return null;
  const qType = q.question_type === 'open' ? 'open' : 'closed';
  const order = Array.isArray(optionOrder) && optionOrder.length === 4 ? optionOrder : ['A', 'B', 'C', 'D'];
  const optionTexts = {
    A: q.option_a,
    B: q.option_b,
    C: q.option_c,
    D: q.option_d,
  };
  const displayOptions =
    qType === 'open'
      ? []
      : order.map((key) => ({
          key,
          text: optionTexts[key] ?? '',
        }));

  return {
    id: q.id,
    exam_id: q.exam_id || null,
    order_index: q.order_index ?? index + 1,
    question_type: qType,
    topic: q.topic || 'Ümumi',
    question_text: q.question_text,
    code_snippet: q.code_snippet || null,
    option_a: qType === 'open' ? null : q.option_a,
    option_b: qType === 'open' ? null : q.option_b,
    option_c: qType === 'open' ? null : q.option_c,
    option_d: qType === 'open' ? null : q.option_d,
    display_options: displayOptions,
    points: q.points || 10,
  };
}

function buildOrderedQuestionsForSubmission(questions, submission) {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const ordered = [];
  const seen = new Set();

  if (Array.isArray(submission?.question_order)) {
    for (const qId of submission.question_order) {
      const q = byId.get(qId);
      if (q && !seen.has(qId)) {
        ordered.push(q);
        seen.add(qId);
      }
    }
  }
  for (const q of questions) {
    if (!seen.has(q.id)) {
      ordered.push(q);
    }
  }

  const optOrders = submission?.option_orders || {};
  return ordered.map((q, idx) => sanitizeQuestionForStudent(q, idx, optOrders[q.id]));
}

function sanitizeAnswersMap(rawAnswers) {
  if (!rawAnswers || typeof rawAnswers !== 'object' || Array.isArray(rawAnswers)) {
    return {};
  }
  const clean = {};
  for (const [qId, val] of Object.entries(rawAnswers)) {
    const cleanVal = String(val ?? '').trim().slice(0, 4000);
    if (qId && cleanVal.length > 0) {
      clean[String(qId)] = cleanVal;
    }
  }
  return clean;
}

function isOpenAnswerMatch(studentAnswer, expectedSpec) {
  const normStudent = String(studentAnswer ?? '').trim().toLowerCase();
  if (!normStudent) return false;
  const variants = String(expectedSpec ?? '')
    .split('|')
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);
  return variants.includes(normStudent);
}

function gradeAttempt(questions, answersMap) {
  const cleanAnswers = sanitizeAnswersMap(answersMap);
  let score = 0;
  let maxScore = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let blankCount = 0;

  const review = questions.map((q, idx) => {
    const qType = q.question_type === 'open' ? 'open' : 'closed';
    const pts = Number(q.points) || 10;
    maxScore += pts;
    const rawChosen = cleanAnswers[q.id] || null;
    const chosen = rawChosen && qType === 'closed' ? rawChosen.toUpperCase() : rawChosen;

    let isCorrect = false;
    if (qType === 'open') {
      isCorrect = Boolean(chosen && isOpenAnswerMatch(chosen, q.correct_answer));
    } else {
      isCorrect = Boolean(chosen && chosen === String(q.correct_option || '').trim().toUpperCase());
    }

    if (!chosen) {
      blankCount += 1;
    } else if (isCorrect) {
      correctCount += 1;
      score += pts;
    } else {
      wrongCount += 1;
    }

    return {
      id: q.id,
      order_index: q.order_index ?? idx + 1,
      question_type: qType,
      topic: q.topic || 'Ümumi',
      question_text: q.question_text,
      code_snippet: q.code_snippet || null,
      option_a: q.option_a,
      option_b: q.option_b,
      option_c: q.option_c,
      option_d: q.option_d,
      points: pts,
      chosen_option: chosen,
      correct_option: q.correct_option,
      correct_answer: q.correct_answer,
      is_correct: isCorrect,
    };
  });

  return {
    cleanAnswers,
    score,
    maxScore,
    correctCount,
    wrongCount,
    blankCount,
    review,
  };
}

function gradeMultiExamSubmission(questions, answersMap, existingOpenScores = {}) {
  const cleanAnswers = sanitizeAnswersMap(answersMap);
  let closedScore = 0;
  let openScore = 0;
  let maxScore = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let blankCount = 0;

  const safeOpenScores = {};
  const review = questions.map((q, idx) => {
    const qType = q.question_type === 'open' ? 'open' : 'closed';
    const pts = Number(q.points) || 10;
    maxScore += pts;
    const rawChosen = cleanAnswers[q.id] || null;
    const chosen = rawChosen && qType === 'closed' ? rawChosen.toUpperCase() : rawChosen;

    let isCorrect = false;
    let awardedOpen = null;

    if (qType === 'open') {
      if (existingOpenScores && existingOpenScores[q.id] !== undefined && existingOpenScores[q.id] !== null) {
        const clamped = Math.max(0, Math.min(pts, Number(existingOpenScores[q.id]) || 0));
        safeOpenScores[q.id] = clamped;
        openScore += clamped;
        awardedOpen = clamped;
      }
      if (!chosen) {
        blankCount += 1;
      }
    } else {
      isCorrect = Boolean(chosen && chosen === String(q.correct_option || '').trim().toUpperCase());
      if (!chosen) {
        blankCount += 1;
      } else if (isCorrect) {
        correctCount += 1;
        closedScore += pts;
      } else {
        wrongCount += 1;
      }
    }

    return {
      id: q.id,
      order_index: q.order_index ?? idx + 1,
      question_type: qType,
      topic: q.topic || 'Ümumi',
      question_text: q.question_text,
      code_snippet: q.code_snippet || null,
      option_a: q.option_a,
      option_b: q.option_b,
      option_c: q.option_c,
      option_d: q.option_d,
      points: pts,
      chosen_option: chosen,
      correct_option: qType === 'closed' ? q.correct_option : null,
      correct_answer: qType === 'open' ? q.correct_answer : null,
      is_correct: qType === 'closed' ? isCorrect : null,
      awarded_points: awardedOpen,
    };
  });

  return {
    cleanAnswers,
    closedScore,
    openScore,
    totalScore: closedScore + openScore,
    maxScore,
    correctCount,
    wrongCount,
    blankCount,
    safeOpenScores,
    review,
  };
}

function isMissingRelationError(error) {
  if (!error) return false;
  const msg = String(error.message || '').toLowerCase();
  const code = String(error.code || '').toUpperCase();
  return (
    code === '42P01' ||
    code === '42703' ||
    code === 'PGRST205' ||
    code === 'PGRST204' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('column')
  );
}

// =============================================================================
// STORAGE LAYER + ROUTES
// =============================================================================

export function registerOlympiadRoutes(app, supabaseAdmin) {
  let settingsCache = { data: null, expiresAt: 0 };
  let questionsCache = { data: null, expiresAt: 0 };
  let initialSeedChecked = false;
  let schemaMissing = false;
  let multiExamSchemaMissing = false;

  const memoryStore = {
    settings: { ...DEFAULT_SETTINGS },
    studentsById: new Map(),
    studentsByUtis: new Map(),
    teachersById: new Map(),
    teachersByEmail: new Map(),
    examsById: new Map(),
    questions: INITIAL_SAMPLE_QUESTIONS.map((q) => ({
      ...q,
      exam_id: null,
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
    })),
    attemptsByStudentId: new Map(),
    submissionsByKey: new Map(), // `${examId}:${studentId}` -> submission
  };

  function invalidateSettingsCache() {
    settingsCache = { data: null, expiresAt: 0 };
  }

  function invalidateQuestionsCache() {
    questionsCache = { data: null, expiresAt: 0 };
  }

  async function fetchAllRows(table, selectClause, orderCol, ascending = true) {
    const all = [];
    const pageSize = 1000;
    let from = 0;

    while (true) {
      let query = supabaseAdmin.from(table).select(selectClause).range(from, from + pageSize - 1);
      if (orderCol) {
        query = query.order(orderCol, { ascending });
      }
      const { data, error } = await query;
      if (error) {
        return { data: null, error };
      }
      const rows = Array.isArray(data) ? data : [];
      all.push(...rows);
      if (rows.length < pageSize) {
        break;
      }
      from += pageSize;
    }

    return { data: all, error: null };
  }

  async function getSettings(forceFresh = false) {
    const now = Date.now();
    if (!forceFresh && settingsCache.data && now < settingsCache.expiresAt) {
      return settingsCache.data;
    }
    if (schemaMissing) return memoryStore.settings;

    try {
      const { data, error } = await supabaseAdmin
        .from('olympiad_settings')
        .select('*')
        .eq('id', 1)
        .maybeSingle();

      if (error) {
        if (isMissingRelationError(error)) {
          schemaMissing = true;
          return memoryStore.settings;
        }
        throw error;
      }

      if (!data) {
        const { data: inserted, error: insErr } = await supabaseAdmin
          .from('olympiad_settings')
          .upsert({ ...DEFAULT_SETTINGS, updated_at: new Date().toISOString() })
          .select()
          .single();
        const resolved = !insErr && inserted ? inserted : { ...DEFAULT_SETTINGS };
        settingsCache = { data: resolved, expiresAt: now + CACHE_TTL_SETTINGS_MS };
        return resolved;
      }

      settingsCache = { data, expiresAt: now + CACHE_TTL_SETTINGS_MS };
      return data;
    } catch (err) {
      console.error('[OLYMPIAD] Error fetching settings:', err.message);
      return settingsCache.data || memoryStore.settings;
    }
  }

  async function getQuestions(forceFresh = false) {
    const now = Date.now();
    if (!forceFresh && questionsCache.data && now < questionsCache.expiresAt) {
      return questionsCache.data;
    }
    if (schemaMissing) {
      return [...memoryStore.questions].sort((a, b) => (a.order_index || 0) - (b.order_index || 0));
    }

    try {
      const { data, error } = await supabaseAdmin
        .from('olympiad_questions')
        .select('*')
        .order('order_index', { ascending: true })
        .order('created_at', { ascending: true });

      if (error) {
        if (isMissingRelationError(error)) {
          schemaMissing = true;
          return [...memoryStore.questions];
        }
        throw error;
      }

      let rows = Array.isArray(data) ? data : [];
      if (rows.length === 0 && !initialSeedChecked) {
        initialSeedChecked = true;
        const { data: seeded, error: seedErr } = await supabaseAdmin
          .from('olympiad_questions')
          .insert(INITIAL_SAMPLE_QUESTIONS)
          .select();
        if (!seedErr && Array.isArray(seeded)) {
          rows = seeded.sort((a, b) => (a.order_index || 0) - (b.order_index || 0));
        }
      } else {
        initialSeedChecked = true;
      }

      questionsCache = { data: rows, expiresAt: now + CACHE_TTL_QUESTIONS_MS };
      return rows;
    } catch (err) {
      console.error('[OLYMPIAD] Error fetching questions:', err.message);
      return questionsCache.data || memoryStore.questions;
    }
  }

  async function findStudentByUtis(utisCode) {
    if (schemaMissing) {
      return memoryStore.studentsByUtis.get(utisCode) || null;
    }
    const { data, error } = await supabaseAdmin
      .from('olympiad_students')
      .select('*')
      .eq('utis_code', utisCode)
      .maybeSingle();

    if (error) {
      if (isMissingRelationError(error)) {
        schemaMissing = true;
        return memoryStore.studentsByUtis.get(utisCode) || null;
      }
      throw error;
    }
    return data || null;
  }

  async function findStudentById(studentId) {
    if (schemaMissing) {
      return memoryStore.studentsById.get(studentId) || null;
    }
    const { data, error } = await supabaseAdmin
      .from('olympiad_students')
      .select('*')
      .eq('id', studentId)
      .maybeSingle();

    if (error) {
      if (isMissingRelationError(error)) {
        schemaMissing = true;
        return memoryStore.studentsById.get(studentId) || null;
      }
      throw error;
    }
    return data || null;
  }

  async function findTeacherByEmail(email) {
    if (schemaMissing) {
      return memoryStore.teachersByEmail.get(email) || null;
    }
    const { data, error } = await supabaseAdmin
      .from('olympiad_teachers')
      .select('*')
      .eq('email', email)
      .maybeSingle();

    if (error) {
      if (isMissingRelationError(error)) {
        schemaMissing = true;
        return memoryStore.teachersByEmail.get(email) || null;
      }
      throw error;
    }
    return data || null;
  }

  async function findTeacherById(teacherId) {
    if (schemaMissing) {
      return memoryStore.teachersById.get(teacherId) || null;
    }
    const { data, error } = await supabaseAdmin
      .from('olympiad_teachers')
      .select('*')
      .eq('id', teacherId)
      .maybeSingle();

    if (error) {
      if (isMissingRelationError(error)) {
        schemaMissing = true;
        return memoryStore.teachersById.get(teacherId) || null;
      }
      throw error;
    }
    return data || null;
  }

  // Multi-exam storage helpers
  async function getExamById(examId) {
    if (schemaMissing || multiExamSchemaMissing) {
      return memoryStore.examsById.get(examId) || null;
    }
    const { data, error } = await supabaseAdmin
      .from('olympiad_exams')
      .select('*')
      .eq('id', examId)
      .maybeSingle();
    if (error) {
      if (isMissingRelationError(error)) {
        multiExamSchemaMissing = true;
        return memoryStore.examsById.get(examId) || null;
      }
      throw error;
    }
    return data || null;
  }

  async function getQuestionsByExamId(examId) {
    if (schemaMissing || multiExamSchemaMissing) {
      return memoryStore.questions
        .filter((q) => q.exam_id === examId)
        .sort((a, b) => (a.order_index || 0) - (b.order_index || 0));
    }
    const { data, error } = await supabaseAdmin
      .from('olympiad_questions')
      .select('*')
      .eq('exam_id', examId)
      .order('order_index', { ascending: true })
      .order('created_at', { ascending: true });
    if (error) {
      if (isMissingRelationError(error)) {
        multiExamSchemaMissing = true;
        return memoryStore.questions
          .filter((q) => q.exam_id === examId)
          .sort((a, b) => (a.order_index || 0) - (b.order_index || 0));
      }
      throw error;
    }
    return Array.isArray(data) ? data : [];
  }

  async function getSubmission(examId, studentId) {
    const key = `${examId}:${studentId}`;
    if (schemaMissing || multiExamSchemaMissing) {
      return memoryStore.submissionsByKey.get(key) || null;
    }
    const { data, error } = await supabaseAdmin
      .from('olympiad_submissions')
      .select('*')
      .eq('exam_id', examId)
      .eq('student_id', studentId)
      .maybeSingle();
    if (error) {
      if (isMissingRelationError(error)) {
        multiExamSchemaMissing = true;
        return memoryStore.submissionsByKey.get(key) || null;
      }
      throw error;
    }
    return data || null;
  }

  async function getSubmissionById(submissionId) {
    if (schemaMissing || multiExamSchemaMissing) {
      for (const s of memoryStore.submissionsByKey.values()) {
        if (s.id === submissionId) return s;
      }
      return null;
    }
    const { data, error } = await supabaseAdmin
      .from('olympiad_submissions')
      .select('*')
      .eq('id', submissionId)
      .maybeSingle();
    if (error) {
      if (isMissingRelationError(error)) {
        multiExamSchemaMissing = true;
        for (const s of memoryStore.submissionsByKey.values()) {
          if (s.id === submissionId) return s;
        }
        return null;
      }
      throw error;
    }
    return data || null;
  }

  async function createSubmission(exam, studentId, questions) {
    const questionIds = questions.map((q) => q.id);
    const questionOrder = exam.shuffle_questions ? fisherYatesShuffle(questionIds) : questionIds;
    const optionOrders = {};
    for (const q of questions) {
      if (q.question_type !== 'open') {
        optionOrders[q.id] = exam.shuffle_options
          ? fisherYatesShuffle(['A', 'B', 'C', 'D'])
          : ['A', 'B', 'C', 'D'];
      }
    }
    const maxScore = questions.reduce((acc, q) => acc + (Number(q.points) || 10), 0);

    const record = {
      id: crypto.randomUUID(),
      exam_id: exam.id,
      student_id: studentId,
      answers: {},
      open_scores: {},
      question_order: questionOrder,
      option_orders: optionOrders,
      started_at: new Date().toISOString(),
      submitted_at: null,
      status: 'in_progress',
      violation_count: 0,
      violation_logs: [],
      closed_score: 0,
      open_score: 0,
      score: 0,
      max_score: maxScore,
      correct_count: 0,
      wrong_count: 0,
      blank_count: 0,
      duration_seconds: 0,
    };

    const key = `${exam.id}:${studentId}`;
    if (schemaMissing || multiExamSchemaMissing) {
      memoryStore.submissionsByKey.set(key, record);
      return record;
    }

    const { data, error } = await supabaseAdmin
      .from('olympiad_submissions')
      .insert({
        exam_id: exam.id,
        student_id: studentId,
        answers: {},
        open_scores: {},
        question_order: questionOrder,
        option_orders: optionOrders,
        started_at: record.started_at,
        status: 'in_progress',
        violation_count: 0,
        violation_logs: [],
        max_score: maxScore,
      })
      .select()
      .single();

    if (error) {
      if (error.code === '23505') {
        return await getSubmission(exam.id, studentId);
      }
      if (isMissingRelationError(error)) {
        multiExamSchemaMissing = true;
        memoryStore.submissionsByKey.set(key, record);
        return record;
      }
      throw error;
    }
    return data;
  }

  function computeExamRemainingSeconds(submission, exam) {
    const durationSec = (Number(exam?.duration_minutes) || 45) * 60;
    const startedMs = new Date(submission.started_at).getTime();
    const elapsedSec = Math.max(0, Math.floor((Date.now() - startedMs) / 1000));
    return Math.max(0, durationSec - elapsedSec);
  }

  async function finalizeSubmissionAtomic(
    submission,
    exam,
    questions,
    overrideAnswers = null,
    finalStatus = 'submitted',
    extraFields = {}
  ) {
    if (!submission) return null;

    if (submission.status !== 'in_progress') {
      const gradedExisting = gradeMultiExamSubmission(
        questions,
        submission.answers || {},
        submission.open_scores || {}
      );
      return {
        submission,
        review: exam.show_results_immediately ? gradedExisting.review : null,
      };
    }

    const mergedAnswers = overrideAnswers
      ? sanitizeAnswersMap({ ...(submission.answers || {}), ...overrideAnswers })
      : sanitizeAnswersMap(submission.answers || {});

    const graded = gradeMultiExamSubmission(questions, mergedAnswers, submission.open_scores || {});
    const now = new Date();
    const startedMs = new Date(submission.started_at).getTime();
    const maxDurSec = (Number(exam.duration_minutes) || 45) * 60;
    const rawDurSec = Math.max(0, Math.round((now.getTime() - startedMs) / 1000));
    const clampedDurSec = Math.min(maxDurSec, rawDurSec);
    const safeStatus =
      finalStatus === 'terminated'
        ? 'terminated'
        : finalStatus === 'timeout'
        ? 'timeout'
        : 'submitted';

    const updateFields = {
      answers: graded.cleanAnswers,
      submitted_at: now.toISOString(),
      status: safeStatus,
      closed_score: graded.closedScore,
      open_score: graded.openScore,
      score: graded.totalScore,
      max_score: graded.maxScore,
      correct_count: graded.correctCount,
      wrong_count: graded.wrongCount,
      blank_count: graded.blankCount,
      duration_seconds: clampedDurSec,
      ...extraFields,
    };

    const key = `${exam.id}:${submission.student_id}`;
    if (schemaMissing || multiExamSchemaMissing) {
      const updated = { ...submission, ...updateFields };
      memoryStore.submissionsByKey.set(key, updated);
      return {
        submission: updated,
        review: exam.show_results_immediately ? graded.review : null,
      };
    }

    const { data: updated, error } = await supabaseAdmin
      .from('olympiad_submissions')
      .update(updateFields)
      .eq('id', submission.id)
      .eq('status', 'in_progress')
      .select()
      .maybeSingle();

    if (error) {
      if (isMissingRelationError(error)) {
        multiExamSchemaMissing = true;
        const fallbackUpdated = { ...submission, ...updateFields };
        memoryStore.submissionsByKey.set(key, fallbackUpdated);
        return {
          submission: fallbackUpdated,
          review: exam.show_results_immediately ? graded.review : null,
        };
      }
      throw error;
    }

    if (!updated) {
      const latest = await getSubmission(exam.id, submission.student_id);
      const latestGraded = gradeMultiExamSubmission(
        questions,
        latest?.answers || {},
        latest?.open_scores || {}
      );
      return {
        submission: latest,
        review: exam.show_results_immediately ? latestGraded.review : null,
      };
    }

    return {
      submission: updated,
      review: exam.show_results_immediately ? graded.review : null,
    };
  }

  // Legacy attempt helpers
  async function getAttemptByStudentId(studentId) {
    if (schemaMissing) {
      return memoryStore.attemptsByStudentId.get(studentId) || null;
    }
    const { data, error } = await supabaseAdmin
      .from('olympiad_attempts')
      .select('*')
      .eq('student_id', studentId)
      .maybeSingle();

    if (error) {
      if (isMissingRelationError(error)) {
        schemaMissing = true;
        return memoryStore.attemptsByStudentId.get(studentId) || null;
      }
      throw error;
    }
    return data || null;
  }

  // Auth Middlewares
  async function requireStudentAuth(req, res, next) {
    try {
      const authHeader = String(req.headers.authorization || '');
      const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const token = bearerToken || String(req.headers['x-olympiad-token'] || '');
      const payload = verifyStudentToken(token);
      if (!payload) {
        return res.status(401).json({
          success: false,
          error: 'Sessiya müddəti bitib və ya giriş tələb olunur. Zəhmət olmasa UTİS kodu ilə daxil olun.',
        });
      }
      const student = await findStudentById(payload.studentId);
      if (!student) {
        return res.status(401).json({
          success: false,
          error: 'Şagird hesabı tapılmadı. Zəhmət olmasa yenidən daxil olun.',
        });
      }
      req.olympiadStudent = student;
      next();
    } catch (err) {
      console.error('[OLYMPIAD AUTH ERROR]', err);
      return res.status(500).json({ success: false, error: 'Autentifikasiya xətası baş verdi.' });
    }
  }

  function requireAdminAuth(req, res, next) {
    if (!isAdminAuthorized(req)) {
      return res.status(401).json({
        success: false,
        error: 'Müəllim şifrəsi yanlışdır və ya icazəniz yoxdur.',
      });
    }
    next();
  }

  // ===========================================================================
  // PUBLIC STATUS ENDPOINT
  // ===========================================================================
  app.get('/api/olympiad/status', async (req, res) => {
    try {
      const [settings, questions] = await Promise.all([getSettings(), getQuestions()]);
      const windowInfo = evaluateExamWindow(settings);
      return res.status(200).json({
        success: true,
        schemaMissing: schemaMissing || multiExamSchemaMissing,
        settings: {
          title: settings.title,
          window_start: settings.window_start,
          window_end: settings.window_end,
          duration_minutes: settings.duration_minutes,
          is_active: settings.is_active,
          show_results_immediately: settings.show_results_immediately,
        },
        ...windowInfo,
        questionCount: questions.length,
      });
    } catch (err) {
      console.error('[OLYMPIAD STATUS ERROR]', err);
      return res.status(500).json({ success: false, error: 'Olimpiada statusu yüklənmədi.' });
    }
  });

  // ===========================================================================
  // STUDENT AUTH & FORGOT PASSWORD
  // ===========================================================================

  app.post('/api/olympiad/register', async (req, res) => {
    try {
      const {
        first_name,
        last_name,
        father_name,
        city,
        education_office,
        school,
        grade,
        phone,
        email,
        utis_code,
        password,
      } = req.body || {};

      const cleanFirst = String(first_name || '').trim();
      const cleanLast = String(last_name || '').trim();
      const cleanFather = String(father_name || '').trim();
      const cleanCity = String(city || '').trim();
      const cleanEducationOffice = String(education_office || '').trim();
      const cleanSchool = String(school || '').trim();
      const cleanGrade = parseInt(String(grade ?? ''), 10);
      const cleanPhone = String(phone || '').trim();
      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanUtis = String(utis_code || '').replace(/\s+/g, '').trim();
      const cleanPass = String(password || '');

      if (
        !cleanFirst ||
        !cleanLast ||
        !cleanFather ||
        !cleanCity ||
        !cleanEducationOffice ||
        !cleanSchool ||
        !cleanPhone ||
        !cleanEmail ||
        !cleanUtis ||
        !cleanPass
      ) {
        return res.status(400).json({
          success: false,
          error: 'Zəhmət olmasa bütün məcburi qeydiyyat xanalarını (o cümlədən Regional Təhsil İdarəsini) doldurun.',
        });
      }

      if (!/^\d{7}$/.test(cleanUtis)) {
        return res.status(400).json({
          success: false,
          error: 'UTİS kodu dəqiq 7 rəqəmdən ibarət olmalıdır (məsələn: 1234567).',
        });
      }

      if (!Number.isInteger(cleanGrade) || cleanGrade < 6 || cleanGrade > 11) {
        return res.status(400).json({
          success: false,
          error: 'Sinif 6 ilə 11 arasında seçilməlidir.',
        });
      }

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return res.status(400).json({
          success: false,
          error: 'Zəhmət olmasa düzgün email ünvanı daxil edin.',
        });
      }

      if (cleanPass.length < 4) {
        return res.status(400).json({
          success: false,
          error: 'Şifrə ən azı 4 simvoldan ibarət olmalıdır.',
        });
      }

      const existing = await findStudentByUtis(cleanUtis);
      if (existing) {
        return res.status(409).json({
          success: false,
          error: 'Bu UTİS kodu artıq qeydiyyatdan keçib. Zəhmət olmasa "Giriş" bölməsindən daxil olun.',
        });
      }

      const passwordHash = hashPassword(cleanPass);
      const studentRecord = {
        id: crypto.randomUUID(),
        utis_code: cleanUtis,
        password_hash: passwordHash,
        first_name: cleanFirst,
        last_name: cleanLast,
        father_name: cleanFather,
        city: cleanCity,
        education_office: cleanEducationOffice,
        school: cleanSchool,
        grade: cleanGrade,
        phone: cleanPhone,
        email: cleanEmail,
        created_at: new Date().toISOString(),
      };

      let savedStudent = studentRecord;

      if (schemaMissing) {
        memoryStore.studentsById.set(studentRecord.id, studentRecord);
        memoryStore.studentsByUtis.set(cleanUtis, studentRecord);
      } else {
        const { data, error } = await supabaseAdmin
          .from('olympiad_students')
          .insert({
            utis_code: cleanUtis,
            password_hash: passwordHash,
            first_name: cleanFirst,
            last_name: cleanLast,
            father_name: cleanFather,
            city: cleanCity,
            education_office: cleanEducationOffice,
            school: cleanSchool,
            grade: cleanGrade,
            phone: cleanPhone,
            email: cleanEmail,
          })
          .select()
          .single();

        if (error) {
          console.error('[OLYMPIAD REGISTER DB ERROR]', error);
          if (error.code === '23505') {
            return res.status(409).json({
              success: false,
              error: 'Bu UTİS kodu artıq qeydiyyatdan keçib. Zəhmət olmasa daxil olun.',
              code: error.code,
            });
          }
          if (isMissingRelationError(error)) {
            schemaMissing = true;
            memoryStore.studentsById.set(studentRecord.id, studentRecord);
            memoryStore.studentsByUtis.set(cleanUtis, studentRecord);
          } else {
            return res.status(500).json({
              success: false,
              error: error.message || 'Verilənlər bazasına yazarkən xəta baş verdi.',
              code: error.code || null,
            });
          }
        } else {
          savedStudent = data;
        }
      }

      const token = signStudentToken(savedStudent);
      return res.status(201).json({
        success: true,
        token,
        student: sanitizeStudent(savedStudent),
      });
    } catch (err) {
      console.error('[OLYMPIAD REGISTER ERROR]', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'Qeydiyyat zamanı server xətası baş verdi.',
      });
    }
  });

  app.post('/api/olympiad/login', async (req, res) => {
    try {
      const cleanUtis = String(req.body?.utis_code || '').replace(/\s+/g, '').trim();
      const cleanPass = String(req.body?.password || '');

      if (!cleanUtis || !cleanPass) {
        return res.status(400).json({
          success: false,
          error: 'UTİS kodu və şifrə daxil edilməlidir.',
        });
      }

      const student = await findStudentByUtis(cleanUtis);
      if (!student || !verifyPassword(cleanPass, student.password_hash)) {
        return res.status(401).json({
          success: false,
          error: 'UTİS kodu və ya şifrə yanlışdır.',
        });
      }

      const token = signStudentToken(student);
      return res.status(200).json({
        success: true,
        token,
        student: sanitizeStudent(student),
      });
    } catch (err) {
      console.error('[OLYMPIAD LOGIN ERROR]', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'Giriş zamanı server xətası baş verdi.',
      });
    }
  });

  // POST /api/olympiad/forgot-password (Student recovery: utis_code + email + phone + new_password)
  app.post('/api/olympiad/forgot-password', async (req, res) => {
    try {
      const cleanUtis = String(req.body?.utis_code || '').replace(/\s+/g, '').trim();
      const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
      const cleanPhone = normalizePhone(req.body?.phone);
      const newPass = String(req.body?.new_password || '');

      if (!/^\d{7}$/.test(cleanUtis) || !cleanEmail || !cleanPhone) {
        return res.status(400).json({
          success: false,
          error: 'UTİS kodu (7 rəqəm), Email və Telefon nömrəsi daxil edilməlidir.',
        });
      }

      if (newPass.length < 4) {
        return res.status(400).json({
          success: false,
          error: 'Yeni şifrə ən azı 4 simvoldan ibarət olmalıdır.',
        });
      }

      const student = await findStudentByUtis(cleanUtis);
      if (
        !student ||
        String(student.email || '').trim().toLowerCase() !== cleanEmail ||
        normalizePhone(student.phone) !== cleanPhone
      ) {
        return res.status(404).json({
          success: false,
          error: 'Daxil edilən məlumatlar uyğun gəlmir',
        });
      }

      const newHash = hashPassword(newPass);

      if (schemaMissing) {
        student.password_hash = newHash;
        memoryStore.studentsById.set(student.id, student);
        memoryStore.studentsByUtis.set(student.utis_code, student);
      } else {
        const { error } = await supabaseAdmin
          .from('olympiad_students')
          .update({ password_hash: newHash })
          .eq('id', student.id);

        if (error) {
          throw error;
        }
      }

      return res.status(200).json({
        success: true,
        message: 'Şifrəniz uğurla yeniləndi',
      });
    } catch (err) {
      console.error('[OLYMPIAD STUDENT FORGOT PASSWORD ERROR]', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'Şifrə yenilənərkən server xətası baş verdi.',
      });
    }
  });

  app.get('/api/olympiad/me', requireStudentAuth, async (req, res) => {
    try {
      const [settings, attempt] = await Promise.all([
        getSettings(),
        getAttemptByStudentId(req.olympiadStudent.id),
      ]);
      const windowInfo = evaluateExamWindow(settings);
      return res.status(200).json({
        success: true,
        student: sanitizeStudent(req.olympiadStudent),
        attempt: attempt || null,
        ...windowInfo,
      });
    } catch (err) {
      console.error('[OLYMPIAD ME ERROR]', err);
      return res.status(500).json({ success: false, error: 'Sessiya yoxlanarkən xəta baş verdi.' });
    }
  });

  // ===========================================================================
  // STUDENT MULTI-EXAM LIST, ACCESS CODE ENTRY, RESUME, ANTI-CHEAT & SUBMIT
  // ===========================================================================

  // GET /api/olympiad/exams — List all active exams for logged-in student
  app.get('/api/olympiad/exams', requireStudentAuth, async (req, res) => {
    try {
      const student = req.olympiadStudent;
      let exams = [];
      let teachers = [];
      let questionRows = [];
      let submissions = [];

      if (schemaMissing || multiExamSchemaMissing) {
        exams = Array.from(memoryStore.examsById.values())
          .filter((e) => e.is_active)
          .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
        teachers = Array.from(memoryStore.teachersById.values());
        questionRows = memoryStore.questions.filter((q) => q.exam_id);
        submissions = Array.from(memoryStore.submissionsByKey.values()).filter(
          (s) => s.student_id === student.id
        );
      } else {
        const [exRes, tRes, qRes, sRes] = await Promise.all([
          supabaseAdmin
            .from('olympiad_exams')
            .select('*')
            .eq('is_active', true)
            .order('created_at', { ascending: false }),
          supabaseAdmin.from('olympiad_teachers').select('id, first_name, last_name, school'),
          supabaseAdmin.from('olympiad_questions').select('id, exam_id').not('exam_id', 'is', null),
          supabaseAdmin
            .from('olympiad_submissions')
            .select('id, exam_id, status, started_at, submitted_at, score, closed_score, open_score, max_score, violation_count')
            .eq('student_id', student.id),
        ]);

        if (exRes.error) {
          if (isMissingRelationError(exRes.error)) {
            multiExamSchemaMissing = true;
            exams = Array.from(memoryStore.examsById.values()).filter((e) => e.is_active);
          } else {
            throw exRes.error;
          }
        } else {
          exams = exRes.data || [];
        }

        if (!multiExamSchemaMissing) {
          teachers = tRes.data || [];
          questionRows = qRes.data || [];
          submissions = sRes.data || [];
        }
      }

      const teacherMap = new Map(teachers.map((t) => [t.id, t]));
      const qCountByExam = new Map();
      for (const q of questionRows) {
        if (!q.exam_id) continue;
        qCountByExam.set(q.exam_id, (qCountByExam.get(q.exam_id) || 0) + 1);
      }
      const subByExam = new Map(submissions.map((s) => [s.exam_id, s]));

      const enriched = exams.map((ex) => {
        const t = teacherMap.get(ex.teacher_id);
        const sub = subByExam.get(ex.id) || null;
        return {
          ...sanitizeExamForStudent(ex),
          teacher_name: t ? `${t.first_name} ${t.last_name}`.trim() : 'Müəllim',
          question_count: qCountByExam.get(ex.id) || 0,
          my_submission: sub,
        };
      });

      return res.status(200).json({
        success: true,
        schemaMissing: schemaMissing || multiExamSchemaMissing,
        exams: enriched,
      });
    } catch (err) {
      console.error('[OLYMPIAD STUDENT EXAMS ERROR]', err);
      return res.status(500).json({ success: false, error: 'Aktiv imtahanlar yüklənmədi.' });
    }
  });

  // POST /api/olympiad/exams/:examId/enter — Access code verification & session start/resume
  app.post('/api/olympiad/exams/:examId/enter', requireStudentAuth, async (req, res) => {
    try {
      const student = req.olympiadStudent;
      const examId = req.params.examId;
      const enteredCode = String(req.body?.access_code || '').trim().toUpperCase();

      const exam = await getExamById(examId);
      if (!exam || !exam.is_active) {
        return res.status(404).json({
          success: false,
          error: 'İmtahan tapılmadı və ya hazırda aktiv deyil.',
        });
      }

      const expectedCode = String(exam.access_code || '').trim().toUpperCase();
      if (!enteredCode || enteredCode !== expectedCode) {
        return res.status(403).json({
          success: false,
          error: 'Giriş kodu yanlışdır',
        });
      }

      const [questions, existingSub] = await Promise.all([
        getQuestionsByExamId(examId),
        getSubmission(examId, student.id),
      ]);

      if (existingSub) {
        if (existingSub.status !== 'in_progress') {
          return res.status(403).json({
            success: false,
            alreadyParticipated: true,
            status: existingSub.status,
            error: 'Siz bu imtahanda artıq iştirak etmisiniz',
          });
        }

        const remainingSeconds = computeExamRemainingSeconds(existingSub, exam);
        if (remainingSeconds <= 0) {
          const finalized = await finalizeSubmissionAtomic(
            existingSub,
            exam,
            questions,
            null,
            'timeout'
          );
          return res.status(403).json({
            success: false,
            alreadyParticipated: true,
            status: finalized.submission.status,
            submission: finalized.submission,
            error: 'Siz bu imtahanda artıq iştirak etmisiniz',
          });
        }

        return res.status(200).json({
          success: true,
          resumed: true,
          exam: sanitizeExamForStudent(exam),
          submission: existingSub,
          questions: buildOrderedQuestionsForSubmission(questions, existingSub),
          remaining_seconds: remainingSeconds,
        });
      }

      if (questions.length === 0) {
        return res.status(400).json({
          success: false,
          error: 'Bu imtahana hələ heç bir sual əlavə edilməyib.',
        });
      }

      const createdSub = await createSubmission(exam, student.id, questions);
      const remainingSeconds = computeExamRemainingSeconds(createdSub, exam);

      return res.status(200).json({
        success: true,
        resumed: false,
        exam: sanitizeExamForStudent(exam),
        submission: createdSub,
        questions: buildOrderedQuestionsForSubmission(questions, createdSub),
        remaining_seconds: remainingSeconds,
      });
    } catch (err) {
      console.error('[OLYMPIAD EXAM ENTER ERROR]', err);
      return res.status(500).json({ success: false, error: 'İmtahana giriş zamanı xəta baş verdi.' });
    }
  });

  // GET /api/olympiad/exams/:examId/session — F5 reload resume for an existing submission
  app.get('/api/olympiad/exams/:examId/session', requireStudentAuth, async (req, res) => {
    try {
      const student = req.olympiadStudent;
      const examId = req.params.examId;
      const [exam, questions, submission] = await Promise.all([
        getExamById(examId),
        getQuestionsByExamId(examId),
        getSubmission(examId, student.id),
      ]);

      if (!exam || !submission) {
        return res.status(404).json({ success: false, error: 'Aktiv imtahan sessiyası tapılmadı.' });
      }

      if (submission.status !== 'in_progress') {
        const graded = gradeMultiExamSubmission(
          questions,
          submission.answers || {},
          submission.open_scores || {}
        );
        return res.status(200).json({
          success: true,
          status: submission.status,
          exam: sanitizeExamForStudent(exam),
          submission,
          review: exam.show_results_immediately ? graded.review : null,
          remaining_seconds: 0,
        });
      }

      const remainingSeconds = computeExamRemainingSeconds(submission, exam);
      if (remainingSeconds <= 0) {
        const finalized = await finalizeSubmissionAtomic(submission, exam, questions, null, 'timeout');
        return res.status(200).json({
          success: true,
          status: finalized.submission.status,
          exam: sanitizeExamForStudent(exam),
          submission: finalized.submission,
          review: finalized.review,
          remaining_seconds: 0,
        });
      }

      return res.status(200).json({
        success: true,
        status: 'in_progress',
        exam: sanitizeExamForStudent(exam),
        submission,
        questions: buildOrderedQuestionsForSubmission(questions, submission),
        remaining_seconds: remainingSeconds,
      });
    } catch (err) {
      console.error('[OLYMPIAD SESSION RESUME ERROR]', err);
      return res.status(500).json({ success: false, error: 'İmtahan sessiyası bərpa edilmədi.' });
    }
  });

  // POST /api/olympiad/exams/:examId/save-progress
  app.post('/api/olympiad/exams/:examId/save-progress', requireStudentAuth, async (req, res) => {
    try {
      const student = req.olympiadStudent;
      const examId = req.params.examId;
      const [exam, questions, submission] = await Promise.all([
        getExamById(examId),
        getQuestionsByExamId(examId),
        getSubmission(examId, student.id),
      ]);

      if (!exam || !submission) {
        return res.status(404).json({ success: false, error: 'Aktiv imtahan sessiyası tapılmadı.' });
      }

      if (submission.status !== 'in_progress') {
        return res.status(409).json({
          success: false,
          expired: true,
          status: submission.status,
          submission,
          error: 'İmtahan artıq tamamlanıb.',
        });
      }

      const remainingSeconds = computeExamRemainingSeconds(submission, exam);
      if (remainingSeconds <= -5) {
        const finalized = await finalizeSubmissionAtomic(
          submission,
          exam,
          questions,
          req.body?.answers,
          'timeout'
        );
        return res.status(200).json({
          success: true,
          expired: true,
          submission: finalized.submission,
          review: finalized.review,
        });
      }

      const cleanAnswers = sanitizeAnswersMap({
        ...(submission.answers || {}),
        ...(req.body?.answers || {}),
      });

      const key = `${exam.id}:${student.id}`;
      if (schemaMissing || multiExamSchemaMissing) {
        submission.answers = cleanAnswers;
        memoryStore.submissionsByKey.set(key, submission);
      } else {
        const { error } = await supabaseAdmin
          .from('olympiad_submissions')
          .update({ answers: cleanAnswers })
          .eq('id', submission.id)
          .eq('status', 'in_progress');
        if (error) throw error;
      }

      return res.status(200).json({
        success: true,
        savedAt: new Date().toISOString(),
        remaining_seconds: remainingSeconds,
        answeredCount: Object.keys(cleanAnswers).length,
      });
    } catch (err) {
      console.error('[OLYMPIAD SAVE PROGRESS ERROR]', err);
      return res.status(500).json({ success: false, error: 'Cavablar yadda saxlanılmadı.' });
    }
  });

  // POST /api/olympiad/exams/:examId/violation — Record anti-cheat violation & auto-terminate on breach
  app.post('/api/olympiad/exams/:examId/violation', requireStudentAuth, async (req, res) => {
    try {
      const student = req.olympiadStudent;
      const examId = req.params.examId;
      const rawType = String(req.body?.type || 'window_blur').trim();
      const vType = VALID_VIOLATION_TYPES.has(rawType) ? rawType : 'window_blur';

      const [exam, questions, submission] = await Promise.all([
        getExamById(examId),
        getQuestionsByExamId(examId),
        getSubmission(examId, student.id),
      ]);

      if (!exam || !submission) {
        return res.status(404).json({ success: false, error: 'İmtahan sessiyası tapılmadı.' });
      }

      if (submission.status !== 'in_progress') {
        return res.status(200).json({
          success: true,
          terminated: submission.status === 'terminated',
          status: submission.status,
          submission,
        });
      }

      const nextCount = (Number(submission.violation_count) || 0) + 1;
      const nextLogs = [
        ...(Array.isArray(submission.violation_logs) ? submission.violation_logs : []),
        { type: vType, timestamp: new Date().toISOString() },
      ];
      const maxViolations = Math.max(1, Number(exam.max_violations) || 3);

      const mergedAnswers = req.body?.answers
        ? sanitizeAnswersMap({ ...(submission.answers || {}), ...req.body.answers })
        : sanitizeAnswersMap(submission.answers || {});

      if (nextCount >= maxViolations) {
        const finalized = await finalizeSubmissionAtomic(
          submission,
          exam,
          questions,
          mergedAnswers,
          'terminated',
          {
            violation_count: nextCount,
            violation_logs: nextLogs,
          }
        );

        return res.status(200).json({
          success: true,
          terminated: true,
          violation_count: nextCount,
          violation_logs: nextLogs,
          max_violations: maxViolations,
          submission: finalized.submission,
          review: finalized.review,
          exam: sanitizeExamForStudent(exam),
        });
      }

      const key = `${exam.id}:${student.id}`;
      if (schemaMissing || multiExamSchemaMissing) {
        submission.violation_count = nextCount;
        submission.violation_logs = nextLogs;
        submission.answers = mergedAnswers;
        memoryStore.submissionsByKey.set(key, submission);
      } else {
        const { error } = await supabaseAdmin
          .from('olympiad_submissions')
          .update({
            violation_count: nextCount,
            violation_logs: nextLogs,
            answers: mergedAnswers,
          })
          .eq('id', submission.id)
          .eq('status', 'in_progress');
        if (error) throw error;
      }

      return res.status(200).json({
        success: true,
        terminated: false,
        violation_count: nextCount,
        violation_logs: nextLogs,
        max_violations: maxViolations,
      });
    } catch (err) {
      console.error('[OLYMPIAD VIOLATION ERROR]', err);
      return res.status(500).json({ success: false, error: 'Pozuntu qeydə alınmadı.' });
    }
  });

  // POST /api/olympiad/exams/:examId/submit
  app.post('/api/olympiad/exams/:examId/submit', requireStudentAuth, async (req, res) => {
    try {
      const student = req.olympiadStudent;
      const examId = req.params.examId;
      const [exam, questions, submission] = await Promise.all([
        getExamById(examId),
        getQuestionsByExamId(examId),
        getSubmission(examId, student.id),
      ]);

      if (!exam || !submission) {
        return res.status(404).json({ success: false, error: 'İmtahan sessiyası tapılmadı.' });
      }

      const remainingSeconds = computeExamRemainingSeconds(submission, exam);
      const requestedStatus =
        req.body?.reason === 'terminated'
          ? 'terminated'
          : req.body?.reason === 'timeout' || remainingSeconds <= 0
          ? 'timeout'
          : 'submitted';

      const finalized = await finalizeSubmissionAtomic(
        submission,
        exam,
        questions,
        req.body?.answers || null,
        requestedStatus
      );

      return res.status(200).json({
        success: true,
        submission: finalized.submission,
        review: finalized.review,
        exam: sanitizeExamForStudent(exam),
      });
    } catch (err) {
      console.error('[OLYMPIAD SUBMIT ERROR]', err);
      return res.status(500).json({ success: false, error: 'İmtahan təsdiqlənərkən xəta baş verdi.' });
    }
  });

  // ===========================================================================
  // TEACHER AUTH & FORGOT PASSWORD
  // ===========================================================================

  app.post('/api/olympiad/teacher/register', async (req, res) => {
    try {
      const { first_name, last_name, school, school_name, email, password } = req.body || {};
      const cleanFirst = String(first_name || '').trim();
      const cleanLast = String(last_name || '').trim();
      const cleanSchool = String(school || school_name || '').trim();
      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanPass = String(password || '');

      if (!cleanFirst || !cleanLast || !cleanSchool || !cleanEmail || !cleanPass) {
        return res.status(400).json({
          success: false,
          error: 'Zəhmət olmasa bütün müəllim qeydiyyatı xanalarını doldurun.',
        });
      }

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return res.status(400).json({
          success: false,
          error: 'Zəhmət olmasa düzgün email ünvanı daxil edin.',
        });
      }

      if (cleanPass.length < 4) {
        return res.status(400).json({
          success: false,
          error: 'Şifrə ən azı 4 simvoldan ibarət olmalıdır.',
        });
      }

      const existing = await findTeacherByEmail(cleanEmail);
      if (existing) {
        return res.status(409).json({
          success: false,
          error: 'Bu email artıq qeydiyyatdan keçib',
        });
      }

      const passwordHash = hashPassword(cleanPass);
      const teacherRecord = {
        id: crypto.randomUUID(),
        email: cleanEmail,
        password_hash: passwordHash,
        first_name: cleanFirst,
        last_name: cleanLast,
        school: cleanSchool,
        created_at: new Date().toISOString(),
      };

      let savedTeacher = teacherRecord;

      if (schemaMissing) {
        memoryStore.teachersById.set(teacherRecord.id, teacherRecord);
        memoryStore.teachersByEmail.set(cleanEmail, teacherRecord);
      } else {
        const { data, error } = await supabaseAdmin
          .from('olympiad_teachers')
          .insert({
            email: cleanEmail,
            password_hash: passwordHash,
            first_name: cleanFirst,
            last_name: cleanLast,
            school: cleanSchool,
          })
          .select()
          .single();

        if (error) {
          console.error('[OLYMPIAD TEACHER REGISTER DB ERROR]', error);
          if (error.code === '23505') {
            return res.status(409).json({
              success: false,
              error: 'Bu email artıq qeydiyyatdan keçib',
              code: error.code,
            });
          }
          if (isMissingRelationError(error)) {
            schemaMissing = true;
            memoryStore.teachersById.set(teacherRecord.id, teacherRecord);
            memoryStore.teachersByEmail.set(cleanEmail, teacherRecord);
          } else {
            return res.status(500).json({
              success: false,
              error: error.message || 'Müəllim bazasına yazarkən xəta baş verdi.',
            });
          }
        } else {
          savedTeacher = data;
        }
      }

      const token = signTeacherToken(savedTeacher);
      return res.status(201).json({
        success: true,
        token,
        teacher: sanitizeTeacher(savedTeacher),
      });
    } catch (err) {
      console.error('[OLYMPIAD TEACHER REGISTER ERROR]', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'Müəllim qeydiyyatı zamanı server xətası baş verdi.',
      });
    }
  });

  app.post('/api/olympiad/teacher/login', async (req, res) => {
    try {
      const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
      const cleanPass = String(req.body?.password || '');

      if (!cleanEmail || !cleanPass) {
        return res.status(400).json({
          success: false,
          error: 'Email və şifrə daxil edilməlidir.',
        });
      }

      const teacher = await findTeacherByEmail(cleanEmail);
      if (!teacher || !verifyPassword(cleanPass, teacher.password_hash)) {
        return res.status(401).json({
          success: false,
          error: 'Email və ya şifrə yanlışdır.',
        });
      }

      const token = signTeacherToken(teacher);
      return res.status(200).json({
        success: true,
        token,
        teacher: sanitizeTeacher(teacher),
      });
    } catch (err) {
      console.error('[OLYMPIAD TEACHER LOGIN ERROR]', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'Müəllim girişi zamanı server xətası baş verdi.',
      });
    }
  });

  // POST /api/olympiad/teacher/forgot-password (email + school/school_name + new_password)
  app.post('/api/olympiad/teacher/forgot-password', async (req, res) => {
    try {
      const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
      const cleanSchool = String(req.body?.school || req.body?.school_name || '').trim().toLowerCase();
      const newPass = String(req.body?.new_password || '');

      if (!cleanEmail || !cleanSchool) {
        return res.status(400).json({
          success: false,
          error: 'Email və Məktəb / Qurum daxil edilməlidir.',
        });
      }

      if (newPass.length < 4) {
        return res.status(400).json({
          success: false,
          error: 'Yeni şifrə ən azı 4 simvoldan ibarət olmalıdır.',
        });
      }

      const teacher = await findTeacherByEmail(cleanEmail);
      if (!teacher || String(teacher.school || '').trim().toLowerCase() !== cleanSchool) {
        return res.status(404).json({
          success: false,
          error: 'Daxil edilən məlumatlar uyğun gəlmir',
        });
      }

      const newHash = hashPassword(newPass);

      if (schemaMissing) {
        teacher.password_hash = newHash;
        memoryStore.teachersById.set(teacher.id, teacher);
        memoryStore.teachersByEmail.set(teacher.email, teacher);
      } else {
        const { error } = await supabaseAdmin
          .from('olympiad_teachers')
          .update({ password_hash: newHash })
          .eq('id', teacher.id);

        if (error) {
          throw error;
        }
      }

      return res.status(200).json({
        success: true,
        message: 'Şifrəniz uğurla yeniləndi',
      });
    } catch (err) {
      console.error('[OLYMPIAD TEACHER FORGOT PASSWORD ERROR]', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'Şifrə yenilənərkən server xətası baş verdi.',
      });
    }
  });

  app.get('/api/olympiad/teacher/me', requireAdminAuth, async (req, res) => {
    try {
      let teacher = null;
      if (req.olympiadTeacherPayload?.teacherId) {
        teacher = await findTeacherById(req.olympiadTeacherPayload.teacherId);
      }
      return res.status(200).json({
        success: true,
        teacher: sanitizeTeacher(teacher),
        schemaMissing: schemaMissing || multiExamSchemaMissing,
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Müəllim sessiyası yüklənmədi.',
      });
    }
  });

  // ===========================================================================
  // TEACHER MULTI-EXAM CRUD, SCOPED QUESTIONS, RESULTS & MANUAL GRADING
  // ===========================================================================

  // GET /api/olympiad/teacher/exams
  app.get('/api/olympiad/teacher/exams', requireAdminAuth, async (req, res) => {
    try {
      const teacherId = req.olympiadTeacherPayload?.teacherId || null;
      let exams = [];
      let questionRows = [];
      let submissionRows = [];

      if (schemaMissing || multiExamSchemaMissing) {
        exams = Array.from(memoryStore.examsById.values())
          .filter((e) => !teacherId || e.teacher_id === teacherId)
          .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
        questionRows = memoryStore.questions.filter((q) => q.exam_id);
        submissionRows = Array.from(memoryStore.submissionsByKey.values());
      } else {
        let q = supabaseAdmin
          .from('olympiad_exams')
          .select('*')
          .order('created_at', { ascending: false });
        if (teacherId) {
          q = q.eq('teacher_id', teacherId);
        }

        const [exRes, qRes, sRes] = await Promise.all([
          q,
          supabaseAdmin.from('olympiad_questions').select('id, exam_id').not('exam_id', 'is', null),
          supabaseAdmin.from('olympiad_submissions').select('id, exam_id, status'),
        ]);

        if (exRes.error) {
          if (isMissingRelationError(exRes.error)) {
            multiExamSchemaMissing = true;
            exams = Array.from(memoryStore.examsById.values());
          } else {
            throw exRes.error;
          }
        } else {
          exams = exRes.data || [];
        }

        if (!multiExamSchemaMissing) {
          questionRows = qRes.data || [];
          submissionRows = sRes.data || [];
        }
      }

      const qCountByExam = new Map();
      for (const item of questionRows) {
        if (!item.exam_id) continue;
        qCountByExam.set(item.exam_id, (qCountByExam.get(item.exam_id) || 0) + 1);
      }

      const subStatsByExam = new Map();
      for (const s of submissionRows) {
        if (!subStatsByExam.has(s.exam_id)) {
          subStatsByExam.set(s.exam_id, { total: 0, finished: 0, inProgress: 0, terminated: 0 });
        }
        const st = subStatsByExam.get(s.exam_id);
        st.total += 1;
        if (s.status === 'submitted' || s.status === 'timeout') st.finished += 1;
        else if (s.status === 'terminated') st.terminated += 1;
        else st.inProgress += 1;
      }

      const enriched = exams.map((ex) => {
        const stats = subStatsByExam.get(ex.id) || { total: 0, finished: 0, inProgress: 0, terminated: 0 };
        return {
          ...ex,
          questionCount: qCountByExam.get(ex.id) || 0,
          submissionCount: stats.total,
          finishedCount: stats.finished,
          inProgressCount: stats.inProgress,
          terminatedCount: stats.terminated,
        };
      });

      return res.status(200).json({
        success: true,
        schemaMissing: schemaMissing || multiExamSchemaMissing,
        exams: enriched,
      });
    } catch (err) {
      console.error('[OLYMPIAD TEACHER GET EXAMS ERROR]', err);
      return res.status(500).json({ success: false, error: 'İmtahan siyahısı yüklənmədi.' });
    }
  });

  // POST /api/olympiad/teacher/exams
  app.post('/api/olympiad/teacher/exams', requireAdminAuth, async (req, res) => {
    try {
      const b = req.body || {};
      const teacherId = req.olympiadTeacherPayload?.teacherId || null;
      const teacher = teacherId ? await findTeacherById(teacherId) : null;

      const cleanTitle = String(b.title || '').trim();
      const cleanSubject = String(b.subject || 'İnformatika').trim() || 'İnformatika';
      const cleanSchool = String(b.school_name || teacher?.school || '').trim();
      const cleanDesc = b.description ? String(b.description).trim() : '';
      const cleanDuration = Math.min(360, Math.max(5, Number(b.duration_minutes) || 45));
      const cleanAccessCode = String(b.access_code || '').trim().toUpperCase();
      const cleanMaxViolations = Math.min(20, Math.max(1, Number(b.max_violations) || 3));
      const shuffleQuestions = b.shuffle_questions !== undefined ? Boolean(b.shuffle_questions) : true;
      const shuffleOptions = b.shuffle_options !== undefined ? Boolean(b.shuffle_options) : true;
      const isActive = b.is_active !== undefined ? Boolean(b.is_active) : true;
      const showResultsImmediately =
        b.show_results_immediately !== undefined ? Boolean(b.show_results_immediately) : true;

      if (!cleanTitle) {
        return res.status(400).json({ success: false, error: 'İmtahanın adı mütləq daxil edilməlidir.' });
      }
      if (!cleanAccessCode || cleanAccessCode.length < 3) {
        return res.status(400).json({ success: false, error: 'Giriş kodu ən azı 3 simvol olmalıdır.' });
      }

      const nowIso = new Date().toISOString();
      const newExam = {
        id: crypto.randomUUID(),
        teacher_id: teacherId,
        title: cleanTitle,
        subject: cleanSubject,
        school_name: cleanSchool,
        description: cleanDesc,
        duration_minutes: cleanDuration,
        access_code: cleanAccessCode,
        max_violations: cleanMaxViolations,
        shuffle_questions: shuffleQuestions,
        shuffle_options: shuffleOptions,
        is_active: isActive,
        show_results_immediately: showResultsImmediately,
        created_at: nowIso,
        updated_at: nowIso,
      };

      let saved = newExam;
      if (schemaMissing || multiExamSchemaMissing) {
        memoryStore.examsById.set(newExam.id, newExam);
      } else {
        const { data, error } = await supabaseAdmin
          .from('olympiad_exams')
          .insert({
            teacher_id: teacherId,
            title: cleanTitle,
            subject: cleanSubject,
            school_name: cleanSchool,
            description: cleanDesc,
            duration_minutes: cleanDuration,
            access_code: cleanAccessCode,
            max_violations: cleanMaxViolations,
            shuffle_questions: shuffleQuestions,
            shuffle_options: shuffleOptions,
            is_active: isActive,
            show_results_immediately: showResultsImmediately,
          })
          .select()
          .single();

        if (error) {
          if (isMissingRelationError(error)) {
            multiExamSchemaMissing = true;
            memoryStore.examsById.set(newExam.id, newExam);
          } else {
            return res.status(500).json({ success: false, error: error.message || 'İmtahan yaradılmadı.' });
          }
        } else {
          saved = data;
        }
      }

      return res.status(201).json({
        success: true,
        exam: {
          ...saved,
          questionCount: 0,
          submissionCount: 0,
          finishedCount: 0,
          inProgressCount: 0,
          terminatedCount: 0,
        },
      });
    } catch (err) {
      console.error('[OLYMPIAD TEACHER POST EXAM ERROR]', err);
      return res.status(500).json({ success: false, error: err?.message || 'İmtahan yaradılmadı.' });
    }
  });

  // PUT /api/olympiad/teacher/exams/:examId
  app.put('/api/olympiad/teacher/exams/:examId', requireAdminAuth, async (req, res) => {
    try {
      const examId = req.params.examId;
      const teacherId = req.olympiadTeacherPayload?.teacherId || null;
      const existing = await getExamById(examId);

      if (!existing) {
        return res.status(404).json({ success: false, error: 'İmtahan tapılmadı.' });
      }
      if (teacherId && existing.teacher_id && existing.teacher_id !== teacherId) {
        return res.status(403).json({ success: false, error: 'Bu imtahanı redaktə etmək icazəniz yoxdur.' });
      }

      const b = req.body || {};
      const patch = {
        title: b.title !== undefined ? String(b.title).trim() || existing.title : existing.title,
        subject: b.subject !== undefined ? String(b.subject).trim() || existing.subject : existing.subject,
        school_name: b.school_name !== undefined ? String(b.school_name).trim() : existing.school_name,
        description: b.description !== undefined ? String(b.description).trim() : existing.description,
        duration_minutes:
          b.duration_minutes !== undefined
            ? Math.min(360, Math.max(5, Number(b.duration_minutes) || 45))
            : existing.duration_minutes,
        access_code:
          b.access_code !== undefined
            ? String(b.access_code).trim().toUpperCase() || existing.access_code
            : existing.access_code,
        max_violations:
          b.max_violations !== undefined
            ? Math.min(20, Math.max(1, Number(b.max_violations) || 3))
            : existing.max_violations,
        shuffle_questions:
          b.shuffle_questions !== undefined ? Boolean(b.shuffle_questions) : existing.shuffle_questions,
        shuffle_options:
          b.shuffle_options !== undefined ? Boolean(b.shuffle_options) : existing.shuffle_options,
        is_active: b.is_active !== undefined ? Boolean(b.is_active) : existing.is_active,
        show_results_immediately:
          b.show_results_immediately !== undefined
            ? Boolean(b.show_results_immediately)
            : existing.show_results_immediately,
        updated_at: new Date().toISOString(),
      };

      if (schemaMissing || multiExamSchemaMissing) {
        const updated = { ...existing, ...patch };
        memoryStore.examsById.set(examId, updated);
        return res.status(200).json({ success: true, exam: updated });
      }

      const { data, error } = await supabaseAdmin
        .from('olympiad_exams')
        .update(patch)
        .eq('id', examId)
        .select()
        .single();
      if (error) throw error;

      return res.status(200).json({ success: true, exam: data });
    } catch (err) {
      console.error('[OLYMPIAD TEACHER PUT EXAM ERROR]', err);
      return res.status(500).json({ success: false, error: err?.message || 'İmtahan yenilənmədi.' });
    }
  });

  // DELETE /api/olympiad/teacher/exams/:examId
  app.delete('/api/olympiad/teacher/exams/:examId', requireAdminAuth, async (req, res) => {
    try {
      const examId = req.params.examId;
      const teacherId = req.olympiadTeacherPayload?.teacherId || null;
      const existing = await getExamById(examId);

      if (!existing) {
        return res.status(404).json({ success: false, error: 'İmtahan tapılmadı.' });
      }
      if (teacherId && existing.teacher_id && existing.teacher_id !== teacherId) {
        return res.status(403).json({ success: false, error: 'Bu imtahanı silmək icazəniz yoxdur.' });
      }

      if (schemaMissing || multiExamSchemaMissing) {
        memoryStore.examsById.delete(examId);
        memoryStore.questions = memoryStore.questions.filter((q) => q.exam_id !== examId);
        for (const [k, s] of memoryStore.submissionsByKey.entries()) {
          if (s.exam_id === examId) memoryStore.submissionsByKey.delete(k);
        }
        return res.status(200).json({ success: true });
      }

      const { error } = await supabaseAdmin.from('olympiad_exams').delete().eq('id', examId);
      if (error) throw error;
      return res.status(200).json({ success: true });
    } catch (err) {
      console.error('[OLYMPIAD TEACHER DELETE EXAM ERROR]', err);
      return res.status(500).json({ success: false, error: 'İmtahan silinmədi.' });
    }
  });

  // GET /api/olympiad/teacher/exams/:examId/questions
  app.get('/api/olympiad/teacher/exams/:examId/questions', requireAdminAuth, async (req, res) => {
    try {
      const examId = req.params.examId;
      const exam = await getExamById(examId);
      if (!exam) {
        return res.status(404).json({ success: false, error: 'İmtahan tapılmadı.' });
      }
      const questions = await getQuestionsByExamId(examId);
      return res.status(200).json({ success: true, exam, questions });
    } catch (err) {
      console.error('[OLYMPIAD EXAM QUESTIONS GET]', err);
      return res.status(500).json({ success: false, error: 'İmtahan sualları yüklənmədi.' });
    }
  });

  // POST /api/olympiad/teacher/exams/:examId/questions
  app.post('/api/olympiad/teacher/exams/:examId/questions', requireAdminAuth, async (req, res) => {
    try {
      const examId = req.params.examId;
      const exam = await getExamById(examId);
      if (!exam) {
        return res.status(404).json({ success: false, error: 'İmtahan tapılmadı.' });
      }

      const b = req.body || {};
      const qType = b.question_type === 'open' ? 'open' : 'closed';

      if (!String(b.question_text || '').trim()) {
        return res.status(400).json({ success: false, error: 'Sual mətni daxil edilməlidir.' });
      }

      let correctOpt = null;
      let correctAnswer = null;
      let optA = null;
      let optB = null;
      let optC = null;
      let optD = null;

      if (qType === 'closed') {
        correctOpt = String(b.correct_option || 'A').trim().toUpperCase();
        if (!VALID_OPTIONS.has(correctOpt)) {
          return res.status(400).json({ success: false, error: 'Düzgün variant A, B, C və ya D olmalıdır.' });
        }
        if (!b.option_a || !b.option_b || !b.option_c || !b.option_d) {
          return res.status(400).json({ success: false, error: 'Bütün A/B/C/D variantları doldurulmalıdır.' });
        }
        optA = String(b.option_a).trim();
        optB = String(b.option_b).trim();
        optC = String(b.option_c).trim();
        optD = String(b.option_d).trim();
      } else {
        // Optional reference answer for open-ended questions (teacher grades manually in Results panel)
        correctAnswer = b.correct_answer ? String(b.correct_answer).trim() : null;
      }

      const existing = await getQuestionsByExamId(examId);
      const nextOrder =
        Number(b.order_index) ||
        (existing.length > 0 ? Math.max(...existing.map((q) => q.order_index || 0)) + 1 : 1);

      const newQ = {
        exam_id: examId,
        order_index: nextOrder,
        question_type: qType,
        question_text: String(b.question_text).trim(),
        code_snippet: b.code_snippet ? String(b.code_snippet) : null,
        option_a: optA,
        option_b: optB,
        option_c: optC,
        option_d: optD,
        correct_option: correctOpt,
        correct_answer: correctAnswer,
        points: Math.max(1, Number(b.points) || 10),
        topic: String(b.topic || exam.subject || 'Ümumi').trim(),
      };

      let created = { ...newQ, id: crypto.randomUUID(), created_at: new Date().toISOString() };
      if (schemaMissing || multiExamSchemaMissing) {
        memoryStore.questions.push(created);
      } else {
        const { data, error } = await supabaseAdmin
          .from('olympiad_questions')
          .insert(newQ)
          .select()
          .single();

        if (error) {
          if (isMissingRelationError(error)) {
            multiExamSchemaMissing = true;
            memoryStore.questions.push(created);
          } else {
            return res.status(500).json({ success: false, error: error.message || 'Sual əlavə edilmədi.' });
          }
        } else {
          created = data;
        }
      }

      return res.status(201).json({ success: true, question: created });
    } catch (err) {
      console.error('[OLYMPIAD EXAM QUESTION POST]', err);
      return res.status(500).json({ success: false, error: err?.message || 'Sual əlavə edilmədi.' });
    }
  });

  // PUT /api/olympiad/teacher/exams/:examId/questions/:qId
  app.put('/api/olympiad/teacher/exams/:examId/questions/:qId', requireAdminAuth, async (req, res) => {
    try {
      const { examId, qId } = req.params;
      const b = req.body || {};
      const qType = b.question_type === 'open' ? 'open' : 'closed';

      if (!String(b.question_text || '').trim()) {
        return res.status(400).json({ success: false, error: 'Sual mətni daxil edilməlidir.' });
      }

      let correctOpt = null;
      let correctAnswer = null;
      let optA = null;
      let optB = null;
      let optC = null;
      let optD = null;

      if (qType === 'closed') {
        correctOpt = String(b.correct_option || 'A').trim().toUpperCase();
        if (!VALID_OPTIONS.has(correctOpt)) {
          return res.status(400).json({ success: false, error: 'Düzgün variant A, B, C və ya D olmalıdır.' });
        }
        if (!b.option_a || !b.option_b || !b.option_c || !b.option_d) {
          return res.status(400).json({ success: false, error: 'Bütün A/B/C/D variantları doldurulmalıdır.' });
        }
        optA = String(b.option_a).trim();
        optB = String(b.option_b).trim();
        optC = String(b.option_c).trim();
        optD = String(b.option_d).trim();
      } else {
        correctAnswer = b.correct_answer ? String(b.correct_answer).trim() : null;
      }

      const patch = {
        order_index: Number(b.order_index) || 1,
        question_type: qType,
        question_text: String(b.question_text).trim(),
        code_snippet: b.code_snippet ? String(b.code_snippet) : null,
        option_a: optA,
        option_b: optB,
        option_c: optC,
        option_d: optD,
        correct_option: correctOpt,
        correct_answer: correctAnswer,
        points: Math.max(1, Number(b.points) || 10),
        topic: String(b.topic || 'Ümumi').trim(),
      };

      if (schemaMissing || multiExamSchemaMissing) {
        const idx = memoryStore.questions.findIndex((q) => q.id === qId && q.exam_id === examId);
        if (idx === -1) return res.status(404).json({ success: false, error: 'Sual tapılmadı.' });
        memoryStore.questions[idx] = { ...memoryStore.questions[idx], ...patch };
        return res.status(200).json({ success: true, question: memoryStore.questions[idx] });
      }

      const { data, error } = await supabaseAdmin
        .from('olympiad_questions')
        .update(patch)
        .eq('id', qId)
        .eq('exam_id', examId)
        .select()
        .single();
      if (error) {
        return res.status(500).json({ success: false, error: error.message || 'Sual yenilənmədi.' });
      }
      return res.status(200).json({ success: true, question: data });
    } catch (err) {
      console.error('[OLYMPIAD EXAM QUESTION PUT]', err);
      return res.status(500).json({ success: false, error: err?.message || 'Sual yenilənmədi.' });
    }
  });

  // DELETE /api/olympiad/teacher/exams/:examId/questions/:qId
  app.delete('/api/olympiad/teacher/exams/:examId/questions/:qId', requireAdminAuth, async (req, res) => {
    try {
      const { examId, qId } = req.params;
      if (schemaMissing || multiExamSchemaMissing) {
        memoryStore.questions = memoryStore.questions.filter((q) => !(q.id === qId && q.exam_id === examId));
        return res.status(200).json({ success: true });
      }
      const { error } = await supabaseAdmin
        .from('olympiad_questions')
        .delete()
        .eq('id', qId)
        .eq('exam_id', examId);
      if (error) throw error;
      return res.status(200).json({ success: true });
    } catch (err) {
      console.error('[OLYMPIAD EXAM QUESTION DELETE]', err);
      return res.status(500).json({ success: false, error: 'Sual silinmədi.' });
    }
  });

  // GET /api/olympiad/teacher/exams/:examId/results — Submissions joined with Students
  app.get('/api/olympiad/teacher/exams/:examId/results', requireAdminAuth, async (req, res) => {
    try {
      const examId = req.params.examId;
      const exam = await getExamById(examId);
      if (!exam) {
        return res.status(404).json({ success: false, error: 'İmtahan tapılmadı.' });
      }
      const questions = await getQuestionsByExamId(examId);

      let submissions = [];
      let students = [];

      if (schemaMissing || multiExamSchemaMissing) {
        submissions = Array.from(memoryStore.submissionsByKey.values()).filter(
          (s) => s.exam_id === examId
        );
        students = Array.from(memoryStore.studentsById.values()).map(sanitizeStudent);
      } else {
        const [subRes, stuRes] = await Promise.all([
          supabaseAdmin
            .from('olympiad_submissions')
            .select('*')
            .eq('exam_id', examId)
            .order('score', { ascending: false }),
          fetchAllRows(
            'olympiad_students',
            'id, utis_code, first_name, last_name, father_name, city, education_office, school, grade, phone, email, created_at',
            'created_at',
            false
          ),
        ]);

        if (subRes.error) {
          if (isMissingRelationError(subRes.error)) {
            multiExamSchemaMissing = true;
            submissions = Array.from(memoryStore.submissionsByKey.values()).filter(
              (s) => s.exam_id === examId
            );
          } else {
            throw subRes.error;
          }
        } else {
          submissions = subRes.data || [];
        }

        if (stuRes.error) throw stuRes.error;
        students = stuRes.data || [];
      }

      const studentMap = new Map(students.map((s) => [s.id, s]));
      const totalMaxScore = questions.reduce((sum, q) => sum + (Number(q.points) || 10), 0);

      const records = submissions.map((sub) => {
        const st = studentMap.get(sub.student_id) || {};
        return {
          submission: sub,
          student: st,
          status: sub.status,
          closedScore: Number(sub.closed_score) || 0,
          openScore: Number(sub.open_score) || 0,
          score: Number(sub.score) || 0,
          maxScore: Number(sub.max_score) || totalMaxScore,
          correctCount: Number(sub.correct_count) || 0,
          wrongCount: Number(sub.wrong_count) || 0,
          blankCount: Number(sub.blank_count) || 0,
          violationCount: Number(sub.violation_count) || 0,
          violationLogs: Array.isArray(sub.violation_logs) ? sub.violation_logs : [],
          durationSeconds: Number(sub.duration_seconds) || 0,
          answers: sub.answers || {},
          openScores: sub.open_scores || {},
        };
      });

      records.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return a.durationSeconds - b.durationSeconds;
      });

      const finishedCount = records.filter(
        (r) => r.status === 'submitted' || r.status === 'timeout'
      ).length;
      const terminatedCount = records.filter((r) => r.status === 'terminated').length;
      const inProgressCount = records.filter((r) => r.status === 'in_progress').length;
      const completed = records.filter((r) => r.status !== 'in_progress');
      const averageScore =
        completed.length > 0
          ? Number(
              (completed.reduce((acc, r) => acc + r.score, 0) / completed.length).toFixed(1)
            )
          : 0;

      return res.status(200).json({
        success: true,
        exam,
        questions,
        summary: {
          totalSubmissions: records.length,
          inProgressCount,
          finishedCount,
          terminatedCount,
          averageScore,
          totalMaxScore,
        },
        records,
      });
    } catch (err) {
      console.error('[OLYMPIAD EXAM RESULTS ERROR]', err);
      return res.status(500).json({ success: false, error: 'Nəticələr yüklənmədi.' });
    }
  });

  // PUT /api/olympiad/teacher/exams/:examId/submissions/:submissionId/grade — Manual open-question grading
  app.put(
    '/api/olympiad/teacher/exams/:examId/submissions/:submissionId/grade',
    requireAdminAuth,
    async (req, res) => {
      try {
        const { examId, submissionId } = req.params;
        const incomingOpenScores = req.body?.open_scores || {};

        const [exam, questions, submission] = await Promise.all([
          getExamById(examId),
          getQuestionsByExamId(examId),
          getSubmissionById(submissionId),
        ]);

        if (!exam || !submission || submission.exam_id !== examId) {
          return res.status(404).json({ success: false, error: 'Təqdimat tapılmadı.' });
        }

        const mergedOpenScores = {
          ...(submission.open_scores || {}),
          ...incomingOpenScores,
        };

        const graded = gradeMultiExamSubmission(
          questions,
          submission.answers || {},
          mergedOpenScores
        );

        const updatePayload = {
          open_scores: graded.safeOpenScores,
          closed_score: graded.closedScore,
          open_score: graded.openScore,
          score: graded.totalScore,
          max_score: graded.maxScore,
        };

        const key = `${examId}:${submission.student_id}`;
        if (schemaMissing || multiExamSchemaMissing) {
          const updated = { ...submission, ...updatePayload };
          memoryStore.submissionsByKey.set(key, updated);
          return res.status(200).json({ success: true, submission: updated });
        }

        const { data, error } = await supabaseAdmin
          .from('olympiad_submissions')
          .update(updatePayload)
          .eq('id', submissionId)
          .eq('exam_id', examId)
          .select()
          .single();

        if (error) throw error;
        return res.status(200).json({ success: true, submission: data });
      } catch (err) {
        console.error('[OLYMPIAD MANUAL GRADE ERROR]', err);
        return res.status(500).json({ success: false, error: 'Qiymətləndirmə yadda saxlanılmadı.' });
      }
    }
  );

  // ===========================================================================
  // LEGACY ADMIN ROUTES (Kept for backward compatibility)
  // ===========================================================================

  app.post('/api/olympiad/admin/verify', requireAdminAuth, (req, res) => {
    return res.status(200).json({ success: true, verified: true, schemaMissing });
  });

  app.get('/api/olympiad/admin/settings', requireAdminAuth, async (req, res) => {
    try {
      const settings = await getSettings(true);
      const windowInfo = evaluateExamWindow(settings);
      return res.status(200).json({ success: true, schemaMissing, settings, ...windowInfo });
    } catch (err) {
      return res.status(500).json({ success: false, error: 'Ayarlar yüklənmədi.' });
    }
  });

  app.put('/api/olympiad/admin/settings', requireAdminAuth, async (req, res) => {
    try {
      const current = await getSettings(true);
      const body = req.body || {};
      const payload = {
        id: 1,
        title: String(body.title ?? current.title).trim() || DEFAULT_SETTINGS.title,
        window_start: String(body.window_start ?? current.window_start).trim(),
        window_end: String(body.window_end ?? current.window_end).trim(),
        duration_minutes: Math.min(360, Math.max(5, Number(body.duration_minutes ?? current.duration_minutes) || 60)),
        is_active: body.is_active !== undefined ? Boolean(body.is_active) : Boolean(current.is_active),
        show_results_immediately:
          body.show_results_immediately !== undefined
            ? Boolean(body.show_results_immediately)
            : Boolean(current.show_results_immediately),
        updated_at: new Date().toISOString(),
      };
      if (schemaMissing) {
        memoryStore.settings = payload;
      } else {
        await supabaseAdmin.from('olympiad_settings').upsert(payload);
      }
      invalidateSettingsCache();
      return res.status(200).json({ success: true, settings: payload });
    } catch (err) {
      return res.status(500).json({ success: false, error: 'Ayarlar yenilənmədi.' });
    }
  });

  app.get('/api/olympiad/admin/questions', requireAdminAuth, async (req, res) => {
    try {
      const questions = await getQuestions(true);
      return res.status(200).json({ success: true, questions, schemaMissing });
    } catch {
      return res.status(500).json({ success: false, error: 'Suallar yüklənmədi.' });
    }
  });
}
