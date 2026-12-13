import { calculateCourseSchedule, checkCandidateConflicts, currentYear, getDb, getEffectiveDept, getTeacherScopeId, logStudentHistory, nextCode, requireApiUser, todayISO } from '../../../lib/center-service.mjs';

export async function GET(req) {
  const auth = await requireApiUser(req);
  if (auth.error) return auth.error;
  const db = getDb();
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
  const rows = db.prepare(sql).all(...params);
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
  const db = getDb();
  const body = await req.json();
  const studentId = Number(body.student_id);
  if (!studentId) return Response.json({ error: 'Vui lòng chọn học viên' }, { status: 400 });
  const studentExists = db.prepare('SELECT id FROM students WHERE id = ?').get(studentId);
  if (!studentExists) return Response.json({ error: 'Không tìm thấy hồ sơ học viên' }, { status: 404 });

  const course = body.course_id ? db.prepare('SELECT * FROM courses WHERE id = ?').get(Number(body.course_id)) : null;
  const isCustom = body.is_custom_sessions ? 1 : 0;
  const totalSessions = Math.max(1, Number(body.total_sessions) || (course ? course.sessions_count : 12));

  let feePerSession = Number(body.fee_per_session) || 0;
  let tuitionFee = Number(body.tuition_fee) || 0;
  if (course && !isCustom && !tuitionFee) {
    tuitionFee = course.price;
    feePerSession = Math.round(course.price / Math.max(1, course.sessions_count));
  } else if (isCustom) {
    if (!feePerSession && course) {
      feePerSession = Math.round(course.price / Math.max(1, course.sessions_count));
    }
    tuitionFee = feePerSession * totalSessions;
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
  if (teacherId && !db.prepare('SELECT id FROM teachers WHERE id = ?').get(teacherId)) {
    return Response.json({ error: 'Không tìm thấy giáo viên đã chọn' }, { status: 400 });
  }
  const classFormat = body.class_format || (course ? course.class_format : 'Cá nhân');
  const branchId = body.branch_id ? Number(body.branch_id) : 1;

  // Enforce schedule conflict checks (always block student self-overlap; block 1-1 teacher/room conflicts unless forced)
  const conflicts = checkCandidateConflicts({
    student_id: studentId,
    teacher_id: teacherId,
    room,
    study_days: studyDays,
    study_time: studyTime,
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
    (c) => (c.sameTeacher || c.sameRoom) && (classFormat === 'Cá nhân' || c.class_format === 'Cá nhân')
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

  const holidays = db
    .prepare('SELECT holiday_date FROM holidays WHERE branch_id IS NULL OR branch_id = ?')
    .all(branchId)
    .map((h) => h.holiday_date);
  const { expectedEndDate } = calculateCourseSchedule({
    startDate,
    studyDays,
    totalSessions,
    holidays,
    excusedCount: 0,
  });

  const courseName = body.course_name || (course ? course.name : `${body.subject || 'Piano'} (${totalSessions} buổi)`);
  const curriculumName = body.curriculum_name || '';

  let enrollmentId = null;
  db.exec('BEGIN');
  try {
    const info = db
      .prepare(
        `INSERT INTO enrollments (
          student_id, course_id, teacher_id, branch_id, department, subject, class_format, level,
          curriculum_name, course_name, is_custom_sessions, total_sessions, remaining_sessions,
          fee_per_session, tuition_fee, discount_amount, final_fee, study_days, study_time, room,
          start_date, expected_end_date
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        studentId,
        course ? course.id : null,
        teacherId,
        branchId,
        body.department || (course ? course.department : 'Âm nhạc'),
        body.subject || (course ? course.subject : 'Piano'),
        classFormat,
        body.level || (course ? course.level : ''),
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
        expectedEndDate
      );

    enrollmentId = Number(info.lastInsertRowid);
    logStudentHistory(db, {
      studentId,
      enrollmentId,
      changeType: 'Đăng ký khóa',
      title: `Đăng ký khóa ${courseName}`,
      detail: `Từ ${startDate} đến ${expectedEndDate} • Lịch ${studyDays} (${body.study_time || '17:00-18:00'}) • ${totalSessions} buổi`,
      changedBy: auth.user.full_name,
    });
    if (curriculumName) {
      db.prepare(
        'INSERT INTO curriculum_history (student_id, enrollment_id, curriculum_name, level, changed_date, note) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(studentId, enrollmentId, curriculumName, body.level || (course ? course.level : ''), startDate, 'Đăng ký khóa học');
    }

    if (body.create_invoice !== false && finalFee > 0) {
      const invNo = nextCode(db, 'invoices', 'invoice_no', `HP-${currentYear()}-`);
      db.prepare(
        `INSERT INTO invoices (invoice_no, student_id, enrollment_id, title, items_json, total_amount, paid_amount, due_date, course_start_date, course_end_date, status, note)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 'Chưa thu', ?)`
      ).run(
        invNo,
        studentId,
        enrollmentId,
        `Học phí ${courseName}`,
        JSON.stringify([{ name: courseName, qty: 1, price: finalFee }]),
        finalFee,
        startDate,
        startDate,
        expectedEndDate,
        discount > 0 ? `Đã giảm học phí ${discount.toLocaleString('vi-VN')}đ` : ''
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return Response.json({ id: enrollmentId, expected_end_date: expectedEndDate, final_fee: finalFee }, { status: 201 });
}
