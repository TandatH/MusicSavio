import { getDb, recalculateAllActiveEnrollments, requireApiUser } from '../../../../lib/center-service.mjs';

export async function DELETE(req, { params }) {
  const auth = await requireApiUser(req, 'canManageCourses');
  if (auth.error) return auth.error;
  try {
    const { id } = await params;
    const holidayId = Number(id);
    if (!Number.isInteger(holidayId) || holidayId <= 0) {
      return Response.json({ error: 'ID ngày lễ không hợp lệ' }, { status: 400 });
    }
    const db = await getDb();
    const recalc = await db.transaction(async (tx) => {
      await tx.run('DELETE FROM holidays WHERE id = ?', holidayId);
      return recalculateAllActiveEnrollments(tx);
    });
    return Response.json({ ok: true, recalc });
  } catch (err) {
    console.error('[DELETE /api/holidays/[id]] failed:', err);
    return Response.json(
      { error: err?.message || 'Không thể xóa ngày lễ. Vui lòng thử lại.' },
      { status: 500 }
    );
  }
}
