import { calculateCourseSchedule } from './schedule.mjs';
import { asAsyncDb } from './db-adapter.mjs';

const BULK_CHUNK_SIZE = 500;

function computeEnrollmentRecalc(enr, holidays, records) {
  let present = 0;
  let excused = 0;
  let excusedWithMakeup = 0;
  let excusedNoMakeup = 0;
  let absent = 0;
  let makeup = 0;
  const attendedDates = [];
  const excusedRecords = [];

  for (const r of records) {
    if (r.status === 'present') {
      present += 1;
      attendedDates.push(r.session_date);
    } else if (r.status === 'excused') {
      excused += 1;
      excusedWithMakeup += 1;
      excusedRecords.push(r);
    } else if (r.status === 'excused_no_makeup') {
      excused += 1;
      excusedNoMakeup += 1;
      attendedDates.push(r.session_date);
    } else if (r.status === 'absent') {
      absent += 1;
      attendedDates.push(r.session_date);
    } else if (r.status === 'makeup') {
      makeup += 1;
      attendedDates.push(r.session_date);
    }
  }

  const attendanceUpdates = [];
  for (let idx = 0; idx < excusedRecords.length; idx += 1) {
    const rec = excusedRecords[idx];
    const nextMakeupCompleted = idx < makeup ? 1 : 0;
    if (Number(rec.makeup_completed ?? 0) !== nextMakeupCompleted) {
      attendanceUpdates.push({ id: Number(rec.id), makeup_completed: nextMakeupCompleted });
    }
  }

  const used = present + absent + excusedNoMakeup + makeup;
  const remaining = Math.max(0, Number(enr.total_sessions) - used);
  const uncompensatedExcused = Math.max(0, excusedWithMakeup - makeup);

  const { expectedEndDate } = calculateCourseSchedule({
    startDate: enr.start_date,
    studyDays: enr.study_days,
    totalSessions: enr.total_sessions,
    holidays,
    excusedCount: uncompensatedExcused,
    attendedDates,
  });

  const nextExpectedEndDate = expectedEndDate || enr.expected_end_date || enr.start_date || '';
  const nextStatus =
    enr.status === 'Bảo lưu' || enr.status === 'Đã hủy'
      ? enr.status
      : remaining === 0
      ? 'Hoàn thành'
      : 'Đang học';

  const enrollmentChanged =
    Number(enr.used_sessions ?? 0) !== used ||
    Number(enr.excused_sessions ?? 0) !== excused ||
    Number(enr.absent_sessions ?? 0) !== absent ||
    Number(enr.makeup_sessions ?? 0) !== makeup ||
    Number(enr.remaining_sessions ?? 0) !== remaining ||
    String(enr.expected_end_date ?? '') !== String(nextExpectedEndDate) ||
    String(enr.status ?? '') !== String(nextStatus);

  return {
    id: Number(enr.id),
    used_sessions: used,
    excused_sessions: excused,
    absent_sessions: absent,
    makeup_sessions: makeup,
    remaining_sessions: remaining,
    expected_end_date: nextExpectedEndDate,
    status: nextStatus,
    attendanceUpdates,
    enrollmentChanged,
  };
}

async function applyBulkRecalcUpdates(tx, attendanceUpdates, enrollmentUpdates) {
  if (tx.dialect === 'postgres') {
    for (let i = 0; i < attendanceUpdates.length; i += BULK_CHUNK_SIZE) {
      const chunk = attendanceUpdates.slice(i, i + BULK_CHUNK_SIZE);
      await tx.run(
        `UPDATE attendance AS a
         SET makeup_completed = v.makeup_completed
         FROM UNNEST(?::bigint[], ?::integer[]) AS v(id, makeup_completed)
         WHERE a.id = v.id`,
        chunk.map((u) => u.id),
        chunk.map((u) => u.makeup_completed)
      );
    }

    for (let i = 0; i < enrollmentUpdates.length; i += BULK_CHUNK_SIZE) {
      const chunk = enrollmentUpdates.slice(i, i + BULK_CHUNK_SIZE);
      await tx.run(
        `UPDATE enrollments AS e
         SET used_sessions = v.used_sessions,
             excused_sessions = v.excused_sessions,
             absent_sessions = v.absent_sessions,
             makeup_sessions = v.makeup_sessions,
             remaining_sessions = v.remaining_sessions,
             expected_end_date = v.expected_end_date,
             status = v.status
         FROM UNNEST(
           ?::bigint[],
           ?::integer[],
           ?::integer[],
           ?::integer[],
           ?::integer[],
           ?::integer[],
           ?::text[],
           ?::text[]
         ) AS v(id, used_sessions, excused_sessions, absent_sessions, makeup_sessions, remaining_sessions, expected_end_date, status)
         WHERE e.id = v.id`,
        chunk.map((u) => u.id),
        chunk.map((u) => u.used_sessions),
        chunk.map((u) => u.excused_sessions),
        chunk.map((u) => u.absent_sessions),
        chunk.map((u) => u.makeup_sessions),
        chunk.map((u) => u.remaining_sessions),
        chunk.map((u) => u.expected_end_date),
        chunk.map((u) => u.status)
      );
    }
    return;
  }

  for (const u of attendanceUpdates) {
    await tx.run('UPDATE attendance SET makeup_completed = ? WHERE id = ?', u.makeup_completed, u.id);
  }
  for (const u of enrollmentUpdates) {
    await tx.run(
      `UPDATE enrollments
       SET used_sessions = ?, excused_sessions = ?, absent_sessions = ?, makeup_sessions = ?,
           remaining_sessions = ?, expected_end_date = ?, status = ?
       WHERE id = ?`,
      u.used_sessions,
      u.excused_sessions,
      u.absent_sessions,
      u.makeup_sessions,
      u.remaining_sessions,
      u.expected_end_date,
      u.status,
      u.id
    );
  }
}

export async function recalculateEnrollment(dbHandle, enrollmentId) {
  const db = asAsyncDb(dbHandle);
  return db.transaction(async (tx) => {
    const enr = await tx.get('SELECT * FROM enrollments WHERE id = ?', enrollmentId);
    if (!enr) return null;

    const holidayRows = await tx.all(
      'SELECT holiday_date FROM holidays WHERE branch_id IS NULL OR branch_id = ?',
      enr.branch_id
    );
    const holidays = holidayRows.map((h) => h.holiday_date);

    const records = await tx.all(
      'SELECT id, session_date, status, makeup_completed FROM attendance WHERE enrollment_id = ? ORDER BY session_date ASC, id ASC',
      enrollmentId
    );

    const plan = computeEnrollmentRecalc(enr, holidays, records);
    await applyBulkRecalcUpdates(tx, plan.attendanceUpdates, plan.enrollmentChanged ? [plan] : []);

    return tx.get('SELECT * FROM enrollments WHERE id = ?', enrollmentId);
  });
}

export async function recalculateAllActiveEnrollments(dbHandle) {
  const db = asAsyncDb(dbHandle);
  return db.transaction(async (tx) => {
    const enrollments = await tx.all(
      "SELECT * FROM enrollments WHERE status IN ('Đang học', 'Hoàn thành')"
    );
    if (enrollments.length === 0) {
      return { total: 0, updated: 0 };
    }

    const allHolidays = await tx.all('SELECT holiday_date, branch_id FROM holidays');
    const globalHolidays = [];
    const branchHolidays = new Map();
    for (const h of allHolidays) {
      if (h.branch_id == null) {
        globalHolidays.push(h.holiday_date);
      } else {
        const key = Number(h.branch_id);
        if (!branchHolidays.has(key)) branchHolidays.set(key, []);
        branchHolidays.get(key).push(h.holiday_date);
      }
    }

    const allAttendance = await tx.all(
      `SELECT a.id, a.enrollment_id, a.session_date, a.status, a.makeup_completed
       FROM attendance a
       JOIN enrollments e ON e.id = a.enrollment_id
       WHERE e.status IN ('Đang học', 'Hoàn thành')
       ORDER BY a.enrollment_id ASC, a.session_date ASC, a.id ASC`
    );
    const attendanceByEnrollment = new Map();
    for (const r of allAttendance) {
      const key = Number(r.enrollment_id);
      if (!attendanceByEnrollment.has(key)) attendanceByEnrollment.set(key, []);
      attendanceByEnrollment.get(key).push(r);
    }

    const holidaysCache = new Map();
    const getHolidaysForBranch = (branchId) => {
      if (branchId == null) return globalHolidays;
      const key = Number(branchId);
      if (!holidaysCache.has(key)) {
        const extra = branchHolidays.get(key);
        holidaysCache.set(key, extra ? [...globalHolidays, ...extra] : globalHolidays);
      }
      return holidaysCache.get(key);
    };

    const attendanceUpdates = [];
    const enrollmentUpdates = [];

    for (const enr of enrollments) {
      const holidays = getHolidaysForBranch(enr.branch_id);
      const records = attendanceByEnrollment.get(Number(enr.id)) || [];
      const plan = computeEnrollmentRecalc(enr, holidays, records);
      if (plan.attendanceUpdates.length > 0) {
        attendanceUpdates.push(...plan.attendanceUpdates);
      }
      if (plan.enrollmentChanged) {
        enrollmentUpdates.push(plan);
      }
    }

    await applyBulkRecalcUpdates(tx, attendanceUpdates, enrollmentUpdates);
    return { total: enrollments.length, updated: enrollmentUpdates.length };
  });
}
