import {
  calculateCourseSchedule,
  checkCandidateConflicts,
  currentYear,
  ensureResolvedPianoCourse,
  generatePortalToken,
  getDb,
  getEffectiveDept,
  getEnrichedStudentsForUser,
  isIndividualClassFormat,
  logStudentHistory,
  nextCode,
  requireApiUser,
  todayISO,
} from '../../../lib/center-service.mjs';

export async function GET(req) {
  const auth = await requireApiUser(req);
  if (auth.error) return auth.error;
  const db = await getDb();
  const { searchParams } = new URL(req.url);
  const forcedDept = getEffectiveDept(auth.user);

  const enriched = await getEnrichedStudentsForUser(db, auth.user, {
    q: searchParams.get('q') || '',
    department: searchParams.get('department') || '',
    branch_id: searchParams.get('branch_id') || '',
    teacher_id: searchParams.get('teacher_id') || '',
    status: searchParams.get('status') || '',
    birth_year: searchParams.get('birth_year') || '',
    subject: searchParams.get('subject') || '',
    class_format: searchParams.get('class_format') || '',
    level: searchParams.get('level') || '',
    curriculum: searchParams.get('curriculum') || '',
    religion: searchParams.get('religion') || '',
    gender: searchParams.get('gender') || '',
    teacher: searchParams.get('teacher') || '',
    study_days: searchParams.get('study_days') || '',
    has_discount: searchParams.get('has_discount') || '',
    remaining_filter: searchParams.get('remaining_filter') || '',
    sort_by: searchParams.get('sort_by') || 'id',
    sort_dir: searchParams.get('sort_dir') || 'desc',
  });

  return Response.json({ students: enriched, activeScope: forcedDept || 'all' });
}

export async function POST(req) {
  const auth = await requireApiUser(req, 'canManageStudents');
  if (auth.error) return auth.error;
  const db = await getDb();
  const body = await req.json();
  const fullName = String(body.full_name || '').trim();
  if (!fullName) return Response.json({ error: 'Vui lòng nhập họ và tên học viên' }, { status: 400 });

  const forcedDept = getEffectiveDept(auth.user);
  const dept = forcedDept || body.department || 'Âm nhạc';
  const shortName = String(body.short_name || '').trim() || fullName.split(/\s+/).pop();
  const code = String(body.code || '').trim() || (await nextCode(db, 'students', 'code', 'HV'));
  if (await db.get('SELECT id FROM students WHERE code = ?', code)) {
    return Response.json({ error: `Mã học viên "${code}" đã tồn tại. Vui lòng để trống để hệ thống tự cấp mã mới.` }, { status: 409 });
  }
  const dob = body.dob || '';
  const birthYear = body.birth_year ? Number(body.birth_year) : dob ? Number(dob.slice(0, 4)) : null;
  const branchId = body.branch_id ? Number(body.branch_id) : 1;
  const portalToken = generatePortalToken('ph');

  const enr = body.initial_enrollment && typeof body.initial_enrollment === 'object' ? body.initial_enrollment : null;
  let enrPlan = null;
  if (enr) {
    const rawCurriculum = String(enr.curriculum_name || '').trim();
    const resolvedPiano =
      rawCurriculum && enr.auto_resolve_course !== false
        ? await ensureResolvedPianoCourse(db, {
            curriculumName: rawCurriculum,
            classFormat: enr.class_format || '',
            sessionsCount: Number(enr.total_sessions) || 0,
            fallbackLevel: enr.level || '',
          })
        : null;

    const effectiveCourseId = enr.course_id ? Number(enr.course_id) : resolvedPiano?.courseId || null;
    const course = effectiveCourseId ? await db.get('SELECT * FROM courses WHERE id = ?', effectiveCourseId) : null;
    const totalSessions = Math.max(
      1,
      Number(enr.total_sessions) || resolvedPiano?.sessionsCount || (course ? course.sessions_count : 12)
    );
    let feePerSession = Number(enr.fee_per_session) || 0;
    let tuitionFee = Number(enr.tuition_fee) || 0;
    if (!tuitionFee && resolvedPiano) {
      tuitionFee = resolvedPiano.tuitionFee;
      feePerSession = resolvedPiano.feePerSession;
    } else if (!tuitionFee && feePerSession > 0) {
      tuitionFee = feePerSession * totalSessions;
    } else if (!tuitionFee && course) {
      tuitionFee = course.price;
      feePerSession = Math.round(course.price / Math.max(1, course.sessions_count));
    } else if (tuitionFee && !feePerSession) {
      feePerSession = Math.round(tuitionFee / totalSessions);
    }
    const discount = Math.max(0, Number(enr.discount_amount) || 0);
    const finalFee = Math.max(0, tuitionFee - discount);
    const startDate = enr.start_date || todayISO();
    const studyDays = enr.study_days || '2,4';
    const studyTime = enr.study_time || '17:00-17:45';
    const room = String(enr.room || '').trim();
    const teacherId = enr.teacher_id ? Number(enr.teacher_id) : null;
    const classFormat = resolvedPiano?.classFormat || enr.class_format || (course ? course.class_format : "Cá nhân 30'");
    const subject = resolvedPiano?.subject || enr.subject || (course ? course.subject : 'Piano');
    const level = resolvedPiano?.level || enr.level || (course ? course.level : '');
    const courseName =
      String(enr.course_name || '').trim() ||
      resolvedPiano?.courseName ||
      (course ? course.name : `${subject} ${classFormat} ${totalSessions}b`);
    const curriculumName = resolvedPiano?.curriculumName || rawCurriculum;
    const curriculumChangedDate = enr.curriculum_changed_date || startDate;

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
      teacher_id: teacherId,
      room,
      study_days: studyDays,
      study_time: studyTime,
      start_date: startDate,
      expected_end_date: expectedEndDate,
    });
    const hardConflict = conflicts.find(
      (c) => (c.sameTeacher || c.sameRoom) && (isIndividualClassFormat(classFormat) || isIndividualClassFormat(c.class_format))
    );
    if (hardConflict && !enr.force_conflict) {
      return Response.json(
        {
          error: `Trùng lịch dạy/phòng với ${hardConflict.student_name} (${hardConflict.course_name}, ${hardConflict.study_time}). Vui lòng đổi ca hoặc phòng học.`,
          conflicts,
        },
        { status: 409 }
      );
    }

    const joinedExistingGroup = enr.joined_existing_group ? 1 : 0;
    const groupRefStartDate = joinedExistingGroup ? String(enr.group_ref_start_date || '').slice(0, 10) : '';
    const isCustomSessions = enr.is_custom_sessions ? 1 : 0;

    enrPlan = {
      courseId: course ? course.id : null,
      teacherId,
      department: enr.department || (course ? course.department : dept) || 'Âm nhạc',
      subject,
      classFormat,
      level,
      curriculumName,
      curriculumChangedDate,
      courseName,
      isCustomSessions,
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
      joinedExistingGroup,
      groupRefStartDate,
      createInvoice: enr.create_invoice !== false,
    };
  }

  const { studentId, enrollmentId } = await db.transaction(async (tx) => {
    const info = await tx.run(
      `INSERT INTO students (code, short_name, full_name, dob, birth_year, gender, religion, parent_name, parent_phone, department, branch_id, portal_token, notes, competitions_certificates, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      code,
      shortName,
      fullName,
      dob,
      birthYear,
      body.gender || 'Nữ',
      body.religion || '',
      body.parent_name || '',
      body.parent_phone || '',
      dept,
      branchId,
      portalToken,
      body.notes || '',
      String(body.competitions_certificates || '').trim(),
      body.status || 'Đang học'
    );

    const newStudentId = Number(info.lastInsertRowid);
    let newEnrollmentId = null;

    if (enrPlan) {
      const enrInfo = await tx.run(
        `INSERT INTO enrollments (
          student_id, course_id, teacher_id, branch_id, department, subject, class_format, level,
          curriculum_name, course_name, is_custom_sessions, total_sessions, remaining_sessions,
          fee_per_session, tuition_fee, discount_amount, final_fee, study_days, study_time, room,
          start_date, expected_end_date, package_no, joined_existing_group, group_ref_start_date
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        newStudentId,
        enrPlan.courseId,
        enrPlan.teacherId,
        branchId,
        enrPlan.department,
        enrPlan.subject,
        enrPlan.classFormat,
        enrPlan.level,
        enrPlan.curriculumName,
        enrPlan.courseName,
        enrPlan.isCustomSessions,
        enrPlan.totalSessions,
        enrPlan.totalSessions,
        enrPlan.feePerSession,
        enrPlan.tuitionFee,
        enrPlan.discount,
        enrPlan.finalFee,
        enrPlan.studyDays,
        enrPlan.studyTime,
        enrPlan.room,
        enrPlan.startDate,
        enrPlan.expectedEndDate,
        enrPlan.joinedExistingGroup,
        enrPlan.groupRefStartDate
      );
      newEnrollmentId = Number(enrInfo.lastInsertRowid);

      const groupNote = enrPlan.joinedExistingGroup
        ? ` • Ghép xen nhóm đang học${enrPlan.groupRefStartDate ? ` (nhóm mở ${enrPlan.groupRefStartDate})` : ''} — tính đủ ${enrPlan.totalSessions} buổi riêng từ ngày vào`
        : '';

      await logStudentHistory(tx, {
        studentId: newStudentId,
        enrollmentId: newEnrollmentId,
        changeType: 'Đăng ký khóa',
        title: `Đăng ký Gói đầu: ${enrPlan.courseName}`,
        detail: `Từ ${enrPlan.startDate} đến ${enrPlan.expectedEndDate} • Lịch ${enrPlan.studyDays} (${enrPlan.studyTime}) • ${enrPlan.totalSessions} buổi${groupNote}`,
        changedBy: auth.user.full_name,
      });

      if (enrPlan.curriculumName) {
        await tx.run(
          'INSERT INTO curriculum_history (student_id, enrollment_id, curriculum_name, level, changed_date, note) VALUES (?, ?, ?, ?, ?, ?)',
          newStudentId,
          newEnrollmentId,
          enrPlan.curriculumName,
          enrPlan.level,
          enrPlan.curriculumChangedDate,
          'Đăng ký học viên mới'
        );
      }

      if (enrPlan.createInvoice && enrPlan.finalFee > 0) {
        const invNo = await nextCode(tx, 'invoices', 'invoice_no', `HP-${currentYear()}-`);
        await tx.run(
          `INSERT INTO invoices (invoice_no, student_id, enrollment_id, title, items_json, total_amount, paid_amount, due_date, course_start_date, course_end_date, status, note)
           VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 'Chưa thu', ?)`,
          invNo,
          newStudentId,
          newEnrollmentId,
          `Học phí ${enrPlan.courseName}`,
          JSON.stringify([{ name: enrPlan.courseName, qty: 1, price: enrPlan.finalFee }]),
          enrPlan.finalFee,
          enrPlan.startDate,
          enrPlan.startDate,
          enrPlan.expectedEndDate,
          enrPlan.discount > 0 ? `Đã giảm học phí ${enrPlan.discount.toLocaleString('vi-VN')}đ` : ''
        );
      }
    }
    return { studentId: newStudentId, enrollmentId: newEnrollmentId };
  });

  return Response.json(
    {
      id: studentId,
      code,
      portal_token: portalToken,
      enrollment_id: enrollmentId,
      expected_end_date: enrPlan?.expectedEndDate || null,
      final_fee: enrPlan?.finalFee ?? null,
    },
    { status: 201 }
  );
}
