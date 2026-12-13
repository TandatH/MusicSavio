import { getDb, requireApiUser, todayISO } from '../../../../../lib/center-service.mjs';

export async function POST(req, { params }) {
  const auth = await requireApiUser(req, 'canManageFinance');
  if (auth.error) return auth.error;
  const { id } = await params;
  const db = await getDb();
  const body = await req.json();
  const qty = Math.max(1, Number(body.qty) || 1);
  await db.run('UPDATE curriculums SET qty_in = qty_in + ?, stock = stock + ?, import_date = ? WHERE id = ?', qty,
    qty,
    todayISO(),
    Number(id));
  return Response.json({ ok: true });
}
