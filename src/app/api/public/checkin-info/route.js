import { getDb, getSessionUser, nowTimeHM, todayISO } from '../../../../lib/center-service.mjs';

export async function GET(req) {
  const db = await getDb();
  const sessionUser = await getSessionUser(req);
  const { searchParams } = new URL(req.url);
  const code = searchParams.get('code') || '';
  const today = todayISO();
  const cols = 'id, name, address, latitude, longitude, gps_radius_m, strict_gps';
  const branch = code
    ? (await db.get(`SELECT ${cols} FROM branches WHERE qr_secret = ?`, code)) || null
    : null;
  const teachers = await db.all('SELECT id, full_name, short_name, department, branch_id FROM teachers WHERE active = 1 ORDER BY short_name ASC');
  const branches = await db.all(`SELECT ${cols} FROM branches ORDER BY id ASC`);

  const openRows = await db.all(`SELECT id, teacher_id, branch_id, checkin_time, sessions_taught
       FROM teacher_checkins
       WHERE checkin_date = ? AND (checkout_time IS NULL OR checkout_time = '')
       ORDER BY id DESC`, today);

  const openCheckinsByTeacher = {};
  for (const row of openRows) {
    if (!openCheckinsByTeacher[row.teacher_id]) {
      openCheckinsByTeacher[row.teacher_id] = row;
    }
  }

  const loggedInTeacher = sessionUser?.teacher_id
    ? teachers.find((t) => Number(t.id) === Number(sessionUser.teacher_id)) || null
    : null;

  return Response.json({
    branch,
    branches,
    teachers,
    loggedInTeacher,
    openCheckinsByTeacher,
    today,
    nowTime: nowTimeHM(),
  });
}
