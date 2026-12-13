import { currentYear, getDb, getEffectiveDept, nextCode, requireApiUser, todayISO } from '../../../lib/center-service.mjs';

export async function GET(req) {
  const auth = await requireApiUser(req, 'canManageFinance');
  if (auth.error) return auth.error;
  const db = getDb();
  const { searchParams } = new URL(req.url);
  const status = searchParams.get('status') || '';
  const forcedDept = getEffectiveDept(auth.user);
  let sql = `
    SELECT i.*, (i.total_amount - i.paid_amount) as balance,
           s.full_name as student_name, s.short_name as student_short_name, s.code as student_code,
           s.parent_name, s.parent_phone, s.portal_token,
           COALESCE(e.department, s.department) as department, e.subject, e.course_name,
           e.expected_end_date, e.remaining_sessions,
           COALESCE(NULLIF(i.course_start_date, ''), e.start_date, '') as course_start_date,
           COALESCE(NULLIF(i.course_end_date, ''), e.expected_end_date, '') as course_end_date
    FROM invoices i
    JOIN students s ON s.id = i.student_id
    LEFT JOIN enrollments e ON e.id = i.enrollment_id
    WHERE 1=1
  `;
  const params = [];
  if (status) {
    sql += ' AND i.status = ?';
    params.push(status);
  }
  if (forcedDept) {
    sql += " AND COALESCE(e.department, s.department) IN (?, 'Cả hai')";
    params.push(forcedDept);
  }
  sql += ' ORDER BY i.id DESC';
  const invoices = db.prepare(sql).all(...params);
  const payments = db
    .prepare(
      `SELECT p.*, i.invoice_no, s.full_name as student_name
       FROM payments p
       JOIN invoices i ON i.id = p.invoice_id
       JOIN students s ON s.id = i.student_id
       ORDER BY p.id DESC LIMIT 50`
    )
    .all();
  return Response.json({ invoices, payments });
}

export async function POST(req) {
  const auth = await requireApiUser(req, 'canManageFinance');
  if (auth.error) return auth.error;
  const db = getDb();
  const body = await req.json();
  const studentId = Number(body.student_id);
  if (!studentId || !body.title) {
    return Response.json({ error: 'Vui lòng chọn học viên và nhập nội dung hóa đơn' }, { status: 400 });
  }
  let courseStart = body.course_start_date || '';
  let courseEnd = body.course_end_date || '';
  const enrollmentId = body.enrollment_id ? Number(body.enrollment_id) : null;
  if (enrollmentId && (!courseStart || !courseEnd)) {
    const enr = db.prepare('SELECT start_date, expected_end_date FROM enrollments WHERE id = ?').get(enrollmentId);
    if (enr) {
      courseStart = courseStart || enr.start_date || '';
      courseEnd = courseEnd || enr.expected_end_date || '';
    }
  }

  const items = Array.isArray(body.items) ? body.items : [{ name: body.title, qty: 1, price: Number(body.total_amount) || 0 }];
  const totalAmount = items.reduce((sum, it) => sum + Number(it.qty || 1) * Number(it.price || 0), 0);
  const invNo = nextCode(db, 'invoices', 'invoice_no', `HP-${currentYear()}-`);
  const info = db
    .prepare(
      `INSERT INTO invoices (invoice_no, student_id, enrollment_id, title, items_json, total_amount, paid_amount, due_date, course_start_date, course_end_date, status, note)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 'Chưa thu', ?)`
    )
    .run(
      invNo,
      studentId,
      enrollmentId,
      body.title,
      JSON.stringify(items),
      totalAmount,
      body.due_date || todayISO(),
      courseStart,
      courseEnd,
      body.note || ''
    );
  return Response.json({ id: info.lastInsertRowid, invoice_no: invNo, total_amount: totalAmount }, { status: 201 });
}
