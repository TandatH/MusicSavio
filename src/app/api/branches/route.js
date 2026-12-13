import { generatePortalToken, getDb, requireApiUser } from '../../../lib/center-service.mjs';

export async function POST(req) {
  const auth = await requireApiUser(req, 'canManageUsers');
  if (auth.error) return auth.error;
  const db = getDb();
  const body = await req.json();
  const name = String(body.name || '').trim();
  if (!name) return Response.json({ error: 'Tên cơ sở không được để trống' }, { status: 400 });

  const secret = generatePortalToken('QR').toUpperCase();
  const lat = body.latitude !== '' && body.latitude != null ? Number(body.latitude) : null;
  const lng = body.longitude !== '' && body.longitude != null ? Number(body.longitude) : null;
  const radius = Math.max(20, Number(body.gps_radius_m) || 150);
  const strict = body.strict_gps ? 1 : 0;

  const info = db
    .prepare(
      'INSERT INTO branches (name, address, phone, qr_secret, latitude, longitude, gps_radius_m, strict_gps) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(name, body.address || '', body.phone || '', secret, lat, lng, radius, strict);
  return Response.json({ id: info.lastInsertRowid, name, qr_secret: secret }, { status: 201 });
}
