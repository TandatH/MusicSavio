import { getDb, getSettingsMap, requireApiUser } from '../../../lib/center-service.mjs';

export async function GET(req) {
  const auth = await requireApiUser(req);
  if (auth.error) return auth.error;
  return Response.json({ settings: await getSettingsMap() });
}

export async function PUT(req) {
  const auth = await requireApiUser(req, 'canManageUsers');
  if (auth.error) return auth.error;
  const db = await getDb();
  const body = await req.json();
  for (const [k, v] of Object.entries(body)) {
    await db.run(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
      k,
      String(v ?? '')
    );
  }
  return Response.json({ settings: await getSettingsMap(db) });
}
