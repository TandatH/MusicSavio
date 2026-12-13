import { generatePortalToken, getDb, logStudentHistory, requireApiUser } from '../../../../lib/center-service.mjs';

export async function PUT(req, { params }) {
  const auth = await requireApiUser(req, 'canManageStudents');
  if (auth.error) return auth.error;
  const { id } = await params;
  const db = getDb();
  const body = await req.json();
  const existing = db.prepare('SELECT * FROM students WHERE id = ?').get(Number(id));
  if (!existing) return Response.json({ error: 'Không tìm thấy học viên' }, { status: 404 });

  if (body.regenerate_token) {
    const newToken = generatePortalToken('ph');
    db.prepare('UPDATE students SET portal_token = ? WHERE id = ?').run(newToken, existing.id);
    logStudentHistory(db, {
      studentId: existing.id,
      changeType: 'Hồ sơ',
      title: 'Cấp lại link Cổng Phụ huynh mới',
      detail: 'Link cũ đã bị vô hiệu hóa để đảm bảo bảo mật',
      changedBy: auth.user.full_name,
    });
    return Response.json({ ok: true, portal_token: newToken });
  }

  const dob = body.dob ?? existing.dob;
  const birthYear = body.birth_year ? Number(body.birth_year) : dob ? Number(dob.slice(0, 4)) : existing.birth_year;
  const nextName = body.full_name ?? existing.full_name;
  const nextParent = body.parent_name ?? existing.parent_name;
  const nextPhone = body.parent_phone ?? existing.parent_phone;
  const nextStatus = body.status ?? existing.status;
  const nextNotes = body.notes ?? existing.notes;
  const nextCompCert =
    body.competitions_certificates !== undefined
      ? String(body.competitions_certificates || '').trim()
      : existing.competitions_certificates || '';

  db.prepare(
    `UPDATE students
     SET short_name = ?, full_name = ?, dob = ?, birth_year = ?, gender = ?, religion = ?,
         parent_name = ?, parent_phone = ?, branch_id = ?, notes = ?, competitions_certificates = ?, status = ?
     WHERE id = ?`
  ).run(
    body.short_name ?? existing.short_name,
    nextName,
    dob,
    birthYear,
    body.gender ?? existing.gender,
    body.religion ?? existing.religion,
    nextParent,
    nextPhone,
    body.branch_id ? Number(body.branch_id) : existing.branch_id,
    nextNotes,
    nextCompCert,
    nextStatus,
    Number(id)
  );

  const diffs = [];
  if (nextName !== existing.full_name) diffs.push(`Họ tên: ${existing.full_name} → ${nextName}`);
  if (nextParent !== existing.parent_name) diffs.push(`Phụ huynh: ${existing.parent_name || '—'} → ${nextParent || '—'}`);
  if (nextPhone !== existing.parent_phone) diffs.push(`SĐT: ${existing.parent_phone || '—'} → ${nextPhone || '—'}`);
  if (nextStatus !== existing.status) diffs.push(`Trạng thái: ${existing.status} → ${nextStatus}`);
  if (nextNotes !== existing.notes) diffs.push(`Ghi chú: ${nextNotes}`);
  if (nextCompCert !== (existing.competitions_certificates || '')) {
    diffs.push(`Các cuộc thi & Chứng chỉ: ${nextCompCert || '(Đã xóa)'}`);
  }

  if (diffs.length > 0) {
    logStudentHistory(db, {
      studentId: existing.id,
      changeType: 'Hồ sơ',
      title: 'Cập nhật thông tin học viên',
      detail: diffs.join(' • '),
      changedBy: auth.user.full_name,
    });
  }

  return Response.json({ ok: true });
}

export async function DELETE(req, { params }) {
  const auth = await requireApiUser(req, 'canManageStudents');
  if (auth.error) return auth.error;
  const { id } = await params;
  const db = getDb();
  db.prepare('DELETE FROM students WHERE id = ?').run(Number(id));
  return Response.json({ ok: true });
}
