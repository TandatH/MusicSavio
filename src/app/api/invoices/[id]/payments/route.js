import { currentYear, getDb, nextCode, requireApiUser, todayISO } from '../../../../../lib/center-service.mjs';

export async function POST(req, { params }) {
  const auth = await requireApiUser(req, 'canManageFinance');
  if (auth.error) return auth.error;
  const { id } = await params;
  const invoiceId = Number(id);
  const db = getDb();
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(invoiceId);
  if (!inv) return Response.json({ error: 'Không tìm thấy hóa đơn' }, { status: 404 });

  const remaining = Math.max(0, Number(inv.total_amount || 0) - Number(inv.paid_amount || 0));
  if (remaining <= 0 || inv.status === 'Đã thanh toán') {
    return Response.json({ error: 'Hóa đơn này đã được thanh toán đủ' }, { status: 400 });
  }

  const body = await req.json();
  const amount = Number(body.amount);
  if (!amount || amount <= 0) return Response.json({ error: 'Số tiền thanh toán phải lớn hơn 0' }, { status: 400 });
  if (amount > remaining) {
    return Response.json(
      { error: `Số tiền thu (${amount.toLocaleString('vi-VN')}đ) vượt quá số dư còn nợ (${remaining.toLocaleString('vi-VN')}đ)` },
      { status: 400 }
    );
  }

  const receiptNo = nextCode(db, 'payments', 'receipt_no', `BL-${currentYear()}-`);
  const paidDate = body.paid_date || todayISO();
  db.prepare(
    'INSERT INTO payments (invoice_id, receipt_no, amount, method, paid_date, note, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(invoiceId, receiptNo, amount, body.method || 'Chuyển khoản', paidDate, body.note || '', auth.user.id);

  const newPaid = inv.paid_amount + amount;
  const newStatus = newPaid >= inv.total_amount ? 'Đã thanh toán' : 'Thu một phần';
  db.prepare('UPDATE invoices SET paid_amount = ?, status = ? WHERE id = ?').run(newPaid, newStatus, invoiceId);

  return Response.json({ receipt_no: receiptNo, paid_amount: newPaid, status: newStatus }, { status: 201 });
}
