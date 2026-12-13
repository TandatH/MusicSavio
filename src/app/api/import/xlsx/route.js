import { importStudentsFromExcelBuffer, requireApiUser } from '../../../../lib/center-service.mjs';

export async function POST(req) {
  const auth = await requireApiUser(req, 'canManageStudents');
  if (auth.error) return auth.error;
  const formData = await req.formData();
  const file = formData.get('file');
  if (!file || typeof file.arrayBuffer !== 'function') {
    return Response.json({ error: 'Vui lòng chọn file Excel (.xlsx)' }, { status: 400 });
  }
  const buf = Buffer.from(await file.arrayBuffer());
  const result = await importStudentsFromExcelBuffer(buf, { allowTeachers: auth.user.role === 'admin' });
  return Response.json(result);
}
