-- =============================================================================
-- CODE CLASH: NATIONAL SCHOOL OLYMPIAD ("OLIMPIADA") MULTI-EXAM (ICPS-STYLE) SCHEMA
-- Engine: Supabase (PostgreSQL 15+)
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Legacy Singleton Settings (kept for backward compatibility)
CREATE TABLE IF NOT EXISTS public.olympiad_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    title TEXT NOT NULL DEFAULT 'Respublika Məktəblərarası İnformatika Olimpiadası',
    window_start TEXT NOT NULL DEFAULT '10:00',
    window_end TEXT NOT NULL DEFAULT '18:00',
    duration_minutes INTEGER NOT NULL DEFAULT 60 CHECK (duration_minutes >= 5 AND duration_minutes <= 360),
    is_active BOOLEAN NOT NULL DEFAULT true,
    show_results_immediately BOOLEAN NOT NULL DEFAULT true,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Olympiad Students (Manual Registration + Unique 7-digit UTIS Code)
CREATE TABLE IF NOT EXISTS public.olympiad_students (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    utis_code TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    father_name TEXT NOT NULL,
    city TEXT NOT NULL,
    education_office TEXT,
    school TEXT NOT NULL,
    grade INTEGER NOT NULL CHECK (grade >= 6 AND grade <= 11),
    phone TEXT NOT NULL,
    email TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.olympiad_students ADD COLUMN IF NOT EXISTS education_office TEXT;

CREATE INDEX IF NOT EXISTS idx_olympiad_students_utis ON public.olympiad_students (utis_code);
CREATE INDEX IF NOT EXISTS idx_olympiad_students_recovery ON public.olympiad_students (utis_code, email, phone);
CREATE INDEX IF NOT EXISTS idx_olympiad_students_city ON public.olympiad_students (city);
CREATE INDEX IF NOT EXISTS idx_olympiad_students_education_office ON public.olympiad_students (education_office);
CREATE INDEX IF NOT EXISTS idx_olympiad_students_school ON public.olympiad_students (school);
CREATE INDEX IF NOT EXISTS idx_olympiad_students_grade ON public.olympiad_students (grade);

-- 3. Olympiad Teachers (Email + Password Auth & Recovery)
CREATE TABLE IF NOT EXISTS public.olympiad_teachers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    school TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_olympiad_teachers_email ON public.olympiad_teachers (email);

-- 4. Olympiad Exams (Multi-Exam Management by Teachers)
CREATE TABLE IF NOT EXISTS public.olympiad_exams (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id UUID REFERENCES public.olympiad_teachers(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT 'İnformatika',
    school_name TEXT NOT NULL DEFAULT '',
    description TEXT,
    duration_minutes INTEGER NOT NULL DEFAULT 45 CHECK (duration_minutes >= 5 AND duration_minutes <= 360),
    access_code TEXT NOT NULL,
    max_violations INTEGER NOT NULL DEFAULT 3 CHECK (max_violations >= 1 AND max_violations <= 20),
    shuffle_questions BOOLEAN NOT NULL DEFAULT true,
    shuffle_options BOOLEAN NOT NULL DEFAULT true,
    is_active BOOLEAN NOT NULL DEFAULT true,
    show_results_immediately BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_olympiad_exams_teacher ON public.olympiad_exams (teacher_id);
CREATE INDEX IF NOT EXISTS idx_olympiad_exams_active ON public.olympiad_exams (is_active, created_at DESC);

-- 5. Olympiad Questions (Strictly Scoped to exam_id; Closed ABCD & Open Text/Numeric)
CREATE TABLE IF NOT EXISTS public.olympiad_questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    exam_id UUID REFERENCES public.olympiad_exams(id) ON DELETE CASCADE,
    order_index INTEGER NOT NULL DEFAULT 1,
    question_type TEXT NOT NULL DEFAULT 'closed' CHECK (question_type IN ('closed', 'open')),
    question_text TEXT NOT NULL,
    code_snippet TEXT,
    option_a TEXT,
    option_b TEXT,
    option_c TEXT,
    option_d TEXT,
    correct_option TEXT CHECK (correct_option IS NULL OR correct_option IN ('A', 'B', 'C', 'D')),
    correct_answer TEXT,
    points INTEGER NOT NULL DEFAULT 10 CHECK (points > 0),
    topic TEXT NOT NULL DEFAULT 'Alqoritmlər',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.olympiad_questions ADD COLUMN IF NOT EXISTS exam_id UUID REFERENCES public.olympiad_exams(id) ON DELETE CASCADE;
ALTER TABLE public.olympiad_questions ADD COLUMN IF NOT EXISTS question_type TEXT NOT NULL DEFAULT 'closed';
ALTER TABLE public.olympiad_questions ADD COLUMN IF NOT EXISTS correct_answer TEXT;
ALTER TABLE public.olympiad_questions ALTER COLUMN option_a DROP NOT NULL;
ALTER TABLE public.olympiad_questions ALTER COLUMN option_b DROP NOT NULL;
ALTER TABLE public.olympiad_questions ALTER COLUMN option_c DROP NOT NULL;
ALTER TABLE public.olympiad_questions ALTER COLUMN option_d DROP NOT NULL;
ALTER TABLE public.olympiad_questions ALTER COLUMN correct_option DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_olympiad_questions_exam_order ON public.olympiad_questions (exam_id, order_index ASC, created_at ASC);

-- 6. Olympiad Submissions (Multi-Exam Sessions, Anti-Cheat Violations & Manual Open Grading)
CREATE TABLE IF NOT EXISTS public.olympiad_submissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    exam_id UUID NOT NULL REFERENCES public.olympiad_exams(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.olympiad_students(id) ON DELETE CASCADE,
    answers JSONB NOT NULL DEFAULT '{}'::jsonb,
    open_scores JSONB NOT NULL DEFAULT '{}'::jsonb,
    question_order JSONB NOT NULL DEFAULT '[]'::jsonb,
    option_orders JSONB NOT NULL DEFAULT '{}'::jsonb,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    submitted_at TIMESTAMPTZ,
    status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted', 'timeout', 'terminated')),
    violation_count INTEGER NOT NULL DEFAULT 0,
    violation_logs JSONB NOT NULL DEFAULT '[]'::jsonb,
    closed_score INTEGER NOT NULL DEFAULT 0,
    open_score INTEGER NOT NULL DEFAULT 0,
    score INTEGER NOT NULL DEFAULT 0,
    max_score INTEGER NOT NULL DEFAULT 0,
    correct_count INTEGER NOT NULL DEFAULT 0,
    wrong_count INTEGER NOT NULL DEFAULT 0,
    blank_count INTEGER NOT NULL DEFAULT 0,
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    UNIQUE (exam_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_olympiad_submissions_exam ON public.olympiad_submissions (exam_id, score DESC);
CREATE INDEX IF NOT EXISTS idx_olympiad_submissions_student ON public.olympiad_submissions (student_id);
CREATE INDEX IF NOT EXISTS idx_olympiad_submissions_status ON public.olympiad_submissions (status);

-- Legacy attempts table kept for backward compatibility
CREATE TABLE IF NOT EXISTS public.olympiad_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL UNIQUE REFERENCES public.olympiad_students(id) ON DELETE CASCADE,
    answers JSONB NOT NULL DEFAULT '{}'::jsonb,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    submitted_at TIMESTAMPTZ,
    status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted', 'timeout')),
    score INTEGER NOT NULL DEFAULT 0,
    max_score INTEGER NOT NULL DEFAULT 0,
    correct_count INTEGER NOT NULL DEFAULT 0,
    wrong_count INTEGER NOT NULL DEFAULT 0,
    blank_count INTEGER NOT NULL DEFAULT 0,
    duration_seconds INTEGER NOT NULL DEFAULT 0
);

-- Enable Row Level Security (Authoritative access strictly via backend service_role)
ALTER TABLE public.olympiad_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.olympiad_students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.olympiad_teachers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.olympiad_exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.olympiad_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.olympiad_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.olympiad_attempts ENABLE ROW LEVEL SECURITY;
