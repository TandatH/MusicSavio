import { checkCandidateConflicts, getDb, logStudentHistory, recalculateEnrollment, requireApiUser } from '../../../../lib/center-service.mjs';

export async function PUT(req, { params }) {
  const auth = await requireApiUser(req, 'canManageStudents');
  if (auth.error) return auth.error;
  const { id } = await params;
  const enrId = Number(id);
  const db = getDb();
  const body = await req.json();
  const existing = db.prepare('SELECT * FROM enrollments WHERE id = ?').get(enrId);
  if (!existing) return Response.json({ error: 'Không tìm thấy khóa đăng ký' }, { status: 404 });

  const nextTeacherId = body.teacher_id !== undefined ? (body.teacher_id ? Number(body.teacher_id) : null) : existing.teacher_id;
  const nextDays = body.study_days ?? existing.study_days;
  const nextTime = body.study_time ?? existing.study_time;
  const nextRoom = body.room ?? existing.room;
  const nextStatus = body.status ?? existing.status;
  const nextStart = body.start_date ?? existing.start_date;

  if (nextStatus === 'Đang học') {
    const conflicts = checkCandidateConflicts({
      id: enrId,
      student_id: existing.student_id,
      teacher_id: nextTeacherId,
      room: nextRoom,
      study_days: nextDays,
      study_time: nextTime,
    });
    const studentOverlap = conflicts.find((c) => c.sameStudent);
    if (studentOverlap) {
      return Response.json(
        {
          error: `Học viên bị trùng lịch với khóa "${studentOverlap.course_name}" (${studentOverlap.study_time}). Vui lòng chọn ngày/giờ khác.`,
          conflicts,
        },
        { status: 409 }
      );
    }
    const hardConflict = conflicts.find(
      (c) => (c.sameTeacher || c.sameRoom) && (existing.class_format === 'Cá nhân' || c.class_format === 'Cá nhân')
    );
    if (hardConflict && !body.force_conflict) {
      return Response.json(
        {
          error: `Trùng lịch dạy/phòng với ${hardConflict.student_name} (${hardConflict.course_name}, ${hardConflict.study_time}). Vui lòng đổi ca hoặc phòng học.`,
          conflicts,
        },
        { status: 409 }
      );
    }
  }

  db.prepare(
    `UPDATE enrollments SET teacher_id = ?, branch_id = ?, study_days = ?, study_time = ?, room = ?,
     status = ?, level = ?, curriculum_name = ?, total_sessions = ?, start_date = ? WHERE id = ?`
  ).run(
    nextTeacherId,
    body.branch_id ? Number(body.branch_id) : existing.branch_id,
    nextDays,
    nextTime,
    nextRoom,
    nextStatus,
    body.level ?? existing.level,
    body.curriculum_name ?? existing.curriculum_name,
    body.total_sessions ? Number(body.total_sessions) : existing.total_sessions,
    nextStart,
    enrId
  );

  const updated = recalculateEnrollment(db, enrId);

  // Sync invoice course date range if linked
  if (updated) {
    db.prepare('UPDATE invoices SET course_start_date = ?, course_end_date = ? WHERE enrollment_id = ?').run(
      updated.start_date,
      updated.expected_end_date,
      enrId
    );
  }

  const changes = [];
  if (nextDays !== existing.study_days) changes.push(`Ngày học: ${existing.study_days} → ${nextDays}`);
  if (nextTime !== existing.study_time) changes.push(`Ca/Giờ: ${existing.study_time} → ${nextTime}`);
  if (nextRoom !== existing.room) changes.push(`Phòng: ${existing.room || '—'} → ${nextRoom || '—'}`);
  if (String(nextTeacherId || '') !== String(existing.teacher_id || '')) changes.push('Đổi giáo viên phụ trách');
  if (nextStatus !== existing.status) changes.push(`Trạng thái: ${existing.status} → ${nextStatus}`);
  if (body.change_reason) changes.push(`Lý do: ${body.change_reason}`);

  if (changes.length > 0) {
    logStudentHistory(db, {
      studentId: existing.student_id,
      enrollmentId: enrId,
      changeType: nextDays !== existing.study_days || nextTime !== existing.study_time ? 'Đổi ca/ngày' : 'Cập nhật khóa học',
      title: `Cập nhật ${existing.course_name}`,
      detail: changes.join(' • '),
      changedBy: auth.user.full_name,
    });
  }

  return Response.json({ enrollment: updated });
}

export async function DELETE(req, { params }) {
  const auth = await requireApiUser(req, 'canManageStudents');
  if (auth.error) return auth.error;
  const { id } = await params;
  const db = getDb();
  db.prepare('DELETE FROM enrollments WHERE id = ?').run(Number(id));
  return Response.json({ ok: true });
}
