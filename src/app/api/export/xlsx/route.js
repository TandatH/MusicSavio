import {
  buildFilteredStudentsExcelBuffer,
  buildStyledExcelBuffer,
  getDb,
  getEnrichedStudentsForUser,
  requireApiUser,
  todayISO,
} from '../../../../lib/center-service.mjs';

export async function GET(req) {
  const auth = await requireApiUser(req, 'canExport');
  if (auth.error) return auth.error;

  const { searchParams } = new URL(req.url);
  const isFilteredView = searchParams.get('filtered') === '1';

  if (isFilteredView) {
    const db = await getDb();
    const students = await getEnrichedStudentsForUser(db, auth.user, {
      q: searchParams.get('q') || '',
      department: searchParams.get('department') || '',
      branch_id: searchParams.get('branch_id') || '',
      status: searchParams.get('status') || '',
      birth_year: searchParams.get('birth_year') || '',
      subject: searchParams.get('subject') || '',
      class_format: searchParams.get('class_format') || '',
      level: searchParams.get('level') || '',
      curriculum: searchParams.get('curriculum') || '',
      religion: searchParams.get('religion') || '',
      gender: searchParams.get('gender') || '',
      teacher: searchParams.get('teacher') || '',
      study_days: searchParams.get('study_days') || '',
      has_discount: searchParams.get('has_discount') || '',
      remaining_filter: searchParams.get('remaining_filter') || '',
      sort_by: searchParams.get('sort_by') || 'id',
      sort_dir: searchParams.get('sort_dir') || 'desc',
    });
    const buf = buildFilteredStudentsExcelBuffer(students);
    return new Response(buf, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="DS-Hoc-Vien-Happy-Days-${todayISO()}.xlsx"`,
      },
    });
  }

  const buf = await buildStyledExcelBuffer('export');
  return new Response(buf, {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="Bao-Cao-Happy-Days-${todayISO()}.xlsx"`,
    },
  });
}
