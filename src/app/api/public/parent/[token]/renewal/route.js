import { getDb, logStudentHistory, todayISO } from '../../../../../../lib/center-service.mjs';

export async function POST(req, { params }) {
  const { token } = await params;
  const cleanToken = decodeURIComponent(String(token || '')).trim();
  if (!cleanToken) {
    return Response.json({ error: 'Liên kết Cổng Phụ Huynh không hợp lệ' }, { status: 400 });
  }

  const db = await getDb();
  const student = await db.get('SELECT id, full_name, parent_name FROM students WHERE portal_token = ?', cleanToken);
  if (!student) {
    return Response.json({ error: 'Không tìm thấy hồ sơ học viên theo liên kết này' }, { status: 404 });
  }

  const body = await req.json();
  const enrId = Number(body.enrollment_id);
  const decision = String(body.decision || '').trim();
  const parentNote = String(body.note || '').trim().slice(0, 400);

  if (!enrId || !['renewed', 'declined'].includes(decision)) {
    return Response.json({ error: 'Vui lòng chọn xác nhận gia hạn hợp lệ' }, { status: 400 });
  }

  const enr = await db.get(
    'SELECT * FROM enrollments WHERE id = ? AND student_id = ?',
    enrId,
    student.id
  );
  if (!enr) {
    return Response.json({ error: 'Không tìm thấy khóa học thuộc học viên này' }, { status: 404 });
  }

  const today = todayISO();
  const formattedNote = parentNote
    ? `[PH phản hồi ${today}] ${parentNote}`
    : decision === 'renewed'
    ? `[PH phản hồi ${today}] Phụ huynh xác nhận đăng ký gia hạn thêm khóa tiếp theo`
    : `[PH phản hồi ${today}] Phụ huynh cần tư vấn thêm / tạm chưa gia hạn`;

  await db.run(
    `UPDATE enrollments
     SET renewal_status = ?,
         renewal_notified_at = CASE WHEN renewal_notified_at = '' THEN ? ELSE renewal_notified_at END,
         renewal_note = ?
     WHERE id = ?`,
    decision,
    today,
    formattedNote,
    enrId
  );

  const pkgLabel = Number(enr.package_no || 1) === 1 ? 'Gói đầu' : `Gói ${enr.package_no}`;
  await logStudentHistory(db, {
    studentId: student.id,
    enrollmentId: enrId,
    changeType: 'PH phản hồi gia hạn',
    title:
      decision === 'renewed'
        ? `Phụ huynh xác nhận ĐĂNG KÝ GIA HẠN sau ${pkgLabel} (${enr.course_name})`
        : `Phụ huynh chọn CHƯA GIA HẠN / CẦN TƯ VẤN sau ${pkgLabel} (${enr.course_name})`,
    detail: parentNote || formattedNote,
    changedBy: `${student.parent_name || 'Phụ huynh'} (Cổng PH)`,
  });

  const updated = await db.get('SELECT id, renewal_status, renewal_notified_at, renewal_note FROM enrollments WHERE id = ?', enrId);
  return Response.json({ ok: true, enrollment: updated });
}
