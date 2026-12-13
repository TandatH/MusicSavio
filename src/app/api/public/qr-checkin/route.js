import { enrichCheckinsWithShiftStatus, evaluateCheckinGps, getDb, getSessionUser, getTeacherScopeId, nowTimeHM, todayISO } from '../../../../lib/center-service.mjs';

export async function POST(req) {
  const db = getDb();
  const sessionUser = await getSessionUser(req);
  const body = await req.json();
  const teacherId = Number(body.teacher_id);
  const qrSecret = String(body.qr_secret || '').trim();
  const action = body.action === 'checkout' ? 'checkout' : 'checkin';
  if (!teacherId) return Response.json({ error: 'Vui lòng chọn giáo viên' }, { status: 400 });

  if (sessionUser?.role === 'teacher') {
    const scopeId = getTeacherScopeId(sessionUser);
    if (teacherId !== scopeId) {
      return Response.json({ error: 'Giáo viên chỉ được chấm công cho chính tài khoản của mình' }, { status: 403 });
    }
  }

  // Teachers no longer self-report session counts; shifts are computed from actual class attendance
  const isTeacherCaller = !sessionUser || sessionUser.role === 'teacher';
  const boundedSessions = isTeacherCaller ? 0 : Math.min(12, Math.max(0, Number(body.sessions_taught) || 0));

  const branch = db.prepare('SELECT * FROM branches WHERE qr_secret = ?').get(qrSecret);
  if (!branch) return Response.json({ error: 'Mã QR cơ sở không hợp lệ' }, { status: 400 });

  const gps = evaluateCheckinGps(branch, {
    latitude: body.latitude,
    longitude: body.longitude,
    accuracy_m: body.accuracy_m,
  });

  if (branch.strict_gps && branch.latitude != null && branch.longitude != null) {
    if (!gps.hasTeacherGps) {
      return Response.json(
        { error: 'Cơ sở yêu cầu bật định vị GPS trên điện thoại/trình duyệt để chấm công.' },
        { status: 403 }
      );
    }
    if (gps.location_status === 'Ngoài phạm vi') {
      return Response.json(
        {
          error: `Vị trí hiện tại cách ${branch.name} ${gps.distance_m}m (vượt bán kính cho phép ${branch.gps_radius_m}m). Vui lòng lại gần cơ sở để chấm công.`,
        },
        { status: 403 }
      );
    }
  }

  const date = todayISO();
  const time = nowTimeHM();

  if (action === 'checkout') {
    const existing = db
      .prepare('SELECT * FROM teacher_checkins WHERE teacher_id = ? AND checkin_date = ? ORDER BY id DESC LIMIT 1')
      .get(teacherId, date);
    if (!existing) return Response.json({ error: 'Chưa có lượt check-in hôm nay để check-out' }, { status: 400 });
    db.prepare(
      `UPDATE teacher_checkins
       SET checkout_time = ?, sessions_taught = ?, note = ?,
           latitude = COALESCE(?, latitude), longitude = COALESCE(?, longitude),
           accuracy_m = COALESCE(?, accuracy_m), distance_m = COALESCE(?, distance_m),
           location_status = CASE WHEN ? IS NOT NULL THEN ? ELSE location_status END
       WHERE id = ?`
    ).run(
      time,
      isTeacherCaller ? existing.sessions_taught : (Number(body.sessions_taught) || existing.sessions_taught),
      body.note ? String(body.note).trim() : existing.note,
      gps.latitude,
      gps.longitude,
      gps.accuracy_m,
      gps.distance_m,
      gps.latitude,
      gps.location_status,
      existing.id
    );
    const updatedRow = db.prepare('SELECT * FROM teacher_checkins WHERE id = ?').get(existing.id);
    const [enriched] = enrichCheckinsWithShiftStatus(db, [updatedRow]);
    return Response.json({
      ok: true,
      action: 'checkout',
      time,
      branch: branch.name,
      shift_status: enriched?.shift_status || 'Đã check-out',
      early_leave_minutes: enriched?.early_leave_minutes || 0,
      ...gps,
    });
  }

  db.prepare(
    `INSERT INTO teacher_checkins (
       teacher_id, branch_id, checkin_date, checkin_time, sessions_taught, method, note,
       latitude, longitude, accuracy_m, distance_m, location_status
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    teacherId,
    branch.id,
    date,
    time,
    boundedSessions,
    gps.hasTeacherGps ? 'QR + GPS' : 'QR',
    body.note || 'Check-in QR',
    gps.latitude,
    gps.longitude,
    gps.accuracy_m,
    gps.distance_m,
    gps.location_status
  );

  return Response.json({
    ok: true,
    action: 'checkin',
    time,
    branch: branch.name,
    ...gps,
  });
}
