import { getDb, getTeacherScopeId, logStudentHistory, requireApiUser, teacherOwnsEnrollment, teacherTeachesStudent, todayISO } from '../../../lib/center-service.mjs';

export async function POST(req) {
  const auth = await requireApiUser(req, 'canTakeAttendance');
  if (auth.error) return auth.error;
  const db = await getDb();
  const body = await req.json();
  const studentId = Number(body.student_id);
  const enrollmentId = body.enrollment_id ? Number(body.enrollment_id) : null;
  const title = String(body.title || '').trim();
  const instructions = String(body.instructions || '').trim();
  if (!studentId || !title || !instructions) {
    return Response.json({ error: 'Vui lòng nhập tên chương trình / tiết mục và nhận xét biểu diễn' }, { status: 400 });
  }
  const teacherScopeId = getTeacherScopeId(auth.user);
  if (auth.user.role === 'teacher') {
    const ok = enrollmentId
      ? (await teacherOwnsEnrollment(db, teacherScopeId, enrollmentId))
      : (await teacherTeachesStudent(db, teacherScopeId, studentId));
    if (!ok) {
      return Response.json({ error: 'Giáo viên chỉ được ghi nhận lịch sử biểu diễn cho học viên mình phụ trách' }, { status: 403 });
    }
  }
  const assignedDate = body.assigned_date || todayISO();
  const resolvedTeacherId =
    auth.user.role === 'teacher'
      ? teacherScopeId
      : body.teacher_id
      ? Number(body.teacher_id)
      : auth.user.teacher_id || null;
  const info = await db.run(`INSERT INTO homework (student_id, enrollment_id, teacher_id, assigned_date, due_date, title, instructions, resource_url, completed)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, studentId,
      enrollmentId,
      resolvedTeacherId,
      assignedDate,
      body.due_date || '',
      title,
      instructions,
      body.resource_url || '',
      body.completed !== undefined ? (body.completed ? 1 : 0) : 1);

  await logStudentHistory(db, {
    studentId,
    enrollmentId,
    changeType: 'Lịch sử biểu diễn',
    title: `Biểu diễn: ${title}`,
    detail: `Ngày ${assignedDate}${body.due_date ? ` • Sân khấu: ${body.due_date}` : ''} • ${instructions}`,
    changedBy: auth.user.full_name,
  });

  return Response.json({ id: info.lastInsertRowid }, { status: 201 });
}

export async function PATCH(req) {
  const auth = await requireApiUser(req, 'canTakeAttendance');
  if (auth.error) return auth.error;
  const db = await getDb();
  const body = await req.json();
  const hwId = Number(body.id);
  const ex = await db.get('SELECT * FROM homework WHERE id = ?', hwId);
  if (!ex) return Response.json({ error: 'Không tìm thấy bản ghi' }, { status: 404 });
  if (auth.user.role === 'teacher') {
    const teacherScopeId = getTeacherScopeId(auth.user);
    const owns = Number(ex.teacher_id) === teacherScopeId || (ex.enrollment_id && (await teacherOwnsEnrollment(db, teacherScopeId, ex.enrollment_id)));
    if (!owns) return Response.json({ error: 'Giáo viên chỉ được cập nhật bản ghi của lớp mình phụ trách' }, { status: 403 });
  }
  await db.run('UPDATE homework SET completed = ? WHERE id = ?', body.completed ? 1 : 0, hwId);
  return Response.json({ ok: true });
}

export async function DELETE(req) {
  const auth = await requireApiUser(req, 'canTakeAttendance');
  if (auth.error) return auth.error;
  const db = await getDb();
  const { searchParams } = new URL(req.url);
  const id = Number(searchParams.get('id'));
  if (!id) return Response.json({ ok: true });
  const ex = await db.get('SELECT * FROM homework WHERE id = ?', id);
  if (!ex) return Response.json({ error: 'Không tìm thấy bản ghi' }, { status: 404 });
  if (auth.user.role === 'teacher') {
    const teacherScopeId = getTeacherScopeId(auth.user);
    if (Number(ex.teacher_id) !== teacherScopeId) {
      return Response.json({ error: 'Giáo viên chỉ được xóa bản ghi do chính mình tạo' }, { status: 403 });
    }
  }
  await db.run('DELETE FROM homework WHERE id = ?', id);
  return Response.json({ ok: true });
}
