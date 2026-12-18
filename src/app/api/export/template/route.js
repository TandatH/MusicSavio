import {
  EXCEL_IMPORT_MODULES,
  buildStyledExcelBuffer,
  normalizeTemplateModule,
  requireApiUser,
} from '../../../../lib/center-service.mjs';

export async function GET(req) {
  const auth = await requireApiUser(req);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(req.url);
  const moduleKey = normalizeTemplateModule(searchParams.get('module') || 'all');
  const modMeta = EXCEL_IMPORT_MODULES[moduleKey] || EXCEL_IMPORT_MODULES.all;

  const buf = await buildStyledExcelBuffer('template', [moduleKey]);
  return new Response(buf, {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${modMeta.filename}"`,
    },
  });
}
