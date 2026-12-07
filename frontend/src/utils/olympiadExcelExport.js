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
  if (status === 'submitted') return 'Təsdiqləndi';
  if (status === 'timeout') return 'Vaxt Bitdi';
  if (status === 'in_progress') return 'İmtahandadır';
  return 'Başlamayıb';
}

function round1(val) {
  return Number((Number(val) || 0).toFixed(1));
}

function autoFitColumns(rows, minWidth = 10, maxWidth = 42) {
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
  // Excel tab names cannot exceed 31 chars
  const safeName = sheetName.slice(0, 31);
  XLSX.utils.book_append_sheet(wb, ws, safeName);
}

/**
 * Generates and downloads a 6-sheet Excel analytics workbook for the Olympiad.
 */
export function exportOlympiadWorkbook({ records = [], questions = [] }) {
  const sortedRecords = [...records].sort((a, b) => {
    const aDone = a.status === 'submitted' || a.status === 'timeout';
    const bDone = b.status === 'submitted' || b.status === 'timeout';
    if (aDone !== bDone) return aDone ? -1 : 1;
    if (b.score !== a.score) return b.score - a.score;
    return (a.durationSeconds || 0) - (b.durationSeconds || 0);
  });

  // Top-100 IDs set (from finished participants)
  const top100StudentIds = new Set(
    sortedRecords
      .filter((r) => r.status === 'submitted' || r.status === 'timeout')
      .slice(0, 100)
      .map((r) => r.student.id)
  );

  // ---------------------------------------------------------------------------
  // Sheet 1: Ümumi Nəticələr
  // ---------------------------------------------------------------------------
  const sheet1Rows = sortedRecords.map((r, idx) => {
    const st = r.student || {};
    const att = r.attempt || {};
    const maxScore = r.maxScore || 0;
    const pct = maxScore > 0 ? round1((r.score / maxScore) * 100) : 0;
    return {
      'Sıra': idx + 1,
      'UTİS Kodu': st.utis_code || '',
      'Ad': st.first_name || '',
      'Soyad': st.last_name || '',
      'Ata adı': st.father_name || '',
      'Şəhər/Rayon': st.city || '',
      'Məktəb': st.school || '',
      'Sinif': st.grade ? `${st.grade}-ci sinif` : '',
      'Telefon': st.phone || '',
      'Email': st.email || '',
      'Bal': r.score,
      'Maksimum Bal': maxScore,
      'Nəticə (%)': pct,
      'Düzgün': r.correctCount,
      'Səhv': r.wrongCount,
      'Boş': r.blankCount,
      'Başlama Vaxtı': formatBakuDate(att.started_at),
      'Bitirmə Vaxtı': formatBakuDate(att.submitted_at),
      'Müddət (dəq)': round1((r.durationSeconds || 0) / 60),
      'Status': statusToLabel(r.status),
    };
  });

  // ---------------------------------------------------------------------------
  // Sheet 2: Şəhər və Rayon Statistikası
  // ---------------------------------------------------------------------------
  const cityMap = new Map();
  for (const r of sortedRecords) {
    const city = r.student?.city || 'Digər';
    if (!cityMap.has(city)) {
      cityMap.set(city, {
        city,
        participants: [],
        finished: [],
        top100Count: 0,
      });
    }
    const entry = cityMap.get(city);
    entry.participants.push(r);
    if (r.status === 'submitted' || r.status === 'timeout') {
      entry.finished.push(r);
    }
    if (top100StudentIds.has(r.student?.id)) {
      entry.top100Count += 1;
    }
  }

  const sheet2Rows = Array.from(cityMap.values())
    .map((c) => {
      const sample = c.finished.length > 0 ? c.finished : c.participants;
      const scores = sample.map((x) => x.score);
      const pcts = sample.map((x) => (x.maxScore > 0 ? (x.score / x.maxScore) * 100 : 0));
      const avgScore = scores.length ? round1(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;
      const maxScore = scores.length ? Math.max(...scores) : 0;
      const minScore = scores.length ? Math.min(...scores) : 0;
      const avgPct = pcts.length ? round1(pcts.reduce((a, b) => a + b, 0) / pcts.length) : 0;
      return {
        'Şəhər/Rayon': c.city,
        'İştirakçı Sayı': c.participants.length,
        'Orta Bal': avgScore,
        'Maksimum Bal': maxScore,
        'Minimum Bal': minScore,
        'Orta Nəticə (%)': avgPct,
        'İlk 100-lükdə Sayı': c.top100Count,
      };
    })
    .sort((a, b) => b['Orta Bal'] - a['Orta Bal']);

  // ---------------------------------------------------------------------------
  // Sheet 3: Məktəblər üzrə Reytinq
  // ---------------------------------------------------------------------------
  const schoolMap = new Map();
  for (const r of sortedRecords) {
    const city = r.student?.city || 'Digər';
    const school = r.student?.school || 'Naməlum Məktəb';
    const key = `${city}|||${school}`;
    if (!schoolMap.has(key)) {
      schoolMap.set(key, { city, school, participants: [], finished: [] });
    }
    const entry = schoolMap.get(key);
    entry.participants.push(r);
    if (r.status === 'submitted' || r.status === 'timeout') {
      entry.finished.push(r);
    }
  }

  const sheet3Unsorted = Array.from(schoolMap.values())
    .map((s) => {
      const sample = s.finished.length > 0 ? s.finished : s.participants;
      const scores = sample.map((x) => x.score);
      const pcts = sample.map((x) => (x.maxScore > 0 ? (x.score / x.maxScore) * 100 : 0));
      return {
        city: s.city,
        school: s.school,
        count: s.participants.length,
        avgScore: scores.length ? round1(scores.reduce((a, b) => a + b, 0) / scores.length) : 0,
        maxScore: scores.length ? Math.max(...scores) : 0,
        successPct: pcts.length ? round1(pcts.reduce((a, b) => a + b, 0) / pcts.length) : 0,
      };
    })
    .sort((a, b) => b.avgScore - a.avgScore || b.maxScore - a.maxScore);

  const sheet3Rows = sheet3Unsorted.map((s, idx) => ({
    'Sıra': idx + 1,
    'Şəhər/Rayon': s.city,
    'Məktəb': s.school,
    'İştirakçı Sayı': s.count,
    'Orta Bal': s.avgScore,
    'Ən Yüksək Bal': s.maxScore,
    'Uğur Faizi (%)': s.successPct,
  }));

  // ---------------------------------------------------------------------------
  // Sheet 4: Siniflər üzrə Müqayisə (6-11)
  // ---------------------------------------------------------------------------
  const sheet4Rows = [6, 7, 8, 9, 10, 11].map((grade) => {
    const group = sortedRecords.filter((r) => Number(r.student?.grade) === grade);
    const finished = group.filter((r) => r.status === 'submitted' || r.status === 'timeout');
    const sample = finished.length > 0 ? finished : group;
    const scores = sample.map((x) => x.score);
    const corrects = sample.map((x) => x.correctCount);
    const pcts = sample.map((x) => (x.maxScore > 0 ? (x.score / x.maxScore) * 100 : 0));

    return {
      'Sinif': `${grade}-cı sinif`,
      'İştirakçı Sayı': group.length,
      'Orta Bal': scores.length ? round1(scores.reduce((a, b) => a + b, 0) / scores.length) : 0,
      'Maksimum Bal': scores.length ? Math.max(...scores) : 0,
      'Orta Düzgün Cavab': corrects.length ? round1(corrects.reduce((a, b) => a + b, 0) / corrects.length) : 0,
      'Uğur Faizi (%)': pcts.length ? round1(pcts.reduce((a, b) => a + b, 0) / pcts.length) : 0,
    };
  });

  // ---------------------------------------------------------------------------
  // Sheet 5: Sual Analizi
  // ---------------------------------------------------------------------------
  const finishedOrActive = sortedRecords.filter((r) => r.status !== 'not_started');
  const denom = finishedOrActive.length || 1;

  const sheet5Rows = questions.map((q, idx) => {
    let correctCnt = 0;
    let aCnt = 0;
    let bCnt = 0;
    let cCnt = 0;
    let dCnt = 0;

    for (const r of finishedOrActive) {
      const ans = r.answers?.[q.id] || null;
      if (ans === 'A') aCnt += 1;
      else if (ans === 'B') bCnt += 1;
      else if (ans === 'C') cCnt += 1;
      else if (ans === 'D') dCnt += 1;
      if (ans && ans === q.correct_option) correctCnt += 1;
    }

    const correctPct = finishedOrActive.length ? round1((correctCnt / denom) * 100) : 0;
    const difficultyLabel =
      correctPct > 70 ? 'Asan' : correctPct >= 40 ? 'Orta' : 'Çətin';

    return {
      'Sual №': idx + 1,
      'Mövzu': q.topic || 'Ümumi',
      'Sual Mətni': String(q.question_text || '').slice(0, 120),
      'Düzgün Cavab': q.correct_option,
      'Düzgün Yazanlar (%)': correctPct,
      'A Seçənlər (%)': finishedOrActive.length ? round1((aCnt / denom) * 100) : 0,
      'B Seçənlər (%)': finishedOrActive.length ? round1((bCnt / denom) * 100) : 0,
      'C Seçənlər (%)': finishedOrActive.length ? round1((cCnt / denom) * 100) : 0,
      'D Seçənlər (%)': finishedOrActive.length ? round1((dCnt / denom) * 100) : 0,
      'Real Çətinlik Səviyyəsi': difficultyLabel,
    };
  });

  // ---------------------------------------------------------------------------
  // Sheet 6: Şagird Cavab Matrisi
  // ---------------------------------------------------------------------------
  const sheet6Rows = sortedRecords.map((r) => {
    const st = r.student || {};
    const row = {
      'UTİS Kodu': st.utis_code || '',
      'Ad Soyad': `${st.first_name || ''} ${st.last_name || ''}`.trim(),
      'Şəhər': st.city || '',
      'Məktəb': st.school || '',
      'Sinif': st.grade || '',
      'Yekun Bal': r.score,
    };
    questions.forEach((q, idx) => {
      const chosen = r.answers?.[q.id] || null;
      if (!chosen) {
        row[`Sual ${idx + 1}`] = 'Boş';
      } else if (chosen === q.correct_option) {
        row[`Sual ${idx + 1}`] = `${chosen} ✓`;
      } else {
        row[`Sual ${idx + 1}`] = `${chosen} ✕ (Düzgün: ${q.correct_option})`;
      }
    });
    return row;
  });

  const wb = XLSX.utils.book_new();
  appendConfiguredSheet(wb, 'Ümumi Nəticələr', sheet1Rows);
  appendConfiguredSheet(wb, 'Şəhər və Rayon Statistikası', sheet2Rows);
  appendConfiguredSheet(wb, 'Məktəblər üzrə Reytinq', sheet3Rows);
  appendConfiguredSheet(wb, 'Siniflər üzrə Müqayisə', sheet4Rows);
  appendConfiguredSheet(wb, 'Sual Analizi', sheet5Rows);
  appendConfiguredSheet(wb, 'Şagird Cavab Matrisi', sheet6Rows);

  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Baku',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

  XLSX.writeFile(wb, `CodeClash_Olimpiada_Neticeler_${today}.xlsx`);
}
