import { getDb, getSettingsMap, requireApiUser } from '../../../lib/center-service.mjs';

export async function GET(req) {
  const auth = await requireApiUser(req);
  if (auth.error) return auth.error;
  return Response.json({ settings: getSettingsMap() });
}

export async function PUT(req) {
  const auth = await requireApiUser(req, 'canManageUsers');
  if (auth.error) return auth.error;
  const db = getDb();
  const body = await req.json();
  const upsert = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(body)) {
    upsert.run(k, String(v ?? ''));
  }
  return Response.json({ settings: getSettingsMap(db) });
}
