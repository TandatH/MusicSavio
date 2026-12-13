import { currentYear, getDb, nextCode, requireApiUser, todayISO } from '../../../../../lib/center-service.mjs';

export async function POST(req, { params }) {
  const auth = await requireApiUser(req, 'canManageFinance');
  if (auth.error) return auth.error;
  const { id } = await params;
  const currId = Number(id);
  const db = await getDb();
  const curr = await db.get('SELECT * FROM curriculums WHERE id = ?', currId);
  if (!curr) return Response.json({ error: 'Không tìm thấy giáo trình' }, { status: 404 });

  const body = await req.json();
  const qty = Math.max(1, Number(body.qty) || 1);
  if (curr.stock < qty) return Response.json({ error: `Tồn kho chỉ còn ${curr.stock} cuốn` }, { status: 400 });

  await db.run('UPDATE curriculums SET qty_sold = qty_sold + ?, stock = stock - ? WHERE id = ?', qty, qty, currId);
  const total = curr.sell_price * qty;
  const saleDate = todayISO();
  const method = body.method || 'Tiền mặt';
  let invoiceId = null;

  if (body.student_id) {
    const studentId = Number(body.student_id);
    const invNo = await nextCode(db, 'invoices', 'invoice_no', `GT-${currentYear()}-`);
    const paidNow = body.paid_now ? total : 0;
    const status = paidNow >= total ? 'Đã thanh toán' : 'Chưa thu';
    const invInfo = await db.run(`INSERT INTO invoices (invoice_no, student_id, title, items_json, total_amount, paid_amount, due_date, status, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, invNo,
        studentId,
        `Giáo trình: ${curr.name}`,
        JSON.stringify([{ name: curr.name, qty, price: curr.sell_price }]),
        total,
        paidNow,
        saleDate,
        status,
        'Xuất bán giáo trình');
    invoiceId = Number(invInfo.lastInsertRowid);
    if (paidNow > 0) {
      const receiptNo = await nextCode(db, 'payments', 'receipt_no', `BL-${currentYear()}-`);
      await db.run('INSERT INTO payments (invoice_id, receipt_no, amount, method, paid_date, note, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)', invoiceId, receiptNo, paidNow, method, saleDate, `Mua giáo trình ${curr.name}`, auth.user.id);
    }
  }

  // Always log sale in curriculum_sales; walk-in sales (invoice_id IS NULL) are counted in finance revenue
  if (body.student_id || body.paid_now !== false) {
    const studentName = body.student_id
      ? (await db.get('SELECT full_name FROM students WHERE id = ?', Number(body.student_id)))?.full_name || 'Học viên'
      : String(body.buyer_name || 'Khách lẻ').trim() || 'Khách lẻ';
    await db.run(`INSERT INTO curriculum_sales (curriculum_id, curriculum_name, student_id, buyer_name, qty, unit_price, total_amount, method, sale_date, invoice_id, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, currId,
      curr.name,
      body.student_id ? Number(body.student_id) : null,
      studentName,
      qty,
      curr.sell_price,
      total,
      method,
      saleDate,
      invoiceId,
      auth.user.id);
  }
  return Response.json({ ok: true, remaining_stock: curr.stock - qty, total_amount: total, invoice_id: invoiceId });
}
