import { getDb, recalculateAllActiveEnrollments, requireApiUser } from '../../../lib/center-service.mjs';

export async function GET(req) {
  const auth = await requireApiUser(req);
  if (auth.error) return auth.error;
  const db = await getDb();
  const holidays = await db.all(
    'SELECT h.*, b.name as branch_name FROM holidays h LEFT JOIN branches b ON b.id = h.branch_id ORDER BY h.holiday_date ASC'
  );
  return Response.json({ holidays });
}

export async function POST(req) {
  const auth = await requireApiUser(req, 'canManageCourses');
  if (auth.error) return auth.error;
  const db = await getDb();
  const body = await req.json();
  if (!body.holiday_date || !body.name) {
    return Response.json({ error: 'Vui lòng chọn ngày lễ và nhập tên' }, { status: 400 });
  }
  await db.run(
    'INSERT INTO holidays (holiday_date, name, branch_id) VALUES (?, ?, ?) ON CONFLICT (holiday_date) DO UPDATE SET name = excluded.name, branch_id = excluded.branch_id',
    String(body.holiday_date).slice(0, 10),
    body.name.trim(),
    body.branch_id ? Number(body.branch_id) : null
  );
  await recalculateAllActiveEnrollments(db);
  return Response.json({ ok: true }, { status: 201 });
}
