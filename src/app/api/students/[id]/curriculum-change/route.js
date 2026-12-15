import {
  ensureResolvedPianoCourse,
  getDb,
  getTeacherScopeId,
  logStudentHistory,
  recalculateEnrollment,
  requireApiUser,
  syncEnrollmentInvoice,
  teacherOwnsEnrollment,
  teacherTeachesStudent,
  todayISO,
} from '../../../../../lib/center-service.mjs';

export async function POST(req, { params }) {
  const auth = await requireApiUser(req, 'canTakeAttendance');
  if (auth.error) return auth.error;
  const { id } = await params;
  const studentId = Number(id);
  const db = await getDb();
  const body = await req.json();
  const curriculumNameInput = String(body.curriculum_name || '').trim();
  if (!curriculumNameInput) return Response.json({ error: 'Vui lòng nhập hoặc chọn tên giáo trình mới' }, { status: 400 });

  const enrollmentId = body.enrollment_id ? Number(body.enrollment_id) : null;
  if (auth.user.role === 'teacher') {
    const teacherScopeId = getTeacherScopeId(auth.user);
    const ok = enrollmentId
      ? await teacherOwnsEnrollment(db, teacherScopeId, enrollmentId)
      : await teacherTeachesStudent(db, teacherScopeId, studentId);
    if (!ok) {
      return Response.json({ error: 'Giáo viên chỉ được cập nhật giáo trình cho học viên mình phụ trách' }, { status: 403 });
    }
  }

  const changedDate = body.changed_date || todayISO();
  const noteInput = String(body.note || '').trim();
  const existing = enrollmentId ? await db.get('SELECT * FROM enrollments WHERE id = ?', enrollmentId) : null;

  const autoUpgrade = body.auto_upgrade_course !== false;
  const syncInvoice = body.sync_invoice !== false;

  let resolved = null;
  if (autoUpgrade) {
    resolved = await ensureResolvedPianoCourse(db, {
      curriculumName: curriculumNameInput,
      classFormat: body.class_format || existing?.class_format || '',
      sessionsCount: Number(body.total_sessions) || Number(existing?.total_sessions) || 0,
      fallbackLevel: body.level || '',
    });
  }

  const finalCurriculum = resolved?.curriculumName || curriculumNameInput;
  const finalLevel = resolved?.level || String(body.level || '').trim() || existing?.level || '';

  let updatedEnrollment = existing;
  let invoiceSync = { updated: false };

  if (existing && enrollmentId) {
    if (resolved && autoUpgrade) {
      const nextDiscount =
        body.discount_amount !== undefined
          ? Math.max(0, Number(body.discount_amount) || 0)
          : Math.max(0, Number(existing.discount_amount) || 0);
      const nextTuition =
        body.tuition_fee !== undefined && Number(body.tuition_fee) > 0
          ? Number(body.tuition_fee)
          : resolved.tuitionFee;
      const nextSessions = resolved.sessionsCount;
      const nextPerSession = Math.round(nextTuition / Math.max(1, nextSessions));
      const nextFinalFee = Math.max(0, nextTuition - nextDiscount);

      await db.run(
        `UPDATE enrollments
         SET course_id = ?, course_name = ?, subject = ?, class_format = ?, level = ?,
             curriculum_name = ?, total_sessions = ?, fee_per_session = ?,
             tuition_fee = ?, discount_amount = ?, final_fee = ?
         WHERE id = ?`,
        resolved.courseId || existing.course_id,
        resolved.courseName,
        resolved.subject || existing.subject,
        resolved.classFormat,
        finalLevel,
        finalCurriculum,
        nextSessions,
        nextPerSession,
        nextTuition,
        nextDiscount,
        nextFinalFee,
        enrollmentId
      );

      updatedEnrollment = await recalculateEnrollment(db, enrollmentId);

      if (syncInvoice && updatedEnrollment) {
        invoiceSync = await syncEnrollmentInvoice(db, updatedEnrollment, {
          reason: `Đổi giáo trình → ${finalCurriculum} (${resolved.courseName})`,
        });
      }

      const historyNote =
        noteInput ||
        `Tự động nâng khóa: ${existing.course_name} → ${resolved.courseName} (${Number(nextFinalFee).toLocaleString('vi-VN')}đ)`;

      await db.run(
        'INSERT INTO curriculum_history (student_id, enrollment_id, curriculum_name, level, changed_date, note) VALUES (?, ?, ?, ?, ?, ?)',
        studentId,
        enrollmentId,
        finalCurriculum,
        finalLevel,
        changedDate,
        historyNote
      );

      await logStudentHistory(db, {
        studentId,
        enrollmentId,
        changeType: 'Đổi giáo trình',
        title: `Nâng giáo trình ${existing.curriculum_name || '—'} → ${finalCurriculum}`,
        detail: [
          `Trình độ: ${existing.level || '—'} → ${finalLevel}`,
          `Khóa học: ${existing.course_name} → ${resolved.courseName}`,
          `Hình thức: ${resolved.classFormat} (${nextSessions} buổi)`,
          `Học phí: ${Number(existing.final_fee || 0).toLocaleString('vi-VN')}đ → ${Number(nextFinalFee).toLocaleString('vi-VN')}đ`,
          invoiceSync.updated ? `Đã đồng bộ HĐ ${invoiceSync.invoiceNo}` : '',
          noteInput ? `Ghi chú: ${noteInput}` : '',
        ]
          .filter(Boolean)
          .join(' • '),
        changedBy: auth.user.full_name,
      });
    } else {
      await db.run(
        'INSERT INTO curriculum_history (student_id, enrollment_id, curriculum_name, level, changed_date, note) VALUES (?, ?, ?, ?, ?, ?)',
        studentId,
        enrollmentId,
        finalCurriculum,
        finalLevel,
        changedDate,
        noteInput
      );
      await db.run(
        `UPDATE enrollments SET curriculum_name = ?, level = COALESCE(NULLIF(?, ''), level) WHERE id = ?`,
        finalCurriculum,
        finalLevel,
        enrollmentId
      );
      updatedEnrollment = await db.get('SELECT * FROM enrollments WHERE id = ?', enrollmentId);
    }
  } else {
    await db.run(
      'INSERT INTO curriculum_history (student_id, enrollment_id, curriculum_name, level, changed_date, note) VALUES (?, ?, ?, ?, ?, ?)',
      studentId,
      null,
      finalCurriculum,
      finalLevel,
      changedDate,
      noteInput
    );
  }

  return Response.json(
    {
      ok: true,
      enrollment: updatedEnrollment,
      resolved,
      invoiceSync,
    },
    { status: 201 }
  );
}
