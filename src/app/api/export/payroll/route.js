import { buildStyledExcelBuffer, requireApiUser, todayISO } from '../../../../lib/center-service.mjs';

export async function GET(req) {
  const auth = await requireApiUser(req, 'canManageTeachers');
  if (auth.error) return auth.error;
  const { searchParams } = new URL(req.url);
  const month = String(searchParams.get('month') || todayISO().slice(0, 7)).slice(0, 7);
  const teacherId = searchParams.get('teacher_id') || '';

  const args = teacherId ? [month, String(Number(teacherId))] : [month];
  const buf = await buildStyledExcelBuffer('payroll', args);
  const filename = teacherId ? `Bang-Luong-GV-${teacherId}-${month}.xlsx` : `Bang-Luong-Giao-Vien-Happy-Days-${month}.xlsx`;

  return new Response(buf, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
}
