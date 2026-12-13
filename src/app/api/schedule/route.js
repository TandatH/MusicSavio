import { getDb, getEffectiveDept, getScheduleEvents, getTeacherScopeId, requireApiUser, todayISO } from '../../../lib/center-service.mjs';

export async function GET(req) {
  const auth = await requireApiUser(req);
  if (auth.error) return auth.error;
  const db = getDb();
  const { searchParams } = new URL(req.url);
  const fromISO = searchParams.get('from') || todayISO();
  const toISO = searchParams.get('to') || fromISO;
  const teacherScopeId = getTeacherScopeId(auth.user);
  const teacherId = teacherScopeId !== null ? teacherScopeId : searchParams.get('teacher_id');
  const branchId = searchParams.get('branch_id');
  const forcedDept = getEffectiveDept(auth.user);
  const department = forcedDept || searchParams.get('department');

  const isTeacher = auth.user.role === 'teacher';
  const rawEvents = getScheduleEvents(fromISO, toISO, { teacherId, branchId, department });
  const events = isTeacher
    ? rawEvents.map((ev) => ({
        ...ev,
        portal_token: null,
        makeup_mode: '',
        makeup_date: '',
        makeup_deadline: '',
      }))
    : rawEvents;
  const holidays = db
    .prepare('SELECT * FROM holidays WHERE holiday_date BETWEEN ? AND ? ORDER BY holiday_date ASC')
    .all(fromISO, toISO);

  // Pending TH2 excused absences awaiting makeup — administrative scheduling (Giáo vụ / Admin only)
  let pendingMakeups = [];
  if (!isTeacher) {
    let makeupSql = `
      SELECT a.*, s.full_name as student_name, s.portal_token, e.course_name, e.department, e.subject, t.short_name as teacher_name
      FROM attendance a
      JOIN enrollments e ON e.id = a.enrollment_id
      JOIN students s ON s.id = a.student_id
      LEFT JOIN teachers t ON t.id = e.teacher_id
      WHERE a.status = 'excused' AND COALESCE(a.makeup_completed, 0) = 0 AND e.status = 'Đang học'
    `;
    const mParams = [];
    if (teacherId) {
      makeupSql += ' AND e.teacher_id = ?';
      mParams.push(Number(teacherId));
    }
    if (department) {
      makeupSql += ' AND e.department = ?';
      mParams.push(department);
    }
    makeupSql += ' ORDER BY a.session_date DESC LIMIT 30';
    pendingMakeups = db.prepare(makeupSql).all(...mParams);
  }

  return Response.json({ events, holidays, pendingMakeups, activeScope: forcedDept || 'all' });
}
