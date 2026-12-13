import { getDb, getEffectiveDept, requireApiUser, todayISO } from '../../../lib/center-service.mjs';

export async function GET(req) {
  const auth = await requireApiUser(req);
  if (auth.error) return auth.error;
  const db = getDb();
  const forcedDept = getEffectiveDept(auth.user);
  const rows = forcedDept
    ? db.prepare('SELECT * FROM curriculums WHERE department = ? ORDER BY name').all(forcedDept)
    : db.prepare('SELECT * FROM curriculums ORDER BY department, name').all();
  return Response.json({ curriculums: rows, activeScope: forcedDept || 'all' });
}

export async function POST(req) {
  const auth = await requireApiUser(req, 'canManageFinance');
  if (auth.error) return auth.error;
  const db = getDb();
  const body = await req.json();
  if (!body.name) return Response.json({ error: 'Vui lòng nhập tên giáo trình' }, { status: 400 });

  const qtyIn = Math.max(0, Number(body.qty_in) || 0);
  const qtySold = Math.max(0, Number(body.qty_sold) || 0);
  const stock = body.stock !== undefined ? Number(body.stock) : Math.max(0, qtyIn - qtySold);

  const info = db
    .prepare(
      `INSERT INTO curriculums (name, department, import_date, cost_price, sell_price, qty_in, qty_sold, stock, min_stock, branch_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      body.name.trim(),
      body.department || 'Âm nhạc',
      body.import_date || todayISO(),
      Number(body.cost_price) || 0,
      Number(body.sell_price) || 0,
      qtyIn,
      qtySold,
      stock,
      Number(body.min_stock) || 5,
      body.branch_name || 'Happy Days'
    );
  return Response.json({ id: info.lastInsertRowid }, { status: 201 });
}
