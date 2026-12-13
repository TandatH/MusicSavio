import {
  PERMISSION_CATALOG,
  getDb,
  getRolePermissionOverrides,
  hashPassword,
  parseUserPermissionsOverride,
  requireApiUser,
  resolveEffectivePermissions,
} from '../../../lib/center-service.mjs';

function sanitizePermissionsOverride(raw) {
  if (!raw || typeof raw !== 'object') return '';
  const validKeys = new Set(PERMISSION_CATALOG.map((p) => p.key));
  const clean = {};
  for (const [k, v] of Object.entries(raw)) {
    if (validKeys.has(k) && typeof v === 'boolean') clean[k] = v;
  }
  return Object.keys(clean).length > 0 ? JSON.stringify(clean) : '';
}

export async function GET(req) {
  const auth = await requireApiUser(req, 'canManageUsers');
  if (auth.error) return auth.error;
  const db = getDb();
  const roleOverrides = getRolePermissionOverrides(db);
  const rows = db
    .prepare('SELECT id, username, full_name, role, department_scope, teacher_id, active, permissions_json, created_at FROM users ORDER BY id ASC')
    .all();
  const users = rows.map((u) => {
    const userOverride = parseUserPermissionsOverride(u.permissions_json);
    return {
      ...u,
      permissions_override: userOverride,
      effective_permissions: resolveEffectivePermissions(u.role, roleOverrides, userOverride),
    };
  });
  return Response.json({ users });
}

export async function POST(req) {
  const auth = await requireApiUser(req, 'canManageUsers');
  if (auth.error) return auth.error;
  const db = getDb();
  const body = await req.json();
  if (!body.username || !body.password || !body.full_name) {
    return Response.json({ error: 'Vui lòng nhập đầy đủ tên đăng nhập, mật khẩu và họ tên' }, { status: 400 });
  }
  const role = body.role || 'staff';
  if (!['admin', 'staff', 'teacher'].includes(role)) {
    return Response.json({ error: 'Quyền hạn không hợp lệ' }, { status: 400 });
  }
  const teacherId = body.teacher_id ? Number(body.teacher_id) : null;
  if (role === 'teacher' && !teacherId) {
    return Response.json({ error: 'Tài khoản Giáo viên bắt buộc phải liên kết với một hồ sơ Giáo viên' }, { status: 400 });
  }
  const username = body.username.trim();
  const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (existing) {
    return Response.json({ error: `Tên đăng nhập "${username}" đã tồn tại` }, { status: 400 });
  }
  const scope = role === 'admin' ? 'all' : (body.department_scope || 'Âm nhạc');
  const permsJson = role === 'admin' ? '' : sanitizePermissionsOverride(body.permissions_override);
  const info = db
    .prepare('INSERT INTO users (username, password_hash, full_name, role, department_scope, teacher_id, permissions_json) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(
      username,
      hashPassword(body.password),
      body.full_name.trim(),
      role,
      scope,
      role === 'teacher' ? teacherId : null,
      permsJson
    );
  return Response.json({ id: info.lastInsertRowid }, { status: 201 });
}
