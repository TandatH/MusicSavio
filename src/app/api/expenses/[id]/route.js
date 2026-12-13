import { getDb, requireApiUser } from '../../../../lib/center-service.mjs';

export async function DELETE(req, { params }) {
  const auth = await requireApiUser(req, 'canViewFinanceProfit');
  if (auth.error) return auth.error;
  const { id } = await params;
  const db = await getDb();
  await db.run('DELETE FROM expenses WHERE id = ?', Number(id));
  return Response.json({ ok: true });
}
