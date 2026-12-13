import { getDb, recalculateAllActiveEnrollments, requireApiUser } from '../../../../lib/center-service.mjs';

export async function DELETE(req, { params }) {
  const auth = await requireApiUser(req, 'canManageCourses');
  if (auth.error) return auth.error;
  const { id } = await params;
  const db = await getDb();
  await db.run('DELETE FROM holidays WHERE id = ?', Number(id));
  await recalculateAllActiveEnrollments(db);
  return Response.json({ ok: true });
}
