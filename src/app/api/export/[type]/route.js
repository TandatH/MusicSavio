import { formatAttendanceStatusVN, getDb, getEnrichedStudentsForUser, requireApiUser, todayISO } from '../../../../lib/center-service.mjs';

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
  const db = await getDb();
  let csv = '';
  let filename = `${type}.csv`;

  if (type === 'students') {
    const students = await getEnrichedStudentsForUser(db, auth.user, { sort_by: 'code', sort_dir: 'asc' });
    csv = buildCsv(
      [
        'Mã HV', 'Tên gọi', 'Họ và tên', 'Ngày sinh', 'Năm sinh', 'Giới tính', 'Tôn giáo',
        'Phụ huynh', 'SĐT', 'Cơ sở', 'Phân môn', 'Bộ môn', 'Hình thức', 'Trình độ',
        'Giáo trình', 'Khóa học', 'Gói học', 'Giáo viên', 'Ngày học', 'Giờ học', 'Phòng học',
        'Ngày bắt đầu', 'Dự kiến kết thúc', 'Tổng buổi', 'Đã học', 'Nghỉ phép', 'Vắng KP',
        'Học bù', 'Còn lại', 'HP/Buổi', 'Mức HP', 'Giảm HP', 'Thành tiền', 'Đã thu', 'Công nợ',
        'Trạng thái HV', 'Trạng thái khóa', 'Các cuộc thi & Chứng chỉ', 'Ghi chú',
      ],
      students.map((s) => {
        const e = (s.enrollments || []).find((en) => en.status === 'Đang học') || (s.enrollments || [])[0] || null;
        return [
          s.code || '', s.short_name || '', s.full_name || '', s.dob || '', s.birth_year || '',
          s.gender || '', s.religion || 'Không', s.parent_name || '', s.parent_phone || '',
          s.branch_name || '', e?.department || s.department || 'Âm nhạc', e?.subject || '',
          e?.class_format || '', e?.level || '', e?.curriculum_name || '', e?.course_name || '',
          e ? (Number(e.package_no || 1) === 1 ? 'Gói đầu' : `Gói ${e.package_no}`) : '',
          e?.teacher_name || '', e?.study_days || '', e?.study_time || '', e?.room || '',
          e?.start_date || '', e?.expected_end_date || '', e?.total_sessions ?? '',
          e?.used_sessions ?? '', e?.excused_sessions ?? '', e?.absent_sessions ?? '',
          e?.makeup_sessions ?? '', e?.remaining_sessions ?? '', e?.fee_per_session ?? '',
          e?.tuition_fee ?? '', e?.discount_amount ?? '', e?.final_fee ?? '',
          s.total_paid ?? '', s.debt_balance ?? '', s.status || '', e?.status || '',
          s.competitions_certificates || '', s.notes || '',
        ];
      })
    );
    filename = `danh-sach-hoc-vien-${todayISO()}.csv`;
  } else if (type === 'invoices') {
    const rows = await db.all(`SELECT i.invoice_no, s.code, s.full_name, s.parent_name, s.parent_phone, i.title,
                i.total_amount, i.paid_amount, (i.total_amount - i.paid_amount) as balance, i.due_date, i.status
         FROM invoices i JOIN students s ON s.id = i.student_id ORDER BY i.id DESC`);
    csv = buildCsv(
      ['Số hóa đơn', 'Mã HV', 'Học viên', 'Phụ huynh', 'SĐT', 'Nội dung', 'Tổng tiền', 'Đã thu', 'Còn nợ', 'Hạn thu', 'Trạng thái'],
      rows.map((r) => [
        r.invoice_no, r.code, r.full_name, r.parent_name, r.parent_phone, r.title,
        r.total_amount, r.paid_amount, r.balance, r.due_date, r.status,
      ])
    );
    filename = `hoc-phi-cong-no-${todayISO()}.csv`;
  } else if (type === 'curriculums') {
    const rows = await db.all('SELECT * FROM curriculums ORDER BY department, name');
    csv = buildCsv(
      ['Tên giáo trình', 'Phân môn', 'Ngày nhập', 'Giá nhập', 'Giá bán', 'SL nhập', 'SL đã bán', 'Tồn kho', 'Cơ sở'],
      rows.map((r) => [r.name, r.department, r.import_date, r.cost_price, r.sell_price, r.qty_in, r.qty_sold, r.stock, r.branch_name])
    );
    filename = `ton-kho-giao-trinh-${todayISO()}.csv`;
  } else if (type === 'attendance') {
    const rows = await db.all(`SELECT a.session_date, a.study_time, s.code, s.full_name, e.department, e.subject, e.course_name,
                t.short_name as teacher_name, a.status, a.makeup_date, a.note
         FROM attendance a
         JOIN students s ON s.id = a.student_id
         JOIN enrollments e ON e.id = a.enrollment_id
         LEFT JOIN teachers t ON t.id = a.teacher_id
         ORDER BY a.session_date DESC`);
    csv = buildCsv(
      ['Ngày học', 'Giờ học', 'Mã HV', 'Học viên', 'Phân môn', 'Bộ môn', 'Khóa học', 'Giáo viên', 'Trạng thái', 'Ngày học bù', 'Ghi chú'],
      rows.map((r) => [r.session_date, r.study_time, r.code, r.full_name, r.department, r.subject, r.course_name, r.teacher_name, formatAttendanceStatusVN(r.status), r.makeup_date || '', r.note])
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
