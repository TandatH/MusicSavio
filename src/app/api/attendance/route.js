import { getDb, getTeacherScopeId, logStudentHistory, recalculateEnrollment, requireApiUser, todayISO } from '../../../lib/center-service.mjs';

const VALID_STATUSES = ['present', 'excused', 'excused_no_makeup', 'absent', 'makeup'];

const STATUS_LABELS = {
  present: 'Có mặt',
  absent: 'Vắng không bù (tính như đã học)',
  excused: 'Vắng có phép có bù',
  excused_no_makeup: 'Vắng có phép (không bù)',
  makeup: 'Đã học bù',
};

export async function POST(req) {
  const auth = await requireApiUser(req, 'canTakeAttendance');
  if (auth.error) return auth.error;
  const db = getDb();
  const body = await req.json();
  const enrollmentId = Number(body.enrollment_id);
  const sessionDate = String(body.session_date || todayISO()).slice(0, 10);
  const status = body.status || 'present';
  if (!VALID_STATUSES.includes(status)) {
    return Response.json({ error: 'Trạng thái điểm danh không hợp lệ' }, { status: 400 });
  }

  const enr = db.prepare('SELECT * FROM enrollments WHERE id = ?').get(enrollmentId);
  if (!enr) return Response.json({ error: 'Không tìm thấy khóa học của học viên' }, { status: 404 });
  if (auth.user.role === 'teacher') {
    const teacherScopeId = getTeacherScopeId(auth.user);
    if (Number(enr.teacher_id) !== teacherScopeId) {
      return Response.json({ error: 'Giáo viên chỉ điểm danh lớp mình phụ trách' }, { status: 403 });
    }
    if (!['present', 'absent'].includes(status)) {
      return Response.json(
        { error: 'Việc xếp lịch bù và phân loại nghỉ có phép/học bù thuộc quyền Giáo vụ / Admin' },
        { status: 403 }
      );
    }
  }

  const canManageMakeup = auth.user.role === 'admin' || Boolean(auth.user.permissions?.canManageMakeup);
  const makeupMode = canManageMakeup && status === 'excused' ? (body.makeup_mode || 'in_course') : '';
  const makeupDate = canManageMakeup && body.makeup_date ? String(body.makeup_date).slice(0, 10) : '';
  const makeupDeadline = canManageMakeup && body.makeup_deadline ? String(body.makeup_deadline).slice(0, 10) : '';
  const makeupCompleted = canManageMakeup && body.makeup_completed ? 1 : 0;
  // Admin/Staff can assign a substitute teacher for this specific session & toggle TH1 teacher pay per session
  const sessionTeacherId =
    canManageMakeup && body.teacher_id ? Number(body.teacher_id) : enr.teacher_id;
  let countTeacherPay = null;
  if (canManageMakeup && status === 'absent' && body.count_teacher_pay !== undefined && body.count_teacher_pay !== null) {
    countTeacherPay = body.count_teacher_pay ? 1 : 0;
  }

  db.prepare(
    `INSERT INTO attendance (
       enrollment_id, student_id, teacher_id, session_date, study_time, status, note,
       makeup_mode, makeup_date, makeup_deadline, makeup_completed, count_teacher_pay, recorded_by
     )
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(enrollment_id, session_date) DO UPDATE SET
       teacher_id = excluded.teacher_id,
       status = excluded.status,
       note = excluded.note,
       study_time = excluded.study_time,
       makeup_mode = excluded.makeup_mode,
       makeup_date = excluded.makeup_date,
       makeup_deadline = excluded.makeup_deadline,
       makeup_completed = excluded.makeup_completed,
       count_teacher_pay = excluded.count_teacher_pay,
       recorded_by = excluded.recorded_by`
  ).run(
    enrollmentId,
    enr.student_id,
    sessionTeacherId,
    sessionDate,
    body.study_time || enr.study_time,
    status,
    body.note || '',
    makeupMode,
    makeupDate,
    makeupDeadline,
    makeupCompleted,
    countTeacherPay,
    auth.user.id
  );

  if (status !== 'present') {
    const parts = [STATUS_LABELS[status] || status];
    if (makeupMode === 'in_course') parts.push('Bù trong thời gian khóa học');
    if (makeupMode === 'center_scheduled') parts.push('Trung tâm xếp ngày bù (có giới hạn)');
    if (makeupDate) parts.push(`Ngày bù: ${makeupDate}`);
    if (makeupDeadline) parts.push(`Hạn bù: ${makeupDeadline}`);
    if (body.note) parts.push(`Ghi chú: ${body.note}`);
    logStudentHistory(db, {
      studentId: enr.student_id,
      enrollmentId,
      changeType: 'Điểm danh / Bù',
      title: `Điểm danh ngày ${sessionDate}: ${STATUS_LABELS[status] || status}`,
      detail: parts.join(' • '),
      changedBy: auth.user.full_name,
    });
  }

  const updated = recalculateEnrollment(db, enrollmentId);
  return Response.json({ enrollment: updated });
}
