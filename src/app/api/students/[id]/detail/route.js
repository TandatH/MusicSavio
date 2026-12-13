import { getDb, getEffectiveDept, getTeacherScopeId, requireApiUser, teacherTeachesStudent } from '../../../../../lib/center-service.mjs';

export async function GET(req, { params }) {
  const auth = await requireApiUser(req);
  if (auth.error) return auth.error;
  const { id } = await params;
  const studentId = Number(id);
  const db = getDb();
  const forcedDept = getEffectiveDept(auth.user);
  const teacherScopeId = getTeacherScopeId(auth.user);
  const isTeacher = auth.user.role === 'teacher';

  const rawStudent = db
    .prepare('SELECT s.*, b.name as branch_name FROM students s LEFT JOIN branches b ON b.id = s.branch_id WHERE s.id = ?')
    .get(studentId);
  if (!rawStudent) return Response.json({ error: 'Không tìm thấy học viên' }, { status: 404 });

  if (isTeacher && !teacherTeachesStudent(db, teacherScopeId, studentId)) {
    return Response.json({ error: 'Giáo viên chỉ được xem lớp học viên mình phụ trách' }, { status: 403 });
  }

  // Strip personal/contact/portal details for teacher accounts
  const student = isTeacher
    ? {
        id: rawStudent.id,
        code: rawStudent.code,
        short_name: rawStudent.short_name,
        full_name: rawStudent.full_name,
        department: rawStudent.department,
        branch_id: rawStudent.branch_id,
        branch_name: rawStudent.branch_name,
        status: rawStudent.status,
        competitions_certificates: rawStudent.competitions_certificates || '',
        dob: null,
        birth_year: null,
        gender: null,
        religion: null,
        parent_name: null,
        parent_phone: null,
        portal_token: null,
        notes: null,
      }
    : rawStudent;

  const allEnrollments = db
    .prepare(
      `SELECT e.*, t.short_name as teacher_name, b.name as branch_name
       FROM enrollments e
       LEFT JOIN teachers t ON t.id = e.teacher_id
       LEFT JOIN branches b ON b.id = e.branch_id
       WHERE e.student_id = ?
       ORDER BY CASE WHEN e.status = 'Đang học' THEN 0 ELSE 1 END, e.id DESC`
    )
    .all(studentId);
  const enrollments = allEnrollments
    .filter((e) => {
      if (isTeacher && Number(e.teacher_id) !== teacherScopeId) return false;
      if (forcedDept && e.department !== forcedDept) return false;
      return true;
    })
    .map((e) =>
      isTeacher
        ? {
            ...e,
            fee_per_session: null,
            tuition_fee: null,
            discount_amount: null,
            final_fee: null,
          }
        : e
    );

  const curriculumHistory = isTeacher
    ? []
    : db
        .prepare('SELECT * FROM curriculum_history WHERE student_id = ? ORDER BY changed_date DESC, id DESC')
        .all(studentId);

  const attConditions = ['a.student_id = ?'];
  const attParams = [studentId];
  if (isTeacher) {
    attConditions.push('e.teacher_id = ?');
    attParams.push(teacherScopeId);
  }
  if (forcedDept) {
    attConditions.push('e.department = ?');
    attParams.push(forcedDept);
  }
  const rawAttendance = db
    .prepare(
      `SELECT a.*, e.course_name, e.subject, e.department, t.short_name as teacher_name
       FROM attendance a
       JOIN enrollments e ON e.id = a.enrollment_id
       LEFT JOIN teachers t ON t.id = a.teacher_id
       WHERE ${attConditions.join(' AND ')}
       ORDER BY a.session_date DESC`
    )
    .all(...attParams);
  const attendance = isTeacher
    ? rawAttendance.map((a) => ({
        ...a,
        makeup_mode: '',
        makeup_date: '',
        makeup_deadline: '',
      }))
    : rawAttendance;

  const noteConditions = ['p.student_id = ?'];
  const noteParams = [studentId];
  if (isTeacher) {
    noteConditions.push('(p.teacher_id = ? OR e.teacher_id = ?)');
    noteParams.push(teacherScopeId, teacherScopeId);
  }
  if (forcedDept) {
    noteConditions.push('(e.department = ? OR e.department IS NULL)');
    noteParams.push(forcedDept);
  }
  const progressNotes = db
    .prepare(
      `SELECT p.*, e.course_name, e.subject, e.department, t.short_name as teacher_name, u.full_name as reviewed_by_name
       FROM progress_notes p
       LEFT JOIN enrollments e ON e.id = p.enrollment_id
       LEFT JOIN teachers t ON t.id = p.teacher_id
       LEFT JOIN users u ON u.id = p.reviewed_by
       WHERE ${noteConditions.join(' AND ')}
       ORDER BY p.note_date DESC, p.id DESC`
    )
    .all(...noteParams);

  const hwConditions = ['h.student_id = ?'];
  const hwParams = [studentId];
  if (isTeacher) {
    hwConditions.push('(h.teacher_id = ? OR e.teacher_id = ?)');
    hwParams.push(teacherScopeId, teacherScopeId);
  }
  if (forcedDept) {
    hwConditions.push('(e.department = ? OR e.department IS NULL)');
    hwParams.push(forcedDept);
  }
  const homework = db
    .prepare(
      `SELECT h.*, e.course_name, e.subject, e.department, t.short_name as teacher_name
       FROM homework h
       LEFT JOIN enrollments e ON e.id = h.enrollment_id
       LEFT JOIN teachers t ON t.id = h.teacher_id
       WHERE ${hwConditions.join(' AND ')}
       ORDER BY h.completed ASC, h.assigned_date DESC`
    )
    .all(...hwParams);

  const invoices = isTeacher
    ? []
    : db
        .prepare(
          `SELECT i.*, (i.total_amount - i.paid_amount) as balance,
                  COALESCE(NULLIF(i.course_start_date, ''), e.start_date, '') as course_start_date,
                  COALESCE(NULLIF(i.course_end_date, ''), e.expected_end_date, '') as course_end_date,
                  e.course_name
           FROM invoices i
           LEFT JOIN enrollments e ON e.id = i.enrollment_id
           WHERE i.student_id = ? ${forcedDept ? 'AND (e.department = ? OR e.department IS NULL)' : ''}
           ORDER BY i.id DESC`
        )
        .all(...(forcedDept ? [studentId, forcedDept] : [studentId]));

  // Administrative student history is hidden from teachers
  const studentHistory = isTeacher
    ? []
    : db
        .prepare(
          `SELECT h.*, e.course_name
           FROM student_history h
           LEFT JOIN enrollments e ON e.id = h.enrollment_id
           WHERE h.student_id = ?
           ORDER BY h.id DESC LIMIT 60`
        )
        .all(studentId);

  return Response.json({ student, enrollments, curriculumHistory, attendance, progressNotes, homework, invoices, studentHistory });
}
