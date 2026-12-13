import { getDashboardData, requireApiUser } from '../../../lib/center-service.mjs';

export async function GET(req) {
  const auth = await requireApiUser(req);
  if (auth.error) return auth.error;
  const { searchParams } = new URL(req.url);
  const dept = searchParams.get('department') || '';
  return Response.json(await getDashboardData(auth.user, dept));
}
