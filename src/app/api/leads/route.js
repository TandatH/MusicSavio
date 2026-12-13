import { getDb, getEffectiveDept, requireApiUser } from '../../../lib/center-service.mjs';

export async function GET(req) {
  const auth = await requireApiUser(req, 'canManageLeads');
  if (auth.error) return auth.error;
  const db = getDb();
  const { searchParams } = new URL(req.url);
  const forcedDept = getEffectiveDept(auth.user);
  const dept = forcedDept || searchParams.get('department') || '';
  const status = searchParams.get('status') || '';

  const rows = db.prepare('SELECT * FROM leads ORDER BY id DESC').all();
  const leads = rows.filter((l) => {
    if (dept && l.department !== dept) return false;
    if (status && l.status !== status) return false;
    return true;
  });

  return Response.json({ leads, activeScope: forcedDept || 'all' });
}
