import {
  calculateCourseSchedule,
  checkCandidateConflicts,
  ensureResolvedPianoCourse,
  getDb,
  isIndividualClassFormat,
  logStudentHistory,
  recalculateEnrollment,
  requireApiUser,
  syncEnrollmentInvoice,
  todayISO,
} from '../../../../lib/center-service.mjs';

export async function PUT(req, { params }) {
  const auth = await requireApiUser(req, 'canManageStudents');
  if (auth.error) return auth.error;
  const { id } = await params;
  const enrId = Number(id);
  const db = await getDb();
  const body = await req.json();
  const existing = await db.get('SELECT * FROM enrollments WHERE id = ?', enrId);
  if (!existing) return Response.json({ error: 'Không tìm thấy khóa đăng ký' }, { status: 404 });

  const nextTeacherId = body.teacher_id !== undefined ? (body.teacher_id ? Number(body.teacher_id) : null) : existing.teacher_id;
  const nextDays = body.study_days ?? existing.study_days;
  const nextTime = body.study_time ?? existing.study_time;
  const nextRoom = body.room ?? existing.room;
  const nextStatus = body.status ?? existing.status;
  const nextStart = body.start_date ?? existing.start_date;

  const incomingCurriculum = body.curriculum_name !== undefined ? String(body.curriculum_name || '').trim() : existing.curriculum_name;
  const incomingFormat = body.class_format !== undefined ? String(body.class_format || '').trim() : existing.class_format;
  const incomingSessions = body.total_sessions !== undefined ? Math.max(1, Math.round(Number(body.total_sessions) || existing.total_sessions)) : Number(existing.total_sessions || 1);
  const incomingLevel = body.level !== undefined ? String(body.level || '').trim() : existing.level;

  const isCustomSessions =
    body.is_custom_sessions !== undefined
      ? (body.is_custom_sessions ? 1 : 0)
      : Number(existing.is_custom_sessions || 0);

  const courseVarsChanged =
    incomingCurriculum !== (existing.curriculum_name || '') ||
    incomingFormat !== (existing.class_format || '') ||
    Number(incomingSessions) !== Number(existing.total_sessions);

  let resolvedPiano = null;
  if (!isCustomSessions && courseVarsChanged && incomingCurriculum && body.auto_upgrade_course !== false) {
    resolvedPiano = await ensureResolvedPianoCourse(db, {
      curriculumName: incomingCurriculum,
      classFormat: incomingFormat,
      sessionsCount: incomingSessions,
      fallbackLevel: incomingLevel,
    });
  }

  const nextClassFormat = resolvedPiano?.classFormat || incomingFormat || existing.class_format;
  const nextLevel = resolvedPiano?.level || incomingLevel || existing.level;
  const nextCurriculum = resolvedPiano?.curriculumName || incomingCurriculum;
  const nextSubject = resolvedPiano?.subject || body.subject || existing.subject;
  const nextCourseId =
    body.course_id !== undefined
      ? (body.course_id ? Number(body.course_id) : null)
      : resolvedPiano?.courseId ?? existing.course_id;
  const nextCourseName =
    body.course_name !== undefined && String(body.course_name).trim()
      ? String(body.course_name).trim()
      : resolvedPiano?.courseName || existing.course_name;
  const nextTotalSessions = isCustomSessions ? incomingSessions : (resolvedPiano?.sessionsCount || incomingSessions);

  const nextDiscount =
    body.discount_amount !== undefined
      ? Math.max(0, Math.round(Number(body.discount_amount) || 0))
      : Number(existing.discount_amount || 0);
  const nextTuitionFee =
    body.tuition_fee !== undefined && Number(body.tuition_fee) >= 0
      ? Math.round(Number(body.tuition_fee))
      : resolvedPiano
      ? resolvedPiano.tuitionFee
      : Number(existing.tuition_fee || 0);
  const nextFeePerSession =
    body.fee_per_session !== undefined && Number(body.fee_per_session) >= 0
      ? Math.round(Number(body.fee_per_session))
      : resolvedPiano
      ? resolvedPiano.feePerSession
      : Math.round(nextTuitionFee / Math.max(1, nextTotalSessions));
  const nextFinalFee = Math.max(0, nextTuitionFee - nextDiscount);

  if (nextStatus === 'Đang học') {
    const nextBranchId = body.branch_id ? Number(body.branch_id) : existing.branch_id;
    const holidays = (await db.all('SELECT holiday_date FROM holidays WHERE branch_id IS NULL OR branch_id = ?', nextBranchId)).map(
      (h) => h.holiday_date
    );
    const { expectedEndDate: nextExpectedEnd } = calculateCourseSchedule({
      startDate: nextStart,
      studyDays: nextDays,
      totalSessions: nextTotalSessions,
      holidays,
      excusedCount: Number(existing.excused_sessions || 0),
    });
    const conflicts = await checkCandidateConflicts({
      id: enrId,
      student_id: existing.student_id,
      teacher_id: nextTeacherId,
      room: nextRoom,
      study_days: nextDays,
      study_time: nextTime,
      start_date: nextStart,
      expected_end_date: nextExpectedEnd,
    });
    const studentOverlap = conflicts.find((c) => c.sameStudent);
    if (studentOverlap) {
      const endHint = studentOverlap.expected_end_date
        ? ` (dự kiến kết thúc ${studentOverlap.expected_end_date.split('-').reverse().join('/')}).`
        : '.';
      return Response.json(
        {
          error: `Học viên bị trùng lịch với khóa "${studentOverlap.course_name}" (${studentOverlap.study_time})${endHint} Vui lòng chọn ngày/giờ khác.`,
          conflicts,
        },
        { status: 409 }
      );
    }
    const hardConflict = conflicts.find(
      (c) => (c.sameTeacher || c.sameRoom) && (isIndividualClassFormat(nextClassFormat) || isIndividualClassFormat(c.class_format))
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

  await db.run(
    `UPDATE enrollments
     SET teacher_id = ?, branch_id = ?, study_days = ?, study_time = ?, room = ?,
         status = ?, subject = ?, class_format = ?, level = ?, curriculum_name = ?,
         course_id = ?, course_name = ?, is_custom_sessions = ?, total_sessions = ?,
         fee_per_session = ?, tuition_fee = ?, discount_amount = ?, final_fee = ?,
         start_date = ?
     WHERE id = ?`,
    nextTeacherId,
    body.branch_id ? Number(body.branch_id) : existing.branch_id,
    nextDays,
    nextTime,
    nextRoom,
    nextStatus,
    nextSubject,
    nextClassFormat,
    nextLevel,
    nextCurriculum,
    nextCourseId,
    nextCourseName,
    isCustomSessions,
    nextTotalSessions,
    nextFeePerSession,
    nextTuitionFee,
    nextDiscount,
    nextFinalFee,
    nextStart,
    enrId
  );

  const updated = await recalculateEnrollment(db, enrId);

  let invoiceSync = { updated: false };
  if (updated) {
    const pricingOrCourseChanged =
      nextCourseName !== existing.course_name ||
      Number(nextFinalFee) !== Number(existing.final_fee) ||
      Number(nextTotalSessions) !== Number(existing.total_sessions);

    if (pricingOrCourseChanged && body.sync_invoice !== false) {
      const reasonText =
        nextCourseName !== existing.course_name
          ? `Cập nhật khóa ${existing.course_name} → ${updated.course_name}`
          : `Cập nhật ${updated.course_name} (${updated.total_sessions}b • ${Number(nextFinalFee).toLocaleString('vi-VN')}đ)`;
      invoiceSync = await syncEnrollmentInvoice(db, updated, { reason: reasonText });
    } else {
      await db.run(
        'UPDATE invoices SET course_start_date = ?, course_end_date = ? WHERE enrollment_id = ?',
        updated.start_date,
        updated.expected_end_date,
        enrId
      );
    }
  }

  if (nextCurriculum && nextCurriculum !== (existing.curriculum_name || '')) {
    await db.run(
      'INSERT INTO curriculum_history (student_id, enrollment_id, curriculum_name, level, changed_date, note) VALUES (?, ?, ?, ?, ?, ?)',
      existing.student_id,
      enrId,
      nextCurriculum,
      nextLevel,
      todayISO(),
      body.change_reason || `Cập nhật giáo trình: ${existing.curriculum_name || '—'} → ${nextCurriculum}`
    );
  }

  const changes = [];
  if (nextCurriculum !== (existing.curriculum_name || '')) changes.push(`Giáo trình: ${existing.curriculum_name || '—'} → ${nextCurriculum}`);
  if (nextLevel !== (existing.level || '')) changes.push(`Trình độ: ${existing.level || '—'} → ${nextLevel}`);
  if (nextClassFormat !== existing.class_format) changes.push(`Hình thức: ${existing.class_format} → ${nextClassFormat}`);
  if (nextCourseName !== existing.course_name) changes.push(`Khóa học: ${existing.course_name} → ${nextCourseName}`);
  if (Number(nextTotalSessions) !== Number(existing.total_sessions)) {
    changes.push(`Số buổi: ${existing.total_sessions}b → ${nextTotalSessions}b`);
  }
  if (Number(nextFinalFee) !== Number(existing.final_fee)) {
    changes.push(`Học phí: ${Number(existing.final_fee || 0).toLocaleString('vi-VN')}đ → ${Number(nextFinalFee).toLocaleString('vi-VN')}đ`);
  }
  if (nextDays !== existing.study_days) changes.push(`Ngày học: ${existing.study_days} → ${nextDays}`);
  if (nextTime !== existing.study_time) changes.push(`Ca/Giờ: ${existing.study_time} → ${nextTime}`);
  if (nextRoom !== existing.room) changes.push(`Phòng: ${existing.room || '—'} → ${nextRoom || '—'}`);
  if (String(nextTeacherId || '') !== String(existing.teacher_id || '')) changes.push('Đổi giáo viên phụ trách');
  if (nextStatus !== existing.status) changes.push(`Trạng thái: ${existing.status} → ${nextStatus}`);
  if (body.change_reason) changes.push(`Lý do: ${body.change_reason}`);

  if (changes.length > 0) {
    await logStudentHistory(db, {
      studentId: existing.student_id,
      enrollmentId: enrId,
      changeType:
        nextCurriculum !== (existing.curriculum_name || '')
          ? 'Đổi giáo trình'
          : nextDays !== existing.study_days || nextTime !== existing.study_time
          ? 'Đổi ca/ngày'
          : 'Cập nhật khóa học',
      title: `Cập nhật ${nextCourseName}`,
      detail: changes.join(' • '),
      changedBy: auth.user.full_name,
    });
  }

  return Response.json({ enrollment: updated, resolved: resolvedPiano, invoiceSync });
}

export async function DELETE(req, { params }) {
  const auth = await requireApiUser(req, 'canManageStudents');
  if (auth.error) return auth.error;
  const { id } = await params;
  const db = await getDb();
  await db.run('DELETE FROM enrollments WHERE id = ?', Number(id));
  return Response.json({ ok: true });
}
