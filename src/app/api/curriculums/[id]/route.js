import { getDb, requireApiUser } from '../../../../lib/center-service.mjs';

export async function PUT(req, { params }) {
  const auth = await requireApiUser(req, 'canManageFinance');
  if (auth.error) return auth.error;
  const { id } = await params;
  const db = await getDb();
  const existing = await db.get('SELECT * FROM curriculums WHERE id = ?', Number(id));
  if (!existing) return Response.json({ error: 'Không tìm thấy giáo trình' }, { status: 404 });

  const body = await req.json();
  await db.run(`UPDATE curriculums
     SET name = ?, department = ?, cost_price = ?, sell_price = ?, stock = ?, min_stock = ?, branch_name = ?
     WHERE id = ?`, body.name ?? existing.name,
    body.department ?? existing.department,
    Number(body.cost_price ?? existing.cost_price),
    Number(body.sell_price ?? existing.sell_price),
    Number(body.stock ?? existing.stock),
    Number(body.min_stock ?? existing.min_stock),
    body.branch_name ?? existing.branch_name,
    Number(id));
  return Response.json({ ok: true });
}

export async function DELETE(req, { params }) {
  const auth = await requireApiUser(req, 'canManageFinance');
  if (auth.error) return auth.error;
  const { id } = await params;
  const db = await getDb();
  await db.run('DELETE FROM curriculums WHERE id = ?', Number(id));
  return Response.json({ ok: true });
}
