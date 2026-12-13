import { computeTeacherPayroll, enrichCheckinsWithShiftStatus, getDb, getEffectiveDept, getSettingsMap, getTeacherScopeId, requireApiUser, todayISO } from '../../../lib/center-service.mjs';

export async function GET(req) {
  const auth = await requireApiUser(req);
  if (auth.error) return auth.error;
  const db = getDb();
  const { searchParams } = new URL(req.url);
  const month = searchParams.get('month') || todayISO().slice(0, 7);
  const forcedDept = getEffectiveDept(auth.user);
  const teacherScopeId = getTeacherScopeId(auth.user);
  const isTeacher = teacherScopeId !== null;
  const canViewPayroll =
    auth.user.role === 'admin' ||
    Boolean(auth.user.permissions?.canManageTeachers || auth.user.permissions?.canViewFinanceProfit);

  const allTeachers = computeTeacherPayroll(db, month, forcedDept);
  const scoped = isTeacher
    ? allTeachers.filter((t) => Number(t.id) === teacherScopeId)
    : allTeachers;

  const enriched = canViewPayroll
    ? scoped
    : scoped.map((t) => ({
        ...t,
        rate_amount: null,
        rate_1on1: null,
        rate_2hv: null,
        rate_group: null,
        base_pay: null,
        bonus_total: null,
        deduction_total: null,
        estimated_pay: null,
        adjustments: [],
        shifts_breakdown: [],
        per_student_breakdown: [],
        payroll_hidden: true,
      }));

  const rawCheckins = isTeacher
    ? db
        .prepare(
          `SELECT c.*, t.short_name as teacher_name, b.name as branch_name
           FROM teacher_checkins c
           JOIN teachers t ON t.id = c.teacher_id
           LEFT JOIN branches b ON b.id = c.branch_id
           WHERE c.checkin_date LIKE ? AND c.teacher_id = ?
           ORDER BY c.checkin_date DESC, c.checkin_time DESC`
        )
        .all(`${month}%`, teacherScopeId)
    : forcedDept
    ? db
        .prepare(
          `SELECT c.*, t.short_name as teacher_name, b.name as branch_name
           FROM teacher_checkins c
           JOIN teachers t ON t.id = c.teacher_id
           LEFT JOIN branches b ON b.id = c.branch_id
           WHERE c.checkin_date LIKE ? AND t.department IN (?, 'Cả hai')
           ORDER BY c.checkin_date DESC, c.checkin_time DESC`
        )
        .all(`${month}%`, forcedDept)
    : db
        .prepare(
          `SELECT c.*, t.short_name as teacher_name, b.name as branch_name
           FROM teacher_checkins c
           JOIN teachers t ON t.id = c.teacher_id
           LEFT JOIN branches b ON b.id = c.branch_id
           WHERE c.checkin_date LIKE ?
           ORDER BY c.checkin_date DESC, c.checkin_time DESC`
        )
        .all(`${month}%`);

  const checkins = enrichCheckinsWithShiftStatus(db, rawCheckins);
  const settings = getSettingsMap(db);
  return Response.json({
    teachers: enriched,
    checkins,
    month,
    canViewPayroll,
    payTeacherOnAbsentTh1: settings.pay_teacher_on_absent_th1 === '1',
  });
}

export async function POST(req) {
  const auth = await requireApiUser(req, 'canManageTeachers');
  if (auth.error) return auth.error;
  const db = getDb();
  const body = await req.json();
  const fullName = String(body.full_name || '').trim();
  if (!fullName) return Response.json({ error: 'Vui lòng nhập họ tên giáo viên' }, { status: 400 });
  const rate1on1 = Number(body.rate_amount) || 80000;
  const rate2hv = body.rate_2hv !== undefined && body.rate_2hv !== '' ? Number(body.rate_2hv) : rate1on1 + 20000;
  const rateGroup = body.rate_group !== undefined && body.rate_group !== '' ? Number(body.rate_group) : rate1on1 + 40000;
  const info = db
    .prepare(
      `INSERT INTO teachers (full_name, short_name, department, subjects, phone, email, work_days, periods_note, pay_type, rate_amount, rate_2hv, rate_group, work_history, branch_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      fullName,
      body.short_name || fullName,
      body.department || 'Âm nhạc',
      body.subjects || '',
      body.phone || '',
      body.email || '',
      body.work_days || '',
      body.periods_note || '',
      body.pay_type || 'per_session',
      rate1on1,
      rate2hv,
      rateGroup,
      body.work_history || '',
      body.branch_id ? Number(body.branch_id) : 1
    );
  return Response.json({ id: info.lastInsertRowid }, { status: 201 });
}
