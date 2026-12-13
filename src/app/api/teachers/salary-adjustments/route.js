import { getDb, requireApiUser, todayISO } from '../../../../lib/center-service.mjs';

export async function POST(req) {
  const auth = await requireApiUser(req);
  if (auth.error) return auth.error;
  if (auth.user.role !== 'admin' && !auth.user.permissions?.canManageFinance && !auth.user.permissions?.canManageTeachers) {
    return Response.json({ error: 'Bạn không có quyền điều chỉnh lương giáo viên' }, { status: 403 });
  }
  const db = getDb();
  const body = await req.json();
  const teacherId = Number(body.teacher_id);
  const adjType = body.adj_type === 'deduction' ? 'deduction' : 'bonus';
  const title = String(body.title || '').trim();
  const amount = Math.max(0, Number(body.amount) || 0);
  const monthYm = String(body.month_ym || todayISO().slice(0, 7)).slice(0, 7);

  if (!teacherId || !title || amount <= 0) {
    return Response.json({ error: 'Vui lòng chọn giáo viên, nhập nội dung và số tiền > 0' }, { status: 400 });
  }

  const info = db
    .prepare(
      'INSERT INTO teacher_salary_adjustments (teacher_id, month_ym, adj_type, title, amount, note, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)'
    )
    .run(teacherId, monthYm, adjType, title, amount, body.note || '', auth.user.id);

  return Response.json({ id: info.lastInsertRowid }, { status: 201 });
}

export async function DELETE(req) {
  const auth = await requireApiUser(req);
  if (auth.error) return auth.error;
  if (auth.user.role !== 'admin' && !auth.user.permissions?.canManageFinance && !auth.user.permissions?.canManageTeachers) {
    return Response.json({ error: 'Bạn không có quyền xóa khoản điều chỉnh lương' }, { status: 403 });
  }
  const { searchParams } = new URL(req.url);
  const id = Number(searchParams.get('id'));
  if (!id) return Response.json({ error: 'Thiếu ID' }, { status: 400 });
  const db = getDb();
  db.prepare('DELETE FROM teacher_salary_adjustments WHERE id = ?').run(id);
  return Response.json({ ok: true });
}
