import {
  PERMISSION_CATALOG,
  ROLE_PERMISSIONS,
  getDb,
  getRolePermissionOverrides,
  requireApiUser,
  resolveEffectivePermissions,
} from '../../../lib/center-service.mjs';

export async function GET(req) {
  const auth = await requireApiUser(req, 'canManageUsers');
  if (auth.error) return auth.error;
  const db = await getDb();
  const overrides = await getRolePermissionOverrides(db);
  return Response.json({
    catalog: PERMISSION_CATALOG,
    defaults: ROLE_PERMISSIONS,
    overrides,
    effective: {
      admin: resolveEffectivePermissions('admin', overrides),
      staff: resolveEffectivePermissions('staff', overrides),
      teacher: resolveEffectivePermissions('teacher', overrides),
    },
  });
}

export async function PUT(req) {
  const auth = await requireApiUser(req, 'canManageUsers');
  if (auth.error) return auth.error;
  const db = await getDb();
  const body = await req.json();

  if (body.reset) {
    await db.run("DELETE FROM settings WHERE key = 'role_permissions_override'");
    return Response.json({
      ok: true,
      overrides: {},
      effective: {
        admin: resolveEffectivePermissions('admin', {}),
        staff: resolveEffectivePermissions('staff', {}),
        teacher: resolveEffectivePermissions('teacher', {}),
      },
    });
  }

  const current = await getRolePermissionOverrides(db);
  const next = { ...current };
  const validKeys = new Set(PERMISSION_CATALOG.map((p) => p.key));

  for (const role of ['staff', 'teacher']) {
    if (body[role] && typeof body[role] === 'object') {
      const clean = {};
      for (const [k, v] of Object.entries(body[role])) {
        if (validKeys.has(k) && typeof v === 'boolean') {
          clean[k] = v;
        }
      }
      next[role] = clean;
    }
  }

  await db.run(
    "INSERT INTO settings (key, value) VALUES ('role_permissions_override', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
    JSON.stringify(next)
  );

  return Response.json({
    ok: true,
    overrides: next,
    effective: {
      admin: resolveEffectivePermissions('admin', next),
      staff: resolveEffectivePermissions('staff', next),
      teacher: resolveEffectivePermissions('teacher', next),
    },
  });
}
