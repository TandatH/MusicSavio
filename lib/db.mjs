import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { generatePortalToken, hashPassword } from './auth.mjs';
import { calculateCourseSchedule } from './schedule.mjs';
import { slugifyVN } from './validation.mjs';
import { OFFICIAL_PIANO_COURSES, PIANO_CATALOG_VERSION } from './piano-curriculum.mjs';

export function initDatabase(dbPath) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS branches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      address TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      qr_secret TEXT NOT NULL,
      latitude REAL,
      longitude REAL,
      gps_radius_m INTEGER NOT NULL DEFAULT 150,
      strict_gps INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS teachers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      short_name TEXT NOT NULL,
      department TEXT NOT NULL DEFAULT 'Âm nhạc', -- 'Âm nhạc' | 'Tiếng Anh' | 'Cả hai'
      subjects TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      email TEXT DEFAULT '',
      work_days TEXT DEFAULT '',
      periods_note TEXT DEFAULT '',
      pay_type TEXT NOT NULL DEFAULT 'per_session', -- 'per_session' | 'base_salary'
      rate_amount INTEGER NOT NULL DEFAULT 80000,
      work_history TEXT DEFAULT '',
      branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'staff', -- 'admin' | 'staff' | 'teacher'
      department_scope TEXT NOT NULL DEFAULT 'all', -- 'all' | 'Âm nhạc' | 'Tiếng Anh'
      teacher_id INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      department TEXT NOT NULL, -- 'Âm nhạc' | 'Tiếng Anh'
      subject TEXT NOT NULL, -- Piano, Guitar, Trống, Thanh nhạc, Violin, Starters, Movers, Giao tiếp, IELTS...
      class_format TEXT NOT NULL DEFAULT 'Cá nhân', -- 'Cá nhân' | '2HV' | 'Nhóm'
      level TEXT DEFAULT '', -- SC1, SC2, CB1, TC1, NC, Pre-A1, A1, B1...
      sessions_count INTEGER NOT NULL DEFAULT 12,
      price INTEGER NOT NULL DEFAULT 0,
      duration_minutes INTEGER NOT NULL DEFAULT 60,
      description TEXT DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      short_name TEXT NOT NULL,
      full_name TEXT NOT NULL,
      dob TEXT DEFAULT '',
      birth_year INTEGER,
      gender TEXT DEFAULT 'Nữ',
      religion TEXT DEFAULT '',
      parent_name TEXT DEFAULT '',
      parent_phone TEXT DEFAULT '',
      department TEXT NOT NULL DEFAULT 'Chung', -- 'Âm nhạc' | 'Tiếng Anh' | 'Cả hai' | 'Chung'
      branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL,
      portal_token TEXT NOT NULL UNIQUE,
      notes TEXT DEFAULT '',
      competitions_certificates TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Đang học', -- 'Đang học' | 'Bảo lưu' | 'Đã nghỉ'
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS enrollments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      course_id INTEGER REFERENCES courses(id) ON DELETE SET NULL,
      teacher_id INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
      branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL,
      department TEXT NOT NULL, -- 'Âm nhạc' | 'Tiếng Anh'
      subject TEXT NOT NULL,
      class_format TEXT NOT NULL DEFAULT 'Cá nhân',
      level TEXT DEFAULT '',
      curriculum_name TEXT DEFAULT '',
      course_name TEXT NOT NULL,
      is_custom_sessions INTEGER NOT NULL DEFAULT 0, -- 1 = buổi lẻ tự chọn
      total_sessions INTEGER NOT NULL DEFAULT 12,
      used_sessions INTEGER NOT NULL DEFAULT 0,
      excused_sessions INTEGER NOT NULL DEFAULT 0,
      absent_sessions INTEGER NOT NULL DEFAULT 0,
      makeup_sessions INTEGER NOT NULL DEFAULT 0,
      remaining_sessions INTEGER NOT NULL DEFAULT 12,
      fee_per_session INTEGER NOT NULL DEFAULT 0,
      tuition_fee INTEGER NOT NULL DEFAULT 0,
      discount_amount INTEGER NOT NULL DEFAULT 0,
      final_fee INTEGER NOT NULL DEFAULT 0,
      study_days TEXT NOT NULL DEFAULT '2,4', -- e.g. '2,4' or '7,CN'
      study_time TEXT NOT NULL DEFAULT '17:00-18:00',
      room TEXT DEFAULT '',
      start_date TEXT NOT NULL,
      expected_end_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Đang học', -- 'Đang học' | 'Hoàn thành' | 'Bảo lưu' | 'Đã hủy'
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS curriculum_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      enrollment_id INTEGER REFERENCES enrollments(id) ON DELETE SET NULL,
      curriculum_name TEXT NOT NULL,
      level TEXT DEFAULT '',
      changed_date TEXT NOT NULL,
      note TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      enrollment_id INTEGER NOT NULL REFERENCES enrollments(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      teacher_id INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
      session_date TEXT NOT NULL,
      study_time TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'present', -- 'present' | 'excused' | 'absent' | 'makeup'
      note TEXT DEFAULT '',
      recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(enrollment_id, session_date)
    );

    CREATE TABLE IF NOT EXISTS progress_notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      enrollment_id INTEGER REFERENCES enrollments(id) ON DELETE SET NULL,
      teacher_id INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
      note_date TEXT NOT NULL,
      note_type TEXT NOT NULL DEFAULT 'Định kỳ', -- 'Định kỳ' | 'Kết khóa'
      skill_scores TEXT DEFAULT '{}', -- JSON string for Music skill ratings
      comment TEXT NOT NULL,
      approval_status TEXT NOT NULL DEFAULT 'pending', -- 'pending' | 'approved' | 'rejected'
      reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TEXT DEFAULT '',
      review_note TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_no TEXT NOT NULL UNIQUE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      enrollment_id INTEGER REFERENCES enrollments(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      items_json TEXT DEFAULT '[]',
      total_amount INTEGER NOT NULL DEFAULT 0,
      paid_amount INTEGER NOT NULL DEFAULT 0,
      due_date TEXT DEFAULT '',
      course_start_date TEXT DEFAULT '',
      course_end_date TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Chưa thu', -- 'Chưa thu' | 'Thu một phần' | 'Đã thanh toán'
      note TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      receipt_no TEXT NOT NULL UNIQUE,
      amount INTEGER NOT NULL,
      method TEXT NOT NULL DEFAULT 'Chuyển khoản', -- 'Tiền mặt' | 'Chuyển khoản'
      paid_date TEXT NOT NULL,
      note TEXT DEFAULT '',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS curriculums (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      department TEXT NOT NULL DEFAULT 'Âm nhạc',
      import_date TEXT DEFAULT '',
      cost_price INTEGER NOT NULL DEFAULT 0,
      sell_price INTEGER NOT NULL DEFAULT 0,
      qty_in INTEGER NOT NULL DEFAULT 0,
      qty_sold INTEGER NOT NULL DEFAULT 0,
      stock INTEGER NOT NULL DEFAULT 0,
      min_stock INTEGER NOT NULL DEFAULT 5,
      branch_name TEXT DEFAULT 'Happy Days'
    );

    CREATE TABLE IF NOT EXISTS curriculum_sales (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      curriculum_id INTEGER REFERENCES curriculums(id) ON DELETE SET NULL,
      curriculum_name TEXT NOT NULL,
      student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
      buyer_name TEXT DEFAULT 'Khách lẻ',
      qty INTEGER NOT NULL DEFAULT 1,
      unit_price INTEGER NOT NULL DEFAULT 0,
      total_amount INTEGER NOT NULL DEFAULT 0,
      method TEXT NOT NULL DEFAULT 'Tiền mặt',
      sale_date TEXT NOT NULL,
      invoice_id INTEGER REFERENCES invoices(id) ON DELETE SET NULL,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS holidays (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      holiday_date TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS teacher_checkins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
      branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL,
      checkin_date TEXT NOT NULL,
      checkin_time TEXT NOT NULL,
      checkout_time TEXT DEFAULT '',
      sessions_taught INTEGER NOT NULL DEFAULT 1,
      method TEXT NOT NULL DEFAULT 'QR', -- 'QR' | 'Thủ công'
      note TEXT DEFAULT '',
      latitude REAL,
      longitude REAL,
      accuracy_m INTEGER,
      distance_m INTEGER,
      location_status TEXT NOT NULL DEFAULT 'Không có GPS',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      expense_date TEXT NOT NULL,
      category TEXT NOT NULL, -- 'Lương GV' | 'Mặt bằng' | 'Điện nước' | 'Nhạc cụ / Học liệu' | 'Khác'
      department TEXT NOT NULL DEFAULT 'Chung', -- 'Âm nhạc' | 'Tiếng Anh' | 'Chung'
      title TEXT NOT NULL,
      amount INTEGER NOT NULL DEFAULT 0,
      branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL,
      note TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS homework (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      enrollment_id INTEGER REFERENCES enrollments(id) ON DELETE SET NULL,
      teacher_id INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
      assigned_date TEXT NOT NULL,
      due_date TEXT DEFAULT '',
      title TEXT NOT NULL,
      instructions TEXT NOT NULL,
      resource_url TEXT DEFAULT '',
      completed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS intakes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER REFERENCES courses(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      department TEXT NOT NULL DEFAULT 'Âm nhạc',
      start_date TEXT NOT NULL,
      format TEXT NOT NULL DEFAULT 'Nhóm nhỏ',
      schedule_text TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Đang nhận đăng ký', -- 'Đang nhận đăng ký' | 'Sắp đầy' | 'Đã đóng'
      note TEXT DEFAULT '',
      published INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      department TEXT NOT NULL DEFAULT 'Chung', -- 'Âm nhạc' | 'Tiếng Anh' | 'Chung'
      summary TEXT DEFAULT '',
      body TEXT NOT NULL,
      cover_url TEXT DEFAULT '',
      published_at TEXT NOT NULL,
      published INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS leads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT DEFAULT '',
      division_id TEXT NOT NULL, -- 'am_nhac' | 'tieng_anh'
      department TEXT NOT NULL, -- 'Âm nhạc' | 'Tiếng Anh'
      course_id INTEGER REFERENCES courses(id) ON DELETE SET NULL,
      course_name TEXT DEFAULT '',
      age_note TEXT DEFAULT '',
      note TEXT DEFAULT '',
      consent INTEGER NOT NULL DEFAULT 1,
      source TEXT DEFAULT 'website',
      status TEXT NOT NULL DEFAULT 'Mới đăng ký', -- 'Mới đăng ký' | 'Đã liên hệ' | 'Đã hẹn học thử' | 'Đã ghi danh' | 'Không phù hợp'
      assigned_note TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS student_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      enrollment_id INTEGER REFERENCES enrollments(id) ON DELETE SET NULL,
      change_type TEXT NOT NULL DEFAULT 'Hồ sơ',
      title TEXT NOT NULL,
      detail TEXT DEFAULT '',
      changed_by TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS teacher_salary_adjustments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
      month_ym TEXT NOT NULL, -- 'YYYY-MM'
      adj_type TEXT NOT NULL DEFAULT 'bonus', -- 'bonus' (+) | 'deduction' (-)
      title TEXT NOT NULL,
      amount INTEGER NOT NULL DEFAULT 0,
      note TEXT DEFAULT '',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const count = db.prepare('SELECT COUNT(*) as c FROM branches').get().c;
  if (count === 0) {
    seedInitialData(db);
  }

  // Safe column migrations for existing databases
  ensureColumn(db, 'branches', 'latitude', 'REAL');
  ensureColumn(db, 'branches', 'longitude', 'REAL');
  ensureColumn(db, 'branches', 'gps_radius_m', 'INTEGER NOT NULL DEFAULT 150');
  ensureColumn(db, 'branches', 'strict_gps', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'teacher_checkins', 'latitude', 'REAL');
  ensureColumn(db, 'teacher_checkins', 'longitude', 'REAL');
  ensureColumn(db, 'teacher_checkins', 'accuracy_m', 'INTEGER');
  ensureColumn(db, 'teacher_checkins', 'distance_m', 'INTEGER');
  ensureColumn(db, 'teacher_checkins', 'location_status', "TEXT NOT NULL DEFAULT 'Không có GPS'");
  ensureColumn(db, 'users', 'department_scope', "TEXT NOT NULL DEFAULT 'all'");
  ensureColumn(db, 'users', 'permissions_json', "TEXT DEFAULT ''");
  ensureColumn(db, 'students', 'department', "TEXT NOT NULL DEFAULT 'Chung'");
  ensureColumn(db, 'students', 'competitions_certificates', "TEXT DEFAULT ''");
  ensureColumn(db, 'courses', 'slug', "TEXT DEFAULT ''");
  ensureColumn(db, 'courses', 'summary', "TEXT DEFAULT ''");
  ensureColumn(db, 'courses', 'audience', "TEXT DEFAULT ''");
  ensureColumn(db, 'courses', 'outcomes_json', "TEXT DEFAULT '[]'");
  ensureColumn(db, 'courses', 'syllabus_json', "TEXT DEFAULT '[]'");
  ensureColumn(db, 'courses', 'faq_json', "TEXT DEFAULT '[]'");
  ensureColumn(db, 'courses', 'image_url', "TEXT DEFAULT ''");
  ensureColumn(db, 'courses', 'featured', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'courses', 'published', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'courses', 'show_tuition', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'teachers', 'bio', "TEXT DEFAULT ''");
  ensureColumn(db, 'teachers', 'credentials_json', "TEXT DEFAULT '[]'");
  ensureColumn(db, 'teachers', 'photo_url', "TEXT DEFAULT ''");
  ensureColumn(db, 'teachers', 'published', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'teachers', 'rate_2hv', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'teachers', 'rate_group', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'attendance', 'makeup_mode', "TEXT DEFAULT ''");
  ensureColumn(db, 'attendance', 'makeup_date', "TEXT DEFAULT ''");
  ensureColumn(db, 'attendance', 'makeup_deadline', "TEXT DEFAULT ''");
  ensureColumn(db, 'attendance', 'makeup_completed', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'attendance', 'count_teacher_pay', 'INTEGER');

  // Backfill sensible Way-B tiered rates (2HV = +20k, Nhóm = +40k) for per-session teachers if unset
  db.exec(`
    UPDATE teachers
    SET rate_2hv = rate_amount + 20000,
        rate_group = rate_amount + 40000
    WHERE pay_type = 'per_session' AND rate_2hv = 0 AND rate_group = 0 AND rate_amount > 0;
  `);
  ensureColumn(db, 'invoices', 'course_start_date', "TEXT DEFAULT ''");
  ensureColumn(db, 'invoices', 'course_end_date', "TEXT DEFAULT ''");
  ensureColumn(db, 'progress_notes', 'approval_status', "TEXT NOT NULL DEFAULT 'approved'");
  ensureColumn(db, 'progress_notes', 'reviewed_by', 'INTEGER');
  ensureColumn(db, 'progress_notes', 'reviewed_at', "TEXT DEFAULT ''");
  ensureColumn(db, 'progress_notes', 'review_note', "TEXT DEFAULT ''");
  ensureColumn(db, 'enrollments', 'package_no', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'enrollments', 'joined_existing_group', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'enrollments', 'group_ref_start_date', "TEXT DEFAULT ''");
  ensureColumn(db, 'enrollments', 'renewal_status', "TEXT DEFAULT ''");
  ensureColumn(db, 'enrollments', 'renewal_notified_at', "TEXT DEFAULT ''");
  ensureColumn(db, 'enrollments', 'renewal_note', "TEXT DEFAULT ''");

  // Backfill chronological package_no per student if all defaulted to 1
  const studentEnrRows = db.prepare('SELECT id, student_id, package_no FROM enrollments ORDER BY student_id ASC, id ASC').all();
  const perStudentSeq = new Map();
  const updPkg = db.prepare('UPDATE enrollments SET package_no = ? WHERE id = ?');
  for (const row of studentEnrRows) {
    const seq = (perStudentSeq.get(row.student_id) || 0) + 1;
    perStudentSeq.set(row.student_id, seq);
    if (Number(row.package_no || 1) !== seq) {
      updPkg.run(seq, row.id);
    }
  }

  // Backfill course date range onto invoices linked to enrollments
  db.exec(`
    UPDATE invoices
    SET course_start_date = COALESCE((SELECT e.start_date FROM enrollments e WHERE e.id = invoices.enrollment_id), course_start_date),
        course_end_date = COALESCE((SELECT e.expected_end_date FROM enrollments e WHERE e.id = invoices.enrollment_id), course_end_date)
    WHERE enrollment_id IS NOT NULL AND (course_start_date = '' OR course_end_date = '');
  `);

  // Ensure Music-only center branding & cleanup legacy English sample records
  db.prepare("DELETE FROM users WHERE username IN ('giaovu_anhvan', 'cominhthu') OR department_scope = 'Tiếng Anh'").run();
  db.prepare("UPDATE users SET department_scope = 'all', full_name = 'Giáo vụ Trung tâm' WHERE username = 'giaovu'").run();
  db.prepare("UPDATE users SET department_scope = 'Âm nhạc' WHERE username = 'srha'").run();
  db.prepare("DELETE FROM invoices WHERE enrollment_id IN (SELECT id FROM enrollments WHERE department = 'Tiếng Anh') OR title LIKE '%Starters%' OR title LIKE '%Movers%' OR title LIKE '%Phonics%' OR title LIKE '%IELTS%'").run();
  db.prepare("DELETE FROM enrollments WHERE department = 'Tiếng Anh'").run();
  db.prepare("DELETE FROM courses WHERE department = 'Tiếng Anh'").run();
  db.prepare("DELETE FROM curriculums WHERE department = 'Tiếng Anh'").run();
  db.prepare("DELETE FROM teachers WHERE department = 'Tiếng Anh'").run();
  db.prepare("DELETE FROM intakes WHERE department = 'Tiếng Anh'").run();
  db.prepare("DELETE FROM posts WHERE department = 'Tiếng Anh'").run();
  db.prepare("DELETE FROM students WHERE department = 'Tiếng Anh' AND id NOT IN (SELECT DISTINCT student_id FROM enrollments)").run();
  db.prepare("UPDATE students SET department = 'Âm nhạc', notes = 'Học sinh Piano tại Happy Days' WHERE code = 'HV002' AND department = 'Cả hai'").run();
  db.prepare("UPDATE branches SET address = 'Trung tâm Âm nhạc Happy Days' WHERE address LIKE '%Tiếng Anh%'").run();

  // Ensure default center settings exist even on upgraded databases
  const insSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  insSetting.run('center_name', 'HAPPY DAYS');
  insSetting.run('center_subtitle', 'Trung tâm Âm nhạc Happy Days');
  db.prepare("UPDATE settings SET value = 'Trung tâm Âm nhạc Happy Days' WHERE key = 'center_subtitle' AND value LIKE '%Tiếng Anh%'").run();
  db.prepare("UPDATE settings SET value = 'HAPPY DAYS MUSIC' WHERE key = 'bank_account_name' AND value = 'HAPPY DAYS MUSIC ENGLISH'").run();
  insSetting.run('center_email', 'tuvan@happyday.edu.vn');
  insSetting.run('center_hours', 'Thứ 2 – Chủ nhật: 08:00 – 20:30');
  insSetting.run('facebook_url', 'https://facebook.com');
  insSetting.run('zalo_url', 'https://zalo.me/0909759026');
  insSetting.run('map_url', 'https://maps.app.goo.gl/bKg1qzET7rmH3PBX6');
  insSetting.run('bank_code', 'MB');
  insSetting.run('bank_account', '0909759026');
  insSetting.run('bank_account_name', 'HAPPY DAYS MUSIC');
  insSetting.run('pay_teacher_on_absent_th1', '0');

  const hwCount = db.prepare('SELECT COUNT(*) as c FROM homework').get().c;
  if (hwCount === 0) {
    const st1 = db.prepare("SELECT id FROM students WHERE code = 'HV001'").get();
    const st4 = db.prepare("SELECT id FROM students WHERE code = 'HV004'").get();
    const en1 = st1 ? db.prepare('SELECT id, teacher_id FROM enrollments WHERE student_id = ? LIMIT 1').get(st1.id) : null;
    const en4 = st4 ? db.prepare('SELECT id, teacher_id FROM enrollments WHERE student_id = ? LIMIT 1').get(st4.id) : null;
    if (st1 && en1) {
      db.prepare(
        'INSERT INTO homework (student_id, enrollment_id, teacher_id, assigned_date, due_date, title, instructions, resource_url, completed) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(
        st1.id,
        en1.id,
        en1.teacher_id,
        '2026-11-23',
        'Đêm nhạc Happy Days',
        'Adventures 2A — Độc tấu Piano Minuet in G',
        'Con tự tin làm chủ sân khấu, giữ nhịp ổn định với metronome tempo 68.',
        '',
        1
      );
    }
    if (st4 && en4) {
      db.prepare(
        'INSERT INTO homework (student_id, enrollment_id, teacher_id, assigned_date, due_date, title, instructions, resource_url, completed) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(
        st4.id,
        en4.id,
        en4.teacher_id,
        '2026-12-15',
        'Lễ hội Giáng Sinh Happy Days',
        'Đệm hát Guitar Acoustic — Jingle Bells',
        'Chuẩn bị chuyển hợp âm C-G-Am-F mượt, giữ phách cùng nhóm.',
        '',
        0
      );
    }
  }

  // Ensure default center GPS coordinates exist if branch 1 has no GPS yet
  db.prepare(
    'UPDATE branches SET latitude = COALESCE(latitude, ?), longitude = COALESCE(longitude, ?) WHERE id = 1'
  ).run(10.862901808628042, 106.74813748423793);

  ensurePublicSampleData(db);

  return db;
}

function ensurePublicSampleData(db) {
  // Backfill unique slugs & public metadata on courses
  const courses = db.prepare('SELECT * FROM courses ORDER BY id ASC').all();
  const usedSlugs = new Set(courses.filter((c) => c.slug).map((c) => c.slug));
  const updCourse = db.prepare(
    `UPDATE courses
     SET slug = ?, summary = ?, audience = ?, outcomes_json = ?, syllabus_json = ?, faq_json = ?, featured = ?, show_tuition = ?
     WHERE id = ?`
  );

  for (const c of courses) {
    if (c.slug) continue;
    const base = slugifyVN(`${c.name}`) || `khoa-hoc-${c.id}`;
    let finalSlug = base;
    if (usedSlugs.has(finalSlug)) finalSlug = `${finalSlug}-${c.id}`;
    usedSlugs.add(finalSlug);

    const isFeatured =
      [
        'SC1 & SC2_CN 30_12b',
        'SC1 & SC2_N_24b',
        'SC1 & SC2_N_12b',
        'Piano Cá nhân 12b_SC 1&2',
        'Piano Nhóm 12b_SC1 & 2',
        'Guitar Đệm hát Nhóm 12b_CB',
        'Thanh nhạc Cá nhân 12b',
        'Violin 2HV 12b_SC',
        'Trống Nhóm 12b_CB',
      ].includes(c.name)
        ? 1
        : 0;
    const showTuition = ['Piano CÁ NHÂN 12b_ĐB', 'ĐB_CN_12b'].includes(c.name) ? 0 : c.show_tuition ?? 1;

    const summary =
      c.summary ||
      `Chương trình ${c.subject} hình thức ${c.class_format} giúp học viên nắm vững nhịp điệu, kỹ thuật và tự tin biểu diễn.`;

    const audience =
      c.audience ||
      `Thiếu nhi từ 5 tuổi, thanh thiếu niên và người lớn mới bắt đầu (${c.class_format})`;

    const outcomes = [
      `Đọc hiểu bản nhạc cơ bản phù hợp trình độ ${c.level || 'căn bản'}`,
      `Thực hành đúng tư thế tay/hơi thở và giữ nhịp ổn định với metronome`,
      'Hoàn thiện ít nhất 2–3 tác phẩm cuối khóa để biểu diễn định kỳ',
    ];

    const syllabus = [
      'Làm quen nhạc cụ, tư thế chuẩn và tiết tấu nền tảng',
      'Đọc nốt, ghép giai điệu & luyện ngón/hơi qua tiểu phẩm',
      'Ráp bài hoàn chỉnh, sắc thái biểu cảm và tổng kết cuối khóa',
    ];

    const faq = [
      {
        question: 'Bé chưa biết gì có theo học được không?',
        answer: 'Hoàn toàn phù hợp. Giáo viên sẽ xếp buổi học thử miễn phí để kiểm tra khả năng và tư vấn lộ trình vừa sức nhất.',
      },
      {
        question: 'Học sinh nghỉ có phép có được bảo lưu hoặc học bù không?',
        answer: 'Khi phụ huynh báo nghỉ trước buổi học, buổi học được chuyển lịch bảo lưu và nhắc trên Cổng phụ huynh.',
      },
    ];

    updCourse.run(
      finalSlug,
      summary,
      audience,
      JSON.stringify(outcomes),
      JSON.stringify(syllabus),
      JSON.stringify(faq),
      isFeatured,
      showTuition,
      c.id
    );
  }

  // Backfill teacher public bio & credentials
  const teachers = db.prepare('SELECT id, bio, department, subjects, work_history FROM teachers').all();
  const updTeacher = db.prepare('UPDATE teachers SET bio = ?, credentials_json = ? WHERE id = ?');
  for (const t of teachers) {
    if (t.bio) continue;
    const bio = `Phụ trách giảng dạy ${t.subjects}. Phong cách tận tâm, giúp học viên xây nền tảng kỹ thuật vững và yêu thích âm nhạc.`;
    const creds = [`Chuyên môn ${t.subjects}`, `Kinh nghiệm giảng dạy ${t.work_history || 'nhiều năm'}`];
    updTeacher.run(bio, JSON.stringify(creds), t.id);
  }

  // Seed upcoming intakes if table empty
  const intakeCount = db.prepare('SELECT COUNT(*) as c FROM intakes').get().c;
  if (intakeCount === 0) {
    const findCourseId = (pattern) => db.prepare('SELECT id FROM courses WHERE name LIKE ? LIMIT 1').get(pattern)?.id || null;
    const insIntake = db.prepare(
      'INSERT INTO intakes (course_id, title, department, start_date, format, schedule_text, status, note, published) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    insIntake.run(findCourseId('%SC1 & SC2_N_12b%') || findCourseId('%Piano Nhóm 12b_SC1%'), 'Piano Nhóm thiếu nhi — Khai giảng tháng 12', 'Âm nhạc', '2026-12-08', 'Nhóm tối đa 4 HV', 'Thứ 3 & Thứ 5 • 17:30–18:30', 'Đang nhận đăng ký', 'Tặng 1 buổi học thử định hướng đầu vào', 1);
    insIntake.run(findCourseId('%Guitar Đệm hát Nhóm%'), 'Guitar Đệm hát Cơ bản — Khóa tối', 'Âm nhạc', '2026-12-12', 'Nhóm nhỏ 4–6 HV', 'Thứ 7 & CN • 18:30–19:30', 'Sắp đầy', 'Còn 2 suất đăng ký', 1);
    insIntake.run(findCourseId('%Trống Nhóm%'), 'Trống Jazz / Cajon Cơ bản — Đợt mới', 'Âm nhạc', '2026-12-15', 'Nhóm nhỏ 3–4 HV', 'Thứ 2 & Thứ 4 • 18:00–19:00', 'Đang nhận đăng ký', 'Trung tâm chuẩn bị sẵn bộ trống tập', 1);
    insIntake.run(findCourseId('%Thanh nhạc%'), 'Thanh nhạc Cơ bản 1-1 — Nhận lịch linh hoạt', 'Âm nhạc', '2026-10-10', 'Cá nhân (1-1)', 'Đợt tháng 10 (Đã khai giảng)', 'Đã đóng', 'Đợt đã khai giảng', 1);
  }

  // Seed blog posts if table empty
  const postCount = db.prepare('SELECT COUNT(*) as c FROM posts').get().c;
  if (postCount === 0) {
    const insPost = db.prepare(
      'INSERT INTO posts (title, slug, department, summary, body, cover_url, published_at, published) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    insPost.run(
      'Lịch báo cáo học kỳ & Đêm nhạc nhỏ Happy Days cuối năm',
      'dem-nhac-nho-happy-day-cuoi-nam',
      'Âm nhạc',
      'Hoạt động biểu diễn định kỳ giúp học viên Piano, Guitar, Thanh nhạc làm quen sân khấu trước phụ huynh.',
      'Nhằm tạo sân chơi rèn bản lĩnh sân khấu cho các học viên Âm nhạc, trung tâm Happy Days tổ chức buổi giao lưu biểu diễn định kỳ.\n\nPhụ huynh và các bé đang theo học Piano, Guitar, Trống, Violin và Thanh nhạc có thể đăng ký tiết mục cùng giáo viên hướng dẫn ngay trong giờ học.',
      '',
      '2026-11-20',
      1
    );
    insPost.run(
      '5 phút khởi động ngón mỗi ngày giúp bé học Piano tiến bộ nhanh hơn',
      'khoi-dong-ngon-giup-be-hoc-piano-tien-bo',
      'Âm nhạc',
      'Mẹo nhỏ giúp phụ huynh đồng hành cùng con luyện tập Piano và giữ nhịp đều tại nhà.',
      'Thay vì ép bé tập dồn 1 tiếng vào cuối tuần, mỗi ngày chỉ cần duy trì 15–20 phút với 5 phút khởi động ngón và 10 phút ghép đoạn ngắn cùng metronome sẽ giúp tay bé mềm dẻo và nhớ nốt tự nhiên hơn.',
      '',
      '2026-11-18',
      1
    );
    insPost.run(
      'Hướng dẫn đăng ký học thử miễn phí tại Trung tâm Âm nhạc Happy Days',
      'huong-dan-dang-ky-hoc-thu-tai-happy-day',
      'Chung',
      'Quy trình 3 bước gọn nhẹ giúp phụ huynh chọn đúng bộ môn Piano, Guitar, Violin, Trống hoặc Thanh nhạc phù hợp.',
      'Để giúp phụ huynh chọn đúng lộ trình ngay từ đầu, Happy Days tiếp nhận đăng ký học thử và kiểm tra cảm âm/nhịp điệu miễn phí cho học viên mới.\n\nChỉ cần để lại thông tin tại trang Đăng ký học thử, giáo vụ trung tâm sẽ chủ động liên hệ hẹn khung giờ phù hợp.',
      '',
      '2026-11-15',
      1
    );
  }
}

function ensureColumn(db, table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function recalculateEnrollment(db, enrollmentId) {
  const enr = db.prepare('SELECT * FROM enrollments WHERE id = ?').get(enrollmentId);
  if (!enr) return null;

  const holidays = db
    .prepare('SELECT holiday_date FROM holidays WHERE branch_id IS NULL OR branch_id = ?')
    .all(enr.branch_id)
    .map((h) => h.holiday_date);

  const records = db
    .prepare('SELECT id, session_date, status FROM attendance WHERE enrollment_id = ? ORDER BY session_date ASC, id ASC')
    .all(enrollmentId);

  let present = 0;
  let excused = 0;
  let excusedWithMakeup = 0;
  let excusedNoMakeup = 0;
  let absent = 0;
  let makeup = 0;
  const attendedDates = [];
  const excusedRecordIds = [];

  for (const r of records) {
    if (r.status === 'present') {
      present += 1;
      attendedDates.push(r.session_date);
    } else if (r.status === 'excused') {
      // TH2: Vắng có phép có bù
      excused += 1;
      excusedWithMakeup += 1;
      excusedRecordIds.push(r.id);
    } else if (r.status === 'excused_no_makeup') {
      // TH3: Vắng có phép nhưng KHÔNG bù (tính trừ buổi, không dời lịch kết thúc)
      excused += 1;
      excusedNoMakeup += 1;
      attendedDates.push(r.session_date);
    } else if (r.status === 'absent') {
      // TH1: Vắng không phép / không bù (xem như học buổi đó)
      absent += 1;
      attendedDates.push(r.session_date);
    } else if (r.status === 'makeup') {
      makeup += 1;
      attendedDates.push(r.session_date);
    }
  }

  // Synchronize makeup_completed flag on TH2 excused records
  if (excusedRecordIds.length > 0) {
    const updMakeup = db.prepare('UPDATE attendance SET makeup_completed = ? WHERE id = ?');
    excusedRecordIds.forEach((attId, idx) => {
      updMakeup.run(idx < makeup ? 1 : 0, attId);
    });
  }

  // Consumed sessions = present + absent (TH1) + excused_no_makeup (TH3) + makeup (completed makeup for TH2)
  const used = present + absent + excusedNoMakeup + makeup;
  const remaining = Math.max(0, enr.total_sessions - used);
  const uncompensatedExcused = Math.max(0, excusedWithMakeup - makeup);

  const { expectedEndDate } = calculateCourseSchedule({
    startDate: enr.start_date,
    studyDays: enr.study_days,
    totalSessions: enr.total_sessions,
    holidays,
    excusedCount: uncompensatedExcused,
    attendedDates,
  });

  const nextStatus =
    enr.status === 'Bảo lưu' || enr.status === 'Đã hủy'
      ? enr.status
      : remaining === 0
      ? 'Hoàn thành'
      : 'Đang học';

  db.prepare(
    `UPDATE enrollments
     SET used_sessions = ?, excused_sessions = ?, absent_sessions = ?, makeup_sessions = ?,
         remaining_sessions = ?, expected_end_date = ?, status = ?
     WHERE id = ?`
  ).run(used, excused, absent, makeup, remaining, expectedEndDate, nextStatus, enrollmentId);

  return db.prepare('SELECT * FROM enrollments WHERE id = ?').get(enrollmentId);
}

export function recalculateAllActiveEnrollments(db) {
  const rows = db.prepare("SELECT id FROM enrollments WHERE status IN ('Đang học', 'Hoàn thành')").all();
  for (const row of rows) {
    recalculateEnrollment(db, row.id);
  }
}

function seedInitialData(db) {
  // 1. Single Center Branch: Happy Days (Music Center)
  const insBranch = db.prepare('INSERT INTO branches (name, address, phone, qr_secret, latitude, longitude, gps_radius_m, strict_gps) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  insBranch.run('Happy Days', 'Trung tâm Âm nhạc Happy Days', '0909 759 026', 'QR-HAPPYDAY', 10.862901808628042, 106.74813748423793, 150, 0);

  // 2. Music Teachers
  const insTeacher = db.prepare(`
    INSERT INTO teachers (full_name, short_name, department, subjects, phone, email, work_days, periods_note, pay_type, rate_amount, work_history, branch_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const t1 = insTeacher.run('Vũ Thúy Hà', 'Sr Hà', 'Âm nhạc', 'Piano, Guitar', '0357611033', 'pigha2011@gmail.com', 'Thứ 2, Thứ 3, Thứ 5', '4 tiết/buổi', 'per_session', 80000, 'Từ 08/08/2022', 1).lastInsertRowid;
  const t2 = insTeacher.run('Nguyễn Mỹ Anh', 'Sr Mỹ Anh', 'Âm nhạc', 'Piano, Thanh nhạc', '0908112233', 'myanh.music@happyday.vn', 'Thứ 2, Thứ 4, Thứ 7', '4 tiết/buổi', 'per_session', 90000, 'Từ 15/05/2023', 1).lastInsertRowid;
  const t3 = insTeacher.run('Trần Ngọc Bích', 'Sr Bích', 'Âm nhạc', 'Trống, Violin, Guitar', '0912334455', 'bich.drum@happyday.vn', 'Thứ 3, Thứ 5, Thứ 7, CN', '3 tiết/buổi', 'per_session', 85000, 'Từ 10/01/2024', 1).lastInsertRowid;

  // 3. Users
  const insUser = db.prepare('INSERT INTO users (username, password_hash, full_name, role, department_scope, teacher_id) VALUES (?, ?, ?, ?, ?, ?)');
  insUser.run('admin', hashPassword('admin123'), 'Admin Quản lý chung', 'admin', 'all', null);
  insUser.run('giaovu', hashPassword('123456'), 'Giáo vụ Trung tâm', 'staff', 'all', null);
  insUser.run('srha', hashPassword('123456'), 'Sr Hà (GV Âm nhạc)', 'teacher', 'Âm nhạc', t1);
  insUser.run('srmyanh', hashPassword('123456'), 'Sr Mỹ Anh (GV Âm nhạc)', 'teacher', 'Âm nhạc', t2);
  insUser.run('srbich', hashPassword('123456'), 'Sr Bích (GV Âm nhạc)', 'teacher', 'Âm nhạc', t3);

  // 4. Music Courses: All 43 official Piano & LCM courses (15/12/2026) + Guitar/Trống/Thanh nhạc/Violin
  const insCourse = db.prepare(`
    INSERT INTO courses (name, department, subject, class_format, level, sessions_count, price, duration_minutes, description)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const c of OFFICIAL_PIANO_COURSES) {
    const desc =
      c.track === 'lcm'
        ? `Khóa luyện thi chứng chỉ quốc tế ${c.pricingGroup} (${c.classFormat})`
        : c.track === 'special'
        ? 'Khóa học Piano cá nhân chương trình đặc biệt / trẻ trị liệu'
        : `Khóa học Piano chuẩn lộ trình ${c.pricingGroup} (${c.classFormat} • ${c.sessions} buổi)`;
    insCourse.run(
      c.name,
      'Âm nhạc',
      c.subject,
      c.classFormat,
      c.pricingGroup,
      c.sessions,
      c.price,
      c.durationMinutes,
      desc
    );
  }

  const extraCourses = [
    ['Guitar Đệm hát Nhóm 12b_CB', 'Âm nhạc', 'Guitar', 'Nhóm', 'CB 1', 12, 1800000, 60, 'Guitar đệm hát căn bản theo nhóm'],
    ['Guitar Cá nhân 12b_TC', 'Âm nhạc', 'Guitar', "Cá nhân 30'", 'TC 1', 12, 3000000, 45, 'Kèm 1-1 kỹ thuật solo & đệm hát'],
    ['Trống Nhóm 12b_CB', 'Âm nhạc', 'Trống', 'Nhóm', 'CB 1', 12, 1950000, 60, 'Trống Jazz / Cajon căn bản'],
    ['Thanh nhạc Cá nhân 12b', 'Âm nhạc', 'Thanh nhạc', "Cá nhân 30'", 'CB 1', 12, 3240000, 45, 'Luyện thanh, hơi thở và xử lý ca khúc'],
    ['Violin 2HV 12b_SC', 'Âm nhạc', 'Violin', '2HV', 'SC 1', 12, 3300000, 45, 'Violin nền tảng 2 học viên'],
  ];
  for (const c of extraCourses) {
    insCourse.run(...c);
  }
  db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run('piano_catalog_version', PIANO_CATALOG_VERSION);

  // 5. Curriculums inventory (23 Music books from Excel)
  const insCurr = db.prepare(`
    INSERT INTO curriculums (name, department, import_date, cost_price, sell_price, qty_in, qty_sold, stock, min_stock, branch_name)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const excelCurriculums = [
    ['Adventures Level 1', 'Âm nhạc', '20/11/2026', 0, 250000, 20, 1, 19, 5, 'Happy Days'],
    ['Adventures Level 2A', 'Âm nhạc', '20/11/2026', 0, 250000, 10, 0, 10, 5, 'Happy Days'],
    ['Adventures Level 2B', 'Âm nhạc', '20/11/2026', 0, 250000, 15, 0, 15, 5, 'Happy Days'],
    ['Adventures Level 3A', 'Âm nhạc', '20/11/2026', 0, 250000, 15, 0, 15, 5, 'Happy Days'],
    ['Adventures Level 3B', 'Âm nhạc', '20/11/2026', 0, 250000, 15, 0, 15, 5, 'Happy Days'],
    ['Adventures Level 4', 'Âm nhạc', '20/11/2026', 0, 250000, 6, 0, 6, 5, 'Happy Days'],
    ['Adventures Level 5', 'Âm nhạc', '20/11/2026', 0, 250000, 3, 0, 3, 5, 'Happy Days'],
    ['Happy Piano 1A', 'Âm nhạc', '20/11/2026', 0, 100000, 11, 0, 11, 5, 'Happy Days'],
    ['Happy Piano 1B', 'Âm nhạc', '20/11/2026', 0, 100000, 4, 0, 4, 5, 'Happy Days'],
    ['Lesson Accelerated 1A', 'Âm nhạc', '20/11/2026', 0, 200000, 4, 0, 4, 5, 'Happy Days'],
    ['Lesson Accelerated 1B', 'Âm nhạc', '20/11/2026', 0, 200000, 8, 0, 8, 5, 'Happy Days'],
    ['Lesson Accelerated 2A', 'Âm nhạc', '20/11/2026', 0, 200000, 7, 0, 7, 5, 'Happy Days'],
    ['Lesson Accelerated 2B', 'Âm nhạc', '20/11/2026', 0, 200000, 3, 0, 3, 5, 'Happy Days'],
    ['Theory Accelerated 1', 'Âm nhạc', '20/11/2026', 0, 40000, 5, 0, 5, 5, 'Happy Days'],
    ['Theory Accelerated 2', 'Âm nhạc', '20/11/2026', 0, 40000, 15, 0, 15, 5, 'Happy Days'],
    ['Theory Adventures Level 1', 'Âm nhạc', '20/11/2026', 0, 40000, 9, 0, 9, 5, 'Happy Days'],
    ['Theory Adventures Level 2A', 'Âm nhạc', '20/11/2026', 0, 40000, 10, 0, 10, 5, 'Happy Days'],
    ['Theory Adventures Level 2B', 'Âm nhạc', '20/11/2026', 0, 40000, 14, 0, 14, 5, 'Happy Days'],
    ['Theory Adventures Level 3A', 'Âm nhạc', '20/11/2026', 0, 40000, 15, 0, 15, 5, 'Happy Days'],
    ['Theory Adventures Level 3B', 'Âm nhạc', '20/11/2026', 0, 40000, 14, 0, 14, 5, 'Happy Days'],
    ['Theory Adventures Level 4', 'Âm nhạc', '20/11/2026', 0, 40000, 6, 0, 6, 5, 'Happy Days'],
    ['Theory Adventures Level 5', 'Âm nhạc', '20/11/2026', 0, 40000, 3, 0, 3, 5, 'Happy Days'],
    ['Theory Happy Piano', 'Âm nhạc', '23/11/2026', 0, 90000, 1, 0, 1, 5, 'Happy Days'],
  ];
  for (const row of excelCurriculums) insCurr.run(...row);

  // 6. Holidays
  const insHoliday = db.prepare('INSERT INTO holidays (holiday_date, name) VALUES (?, ?)');
  insHoliday.run('2026-12-25', 'Nghỉ lễ Giáng Sinh');
  insHoliday.run('2027-01-01', 'Tết Dương Lịch 2027');

  // 7. Sample Music Students & Enrollments
  const insStudent = db.prepare(`
    INSERT INTO students (code, short_name, full_name, dob, birth_year, gender, religion, parent_name, parent_phone, department, branch_id, portal_token, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const s1 = insStudent.run('HV001', 'An', 'Lê Thụy Tâm An', '2016-01-30', 2016, 'Nữ', 'Công giáo', 'Chị Diệu Trang', '0909759026', 'Âm nhạc', 1, generatePortalToken('ph'), 'Bé học rất chăm, thích hợp tấu cùng bạn').lastInsertRowid;
  const s2 = insStudent.run('HV002', 'Minh Khôi', 'Nguyễn Minh Khôi', '2017-05-14', 2017, 'Nam', 'Không', 'Anh Quốc Bảo', '0903112244', 'Âm nhạc', 1, generatePortalToken('ph'), 'Học Piano nhóm lớp SC 1&2').lastInsertRowid;
  const s4 = insStudent.run('HV004', 'Gia Huy', 'Phạm Gia Huy', '2014-03-11', 2014, 'Nam', 'Công giáo', 'Anh Hoàng Dũng', '0977889900', 'Âm nhạc', 1, generatePortalToken('ph'), 'Thích nhạc nhẹ và đệm hát Guitar').lastInsertRowid;

  const insEnroll = db.prepare(`
    INSERT INTO enrollments (
      student_id, course_id, teacher_id, branch_id, department, subject, class_format, level,
      curriculum_name, course_name, is_custom_sessions, total_sessions, fee_per_session, tuition_fee,
      discount_amount, final_fee, study_days, study_time, room, start_date, expected_end_date
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const c1Id = db.prepare("SELECT id FROM courses WHERE name = 'CB2 & CB3_2HV_12b'").get()?.id || null;
  const c2Id = db.prepare("SELECT id FROM courses WHERE name = 'SC1 & SC2_N_12b'").get()?.id || null;
  const c5Id = db.prepare("SELECT id FROM courses WHERE name = 'Guitar Đệm hát Nhóm 12b_CB'").get()?.id || null;

  const e1 = insEnroll.run(s1, c1Id, t2, 1, 'Âm nhạc', 'Piano', '2HV', 'CB2', 'Adv 3B', 'CB2 & CB3_2HV_12b', 0, 12, 275000, 3300000, 0, 3300000, '2,4', '17:00-17:45', 'Phòng Piano 1', '2026-10-12', '2026-11-30').lastInsertRowid;
  const e2 = insEnroll.run(s2, c2Id, t1, 1, 'Âm nhạc', 'Piano', 'Nhóm', 'SC1', 'HP 1A', 'SC1 & SC2_N_12b', 0, 12, 147500, 1770000, 0, 1770000, '3,5', '17:30-18:30', 'Phòng Piano 2', '2026-11-03', '2026-12-15').lastInsertRowid;
  const e5 = insEnroll.run(s4, c5Id, t3, 1, 'Âm nhạc', 'Guitar', 'Nhóm', 'CB 1', 'Guitar Đệm hát Cơ bản', 'Guitar Đệm hát Nhóm 12b_CB', 0, 12, 150000, 1800000, 0, 1800000, '5,7', '18:30-19:30', 'Phòng Nhạc cụ', '2026-10-22', '2026-12-03').lastInsertRowid;

  // Curriculum change history
  const insCurrHist = db.prepare('INSERT INTO curriculum_history (student_id, enrollment_id, curriculum_name, level, changed_date, note) VALUES (?, ?, ?, ?, ?, ?)');
  insCurrHist.run(s1, e1, 'Adv 3A', 'CB1', '2026-07-05', 'Hoàn thành xuất sắc Adv 3A');
  insCurrHist.run(s1, e1, 'Adv 3B', 'CB2', '2026-10-12', 'Chuyển lên giáo trình Adv 3B (CB2 & CB3_2HV_12b)');

  const insAtt = db.prepare('INSERT INTO attendance (enrollment_id, student_id, teacher_id, session_date, study_time, status, note) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const e1Dates = ['2026-10-12', '2026-10-14', '2026-10-19', '2026-10-21', '2026-10-26', '2026-10-28', '2026-11-02', '2026-11-04', '2026-11-09', '2026-11-11', '2026-11-16'];
  for (const d of e1Dates) {
    insAtt.run(e1, s1, t2, d, '17:00-17:45', 'present', 'Tập đúng nhịp, tay mềm');
  }
  const e5Dates = ['2026-10-22', '2026-10-24', '2026-10-29', '2026-10-31', '2026-11-05', '2026-11-07', '2026-11-12', '2026-11-14', '2026-11-19', '2026-11-21'];
  for (const d of e5Dates) {
    insAtt.run(e5, s4, t3, d, '18:30-19:30', 'present', 'Chuyển hợp âm mượt');
  }
  const e2Dates = ['2026-11-03', '2026-11-05', '2026-11-10', '2026-11-12', '2026-11-17', '2026-11-19', '2026-11-24'];
  for (const d of e2Dates) {
    insAtt.run(e2, s2, t1, d, '17:30-18:30', 'present', 'Thuộc nốt nhanh');
  }

  recalculateAllActiveEnrollments(db);

  // Progress notes (approved sample for Parent Portal + pending sample for Giáo vụ approval queue)
  const insNote = db.prepare('INSERT INTO progress_notes (student_id, enrollment_id, teacher_id, note_date, note_type, skill_scores, comment, approval_status, reviewed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  insNote.run(s1, e1, t2, '2026-11-16', 'Định kỳ', JSON.stringify({ 'Nhịp điệu': 'Vững nhịp, ổn định', 'Kỹ thuật ngón / Hơi': 'Tay mềm, đúng tư thế', 'Nhạc lý / Đọc sheet': 'Đọc sheet nhanh', 'Biểu cảm': 'Tự tin, có sắc thái' }), 'Tâm An đọc sheet nhạc nhanh, giữ nhịp ổn định. Chuẩn bị qua bài tổng kết khóa.', 'approved', '2026-11-16 18:00:00');
  insNote.run(s4, e5, t3, '2026-11-22', 'Định kỳ', JSON.stringify({ 'Nhịp điệu': 'Ổn định', 'Kỹ thuật ngón / Hơi': 'Chuyển hợp âm khá', 'Nhạc lý / Đọc sheet': 'Nắm nhịp cơ bản', 'Biểu cảm': 'Tập trung tốt' }), 'Gia Huy giữ nhịp ổn định, đang tập chuyển hợp âm mượt hơn ở đoạn điệp khúc.', 'pending', '');

  // Invoices & Payments
  const insInv = db.prepare('INSERT INTO invoices (invoice_no, student_id, enrollment_id, title, items_json, total_amount, paid_amount, due_date, course_start_date, course_end_date, status, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const inv1 = insInv.run('HP-2026-001', s1, e1, 'Học phí CB2 & CB3_2HV_12b', JSON.stringify([{ name: 'CB2 & CB3_2HV_12b', qty: 1, price: 3300000 }]), 3300000, 3300000, '2026-10-15', '2026-10-12', '2026-11-18', 'Đã thanh toán', 'Đóng đủ đầu khóa').lastInsertRowid;
  const inv2 = insInv.run('HP-2026-002', s2, e2, 'Học phí SC1 & SC2_N_12b', JSON.stringify([{ name: 'SC1 & SC2_N_12b', qty: 1, price: 1770000 }]), 1770000, 1770000, '2026-11-05', '2026-11-03', '2026-12-10', 'Đã thanh toán', 'Đóng đủ đầu khóa').lastInsertRowid;
  insInv.run('HP-2026-003', s4, e5, 'Học phí Guitar Đệm hát 12b', JSON.stringify([{ name: 'Guitar Đệm hát Nhóm 12b_CB', qty: 1, price: 1800000 }]), 1800000, 0, '2026-11-28', '2026-10-22', '2026-11-28', 'Chưa thu', 'Nhắc báo phí trước kết khóa');

  const insPay = db.prepare('INSERT INTO payments (invoice_id, receipt_no, amount, method, paid_date, note) VALUES (?, ?, ?, ?, ?, ?)');
  insPay.run(inv1, 'BL-2026-001', 3300000, 'Chuyển khoản', '2026-10-12', 'CK Vietcombank chị Diệu Trang');
  insPay.run(inv2, 'BL-2026-002', 1770000, 'Chuyển khoản', '2026-11-03', 'CK anh Quốc Bảo');

  // Teacher QR Check-ins
  const insCheckin = db.prepare('INSERT INTO teacher_checkins (teacher_id, branch_id, checkin_date, checkin_time, checkout_time, sessions_taught, method, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  insCheckin.run(t1, 1, '2026-11-24', '16:50', '19:30', 3, 'QR', 'Ca chiều Piano nhóm');
  insCheckin.run(t2, 1, '2026-11-25', '16:45', '19:15', 3, 'QR', 'Ca chiều Piano 2HV & Cá nhân');

  // Operating Expenses
  const insExp = db.prepare('INSERT INTO expenses (expense_date, category, department, title, amount, branch_id, note) VALUES (?, ?, ?, ?, ?, ?, ?)');
  insExp.run('2026-11-05', 'Mặt bằng', 'Chung', 'Thuê mặt bằng tháng 11', 6500000, 1, 'Thanh toán định kỳ');
  insExp.run('2026-11-10', 'Nhạc cụ / Học liệu', 'Âm nhạc', 'Lên dây đàn Piano phòng 1 & 2', 800000, 1, 'Bảo dưỡng định kỳ');
  insExp.run('2026-11-12', 'Điện nước', 'Chung', 'Tiền điện, internet tháng 11', 1250000, 1, 'Hóa đơn hàng tháng');
}
