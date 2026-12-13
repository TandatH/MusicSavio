import { getDb, requireApiUser, todayISO } from '../../../lib/center-service.mjs';

export async function POST(req) {
  const auth = await requireApiUser(req, 'canViewFinanceProfit');
  if (auth.error) return auth.error;
  const db = getDb();
  const body = await req.json();
  const amount = Number(body.amount);
  if (!body.title || !amount || amount <= 0) {
    return Response.json({ error: 'Vui lòng nhập nội dung và số tiền chi hợp lệ (> 0)' }, { status: 400 });
  }
  const expenseDate = String(body.expense_date || todayISO()).slice(0, 10);
  const category = body.category || 'Khác';
  const title = String(body.title).trim();
  const note = String(body.note || '').trim();

  if (category === 'Lương GV') {
    const monthPrefix = expenseDate.slice(0, 7);
    const dup = db
      .prepare("SELECT id FROM expenses WHERE category = 'Lương GV' AND expense_date LIKE ? AND (title = ? OR (note != '' AND note = ?)) LIMIT 1")
      .get(`${monthPrefix}%`, title, note);
    if (dup) {
      return Response.json({ error: 'Khoản chi lương giáo viên này đã được chốt trong tháng rồi' }, { status: 400 });
    }
  }

  const info = db
    .prepare('INSERT INTO expenses (expense_date, category, department, title, amount, branch_id, note) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(
      expenseDate,
      category,
      body.department || 'Chung',
      title,
      amount,
      body.branch_id ? Number(body.branch_id) : null,
      note
    );
  return Response.json({ id: info.lastInsertRowid }, { status: 201 });
}
