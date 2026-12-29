/**
 * Schedule & Expected End Date engine.
 * Day numbering convention in UI & DB:
 *   "2" = Thứ Hai (JS getDay() === 1)
 *   "3" = Thứ Ba  (JS getDay() === 2)
 *   "4" = Thứ Tư  (JS getDay() === 3)
 *   "5" = Thứ Năm (JS getDay() === 4)
 *   "6" = Thứ Sáu (JS getDay() === 5)
 *   "7" = Thứ Bảy (JS getDay() === 6)
 *   "CN" = Chủ Nhật (JS getDay() === 0)
 */

const VN_DAY_TO_JS = {
  'CN': 0,
  '8': 0,
  '2': 1,
  '3': 2,
  '4': 3,
  '5': 4,
  '6': 5,
  '7': 6,
};

const JS_TO_VN_DAY = ['CN', '2', '3', '4', '5', '6', '7'];

export const VN_DAY_LABELS = {
  '2': 'Thứ 2',
  '3': 'Thứ 3',
  '4': 'Thứ 4',
  '5': 'Thứ 5',
  '6': 'Thứ 6',
  '7': 'Thứ 7',
  'CN': 'Chủ nhật',
};

export function parseStudyDays(studyDaysInput) {
  if (!studyDaysInput) return [];
  const raw = Array.isArray(studyDaysInput)
    ? studyDaysInput.join(',')
    : String(studyDaysInput);
  const tokens = raw
    .toUpperCase()
    .replace(/THỨ\s*/g, '')
    .replace(/T(?=[2-7])/g, '')
    .split(/[,;\s/\-|]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const jsDays = new Set();
  for (const token of tokens) {
    if (token in VN_DAY_TO_JS) {
      jsDays.add(VN_DAY_TO_JS[token]);
    } else if (/^[2-7]{2,}$/.test(token)) {
      // Handle compact notation like "24" or "246" or "357" or "7CN"
      for (const ch of token) {
        if (ch in VN_DAY_TO_JS) jsDays.add(VN_DAY_TO_JS[ch]);
      }
    } else if (token.includes('CN')) {
      const rest = token.replace('CN', '');
      jsDays.add(0);
      for (const ch of rest) {
        if (ch in VN_DAY_TO_JS) jsDays.add(VN_DAY_TO_JS[ch]);
      }
    }
  }
  return Array.from(jsDays).sort((a, b) => a - b);
}

export function formatStudyDaysLabel(studyDaysInput) {
  const jsDays = parseStudyDays(studyDaysInput);
  if (jsDays.length === 0) return String(studyDaysInput || 'Chưa xếp lịch');
  return jsDays.map((d) => (d === 0 ? 'CN' : `T${d + 1}`)).join(' - ');
}

export function toISODate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseISODate(dateStr) {
  if (!dateStr) return null;
  const parts = String(dateStr).slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
}

export function addDays(date, days) {
  const d = new Date(date.getTime());
  d.setDate(d.getDate() + days);
  return d;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Expands an inclusive holiday date range [startDate .. endDate] into YYYY-MM-DD strings.
 * - If endDate is empty/omitted, defaults to startDate (single-day holiday).
 * - Throws an Error with a user-facing Vietnamese message if invalid or reversed.
 */
export function expandHolidayDateRange(startDate, endDate = '', { maxDays = 366 } = {}) {
  const startStr = String(startDate || '').trim().slice(0, 10);
  const endRaw = String(endDate || '').trim().slice(0, 10);
  const endStr = endRaw || startStr;

  if (!ISO_DATE_RE.test(startStr) || !ISO_DATE_RE.test(endStr)) {
    throw new Error('Ngày bắt đầu và ngày kết thúc phải đúng định dạng hợp lệ (YYYY-MM-DD)');
  }
  const startDt = parseISODate(startStr);
  const endDt = parseISODate(endStr);
  if (!startDt || !endDt || toISODate(startDt) !== startStr || toISODate(endDt) !== endStr) {
    throw new Error('Ngày nghỉ không tồn tại trên lịch');
  }
  if (endStr < startStr) {
    throw new Error('Ngày kết thúc nghỉ phải lớn hơn hoặc bằng ngày bắt đầu nghỉ');
  }

  const totalDays = Math.round((endDt.getTime() - startDt.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  if (totalDays > maxDays) {
    throw new Error(`Khoảng thời gian nghỉ tối đa ${maxDays} ngày mỗi lần thêm`);
  }

  const dates = [];
  for (let i = 0; i < totalDays; i += 1) {
    dates.push(toISODate(addDays(startDt, i)));
  }
  return dates;
}

/**
 * Groups consecutive holiday rows sharing the same name and branch_id into display ranges.
 */
export function groupHolidayRanges(holidays = []) {
  const sorted = [...(holidays || [])]
    .filter((h) => h && h.holiday_date)
    .sort((a, b) => {
      const cmp = String(a.holiday_date).localeCompare(String(b.holiday_date));
      if (cmp !== 0) return cmp;
      return Number(a.id || 0) - Number(b.id || 0);
    });

  const groups = [];
  for (const h of sorted) {
    const iso = String(h.holiday_date).slice(0, 10);
    const name = String(h.name || '').trim();
    const branchId = h.branch_id == null ? null : Number(h.branch_id);
    const prev = groups[groups.length - 1];

    if (prev && prev.name === name && prev.branch_id === branchId) {
      const prevEndDt = parseISODate(prev.end_date);
      const nextExpected = prevEndDt ? toISODate(addDays(prevEndDt, 1)) : '';
      if (iso === prev.end_date || iso === nextExpected) {
        prev.end_date = iso;
        if (h.id != null) prev.ids.push(h.id);
        prev.dates.push(iso);
        prev.days = prev.dates.length;
        continue;
      }
    }

    groups.push({
      key: `${iso}_${h.id ?? groups.length}`,
      ids: h.id != null ? [h.id] : [],
      dates: [iso],
      start_date: iso,
      end_date: iso,
      days: 1,
      name,
      branch_id: branchId,
      branch_name: h.branch_name || null,
    });
  }
  return groups;
}

/**
 * Generates session dates and computes the expected end date.
 * - Counts sessions starting from `startDate`, matching `studyDays`, skipping `holidaySet` (YYYY-MM-DD).
 * - Each excused absence (`excusedCount`) adds 1 compensatory future session date.
 * - Also respects explicit attendance dates if needed for remaining sessions.
 */
export function calculateCourseSchedule({
  startDate,
  studyDays,
  totalSessions,
  holidays = [],
  excusedCount = 0,
  attendedDates = [],
}) {
  const start = parseISODate(startDate);
  const jsDays = parseStudyDays(studyDays);
  const total = Math.max(1, Number(totalSessions) || 1);
  if (!start || jsDays.length === 0) {
    return {
      sessionDates: [],
      expectedEndDate: startDate || null,
    };
  }

  const holidaySet = new Set(holidays.map((h) => String(h).slice(0, 10)));
  const excused = Math.max(0, Number(excusedCount) || 0);
  const targetSessions = total + excused;

  const sessionDates = [];
  let cursor = new Date(start.getTime());
  let guard = 0;

  while (sessionDates.length < targetSessions && guard < 1000) {
    const iso = toISODate(cursor);
    if (jsDays.includes(cursor.getDay()) && !holidaySet.has(iso)) {
      sessionDates.push(iso);
    }
    cursor = addDays(cursor, 1);
    guard += 1;
  }

  let expectedEndDate = sessionDates.length > 0 ? sessionDates[sessionDates.length - 1] : startDate;

  // If manual makeup dates were recorded later than projected schedule, take the latest date
  if (attendedDates.length > 0) {
    const sorted = [...attendedDates].sort();
    if (sorted[sorted.length - 1] > expectedEndDate && sessionDates.length === 0) {
      expectedEndDate = sorted[sorted.length - 1];
    }
  }

  return {
    sessionDates,
    expectedEndDate,
  };
}

export function getVnDayCode(date) {
  return JS_TO_VN_DAY[date.getDay()];
}

export function daysBetweenISO(fromISO, toISO) {
  const a = parseISODate(fromISO);
  const b = parseISODate(toISO);
  if (!a || !b) return null;
  return Math.round((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24));
}

export function parseTimeRangeMinutes(timeStr) {
  const m = String(timeStr || '').match(/(\d{1,2})[h:](\d{2})\s*[-–]\s*(\d{1,2})[h:](\d{2})/i);
  if (!m) return null;
  const start = Number(m[1]) * 60 + Number(m[2]);
  const end = Number(m[3]) * 60 + Number(m[4]);
  return { start, end };
}

export function timesOverlap(t1, t2) {
  const r1 = parseTimeRangeMinutes(t1);
  const r2 = parseTimeRangeMinutes(t2);
  if (!r1 || !r2) return String(t1 || '').trim() === String(t2 || '').trim();
  return r1.start < r2.end && r2.start < r1.end;
}

export function nextStudyDateAfter(afterIsoDate, studyDays, holidays = []) {
  const base = parseISODate(afterIsoDate);
  if (!base) return '';
  const jsDays = parseStudyDays(studyDays);
  const holidaySet = new Set((holidays || []).map((h) => String(h).slice(0, 10)));
  let cursor = addDays(base, 1);
  if (jsDays.length === 0) return toISODate(cursor);
  for (let i = 0; i < 60; i += 1) {
    const iso = toISODate(cursor);
    if (jsDays.includes(cursor.getDay()) && !holidaySet.has(iso)) {
      return iso;
    }
    cursor = addDays(cursor, 1);
  }
  return toISODate(addDays(base, 1));
}

function normDateOnly(val) {
  const s = String(val || '').trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

export function dateRangesOverlap(aStart, aEnd, bStart, bEnd) {
  const s1 = normDateOnly(aStart);
  const e1 = normDateOnly(aEnd);
  const s2 = normDateOnly(bStart);
  const e2 = normDateOnly(bEnd);
  // If candidate starts strictly after existing course finishes -> consecutive/renewal, NO overlap
  if (s1 && e2 && s1 > e2) return false;
  // If candidate finishes strictly before existing course starts -> NO overlap
  if (e1 && s2 && e1 < s2) return false;
  return true;
}

export function findScheduleConflicts(existingEnrollments, candidate) {
  const candDays = parseStudyDays(candidate.study_days);
  if (candDays.length === 0) return [];
  const candStart = normDateOnly(candidate.start_date);
  const candEnd = normDateOnly(candidate.expected_end_date);
  const conflicts = [];
  for (const enr of existingEnrollments) {
    if (enr.status !== 'Đang học') continue;
    if (candidate.id && Number(enr.id) === Number(candidate.id)) continue;
    if (!dateRangesOverlap(candStart, candEnd, enr.start_date, enr.expected_end_date)) continue;
    const enrDays = parseStudyDays(enr.study_days);
    const sharedDays = candDays.filter((d) => enrDays.includes(d));
    if (sharedDays.length === 0) continue;
    if (!timesOverlap(candidate.study_time, enr.study_time)) continue;

    const sameStudent = Boolean(candidate.student_id && enr.student_id && Number(candidate.student_id) === Number(enr.student_id));
    const sameTeacher = Boolean(candidate.teacher_id && enr.teacher_id && Number(candidate.teacher_id) === Number(enr.teacher_id));
    const sameRoom = Boolean(candidate.room && enr.room && String(candidate.room).trim().toLowerCase() === String(enr.room).trim().toLowerCase());
    if (sameStudent || sameTeacher || sameRoom) {
      conflicts.push({
        enrollment_id: enr.id,
        student_id: enr.student_id,
        student_name: enr.student_name,
        course_name: enr.course_name,
        class_format: enr.class_format,
        study_time: enr.study_time,
        start_date: enr.start_date || '',
        expected_end_date: enr.expected_end_date || '',
        sameStudent,
        sameTeacher,
        sameRoom,
      });
    }
  }
  return conflicts;
}
