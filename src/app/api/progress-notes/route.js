import { getDb, getEffectiveDept, getTeacherScopeId, requireApiUser, teacherOwnsEnrollment, teacherTeachesStudent, todayISO } from '../../../lib/center-service.mjs';

export async function GET(req) {
  const auth = await requireApiUser(req);
  if (auth.error) return auth.error;
  const db = getDb();
  const { searchParams } = new URL(req.url);
  const forcedDept = getEffectiveDept(auth.user);
  const dept = forcedDept || searchParams.get('department') || '';
  const noteType = searchParams.get('note_type') || '';
  const statusFilter = searchParams.get('approval_status') || '';
  const q = (searchParams.get('q') || '').trim().toLowerCase();

  let baseSql = `
    SELECT p.*, s.full_name as student_name, s.code as student_code, s.parent_name, s.portal_token,
           e.course_name, e.subject, e.level, COALESCE(e.department, s.department) as department,
           t.short_name as teacher_name, u.full_name as reviewed_by_name
    FROM progress_notes p
    JOIN students s ON s.id = p.student_id
    LEFT JOIN enrollments e ON e.id = p.enrollment_id
    LEFT JOIN teachers t ON t.id = p.teacher_id
    LEFT JOIN users u ON u.id = p.reviewed_by
    WHERE 1=1
  `;
  const params = [];
  const teacherScopeId = getTeacherScopeId(auth.user);
  if (teacherScopeId !== null) {
    baseSql += ' AND (p.teacher_id = ? OR e.teacher_id = ?)';
    params.push(teacherScopeId, teacherScopeId);
  }
  if (dept) {
    baseSql += ' AND COALESCE(e.department, s.department) = ?';
    params.push(dept);
  }
  if (noteType) {
    baseSql += ' AND p.note_type = ?';
    params.push(noteType);
  }
  baseSql += ` ORDER BY CASE p.approval_status WHEN 'pending' THEN 0 WHEN 'rejected' THEN 1 ELSE 2 END, p.note_date DESC, p.id DESC`;

  const allMatching = db.prepare(baseSql).all(...params).filter((n) => {
    if (!q) return true;
    return `${n.student_name} ${n.student_code} ${n.course_name || ''} ${n.comment} ${n.teacher_name || ''}`.toLowerCase().includes(q);
  });

  const counts = {
    total: allMatching.length,
    pending: allMatching.filter((n) => (n.approval_status || 'approved') === 'pending').length,
    approved: allMatching.filter((n) => (n.approval_status || 'approved') === 'approved').length,
    rejected: allMatching.filter((n) => n.approval_status === 'rejected').length,
  };

  const isTeacher = auth.user.role === 'teacher';
  const notes = (statusFilter
    ? allMatching.filter((n) => (n.approval_status || 'approved') === statusFilter)
    : allMatching
  ).map((n) => (isTeacher ? { ...n, parent_name: null, portal_token: null } : n));

  // Also list enrollments nearing completion (<= 2 sessions) or completed without an end-of-course note yet
  let pendingSql = `
    SELECT e.id as enrollment_id, e.student_id, s.full_name as student_name, s.code as student_code,
           e.course_name, e.department, e.subject, e.remaining_sessions, e.total_sessions, e.status,
           t.short_name as teacher_name
    FROM enrollments e
    JOIN students s ON s.id = e.student_id
    LEFT JOIN teachers t ON t.id = e.teacher_id
    WHERE (e.remaining_sessions <= 2 OR e.status = 'Hoàn thành')
      AND NOT EXISTS (
        SELECT 1 FROM progress_notes pn WHERE pn.enrollment_id = e.id AND pn.note_type = 'Kết khóa'
      )
  `;
  const pParams = [];
  if (teacherScopeId !== null) {
    pendingSql += ' AND e.teacher_id = ?';
    pParams.push(teacherScopeId);
  }
  if (dept) {
    pendingSql += ' AND e.department = ?';
    pParams.push(dept);
  }
  pendingSql += ' ORDER BY e.remaining_sessions ASC LIMIT 12';
  const pendingEndReviews = db.prepare(pendingSql).all(...pParams);

  return Response.json({ notes, counts, pendingEndReviews, activeScope: forcedDept || 'all' });
}

export async function POST(req) {
  const auth = await requireApiUser(req, 'canTakeAttendance');
  if (auth.error) return auth.error;
  const db = getDb();
  const body = await req.json();
  const studentId = Number(body.student_id);
  const enrollmentId = body.enrollment_id ? Number(body.enrollment_id) : null;
  const comment = String(body.comment || '').trim();
  if (!studentId || !comment) return Response.json({ error: 'Vui lòng nhập nội dung nhận xét' }, { status: 400 });

  const teacherScopeId = getTeacherScopeId(auth.user);
  if (auth.user.role === 'teacher') {
    const ok = enrollmentId
      ? teacherOwnsEnrollment(db, teacherScopeId, enrollmentId)
      : teacherTeachesStudent(db, teacherScopeId, studentId);
    if (!ok) {
      return Response.json({ error: 'Giáo viên chỉ được viết nhận xét cho học viên mình phụ trách' }, { status: 403 });
    }
  }

  // Every review written by a teacher MUST go to Giáo vụ for approval first
  const canApprove = Boolean(auth.user.permissions?.canApproveReviews || auth.user.role === 'admin' || auth.user.role === 'staff');
  const requestedStatus = body.approval_status;
  const approvalStatus = canApprove && (requestedStatus === 'approved' || requestedStatus === 'pending')
    ? requestedStatus
    : canApprove
    ? 'approved'
    : 'pending';
  const reviewedBy = approvalStatus === 'approved' ? auth.user.id : null;
  const reviewedAt = approvalStatus === 'approved' ? new Date().toISOString().slice(0, 19).replace('T', ' ') : '';
  const resolvedTeacherId =
    auth.user.role === 'teacher'
      ? teacherScopeId
      : body.teacher_id
      ? Number(body.teacher_id)
      : auth.user.teacher_id || null;

  const info = db
    .prepare(
      `INSERT INTO progress_notes (student_id, enrollment_id, teacher_id, note_date, note_type, skill_scores, comment, approval_status, reviewed_by, reviewed_at, review_note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      studentId,
      enrollmentId,
      resolvedTeacherId,
      body.note_date || todayISO(),
      body.note_type || 'Định kỳ',
      JSON.stringify(body.skill_scores || {}),
      comment,
      approvalStatus,
      reviewedBy,
      reviewedAt,
      canApprove ? String(body.review_note || '').trim() : ''
    );
  return Response.json({ id: info.lastInsertRowid, approval_status: approvalStatus }, { status: 201 });
}
