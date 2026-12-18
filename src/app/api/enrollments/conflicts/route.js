import { calculateCourseSchedule, checkCandidateConflicts, getDb, requireApiUser } from '../../../../lib/center-service.mjs';

export async function POST(req) {
  const auth = await requireApiUser(req);
  if (auth.error) return auth.error;
  const body = await req.json();
  const candidate = { ...body };
  if (candidate.start_date && !candidate.expected_end_date && candidate.study_days) {
    const db = await getDb();
    const branchId = candidate.branch_id ? Number(candidate.branch_id) : 1;
    const holidays = (await db.all('SELECT holiday_date FROM holidays WHERE branch_id IS NULL OR branch_id = ?', branchId)).map(
      (h) => h.holiday_date
    );
    const { expectedEndDate } = calculateCourseSchedule({
      startDate: candidate.start_date,
      studyDays: candidate.study_days,
      totalSessions: Math.max(1, Number(candidate.total_sessions) || 12),
      holidays,
      excusedCount: 0,
    });
    candidate.expected_end_date = expectedEndDate;
  }
  const conflicts = await checkCandidateConflicts(candidate);
  return Response.json({ conflicts });
}
