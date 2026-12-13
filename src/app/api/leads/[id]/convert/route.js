import {
  generatePortalToken,
  getDb,
  getEffectiveDept,
  nextCode,
  requireApiUser,
} from '../../../../../lib/center-service.mjs';

export async function POST(req, { params }) {
  const auth = await requireApiUser(req, 'canManageStudents');
  if (auth.error) return auth.error;
  const { id } = await params;
  const db = getDb();
  const lead = db.prepare('SELECT * FROM leads WHERE id = ?').get(Number(id));
  if (!lead) return Response.json({ error: 'Không tìm thấy khách đăng ký' }, { status: 404 });
  if (lead.status === 'Đã ghi danh') {
    return Response.json({ error: 'Khách đăng ký này đã được chuyển thành học viên trước đó' }, { status: 400 });
  }

  const forcedDept = getEffectiveDept(auth.user);
  if (forcedDept && lead.department !== forcedDept) {
    return Response.json({ error: 'Không thuộc phân hệ phụ trách của bạn' }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const studentName = String(body.student_name || lead.name).trim();
  const shortName = studentName.split(/\s+/).pop() || studentName;
  const code = nextCode(db, 'students', 'code', 'HV');
  const portalToken = generatePortalToken('ph');
  const branch = db.prepare('SELECT id FROM branches ORDER BY id ASC LIMIT 1').get();

  const noteParts = [];
  if (lead.course_name) noteParts.push(`Quan tâm: ${lead.course_name}`);
  if (lead.age_note) noteParts.push(`Độ tuổi: ${lead.age_note}`);
  if (lead.note) noteParts.push(lead.note);
  noteParts.push(`Chuyển từ đăng ký học thử #${lead.id}`);

  const info = db
    .prepare(
      `INSERT INTO students (code, short_name, full_name, dob, birth_year, gender, religion, parent_name, parent_phone, department, branch_id, portal_token, notes, status)
       VALUES (?, ?, ?, '', NULL, 'Nữ', '', ?, ?, ?, ?, ?, ?, 'Đang học')`
    )
    .run(
      code,
      shortName,
      studentName,
      lead.name,
      lead.phone,
      lead.department,
      branch?.id || 1,
      portalToken,
      noteParts.join(' • ')
    );

  db.prepare("UPDATE leads SET status = 'Đã ghi danh', assigned_note = ? WHERE id = ?").run(
    `${lead.assigned_note ? lead.assigned_note + ' | ' : ''}Đã tạo hồ sơ ${code}`,
    lead.id
  );

  const student = db.prepare('SELECT * FROM students WHERE id = ?').get(info.lastInsertRowid);
  return Response.json({ student }, { status: 201 });
}
