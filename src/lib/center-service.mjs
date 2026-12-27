import { cookies } from 'next/headers.js';
import * as XLSX from 'xlsx';
import {
  PERMISSION_CATALOG,
  ROLE_PERMISSIONS,
  createSessionToken,
  generatePortalToken,
  hashPassword,
  resolveEffectivePermissions,
  verifyPassword,
  verifySessionToken,
} from '../../lib/auth.mjs';
import { asAsyncDb, closeAppDb, getAppDb } from '../../lib/db-adapter.mjs';
import { recalculateAllActiveEnrollments, recalculateEnrollment } from '../../lib/db-recalc.mjs';
import { generateQrSvg } from '../../lib/qr.mjs';
import {
  addDays,
  calculateCourseSchedule,
  daysBetweenISO,
  findScheduleConflicts,
  parseISODate,
  parseStudyDays,
  parseTimeRangeMinutes,
  toISODate,
} from '../../lib/schedule.mjs';
import { SUPPORTED_BANKS, buildVietQrPayload } from '../../lib/vietqr.mjs';
import { calculateDistanceMeters, evaluateCheckinGps } from '../../lib/geo.mjs';
import { slugifyVN } from '../../lib/validation.mjs';
import {
  CLASS_FORMATS,
  LEGACY_TO_OFFICIAL_COURSE_MAP,
  OFFICIAL_PIANO_COURSES,
  PIANO_CATALOG_VERSION,
  PIANO_CURRICULUMS,
  isIndividualClassFormat,
  resolvePianoCourse,
} from '../../lib/piano-curriculum.mjs';
import {
  EXCEL_IMPORT_MODULES,
  buildModuleTemplateWorkbook,
  normalizeTemplateModule,
} from '../../lib/excel-templates.mjs';
import { openFastXlsxWorkbook } from '../../lib/xlsx-fast-read.mjs';
import { applyStudentFiltersAndSort, getPrimaryEnrollment } from './student-view.mjs';

export {
  EXCEL_IMPORT_MODULES,
  OFFICIAL_PIANO_COURSES,
  PERMISSION_CATALOG,
  PIANO_CATALOG_VERSION,
  PIANO_CURRICULUMS,
  normalizeTemplateModule,
  ROLE_PERMISSIONS,
  SUPPORTED_BANKS,
  asAsyncDb,
  buildVietQrPayload,
  calculateCourseSchedule,
  calculateDistanceMeters,
  createSessionToken,
  evaluateCheckinGps,
  generatePortalToken,
  generateQrSvg,
  hashPassword,
  isIndividualClassFormat,
  recalculateAllActiveEnrollments,
  recalculateEnrollment,
  resolveEffectivePermissions,
  resolvePianoCourse,
  verifyPassword,
};

const globalForSchema = globalThis;

export async function ensureEnrollmentExtensionColumns(dbHandle = null) {
  const db = dbHandle ? asAsyncDb(dbHandle) : await getAppDb();
  if (db.dialect !== 'postgres') return;
  if (globalForSchema.__happyDaysEnrExtMigrated) return;
  try {
    await db.exec(`
      ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS package_no INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS joined_existing_group INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS group_ref_start_date TEXT DEFAULT '';
      ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS renewal_status TEXT DEFAULT '';
      ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS renewal_notified_at TEXT DEFAULT '';
      ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS renewal_note TEXT DEFAULT '';
    `);
    globalForSchema.__happyDaysEnrExtMigrated = true;
  } catch {
    // Non-fatal if user lacks DDL rights on already-migrated schema
  }
}

export async function nextStudentPackageNo(dbHandle, studentId) {
  const db = asAsyncDb(dbHandle);
  const row = await db.get('SELECT COUNT(*) as c FROM enrollments WHERE student_id = ?', Number(studentId));
  return Number(row?.c || 0) + 1;
}

export async function getDb() {
  const db = await getAppDb();
  await ensureEnrollmentExtensionColumns(db);
  return db;
}

export function closeDb() {
  return closeAppDb();
}

export function todayISO() {
  return toISODate(new Date());
}

export function nowTimeHM() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export async function getSettingsMap(dbHandle = null) {
  const db = dbHandle ? asAsyncDb(dbHandle) : await getDb();
  const rows = await db.all('SELECT key, value FROM settings');
  const map = {};
  for (const r of rows) map[r.key] = r.value;
  return map;
}

export async function ensurePianoCatalogSynced(dbHandle = null, { force = false } = {}) {
  const db = dbHandle ? asAsyncDb(dbHandle) : await getDb();
  if (!force) {
    const verRow = await db.get("SELECT value FROM settings WHERE key = 'piano_catalog_version'");
    if (verRow?.value === PIANO_CATALOG_VERSION) return { synced: false, updated: 0, inserted: 0 };
  }

  const existingCourses = await db.all('SELECT * FROM courses ORDER BY id ASC');
  const byNormName = new Map();
  const usedSlugs = new Set();
  for (const c of existingCourses) {
    byNormName.set(String(c.name || '').replace(/\s+/g, ' ').trim().toLowerCase(), c);
    if (c.slug) usedSlugs.add(c.slug);
  }

  // Reverse map officialName -> legacyNames
  const legacyByOfficial = new Map();
  for (const [legacyName, officialName] of Object.entries(LEGACY_TO_OFFICIAL_COURSE_MAP)) {
    const key = officialName.toLowerCase();
    if (!legacyByOfficial.has(key)) legacyByOfficial.set(key, []);
    legacyByOfficial.get(key).push(legacyName);
  }

  let updated = 0;
  let inserted = 0;

  for (const item of OFFICIAL_PIANO_COURSES) {
    const normOfficial = item.name.replace(/\s+/g, ' ').trim().toLowerCase();
    let existing = byNormName.get(normOfficial);
    if (!existing) {
      const legacyNames = legacyByOfficial.get(normOfficial) || [];
      for (const leg of legacyNames) {
        const hit = byNormName.get(leg.replace(/\s+/g, ' ').trim().toLowerCase());
        if (hit) {
          existing = hit;
          break;
        }
      }
    }

    const desc =
      item.track === 'lcm'
        ? `Khóa luyện thi chứng chỉ quốc tế ${item.pricingGroup} (${item.classFormat})`
        : item.track === 'special'
        ? 'Khóa học Piano cá nhân chương trình đặc biệt / trẻ trị liệu'
        : `Khóa học Piano chuẩn lộ trình ${item.pricingGroup} (${item.classFormat} • ${item.sessions} buổi)`;

    if (existing) {
      await db.run(
        `UPDATE courses
         SET name = ?, department = 'Âm nhạc', subject = ?, class_format = ?, level = ?,
             sessions_count = ?, price = ?, duration_minutes = ?, description = ?,
             active = 1, show_tuition = ?, featured = ?
         WHERE id = ?`,
        item.name,
        item.subject,
        item.classFormat,
        item.pricingGroup,
        item.sessions,
        item.price,
        item.durationMinutes,
        existing.description || desc,
        item.showTuition ?? 1,
        item.featured ? 1 : existing.featured || 0,
        existing.id
      );
      byNormName.set(normOfficial, { ...existing, name: item.name });
      updated += 1;
    } else {
      let baseSlug = slugifyVN(item.name) || 'khoa-hoc-piano';
      let finalSlug = baseSlug;
      let suffix = 2;
      while (usedSlugs.has(finalSlug)) {
        finalSlug = `${baseSlug}-${suffix}`;
        suffix += 1;
      }
      usedSlugs.add(finalSlug);

      const summary = `Chương trình ${item.subject} hình thức ${item.classFormat} (${item.pricingGroup}) giúp học viên nắm vững nhịp điệu, kỹ thuật và tự tin biểu diễn.`;
      const audience =
        item.track === 'lcm'
          ? `Học viên luyện thi chứng chỉ quốc tế ${item.pricingGroup}`
          : item.track === 'special'
          ? 'Chương trình âm nhạc trị liệu kèm 1-1 theo lộ trình riêng'
          : `Học viên theo lộ trình ${item.pricingGroup} (${item.classFormat})`;
      const outcomes = JSON.stringify([
        `Hoàn thiện mục tiêu kỹ thuật và đọc bản nhạc chuẩn trình độ ${item.pricingGroup}`,
        'Thực hành đúng tư thế tay, giữ nhịp ổn định với metronome',
        'Tự tin biểu diễn tác phẩm tổng kết cuối khóa',
      ]);
      const syllabus = JSON.stringify([
        'Khởi động kỹ thuật ngón, cảm âm và tiết tấu theo giáo trình',
        'Phân tích bản nhạc, luyện từng tay và ghép hai tay hoàn chỉnh',
        'Ráp sắc thái biểu cảm và kiểm tra / biểu diễn cuối khóa',
      ]);
      const faq = JSON.stringify([
        {
          question: 'Khi đổi lên giáo trình mới học phí được tính như thế nào?',
          answer: 'Hệ thống tự động nâng trình độ, mã khóa học và mức học phí chuẩn tương ứng với giáo trình mới, đồng bộ ngay trên Cổng Phụ huynh.',
        },
      ]);

      await db.run(
        `INSERT INTO courses (
          name, department, subject, class_format, level, sessions_count, price, duration_minutes,
          description, active, slug, summary, audience, outcomes_json, syllabus_json, faq_json,
          featured, published, show_tuition
        ) VALUES (?, 'Âm nhạc', ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        item.name,
        item.subject,
        item.classFormat,
        item.pricingGroup,
        item.sessions,
        item.price,
        item.durationMinutes,
        desc,
        finalSlug,
        summary,
        audience,
        outcomes,
        syllabus,
        faq,
        item.featured ? 1 : 0,
        item.showTuition ?? 1
      );
      inserted += 1;
    }
  }

  // Deactivate discontinued legacy Piano 2HV SC 1&2 course if present (keeps historical enrollment FK intact)
  const discontinued = byNormName.get('piano 2hv 12b_sc 1&2');
  if (discontinued) {
    await db.run('UPDATE courses SET active = 0, published = 0 WHERE id = ?', discontinued.id);
  }

  await db.run(
    `INSERT INTO settings (key, value) VALUES ('piano_catalog_version', ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
    PIANO_CATALOG_VERSION
  );

  return { synced: true, updated, inserted };
}

export async function ensureResolvedPianoCourse(dbHandle, { curriculumName = '', classFormat = '', sessionsCount = 0, fallbackLevel = '' } = {}) {
  const db = asAsyncDb(dbHandle);
  await ensurePianoCatalogSynced(db);
  const dbCourses = await db.all('SELECT * FROM courses WHERE active = 1');
  const resolved = resolvePianoCourse({
    curriculumName,
    classFormat,
    sessionsCount,
    fallbackLevel,
    dbCourses,
  });
  if (!resolved) return null;

  if (!resolved.courseId) {
    const existing = await db.get('SELECT * FROM courses WHERE LOWER(name) = LOWER(?)', resolved.courseName);
    if (existing) {
      resolved.courseId = existing.id;
    } else {
      const slug = slugifyVN(resolved.courseName) || `khoa-hoc-${Date.now()}`;
      const info = await db.run(
        `INSERT INTO courses (name, department, subject, class_format, level, sessions_count, price, duration_minutes, description, active, slug, published, show_tuition)
         VALUES (?, 'Âm nhạc', ?, ?, ?, ?, ?, ?, ?, 1, ?, 1, 1)`,
        resolved.courseName,
        resolved.subject,
        resolved.classFormat,
        resolved.pricingGroup,
        resolved.sessionsCount,
        resolved.tuitionFee,
        resolved.durationMinutes,
        `Khóa học ${resolved.courseName}`,
        slug
      );
      resolved.courseId = Number(info.lastInsertRowid);
    }
  }
  return resolved;
}

export async function syncEnrollmentInvoice(dbHandle, enrollment, { reason = '' } = {}) {
  if (!enrollment?.id) return { updated: false };
  const db = asAsyncDb(dbHandle);
  const inv = await db.get(
    'SELECT * FROM invoices WHERE enrollment_id = ? ORDER BY id DESC LIMIT 1',
    Number(enrollment.id)
  );
  if (!inv) return { updated: false };

  const nextTotal = Math.max(0, Number(enrollment.final_fee) || 0);
  const paid = Math.max(0, Number(inv.paid_amount) || 0);
  const nextStatus =
    nextTotal > 0 && paid >= nextTotal
      ? 'Đã thanh toán'
      : paid > 0
      ? 'Thu một phần'
      : 'Chưa thu';

  const nextTitle = `Học phí ${enrollment.course_name}`;
  const nextItems = JSON.stringify([{ name: enrollment.course_name, qty: 1, price: nextTotal }]);
  const baseNote = String(inv.note || '').trim();
  const nextNote = reason
    ? baseNote && !baseNote.includes(reason)
      ? `${baseNote} • ${reason}`
      : reason
    : baseNote;

  await db.run(
    `UPDATE invoices
     SET title = ?, items_json = ?, total_amount = ?, course_start_date = ?, course_end_date = ?, status = ?, note = ?
     WHERE id = ?`,
    nextTitle,
    nextItems,
    nextTotal,
    enrollment.start_date || inv.course_start_date || '',
    enrollment.expected_end_date || inv.course_end_date || '',
    nextStatus,
    nextNote,
    inv.id
  );

  return {
    updated: true,
    invoiceId: inv.id,
    invoiceNo: inv.invoice_no,
    totalAmount: nextTotal,
    paidAmount: paid,
    balance: Math.max(0, nextTotal - paid),
    status: nextStatus,
  };
}

export function getEffectiveDept(user) {
  if (!user || user.role === 'admin') return null;
  if (!user.department_scope || user.department_scope === 'all') return null;
  return user.department_scope;
}

export function getTeacherScopeId(user) {
  if (!user || user.role !== 'teacher') return null;
  return user.teacher_id ? Number(user.teacher_id) : -1;
}

export async function teacherTeachesStudent(dbHandle, teacherId, studentId) {
  if (!teacherId || Number(teacherId) <= 0 || !studentId) return false;
  const db = asAsyncDb(dbHandle);
  const row = await db.get(
    'SELECT 1 as ok FROM enrollments WHERE teacher_id = ? AND student_id = ? LIMIT 1',
    Number(teacherId),
    Number(studentId)
  );
  return Boolean(row);
}

export async function teacherOwnsEnrollment(dbHandle, teacherId, enrollmentId) {
  if (!teacherId || Number(teacherId) <= 0 || !enrollmentId) return false;
  const db = asAsyncDb(dbHandle);
  const row = await db.get(
    'SELECT 1 as ok FROM enrollments WHERE id = ? AND teacher_id = ? LIMIT 1',
    Number(enrollmentId),
    Number(teacherId)
  );
  return Boolean(row);
}

export function currentYear() {
  return String(new Date().getFullYear());
}

export async function getRolePermissionOverrides(dbHandle = null) {
  const db = dbHandle ? asAsyncDb(dbHandle) : await getDb();
  const row = await db.get("SELECT value FROM settings WHERE key = 'role_permissions_override'");
  if (!row || !row.value) return {};
  try {
    const parsed = JSON.parse(row.value);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function parseUserPermissionsOverride(rawJson) {
  if (!rawJson) return null;
  try {
    const parsed = JSON.parse(rawJson);
    return parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export async function getSessionUser(req) {
  let token = '';
  if (req) {
    const authHeader = req.headers.get('authorization') || '';
    if (authHeader.startsWith('Bearer ')) token = authHeader.slice(7).trim();
  }
  if (!token) {
    const cookieStore = await cookies();
    token = cookieStore.get('hd_session')?.value || '';
  }
  const payload = verifySessionToken(token);
  if (!payload) return null;
  const db = await getDb();
  const user = await db.get(
    'SELECT id, username, full_name, role, department_scope, teacher_id, active, permissions_json FROM users WHERE id = ?',
    payload.id
  );
  if (!user || !user.active) return null;
  const roleOverrides = await getRolePermissionOverrides(db);
  const userOverrides = parseUserPermissionsOverride(user.permissions_json);
  const permissions = resolveEffectivePermissions(user.role, roleOverrides, userOverrides);
  return {
    id: user.id,
    username: user.username,
    full_name: user.full_name,
    role: user.role,
    department_scope: user.role === 'admin' ? 'all' : (user.department_scope || 'all'),
    teacher_id: user.teacher_id,
    active: user.active,
    permissions,
  };
}

export async function requireApiUser(req, permKey = null) {
  const user = await getSessionUser(req);
  if (!user) {
    return { error: Response.json({ error: 'Vui lòng đăng nhập để tiếp tục' }, { status: 401 }) };
  }
  if (permKey && user.role !== 'admin' && !(user.permissions && user.permissions[permKey])) {
    return { error: Response.json({ error: 'Bạn không có quyền thực hiện thao tác này' }, { status: 403 }) };
  }
  return { user };
}

export async function nextCode(dbHandle, table, col, prefix) {
  const db = asAsyncDb(dbHandle);
  const rows = await db.all(`SELECT ${col} as code FROM ${table} WHERE ${col} LIKE ?`, `${prefix}%`);
  let maxNum = 0;
  const existing = new Set();
  for (const r of rows) {
    const code = String(r.code || '');
    existing.add(code);
    if (code.startsWith(prefix)) {
      const suffix = code.slice(prefix.length);
      if (/^\d+$/.test(suffix)) {
        const n = Number(suffix);
        if (n > maxNum) maxNum = n;
      }
    }
  }
  let num = maxNum + 1;
  let candidate = `${prefix}${String(num).padStart(3, '0')}`;
  while (existing.has(candidate)) {
    num += 1;
    candidate = `${prefix}${String(num).padStart(3, '0')}`;
  }
  return candidate;
}

export async function getScheduleEvents(fromISO, toISO, filters = {}, dbHandle = null) {
  const db = dbHandle ? asAsyncDb(dbHandle) : await getDb();
  const start = parseISODate(fromISO);
  const end = parseISODate(toISO);
  if (!start || !end) return [];

  const holidays = await db.all('SELECT * FROM holidays');
  const holidayByDate = new Map();
  for (const h of holidays) holidayByDate.set(h.holiday_date, h);

  let sql = `
    SELECT e.*, s.full_name as student_name, s.short_name as student_short_name,
           s.parent_phone, s.portal_token, t.short_name as teacher_name, b.name as branch_name
    FROM enrollments e
    JOIN students s ON s.id = e.student_id
    LEFT JOIN teachers t ON t.id = e.teacher_id
    LEFT JOIN branches b ON b.id = e.branch_id
    WHERE e.status IN ('Đang học', 'Hoàn thành')
  `;
  const params = [];
  if (filters.teacherId) {
    sql += ' AND e.teacher_id = ?';
    params.push(Number(filters.teacherId));
  }
  if (filters.branchId) {
    sql += ' AND e.branch_id = ?';
    params.push(Number(filters.branchId));
  }
  if (filters.department) {
    sql += ' AND e.department = ?';
    params.push(filters.department);
  }

  const enrollments = await db.all(sql, ...params);
  const attRows = await db.all(
    `SELECT a.*, t.short_name as att_teacher_name
     FROM attendance a
     LEFT JOIN teachers t ON t.id = a.teacher_id
     WHERE a.session_date BETWEEN ? AND ?`,
    fromISO,
    toISO
  );
  const attMap = new Map();
  for (const a of attRows) attMap.set(`${a.enrollment_id}_${a.session_date}`, a);

  const events = [];
  const seenKeys = new Set();

  for (const enr of enrollments) {
    const jsDays = parseStudyDays(enr.study_days);
    let cur = new Date(start.getTime());
    let guard = 0;
    while (cur <= end && guard < 400) {
      const iso = toISODate(cur);
      const key = `${enr.id}_${iso}`;
      const holiday = holidayByDate.get(iso);
      const att = attMap.get(key);

      if (att) {
        events.push({
          enrollment_id: enr.id,
          student_id: enr.student_id,
          student_name: enr.student_name,
          student_short_name: enr.student_short_name,
          portal_token: enr.portal_token,
          teacher_id: att.teacher_id || enr.teacher_id,
          teacher_name: att.att_teacher_name || enr.teacher_name || 'Chưa phân công',
          is_substitute: Boolean(att.teacher_id && enr.teacher_id && Number(att.teacher_id) !== Number(enr.teacher_id)),
          branch_id: enr.branch_id,
          branch_name: enr.branch_name || '',
          department: enr.department,
          subject: enr.subject,
          class_format: enr.class_format,
          course_name: enr.course_name,
          session_date: iso,
          study_time: att.study_time || enr.study_time,
          room: enr.room,
          remaining_sessions: enr.remaining_sessions,
          total_sessions: enr.total_sessions,
          used_sessions: enr.used_sessions,
          attendance_status: att.status,
          attendance_note: att.note,
          count_teacher_pay: att.count_teacher_pay === null || att.count_teacher_pay === undefined ? null : Boolean(att.count_teacher_pay),
          makeup_mode: att.makeup_mode || '',
          makeup_date: att.makeup_date || '',
          makeup_deadline: att.makeup_deadline || '',
          makeup_completed: Boolean(att.makeup_completed),
        });
        seenKeys.add(key);
      } else if (
        enr.status === 'Đang học' &&
        jsDays.includes(cur.getDay()) &&
        iso >= enr.start_date &&
        iso <= enr.expected_end_date &&
        !(holiday && (!holiday.branch_id || holiday.branch_id === enr.branch_id))
      ) {
        events.push({
          enrollment_id: enr.id,
          student_id: enr.student_id,
          student_name: enr.student_name,
          student_short_name: enr.student_short_name,
          portal_token: enr.portal_token,
          teacher_id: enr.teacher_id,
          teacher_name: enr.teacher_name || 'Chưa phân công',
          branch_id: enr.branch_id,
          branch_name: enr.branch_name || '',
          department: enr.department,
          subject: enr.subject,
          class_format: enr.class_format,
          course_name: enr.course_name,
          session_date: iso,
          study_time: enr.study_time,
          room: enr.room,
          remaining_sessions: enr.remaining_sessions,
          total_sessions: enr.total_sessions,
          used_sessions: enr.used_sessions,
          attendance_status: 'pending',
          attendance_note: '',
          makeup_mode: '',
          makeup_date: '',
          makeup_deadline: '',
          makeup_completed: false,
        });
        seenKeys.add(key);
      }
      cur = addDays(cur, 1);
      guard += 1;
    }
  }

  for (const a of attRows) {
    const key = `${a.enrollment_id}_${a.session_date}`;
    if (seenKeys.has(key)) continue;
    const enr = enrollments.find((e) => Number(e.id) === Number(a.enrollment_id));
    if (!enr) continue;
    events.push({
      enrollment_id: enr.id,
      student_id: enr.student_id,
      student_name: enr.student_name,
      student_short_name: enr.student_short_name,
      teacher_id: enr.teacher_id,
      teacher_name: enr.teacher_name || 'Chưa phân công',
      branch_id: enr.branch_id,
      branch_name: enr.branch_name || '',
      department: enr.department,
      subject: enr.subject,
      class_format: enr.class_format,
      course_name: enr.course_name,
      session_date: a.session_date,
      study_time: a.study_time || enr.study_time,
      room: enr.room,
      remaining_sessions: enr.remaining_sessions,
      total_sessions: enr.total_sessions,
      used_sessions: enr.used_sessions,
      attendance_status: a.status,
      attendance_note: a.note,
    });
  }

  events.sort((a, b) => a.session_date.localeCompare(b.session_date) || a.study_time.localeCompare(b.study_time));
  return events;
}

export async function getDashboardData(user, requestedDept = '') {
  const db = await getDb();
  const today = todayISO();
  const teacherFilter = getTeacherScopeId(user);
  const forcedDept = getEffectiveDept(user);
  const deptFilter = forcedDept || (requestedDept === 'Âm nhạc' || requestedDept === 'Tiếng Anh' ? requestedDept : null);

  let activeEnrollmentsSql = `
    SELECT e.*, s.full_name as student_name, s.short_name as student_short_name, s.parent_name, s.parent_phone, s.portal_token,
           t.short_name as teacher_name, b.name as branch_name
    FROM enrollments e
    JOIN students s ON s.id = e.student_id
    LEFT JOIN teachers t ON t.id = e.teacher_id
    LEFT JOIN branches b ON b.id = e.branch_id
    WHERE e.status = 'Đang học'
  `;
  const params = [];
  if (teacherFilter) {
    activeEnrollmentsSql += ' AND e.teacher_id = ?';
    params.push(teacherFilter);
  }
  if (deptFilter) {
    activeEnrollmentsSql += ' AND e.department = ?';
    params.push(deptFilter);
  }

  const activeEnrollments = await db.all(activeEnrollmentsSql, ...params);
  const enrolledStudentIds = new Set(activeEnrollments.map((e) => e.student_id));
  const totalProfileStudents =
    deptFilter || teacherFilter
      ? enrolledStudentIds.size
      : Number((await db.get(`SELECT COUNT(*) as c FROM students WHERE status = 'Đang học'`))?.c || 0);
  const totalStudents = enrolledStudentIds.size;
  const unenrolledStudentsCount = Math.max(0, totalProfileStudents - totalStudents);

  const musicActive = activeEnrollments.filter((e) => e.department === 'Âm nhạc').length;
  const englishActive = activeEnrollments.filter((e) => e.department === 'Tiếng Anh').length;

  const isTeacher = user?.role === 'teacher';
  const enrollmentBalanceMap = new Map();
  if (!isTeacher) {
    const invBalances = await db.all(
      `SELECT enrollment_id, COALESCE(SUM(total_amount - paid_amount), 0) as bal
       FROM invoices
       WHERE enrollment_id IS NOT NULL
       GROUP BY enrollment_id`
    );
    for (const r of invBalances) {
      enrollmentBalanceMap.set(Number(r.enrollment_id), Math.max(0, Number(r.bal || 0)));
    }
  }

  const enrichedActive = activeEnrollments.map((e) => {
    const base = {
      ...e,
      package_no: Number(e.package_no || 1),
      joined_existing_group: Number(e.joined_existing_group || 0),
      group_ref_start_date: e.group_ref_start_date || '',
      renewal_status: e.renewal_status || '',
      renewal_notified_at: e.renewal_notified_at || '',
      renewal_note: e.renewal_note || '',
      days_left: daysBetweenISO(today, e.expected_end_date),
      invoice_balance: isTeacher ? null : (enrollmentBalanceMap.get(Number(e.id)) ?? 0),
    };
    if (!isTeacher) return base;
    return {
      ...base,
      parent_name: null,
      parent_phone: null,
      portal_token: null,
      fee_per_session: null,
      tuition_fee: null,
      discount_amount: null,
      final_fee: null,
      renewal_note: null,
    };
  });

  const expiringAlerts = enrichedActive
    .filter((e) => e.remaining_sessions <= 3 || (e.days_left !== null && e.days_left <= 5 && e.used_sessions > 0))
    .sort((a, b) => a.remaining_sessions - b.remaining_sessions || (a.days_left ?? 99) - (b.days_left ?? 99));

  const firstPackageNotices = isTeacher
    ? []
    : enrichedActive
        .filter((e) => Number(e.package_no || 1) === 1)
        .sort((a, b) => {
          const prio = (x) => {
            if (x.renewal_status === 'renewed') return 0;
            if (x.remaining_sessions <= 3) return 1;
            if (x.remaining_sessions <= 5 || x.renewal_status === 'notified') return 2;
            if (x.renewal_status === 'declined') return 4;
            return 3;
          };
          return prio(a) - prio(b) || a.remaining_sessions - b.remaining_sessions;
        });

  const rawTodaySessions = await getScheduleEvents(today, today, { teacherId: teacherFilter, department: deptFilter }, db);
  const todaySessions = isTeacher
    ? rawTodaySessions.map((ev) => ({
        ...ev,
        portal_token: null,
        makeup_mode: '',
        makeup_date: '',
        makeup_deadline: '',
      }))
    : rawTodaySessions;
  const lowStockCurriculums = deptFilter
    ? await db.all('SELECT * FROM curriculums WHERE stock <= min_stock AND department = ? ORDER BY stock ASC', deptFilter)
    : await db.all('SELECT * FROM curriculums WHERE stock <= min_stock ORDER BY stock ASC');

  const pendingReviewsCount = teacherFilter
    ? Number((await db.get("SELECT COUNT(*) as c FROM progress_notes WHERE teacher_id = ? AND approval_status IN ('pending', 'rejected')", teacherFilter))?.c || 0)
    : Number((await db.get("SELECT COUNT(*) as c FROM progress_notes WHERE approval_status = 'pending'"))?.c || 0);

  const subjectStudentMap = new Map();
  const subjectCourseMap = new Map();
  for (const e of activeEnrollments) {
    if (!subjectStudentMap.has(e.subject)) subjectStudentMap.set(e.subject, new Set());
    subjectStudentMap.get(e.subject).add(e.student_id);
    subjectCourseMap.set(e.subject, (subjectCourseMap.get(e.subject) || 0) + 1);
  }
  const subjectBreakdown = Array.from(subjectStudentMap.entries()).map(([subject, studentSet]) => ({
    subject,
    count: studentSet.size,
    coursesCount: subjectCourseMap.get(subject) || studentSet.size,
  }));

  let financeSummary = null;
  if (user.role === 'admin' || user.permissions.canManageFinance) {
    const monthPrefix = today.slice(0, 7);
    const invBaseSql = deptFilter
      ? `SELECT i.*, s.full_name as student_name, s.parent_phone
         FROM invoices i
         JOIN students s ON s.id = i.student_id
         LEFT JOIN enrollments e ON e.id = i.enrollment_id
         WHERE i.status != 'Đã thanh toán' AND COALESCE(e.department, s.department) IN (?, 'Cả hai')
         ORDER BY i.due_date ASC LIMIT 8`
      : `SELECT i.*, s.full_name as student_name, s.parent_phone
         FROM invoices i JOIN students s ON s.id = i.student_id
         WHERE i.status != 'Đã thanh toán' ORDER BY i.due_date ASC LIMIT 8`;

    const unpaidInvoices = deptFilter ? await db.all(invBaseSql, deptFilter) : await db.all(invBaseSql);

    const monthPayments = await db.all(
      `SELECT p.amount, COALESCE(e.department, 'Giáo trình / Khác') as department
       FROM payments p
       JOIN invoices i ON i.id = p.invoice_id
       LEFT JOIN enrollments e ON e.id = i.enrollment_id
       WHERE p.paid_date LIKE ?`,
      `${monthPrefix}%`
    );

    const filteredMonthPayments = deptFilter ? monthPayments.filter((p) => p.department === deptFilter) : monthPayments;
    const walkinSales =
      !deptFilter || deptFilter === 'Âm nhạc'
        ? Number(
            (
              await db.get(
                `SELECT COALESCE(SUM(total_amount), 0) as s
                 FROM curriculum_sales
                 WHERE invoice_id IS NULL AND sale_date LIKE ?`,
                `${monthPrefix}%`
              )
            )?.s || 0
          )
        : 0;
    const monthCollected = filteredMonthPayments.reduce((s, p) => s + Number(p.amount || 0), 0) + walkinSales;

    const debtRow = deptFilter
      ? await db.get(
          `SELECT COALESCE(SUM(i.total_amount - i.paid_amount), 0) as s
           FROM invoices i
           JOIN students s ON s.id = i.student_id
           LEFT JOIN enrollments e ON e.id = i.enrollment_id
           WHERE i.status != 'Đã thanh toán' AND COALESCE(e.department, s.department) IN (?, 'Cả hai')`,
          deptFilter
        )
      : await db.get(`SELECT COALESCE(SUM(total_amount - paid_amount), 0) as s FROM invoices WHERE status != 'Đã thanh toán'`);
    const debtRows = Number(debtRow?.s || 0);

    const musicRev = monthPayments.filter((p) => p.department === 'Âm nhạc').reduce((s, p) => s + Number(p.amount || 0), 0);
    const englishRev = monthPayments.filter((p) => p.department === 'Tiếng Anh').reduce((s, p) => s + Number(p.amount || 0), 0);
    const otherRev =
      monthPayments
        .filter((p) => p.department !== 'Âm nhạc' && p.department !== 'Tiếng Anh')
        .reduce((s, p) => s + Number(p.amount || 0), 0) + walkinSales;

    financeSummary = { monthCollected, totalDebt: debtRows, unpaidInvoices, musicRev, englishRev, otherRev };
  }

  return {
    today,
    activeScope: deptFilter || 'all',
    stats: {
      totalStudents,
      totalProfileStudents,
      unenrolledStudentsCount,
      activeEnrollments: activeEnrollments.length,
      musicActive,
      englishActive,
      todaySessionsCount: todaySessions.length,
      expiringCount: expiringAlerts.length,
      firstPackageCount: firstPackageNotices.length,
      firstPackageNeedsNoticeCount: firstPackageNotices.filter((e) => !e.renewal_status && e.remaining_sessions <= 5).length,
      lowStockCount: lowStockCurriculums.length,
      pendingReviewsCount,
    },
    subjectBreakdown,
    expiringAlerts,
    firstPackageNotices,
    todaySessions,
    lowStockCurriculums,
    financeSummary,
  };
}

export async function getParentPortalData(token) {
  const db = await getDb();
  const student = await db.get(
    `SELECT s.*, b.name as branch_name, b.address as branch_address, b.phone as branch_phone
     FROM students s
     LEFT JOIN branches b ON b.id = s.branch_id
     WHERE s.portal_token = ?`,
    token
  );
  if (!student) return null;

  const enrollments = await db.all(
    `SELECT e.*, t.short_name as teacher_name, t.full_name as teacher_full_name, b.name as branch_name
     FROM enrollments e
     LEFT JOIN teachers t ON t.id = e.teacher_id
     LEFT JOIN branches b ON b.id = e.branch_id
     WHERE e.student_id = ?
     ORDER BY CASE WHEN e.status = 'Đang học' THEN 0 ELSE 1 END, e.start_date DESC`,
    student.id
  );

  const attendance = await db.all(
    `SELECT a.*, e.course_name, e.subject, e.department, t.short_name as teacher_name
     FROM attendance a
     JOIN enrollments e ON e.id = a.enrollment_id
     LEFT JOIN teachers t ON t.id = a.teacher_id
     WHERE a.student_id = ?
     ORDER BY a.session_date DESC`,
    student.id
  );

  const notes = await db.all(
    `SELECT p.*, e.course_name, e.subject, e.department, t.short_name as teacher_name
     FROM progress_notes p
     LEFT JOIN enrollments e ON e.id = p.enrollment_id
     LEFT JOIN teachers t ON t.id = p.teacher_id
     WHERE p.student_id = ? AND COALESCE(p.approval_status, 'approved') = 'approved'
     ORDER BY p.note_date DESC, p.id DESC`,
    student.id
  );

  const homework = await db.all(
    `SELECT h.*, e.course_name, e.subject, e.department, t.short_name as teacher_name
     FROM homework h
     LEFT JOIN enrollments e ON e.id = h.enrollment_id
     LEFT JOIN teachers t ON t.id = h.teacher_id
     WHERE h.student_id = ?
     ORDER BY h.completed ASC, h.assigned_date DESC`,
    student.id
  );

  const settings = await getSettingsMap(db);
  const rawInvoices = await db.all(
    `SELECT i.*, (i.total_amount - i.paid_amount) as balance,
            COALESCE(NULLIF(i.course_start_date, ''), e.start_date, '') as course_start_date,
            COALESCE(NULLIF(i.course_end_date, ''), e.expected_end_date, '') as course_end_date,
            e.course_name
     FROM invoices i
     LEFT JOIN enrollments e ON e.id = i.enrollment_id
     WHERE i.student_id = ?
     ORDER BY i.created_at DESC`,
    student.id
  );

  const invoices = rawInvoices.map((inv) => {
    let vietqrSvg = '';
    if (inv.balance > 0 && settings.bank_account) {
      const payload = buildVietQrPayload({
        bankCode: settings.bank_code || 'MB',
        accountNo: settings.bank_account,
        amount: inv.balance,
        description: `${student.code} ${inv.invoice_no}`,
      });
      if (payload) {
        try {
          vietqrSvg = generateQrSvg(payload, { sizePx: 170, margin: 2 });
        } catch {
          vietqrSvg = '';
        }
      }
    }
    return { ...inv, vietqrSvg };
  });

  const payments = await db.all(
    `SELECT p.*, i.invoice_no, i.title as invoice_title
     FROM payments p
     JOIN invoices i ON i.id = p.invoice_id
     WHERE i.student_id = ?
     ORDER BY p.paid_date DESC`,
    student.id
  );

  const curriculumHistory = await db.all(
    'SELECT * FROM curriculum_history WHERE student_id = ? ORDER BY changed_date DESC, id DESC',
    student.id
  );

  const holidays = await db.all('SELECT * FROM holidays ORDER BY holiday_date ASC');

  return { student, enrollments, curriculumHistory, attendance, notes, homework, invoices, payments, holidays, settings };
}

export async function buildTemplateWorkbookBuffer(moduleKey = 'all') {
  const db = await getDb();
  await ensurePianoCatalogSynced(db);

  const [courses, teachers, curriculums, holidays, branchesRows, timeRows] = await Promise.all([
    db.all('SELECT * FROM courses WHERE active = 1 ORDER BY subject, name'),
    db.all(
      `SELECT t.*, b.name as branch_name
       FROM teachers t LEFT JOIN branches b ON b.id = t.branch_id
       WHERE t.active = 1 ORDER BY t.short_name ASC`
    ),
    db.all('SELECT * FROM curriculums ORDER BY department, name'),
    db.all(
      `SELECT h.holiday_date, h.name, COALESCE(b.name, 'Tất cả') as branch_name
       FROM holidays h LEFT JOIN branches b ON b.id = h.branch_id
       ORDER BY h.holiday_date ASC`
    ),
    db.all('SELECT name FROM branches ORDER BY id ASC'),
    db.all("SELECT DISTINCT study_time FROM enrollments WHERE study_time IS NOT NULL AND study_time != ''"),
  ]);

  return buildModuleTemplateWorkbook(moduleKey, {
    courses,
    teachers,
    curriculums,
    holidays,
    branches: branchesRows.map((b) => b.name).filter(Boolean),
    existingTimes: timeRows.map((t) => t.study_time).filter(Boolean),
    today: todayISO(),
  });
}

export async function buildPayrollWorkbookBuffer(monthYm, teacherId = null) {
  const db = await getDb();
  const payroll = await computeTeacherPayroll(db, monthYm);
  const filtered = teacherId ? payroll.filter((t) => Number(t.id) === Number(teacherId)) : payroll;
  const wb = XLSX.utils.book_new();
  const summaryRows = filtered.map((t, idx) => ({
    STT: idx + 1,
    'GIÁO VIÊN': t.full_name,
    'TÊN GỌI': t.short_name,
    'HÌNH THỨC LƯƠNG': t.pay_type === 'base_salary' ? 'Lương tháng' : 'Theo ca',
    'SỐ CA DẠY': t.sessions_month,
    'CA 1-1': t.shifts_1on1,
    'CA 2HV': t.shifts_2hv,
    'CA NHÓM': t.shifts_group,
    'LƯƠNG CƠ BẢN': t.base_pay,
    'THƯỞNG (+)': t.bonus_total,
    'TRỪ (-)': t.deduction_total,
    'THỰC NHẬN': t.estimated_pay,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'TỔNG HỢP LƯƠNG GV');

  for (const t of filtered) {
    const rows = (t.shifts_breakdown || []).map((sh, i) => ({
      STT: i + 1,
      NGÀY: sh.session_date,
      'CA / GIỜ': sh.study_time,
      'BỘ MÔN': sh.subject,
      'HÌNH THỨC': sh.class_format,
      'HỌC VIÊN': (sh.students || []).map((s) => s.student_name).join(', '),
      'ĐƠN GIÁ CA': sh.rate,
      'THÀNH TIỀN': sh.amount,
    }));
    const sheetName = String(t.short_name || `GV_${t.id}`).replace(/[\\/*?:[\]]/g, '').slice(0, 31) || `GV_${t.id}`;
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.length ? rows : [{ 'GHI CHÚ': 'Không có ca dạy trong tháng' }]), sheetName);
  }
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

export async function buildStyledExcelBuffer(mode = 'export', extraArgs = []) {
  if (mode === 'template') return buildTemplateWorkbookBuffer(extraArgs[0] || 'all');
  if (mode === 'payroll') {
    const monthYm = extraArgs[0] || todayISO().slice(0, 7);
    const teacherId = extraArgs[1] ? Number(extraArgs[1]) : null;
    return buildPayrollWorkbookBuffer(monthYm, teacherId);
  }
  return buildExcelWorkbookBuffer();
}

export async function buildExcelWorkbookBuffer() {
  const db = await getDb();
  const wb = XLSX.utils.book_new();

  const studentRows = await db.all(
    `SELECT s.code as "Mã HV", s.full_name as "Họ và tên", s.short_name as "Tên gọi", s.dob as "Ngày sinh",
            s.gender as "Giới tính", s.parent_name as "Phụ huynh", s.parent_phone as "SĐT", b.name as "Cơ sở",
            e.department as "Phân môn", e.subject as "Bộ môn", e.course_name as "Khóa học", e.level as "Trình độ",
            e.curriculum_name as "Giáo trình", t.short_name as "Giáo viên", e.study_days as "Ngày học", e.study_time as "Giờ học",
            e.start_date as "Bắt đầu", e.expected_end_date as "Dự kiến KT", e.used_sessions as "Đã học",
            e.remaining_sessions as "Còn lại", e.final_fee as "Học phí", e.status as "Trạng thái",
            s.competitions_certificates as "Các cuộc thi & Chứng chỉ"
     FROM students s
     LEFT JOIN branches b ON b.id = s.branch_id
     LEFT JOIN enrollments e ON e.student_id = s.id
     LEFT JOIN teachers t ON t.id = e.teacher_id
     ORDER BY s.code ASC`
  );
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(studentRows), 'DS Hoc Vien');

  const invoiceRows = await db.all(
    `SELECT i.invoice_no as "Số HĐ", s.code as "Mã HV", s.full_name as "Học viên", s.parent_phone as "SĐT",
            i.title as "Nội dung", i.total_amount as "Tổng tiền", i.paid_amount as "Đã thu",
            (i.total_amount - i.paid_amount) as "Còn nợ", i.due_date as "Hạn thu", i.status as "Trạng thái"
     FROM invoices i JOIN students s ON s.id = i.student_id ORDER BY i.id DESC`
  );
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(invoiceRows), 'Hoc Phi Cong No');

  const currRows = await db.all(
    `SELECT name as "Tên giáo trình", department as "Phân môn", import_date as "Ngày nhập",
            sell_price as "Giá bán", qty_in as "SL nhập", qty_sold as "SL bán", stock as "Tồn kho", branch_name as "Cơ sở"
     FROM curriculums ORDER BY department, name`
  );
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(currRows), 'Giao Trinh');

  const attRows = await db.all(
    `SELECT a.session_date as "Ngày học", a.study_time as "Giờ học", s.code as "Mã HV", s.full_name as "Học viên",
            e.subject as "Bộ môn", t.short_name as "Giáo viên", a.status as "Trạng thái", a.note as "Ghi chú"
     FROM attendance a
     JOIN students s ON s.id = a.student_id
     JOIN enrollments e ON e.id = a.enrollment_id
     LEFT JOIN teachers t ON t.id = a.teacher_id
     ORDER BY a.session_date DESC`
  );
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(attRows), 'Diem Danh');

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

export async function getEnrichedStudentsForUser(dbHandle, user, filters = {}) {
  const db = asAsyncDb(dbHandle);
  const forcedDept = getEffectiveDept(user);
  const dept = forcedDept || filters.department || '';
  const branchId = filters.branch_id || '';
  const isTeacher = user?.role === 'teacher';
  const hideContact =
    isTeacher || (user?.role !== 'admin' && user?.permissions && user.permissions.canViewStudentContact === false);
  const teacherScopeId = getTeacherScopeId(user);
  const teacherIdParam = isTeacher ? String(teacherScopeId) : filters.teacher_id || '';

  const students = await db.all(
    `SELECT s.*, b.name as branch_name
     FROM students s
     LEFT JOIN branches b ON b.id = s.branch_id
     ORDER BY s.id DESC`
  );

  const enrollments = await db.all(
    `SELECT e.*, t.short_name as teacher_name
     FROM enrollments e
     LEFT JOIN teachers t ON t.id = e.teacher_id
     ORDER BY CASE WHEN e.status = 'Đang học' THEN 0 ELSE 1 END, e.id DESC`
  );

  const enrollMap = new Map();
  const totalEnrollCount = new Map();
  for (const e of enrollments) {
    totalEnrollCount.set(e.student_id, (totalEnrollCount.get(e.student_id) || 0) + 1);
    if (forcedDept && e.department !== forcedDept) continue;
    if (isTeacher && Number(e.teacher_id) !== teacherScopeId) continue;
    if (!enrollMap.has(e.student_id)) enrollMap.set(e.student_id, []);
    enrollMap.get(e.student_id).push(e);
  }

  const debtMap = new Map();
  if (!isTeacher) {
    const invRows = await db.all(
      `SELECT i.student_id, COALESCE(e.department, 'Chung') as department,
              SUM(i.total_amount) as total_billed, SUM(i.paid_amount) as total_paid
       FROM invoices i
       LEFT JOIN enrollments e ON e.id = i.enrollment_id
       GROUP BY i.student_id, COALESCE(e.department, 'Chung')`
    );
    for (const r of invRows) {
      if (forcedDept && r.department !== forcedDept && r.department !== 'Chung') continue;
      const prev = debtMap.get(r.student_id) || { billed: 0, paid: 0 };
      prev.billed += Number(r.total_billed || 0);
      prev.paid += Number(r.total_paid || 0);
      debtMap.set(r.student_id, prev);
    }
  }

  const base = students
    .map((s) => {
      const fin = debtMap.get(s.id) || { billed: 0, paid: 0 };
      const studentEnrollments = (enrollMap.get(s.id) || []).map((en) =>
        isTeacher
          ? {
              ...en,
              fee_per_session: null,
              tuition_fee: null,
              discount_amount: null,
              final_fee: null,
            }
          : en
      );
      if (hideContact) {
        return {
          id: s.id,
          code: s.code,
          short_name: s.short_name,
          full_name: s.full_name,
          department: s.department,
          branch_id: s.branch_id,
          branch_name: s.branch_name,
          status: s.status,
          competitions_certificates: s.competitions_certificates || '',
          dob: null,
          birth_year: null,
          gender: null,
          religion: null,
          parent_name: null,
          parent_phone: null,
          portal_token: null,
          notes: null,
          enrollments: studentEnrollments,
          total_billed: isTeacher ? null : fin.billed,
          total_paid: isTeacher ? null : fin.paid,
          debt_balance: isTeacher ? null : Math.max(0, fin.billed - fin.paid),
        };
      }
      return {
        ...s,
        enrollments: studentEnrollments,
        total_billed: fin.billed,
        total_paid: fin.paid,
        debt_balance: Math.max(0, fin.billed - fin.paid),
      };
    })
    .filter((s) => {
      if (branchId && String(s.branch_id) !== String(branchId)) return false;
      if (dept) {
        const hasAnyEnrollment = (totalEnrollCount.get(s.id) || 0) > 0;
        const hasDeptEnrollment = s.enrollments.some((e) => e.department === dept);
        const studentMatchesDept = !hasAnyEnrollment && (s.department === dept || s.department === 'Cả hai' || s.department === 'Chung');
        if (!hasDeptEnrollment && !studentMatchesDept) return false;
      }
      if (teacherIdParam && !s.enrollments.some((e) => String(e.teacher_id) === String(teacherIdParam))) return false;
      return true;
    });

  return applyStudentFiltersAndSort(base, filters);
}

export function buildFilteredStudentsExcelBuffer(students) {
  const wb = XLSX.utils.book_new();
  const rows = (students || []).map((s, idx) => {
    const e = getPrimaryEnrollment(s);
    const activeEnrs = (s.enrollments || []).filter((en) => en.status === 'Đang học');
    const multiCourses = activeEnrs.length > 1;
    return {
      STT: idx + 1,
      'MÃ HV': s.code || '',
      'TÊN': s.short_name || '',
      'HỌ VÀ TÊN HV': s.full_name || '',
      'NGÀY SINH': s.dob || '',
      'NĂM SINH': s.birth_year || '',
      'GIỚI TÍNH': s.gender || '',
      'TÔN GIÁO': s.religion || 'Không',
      'TÊN PHỤ HUYNH': s.parent_name || '',
      'ĐIỆN THOẠI': s.parent_phone || '',
      'CƠ SỞ': s.branch_name || '',
      'BỘ MÔN': multiCourses ? Array.from(new Set(activeEnrs.map((x) => x.subject).filter(Boolean))).join(', ') : (e?.subject || ''),
      'HÌNH THỨC': e?.class_format || '',
      'TRÌNH ĐỘ': e?.level || '',
      'GIÁO TRÌNH': e?.curriculum_name || '',
      'KHÓA HỌC': multiCourses ? activeEnrs.map((x) => x.course_name).join(' + ') : (e?.course_name || ''),
      'GIÁO VIÊN': multiCourses ? Array.from(new Set(activeEnrs.map((x) => x.teacher_name).filter(Boolean))).join(', ') : (e?.teacher_name || ''),
      'NGÀY HỌC': multiCourses ? activeEnrs.map((x) => x.study_days).filter(Boolean).join(' / ') : (e?.study_days || ''),
      'GIỜ HỌC': multiCourses ? activeEnrs.map((x) => x.study_time).filter(Boolean).join(' / ') : (e?.study_time || ''),
      'NGÀY BẮT ĐẦU': e?.start_date || '',
      'DỰ KIẾN KT': e?.expected_end_date || '',
      'SỐ BUỔI': multiCourses ? activeEnrs.reduce((sum, x) => sum + Number(x.total_sessions || 0), 0) : (e ? Number(e.total_sessions || 0) : ''),
      'ĐÃ HỌC': multiCourses ? activeEnrs.reduce((sum, x) => sum + Number(x.used_sessions || 0), 0) : (e ? Number(e.used_sessions || 0) : ''),
      'SỐ BUỔI CÒN LẠI': multiCourses ? activeEnrs.reduce((sum, x) => sum + Number(x.remaining_sessions || 0), 0) : (e ? Number(e.remaining_sessions || 0) : ''),
      'MỨC HP': multiCourses ? activeEnrs.reduce((sum, x) => sum + Number(x.tuition_fee || 0), 0) : (e ? Number(e.tuition_fee || 0) : ''),
      'GIẢM HP': multiCourses ? activeEnrs.reduce((sum, x) => sum + Number(x.discount_amount || 0), 0) : (e ? Number(e.discount_amount || 0) : ''),
      'THÀNH TIỀN': multiCourses ? activeEnrs.reduce((sum, x) => sum + Number(x.final_fee || 0), 0) : (e ? Number(e.final_fee || 0) : ''),
      'CÔNG NỢ': s.debt_balance != null ? Number(s.debt_balance || 0) : '',
      'TRẠNG THÁI': s.status || '',
      'CÁC CUỘC THI & CHỨNG CHỈ': s.competitions_certificates || '',
      'GHI CHÚ': s.notes || '',
    };
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 5 },  { wch: 10 }, { wch: 12 }, { wch: 24 }, { wch: 12 }, { wch: 10 },
    { wch: 10 }, { wch: 12 }, { wch: 20 }, { wch: 14 }, { wch: 14 }, { wch: 12 },
    { wch: 11 }, { wch: 12 }, { wch: 24 }, { wch: 26 }, { wch: 15 }, { wch: 10 },
    { wch: 13 }, { wch: 13 }, { wch: 13 }, { wch: 9 },  { wch: 9 },  { wch: 16 },
    { wch: 13 }, { wch: 12 }, { wch: 13 }, { wch: 13 }, { wch: 13 }, { wch: 28 }, { wch: 24 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'DS HOC VIEN');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

function excelSerialToIso(serial) {
  if (typeof serial !== 'number' || !Number.isFinite(serial) || serial < 1 || serial > 100000) return '';
  const utcMs = Math.round((Math.floor(serial) - 25569) * 86400000);
  const dt = new Date(utcMs);
  if (Number.isNaN(dt.getTime())) return '';
  const y = dt.getUTCFullYear();
  const m = dt.getUTCMonth() + 1;
  const d = dt.getUTCDate();
  if (y < 1900 || y > 2199) return '';
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function normalizeDateFlexible(val) {
  if (val === null || val === undefined || val === '') return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof val === 'number' && Number.isFinite(val) && val > 1000) {
    return excelSerialToIso(val);
  }
  const s = String(val).trim();
  const isoMatch = s.match(/^(\d{4})[./-](\d{1,2})[./-](\d{1,2})/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }
  const m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (m) {
    let day = Number(m[1]);
    let month = Number(m[2]);
    const year = Number(m[3]);
    // Gracefully handle US mm/dd/yyyy if user pasted from a US-locale sheet
    if (month > 12 && day >= 1 && day <= 12) {
      [day, month] = [month, day];
    }
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  return '';
}

function normalizePhoneVN(val) {
  const raw = String(val ?? '').replace(/\s+/g, '').trim();
  if (!raw) return '';
  if (/^\d{9}$/.test(raw)) return `0${raw}`;
  return raw;
}

function formatMinutesClock(totalMin) {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMin)));
  const h = Math.floor(clamped / 60);
  const mi = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
}

function normalizeStudyTime(val, durationMinutes = 60) {
  if (val === null || val === undefined || val === '') return '17:00-18:00';
  // Handle native Excel time fraction (e.g. 0.708333 -> 17:00)
  if (typeof val === 'number' && Number.isFinite(val) && val >= 0 && val < 1) {
    const startMin = Math.round(val * 1440);
    return `${formatMinutesClock(startMin)}-${formatMinutesClock(startMin + (Number(durationMinutes) || 60))}`;
  }
  const s = String(val || '').trim();
  if (!s) return '17:00-18:00';
  // Match range: 17:00-18:00, 17h-18h, 17h30 - 18h15, 17.30–18.30
  const rangeMatch = s.match(/^(\d{1,2})(?:[:h.](\d{2}))?\s*[-–—]\s*(\d{1,2})(?:[:h.](\d{2}))?$/i);
  if (rangeMatch) {
    const h1 = Number(rangeMatch[1]);
    const m1 = Number(rangeMatch[2] || 0);
    const h2 = Number(rangeMatch[3]);
    const m2 = Number(rangeMatch[4] || 0);
    if (h1 <= 23 && m1 <= 59 && h2 <= 23 && m2 <= 59) {
      return `${String(h1).padStart(2, '0')}:${String(m1).padStart(2, '0')}-${String(h2).padStart(2, '0')}:${String(m2).padStart(2, '0')}`;
    }
  }
  // Match single start time: 17:00, 17h30, 17h -> auto-add duration
  const singleMatch = s.match(/^(\d{1,2})(?:[:h.](\d{2}))?h?$/i);
  if (singleMatch) {
    const h1 = Number(singleMatch[1]);
    const m1 = Number(singleMatch[2] || 0);
    if (h1 <= 23 && m1 <= 59) {
      const startMin = h1 * 60 + m1;
      return `${formatMinutesClock(startMin)}-${formatMinutesClock(startMin + (Number(durationMinutes) || 60))}`;
    }
  }
  return s.replace(/(\d{1,2})h(\d{2})/gi, '$1:$2').replace(/\s*[-–—]\s*/g, '-');
}

function normalizeStudyDaysCompact(val) {
  const s = String(val || '').trim();
  if (!s) return '2,4';
  const jsDays = parseStudyDays(s);
  if (!jsDays.length) return '2,4';
  return jsDays.map((d) => (d === 0 ? 'CN' : String(d + 1))).join(',');
}

function pickCol(rowObj, prefixes) {
  const keys = Object.keys(rowObj);
  for (const p of prefixes) {
    for (const key of keys) {
      const normKey = key.replace(/\s+/g, ' ').trim().toUpperCase();
      if (normKey === p) return rowObj[key];
    }
  }
  for (const p of prefixes) {
    for (const key of keys) {
      const normKey = key.replace(/\s+/g, ' ').trim().toUpperCase();
      if (normKey.startsWith(p)) return rowObj[key];
    }
  }
  return '';
}

function parseMoneyNumber(val) {
  if (typeof val === 'number') return Number.isFinite(val) ? Math.round(val) : 0;
  const s = String(val ?? '').trim();
  if (!s) return 0;
  const cleaned = s.replace(/[^\d.-]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

function stripTeacherHonorific(name) {
  return String(name || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/^(cô|thầy|thay|co|sr\.?|sơ|so|gv\.?|th\.?)\s+/i, '')
    .trim();
}

function matchTeacherByName(teachers, rawText) {
  const norm = String(rawText || '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (!norm) return null;
  const exact = teachers.find(
    (t) =>
      String(t.short_name || '').replace(/\s+/g, ' ').trim().toLowerCase() === norm ||
      String(t.full_name || '').replace(/\s+/g, ' ').trim().toLowerCase() === norm
  );
  if (exact) return exact;

  const strippedInput = stripTeacherHonorific(norm);
  if (!strippedInput) return null;
  const strippedMatches = teachers.filter((t) => {
    const sShort = stripTeacherHonorific(t.short_name);
    const sFull = stripTeacherHonorific(t.full_name);
    return (
      sShort === strippedInput ||
      sFull === strippedInput ||
      (sShort.length >= 2 && strippedInput.endsWith(` ${sShort}`)) ||
      (strippedInput.length >= 2 && sFull.endsWith(` ${strippedInput}`))
    );
  });
  return strippedMatches.length === 1 ? strippedMatches[0] : null;
}

async function createCodeGenerator(db, table, col, prefix) {
  const rows = await db.all(`SELECT ${col} as code FROM ${table} WHERE ${col} LIKE ?`, `${prefix}%`);
  let maxNum = 0;
  const existing = new Set();
  for (const r of rows) {
    const code = String(r.code || '');
    existing.add(code);
    if (code.startsWith(prefix)) {
      const suffix = code.slice(prefix.length);
      if (/^\d+$/.test(suffix)) {
        const n = Number(suffix);
        if (n > maxNum) maxNum = n;
      }
    }
  }
  return () => {
    let num = maxNum + 1;
    let candidate = `${prefix}${String(num).padStart(3, '0')}`;
    while (existing.has(candidate)) {
      num += 1;
      candidate = `${prefix}${String(num).padStart(3, '0')}`;
    }
    maxNum = num;
    existing.add(candidate);
    return candidate;
  };
}

function openExcelWorkbookForImport(buffer) {
  try {
    const fast = openFastXlsxWorkbook(buffer);
    if (fast && fast.sheetNames.length > 0) return fast;
  } catch {
    // Fall back to SheetJS below for non-standard/legacy Excel files
  }
  const wb = XLSX.read(buffer, {
    type: 'buffer',
    cellStyles: false,
    cellHTML: false,
    cellNF: false,
    bookVBA: false,
  });
  return {
    sheetNames: wb.SheetNames || [],
    getSheetMatrix: (name) => {
      const ws = wb.Sheets[name];
      return ws ? XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' }) : null;
    },
  };
}

function readSheetObjects(wb, sheetNames, { requiredHeaderHints = null } = {}) {
  const tried = new Set();
  for (const name of sheetNames) {
    if (!name || tried.has(name)) continue;
    tried.add(name);
    const matrix = wb.getSheetMatrix(name);
    if (!matrix || !matrix.length) continue;
    let headerIdx = -1;
    for (let i = 0; i < Math.min(matrix.length, 8); i++) {
      const cells = (matrix[i] || [])
        .map((c) => String(c || '').replace(/\s+/g, ' ').trim().toUpperCase())
        .filter(Boolean);
      if (cells.length < 2) continue; // Skip title & instruction banner rows
      const isHeader = cells.some(
        (c) =>
          c.length <= 40 &&
          (c.includes('HỌ VÀ TÊN') ||
            c.includes('HỌ TÊN KHÁCH') ||
            c.includes('TÊN HỌC CỤ') ||
            c.includes('TÊN KHOÁ HỌC') ||
            c.includes('TÊN KHÓA HỌC') ||
            c.includes('NGÀY NGHỈ'))
      );
      if (isHeader) {
        headerIdx = i;
        break;
      }
    }
    if (headerIdx < 0) headerIdx = 0;
    const headers = matrix[headerIdx] || [];
    if (requiredHeaderHints && requiredHeaderHints.length) {
      const normHeaders = headers.map((h) => String(h).replace(/\s+/g, ' ').trim().toUpperCase()).join('|');
      const matched = requiredHeaderHints.some((hint) => normHeaders.includes(hint));
      if (!matched) continue;
    }
    const out = [];
    for (let r = headerIdx + 1; r < matrix.length; r++) {
      const rowArr = matrix[r];
      if (!rowArr || !rowArr.some((v) => String(v).trim() !== '')) continue;
      const obj = {};
      headers.forEach((h, idx) => {
        if (String(h).trim()) obj[String(h)] = rowArr[idx] ?? '';
      });
      out.push(obj);
    }
    return { name, rows: out };
  }
  return null;
}

export async function importStudentsFromExcelBuffer(buffer, options = {}) {
  const { allowTeachers = true, module: requestedModule = 'all' } = options;
  const targetModule = normalizeTemplateModule(requestedModule);
  const wb = openExcelWorkbookForImport(buffer);
  const summary = {
    module: targetModule,
    importedStudents: 0,
    importedEnrollments: 0,
    importedCourses: 0,
    importedTeachers: 0,
    importedCurriculums: 0,
    importedHolidays: 0,
    importedLeads: 0,
    skipped: 0,
    warnings: [],
    sheetName: wb.sheetNames[0] || '',
  };

  const shouldRun = (modKey) => targetModule === 'all' || targetModule === modKey;
  const firstVisibleSheet = wb.sheetNames.find((n) => n !== 'TRA CỨU' && n !== 'NHẬP KHÓA HỌC') || wb.sheetNames[0];

  // Parse requested sheets BEFORE opening DB transaction so CPU/XML work never holds a DB connection
  const khSheet = shouldRun('courses')
    ? readSheetObjects(
        wb,
        targetModule === 'courses' ? ['KHÓA HỌC', 'KHOA HOC', firstVisibleSheet] : ['KHÓA HỌC', 'KHOA HOC'],
        targetModule === 'courses' ? { requiredHeaderHints: ['TÊN KHÓA HỌC', 'TÊN KHOÁ HỌC'] } : {}
      )
    : null;
  if (targetModule === 'courses' && !khSheet) {
    throw new Error("File Excel không đúng mẫu Khóa học (không tìm thấy sheet 'KHÓA HỌC' hoặc cột 'TÊN KHÓA HỌC'). Vui lòng tải đúng File mẫu Khóa học.");
  }

  const gvSheet = shouldRun('teachers') && (allowTeachers || targetModule === 'teachers')
    ? readSheetObjects(
        wb,
        targetModule === 'teachers' ? ['GIÁO VIÊN', 'GIAO VIEN', firstVisibleSheet] : ['GIÁO VIÊN', 'GIAO VIEN'],
        targetModule === 'teachers' ? { requiredHeaderHints: ['TÊN GỌI', 'TÊN GV', 'MỨC LƯƠNG'] } : {}
      )
    : null;
  if (targetModule === 'teachers' && !gvSheet) {
    throw new Error("File Excel không đúng mẫu Giáo viên (không tìm thấy sheet 'GIÁO VIÊN' hoặc cột 'HỌ VÀ TÊN' / 'TÊN GỌI'). Vui lòng tải đúng File mẫu Giáo viên.");
  }

  const gtSheet = shouldRun('curriculums')
    ? readSheetObjects(
        wb,
        targetModule === 'curriculums' ? ['GIÁO TRÌNH', 'GIAO TRINH', firstVisibleSheet] : ['GIÁO TRÌNH', 'GIAO TRINH'],
        targetModule === 'curriculums' ? { requiredHeaderHints: ['TÊN HỌC CỤ'] } : {}
      )
    : null;
  if (targetModule === 'curriculums' && !gtSheet) {
    throw new Error("File Excel không đúng mẫu Kho Giáo trình (không tìm thấy sheet 'GIÁO TRÌNH' hoặc cột 'TÊN HỌC CỤ / GIÁO TRÌNH'). Vui lòng tải đúng File mẫu Kho Giáo trình.");
  }

  const hlSheet = shouldRun('holidays')
    ? readSheetObjects(
        wb,
        targetModule === 'holidays' ? ['NGÀY LỄ NGHỈ', 'NGAY LE NGHI', firstVisibleSheet] : ['NGÀY LỄ NGHỈ', 'NGAY LE NGHI'],
        targetModule === 'holidays' ? { requiredHeaderHints: ['NGÀY NGHỈ'] } : {}
      )
    : null;
  if (targetModule === 'holidays' && !hlSheet) {
    throw new Error("File Excel không đúng mẫu Ngày lễ nghỉ (không tìm thấy sheet 'NGÀY LỄ NGHỈ' hoặc cột 'NGÀY NGHỈ'). Vui lòng tải đúng File mẫu Ngày lễ nghỉ.");
  }

  const leadSheet = shouldRun('leads')
    ? readSheetObjects(
        wb,
        targetModule === 'leads' ? ['KHÁCH HỌC THỬ', 'KHACH HOC THU', 'LEADS', firstVisibleSheet] : ['KHÁCH HỌC THỬ', 'KHACH HOC THU'],
        targetModule === 'leads' ? { requiredHeaderHints: ['HỌ TÊN KHÁCH', 'KHÓA HỌC QUAN TÂM'] } : {}
      )
    : null;
  if (targetModule === 'leads' && !leadSheet) {
    throw new Error("File Excel không đúng mẫu Khách học thử (không tìm thấy sheet 'KHÁCH HỌC THỬ' hoặc cột 'HỌ TÊN KHÁCH / PHỤ HUYNH'). Vui lòng tải đúng File mẫu Khách học thử.");
  }

  const hvSheet = shouldRun('students')
    ? readSheetObjects(
        wb,
        ['DS HỌC VIÊN', 'DS HỌC VIÊN Full', firstVisibleSheet],
        targetModule === 'students' ? { requiredHeaderHints: ['HỌ VÀ TÊN HV', 'TÊN PHỤ HUYNH', 'GIÁO TRÌNH'] } : {}
      )
    : null;
  if (targetModule === 'students' && !hvSheet) {
    throw new Error("File Excel không đúng mẫu Học viên (không tìm thấy sheet 'DS HỌC VIÊN' hoặc cột 'HỌ VÀ TÊN HV'). Vui lòng tải đúng File mẫu Học viên.");
  }

  const db = await getDb();

  // Execute all DB writes inside a SINGLE transaction (1 Postgres connection instead of 60+ connections!)
  await db.transaction(async (tx) => {
    // 1. Import KHÓA HỌC
    if (khSheet) {
      if (targetModule === 'courses') summary.sheetName = khSheet.name;
      const existingCourseKeys = new Set(
        (await tx.all('SELECT name FROM courses')).map((c) => String(c.name || '').replace(/\s+/g, ' ').trim().toLowerCase())
      );
      const legacyKeys = new Set([
        ...Object.keys(LEGACY_TO_OFFICIAL_COURSE_MAP).map((k) => k.replace(/\s+/g, ' ').trim().toLowerCase()),
        'piano 2hv 12b_sc 1&2',
      ]);
      for (const r of khSheet.rows) {
        const name = String(pickCol(r, ['TÊN KHÓA HỌC', 'TÊN KHOÁ HỌC'])).replace(/\s+/g, ' ').trim();
        if (!name) continue;
        const normKey = name.toLowerCase();
        if (existingCourseKeys.has(normKey) || legacyKeys.has(normKey)) {
          if (targetModule === 'courses') summary.skipped += 1;
          continue;
        }
        const dept = String(pickCol(r, ['PHÂN MÔN']) || (name.toLowerCase().includes('english') || name.toLowerCase().includes('ielts') || name.toLowerCase().includes('cambridge') ? 'Tiếng Anh' : 'Âm nhạc')).trim();
        const subj = String(pickCol(r, ['BỘ MÔN']) || name.split(/\s+/)[0]).trim();
        const fmt = String(pickCol(r, ['HÌNH THỨC']) || (name.includes('2HV') ? '2HV' : name.includes('Nhóm') ? 'Nhóm' : 'Cá nhân')).trim();
        const lvl = String(pickCol(r, ['TRÌNH ĐỘ']) || '').trim();
        const sess = Math.max(1, Number(pickCol(r, ['SỐ BUỔI'])) || 12);
        const price = Math.max(0, parseMoneyNumber(pickCol(r, ['GIÁ KHÓA HỌC', 'GIÁ KHOÁ HỌC'])));
        const dur = Math.max(15, Number(pickCol(r, ['THỜI LƯỢNG'])) || 60);
        await tx.run(
          'INSERT INTO courses (name, department, subject, class_format, level, sessions_count, price, duration_minutes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          name, dept, subj, fmt, lvl, sess, price, dur
        );
        existingCourseKeys.add(normKey);
        summary.importedCourses += 1;
      }
    }

    // 2. Import GIÁO VIÊN
    if (gvSheet) {
      if (targetModule === 'teachers') summary.sheetName = gvSheet.name;
      const branches = await tx.all('SELECT id, name FROM branches');
      const existingTeachers = await tx.all('SELECT full_name, short_name FROM teachers');
      const existingTeacherKeys = new Set();
      for (const t of existingTeachers) {
        if (t.full_name) existingTeacherKeys.add(String(t.full_name).trim().toLowerCase());
        if (t.short_name) existingTeacherKeys.add(String(t.short_name).trim().toLowerCase());
      }
      for (const r of gvSheet.rows) {
        const fullName = String(pickCol(r, ['HỌ VÀ TÊN'])).replace(/\s+/g, ' ').trim();
        const shortName = String(pickCol(r, ['TÊN GỌI', 'TÊN GV']) || fullName).replace(/\s+/g, ' ').trim();
        if (!fullName) continue;
        if (existingTeacherKeys.has(fullName.toLowerCase()) || existingTeacherKeys.has(shortName.toLowerCase())) {
          if (targetModule === 'teachers') summary.skipped += 1;
          continue;
        }
        const dept = String(pickCol(r, ['PHÂN MÔN']) || 'Âm nhạc').trim();
        const rate = parseMoneyNumber(pickCol(r, ['MỨC LƯƠNG', 'ĐƠN GIÁ'])) || 80000;
        const branchText = String(pickCol(r, ['CƠ SỞ']) || '').trim().toLowerCase();
        const branch = branches.find((b) => branchText && b.name.toLowerCase().includes(branchText)) || branches[0];
        await tx.run(
          'INSERT INTO teachers (full_name, short_name, department, subjects, phone, email, work_days, periods_note, pay_type, rate_amount, work_history, branch_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          fullName,
          shortName,
          dept,
          String(pickCol(r, ['CHUYÊN MÔN']) || '').trim(),
          normalizePhoneVN(pickCol(r, ['SĐT', 'ĐIỆN THOẠI'])),
          String(pickCol(r, ['EMAIL']) || '').trim(),
          String(pickCol(r, ['NGÀY LÀM VIỆC']) || '').trim(),
          String(pickCol(r, ['SỐ TIẾT']) || '').trim(),
          String(pickCol(r, ['LOẠI LƯƠNG']) || '').toLowerCase().includes('tháng') ? 'base_salary' : 'per_session',
          rate,
          String(pickCol(r, ['LỊCH SỬ LÀM VIỆC']) || '').trim(),
          branch ? branch.id : 1
        );
        existingTeacherKeys.add(fullName.toLowerCase());
        existingTeacherKeys.add(shortName.toLowerCase());
        summary.importedTeachers += 1;
      }
    }

    // 3. Import GIÁO TRÌNH
    if (gtSheet) {
      if (targetModule === 'curriculums') summary.sheetName = gtSheet.name;
      const normCurrKey = (s) => String(s || '').replace(/\s+/g, '').toLowerCase();
      const existingCurrKeys = new Set((await tx.all('SELECT name FROM curriculums')).map((c) => normCurrKey(c.name)));
      for (const r of gtSheet.rows) {
        const name = String(pickCol(r, ['TÊN HỌC CỤ'])).replace(/\s+/g, ' ').trim();
        if (!name) continue;
        const key = normCurrKey(name);
        if (existingCurrKeys.has(key)) {
          if (targetModule === 'curriculums') summary.skipped += 1;
          continue;
        }
        const qtyIn = Math.max(0, Number(pickCol(r, ['SL NHẬP'])) || 0);
        const qtySold = Math.max(0, Number(pickCol(r, ['SL ĐÃ BÁN'])) || 0);
        const rawStock = pickCol(r, ['TỒN KHO']);
        const stock = rawStock !== '' && !Number.isNaN(Number(rawStock)) ? Math.max(0, Number(rawStock)) : Math.max(0, qtyIn - qtySold);
        const importDate = normalizeDateFlexible(pickCol(r, ['NGÀY NHẬP', 'NGÀY'])) || todayISO();
        await tx.run(
          'INSERT INTO curriculums (name, department, import_date, cost_price, sell_price, qty_in, qty_sold, stock, min_stock, branch_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 5, ?)',
          name,
          String(pickCol(r, ['PHÂN MÔN']) || 'Âm nhạc').trim(),
          importDate,
          parseMoneyNumber(pickCol(r, ['GIÁ NHẬP'])),
          parseMoneyNumber(pickCol(r, ['GIÁ BÁN'])),
          qtyIn,
          qtySold,
          stock,
          String(pickCol(r, ['CƠ SỞ', 'TRUNG TÂM']) || 'Happy Days').trim()
        );
        existingCurrKeys.add(key);
        summary.importedCurriculums += 1;
      }
    }

    // 4. Import NGÀY LỄ NGHỈ
    if (hlSheet) {
      if (targetModule === 'holidays') summary.sheetName = hlSheet.name;
      const branches = await tx.all('SELECT id, name FROM branches');
      const existingDates = new Set((await tx.all('SELECT holiday_date FROM holidays')).map((h) => String(h.holiday_date).slice(0, 10)));
      for (const r of hlSheet.rows) {
        const d = normalizeDateFlexible(pickCol(r, ['NGÀY NGHỈ']));
        const nm = String(pickCol(r, ['TÊN DỊP LỄ']) || '').trim();
        if (!d || !nm) continue;
        if (existingDates.has(d)) {
          if (targetModule === 'holidays') summary.skipped += 1;
          continue;
        }
        const brText = String(pickCol(r, ['ÁP DỤNG CƠ SỞ', 'CƠ SỞ']) || '').trim().toLowerCase();
        const matchedBranch = brText && brText !== 'tất cả'
          ? branches.find((b) => b.name.toLowerCase().includes(brText))
          : null;
        await tx.run(
          'INSERT INTO holidays (holiday_date, name, branch_id) VALUES (?, ?, ?) ON CONFLICT (holiday_date) DO NOTHING',
          d,
          nm,
          matchedBranch ? matchedBranch.id : null
        );
        existingDates.add(d);
        summary.importedHolidays += 1;
      }
      if (summary.importedHolidays > 0) {
        await recalculateAllActiveEnrollments(tx);
      }
    }

    // 5. Import KHÁCH HỌC THỬ (Leads)
    if (leadSheet) {
      if (targetModule === 'leads') summary.sheetName = leadSheet.name;
      const existingLeads = new Set(
        (await tx.all('SELECT name, phone FROM leads')).map(
          (l) => `${String(l.name || '').trim().toLowerCase()}|${normalizePhoneVN(l.phone)}`
        )
      );
      const courses = await tx.all('SELECT id, name FROM courses');
      for (const r of leadSheet.rows) {
        const name = String(pickCol(r, ['HỌ TÊN KHÁCH', 'HỌ VÀ TÊN', 'TÊN PHỤ HUYNH'])).replace(/\s+/g, ' ').trim();
        const phone = normalizePhoneVN(pickCol(r, ['ĐIỆN THOẠI', 'SĐT']));
        if (!name || !phone) continue;
        const dedupKey = `${name.toLowerCase()}|${phone}`;
        if (existingLeads.has(dedupKey)) {
          summary.skipped += 1;
          continue;
        }
        const email = String(pickCol(r, ['EMAIL']) || '').trim();
        const courseText = String(pickCol(r, ['KHÓA HỌC QUAN TÂM', 'KHÓA HỌC', 'BỘ MÔN']) || '').trim();
        const matchedCourse = courses.find((c) => courseText && c.name.toLowerCase() === courseText.toLowerCase());
        const ageNote = String(pickCol(r, ['ĐỘ TUỔI']) || '').trim();
        const trialDate = normalizeDateFlexible(pickCol(r, ['NGÀY HẸN']));
        const trialTimeRaw = pickCol(r, ['KHUNG GIỜ HẸN', 'GIỜ HẸN']);
        const trialTime = trialTimeRaw ? normalizeStudyTime(trialTimeRaw) : '';
        const source = String(pickCol(r, ['NGUỒN']) || 'Excel').trim();
        const rawStatus = String(pickCol(r, ['TRẠNG THÁI']) || 'Mới đăng ký').trim();
        const status = ['Mới đăng ký', 'Đã liên hệ', 'Đã hẹn học thử', 'Đã ghi danh', 'Không phù hợp'].includes(rawStatus)
          ? rawStatus
          : 'Mới đăng ký';
        const baseNote = String(pickCol(r, ['GHI CHÚ']) || '').trim();
        const scheduleNote = [trialDate ? `Hẹn: ${trialDate}` : '', trialTime ? `(${trialTime})` : ''].filter(Boolean).join(' ');
        const finalNote = [scheduleNote, baseNote].filter(Boolean).join(' — ');
        await tx.run(
          `INSERT INTO leads (name, phone, email, division_id, department, course_id, course_name, age_note, note, consent, source, status)
           VALUES (?, ?, ?, 'am_nhac', 'Âm nhạc', ?, ?, ?, ?, 1, ?, ?)`,
          name,
          phone,
          email,
          matchedCourse ? matchedCourse.id : null,
          courseText || matchedCourse?.name || '',
          ageNote,
          finalNote,
          source,
          status
        );
        existingLeads.add(dedupKey);
        summary.importedLeads += 1;
      }
    }

    // 6. Import DS HỌC VIÊN
    if (hvSheet) {
      summary.sheetName = hvSheet.name;
      const branches = await tx.all('SELECT id, name FROM branches');
      const teachers = await tx.all('SELECT id, short_name, full_name FROM teachers');
      const courses = await tx.all('SELECT * FROM courses');
      const holidays = (await tx.all('SELECT holiday_date FROM holidays')).map((h) => h.holiday_date);
      const existingStudents = await tx.all('SELECT id, full_name FROM students');
      const studentByName = new Map(
        existingStudents.map((s) => [String(s.full_name || '').replace(/\s+/g, ' ').trim().toLowerCase(), s])
      );
      const existingEnrs = await tx.all('SELECT student_id, course_name, status FROM enrollments');
      const activeEnrKeys = new Set();
      const enrCountByStudent = new Map();
      for (const e of existingEnrs) {
        const sid = Number(e.student_id);
        enrCountByStudent.set(sid, (enrCountByStudent.get(sid) || 0) + 1);
        if (e.status === 'Đang học') {
          activeEnrKeys.add(`${sid}|${String(e.course_name || '').trim().toLowerCase()}`);
        }
      }
      const nextStudentCode = await createCodeGenerator(tx, 'students', 'code', 'HV');
      const nextInvoiceCode = await createCodeGenerator(tx, 'invoices', 'invoice_no', `HP-${currentYear()}-`);
      const unmatchedTeachers = new Set();

      for (const r of hvSheet.rows) {
        const fullName = String(pickCol(r, ['HỌ VÀ TÊN HV', 'HỌ VÀ TÊN', 'FULL_NAME'])).replace(/\s+/g, ' ').trim();
        if (!fullName || fullName.startsWith('DANH SÁCH')) {
          summary.skipped += 1;
          continue;
        }

        const dob = normalizeDateFlexible(pickCol(r, ['NGÀY SINH']));
        const rawBirthYear = Number(pickCol(r, ['NĂM SINH']));
        const birthYear = (Number.isFinite(rawBirthYear) && rawBirthYear >= 1900 && rawBirthYear <= 2100 ? Math.round(rawBirthYear) : null) || (dob ? Number(dob.slice(0, 4)) : null);
        const shortName = String(pickCol(r, ['TÊN']) || fullName.split(/\s+/).pop()).replace(/\s+/g, ' ').trim();
        const parentName = String(pickCol(r, ['TÊN PHỤ HUYNH', 'PHỤ HUYNH'])).replace(/\s+/g, ' ').trim();
        const parentPhone = normalizePhoneVN(pickCol(r, ['ĐIỆN THOẠI', 'SĐT']));
        const gender = String(pickCol(r, ['GIỚI TÍNH']) || 'Nữ').trim();
        const religion = String(pickCol(r, ['TÔN GIÁO']) || '').trim();
        const competitionsCertificates = String(pickCol(r, ['CÁC CUỘC THI', 'CUỘC THI', 'CHỨNG CHỈ']) || '').trim();
        const notes = String(pickCol(r, ['GHI CHÚ']) || '').trim();
        const branchText = String(pickCol(r, ['CƠ SỞ']) || '').trim().toLowerCase();
        const branch = branches.find((b) => branchText && b.name.toLowerCase().includes(branchText)) || branches[0];

        const studentKey = fullName.toLowerCase();
        let student = studentByName.get(studentKey);
        if (!student) {
          const code = nextStudentCode();
          const token = generatePortalToken('ph');
          const info = await tx.run(
            `INSERT INTO students (code, short_name, full_name, dob, birth_year, gender, religion, parent_name, parent_phone, branch_id, portal_token, notes, competitions_certificates)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            code, shortName, fullName, dob, birthYear, gender, religion, parentName, parentPhone, branch ? branch.id : 1, token, notes, competitionsCertificates
          );
          student = { id: Number(info.lastInsertRowid), full_name: fullName };
          studentByName.set(studentKey, student);
          summary.importedStudents += 1;
        } else {
          summary.skipped += 1;
        }

        const subject = String(pickCol(r, ['BỘ MÔN']) || '').replace(/\s+/g, ' ').trim();
        const courseInput = String(pickCol(r, ['KHÓA HỌC']) || '').replace(/\s+/g, ' ').trim();
        const rawCurriculumInput = String(pickCol(r, ['GIÁO TRÌNH']) || '').replace(/\s+/g, ' ').trim();
        if (subject || courseInput || rawCurriculumInput) {
          const mappedCourseName = LEGACY_TO_OFFICIAL_COURSE_MAP[courseInput] || courseInput;
          let matchedCourse = courses.find(
            (c) => c.name.toLowerCase() === mappedCourseName.toLowerCase() || c.name.toLowerCase() === courseInput.toLowerCase()
          );
          const rawFmt = String(pickCol(r, ['HÌNH THỨC']) || matchedCourse?.class_format || '').trim();
          const rawSess = Math.round(Number(pickCol(r, ['SỐ BUỔI'])) || matchedCourse?.sessions_count || 0);
          const rawLvl = String(pickCol(r, ['TRÌNH ĐỘ']) || matchedCourse?.level || '').trim();
          const autoPiano =
            rawCurriculumInput && (!courseInput || courseInput === 'Theo sheet' || !rawLvl)
              ? resolvePianoCourse({
                  curriculumName: rawCurriculumInput,
                  classFormat: rawFmt,
                  sessionsCount: rawSess,
                  fallbackLevel: rawLvl,
                  dbCourses: courses,
                })
              : null;
          if (!matchedCourse && autoPiano?.courseId) {
            matchedCourse = courses.find((c) => c.id === autoPiano.courseId) || null;
          }
          const deptRaw = String(pickCol(r, ['PHÂN MÔN']) || '').trim();
          const englishSubjects = ['phonics', 'starters', 'movers', 'flyers', 'giao tiếp', 'ielts', 'tiếng anh'];
          const department =
            deptRaw ||
            matchedCourse?.department ||
            (englishSubjects.some((k) => `${subject} ${courseInput}`.toLowerCase().includes(k)) ? 'Tiếng Anh' : 'Âm nhạc');
          const finalSubject = subject || autoPiano?.subject || matchedCourse?.subject || 'Piano';
          const classFormat = autoPiano?.classFormat || rawFmt || "Cá nhân 30'";
          const level = rawLvl || autoPiano?.level || '';
          const curriculumName = autoPiano?.curriculumName || rawCurriculumInput;
          const teacherRaw = String(pickCol(r, ['GIÁO VIÊN']) || '').replace(/\s+/g, ' ').trim();
          const matchedTeacher = matchTeacherByName(teachers, teacherRaw);
          if (teacherRaw && !matchedTeacher) {
            unmatchedTeachers.add(teacherRaw);
          }
          const totalSessions = Math.max(1, rawSess || autoPiano?.sessionsCount || 12);
          const perSession = Math.round(
            parseMoneyNumber(pickCol(r, ['MỨC HP/BUỔI'])) ||
            autoPiano?.feePerSession ||
            (matchedCourse ? Math.round(matchedCourse.price / Math.max(1, matchedCourse.sessions_count)) : 250000)
          );
          const rawTuition = Math.round(
            parseMoneyNumber(pickCol(r, ['MỨC HP'])) ||
            autoPiano?.tuitionFee ||
            (matchedCourse?.price || perSession * totalSessions)
          );
          const discount = Math.max(0, parseMoneyNumber(pickCol(r, ['GIẢM HP'])));
          const finalFee = Math.max(0, rawTuition - discount);
          const studyDays = normalizeStudyDaysCompact(pickCol(r, ['NGÀY HỌC']));
          const studyTime = normalizeStudyTime(pickCol(r, ['GIỜ HỌC']), matchedCourse?.duration_minutes || (classFormat.includes('30') ? 30 : classFormat.includes('45') ? 45 : 60));
          const startDate = normalizeDateFlexible(pickCol(r, ['NGÀY BẮT ĐẦU', 'NGÀY ĐỔI GT'])) || todayISO();
          const courseName =
            courseInput && courseInput !== 'Theo sheet'
              ? mappedCourseName
              : autoPiano?.courseName || matchedCourse?.name || `${finalSubject} ${classFormat} ${totalSessions}b`;

          const enrKey = `${student.id}|${courseName.toLowerCase()}`;
          if (!activeEnrKeys.has(enrKey)) {
            const { expectedEndDate } = calculateCourseSchedule({
              startDate,
              studyDays,
              totalSessions,
              holidays,
              excusedCount: 0,
            });
            const pkgNo = (enrCountByStudent.get(student.id) || 0) + 1;
            const enrInfo = await tx.run(
              `INSERT INTO enrollments (
                student_id, course_id, teacher_id, branch_id, department, subject, class_format, level,
                curriculum_name, course_name, is_custom_sessions, total_sessions, remaining_sessions,
                fee_per_session, tuition_fee, discount_amount, final_fee, study_days, study_time, room,
                start_date, expected_end_date, package_no
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?)`,
              student.id,
              matchedCourse ? matchedCourse.id : null,
              matchedTeacher ? matchedTeacher.id : null,
              branch ? branch.id : 1,
              department,
              finalSubject,
              classFormat,
              level,
              curriculumName,
              courseName,
              totalSessions,
              totalSessions,
              perSession,
              rawTuition,
              discount,
              finalFee,
              studyDays,
              studyTime,
              startDate,
              expectedEndDate,
              pkgNo
            );
            enrCountByStudent.set(student.id, pkgNo);
            activeEnrKeys.add(enrKey);
            if (curriculumName && curriculumName !== 'Theo sheet') {
              await tx.run(
                'INSERT INTO curriculum_history (student_id, enrollment_id, curriculum_name, level, changed_date, note) VALUES (?, ?, ?, ?, ?, ?)',
                student.id, enrInfo.lastInsertRowid, curriculumName, level, startDate, 'Import từ Excel'
              );
            }
            if (finalFee > 0) {
              const invNo = nextInvoiceCode();
              await tx.run(
                `INSERT INTO invoices (invoice_no, student_id, enrollment_id, title, items_json, total_amount, paid_amount, due_date, status, note)
                 VALUES (?, ?, ?, ?, ?, ?, 0, ?, 'Chưa thu', 'Tạo từ import Excel')`,
                invNo, student.id, enrInfo.lastInsertRowid, `Học phí ${courseName}`, JSON.stringify([{ name: courseName, qty: 1, price: finalFee }]), finalFee, startDate
              );
            }
            summary.importedEnrollments += 1;
          }
        }
      }

      if (unmatchedTeachers.size > 0) {
        summary.warnings.push(`Chưa có giáo viên trên hệ thống: ${Array.from(unmatchedTeachers).join(', ')} (đã nhập HV, bạn có thể gán GV sau).`);
      }
    }
  });

  return summary;
}

export async function checkCandidateConflicts(candidate) {
  const db = await getDb();
  const active = await db.all(
    `SELECT e.*, s.full_name as student_name
     FROM enrollments e
     JOIN students s ON s.id = e.student_id
     WHERE e.status = 'Đang học'`
  );
  return findScheduleConflicts(active, candidate);
}

export async function logStudentHistory(dbHandle, { studentId, enrollmentId = null, changeType = 'Hồ sơ', title, detail = '', changedBy = '' }) {
  if (!studentId || !title) return;
  const db = asAsyncDb(dbHandle);
  await db.run(
    'INSERT INTO student_history (student_id, enrollment_id, change_type, title, detail, changed_by) VALUES (?, ?, ?, ?, ?, ?)',
    Number(studentId),
    enrollmentId ? Number(enrollmentId) : null,
    changeType,
    title,
    detail,
    changedBy || ''
  );
}

function parseClockMinutes(hm) {
  const m = String(hm || '').match(/(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function normalizeShiftTimeKey(timeStr) {
  const r = parseTimeRangeMinutes(timeStr);
  if (r) return `${r.start}-${r.end}`;
  return String(timeStr || '').replace(/\s+/g, '').toLowerCase() || 'default';
}

export function resolveTeacherShiftRate(teacher, classFormat) {
  if (!teacher || teacher.pay_type === 'base_salary') return 0;
  const base = Number(teacher.rate_amount || 0);
  if (classFormat === '2HV') {
    return Number(teacher.rate_2hv || 0) > 0 ? Number(teacher.rate_2hv) : base;
  }
  if (classFormat === 'Nhóm') {
    return Number(teacher.rate_group || 0) > 0 ? Number(teacher.rate_group) : base;
  }
  return base;
}

export async function enrichCheckinsWithShiftStatus(dbHandle, checkins) {
  const db = asAsyncDb(dbHandle);
  const today = todayISO();
  const cache = new Map();
  const getDayShifts = async (teacherId, isoDate) => {
    const k = `${teacherId}_${isoDate}`;
    if (!cache.has(k)) {
      const evs = await getScheduleEvents(isoDate, isoDate, { teacherId }, db);
      const seen = new Set();
      let minStart = Infinity;
      let maxEnd = -Infinity;
      for (const ev of evs) {
        if (ev.attendance_status === 'excused' || ev.attendance_status === 'excused_no_makeup') continue;
        const tKey = normalizeShiftTimeKey(ev.study_time);
        seen.add(isIndividualClassFormat(ev.class_format) ? `${tKey}_e${ev.enrollment_id}` : `${tKey}_${ev.class_format}`);
        const range = parseTimeRangeMinutes(ev.study_time);
        if (range) {
          if (range.start < minStart) minStart = range.start;
          if (range.end > maxEnd) maxEnd = range.end;
        }
      }
      const fmtMin = (mins) =>
        `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
      cache.set(k, {
        shiftCount: seen.size,
        minStart: minStart === Infinity ? null : minStart,
        maxEnd: maxEnd === -Infinity ? null : maxEnd,
        windowLabel: minStart !== Infinity && maxEnd !== -Infinity ? `${fmtMin(minStart)}-${fmtMin(maxEnd)}` : '',
      });
    }
    return cache.get(k);
  };

  const results = [];
  for (const c of checkins || []) {
    const dayInfo = await getDayShifts(c.teacher_id, c.checkin_date);
    const inMin = parseClockMinutes(c.checkin_time);
    const outMin = parseClockMinutes(c.checkout_time);
    let lateMinutes = 0;
    let earlyLeaveMinutes = 0;
    let shiftStatus = 'Đủ ca';
    let shiftStatusLevel = 'success';

    if (dayInfo.shiftCount === 0) {
      shiftStatus = c.checkout_time ? 'Đã check-out (không có lịch)' : 'Chưa có lịch dạy';
      shiftStatusLevel = 'neutral';
    } else {
      if (inMin !== null && dayInfo.minStart !== null && inMin > dayInfo.minStart + 5) {
        lateMinutes = inMin - dayInfo.minStart;
      }
      if (!c.checkout_time) {
        if (c.checkin_date < today) {
          shiftStatus = 'Chưa check-out';
          shiftStatusLevel = 'warning';
        } else {
          shiftStatus = lateMinutes > 0 ? `Đi trễ ${lateMinutes}p (Đang dạy)` : 'Đang dạy';
          shiftStatusLevel = lateMinutes > 0 ? 'warning' : 'primary';
        }
      } else if (outMin !== null && dayInfo.maxEnd !== null && outMin < dayInfo.maxEnd - 5) {
        earlyLeaveMinutes = dayInfo.maxEnd - outMin;
        shiftStatus = `Về sớm ${earlyLeaveMinutes}p / Chưa hết ca`;
        shiftStatusLevel = 'danger';
      } else if (lateMinutes > 0) {
        shiftStatus = `Đi trễ ${lateMinutes}p`;
        shiftStatusLevel = 'warning';
      }
    }

    results.push({
      ...c,
      scheduled_shifts_count: dayInfo.shiftCount,
      scheduled_window: dayInfo.windowLabel,
      late_minutes: lateMinutes,
      early_leave_minutes: earlyLeaveMinutes,
      shift_status: shiftStatus,
      shift_status_level: shiftStatusLevel,
    });
  }
  return results;
}

export async function computeTeacherPayroll(dbHandle, monthYm, forcedDept = null) {
  const db = asAsyncDb(dbHandle);
  const month = String(monthYm || todayISO().slice(0, 7)).slice(0, 7);
  const settings = await getSettingsMap(db);
  const globalPayOnAbsentTh1 = settings.pay_teacher_on_absent_th1 === '1' ? 1 : 0;

  const teachers = forcedDept
    ? await db.all(
        `SELECT t.*, b.name as branch_name,
                (SELECT COUNT(*) FROM enrollments e WHERE e.teacher_id = t.id AND e.status = 'Đang học' AND e.department = ?) as active_students
         FROM teachers t
         LEFT JOIN branches b ON b.id = t.branch_id
         WHERE t.department IN (?, 'Cả hai')
         ORDER BY t.short_name ASC`,
        forcedDept,
        forcedDept
      )
    : await db.all(
        `SELECT t.*, b.name as branch_name,
                (SELECT COUNT(*) FROM enrollments e WHERE e.teacher_id = t.id AND e.status = 'Đang học') as active_students
         FROM teachers t
         LEFT JOIN branches b ON b.id = t.branch_id
         ORDER BY t.short_name ASC`
      );

  const checkins = await db.all(
    `SELECT c.*, t.short_name as teacher_name, b.name as branch_name
     FROM teacher_checkins c
     JOIN teachers t ON t.id = c.teacher_id
     LEFT JOIN branches b ON b.id = c.branch_id
     WHERE c.checkin_date LIKE ?
     ORDER BY c.checkin_date DESC, c.checkin_time DESC`,
    `${month}%`
  );

  const attRows = await db.all(
    `SELECT a.id, a.teacher_id, a.student_id, a.enrollment_id, a.session_date,
            COALESCE(NULLIF(a.study_time, ''), e.study_time, '') as study_time,
            a.status, a.count_teacher_pay,
            s.code as student_code, s.full_name as student_name,
            e.course_name, e.subject, e.class_format
     FROM attendance a
     JOIN students s ON s.id = a.student_id
     JOIN enrollments e ON e.id = a.enrollment_id
     WHERE a.session_date LIKE ?
       AND (
         a.status IN ('present', 'makeup')
         OR (a.status = 'absent' AND (a.count_teacher_pay = 1 OR (a.count_teacher_pay IS NULL AND ? = 1)))
       )
     ORDER BY a.session_date ASC, study_time ASC, a.id ASC`,
    `${month}%`,
    globalPayOnAbsentTh1
  );

  const adjustments = await db.all('SELECT * FROM teacher_salary_adjustments WHERE month_ym = ? ORDER BY id DESC', month);

  return teachers.map((t) => {
    const tCheckins = checkins.filter((c) => Number(c.teacher_id) === Number(t.id));
    const checkinDays = new Set(tCheckins.map((c) => c.checkin_date)).size;
    const checkinSessions = tCheckins.length;

    const tAtt = attRows.filter((a) => Number(a.teacher_id) === Number(t.id));

    const shiftMap = new Map();
    for (const a of tAtt) {
      const timeKey = normalizeShiftTimeKey(a.study_time);
      const isGroupClass = a.class_format === '2HV' || a.class_format === 'Nhóm';
      const shiftKey = isGroupClass
        ? `${a.session_date}__${timeKey}__${a.class_format}`
        : `${a.session_date}__${timeKey}__enr_${a.enrollment_id}`;
      if (!shiftMap.has(shiftKey)) {
        const rate = resolveTeacherShiftRate(t, a.class_format);
        shiftMap.set(shiftKey, {
          shift_key: shiftKey,
          session_date: a.session_date,
          study_time: a.study_time || '—',
          class_format: a.class_format || 'Cá nhân',
          subject: a.subject || '',
          course_name: a.course_name || '',
          students: [],
          has_th1_absent_pay: false,
          rate,
          amount: rate,
        });
      }
      const sh = shiftMap.get(shiftKey);
      if (!sh.students.some((st) => st.student_id === a.student_id && st.enrollment_id === a.enrollment_id)) {
        sh.students.push({
          student_id: a.student_id,
          student_code: a.student_code,
          student_name: a.student_name,
          enrollment_id: a.enrollment_id,
          status: a.status,
        });
      }
      if (a.status === 'absent') sh.has_th1_absent_pay = true;
    }

    const shiftsBreakdown = Array.from(shiftMap.values()).map((sh) => ({
      ...sh,
      student_count: sh.students.length,
    }));

    const shifts1on1 = shiftsBreakdown.filter((sh) => isIndividualClassFormat(sh.class_format)).length;
    const shifts2hv = shiftsBreakdown.filter((sh) => sh.class_format === '2HV').length;
    const shiftsGroup = shiftsBreakdown.filter((sh) => sh.class_format === 'Nhóm').length;

    const perStudentMap = new Map();
    for (const sh of shiftsBreakdown) {
      const share = sh.student_count > 0 ? Math.round(sh.amount / sh.student_count) : sh.amount;
      for (const st of sh.students) {
        const k = `${st.student_id}_${st.enrollment_id}`;
        if (!perStudentMap.has(k)) {
          perStudentMap.set(k, {
            student_id: st.student_id,
            student_code: st.student_code,
            student_name: st.student_name,
            enrollment_id: st.enrollment_id,
            course_name: sh.course_name,
            subject: sh.subject,
            class_format: sh.class_format,
            sessions: 0,
            dates: [],
            amount: 0,
          });
        }
        const row = perStudentMap.get(k);
        row.sessions += 1;
        row.dates.push(sh.session_date);
        row.amount += share;
      }
    }
    const perStudentBreakdown = Array.from(perStudentMap.values());

    const shiftCount = shiftsBreakdown.length;
    const basePay =
      t.pay_type === 'base_salary'
        ? Number(t.rate_amount || 0)
        : shiftsBreakdown.reduce((sum, sh) => sum + Number(sh.amount || 0), 0);

    const tAdj = adjustments.filter((a) => Number(a.teacher_id) === Number(t.id));
    const bonusTotal = tAdj.filter((a) => a.adj_type === 'bonus').reduce((s, a) => s + Number(a.amount || 0), 0);
    const deductionTotal = tAdj.filter((a) => a.adj_type === 'deduction').reduce((s, a) => s + Number(a.amount || 0), 0);
    const netPay = Math.max(0, basePay + bonusTotal - deductionTotal);

    return {
      ...t,
      rate_1on1: Number(t.rate_amount || 0),
      rate_2hv: Number(t.rate_2hv || 0) > 0 ? Number(t.rate_2hv) : Number(t.rate_amount || 0),
      rate_group: Number(t.rate_group || 0) > 0 ? Number(t.rate_group) : Number(t.rate_amount || 0),
      sessions_month: shiftCount,
      student_sessions: shiftCount,
      shifts_1on1: shifts1on1,
      shifts_2hv: shifts2hv,
      shifts_group: shiftsGroup,
      shifts_breakdown: shiftsBreakdown,
      checkin_sessions: checkinSessions,
      checkin_days: checkinDays,
      per_student_breakdown: perStudentBreakdown,
      adjustments: tAdj,
      base_pay: basePay,
      bonus_total: bonusTotal,
      deduction_total: deductionTotal,
      estimated_pay: netPay,
      pay_teacher_on_absent_th1: Boolean(globalPayOnAbsentTh1),
    };
  });
}
