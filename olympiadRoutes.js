import crypto from 'node:crypto';

const DEFAULT_ADMIN_PASSWORD = process.env.OLYMPIAD_ADMIN_PASSWORD || 'CodeClashAdmin2026';
const SESSION_SECRET =
  process.env.OLYMPIAD_JWT_SECRET ||
  process.env.JWT_SECRET ||
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  'codeclash-olympiad-secret-2026';

const VALID_OPTIONS = new Set(['A', 'B', 'C', 'D']);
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
    question_text: 'Aşağıdakı Python kodunun ekrana çap edəcəyi nəticə nə olacaq?',
    code_snippet: 'nums = [2, 4, 6, 8]\nprint(nums[1:3])',
    option_a: '[2, 4]',
    option_b: '[4, 6]',
    option_c: '[4, 6, 8]',
    option_d: '[2, 4, 6]',
    correct_option: 'B',
    points: 10,
  },
  {
    order_index: 2,
    topic: 'Dövrlər',
    question_text: 'Bu kod icra olunduqda `total` dəyişəninin son qiyməti neçə olacaq?',
    code_snippet: 'total = 0\nfor i in range(1, 6):\n    if i % 2 == 1:\n        total += i\nprint(total)',
    option_a: '6',
    option_b: '9',
    option_c: '10',
    option_d: '15',
    correct_option: 'B',
    points: 10,
  },
  {
    order_index: 3,
    topic: 'Sətirlər',
    question_text: 'Python-da aşağıdakı ifadənin nəticəsi hansıdır?',
    code_snippet: 's = "Olimpiada"\nprint(s[::-1][:3])',
    option_a: 'ada',
    option_b: 'Oli',
    option_c: 'iad',
    option_d: 'daO',
    correct_option: 'A',
    points: 10,
  },
  {
    order_index: 4,
    topic: 'Say Sistemləri',
    question_text: 'Onluq say sistemindəki 45 ədədinin ikilik (binary) yazılışı hansıdır?',
    code_snippet: null,
    option_a: '101101',
    option_b: '101110',
    option_c: '110101',
    option_d: '101011',
    correct_option: 'A',
    points: 10,
  },
  {
    order_index: 5,
    topic: 'Alqoritm Mürəkkəbliyi',
    question_text: 'Sıralanmış N elementli massivdə İkili Axtarış (Binary Search) alqoritminin ən pis hal zaman mürəkkəbliyi nədir?',
    code_snippet: null,
    option_a: 'O(1)',
    option_b: 'O(N)',
    option_c: 'O(log N)',
    option_d: 'O(N log N)',
    correct_option: 'C',
    points: 10,
  },
];

// =============================================================================
// CRYPTO HELPERS (scryptSync + HMAC-SHA256 Token — Zero External JWT Deps)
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
      exp: Date.now() + 24 * 60 * 60 * 1000, // 24 hours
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
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000, // 7 days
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

// =============================================================================
// ASIA/BAKU TIME WINDOW HELPERS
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

  // Overnight fallback if configured e.g. 22:00 - 04:00
  const isOpen = baku.secondsSinceMidnight >= startSec || baku.secondsSinceMidnight < endSec;
  const secondsUntilWindowEnd = isOpen
    ? (baku.secondsSinceMidnight < endSec
        ? endSec - baku.secondsSinceMidnight
        : 86400 - baku.secondsSinceMidnight + endSec)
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

function sanitizeQuestionForStudent(q, index) {
  if (!q) return null;
  const qType = q.question_type === 'open' ? 'open' : 'closed';
  return {
    id: q.id,
    order_index: q.order_index ?? index + 1,
    question_type: qType,
    topic: q.topic || 'Ümumi',
    question_text: q.question_text,
    code_snippet: q.code_snippet || null,
    option_a: qType === 'open' ? null : q.option_a,
    option_b: qType === 'open' ? null : q.option_b,
    option_c: qType === 'open' ? null : q.option_c,
    option_d: qType === 'open' ? null : q.option_d,
    points: q.points || 10,
  };
}

function sanitizeAnswersMap(rawAnswers) {
  if (!rawAnswers || typeof rawAnswers !== 'object' || Array.isArray(rawAnswers)) {
    return {};
  }
  const clean = {};
  for (const [qId, val] of Object.entries(rawAnswers)) {
    const cleanVal = String(val ?? '').trim().slice(0, 500);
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
    const chosen =
      rawChosen && qType === 'closed' ? rawChosen.toUpperCase() : rawChosen;

    let isCorrect = false;
    if (qType === 'open') {
      isCorrect = Boolean(chosen && isOpenAnswerMatch(chosen, q.correct_answer));
    } else {
      isCorrect = Boolean(
        chosen && chosen === String(q.correct_option || '').trim().toUpperCase()
      );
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

function isMissingRelationError(error) {
  if (!error) return false;
  const msg = String(error.message || '').toLowerCase();
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table')
  );
}

// =============================================================================
// STORAGE LAYER (Supabase Primary + Low-RAM Read Cache + In-Memory Fallback)
// =============================================================================

export function registerOlympiadRoutes(app, supabaseAdmin) {
  // Lightweight TTL read caches for ~1,000 concurrent students
  let settingsCache = { data: null, expiresAt: 0 };
  let questionsCache = { data: null, expiresAt: 0 };
  let initialSeedChecked = false;
  let schemaMissing = false;

  // Fallback in-memory storage if olympiad_schema.sql has not been applied to Supabase yet
  const memoryStore = {
    settings: { ...DEFAULT_SETTINGS },
    studentsById: new Map(),
    studentsByUtis: new Map(),
    teachersById: new Map(),
    teachersByEmail: new Map(),
    questions: INITIAL_SAMPLE_QUESTIONS.map((q) => ({
      ...q,
      question_type: q.question_type || 'closed',
      correct_answer: q.correct_answer || null,
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
    })),
    attemptsByStudentId: new Map(),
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

    if (schemaMissing) {
      return memoryStore.settings;
    }

    try {
      const { data, error } = await supabaseAdmin
        .from('olympiad_settings')
        .select('*')
        .eq('id', 1)
        .maybeSingle();

      if (error) {
        if (isMissingRelationError(error)) {
          schemaMissing = true;
          console.warn('[OLYMPIAD] Supabase olympiad_settings table not found — using in-memory fallback. Run olympiad_schema.sql in Supabase.');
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
          console.warn('[OLYMPIAD] Supabase olympiad_questions table not found — using in-memory fallback.');
          return [...memoryStore.questions];
        }
        throw error;
      }

      let rows = Array.isArray(data) ? data : [];

      // Auto-seed starter sample questions ONLY once on empty table so teachers have initial template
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

  async function createAttempt(studentId) {
    const newAttempt = {
      id: crypto.randomUUID(),
      student_id: studentId,
      answers: {},
      started_at: new Date().toISOString(),
      submitted_at: null,
      status: 'in_progress',
      score: 0,
      max_score: 0,
      correct_count: 0,
      wrong_count: 0,
      blank_count: 0,
      duration_seconds: 0,
    };

    if (schemaMissing) {
      memoryStore.attemptsByStudentId.set(studentId, newAttempt);
      return newAttempt;
    }

    const { data, error } = await supabaseAdmin
      .from('olympiad_attempts')
      .insert({
        student_id: studentId,
        answers: {},
        started_at: newAttempt.started_at,
        status: 'in_progress',
      })
      .select()
      .single();

    if (error) {
      // Handle race condition on double click (unique student_id)
      if (error.code === '23505') {
        return await getAttemptByStudentId(studentId);
      }
      if (isMissingRelationError(error)) {
        schemaMissing = true;
        memoryStore.attemptsByStudentId.set(studentId, newAttempt);
        return newAttempt;
      }
      throw error;
    }

    return data;
  }

  async function finalizeAttemptAtomic(attempt, questions, settings, overrideAnswers = null, finalStatus = 'submitted') {
    if (!attempt) return null;

    // Idempotent guard: already finalized
    if (attempt.status !== 'in_progress') {
      const gradedExisting = gradeAttempt(questions, attempt.answers || {});
      return {
        attempt,
        review: settings.show_results_immediately ? gradedExisting.review : null,
      };
    }

    const mergedAnswers = overrideAnswers
      ? sanitizeAnswersMap({ ...(attempt.answers || {}), ...overrideAnswers })
      : sanitizeAnswersMap(attempt.answers || {});

    const graded = gradeAttempt(questions, mergedAnswers);
    const now = new Date();
    const startedAtMs = new Date(attempt.started_at).getTime();
    const rawDurationSec = Math.max(0, Math.round((now.getTime() - startedAtMs) / 1000));
    const maxDurationSec = (Number(settings.duration_minutes) || 60) * 60;
    const clampedDurationSec = Math.min(maxDurationSec, rawDurationSec);
    const safeStatus = finalStatus === 'timeout' ? 'timeout' : 'submitted';

    const updateFields = {
      answers: graded.cleanAnswers,
      submitted_at: now.toISOString(),
      status: safeStatus,
      score: graded.score,
      max_score: graded.maxScore,
      correct_count: graded.correctCount,
      wrong_count: graded.wrongCount,
      blank_count: graded.blankCount,
      duration_seconds: clampedDurationSec,
    };

    if (schemaMissing) {
      const updated = { ...attempt, ...updateFields };
      memoryStore.attemptsByStudentId.set(attempt.student_id, updated);
      return {
        attempt: updated,
        review: settings.show_results_immediately ? graded.review : null,
      };
    }

    const { data: updated, error } = await supabaseAdmin
      .from('olympiad_attempts')
      .update(updateFields)
      .eq('id', attempt.id)
      .eq('status', 'in_progress')
      .select()
      .maybeSingle();

    if (error) {
      throw error;
    }

    // If concurrent request already transitioned status away from in_progress, fetch latest row
    if (!updated) {
      const latest = await getAttemptByStudentId(attempt.student_id);
      const latestGraded = gradeAttempt(questions, latest?.answers || {});
      return {
        attempt: latest,
        review: settings.show_results_immediately ? latestGraded.review : null,
      };
    }

    return {
      attempt: updated,
      review: settings.show_results_immediately ? graded.review : null,
    };
  }

  function computeRemainingSeconds(attempt, settings, windowInfo) {
    const durationSec = (Number(settings?.duration_minutes) || 60) * 60;
    const startedMs = new Date(attempt.started_at).getTime();
    const elapsedSec = Math.max(0, Math.floor((Date.now() - startedMs) / 1000));
    const timeRemainingByDuration = Math.max(0, durationSec - elapsedSec);
    const timeRemainingByWindow = Math.max(0, Number(windowInfo.secondsUntilWindowEnd) || 0);
    if (windowInfo.windowState === 'after_window' || windowInfo.windowState === 'inactive') {
      return 0;
    }
    return Math.max(0, Math.min(timeRemainingByDuration, timeRemainingByWindow));
  }

  // Middleware: Extract & validate student token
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
        schemaMissing,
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
  // STUDENT ENDPOINTS
  // ===========================================================================

  // POST /api/olympiad/register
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

      // Check UTIS uniqueness first for clean UX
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
              details: error.details || error.hint || null,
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
        attempt: null,
      });
    } catch (err) {
      console.error('[OLYMPIAD REGISTER ERROR]', {
        message: err?.message,
        code: err?.code,
        details: err?.details,
        hint: err?.hint,
        stack: err?.stack,
      });
      return res.status(500).json({
        success: false,
        error: err?.message || 'Qeydiyyat zamanı server xətası baş verdi.',
        code: err?.code || null,
        details: err?.details || err?.hint || null,
      });
    }
  });

  // POST /api/olympiad/login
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

      const [settings, attempt] = await Promise.all([
        getSettings(),
        getAttemptByStudentId(student.id),
      ]);

      const token = signStudentToken(student);
      return res.status(200).json({
        success: true,
        token,
        student: sanitizeStudent(student),
        attempt: attempt || null,
        settings: {
          title: settings.title,
          window_start: settings.window_start,
          window_end: settings.window_end,
          duration_minutes: settings.duration_minutes,
          is_active: settings.is_active,
          show_results_immediately: settings.show_results_immediately,
        },
      });
    } catch (err) {
      console.error('[OLYMPIAD LOGIN ERROR]', {
        message: err?.message,
        code: err?.code,
        details: err?.details,
        hint: err?.hint,
        stack: err?.stack,
      });
      return res.status(500).json({
        success: false,
        error: err?.message || 'Giriş zamanı server xətası baş verdi.',
        code: err?.code || null,
        details: err?.details || err?.hint || null,
      });
    }
  });

  // GET /api/olympiad/me (Restore session)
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
        settings: {
          title: settings.title,
          window_start: settings.window_start,
          window_end: settings.window_end,
          duration_minutes: settings.duration_minutes,
          is_active: settings.is_active,
          show_results_immediately: settings.show_results_immediately,
        },
      });
    } catch (err) {
      console.error('[OLYMPIAD ME ERROR]', err);
      return res.status(500).json({ success: false, error: 'Sessiya yoxlanarkən xəta baş verdi.' });
    }
  });

  // GET /api/olympiad/exam (Start/Resume Exam — STRICTLY strips correct_option)
  app.get('/api/olympiad/exam', requireStudentAuth, async (req, res) => {
    try {
      const student = req.olympiadStudent;
      const [settings, questions] = await Promise.all([getSettings(), getQuestions()]);
      const windowInfo = evaluateExamWindow(settings);
      let attempt = await getAttemptByStudentId(student.id);

      // Case 1: Already finished
      if (attempt && attempt.status !== 'in_progress') {
        const graded = gradeAttempt(questions, attempt.answers || {});
        return res.status(200).json({
          success: true,
          status: attempt.status,
          attempt,
          review: settings.show_results_immediately ? graded.review : null,
          questions: questions.map(sanitizeQuestionForStudent),
          settings: {
            title: settings.title,
            window_start: settings.window_start,
            window_end: settings.window_end,
            duration_minutes: settings.duration_minutes,
            is_active: settings.is_active,
            show_results_immediately: settings.show_results_immediately,
          },
          ...windowInfo,
          remaining_seconds: 0,
        });
      }

      // Case 2: In-progress attempt exists -> check remaining time & auto-finalize if expired
      if (attempt && attempt.status === 'in_progress') {
        const remainingSeconds = computeRemainingSeconds(attempt, settings, windowInfo);
        if (remainingSeconds <= 0) {
          const finalized = await finalizeAttemptAtomic(attempt, questions, settings, null, 'timeout');
          return res.status(200).json({
            success: true,
            status: finalized.attempt.status,
            attempt: finalized.attempt,
            review: finalized.review,
            questions: questions.map(sanitizeQuestionForStudent),
            settings: {
              title: settings.title,
              window_start: settings.window_start,
              window_end: settings.window_end,
              duration_minutes: settings.duration_minutes,
              is_active: settings.is_active,
              show_results_immediately: settings.show_results_immediately,
            },
            ...windowInfo,
            remaining_seconds: 0,
          });
        }

        return res.status(200).json({
          success: true,
          status: 'in_progress',
          attempt,
          questions: questions.map(sanitizeQuestionForStudent),
          settings: {
            title: settings.title,
            window_start: settings.window_start,
            window_end: settings.window_end,
            duration_minutes: settings.duration_minutes,
            is_active: settings.is_active,
            show_results_immediately: settings.show_results_immediately,
          },
          ...windowInfo,
          remaining_seconds: remainingSeconds,
        });
      }

      // Case 3: No attempt yet -> verify exam window is currently open
      if (windowInfo.windowState !== 'open') {
        return res.status(403).json({
          success: false,
          windowState: windowInfo.windowState,
          secondsUntilStart: windowInfo.secondsUntilStart,
          secondsUntilWindowEnd: windowInfo.secondsUntilWindowEnd,
          serverTimeBaku: windowInfo.serverTimeBaku,
          error:
            windowInfo.windowState === 'before_window'
              ? `İmtahan pəncərəsi saat ${settings.window_start}-da açılacaq.`
              : windowInfo.windowState === 'after_window'
              ? `Bugünkü imtahan pəncərəsi (${settings.window_start}–${settings.window_end}) artıq bağlanıb.`
              : 'İmtahan hazırda aktiv deyil.',
        });
      }

      if (questions.length === 0) {
        return res.status(400).json({
          success: false,
          error: 'İmtahan üçün hələ heç bir sual əlavə edilməyib.',
        });
      }

      // Create new attempt
      attempt = await createAttempt(student.id);
      const remainingSeconds = computeRemainingSeconds(attempt, settings, windowInfo);

      return res.status(200).json({
        success: true,
        status: 'in_progress',
        attempt,
        questions: questions.map(sanitizeQuestionForStudent),
        settings: {
          title: settings.title,
          window_start: settings.window_start,
          window_end: settings.window_end,
          duration_minutes: settings.duration_minutes,
          is_active: settings.is_active,
          show_results_immediately: settings.show_results_immediately,
        },
        ...windowInfo,
        remaining_seconds: remainingSeconds,
      });
    } catch (err) {
      console.error('[OLYMPIAD EXAM ERROR]', err);
      return res.status(500).json({ success: false, error: 'İmtahan yüklənərkən xəta baş verdi.' });
    }
  });

  // POST /api/olympiad/save-progress
  app.post('/api/olympiad/save-progress', requireStudentAuth, async (req, res) => {
    try {
      const student = req.olympiadStudent;
      const [settings, questions, attempt] = await Promise.all([
        getSettings(),
        getQuestions(),
        getAttemptByStudentId(student.id),
      ]);

      if (!attempt) {
        return res.status(404).json({ success: false, error: 'Aktiv imtahan cəhdi tapılmadı.' });
      }

      if (attempt.status !== 'in_progress') {
        return res.status(409).json({
          success: false,
          expired: true,
          status: attempt.status,
          error: 'İmtahan artıq tamamlanıb.',
        });
      }

      const windowInfo = evaluateExamWindow(settings);
      const remainingSeconds = computeRemainingSeconds(attempt, settings, windowInfo);

      // 5s network drift grace before rejecting save
      if (remainingSeconds <= -5 || windowInfo.windowState === 'after_window' || !settings.is_active) {
        const finalized = await finalizeAttemptAtomic(
          attempt,
          questions,
          settings,
          req.body?.answers,
          'timeout'
        );
        return res.status(200).json({
          success: true,
          expired: true,
          attempt: finalized.attempt,
          review: finalized.review,
        });
      }

      const cleanAnswers = sanitizeAnswersMap({
        ...(attempt.answers || {}),
        ...(req.body?.answers || {}),
      });

      if (schemaMissing) {
        attempt.answers = cleanAnswers;
        memoryStore.attemptsByStudentId.set(student.id, attempt);
      } else {
        const { error } = await supabaseAdmin
          .from('olympiad_attempts')
          .update({ answers: cleanAnswers })
          .eq('id', attempt.id)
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

  // POST /api/olympiad/submit (Idempotent Atomic Grading)
  app.post('/api/olympiad/submit', requireStudentAuth, async (req, res) => {
    try {
      const student = req.olympiadStudent;
      const [settings, questions, attempt] = await Promise.all([
        getSettings(),
        getQuestions(),
        getAttemptByStudentId(student.id),
      ]);

      if (!attempt) {
        return res.status(404).json({ success: false, error: 'İmtahan cəhdi tapılmadı.' });
      }

      const windowInfo = evaluateExamWindow(settings);
      const remainingSeconds = computeRemainingSeconds(attempt, settings, windowInfo);
      const requestedStatus =
        req.body?.reason === 'timeout' || remainingSeconds <= 0 ? 'timeout' : 'submitted';

      const finalized = await finalizeAttemptAtomic(
        attempt,
        questions,
        settings,
        req.body?.answers || null,
        requestedStatus
      );

      return res.status(200).json({
        success: true,
        attempt: finalized.attempt,
        review: finalized.review,
        settings: {
          title: settings.title,
          show_results_immediately: settings.show_results_immediately,
        },
      });
    } catch (err) {
      console.error('[OLYMPIAD SUBMIT ERROR]', err);
      return res.status(500).json({ success: false, error: 'İmtahan təsdiqlənərkən xəta baş verdi.' });
    }
  });

  // ===========================================================================
  // TEACHER AUTH & ADMIN ENDPOINTS
  // ===========================================================================

  // POST /api/olympiad/teacher/register
  app.post('/api/olympiad/teacher/register', async (req, res) => {
    try {
      const { first_name, last_name, school, email, password } = req.body || {};
      const cleanFirst = String(first_name || '').trim();
      const cleanLast = String(last_name || '').trim();
      const cleanSchool = String(school || '').trim();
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
              code: error.code || null,
              details: error.details || error.hint || null,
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
        code: err?.code || null,
        details: err?.details || err?.hint || null,
      });
    }
  });

  // POST /api/olympiad/teacher/login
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
        code: err?.code || null,
        details: err?.details || err?.hint || null,
      });
    }
  });

  // GET /api/olympiad/teacher/me
  app.get('/api/olympiad/teacher/me', requireAdminAuth, async (req, res) => {
    try {
      let teacher = null;
      if (req.olympiadTeacherPayload?.teacherId) {
        teacher = await findTeacherById(req.olympiadTeacherPayload.teacherId);
      }
      return res.status(200).json({
        success: true,
        teacher: sanitizeTeacher(teacher),
        schemaMissing,
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Müəllim sessiyası yüklənmədi.',
      });
    }
  });

  // POST /api/olympiad/admin/verify
  app.post('/api/olympiad/admin/verify', requireAdminAuth, (req, res) => {
    return res.status(200).json({ success: true, verified: true, schemaMissing });
  });

  // GET /api/olympiad/admin/settings
  app.get('/api/olympiad/admin/settings', requireAdminAuth, async (req, res) => {
    try {
      const settings = await getSettings(true);
      const windowInfo = evaluateExamWindow(settings);
      return res.status(200).json({
        success: true,
        schemaMissing,
        settings,
        ...windowInfo,
      });
    } catch (err) {
      console.error('[OLYMPIAD ADMIN GET SETTINGS]', err);
      return res.status(500).json({ success: false, error: 'Ayarlar yüklənmədi.' });
    }
  });

  // PUT /api/olympiad/admin/settings
  app.put('/api/olympiad/admin/settings', requireAdminAuth, async (req, res) => {
    try {
      const current = await getSettings(true);
      const body = req.body || {};

      const nextTitle = String(body.title ?? current.title).trim() || DEFAULT_SETTINGS.title;
      const nextStart = String(body.window_start ?? current.window_start).trim();
      const nextEnd = String(body.window_end ?? current.window_end).trim();
      const nextDuration = Math.min(360, Math.max(5, Number(body.duration_minutes ?? current.duration_minutes) || 60));
      const nextActive = body.is_active !== undefined ? Boolean(body.is_active) : Boolean(current.is_active);
      const nextShowResults =
        body.show_results_immediately !== undefined
          ? Boolean(body.show_results_immediately)
          : Boolean(current.show_results_immediately);

      if (!/^\d{2}:\d{2}$/.test(nextStart) || !/^\d{2}:\d{2}$/.test(nextEnd)) {
        return res.status(400).json({
          success: false,
          error: 'Vaxt formatı HH:MM şəklində olmalıdır (məsələn: 10:00 və 18:00).',
        });
      }

      const payload = {
        id: 1,
        title: nextTitle,
        window_start: nextStart,
        window_end: nextEnd,
        duration_minutes: nextDuration,
        is_active: nextActive,
        show_results_immediately: nextShowResults,
        updated_at: new Date().toISOString(),
      };

      if (schemaMissing) {
        memoryStore.settings = payload;
      } else {
        const { data, error } = await supabaseAdmin
          .from('olympiad_settings')
          .upsert(payload)
          .select()
          .single();

        if (error) {
          if (isMissingRelationError(error)) {
            schemaMissing = true;
            memoryStore.settings = payload;
          } else {
            throw error;
          }
        } else if (data) {
          Object.assign(payload, data);
        }
      }

      invalidateSettingsCache();
      const windowInfo = evaluateExamWindow(payload);
      return res.status(200).json({
        success: true,
        schemaMissing,
        settings: payload,
        ...windowInfo,
      });
    } catch (err) {
      console.error('[OLYMPIAD ADMIN PUT SETTINGS]', err);
      return res.status(500).json({ success: false, error: 'Ayarlar yenilənmədi.' });
    }
  });

  // GET /api/olympiad/admin/questions
  app.get('/api/olympiad/admin/questions', requireAdminAuth, async (req, res) => {
    try {
      const questions = await getQuestions(true);
      return res.status(200).json({ success: true, questions, schemaMissing });
    } catch (err) {
      console.error('[OLYMPIAD ADMIN GET QUESTIONS]', err);
      return res.status(500).json({ success: false, error: 'Suallar yüklənmədi.' });
    }
  });

  // POST /api/olympiad/admin/questions
  app.post('/api/olympiad/admin/questions', requireAdminAuth, async (req, res) => {
    try {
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
        correctAnswer = String(b.correct_answer || '').trim();
        if (!correctAnswer) {
          return res.status(400).json({ success: false, error: 'Açıq sual üçün düzgün cavab daxil edilməlidir.' });
        }
      }

      const existing = await getQuestions(true);
      const nextOrder = Number(b.order_index) || (existing.length > 0 ? Math.max(...existing.map((q) => q.order_index || 0)) + 1 : 1);

      const newQ = {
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
        topic: String(b.topic || 'Alqoritmlər').trim(),
      };

      let created = { ...newQ, id: crypto.randomUUID(), created_at: new Date().toISOString() };

      if (schemaMissing) {
        memoryStore.questions.push(created);
      } else {
        const { data, error } = await supabaseAdmin
          .from('olympiad_questions')
          .insert(newQ)
          .select()
          .single();

        if (error) {
          console.error('[OLYMPIAD ADMIN POST QUESTION DB ERROR]', error);
          if (isMissingRelationError(error)) {
            schemaMissing = true;
            memoryStore.questions.push(created);
          } else {
            return res.status(500).json({
              success: false,
              error: error.message || 'Sual əlavə edilmədi.',
              code: error.code || null,
            });
          }
        } else {
          created = data;
        }
      }

      invalidateQuestionsCache();
      return res.status(201).json({ success: true, question: created });
    } catch (err) {
      console.error('[OLYMPIAD ADMIN POST QUESTION]', err);
      return res.status(500).json({ success: false, error: err?.message || 'Sual əlavə edilmədi.' });
    }
  });

  // PUT /api/olympiad/admin/questions/:id
  app.put('/api/olympiad/admin/questions/:id', requireAdminAuth, async (req, res) => {
    try {
      const qId = req.params.id;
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
        correctAnswer = String(b.correct_answer || '').trim();
        if (!correctAnswer) {
          return res.status(400).json({ success: false, error: 'Açıq sual üçün düzgün cavab daxil edilməlidir.' });
        }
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
        topic: String(b.topic || 'Alqoritmlər').trim(),
      };

      if (schemaMissing) {
        const idx = memoryStore.questions.findIndex((q) => q.id === qId);
        if (idx === -1) return res.status(404).json({ success: false, error: 'Sual tapılmadı.' });
        memoryStore.questions[idx] = { ...memoryStore.questions[idx], ...patch };
        invalidateQuestionsCache();
        return res.status(200).json({ success: true, question: memoryStore.questions[idx] });
      }

      const { data, error } = await supabaseAdmin
        .from('olympiad_questions')
        .update(patch)
        .eq('id', qId)
        .select()
        .single();

      if (error) {
        return res.status(500).json({
          success: false,
          error: error.message || 'Sual yenilənmədi.',
          code: error.code || null,
        });
      }
      invalidateQuestionsCache();
      return res.status(200).json({ success: true, question: data });
    } catch (err) {
      console.error('[OLYMPIAD ADMIN PUT QUESTION]', err);
      return res.status(500).json({ success: false, error: err?.message || 'Sual yenilənmədi.' });
    }
  });

  // DELETE /api/olympiad/admin/questions/:id
  app.delete('/api/olympiad/admin/questions/:id', requireAdminAuth, async (req, res) => {
    try {
      const qId = req.params.id;
      if (schemaMissing) {
        memoryStore.questions = memoryStore.questions.filter((q) => q.id !== qId);
        invalidateQuestionsCache();
        return res.status(200).json({ success: true });
      }

      const { error } = await supabaseAdmin.from('olympiad_questions').delete().eq('id', qId);
      if (error) throw error;
      invalidateQuestionsCache();
      return res.status(200).json({ success: true });
    } catch (err) {
      console.error('[OLYMPIAD ADMIN DELETE QUESTION]', err);
      return res.status(500).json({ success: false, error: 'Sual silinmədi.' });
    }
  });

  // GET /api/olympiad/admin/analytics (Paginated full export payload for Teacher Dashboard & Excel)
  app.get('/api/olympiad/admin/analytics', requireAdminAuth, async (req, res) => {
    try {
      const [settings, questions] = await Promise.all([getSettings(true), getQuestions(true)]);

      let students = [];
      let attempts = [];

      if (schemaMissing) {
        students = Array.from(memoryStore.studentsById.values()).map(sanitizeStudent);
        attempts = Array.from(memoryStore.attemptsByStudentId.values());
      } else {
        const [stuRes, attRes] = await Promise.all([
          fetchAllRows(
            'olympiad_students',
            'id, utis_code, first_name, last_name, father_name, city, education_office, school, grade, phone, email, created_at',
            'created_at',
            false
          ),
          fetchAllRows('olympiad_attempts', '*', 'score', false),
        ]);

        if (stuRes.error) throw stuRes.error;
        if (attRes.error) throw attRes.error;

        students = stuRes.data || [];
        attempts = attRes.data || [];
      }

      const attemptByStudent = new Map(attempts.map((a) => [a.student_id, a]));
      const totalMaxScore = questions.reduce((sum, q) => sum + (Number(q.points) || 10), 0);

      const records = students.map((st) => {
        const att = attemptByStudent.get(st.id) || null;
        return {
          student: st,
          attempt: att,
          status: att ? att.status : 'not_started',
          score: att ? Number(att.score) || 0 : 0,
          maxScore: att && att.max_score ? Number(att.max_score) : totalMaxScore,
          correctCount: att ? Number(att.correct_count) || 0 : 0,
          wrongCount: att ? Number(att.wrong_count) || 0 : 0,
          blankCount: att ? Number(att.blank_count) || 0 : questions.length,
          durationSeconds: att ? Number(att.duration_seconds) || 0 : 0,
          answers: att?.answers || {},
        };
      });

      // Rank participants by score DESC, duration ASC (finished attempts rank first)
      records.sort((a, b) => {
        const aDone = a.status === 'submitted' || a.status === 'timeout';
        const bDone = b.status === 'submitted' || b.status === 'timeout';
        if (aDone !== bDone) return aDone ? -1 : 1;
        if (b.score !== a.score) return b.score - a.score;
        return a.durationSeconds - b.durationSeconds;
      });

      const inProgressCount = attempts.filter((a) => a.status === 'in_progress').length;
      const finishedRecords = records.filter((r) => r.status === 'submitted' || r.status === 'timeout');
      const averageScore =
        finishedRecords.length > 0
          ? Number(
              (
                finishedRecords.reduce((acc, r) => acc + r.score, 0) / finishedRecords.length
              ).toFixed(1)
            )
          : 0;

      return res.status(200).json({
        success: true,
        schemaMissing,
        settings,
        questions,
        summary: {
          totalRegistered: students.length,
          inProgressCount,
          finishedCount: finishedRecords.length,
          averageScore,
          totalMaxScore,
        },
        records,
      });
    } catch (err) {
      console.error('[OLYMPIAD ADMIN ANALYTICS ERROR]', err);
      return res.status(500).json({ success: false, error: 'Analitika məlumatları yüklənmədi.' });
    }
  });
}
