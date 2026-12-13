import { getDb, hashPassword, requireApiUser, verifyPassword } from '../../../../lib/center-service.mjs';

export async function POST(req) {
  const auth = await requireApiUser(req);
  if (auth.error) return auth.error;
  const body = await req.json();
  const currentPassword = String(body.current_password || '');
  const newPassword = String(body.new_password || '');
  if (newPassword.length < 4) {
    return Response.json({ error: 'Mật khẩu mới cần ít nhất 4 ký tự' }, { status: 400 });
  }

  const db = await getDb();
  const row = await db.get('SELECT * FROM users WHERE id = ?', auth.user.id);
  if (!row || !verifyPassword(currentPassword, row.password_hash)) {
    return Response.json({ error: 'Mật khẩu hiện tại không đúng' }, { status: 400 });
  }
  await db.run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(newPassword), auth.user.id);
  return Response.json({ ok: true });
}
