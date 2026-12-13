import { getDb, getEffectiveDept, requireApiUser } from '../../../lib/center-service.mjs';
import { slugifyVN } from '../../../../lib/validation.mjs';

export async function GET(req) {
  const auth = await requireApiUser(req, 'canManageLeads');
  if (auth.error) return auth.error;
  const db = getDb();
  const forcedDept = getEffectiveDept(auth.user);

  const intakes = db
    .prepare(
      `SELECT i.*, c.name as course_name
       FROM intakes i
       LEFT JOIN courses c ON c.id = i.course_id
       ORDER BY i.start_date DESC, i.id DESC`
    )
    .all()
    .filter((r) => !forcedDept || r.department === forcedDept);

  const posts = db
    .prepare('SELECT * FROM posts ORDER BY published_at DESC, id DESC')
    .all()
    .filter((p) => !forcedDept || p.department === forcedDept || p.department === 'Chung');

  const courses = db
    .prepare('SELECT id, name, slug, department, subject, class_format, price, published, show_tuition, featured FROM courses ORDER BY department, id ASC')
    .all()
    .filter((c) => !forcedDept || c.department === forcedDept);

  return Response.json({ intakes, posts, courses, activeScope: forcedDept || 'all' });
}

export async function POST(req) {
  const auth = await requireApiUser(req, 'canManageLeads');
  if (auth.error) return auth.error;
  const db = getDb();
  const forcedDept = getEffectiveDept(auth.user);
  const body = await req.json();

  if (body.kind === 'intake') {
    const dept = forcedDept || body.department || 'Âm nhạc';
    if (!body.title || !body.start_date) {
      return Response.json({ error: 'Vui lòng nhập tên đợt khai giảng và ngày khai giảng' }, { status: 400 });
    }
    const info = db
      .prepare(
        'INSERT INTO intakes (course_id, title, department, start_date, format, schedule_text, status, note, published) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        body.course_id ? Number(body.course_id) : null,
        String(body.title).trim(),
        dept,
        body.start_date,
        body.format || 'Nhóm nhỏ',
        body.schedule_text || '',
        body.status || 'Đang nhận đăng ký',
        body.note || '',
        body.published === false ? 0 : 1
      );
    return Response.json({ intake: db.prepare('SELECT * FROM intakes WHERE id = ?').get(info.lastInsertRowid) }, { status: 201 });
  }

  if (body.kind === 'post') {
    const dept = forcedDept || body.department || 'Chung';
    if (!body.title || !body.body) {
      return Response.json({ error: 'Vui lòng nhập tiêu đề và nội dung bài viết' }, { status: 400 });
    }
    let slug = slugifyVN(body.slug || body.title) || `bai-viet-${Date.now()}`;
    const dup = db.prepare('SELECT id FROM posts WHERE slug = ?').get(slug);
    if (dup) slug = `${slug}-${Date.now().toString().slice(-4)}`;

    const info = db
      .prepare(
        'INSERT INTO posts (title, slug, department, summary, body, cover_url, published_at, published) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        String(body.title).trim(),
        slug,
        dept,
        body.summary || '',
        body.body,
        body.cover_url || '',
        body.published_at || new Date().toISOString().slice(0, 10),
        body.published === false ? 0 : 1
      );
    return Response.json({ post: db.prepare('SELECT * FROM posts WHERE id = ?').get(info.lastInsertRowid) }, { status: 201 });
  }

  return Response.json({ error: 'Loại dữ liệu không hợp lệ' }, { status: 400 });
}

export async function PUT(req) {
  const auth = await requireApiUser(req, 'canManageLeads');
  if (auth.error) return auth.error;
  const db = getDb();
  const forcedDept = getEffectiveDept(auth.user);
  const body = await req.json();

  if (body.kind === 'course_visibility' && body.id) {
    const course = db.prepare('SELECT * FROM courses WHERE id = ?').get(Number(body.id));
    if (!course) return Response.json({ error: 'Không tìm thấy khóa học' }, { status: 404 });
    if (forcedDept && course.department !== forcedDept) {
      return Response.json({ error: 'Không thuộc phân hệ của bạn' }, { status: 403 });
    }
    db.prepare('UPDATE courses SET published = ?, show_tuition = ?, featured = ? WHERE id = ?').run(
      body.published ? 1 : 0,
      body.show_tuition ? 1 : 0,
      body.featured ? 1 : 0,
      course.id
    );
    return Response.json({ ok: true });
  }

  if (body.kind === 'intake' && body.id) {
    const row = db.prepare('SELECT * FROM intakes WHERE id = ?').get(Number(body.id));
    if (!row) return Response.json({ error: 'Không tìm thấy lịch khai giảng' }, { status: 404 });
    if (forcedDept && row.department !== forcedDept) {
      return Response.json({ error: 'Không thuộc phân hệ của bạn' }, { status: 403 });
    }
    db.prepare('UPDATE intakes SET status = ?, published = ? WHERE id = ?').run(
      body.status || row.status,
      body.published === undefined ? row.published : body.published ? 1 : 0,
      row.id
    );
    return Response.json({ ok: true });
  }

  return Response.json({ error: 'Yêu cầu cập nhật không hợp lệ' }, { status: 400 });
}

export async function DELETE(req) {
  const auth = await requireApiUser(req, 'canManageLeads');
  if (auth.error) return auth.error;
  const db = getDb();
  const forcedDept = getEffectiveDept(auth.user);
  const { searchParams } = new URL(req.url);
  const kind = searchParams.get('kind');
  const id = Number(searchParams.get('id'));

  if (kind === 'intake' && id) {
    const row = db.prepare('SELECT * FROM intakes WHERE id = ?').get(id);
    if (!row) return Response.json({ error: 'Không tìm thấy lịch khai giảng' }, { status: 404 });
    if (forcedDept && row.department !== forcedDept) return Response.json({ error: 'Không có quyền' }, { status: 403 });
    db.prepare('DELETE FROM intakes WHERE id = ?').run(id);
    return Response.json({ ok: true });
  }

  if (kind === 'post' && id) {
    const row = db.prepare('SELECT * FROM posts WHERE id = ?').get(id);
    if (!row) return Response.json({ error: 'Không tìm thấy bài viết' }, { status: 404 });
    if (forcedDept && row.department !== forcedDept && row.department !== 'Chung') return Response.json({ error: 'Không có quyền' }, { status: 403 });
    db.prepare('DELETE FROM posts WHERE id = ?').run(id);
    return Response.json({ ok: true });
  }

  return Response.json({ error: 'Yêu cầu xóa không hợp lệ' }, { status: 400 });
}
