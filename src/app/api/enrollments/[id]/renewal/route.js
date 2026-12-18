import { getDb, logStudentHistory, requireApiUser, todayISO } from '../../../../../lib/center-service.mjs';

const VALID_STATUSES = new Set(['', 'notified', 'renewed', 'declined']);

const STATUS_LABELS = {
  '': 'Chưa báo PH',
  notified: 'Đã báo khóa học gói đầu — Chờ PH phản hồi',
  renewed: 'Phụ huynh đồng ý đăng ký gia hạn tiếp',
  declined: 'Phụ huynh tạm ngưng / không gia hạn',
};

export async function PATCH(req, { params }) {
  const auth = await requireApiUser(req);
  if (auth.error) return auth.error;
  const perms = auth.user.permissions || {};
  if (auth.user.role !== 'admin' && !perms.canManageStudents && !perms.canManageFinance) {
    return Response.json({ error: 'Bạn không có quyền cập nhật thông báo gia hạn khóa học' }, { status: 403 });
  }

  const { id } = await params;
  const enrId = Number(id);
  const db = await getDb();
  const existing = await db.get('SELECT * FROM enrollments WHERE id = ?', enrId);
  if (!existing) {
    return Response.json({ error: 'Không tìm thấy khóa học' }, { status: 404 });
  }

  const body = await req.json();
  const nextStatus = body.renewal_status !== undefined ? String(body.renewal_status || '').trim() : (existing.renewal_status || '');
  if (!VALID_STATUSES.has(nextStatus)) {
    return Response.json({ error: 'Trạng thái gia hạn không hợp lệ' }, { status: 400 });
  }

  const nextNote = body.renewal_note !== undefined ? String(body.renewal_note || '').trim() : (existing.renewal_note || '');
  let nextNotifiedAt = existing.renewal_notified_at || '';
  if (body.renewal_notified_at !== undefined) {
    nextNotifiedAt = String(body.renewal_notified_at || '').slice(0, 10);
  } else if (nextStatus === 'notified' && !nextNotifiedAt) {
    nextNotifiedAt = todayISO();
  }

  await db.run(
    `UPDATE enrollments
     SET renewal_status = ?, renewal_notified_at = ?, renewal_note = ?
     WHERE id = ?`,
    nextStatus,
    nextNotifiedAt,
    nextNote,
    enrId
  );

  const pkgLabel = Number(existing.package_no || 1) === 1 ? 'Gói đầu' : `Gói ${existing.package_no}`;
  await logStudentHistory(db, {
    studentId: existing.student_id,
    enrollmentId: enrId,
    changeType: 'Báo gói đầu / Gia hạn',
    title: `${pkgLabel} (${existing.course_name}): ${STATUS_LABELS[nextStatus]}`,
    detail: [
      nextNotifiedAt ? `Ngày báo PH: ${nextNotifiedAt}` : '',
      nextNote || '',
    ].filter(Boolean).join(' • '),
    changedBy: auth.user.full_name,
  });

  const updated = await db.get('SELECT * FROM enrollments WHERE id = ?', enrId);
  return Response.json({ enrollment: updated });
}
