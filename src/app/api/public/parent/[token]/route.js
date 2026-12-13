import { getParentPortalData } from '../../../../../lib/center-service.mjs';

export async function GET(_req, { params }) {
  const { token } = await params;
  const data = await getParentPortalData(decodeURIComponent(token));
  if (!data) {
    return Response.json({ error: 'Không tìm thấy hồ sơ học viên hoặc liên kết đã thay đổi' }, { status: 404 });
  }
  return Response.json(data);
}
