import { PERMISSION_CATALOG, ROLE_PERMISSIONS, SUPPORTED_BANKS, getDb, getEffectiveDept, getSettingsMap, requireApiUser } from '../../../lib/center-service.mjs';

export async function GET(req) {
  const auth = await requireApiUser(req);
  if (auth.error) return auth.error;
  const db = getDb();
  const forcedDept = getEffectiveDept(auth.user);

  const isTeacher = auth.user.role === 'teacher';
  const branchCols = isTeacher
    ? 'id, name, address, phone, latitude, longitude, gps_radius_m, strict_gps'
    : 'id, name, address, phone, qr_secret, latitude, longitude, gps_radius_m, strict_gps';
  const branches = db
    .prepare(`SELECT ${branchCols} FROM branches ORDER BY id ASC`)
    .all();

  const teachers = isTeacher
    ? auth.user.teacher_id
      ? db.prepare('SELECT id, full_name, short_name, department, branch_id, active FROM teachers WHERE id = ?').all(Number(auth.user.teacher_id))
      : []
    : forcedDept
    ? db.prepare("SELECT id, full_name, short_name, department, branch_id, active FROM teachers WHERE department IN (?, 'Cả hai') ORDER BY short_name ASC").all(forcedDept)
    : db.prepare('SELECT id, full_name, short_name, department, branch_id, active FROM teachers ORDER BY short_name ASC').all();

  const courses = isTeacher
    ? []
    : forcedDept
    ? db.prepare('SELECT * FROM courses WHERE active = 1 AND department = ? ORDER BY subject, name').all(forcedDept)
    : db.prepare('SELECT * FROM courses WHERE active = 1 ORDER BY department, subject, name').all();

  const curriculums = isTeacher
    ? []
    : db.prepare('SELECT id, name, department, stock FROM curriculums ORDER BY name ASC').all();

  const fullSettings = getSettingsMap(db);
  const settings = isTeacher
    ? {
        center_name: fullSettings.center_name || 'HAPPY DAYS',
        center_subtitle: fullSettings.center_subtitle || 'Trung tâm Âm nhạc Happy Days',
      }
    : fullSettings;
  return Response.json({
    branches,
    teachers,
    courses,
    curriculums,
    settings,
    activeScope: forcedDept || 'all',
    supportedBanks: isTeacher ? [] : SUPPORTED_BANKS,
    rolePermissions: ROLE_PERMISSIONS,
    permissionCatalog: PERMISSION_CATALOG,
  });
}
