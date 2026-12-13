import { ROLE_PERMISSIONS, createSessionToken, getDb, verifyPassword } from '../../../../lib/center-service.mjs';

export async function POST(req) {
  try {
    const db = await getDb();
    const body = await req.json();
    const username = String(body.username || '').trim();
    const password = String(body.password || '');
    const user = await db.get('SELECT * FROM users WHERE username = ?', username);
    if (!user || !user.active || !verifyPassword(password, user.password_hash)) {
      return Response.json({ error: 'Tên đăng nhập hoặc mật khẩu không đúng' }, { status: 401 });
    }
    const token = createSessionToken(user);
    return Response.json(
      {
        token,
        user: {
          id: user.id,
          username: user.username,
          full_name: user.full_name,
          role: user.role,
          department_scope: user.role === 'admin' ? 'all' : (user.department_scope || 'all'),
          teacher_id: user.teacher_id,
          permissions: ROLE_PERMISSIONS[user.role] || ROLE_PERMISSIONS.staff,
        },
      },
      {
        headers: {
          'Set-Cookie': `hd_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`,
        },
      }
    );
  } catch (err) {
    const msg = err?.message || String(err);
    const isConnErr = /Connection terminated|TLS|UnknownIssuer|timeout|HYPERDRIVE|ECONN/i.test(msg);
    return Response.json(
      {
        error: isConnErr
          ? `Không thể kết nối CSDL Supabase (${msg}). Vui lòng kiểm tra binding HYPERDRIVE trên Cloudflare Worker.`
          : msg,
      },
      { status: 500 }
    );
  }
}
