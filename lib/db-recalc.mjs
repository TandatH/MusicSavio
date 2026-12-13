import { calculateCourseSchedule } from './schedule.mjs';
import { asAsyncDb } from './db-adapter.mjs';

export async function recalculateEnrollment(dbHandle, enrollmentId) {
  const db = asAsyncDb(dbHandle);
  const enr = await db.get('SELECT * FROM enrollments WHERE id = ?', enrollmentId);
  if (!enr) return null;

  const holidayRows = await db.all(
    'SELECT holiday_date FROM holidays WHERE branch_id IS NULL OR branch_id = ?',
    enr.branch_id
  );
  const holidays = holidayRows.map((h) => h.holiday_date);

  const records = await db.all(
    'SELECT id, session_date, status FROM attendance WHERE enrollment_id = ? ORDER BY session_date ASC, id ASC',
    enrollmentId
  );

  let present = 0;
  let excused = 0;
  let excusedWithMakeup = 0;
  let excusedNoMakeup = 0;
  let absent = 0;
  let makeup = 0;
  const attendedDates = [];
  const excusedRecordIds = [];

  for (const r of records) {
    if (r.status === 'present') {
      present += 1;
      attendedDates.push(r.session_date);
    } else if (r.status === 'excused') {
      excused += 1;
      excusedWithMakeup += 1;
      excusedRecordIds.push(r.id);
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

  for (let idx = 0; idx < excusedRecordIds.length; idx += 1) {
    await db.run('UPDATE attendance SET makeup_completed = ? WHERE id = ?', idx < makeup ? 1 : 0, excusedRecordIds[idx]);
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

  const nextStatus =
    enr.status === 'Bảo lưu' || enr.status === 'Đã hủy'
      ? enr.status
      : remaining === 0
      ? 'Hoàn thành'
      : 'Đang học';

  await db.run(
    `UPDATE enrollments
     SET used_sessions = ?, excused_sessions = ?, absent_sessions = ?, makeup_sessions = ?,
         remaining_sessions = ?, expected_end_date = ?, status = ?
     WHERE id = ?`,
    used,
    excused,
    absent,
    makeup,
    remaining,
    expectedEndDate,
    nextStatus,
    enrollmentId
  );

  return db.get('SELECT * FROM enrollments WHERE id = ?', enrollmentId);
}

export async function recalculateAllActiveEnrollments(dbHandle) {
  const db = asAsyncDb(dbHandle);
  const rows = await db.all("SELECT id FROM enrollments WHERE status IN ('Đang học', 'Hoàn thành')");
  for (const r of rows) {
    await recalculateEnrollment(db, r.id);
  }
}
