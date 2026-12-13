import { getDb, getTeacherScopeId, logStudentHistory, requireApiUser, teacherTeachesStudent } from '../../../../../lib/center-service.mjs';

export async function POST(req, { params }) {
  const auth = await requireApiUser(req, 'canAddStudentNotes');
  if (auth.error) return auth.error;
  const { id } = await params;
  const studentId = Number(id);
  const db = await getDb();
  const student = await db.get('SELECT id FROM students WHERE id = ?', studentId);
  if (!student) return Response.json({ error: 'Không tìm thấy học viên' }, { status: 404 });

  if (auth.user.role === 'teacher') {
    const teacherScopeId = getTeacherScopeId(auth.user);
    if (!(await teacherTeachesStudent(db, teacherScopeId, studentId))) {
      return Response.json({ error: 'Giáo viên chỉ được ghi nhận thông tin cho học viên mình phụ trách' }, { status: 403 });
    }
  }

  const body = await req.json();
  const title = String(body.title || '').trim();
  if (!title) return Response.json({ error: 'Vui lòng nhập tiêu đề / nội dung ghi nhận' }, { status: 400 });

  await logStudentHistory(db, {
    studentId,
    enrollmentId: body.enrollment_id ? Number(body.enrollment_id) : null,
    changeType: body.change_type || (auth.user.role === 'teacher' ? 'GV nhập thông tin' : 'Hồ sơ'),
    title,
    detail: String(body.detail || '').trim(),
    changedBy: auth.user.full_name,
  });

  if (body.append_to_notes && body.detail) {
    const cur = await db.get('SELECT notes FROM students WHERE id = ?', studentId);
    const merged = [cur?.notes, `[${auth.user.full_name}] ${title}: ${body.detail}`].filter(Boolean).join('\n');
    await db.run('UPDATE students SET notes = ? WHERE id = ?', merged, studentId);
  }

  return Response.json({ ok: true }, { status: 201 });
}
