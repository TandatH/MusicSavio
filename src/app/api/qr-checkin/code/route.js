import { generateQrSvg, getDb, requireApiUser } from '../../../../lib/center-service.mjs';

export async function GET(req) {
  const auth = await requireApiUser(req);
  if (auth.error) return auth.error;
  if (auth.user.role === 'teacher') {
    return Response.json({ error: 'Giáo viên vui lòng dùng Camera quét bảng mã QR dán tại cơ sở' }, { status: 403 });
  }
  const db = await getDb();
  const { searchParams } = new URL(req.url);
  const branchId = Number(searchParams.get('branch_id')) || 1;
  const branch = await db.get('SELECT * FROM branches WHERE id = ?', branchId) || (await db.get('SELECT * FROM branches LIMIT 1'));
  const host = req.headers.get('host') || 'localhost:3000';
  const proto = req.headers.get('x-forwarded-proto') || 'http';
  const checkinUrl = `${proto}://${host}/checkin?code=${encodeURIComponent(branch.qr_secret)}`;
  const svg = generateQrSvg(checkinUrl, { sizePx: 230, margin: 2 });
  return Response.json({ branch, checkinUrl, svg });
}
