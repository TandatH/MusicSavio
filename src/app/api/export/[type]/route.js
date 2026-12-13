import { getDb, requireApiUser, todayISO } from '../../../../lib/center-service.mjs';

function csvCell(val) {
  const s = val == null ? '' : String(val);
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function buildCsv(headers, rows) {
  const lines = [headers.map(csvCell).join(',')];
  for (const row of rows) lines.push(row.map(csvCell).join(','));
  return '\uFEFF' + lines.join('\r\n');
}

export async function GET(req, { params }) {
  const auth = await requireApiUser(req, 'canExport');
  if (auth.error) return auth.error;
  const { type } = await params;
  const db = getDb();
  let csv = '';
  let filename = `${type}.csv`;

  if (type === 'students') {
    const rows = db
      .prepare(
        `SELECT s.code, s.full_name, s.short_name, s.dob, s.gender, s.parent_name, s.parent_phone,
                b.name as branch_name, e.department, e.subject, e.course_name, e.level, e.curriculum_name,
                t.short_name as teacher_name, e.study_days, e.study_time, e.start_date, e.expected_end_date,
                e.used_sessions, e.remaining_sessions, e.final_fee, e.status as enroll_status
         FROM students s
         LEFT JOIN branches b ON b.id = s.branch_id
         LEFT JOIN enrollments e ON e.student_id = s.id
         LEFT JOIN teachers t ON t.id = e.teacher_id
         ORDER BY s.code ASC`
      )
      .all();
    csv = buildCsv(
      [
        'Mã HV', 'Họ và tên', 'Tên gọi', 'Ngày sinh', 'Giới tính', 'Phụ huynh', 'SĐT', 'Cơ sở',
        'Phân môn', 'Bộ môn', 'Khóa học', 'Trình độ', 'Giáo trình', 'Giáo viên', 'Ngày học', 'Giờ học',
        'Ngày bắt đầu', 'Dự kiến kết thúc', 'Đã học', 'Còn lại', 'Học phí', 'Trạng thái',
      ],
      rows.map((r) => [
        r.code, r.full_name, r.short_name, r.dob, r.gender, r.parent_name, r.parent_phone, r.branch_name,
        r.department, r.subject, r.course_name, r.level, r.curriculum_name, r.teacher_name, r.study_days, r.study_time,
        r.start_date, r.expected_end_date, r.used_sessions, r.remaining_sessions, r.final_fee, r.enroll_status,
      ])
    );
    filename = `danh-sach-hoc-vien-${todayISO()}.csv`;
  } else if (type === 'invoices') {
    const rows = db
      .prepare(
        `SELECT i.invoice_no, s.code, s.full_name, s.parent_name, s.parent_phone, i.title,
                i.total_amount, i.paid_amount, (i.total_amount - i.paid_amount) as balance, i.due_date, i.status
         FROM invoices i JOIN students s ON s.id = i.student_id ORDER BY i.id DESC`
      )
      .all();
    csv = buildCsv(
      ['Số hóa đơn', 'Mã HV', 'Học viên', 'Phụ huynh', 'SĐT', 'Nội dung', 'Tổng tiền', 'Đã thu', 'Còn nợ', 'Hạn thu', 'Trạng thái'],
      rows.map((r) => [
        r.invoice_no, r.code, r.full_name, r.parent_name, r.parent_phone, r.title,
        r.total_amount, r.paid_amount, r.balance, r.due_date, r.status,
      ])
    );
    filename = `hoc-phi-cong-no-${todayISO()}.csv`;
  } else if (type === 'curriculums') {
    const rows = db.prepare('SELECT * FROM curriculums ORDER BY department, name').all();
    csv = buildCsv(
      ['Tên giáo trình', 'Phân môn', 'Ngày nhập', 'Giá nhập', 'Giá bán', 'SL nhập', 'SL đã bán', 'Tồn kho', 'Cơ sở'],
      rows.map((r) => [r.name, r.department, r.import_date, r.cost_price, r.sell_price, r.qty_in, r.qty_sold, r.stock, r.branch_name])
    );
    filename = `ton-kho-giao-trinh-${todayISO()}.csv`;
  } else if (type === 'attendance') {
    const rows = db
      .prepare(
        `SELECT a.session_date, a.study_time, s.code, s.full_name, e.department, e.subject, e.course_name,
                t.short_name as teacher_name, a.status, a.note
         FROM attendance a
         JOIN students s ON s.id = a.student_id
         JOIN enrollments e ON e.id = a.enrollment_id
         LEFT JOIN teachers t ON t.id = a.teacher_id
         ORDER BY a.session_date DESC`
      )
      .all();
    csv = buildCsv(
      ['Ngày học', 'Giờ học', 'Mã HV', 'Học viên', 'Phân môn', 'Bộ môn', 'Khóa học', 'Giáo viên', 'Trạng thái', 'Ghi chú'],
      rows.map((r) => [r.session_date, r.study_time, r.code, r.full_name, r.department, r.subject, r.course_name, r.teacher_name, r.status, r.note])
    );
    filename = `diem-danh-${todayISO()}.csv`;
  } else {
    return Response.json({ error: 'Loại file xuất không hỗ trợ' }, { status: 404 });
  }

  return new Response(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
}
