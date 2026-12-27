import {
  EXCEL_IMPORT_MODULES,
  importStudentsFromExcelBuffer,
  normalizeTemplateModule,
  requireApiUser,
} from '../../../../lib/center-service.mjs';

export async function POST(req) {
  try {
    const { searchParams } = new URL(req.url);
    const queryModule = searchParams.get('module') || '';
    const formData = await req.formData();
    const rawModule = formData.get('module') || queryModule || 'all';
    const moduleKey = normalizeTemplateModule(rawModule);
    const modMeta = EXCEL_IMPORT_MODULES[moduleKey] || EXCEL_IMPORT_MODULES.all;

    const auth = await requireApiUser(req, modMeta.permission || 'canManageStudents');
    if (auth.error) return auth.error;

    const file = formData.get('file');
    if (!file || typeof file.arrayBuffer !== 'function') {
      return Response.json({ error: 'Vui lòng chọn file Excel (.xlsx)' }, { status: 400 });
    }

    const buf = Buffer.from(await file.arrayBuffer());
    if (!buf.length) {
      return Response.json({ error: 'File Excel rỗng, vui lòng kiểm tra lại.' }, { status: 400 });
    }
    const canImportTeachers = auth.user.role === 'admin' || Boolean(auth.user.permissions?.canManageTeachers);
    const result = await importStudentsFromExcelBuffer(buf, {
      module: moduleKey,
      allowTeachers: canImportTeachers,
    });
    return Response.json(result);
  } catch (err) {
    return Response.json(
      { error: err?.message || 'Không thể đọc file Excel. Vui lòng kiểm tra đúng file mẫu .xlsx.' },
      { status: 400 }
    );
  }
}
