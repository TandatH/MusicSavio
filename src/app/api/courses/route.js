import { ensurePianoCatalogSynced, getDb, getEffectiveDept, requireApiUser } from '../../../lib/center-service.mjs';

export async function GET(req) {
  const auth = await requireApiUser(req);
  if (auth.error) return auth.error;
  const db = await getDb();
  await ensurePianoCatalogSynced(db);
  const { searchParams } = new URL(req.url);
  const forcedDept = getEffectiveDept(auth.user);
  const dept = forcedDept || searchParams.get('department') || '';
  const courses = dept
    ? (await db.all('SELECT * FROM courses WHERE active = 1 AND department = ? ORDER BY subject, name', dept))
    : (await db.all('SELECT * FROM courses WHERE active = 1 ORDER BY department, subject, name'));
  return Response.json({ courses, activeScope: forcedDept || 'all' });
}

export async function POST(req) {
  const auth = await requireApiUser(req, 'canManageCourses');
  if (auth.error) return auth.error;
  const db = await getDb();
  const body = await req.json();
  if (!body.name) return Response.json({ error: 'Vui lòng nhập tên khóa học' }, { status: 400 });
  const forcedDept = getEffectiveDept(auth.user);
  const info = await db.run(`INSERT INTO courses (name, department, subject, class_format, level, sessions_count, price, duration_minutes, description)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, body.name.trim(),
      'Âm nhạc',
      body.subject || 'Piano',
      body.class_format || 'Cá nhân',
      body.level || '',
      Math.max(1, Number(body.sessions_count) || 12),
      Math.max(0, Number(body.price) || 0),
      Math.max(15, Number(body.duration_minutes) || 60),
      body.description || '');
  return Response.json({ id: info.lastInsertRowid }, { status: 201 });
}
