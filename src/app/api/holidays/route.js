import { getDb, recalculateAllActiveEnrollments, requireApiUser } from '../../../lib/center-service.mjs';
import { expandHolidayDateRange } from '../../../../lib/schedule.mjs';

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
    const startDate = String(body.start_date || body.holiday_date || '').trim().slice(0, 10);
    const endDate = String(body.end_date || startDate).trim().slice(0, 10);
    const name = String(body.name || '').trim();
    if (!startDate || !name) {
      return Response.json({ error: 'Vui lòng chọn ngày bắt đầu nghỉ và nhập tên dịp lễ' }, { status: 400 });
    }
    let dates;
    try {
      dates = expandHolidayDateRange(startDate, endDate);
    } catch (rangeErr) {
      return Response.json({ error: rangeErr.message }, { status: 400 });
    }
    const branchId = body.branch_id ? Number(body.branch_id) : null;
    const recalc = await db.transaction(async (tx) => {
      const placeholders = dates.map(() => '(?, ?, ?)').join(', ');
      const values = [];
      for (const d of dates) {
        values.push(d, name, branchId);
      }
      await tx.run(
        `INSERT INTO holidays (holiday_date, name, branch_id) VALUES ${placeholders} ON CONFLICT (holiday_date) DO UPDATE SET name = excluded.name, branch_id = excluded.branch_id`,
        ...values
      );
      return recalculateAllActiveEnrollments(tx);
    });
    return Response.json(
      { ok: true, count: dates.length, start_date: startDate, end_date: endDate, dates, recalc },
      { status: 201 }
    );
  } catch (err) {
    console.error('[POST /api/holidays] failed:', err);
    return Response.json(
      { error: err?.message || 'Không thể lưu ngày lễ. Vui lòng thử lại.' },
      { status: 500 }
    );
  }
}

export async function DELETE(req) {
  const auth = await requireApiUser(req, 'canManageCourses');
  if (auth.error) return auth.error;
  try {
    let rawIds = [];
    const { searchParams } = new URL(req.url);
    const queryIds = searchParams.get('ids');
    if (queryIds) {
      rawIds = queryIds.split(',');
    } else {
      try {
        const body = await req.json();
        if (Array.isArray(body?.ids)) rawIds = body.ids;
      } catch {
        // empty body
      }
    }
    const ids = Array.from(
      new Set(rawIds.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0))
    );
    if (!ids.length) {
      return Response.json({ error: 'Danh sách ID ngày lễ không hợp lệ' }, { status: 400 });
    }
    const db = await getDb();
    const recalc = await db.transaction(async (tx) => {
      const placeholders = ids.map(() => '?').join(', ');
      await tx.run(`DELETE FROM holidays WHERE id IN (${placeholders})`, ...ids);
      return recalculateAllActiveEnrollments(tx);
    });
    return Response.json({ ok: true, deleted: ids.length, recalc });
  } catch (err) {
    console.error('[DELETE /api/holidays] failed:', err);
    return Response.json(
      { error: err?.message || 'Không thể xóa đợt nghỉ lễ. Vui lòng thử lại.' },
      { status: 500 }
    );
  }
}
