import { getDb, recalculateAllActiveEnrollments, requireApiUser } from '../../../../lib/center-service.mjs';

export async function DELETE(req, { params }) {
  const auth = await requireApiUser(req, 'canManageCourses');
  if (auth.error) return auth.error;
  const { id } = await params;
  const db = getDb();
  db.prepare('DELETE FROM holidays WHERE id = ?').run(Number(id));
  recalculateAllActiveEnrollments(db);
  return Response.json({ ok: true });
}
