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
  try {
    const db = await getDb();
    const body = await req.json();
    const holidayDate = String(body.holiday_date || '').trim().slice(0, 10);
    const name = String(body.name || '').trim();
    if (!holidayDate || !/^\d{4}-\d{2}-\d{2}$/.test(holidayDate) || !name) {
      return Response.json({ error: 'Vui lòng chọn ngày lễ hợp lệ và nhập tên' }, { status: 400 });
    }
    const branchId = body.branch_id ? Number(body.branch_id) : null;
    const recalc = await db.transaction(async (tx) => {
      await tx.run(
        'INSERT INTO holidays (holiday_date, name, branch_id) VALUES (?, ?, ?) ON CONFLICT (holiday_date) DO UPDATE SET name = excluded.name, branch_id = excluded.branch_id',
        holidayDate,
        name,
        branchId
      );
      return recalculateAllActiveEnrollments(tx);
    });
    return Response.json({ ok: true, recalc }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/holidays] failed:', err);
    return Response.json(
      { error: err?.message || 'Không thể lưu ngày lễ. Vui lòng thử lại.' },
      { status: 500 }
    );
  }
}
