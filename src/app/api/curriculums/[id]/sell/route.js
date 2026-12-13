import { currentYear, getDb, nextCode, requireApiUser, todayISO } from '../../../../../lib/center-service.mjs';

export async function POST(req, { params }) {
  const auth = await requireApiUser(req, 'canManageFinance');
  if (auth.error) return auth.error;
  const { id } = await params;
  const currId = Number(id);
  const db = getDb();
  const curr = db.prepare('SELECT * FROM curriculums WHERE id = ?').get(currId);
  if (!curr) return Response.json({ error: 'Không tìm thấy giáo trình' }, { status: 404 });

  const body = await req.json();
  const qty = Math.max(1, Number(body.qty) || 1);
  if (curr.stock < qty) return Response.json({ error: `Tồn kho chỉ còn ${curr.stock} cuốn` }, { status: 400 });

  db.prepare('UPDATE curriculums SET qty_sold = qty_sold + ?, stock = stock - ? WHERE id = ?').run(qty, qty, currId);
  const total = curr.sell_price * qty;
  const saleDate = todayISO();
  const method = body.method || 'Tiền mặt';
  let invoiceId = null;

  if (body.student_id) {
    const studentId = Number(body.student_id);
    const invNo = nextCode(db, 'invoices', 'invoice_no', `GT-${currentYear()}-`);
    const paidNow = body.paid_now ? total : 0;
    const status = paidNow >= total ? 'Đã thanh toán' : 'Chưa thu';
    const invInfo = db
      .prepare(
        `INSERT INTO invoices (invoice_no, student_id, title, items_json, total_amount, paid_amount, due_date, status, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        invNo,
        studentId,
        `Giáo trình: ${curr.name}`,
        JSON.stringify([{ name: curr.name, qty, price: curr.sell_price }]),
        total,
        paidNow,
        saleDate,
        status,
        'Xuất bán giáo trình'
      );
    invoiceId = Number(invInfo.lastInsertRowid);
    if (paidNow > 0) {
      const receiptNo = nextCode(db, 'payments', 'receipt_no', `BL-${currentYear()}-`);
      db.prepare(
        'INSERT INTO payments (invoice_id, receipt_no, amount, method, paid_date, note, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(invoiceId, receiptNo, paidNow, method, saleDate, `Mua giáo trình ${curr.name}`, auth.user.id);
    }
  }

  // Always log sale in curriculum_sales; walk-in sales (invoice_id IS NULL) are counted in finance revenue
  if (body.student_id || body.paid_now !== false) {
    const studentName = body.student_id
      ? db.prepare('SELECT full_name FROM students WHERE id = ?').get(Number(body.student_id))?.full_name || 'Học viên'
      : String(body.buyer_name || 'Khách lẻ').trim() || 'Khách lẻ';
    db.prepare(
      `INSERT INTO curriculum_sales (curriculum_id, curriculum_name, student_id, buyer_name, qty, unit_price, total_amount, method, sale_date, invoice_id, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      currId,
      curr.name,
      body.student_id ? Number(body.student_id) : null,
      studentName,
      qty,
      curr.sell_price,
      total,
      method,
      saleDate,
      invoiceId,
      auth.user.id
    );
  }
  return Response.json({ ok: true, remaining_stock: curr.stock - qty, total_amount: total, invoice_id: invoiceId });
}
