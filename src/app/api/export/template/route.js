import { buildStyledExcelBuffer, requireApiUser } from '../../../../lib/center-service.mjs';

export async function GET(req) {
  const auth = await requireApiUser(req);
  if (auth.error) return auth.error;
  const buf = await buildStyledExcelBuffer('template');
  return new Response(buf, {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="Mau-Import-Happy-Days.xlsx"',
    },
  });
}
