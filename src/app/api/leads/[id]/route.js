import { getDb, getEffectiveDept, requireApiUser } from '../../../../lib/center-service.mjs';

export async function PUT(req, { params }) {
  const auth = await requireApiUser(req, 'canManageStudents');
  if (auth.error) return auth.error;
  const { id } = await params;
  const db = getDb();
  const existing = db.prepare('SELECT * FROM leads WHERE id = ?').get(Number(id));
  if (!existing) return Response.json({ error: 'Không tìm thấy thông tin đăng ký' }, { status: 404 });

  const forcedDept = getEffectiveDept(auth.user);
  if (forcedDept && existing.department !== forcedDept) {
    return Response.json({ error: 'Bạn chỉ được cập nhật khách đăng ký thuộc phân hệ của mình' }, { status: 403 });
  }

  const body = await req.json();
  db.prepare('UPDATE leads SET status = ?, assigned_note = ? WHERE id = ?').run(
    body.status || existing.status,
    body.assigned_note ?? existing.assigned_note,
    existing.id
  );
  return Response.json({ lead: db.prepare('SELECT * FROM leads WHERE id = ?').get(existing.id) });
}

export async function DELETE(req, { params }) {
  const auth = await requireApiUser(req, 'canManageStudents');
  if (auth.error) return auth.error;
  const { id } = await params;
  const db = getDb();
  const existing = db.prepare('SELECT * FROM leads WHERE id = ?').get(Number(id));
  if (!existing) return Response.json({ error: 'Không tìm thấy thông tin đăng ký' }, { status: 404 });

  const forcedDept = getEffectiveDept(auth.user);
  if (forcedDept && existing.department !== forcedDept) {
    return Response.json({ error: 'Bạn chỉ được xóa khách đăng ký thuộc phân hệ của mình' }, { status: 403 });
  }

  db.prepare('DELETE FROM leads WHERE id = ?').run(existing.id);
  return Response.json({ ok: true });
}
