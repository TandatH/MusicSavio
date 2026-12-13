import { getDb } from '../../../../lib/center-service.mjs';
import { createTrialLead } from '../../../../../lib/lead-adapter.mjs';
import { checkRateLimit } from '../../../../../lib/rate-limit.mjs';

export async function POST(req) {
  const ip =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip') ||
    'local-client';

  const rl = checkRateLimit(`public-leads:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return Response.json(
      { error: `Bạn gửi quá nhiều yêu cầu liên tiếp. Vui lòng thử lại sau ${rl.retryAfterSec} giây.` },
      { status: 429 }
    );
  }

  let body = {};
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Dữ liệu gửi lên không hợp lệ.' }, { status: 400 });
  }

  const db = await getDb();
  const res = await createTrialLead(db, body);

  if (res.honeypotTriggered) {
    return Response.json({ ok: false, error: 'Yêu cầu không hợp lệ.' }, { status: 400 });
  }

  if (!res.ok) {
    return Response.json(
      { error: Object.values(res.errors)[0] || 'Vui lòng kiểm tra lại thông tin.', errors: res.errors },
      { status: 400 }
    );
  }

  return Response.json({
    ok: true,
    lead: {
      id: res.lead.id,
      divisionId: res.lead.division_id,
      department: res.lead.department,
      courseName: res.lead.course_name,
      consent: Boolean(res.lead.consent),
    },
    delivery: res.delivery,
  });
}
