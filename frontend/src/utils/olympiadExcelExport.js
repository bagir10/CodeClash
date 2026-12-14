import * as XLSX from 'xlsx';

function formatBakuDate(isoString) {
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

function statusToLabel(status) {
  if (status === 'submitted') return 'Tamamlanıb';
  if (status === 'timeout') return 'Vaxt Bitdi';
  if (status === 'terminated') return 'Dayandırılıb';
  if (status === 'in_progress') return 'Davam edir';
  return 'Başlamayıb';
}

function round1(val) {
  return Number((Number(val) || 0).toFixed(1));
}

function sanitizeFilenamePart(title) {
  return String(title || 'Olimpiada_Neticeler')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 60);
}

function isOpenMatch(studentAnswer, expectedSpec) {
  const norm = String(studentAnswer ?? '').trim().toLowerCase();
  if (!norm) return false;
  const variants = String(expectedSpec ?? '')
    .split('|')
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);
  return variants.includes(norm);
}

function autoFitColumns(rows, minWidth = 10, maxWidth = 44) {
  if (!rows || rows.length === 0) return [];
  const keys = Object.keys(rows[0]);
  return keys.map((key) => {
    let maxLen = key.length;
    for (const row of rows) {
      const len = String(row[key] ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.min(maxWidth, Math.max(minWidth, maxLen + 3)) };
  });
}

function appendConfiguredSheet(wb, sheetName, rows) {
  const safeRows = rows.length > 0 ? rows : [{ Məlumat: 'Məlumat yoxdur' }];
  const ws = XLSX.utils.json_to_sheet(safeRows);
  ws['!cols'] = autoFitColumns(safeRows);
  const safeName = sheetName.slice(0, 31);
  XLSX.utils.book_append_sheet(wb, ws, safeName);
}

/**
 * Generates and downloads a formatted multi-sheet Excel analytics workbook for an exam.
 */
export function exportOlympiadWorkbook({ records = [], questions = [], exam = null, settings = null }) {
  const sortedRecords = [...records].sort((a, b) => {
    const aDone = a.status !== 'in_progress' && a.status !== 'not_started';
    const bDone = b.status !== 'in_progress' && b.status !== 'not_started';
    if (aDone !== bDone) return aDone ? -1 : 1;
    if ((b.score || 0) !== (a.score || 0)) return (b.score || 0) - (a.score || 0);
    return (a.durationSeconds || 0) - (b.durationSeconds || 0);
  });

  const top100StudentIds = new Set(
    sortedRecords
      .filter((r) => r.status === 'submitted' || r.status === 'timeout')
      .slice(0, 100)
      .map((r) => r.student?.id)
      .filter(Boolean)
  );

  // Sheet 1: Ümumi Nəticələr (Exact fields requested: Name, Surname, Father's Name, UTİS, Region, School, Grade, Status, Closed Score, Open Score, Total Score, Violation Count, Submitted At)
  const sheet1Rows = sortedRecords.map((r, idx) => {
    const st = r.student || {};
    const sub = r.submission || r.attempt || {};
    const maxScore = r.maxScore || 0;
    const pct = maxScore > 0 ? round1(((r.score || 0) / maxScore) * 100) : 0;
    return {
      'Sıra': idx + 1,
      'Ad': st.first_name || '',
      'Soyad': st.last_name || '',
      'Ata adı': st.father_name || '',
      'UTİS Kodu': st.utis_code || '',
      'Şəhər / Rayon': st.city || '',
      'Tabe Olduğu Qurum': st.education_office || 'Digər',
      'Məktəb': st.school || '',
      'Sinif': st.grade ? `${st.grade}-ci sinif` : '',
      'Status': statusToLabel(r.status),
      'Qapalı Bal': r.closedScore ?? sub.closed_score ?? 0,
      'Açıq Bal': r.openScore ?? sub.open_score ?? 0,
      'Toplam Bal': r.score ?? 0,
      'Maksimum Bal': maxScore,
      'Nəticə (%)': pct,
      'Düzgün': r.correctCount ?? 0,
      'Səhv': r.wrongCount ?? 0,
      'Boş': r.blankCount ?? 0,
      'Pozuntu Sayı': r.violationCount ?? sub.violation_count ?? 0,
      'Başlama Vaxtı': formatBakuDate(sub.started_at),
      'Bitirmə Vaxtı': formatBakuDate(sub.submitted_at),
    };
  });

  // Sheet 2: Şəhər və Rayon Statistikası
  const cityMap = new Map();
  for (const r of sortedRecords) {
    const city = r.student?.city || 'Digər';
    if (!cityMap.has(city)) {
      cityMap.set(city, { city, participants: [], finished: [], top100Count: 0 });
    }
    const entry = cityMap.get(city);
    entry.participants.push(r);
    if (r.status === 'submitted' || r.status === 'timeout') entry.finished.push(r);
    if (top100StudentIds.has(r.student?.id)) entry.top100Count += 1;
  }

  const sheet2Rows = Array.from(cityMap.values())
    .map((c) => {
      const sample = c.finished.length > 0 ? c.finished : c.participants;
      const scores = sample.map((x) => x.score || 0);
      const pcts = sample.map((x) => (x.maxScore > 0 ? ((x.score || 0) / x.maxScore) * 100 : 0));
      return {
        'Şəhər/Rayon': c.city,
        'İştirakçı Sayı': c.participants.length,
        'Orta Bal': scores.length ? round1(scores.reduce((a, b) => a + b, 0) / scores.length) : 0,
        'Maksimum Bal': scores.length ? Math.max(...scores) : 0,
        'Minimum Bal': scores.length ? Math.min(...scores) : 0,
        'Orta Nəticə (%)': pcts.length ? round1(pcts.reduce((a, b) => a + b, 0) / pcts.length) : 0,
        'İlk 100-lükdə Sayı': c.top100Count,
      };
    })
    .sort((a, b) => b['Orta Bal'] - a['Orta Bal']);

  // Sheet 3: Məktəblər üzrə Reytinq
  const schoolMap = new Map();
  for (const r of sortedRecords) {
    const city = r.student?.city || 'Digər';
    const educationOffice = r.student?.education_office || 'Digər';
    const school = r.student?.school || 'Naməlum Məktəb';
    const key = `${city}|||${educationOffice}|||${school}`;
    if (!schoolMap.has(key)) {
      schoolMap.set(key, { city, educationOffice, school, participants: [], finished: [] });
    }
    const entry = schoolMap.get(key);
    entry.participants.push(r);
    if (r.status === 'submitted' || r.status === 'timeout') entry.finished.push(r);
  }

  const sheet3Rows = Array.from(schoolMap.values())
    .map((s) => {
      const sample = s.finished.length > 0 ? s.finished : s.participants;
      const scores = sample.map((x) => x.score || 0);
      const pcts = sample.map((x) => (x.maxScore > 0 ? ((x.score || 0) / x.maxScore) * 100 : 0));
      return {
        city: s.city,
        educationOffice: s.educationOffice,
        school: s.school,
        count: s.participants.length,
        avgScore: scores.length ? round1(scores.reduce((a, b) => a + b, 0) / scores.length) : 0,
        maxScore: scores.length ? Math.max(...scores) : 0,
        successPct: pcts.length ? round1(pcts.reduce((a, b) => a + b, 0) / pcts.length) : 0,
      };
    })
    .sort((a, b) => b.avgScore - a.avgScore || b.maxScore - a.maxScore)
    .map((s, idx) => ({
      'Sıra': idx + 1,
      'Şəhər/Rayon': s.city,
      'Tabe Olduğu Qurum': s.educationOffice,
      'Məktəb': s.school,
      'İştirakçı Sayı': s.count,
      'Orta Bal': s.avgScore,
      'Ən Yüksək Bal': s.maxScore,
      'Uğur Faizi (%)': s.successPct,
    }));

  // Sheet 4: Siniflər üzrə Müqayisə (6-11)
  const sheet4Rows = [6, 7, 8, 9, 10, 11].map((grade) => {
    const group = sortedRecords.filter((r) => Number(r.student?.grade) === grade);
    const finished = group.filter((r) => r.status === 'submitted' || r.status === 'timeout');
    const sample = finished.length > 0 ? finished : group;
    const scores = sample.map((x) => x.score || 0);
    const corrects = sample.map((x) => x.correctCount || 0);
    const pcts = sample.map((x) => (x.maxScore > 0 ? ((x.score || 0) / x.maxScore) * 100 : 0));

    return {
      'Sinif': `${grade}-cı sinif`,
      'İştirakçı Sayı': group.length,
      'Orta Bal': scores.length ? round1(scores.reduce((a, b) => a + b, 0) / scores.length) : 0,
      'Maksimum Bal': scores.length ? Math.max(...scores) : 0,
      'Orta Düzgün Cavab': corrects.length ? round1(corrects.reduce((a, b) => a + b, 0) / corrects.length) : 0,
      'Uğur Faizi (%)': pcts.length ? round1(pcts.reduce((a, b) => a + b, 0) / pcts.length) : 0,
    };
  });

  // Sheet 5: Sual Analizi
  const finishedOrActive = sortedRecords.filter((r) => r.status !== 'not_started');
  const denom = finishedOrActive.length || 1;

  const sheet5Rows = questions.map((q, idx) => {
    const isOpen = q.question_type === 'open';
    let correctCnt = 0;
    let aCnt = 0;
    let bCnt = 0;
    let cCnt = 0;
    let dCnt = 0;

    for (const r of finishedOrActive) {
      const ans = String(r.answers?.[q.id] ?? '').trim();
      if (!ans) continue;

      if (isOpen) {
        const openPts = Number(r.openScores?.[q.id]);
        if (!Number.isNaN(openPts) && openPts > 0) {
          correctCnt += 1;
        } else if (q.correct_answer && isOpenMatch(ans, q.correct_answer)) {
          correctCnt += 1;
        }
      } else {
        const up = ans.toUpperCase();
        if (up === 'A') aCnt += 1;
        else if (up === 'B') bCnt += 1;
        else if (up === 'C') cCnt += 1;
        else if (up === 'D') dCnt += 1;
        if (up === String(q.correct_option || '').trim().toUpperCase()) correctCnt += 1;
      }
    }

    const correctPct = finishedOrActive.length ? round1((correctCnt / denom) * 100) : 0;
    const difficultyLabel = correctPct > 70 ? 'Asan' : correctPct >= 40 ? 'Orta' : 'Çətin';

    return {
      'Sual №': idx + 1,
      'Tip': isOpen ? 'Açıq Sual' : 'Qapalı (ABCD)',
      'Mövzu': q.topic || 'Ümumi',
      'Maksimum Bal': q.points || 10,
      'Sual Mətni': String(q.question_text || '').slice(0, 120),
      'Düzgün Cavab': isOpen ? q.correct_answer || 'Müəllim yoxlayır' : q.correct_option || '',
      'Düzgün Yazanlar (%)': correctPct,
      'A Seçənlər (%)': isOpen ? 'Açıq Sual' : finishedOrActive.length ? round1((aCnt / denom) * 100) : 0,
      'B Seçənlər (%)': isOpen ? 'Açıq Sual' : finishedOrActive.length ? round1((bCnt / denom) * 100) : 0,
      'C Seçənlər (%)': isOpen ? 'Açıq Sual' : finishedOrActive.length ? round1((cCnt / denom) * 100) : 0,
      'D Seçənlər (%)': isOpen ? 'Açıq Sual' : finishedOrActive.length ? round1((dCnt / denom) * 100) : 0,
      'Real Çətinlik Səviyyəsi': difficultyLabel,
    };
  });

  // Sheet 6: Şagird Cavab Matrisi
  const sheet6Rows = sortedRecords.map((r) => {
    const st = r.student || {};
    const row = {
      'UTİS Kodu': st.utis_code || '',
      'Ad Soyad': `${st.first_name || ''} ${st.last_name || ''}`.trim(),
      'Şəhər': st.city || '',
      'Məktəb': st.school || '',
      'Sinif': st.grade || '',
      'Toplam Bal': r.score ?? 0,
      'Pozuntu': r.violationCount ?? 0,
    };

    questions.forEach((q, idx) => {
      const isOpen = q.question_type === 'open';
      const rawAns = String(r.answers?.[q.id] ?? '').trim();
      if (!rawAns) {
        row[`Sual ${idx + 1}`] = 'Boş';
      } else if (isOpen) {
        const openPts = r.openScores?.[q.id];
        row[`Sual ${idx + 1}`] =
          openPts !== undefined && openPts !== null
            ? `${rawAns} (${openPts}/${q.points} bal)`
            : rawAns;
      } else {
        const up = rawAns.toUpperCase();
        const corr = String(q.correct_option || '').trim().toUpperCase();
        if (up === corr) {
          row[`Sual ${idx + 1}`] = `${up} ✓`;
        } else {
          row[`Sual ${idx + 1}`] = `${up} ✕ (Düzgün: ${corr})`;
        }
      }
    });
    return row;
  });

  // Sheet 7: Regional İdarələr
  const officeMap = new Map();
  for (const r of sortedRecords) {
    const office = r.student?.education_office || 'Digər / Göstərilməyib';
    if (!officeMap.has(office)) {
      officeMap.set(office, { office, participants: [], finished: [] });
    }
    const entry = officeMap.get(office);
    entry.participants.push(r);
    if (r.status === 'submitted' || r.status === 'timeout') {
      entry.finished.push(r);
    }
  }

  const sheet7Rows = Array.from(officeMap.values())
    .map((o) => {
      const sample = o.finished.length > 0 ? o.finished : o.participants;
      const scores = sample.map((x) => x.score || 0);
      const pcts = sample.map((x) => (x.maxScore > 0 ? ((x.score || 0) / x.maxScore) * 100 : 0));
      return {
        'Regional Təhsil İdarəsi / Qurum': o.office,
        'İştirakçı Sayı': o.participants.length,
        'Orta Bal': scores.length ? round1(scores.reduce((a, b) => a + b, 0) / scores.length) : 0,
        'Maksimum Bal': scores.length ? Math.max(...scores) : 0,
        'Uğur Faizi (%)': pcts.length ? round1(pcts.reduce((a, b) => a + b, 0) / pcts.length) : 0,
      };
    })
    .sort((a, b) => b['Orta Bal'] - a['Orta Bal']);

  const wb = XLSX.utils.book_new();
  appendConfiguredSheet(wb, 'Ümumi Nəticələr', sheet1Rows);
  appendConfiguredSheet(wb, 'Şəhər və Rayon Statistikası', sheet2Rows);
  appendConfiguredSheet(wb, 'Məktəblər üzrə Reytinq', sheet3Rows);
  appendConfiguredSheet(wb, 'Siniflər üzrə Müqayisə', sheet4Rows);
  appendConfiguredSheet(wb, 'Sual Analizi', sheet5Rows);
  appendConfiguredSheet(wb, 'Şagird Cavab Matrisi', sheet6Rows);
  appendConfiguredSheet(wb, 'Regional İdarələr', sheet7Rows);

  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Baku',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

  const examNamePart = sanitizeFilenamePart(exam?.title || settings?.title || 'CodeClash_Olimpiada');
  XLSX.writeFile(wb, `${examNamePart}_${today}.xlsx`);
}
