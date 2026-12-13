import { getDb, getTeacherScopeId, requireApiUser } from '../../../../lib/center-service.mjs';

export async function PUT(req, { params }) {
  const auth = await requireApiUser(req, 'canTakeAttendance');
  if (auth.error) return auth.error;
  const { id } = await params;
  const db = getDb();
  const ex = db.prepare('SELECT * FROM progress_notes WHERE id = ?').get(Number(id));
  if (!ex) return Response.json({ error: 'Không tìm thấy nhận xét' }, { status: 404 });

  if (auth.user.role === 'teacher') {
    const teacherScopeId = getTeacherScopeId(auth.user);
    if (!ex.teacher_id || Number(ex.teacher_id) !== teacherScopeId) {
      return Response.json({ error: 'Bạn chỉ được sửa nhận xét do chính mình viết' }, { status: 403 });
    }
  }

  const body = await req.json();
  const canApprove = Boolean(auth.user.permissions?.canApproveReviews || auth.user.role === 'admin' || auth.user.role === 'staff');

  // Prevent teachers from self-approving or calling review actions
  if (!canApprove && (body.action === 'approve' || body.action === 'reject' || body.approval_status === 'approved')) {
    return Response.json({ error: 'Chỉ Giáo vụ / Admin mới có quyền duyệt nhận xét gửi phụ huynh' }, { status: 403 });
  }

  let nextStatus = ex.approval_status || 'pending';
  let reviewedBy = ex.reviewed_by || null;
  let reviewedAt = ex.reviewed_at || '';
  let reviewNote = ex.review_note || '';
  const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

  if (!canApprove) {
    // Teacher edits always return to Giáo vụ approval queue
    nextStatus = 'pending';
    reviewedBy = null;
    reviewedAt = '';
  } else {
    if (body.action === 'approve' || body.approval_status === 'approved') {
      nextStatus = 'approved';
      reviewedBy = auth.user.id;
      reviewedAt = nowStr;
      reviewNote = body.review_note !== undefined ? String(body.review_note || '').trim() : reviewNote;
    } else if (body.action === 'reject' || body.approval_status === 'rejected') {
      nextStatus = 'rejected';
      reviewedBy = auth.user.id;
      reviewedAt = nowStr;
      reviewNote = body.review_note !== undefined ? String(body.review_note || '').trim() : reviewNote;
    } else if (body.approval_status === 'pending') {
      nextStatus = 'pending';
      reviewedBy = null;
      reviewedAt = '';
      reviewNote = body.review_note !== undefined ? String(body.review_note || '').trim() : reviewNote;
    } else if (body.review_note !== undefined) {
      reviewNote = String(body.review_note || '').trim();
    }
  }

  db.prepare(
    `UPDATE progress_notes
     SET note_date = ?, note_type = ?, skill_scores = ?, comment = ?,
         approval_status = ?, reviewed_by = ?, reviewed_at = ?, review_note = ?
     WHERE id = ?`
  ).run(
    body.note_date ?? ex.note_date,
    body.note_type ?? ex.note_type,
    body.skill_scores ? JSON.stringify(body.skill_scores) : ex.skill_scores,
    body.comment ?? ex.comment,
    nextStatus,
    reviewedBy,
    reviewedAt,
    reviewNote,
    Number(id)
  );
  return Response.json({ ok: true, approval_status: nextStatus });
}

export async function DELETE(req, { params }) {
  const auth = await requireApiUser(req, 'canTakeAttendance');
  if (auth.error) return auth.error;
  const { id } = await params;
  const db = getDb();
  const ex = db.prepare('SELECT * FROM progress_notes WHERE id = ?').get(Number(id));
  if (!ex) return Response.json({ error: 'Không tìm thấy nhận xét' }, { status: 404 });
  if (auth.user.role === 'teacher') {
    const teacherScopeId = getTeacherScopeId(auth.user);
    if (!ex.teacher_id || Number(ex.teacher_id) !== teacherScopeId) {
      return Response.json({ error: 'Bạn chỉ được xóa nhận xét do chính mình viết' }, { status: 403 });
    }
    if ((ex.approval_status || 'approved') === 'approved') {
      return Response.json({ error: 'Nhận xét đã được Giáo vụ duyệt gửi phụ huynh, giáo viên không thể tự xóa' }, { status: 403 });
    }
  }
  db.prepare('DELETE FROM progress_notes WHERE id = ?').run(Number(id));
  return Response.json({ ok: true });
}
