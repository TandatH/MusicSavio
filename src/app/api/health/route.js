import { getAppDb, isCloudflareWorkersRuntime, resolvePgConnectionInfo } from '../../../../lib/db-adapter.mjs';

export async function GET() {
  const pgInfo = await resolvePgConnectionInfo();
  let hostInfo = null;
  if (pgInfo.connectionString) {
    try {
      const u = new URL(pgInfo.connectionString);
      hostInfo = {
        host: u.hostname,
        port: u.port || '5432',
        hasBracketsInPassword: u.password.includes('[') || u.password.includes('%5B'),
      };
    } catch {
      hostInfo = { parseError: 'Chuỗi kết nối không đúng định dạng URL' };
    }
  }

  try {
    const db = await getAppDb();
    const row = await db.get('SELECT COUNT(*) as users_count FROM users');
    return Response.json({
      ok: true,
      runtime: isCloudflareWorkersRuntime() ? 'cloudflare-workers' : 'node',
      dialect: db.dialect,
      connectionSource: pgInfo.source,
      isHyperdrive: pgInfo.isHyperdrive,
      hostInfo,
      usersCount: Number(row?.users_count || 0),
    });
  } catch (err) {
    return Response.json(
      {
        ok: false,
        runtime: isCloudflareWorkersRuntime() ? 'cloudflare-workers' : 'node',
        connectionSource: pgInfo.source,
        isHyperdrive: pgInfo.isHyperdrive,
        hostInfo,
        error: err?.message || String(err),
      },
      { status: 500 }
    );
  }
}
