import { checkCandidateConflicts, requireApiUser } from '../../../../lib/center-service.mjs';

export async function POST(req) {
  const auth = await requireApiUser(req);
  if (auth.error) return auth.error;
  const body = await req.json();
  const conflicts = await checkCandidateConflicts(body);
  return Response.json({ conflicts });
}
