import { PERMISSION_CATALOG, PIANO_CURRICULUMS, ROLE_PERMISSIONS, SUPPORTED_BANKS, ensurePianoCatalogSynced, getDb, getEffectiveDept, getSettingsMap, requireApiUser } from '../../../lib/center-service.mjs';

export async function GET(req) {
  const auth = await requireApiUser(req);
  if (auth.error) return auth.error;
  const db = await getDb();
  await ensurePianoCatalogSynced(db);
  const forcedDept = getEffectiveDept(auth.user);

  const isTeacher = auth.user.role === 'teacher';
  const branchCols = isTeacher
    ? 'id, name, address, phone, latitude, longitude, gps_radius_m, strict_gps'
    : 'id, name, address, phone, qr_secret, latitude, longitude, gps_radius_m, strict_gps';
  const branches = await db.all(`SELECT ${branchCols} FROM branches ORDER BY id ASC`);

  const teachers = isTeacher
    ? auth.user.teacher_id
      ? (await db.all('SELECT id, full_name, short_name, department, branch_id, active FROM teachers WHERE id = ?', Number(auth.user.teacher_id)))
      : []
    : forcedDept
    ? (await db.all("SELECT id, full_name, short_name, department, branch_id, active FROM teachers WHERE department IN (?, 'Cả hai') ORDER BY short_name ASC", forcedDept))
    : (await db.all('SELECT id, full_name, short_name, department, branch_id, active FROM teachers ORDER BY short_name ASC'));

  const courses = isTeacher
    ? []
    : forcedDept
    ? (await db.all('SELECT * FROM courses WHERE active = 1 AND department = ? ORDER BY subject, name', forcedDept))
    : (await db.all('SELECT * FROM courses WHERE active = 1 ORDER BY department, subject, name'));

  const curriculums = isTeacher
    ? []
    : (await db.all('SELECT id, name, department, stock FROM curriculums ORDER BY name ASC'));

  const fullSettings = await getSettingsMap(db);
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
    pianoCurriculums: isTeacher ? [] : PIANO_CURRICULUMS,
    settings,
    activeScope: forcedDept || 'all',
    supportedBanks: isTeacher ? [] : SUPPORTED_BANKS,
    rolePermissions: ROLE_PERMISSIONS,
    permissionCatalog: PERMISSION_CATALOG,
  });
}
