import { getDb, requireApiUser } from '../../../../lib/center-service.mjs';

export async function DELETE(req, { params }) {
  const auth = await requireApiUser(req, 'canManageFinance');
  if (auth.error) return auth.error;
  const { id } = await params;
  const db = getDb();
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(Number(id));
  if (!inv) return Response.json({ error: 'Không tìm thấy hóa đơn' }, { status: 404 });
  if (inv.paid_amount > 0 && auth.user.role !== 'admin') {
    return Response.json({ error: 'Chỉ Admin mới được xóa hóa đơn đã phát sinh thanh toán' }, { status: 403 });
  }
  db.prepare('DELETE FROM invoices WHERE id = ?').run(Number(id));
  return Response.json({ ok: true });
}
