export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/+$/, '');
export const STORAGE_TOKEN_KEY = 'codeclash_olympiad_token';
export const STORAGE_TEACHER_TOKEN_KEY = 'codeclash_olympiad_teacher_token';
export const STORAGE_ACTIVE_EXAM_KEY = 'codeclash_olympiad_active_exam_id';

export function formatMMSS(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDurationText(seconds) {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins} dəq ${secs} san`;
}

export function formatBakuDateTime(isoString) {
  if (!isoString) return '—';
  try {
    return new Intl.DateTimeFormat('az-AZ', {
      timeZone: 'Asia/Baku',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date(isoString));
  } catch {
    return String(isoString);
  }
}

export function generateRandomAccessCode(length = 6) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars[Math.floor(Math.random() * chars.length)];
  }
  return result;
}

export function createEmptyQuestionDraft(orderIndex = 1, defaultTopic = 'Alqoritmlər') {
  return {
    id: null,
    order_index: orderIndex,
    question_type: 'closed',
    topic: defaultTopic,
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

export function renderHighlightedPython(code) {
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

export function violationTypeToLabel(vType) {
  if (vType === 'fullscreen_exit') return 'Tam ekrandan çıxış';
  if (vType === 'tab_switch') return 'Tab dəyişdirmə';
  if (vType === 'window_blur') return 'Pəncərə fokus itkisi';
  return vType || 'Qayda pozuntusu';
}

export function submissionStatusMeta(status) {
  if (status === 'submitted') {
    return {
      label: 'Tamamlanıb',
      badgeClass: 'bg-[#81b64c]/20 text-[#8fc458] border-[#81b64c]/40',
    };
  }
  if (status === 'terminated') {
    return {
      label: 'Dayandırılıb',
      badgeClass: 'bg-rose-950/70 text-rose-300 border-rose-500/40',
    };
  }
  if (status === 'timeout') {
    return {
      label: 'Vaxt Bitdi',
      badgeClass: 'bg-amber-950/60 text-amber-300 border-amber-500/40',
    };
  }
  if (status === 'in_progress') {
    return {
      label: 'Davam edir',
      badgeClass: 'bg-sky-950/60 text-sky-300 border-sky-500/40',
    };
  }
  return {
    label: 'Başlamayıb',
    badgeClass: 'bg-[#2a2825] text-[#bababa] border-white/[0.08]',
  };
}
