import { getDb, requireApiUser } from '../../../../lib/center-service.mjs';

export async function DELETE(req, { params }) {
  const auth = await requireApiUser(req, 'canManageFinance');
  if (auth.error) return auth.error;
  const { id } = await params;
  const db = await getDb();
  const inv = await db.get('SELECT * FROM invoices WHERE id = ?', Number(id));
  if (!inv) return Response.json({ error: 'Không tìm thấy hóa đơn' }, { status: 404 });
  if (inv.paid_amount > 0 && auth.user.role !== 'admin') {
    return Response.json({ error: 'Chỉ Admin mới được xóa hóa đơn đã phát sinh thanh toán' }, { status: 403 });
  }
  await db.run('DELETE FROM invoices WHERE id = ?', Number(id));
  return Response.json({ ok: true });
}
