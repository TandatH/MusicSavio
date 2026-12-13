import { getDb, requireApiUser } from '../../../../lib/center-service.mjs';

export async function PUT(req, { params }) {
  const auth = await requireApiUser(req, 'canManageCourses');
  if (auth.error) return auth.error;
  const { id } = await params;
  const db = getDb();
  const body = await req.json();
  const existing = db.prepare('SELECT * FROM courses WHERE id = ?').get(Number(id));
  if (!existing) return Response.json({ error: 'Không tìm thấy khóa học' }, { status: 404 });

  db.prepare(
    `UPDATE courses SET name = ?, department = ?, subject = ?, class_format = ?, level = ?,
     sessions_count = ?, price = ?, duration_minutes = ?, description = ? WHERE id = ?`
  ).run(
    body.name ?? existing.name,
    body.department ?? existing.department,
    body.subject ?? existing.subject,
    body.class_format ?? existing.class_format,
    body.level ?? existing.level,
    Number(body.sessions_count ?? existing.sessions_count),
    Number(body.price ?? existing.price),
    Number(body.duration_minutes ?? existing.duration_minutes),
    body.description ?? existing.description,
    Number(id)
  );
  return Response.json({ ok: true });
}

export async function DELETE(req, { params }) {
  const auth = await requireApiUser(req, 'canManageCourses');
  if (auth.error) return auth.error;
  const { id } = await params;
  const db = getDb();
  db.prepare('DELETE FROM courses WHERE id = ?').run(Number(id));
  return Response.json({ ok: true });
}
