import { getDb, requireApiUser } from '../../../../lib/center-service.mjs';

export async function PUT(req, { params }) {
  const auth = await requireApiUser(req, 'canManageUsers');
  if (auth.error) return auth.error;
  const { id } = await params;
  const branchId = Number(id);
  const db = await getDb();
  const ex = await db.get('SELECT * FROM branches WHERE id = ?', branchId);
  if (!ex) return Response.json({ error: 'Không tìm thấy cơ sở' }, { status: 404 });

  const body = await req.json();
  const lat = body.latitude !== undefined ? (body.latitude === '' || body.latitude === null ? null : Number(body.latitude)) : ex.latitude;
  const lng = body.longitude !== undefined ? (body.longitude === '' || body.longitude === null ? null : Number(body.longitude)) : ex.longitude;

  await db.run('UPDATE branches SET name = ?, address = ?, phone = ?, latitude = ?, longitude = ?, gps_radius_m = ?, strict_gps = ? WHERE id = ?', body.name ?? ex.name,
    body.address ?? ex.address,
    body.phone ?? ex.phone,
    lat,
    lng,
    Math.max(20, Number(body.gps_radius_m ?? ex.gps_radius_m) || 150),
    body.strict_gps !== undefined ? (body.strict_gps ? 1 : 0) : ex.strict_gps,
    branchId);

  return Response.json({ ok: true });
}
