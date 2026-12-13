import { getAppDb, isCloudflareWorkersRuntime, resolvePgConnectionString } from '../../../../lib/db-adapter.mjs';

export async function GET() {
  const pgConn = await resolvePgConnectionString();
  let hostInfo = null;
  if (pgConn) {
    try {
      const u = new URL(pgConn);
      hostInfo = { host: u.hostname, port: u.port || '5432', hasBracketsInPassword: u.password.includes('[') || u.password.includes('%5B') };
    } catch {
      hostInfo = { parseError: 'DATABASE_URL không đúng định dạng URL (kiểm tra ký tự đặc biệt trong mật khẩu)' };
    }
  }

  try {
    const db = await getAppDb();
    const row = await db.get('SELECT COUNT(*) as users_count FROM users');
    return Response.json({
      ok: true,
      runtime: isCloudflareWorkersRuntime() ? 'cloudflare-workers' : 'node',
      dialect: db.dialect,
      hasDatabaseUrl: Boolean(pgConn),
      hostInfo,
      usersCount: Number(row?.users_count || 0),
    });
  } catch (err) {
    return Response.json(
      {
        ok: false,
        runtime: isCloudflareWorkersRuntime() ? 'cloudflare-workers' : 'node',
        hasDatabaseUrl: Boolean(pgConn),
        hostInfo,
        error: err?.message || String(err),
      },
      { status: 500 }
    );
  }
}
