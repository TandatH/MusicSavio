import { calculateCourseSchedule, checkCandidateConflicts, currentYear, ensureResolvedPianoCourse, getDb, getEffectiveDept, getTeacherScopeId, isIndividualClassFormat, logStudentHistory, nextCode, nextStudentPackageNo, requireApiUser, todayISO } from '../../../lib/center-service.mjs';

export async function GET(req) {
  const auth = await requireApiUser(req);
  if (auth.error) return auth.error;
  const db = await getDb();
  const { searchParams } = new URL(req.url);
  const studentId = searchParams.get('student_id');
  const status = searchParams.get('status');
  const forcedDept = getEffectiveDept(auth.user);
  let sql = `
    SELECT e.*, s.full_name as student_name, s.short_name as student_short_name, s.parent_phone,
           t.short_name as teacher_name, b.name as branch_name
    FROM enrollments e
    JOIN students s ON s.id = e.student_id
    LEFT JOIN teachers t ON t.id = e.teacher_id
    LEFT JOIN branches b ON b.id = e.branch_id
    WHERE 1=1
  `;
  const params = [];
  const teacherScopeId = getTeacherScopeId(auth.user);
  if (teacherScopeId !== null) {
    sql += ' AND e.teacher_id = ?';
    params.push(teacherScopeId);
  }
  if (forcedDept) {
    sql += ' AND e.department = ?';
    params.push(forcedDept);
  }
  if (studentId) {
    sql += ' AND e.student_id = ?';
    params.push(Number(studentId));
  }
  if (status) {
    sql += ' AND e.status = ?';
    params.push(status);
  }
  sql += ' ORDER BY e.id DESC';
  const rows = await db.all(sql, ...params);
  const enrollments =
    auth.user.role === 'teacher'
      ? rows.map((e) => ({
          ...e,
          parent_phone: null,
          fee_per_session: null,
          tuition_fee: null,
          discount_amount: null,
          final_fee: null,
        }))
      : rows;
  return Response.json({ enrollments });
}

export async function POST(req) {
  const auth = await requireApiUser(req, 'canManageStudents');
  if (auth.error) return auth.error;
  const db = await getDb();
  const body = await req.json();
  const studentId = Number(body.student_id);
  if (!studentId) return Response.json({ error: 'Vui lòng chọn học viên' }, { status: 400 });
  const studentExists = await db.get('SELECT id FROM students WHERE id = ?', studentId);
  if (!studentExists) return Response.json({ error: 'Không tìm thấy hồ sơ học viên' }, { status: 404 });

  const rawCurriculum = String(body.curriculum_name || '').trim();
  const isCustom = body.is_custom_sessions ? 1 : 0;
  const resolvedPiano =
    !isCustom && rawCurriculum && body.auto_resolve_course !== false
      ? await ensureResolvedPianoCourse(db, {
          curriculumName: rawCurriculum,
          classFormat: body.class_format || '',
          sessionsCount: Number(body.total_sessions) || 0,
          fallbackLevel: body.level || '',
        })
      : null;

  const effectiveCourseId = body.course_id ? Number(body.course_id) : resolvedPiano?.courseId || null;
  const course = effectiveCourseId ? await db.get('SELECT * FROM courses WHERE id = ?', effectiveCourseId) : null;
  const totalSessions = Math.max(
    1,
    Math.round(Number(body.total_sessions) || resolvedPiano?.sessionsCount || (course ? course.sessions_count : 12))
  );

  const hasExplicitFeePerSession =
    body.fee_per_session !== undefined && body.fee_per_session !== null && body.fee_per_session !== '';
  const hasExplicitTuitionFee =
    body.tuition_fee !== undefined && body.tuition_fee !== null && body.tuition_fee !== '';

  let feePerSession = hasExplicitFeePerSession ? Math.max(0, Math.round(Number(body.fee_per_session) || 0)) : 0;
  let tuitionFee = hasExplicitTuitionFee ? Math.max(0, Math.round(Number(body.tuition_fee) || 0)) : 0;

  if (isCustom) {
    if (!hasExplicitFeePerSession && !hasExplicitTuitionFee && course) {
      feePerSession = Math.round(course.price / Math.max(1, course.sessions_count));
      tuitionFee = feePerSession * totalSessions;
    } else if (hasExplicitFeePerSession && !hasExplicitTuitionFee) {
      tuitionFee = feePerSession * totalSessions;
    } else if (!hasExplicitFeePerSession && hasExplicitTuitionFee) {
      feePerSession = Math.round(tuitionFee / Math.max(1, totalSessions));
    } else if (hasExplicitFeePerSession && hasExplicitTuitionFee) {
      // Preserve explicit tuition_fee (already feePerSession * totalSessions when auto-calculated in UI)
      tuitionFee = Math.max(0, Math.round(Number(body.tuition_fee) || 0));
    } else {
      tuitionFee = feePerSession * totalSessions;
    }
  } else if (resolvedPiano && !tuitionFee) {
    tuitionFee = resolvedPiano.tuitionFee;
    feePerSession = resolvedPiano.feePerSession;
  } else if (course && !tuitionFee) {
    tuitionFee = course.price;
    feePerSession = Math.round(course.price / Math.max(1, course.sessions_count));
  } else if (tuitionFee && !feePerSession) {
    feePerSession = Math.round(tuitionFee / totalSessions);
  }

  const discount = Math.max(0, Number(body.discount_amount) || 0);
  const finalFee = Math.max(0, tuitionFee - discount);
  const startDate = body.start_date || todayISO();
  const studyDays = body.study_days || '2,4';
  const studyTime = body.study_time || '17:00-18:00';
  const room = body.room || '';
  const teacherId = body.teacher_id ? Number(body.teacher_id) : null;
  if (teacherId && !(await db.get('SELECT id FROM teachers WHERE id = ?', teacherId))) {
    return Response.json({ error: 'Không tìm thấy giáo viên đã chọn' }, { status: 400 });
  }
  const classFormat = resolvedPiano?.classFormat || body.class_format || (course ? course.class_format : "Cá nhân 30'");
  const branchId = body.branch_id ? Number(body.branch_id) : 1;

  const holidays = (await db.all('SELECT holiday_date FROM holidays WHERE branch_id IS NULL OR branch_id = ?', branchId)).map(
    (h) => h.holiday_date
  );
  const { expectedEndDate } = calculateCourseSchedule({
    startDate,
    studyDays,
    totalSessions,
    holidays,
    excusedCount: 0,
  });

  const conflicts = await checkCandidateConflicts({
    student_id: studentId,
    teacher_id: teacherId,
    room,
    study_days: studyDays,
    study_time: studyTime,
    start_date: startDate,
    expected_end_date: expectedEndDate,
  });
  const studentOverlap = conflicts.find((c) => c.sameStudent);
  if (studentOverlap) {
    const endHint = studentOverlap.expected_end_date
      ? ` (dự kiến kết thúc ${studentOverlap.expected_end_date.split('-').reverse().join('/')}). Nếu gia hạn nối tiếp, hãy chọn ngày bắt đầu sau ngày kết thúc khóa trước.`
      : '. Vui lòng chọn ngày/giờ khác.';
    return Response.json(
      {
        error: `Học viên bị trùng lịch với khóa "${studentOverlap.course_name}" (${studentOverlap.study_time})${endHint}`,
        conflicts,
      },
      { status: 409 }
    );
  }
  const hardConflict = conflicts.find(
    (c) => (c.sameTeacher || c.sameRoom) && (isIndividualClassFormat(classFormat) || isIndividualClassFormat(c.class_format))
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

  const resolvedSubject = resolvedPiano?.subject || body.subject || (course ? course.subject : 'Piano');
  const resolvedLevel = resolvedPiano?.level || body.level || (course ? course.level : '');
  const courseName =
    body.course_name ||
    resolvedPiano?.courseName ||
    (course ? course.name : `${resolvedSubject} (${totalSessions} buổi)`);
  const curriculumName = resolvedPiano?.curriculumName || rawCurriculum;

  const joinedExistingGroup = body.joined_existing_group ? 1 : 0;
  const groupRefStartDate = joinedExistingGroup ? String(body.group_ref_start_date || '').slice(0, 10) : '';
  const renewFromEnrollmentId = body.renew_from_enrollment_id ? Number(body.renew_from_enrollment_id) : null;

  const { enrollmentId, packageNo } = await db.transaction(async (tx) => {
    const pkgNo = await nextStudentPackageNo(tx, studentId);
    const info = await tx.run(
      `INSERT INTO enrollments (
        student_id, course_id, teacher_id, branch_id, department, subject, class_format, level,
        curriculum_name, course_name, is_custom_sessions, total_sessions, remaining_sessions,
        fee_per_session, tuition_fee, discount_amount, final_fee, study_days, study_time, room,
        start_date, expected_end_date, package_no, joined_existing_group, group_ref_start_date
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      studentId,
      course ? course.id : null,
      teacherId,
      branchId,
      body.department || (course ? course.department : 'Âm nhạc'),
      resolvedSubject,
      classFormat,
      resolvedLevel,
      curriculumName,
      courseName,
      isCustom,
      totalSessions,
      totalSessions,
      feePerSession,
      tuitionFee,
      discount,
      finalFee,
      studyDays,
      studyTime,
      room,
      startDate,
      expectedEndDate,
      pkgNo,
      joinedExistingGroup,
      groupRefStartDate
    );

    const newEnrId = Number(info.lastInsertRowid);
    if (renewFromEnrollmentId) {
      await tx.run(
        `UPDATE enrollments
         SET renewal_status = 'renewed',
             renewal_note = CASE WHEN renewal_note = '' THEN ? ELSE renewal_note END
         WHERE id = ? AND student_id = ?`,
        `Đã tạo gói gia hạn mới: ${courseName} (${totalSessions} buổi)`,
        renewFromEnrollmentId,
        studentId
      );
    }

    const pkgTag = pkgNo === 1 ? 'Gói đầu' : `Gói ${pkgNo}`;
    const groupNote = joinedExistingGroup
      ? ` • Ghép xen nhóm đang học${groupRefStartDate ? ` (nhóm mở ${groupRefStartDate})` : ''} — tính đủ ${totalSessions} buổi riêng từ ngày vào`
      : '';
    await logStudentHistory(tx, {
      studentId,
      enrollmentId: newEnrId,
      changeType: 'Đăng ký khóa',
      title: `Đăng ký ${pkgTag}: ${courseName}`,
      detail: `Từ ${startDate} đến ${expectedEndDate} • Lịch ${studyDays} (${body.study_time || '17:00-18:00'}) • ${totalSessions} buổi${groupNote}`,
      changedBy: auth.user.full_name,
    });
    if (curriculumName) {
      await tx.run(
        'INSERT INTO curriculum_history (student_id, enrollment_id, curriculum_name, level, changed_date, note) VALUES (?, ?, ?, ?, ?, ?)',
        studentId,
        newEnrId,
        curriculumName,
        resolvedLevel,
        startDate,
        'Đăng ký khóa học'
      );
    }

    if (body.create_invoice !== false && finalFee > 0) {
      const invNo = await nextCode(tx, 'invoices', 'invoice_no', `HP-${currentYear()}-`);
      await tx.run(
        `INSERT INTO invoices (invoice_no, student_id, enrollment_id, title, items_json, total_amount, paid_amount, due_date, course_start_date, course_end_date, status, note)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 'Chưa thu', ?)`,
        invNo,
        studentId,
        newEnrId,
        `Học phí ${courseName}`,
        JSON.stringify([{ name: courseName, qty: 1, price: finalFee }]),
        finalFee,
        startDate,
        startDate,
        expectedEndDate,
        discount > 0 ? `Đã giảm học phí ${discount.toLocaleString('vi-VN')}đ` : ''
      );
    }
    return { enrollmentId: newEnrId, packageNo: pkgNo };
  });

  return Response.json(
    {
      id: enrollmentId,
      package_no: packageNo,
      joined_existing_group: Boolean(joinedExistingGroup),
      group_ref_start_date: groupRefStartDate,
      expected_end_date: expectedEndDate,
      final_fee: finalFee,
    },
    { status: 201 }
  );
}
