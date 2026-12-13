import { computeTeacherPayroll, getDb, getEffectiveDept, requireApiUser, todayISO } from '../../../../lib/center-service.mjs';

export async function GET(req) {
  const auth = await requireApiUser(req);
  if (auth.error) return auth.error;
  if (auth.user.role !== 'admin' && !auth.user.permissions?.canManageFinance && !auth.user.permissions?.canExport) {
    return Response.json({ error: 'Bạn không có quyền xem báo cáo tùy chọn' }, { status: 403 });
  }

  const db = await getDb();
  const { searchParams } = new URL(req.url);
  const from = searchParams.get('from') || `${todayISO().slice(0, 7)}-01`;
  const to = searchParams.get('to') || todayISO();
  const forcedDept = getEffectiveDept(auth.user);
  const dept = forcedDept || searchParams.get('department') || '';
  const sectionsRaw = searchParams.get('sections') || 'students,attendance,invoices';
  const sections = new Set(sectionsRaw.split(',').map((s) => s.trim()).filter(Boolean));
  const result = { from, to, department: dept || 'all' };

  if (sections.has('students')) {
    let sql = `
      SELECT s.code, s.full_name, s.parent_name, s.parent_phone, s.status as student_status,
             e.department, e.subject, e.course_name, t.short_name as teacher_name,
             e.study_days, e.study_time, e.start_date, e.expected_end_date,
             e.used_sessions, e.excused_sessions, e.remaining_sessions, e.final_fee
      FROM students s
      LEFT JOIN enrollments e ON e.student_id = s.id
      LEFT JOIN teachers t ON t.id = e.teacher_id
      WHERE 1=1
    `;
    const p = [];
    if (dept) {
      sql += ' AND e.department = ?';
      p.push(dept);
    }
    sql += ' ORDER BY s.code ASC';
    result.students = await db.all(sql, ...p);
  }

  if (sections.has('attendance')) {
    let sql = `
      SELECT a.session_date, a.status, a.makeup_mode, a.makeup_date, a.makeup_deadline, a.note,
             s.code as student_code, s.full_name as student_name, e.department, e.course_name, t.short_name as teacher_name
      FROM attendance a
      JOIN students s ON s.id = a.student_id
      JOIN enrollments e ON e.id = a.enrollment_id
      LEFT JOIN teachers t ON t.id = a.teacher_id
      WHERE a.session_date BETWEEN ? AND ?
    `;
    const p = [from, to];
    if (dept) {
      sql += ' AND e.department = ?';
      p.push(dept);
    }
    sql += ' ORDER BY a.session_date DESC';
    result.attendance = await db.all(sql, ...p);
  }

  if (sections.has('invoices')) {
    let sql = `
      SELECT i.invoice_no, i.title, i.total_amount, i.paid_amount, (i.total_amount - i.paid_amount) as balance,
             i.due_date, i.status,
             COALESCE(NULLIF(i.course_start_date, ''), e.start_date, '') as course_start_date,
             COALESCE(NULLIF(i.course_end_date, ''), e.expected_end_date, '') as course_end_date,
             s.code as student_code, s.full_name as student_name, COALESCE(e.department, s.department) as department
      FROM invoices i
      JOIN students s ON s.id = i.student_id
      LEFT JOIN enrollments e ON e.id = i.enrollment_id
      WHERE i.due_date BETWEEN ? AND ?
    `;
    const p = [from, to];
    if (dept) {
      sql += " AND COALESCE(e.department, s.department) IN (?, 'Cả hai')";
      p.push(dept);
    }
    sql += ' ORDER BY i.id DESC';
    result.invoices = await db.all(sql, ...p);
  }

  if (sections.has('payroll')) {
    result.payroll = await computeTeacherPayroll(db, to.slice(0, 7), dept || null);
  }

  if (sections.has('curriculums')) {
    result.curriculums = dept
      ? (await db.all('SELECT * FROM curriculums WHERE department = ? ORDER BY name', dept))
      : (await db.all('SELECT * FROM curriculums ORDER BY department, name'));
  }

  if (sections.has('leads')) {
    result.leads = dept
      ? (await db.all('SELECT * FROM leads WHERE department = ? ORDER BY id DESC', dept))
      : (await db.all('SELECT * FROM leads ORDER BY id DESC'));
  }

  return Response.json(result);
}
