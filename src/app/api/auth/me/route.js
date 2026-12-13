import { getSessionUser } from '../../../../lib/center-service.mjs';

export async function GET(req) {
  const user = await getSessionUser(req);
  return Response.json({ user });
}
