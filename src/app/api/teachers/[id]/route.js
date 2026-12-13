import { getDb, requireApiUser } from '../../../../lib/center-service.mjs';

export async function PUT(req, { params }) {
  const auth = await requireApiUser(req, 'canManageTeachers');
  if (auth.error) return auth.error;
  const { id } = await params;
  const db = getDb();
  const body = await req.json();
  const ex = db.prepare('SELECT * FROM teachers WHERE id = ?').get(Number(id));
  if (!ex) return Response.json({ error: 'Không tìm thấy giáo viên' }, { status: 404 });

  db.prepare(
    `UPDATE teachers SET full_name=?, short_name=?, department=?, subjects=?, phone=?, email=?,
     work_days=?, periods_note=?, pay_type=?, rate_amount=?, rate_2hv=?, rate_group=?, work_history=?, branch_id=?, active=? WHERE id=?`
  ).run(
    body.full_name ?? ex.full_name,
    body.short_name ?? ex.short_name,
    body.department ?? ex.department,
    body.subjects ?? ex.subjects,
    body.phone ?? ex.phone,
    body.email ?? ex.email,
    body.work_days ?? ex.work_days,
    body.periods_note ?? ex.periods_note,
    body.pay_type ?? ex.pay_type,
    Number(body.rate_amount ?? ex.rate_amount),
    Number(body.rate_2hv ?? ex.rate_2hv ?? 0),
    Number(body.rate_group ?? ex.rate_group ?? 0),
    body.work_history ?? ex.work_history,
    body.branch_id ? Number(body.branch_id) : ex.branch_id,
    body.active !== undefined ? (body.active ? 1 : 0) : ex.active,
    Number(id)
  );
  return Response.json({ ok: true });
}

export async function DELETE(req, { params }) {
  const auth = await requireApiUser(req, 'canManageTeachers');
  if (auth.error) return auth.error;
  const { id } = await params;
  const db = getDb();
  db.prepare('DELETE FROM teachers WHERE id = ?').run(Number(id));
  return Response.json({ ok: true });
}
