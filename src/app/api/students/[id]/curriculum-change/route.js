import { getDb, getTeacherScopeId, requireApiUser, teacherOwnsEnrollment, teacherTeachesStudent, todayISO } from '../../../../../lib/center-service.mjs';

export async function POST(req, { params }) {
  const auth = await requireApiUser(req, 'canTakeAttendance');
  if (auth.error) return auth.error;
  const { id } = await params;
  const studentId = Number(id);
  const db = getDb();
  const body = await req.json();
  const curriculumName = String(body.curriculum_name || '').trim();
  if (!curriculumName) return Response.json({ error: 'Vui lòng nhập tên giáo trình' }, { status: 400 });

  if (auth.user.role === 'teacher') {
    const teacherScopeId = getTeacherScopeId(auth.user);
    const ok = body.enrollment_id
      ? teacherOwnsEnrollment(db, teacherScopeId, body.enrollment_id)
      : teacherTeachesStudent(db, teacherScopeId, studentId);
    if (!ok) {
      return Response.json({ error: 'Giáo viên chỉ được cập nhật giáo trình cho học viên mình phụ trách' }, { status: 403 });
    }
  }

  const changedDate = body.changed_date || todayISO();
  db.prepare(
    'INSERT INTO curriculum_history (student_id, enrollment_id, curriculum_name, level, changed_date, note) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(studentId, body.enrollment_id ? Number(body.enrollment_id) : null, curriculumName, body.level || '', changedDate, body.note || '');

  if (body.enrollment_id) {
    db.prepare(`UPDATE enrollments SET curriculum_name = ?, level = COALESCE(NULLIF(?, ''), level) WHERE id = ?`).run(
      curriculumName,
      body.level || '',
      Number(body.enrollment_id)
    );
  }
  return Response.json({ ok: true }, { status: 201 });
}
