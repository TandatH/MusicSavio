import { PERMISSION_CATALOG, getDb, hashPassword, requireApiUser } from '../../../../lib/center-service.mjs';

function sanitizePermissionsOverride(raw) {
  if (!raw || typeof raw !== 'object') return '';
  const validKeys = new Set(PERMISSION_CATALOG.map((p) => p.key));
  const clean = {};
  for (const [k, v] of Object.entries(raw)) {
    if (validKeys.has(k) && typeof v === 'boolean') clean[k] = v;
  }
  return Object.keys(clean).length > 0 ? JSON.stringify(clean) : '';
}

export async function PUT(req, { params }) {
  const auth = await requireApiUser(req, 'canManageUsers');
  if (auth.error) return auth.error;
  const { id } = await params;
  const userId = Number(id);
  const db = getDb();
  const body = await req.json();
  const ex = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!ex) return Response.json({ error: 'Không tìm thấy tài khoản' }, { status: 404 });

  const pwHash = body.password ? hashPassword(body.password) : ex.password_hash;
  const nextRole = body.role ?? ex.role;
  if (!['admin', 'staff', 'teacher'].includes(nextRole)) {
    return Response.json({ error: 'Quyền hạn không hợp lệ' }, { status: 400 });
  }
  const nextActive = body.active !== undefined ? (body.active ? 1 : 0) : ex.active;
  if (userId === auth.user.id) {
    if (!nextActive) {
      return Response.json({ error: 'Không thể tự khóa tài khoản đang đăng nhập' }, { status: 400 });
    }
    if (ex.role === 'admin' && nextRole !== 'admin') {
      return Response.json({ error: 'Không thể tự hạ quyền Admin của tài khoản đang đăng nhập' }, { status: 400 });
    }
  }
  if (ex.role === 'admin' && ex.active && (nextRole !== 'admin' || !nextActive)) {
    const otherAdmins = db
      .prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin' AND active = 1 AND id != ?")
      .get(userId).c;
    if (otherAdmins === 0) {
      return Response.json({ error: 'Hệ thống phải còn ít nhất 1 tài khoản Admin đang hoạt động' }, { status: 400 });
    }
  }

  const nextTeacherId = body.teacher_id !== undefined ? (body.teacher_id ? Number(body.teacher_id) : null) : ex.teacher_id;
  if (nextRole === 'teacher' && !nextTeacherId) {
    return Response.json({ error: 'Tài khoản Giáo viên bắt buộc phải liên kết với một hồ sơ Giáo viên' }, { status: 400 });
  }
  const nextScope = nextRole === 'admin' ? 'all' : (body.department_scope ?? ex.department_scope ?? 'Âm nhạc');
  const nextPermsJson =
    nextRole === 'admin'
      ? ''
      : body.permissions_override !== undefined
      ? sanitizePermissionsOverride(body.permissions_override)
      : ex.permissions_json || '';

  db.prepare(
    'UPDATE users SET full_name = ?, role = ?, department_scope = ?, teacher_id = ?, active = ?, password_hash = ?, permissions_json = ? WHERE id = ?'
  ).run(
    body.full_name ?? ex.full_name,
    nextRole,
    nextScope,
    nextRole === 'teacher' ? nextTeacherId : null,
    nextActive,
    pwHash,
    nextPermsJson,
    userId
  );
  return Response.json({ ok: true });
}

export async function DELETE(req, { params }) {
  const auth = await requireApiUser(req, 'canManageUsers');
  if (auth.error) return auth.error;
  const { id } = await params;
  const userId = Number(id);
  if (userId === auth.user.id) {
    return Response.json({ error: 'Không thể xóa tài khoản đang đăng nhập' }, { status: 400 });
  }
  const db = getDb();
  const target = db.prepare('SELECT id, role, active FROM users WHERE id = ?').get(userId);
  if (target && target.role === 'admin' && target.active) {
    const otherAdmins = db
      .prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin' AND active = 1 AND id != ?")
      .get(userId).c;
    if (otherAdmins === 0) {
      return Response.json({ error: 'Không thể xóa tài khoản Admin hoạt động duy nhất' }, { status: 400 });
    }
  }
  db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  return Response.json({ ok: true });
}
