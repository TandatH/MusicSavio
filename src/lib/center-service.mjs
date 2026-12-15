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
import { XLSX_STYLES, enhanceXlsxWorkbook } from '../../lib/xlsx-dropdowns.mjs';
import { applyStudentFiltersAndSort, getPrimaryEnrollment } from './student-view.mjs';

export {
  OFFICIAL_PIANO_COURSES,
  PERMISSION_CATALOG,
  PIANO_CATALOG_VERSION,
  PIANO_CURRICULUMS,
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

export async function getDb() {
  return getAppDb();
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
  const expiringAlerts = activeEnrollments
    .map((e) => {
      const base = { ...e, days_left: daysBetweenISO(today, e.expected_end_date) };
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
      };
    })
    .filter((e) => e.remaining_sessions <= 3 || (e.days_left !== null && e.days_left <= 5 && e.used_sessions > 0))
    .sort((a, b) => a.remaining_sessions - b.remaining_sessions || (a.days_left ?? 99) - (b.days_left ?? 99));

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
      lowStockCount: lowStockCurriculums.length,
      pendingReviewsCount,
    },
    subjectBreakdown,
    expiringAlerts,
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

export async function buildTemplateWorkbookBuffer() {
  const db = await getDb();
  await ensurePianoCatalogSynced(db);

  const courses = await db.all('SELECT * FROM courses WHERE active = 1 ORDER BY subject, name');
  const teachers = await db.all('SELECT * FROM teachers WHERE active = 1 ORDER BY short_name ASC');
  const curriculums = await db.all('SELECT * FROM curriculums ORDER BY department, name');
  const holidays = await db.all(
    `SELECT h.holiday_date, h.name, COALESCE(b.name, 'Tất cả') as branch_name
     FROM holidays h LEFT JOIN branches b ON b.id = h.branch_id
     ORDER BY h.holiday_date ASC`
  );

  const teacherNames = teachers.length ? teachers.map((t) => t.short_name) : ['Sr Mỹ Anh', 'Sr Hà', 'Sr Bích'];
  const formatNames = CLASS_FORMATS.map((f) => f.value); // Nhóm, Cá nhân 30', Cá nhân 45', 2HV
  const sessionChoices = [24, 12, 8, 57, 30];
  const studyDayChoices = ['2,4', '3,5', '4,6', '5,7', '2,6', '3,7', '7,CN', '2', '3', '4', '5', '6', '7', 'CN'];
  const genderChoices = ['Nữ', 'Nam'];
  const religionChoices = ['Không', 'Công giáo', 'Phật giáo', 'Tin Lành'];
  const subjectChoices = ['Piano', 'Piano LCM', 'Guitar', 'Trống', 'Thanh nhạc', 'Violin'];

  const wb = XLSX.utils.book_new();
  const today = todayISO();

  const livePriceByName = new Map(
    courses.map((c) => [String(c.name || '').trim().toLowerCase(), Number(c.price || 0)])
  );

  // Sheet 2: GIÁO TRÌNH (exact same columns as DSHV Happy Days.xlsx)
  const currSheetRows = [['Tên học cụ', 'Ngày', 'Giá nhập', 'Giá bán', 'SL nhập', 'SL đã bán', 'Tồn kho', 'Sắp hết?', 'Trung tâm']];
  for (const g of curriculums) {
    const rIdx = currSheetRows.length + 1;
    currSheetRows.push([
      g.name,
      g.import_date || '',
      Number(g.cost_price || 0),
      Number(g.sell_price || 0),
      Number(g.qty_in || 0),
      Number(g.qty_sold || 0),
      { t: 'n', f: `E${rIdx}-F${rIdx}`, v: Number(g.stock || 0) },
      { t: 's', f: `IF(G${rIdx}<=5,"Có","Không")`, v: Number(g.stock || 0) <= 5 ? 'Có' : 'Không' },
      g.branch_name || 'Happy Days',
    ]);
  }

  // Sheet 3: NGÀY LỄ NGHỈ
  const holidaySheetRows = [['NGÀY NGHỈ', 'TÊN DỊP LỄ / NGHỈ', 'CƠ SỞ']];
  for (const h of holidays) {
    holidaySheetRows.push([h.holiday_date, h.name, h.branch_name || 'Tất cả']);
  }

  // Sheet 4: KHÓA HỌC (exact same base columns as DSHV Happy Days.xlsx: STT, Tên khoá học, Số buổi khoá học, Giá khoá học + Hình thức, Trình độ, HP/tiết)
  const courseSheetRows = [
    ['STT', 'Tên khoá học', 'Số buổi khoá học', 'Giá khoá học', 'Hình thức', 'Trình độ', 'HP / tiết'],
  ];
  courses.forEach((c, idx) => {
    const rIdx = idx + 2;
    const sess = Number(c.sessions_count || 12);
    const price = Number(c.price || 0);
    courseSheetRows.push([
      idx + 1,
      c.name,
      sess,
      price,
      c.class_format || '',
      c.level || '',
      { t: 'n', f: `ROUND(D${rIdx}/MAX(1,C${rIdx}),0)`, v: Math.round(price / Math.max(1, sess)) },
    ]);
  });
  const courseLastRow = Math.max(2, courseSheetRows.length);

  // Sheet 5: GIÁO VIÊN (exact same columns as DSHV Happy Days.xlsx)
  const teacherSheetRows = [
    ['HỌ VÀ TÊN', 'Tên GV', 'Email', 'SĐT', 'Ngày làm việc', 'Số tiết', 'Mức lương', 'Lịch sử làm việc'],
  ];
  for (const t of teachers) {
    teacherSheetRows.push([
      t.full_name,
      t.short_name,
      t.email || '',
      t.phone || '',
      t.work_days || '',
      t.periods_note || '',
      t.pay_type === 'base_salary' ? `${Number(t.rate_amount || 0).toLocaleString('vi-VN')}/tháng` : `${Number(t.rate_amount || 0).toLocaleString('vi-VN')}/tiết`,
      t.work_history || '',
    ]);
  }
  const teacherLastRow = Math.max(2, teacherSheetRows.length);

  // Sheet 6: NHẬP KHÓA HỌC (Reference sheet for all dropdowns + composite lookup table for auto-pricing)
  const currLastRow = PIANO_CURRICULUMS.length + 1; // rows 2..34
  const lookupPairs = [];
  for (const c of OFFICIAL_PIANO_COURSES) {
    const groups = Array.isArray(c.pricingGroups) ? c.pricingGroups : [c.pricingGroup];
    const sessList = Array.isArray(c.allowedSessions) ? c.allowedSessions : [c.sessions];
    const livePrice = livePriceByName.get(c.name.toLowerCase()) || c.price;
    for (const grp of groups) {
      for (const s of sessList) {
        lookupPairs.push([
          `${grp}|${c.classFormat}|${s}`,
          c.name,
          grp,
          c.classFormat,
          s,
          livePrice,
          Math.round(livePrice / Math.max(1, s)),
        ]);
      }
    }
  }
  const lookupLastRow = lookupPairs.length + 1;

  const maxRefRows = Math.max(
    PIANO_CURRICULUMS.length,
    lookupPairs.length,
    formatNames.length,
    sessionChoices.length,
    studyDayChoices.length,
    genderChoices.length,
    religionChoices.length,
    subjectChoices.length,
    teacherNames.length
  );

  const refRows = [
    [
      'GIÁO TRÌNH', 'TRÌNH ĐỘ', 'NHÓM GIÁ', 'HÌNH THỨC LỚP', 'SỐ BUỔI',
      'BỘ MÔN', 'NGÀY HỌC', 'GIỚI TÍNH', 'TÔN GIÁO', 'GIÁO VIÊN', '',
      'MÃ TRA CỨU', 'KHÓA HỌC', 'NHÓM GIÁ', 'HÌNH THỨC', 'SỐ BUỔI', 'HỌC PHÍ', 'HP/TIẾT',
    ],
  ];
  for (let i = 0; i < maxRefRows; i += 1) {
    const curr = PIANO_CURRICULUMS[i];
    const lk = lookupPairs[i];
    refRows.push([
      curr ? curr.name : '',
      curr ? curr.level : '',
      curr ? curr.pricingGroup : '',
      formatNames[i] ?? '',
      sessionChoices[i] ?? '',
      subjectChoices[i] ?? '',
      studyDayChoices[i] ?? '',
      genderChoices[i] ?? '',
      religionChoices[i] ?? '',
      teacherNames[i] ?? '',
      '',
      lk ? lk[0] : '',
      lk ? lk[1] : '',
      lk ? lk[2] : '',
      lk ? lk[3] : '',
      lk ? lk[4] : '',
      lk ? lk[5] : '',
      lk ? lk[6] : '',
    ]);
  }

  // Sheet 1: DS HỌC VIÊN Full — EXACT structure of user's DSHV Happy Days.xlsx
  // Row 1: Title, Row 2: Note, Row 3: Blank, Row 4: Headers (A..Z), Row 5..200: Data rows with dropdowns & auto formulas
  // Added column K = HÌNH THỨC LỚP so user picks 3 dropdowns (I: GIÁO TRÌNH, K: HÌNH THỨC LỚP, T: SỐ BUỔI)
  // -> auto fills J (TRÌNH ĐỘ), R (KHÓA HỌC), U (MỨC HP), S (MỨC HP/BUỔI)!
  const MAX_INPUT_ROW = 200;
  const hvHeaders = [
    'STT',
    'TÊN',
    'HỌ VÀ TÊN HV',
    'NGÀY SINH',
    'Năm sinh',
    'TÊN PHỤ HUYNH',
    'ĐIỆN THOẠI',
    'BỘ MÔN',
    'GIÁO TRÌNH',
    'TRÌNH ĐỘ',
    'HÌNH THỨC LỚP',
    'NGÀY ĐỔI GT',
    'TÔN GIÁO',
    'GIỚI TÍNH',
    'GIÁO VIÊN',
    'NGÀY HỌC',
    'GIỜ HỌC',
    'KHÓA HỌC',
    'MỨC HP/BUỔI',
    'SỐ BUỔI',
    'MỨC HP',
    'NGÀY BẮT ĐẦU',
    'DỰ KIẾN KẾT THÚC',
    'SỐ BUỔI CÒN LẠI',
    'GIẢM HP',
    'GHI CHÚ',
  ];

  // Column map on DS HỌC VIÊN Full:
  // A=STT, B=TÊN, C=HỌ VÀ TÊN HV, D=NGÀY SINH, E=Năm sinh, F=TÊN PHỤ HUYNH, G=ĐIỆN THOẠI,
  // H=BỘ MÔN, I=GIÁO TRÌNH, J=TRÌNH ĐỘ, K=HÌNH THỨC LỚP, L=NGÀY ĐỔI GT, M=TÔN GIÁO, N=GIỚI TÍNH,
  // O=GIÁO VIÊN, P=NGÀY HỌC, Q=GIỜ HỌC, R=KHÓA HỌC, S=MỨC HP/BUỔI, T=SỐ BUỔI, U=MỨC HP,
  // V=NGÀY BẮT ĐẦU, W=DỰ KIẾN KẾT THÚC, X=SỐ BUỔI CÒN LẠI, Y=GIẢM HP, Z=GHI CHÚ
  const makeAutoFormulas = (r) => ({
    stt: { t: 'n', f: `IF(C${r}="","",ROW()-4)` },
    level: { t: 's', f: `IF(I${r}="","",IFERROR(VLOOKUP(I${r},'NHẬP KHÓA HỌC'!$A$2:$C$${currLastRow},2,FALSE),""))` },
    course: {
      t: 's',
      f: `IF(OR(I${r}="",K${r}="",T${r}=""),"",IFERROR(VLOOKUP(VLOOKUP(I${r},'NHẬP KHÓA HỌC'!$A$2:$C$${currLastRow},3,FALSE)&"|"&K${r}&"|"&T${r},'NHẬP KHÓA HỌC'!$L$2:$R$${lookupLastRow},2,FALSE),""))`,
    },
    perSession: { t: 'n', f: `IF(OR(U${r}="",T${r}=""),"",ROUND(U${r}/T${r},0))` },
    tuition: {
      t: 'n',
      f: `IF(R${r}="","",IFERROR(VLOOKUP(R${r},'KHÓA HỌC'!$B$2:$D$${courseLastRow},3,FALSE),""))`,
    },
  });

  const sampleFormulas = makeAutoFormulas(5);
  const samplePrice = livePriceByName.get('sc1 & sc2_cn 30_12b') || 3060000;

  const hvRows = [
    ['DANH SÁCH HỌC VIÊN 2026 - 2027 — TRUNG TÂM ÂM NHẠC HAPPY DAYS'],
    ['Hướng dẫn: Điền học viên từ dòng 5. Chọn 3 cột tô xanh (I: GIÁO TRÌNH • K: HÌNH THỨC LỚP • T: SỐ BUỔI) → tự động nhảy TRÌNH ĐỘ (J), KHÓA HỌC (R) & MỨC HP (U)!'],
    [],
    hvHeaders,
    [
      { ...sampleFormulas.stt, v: 1 },
      'An',
      'Lê Thụy Tâm An',
      '30/01/2016',
      2016,
      'Chị Diệu Trang',
      '0909759026',
      'Piano',
      'Adv 1',
      { ...sampleFormulas.level, v: 'SC2' },
      "Cá nhân 30'",
      '12/10/2026',
      'Công giáo',
      'Nữ',
      teacherNames[0],
      '2,4',
      '17:00-17:30',
      { ...sampleFormulas.course, v: 'SC1 & SC2_CN 30_12b' },
      { ...sampleFormulas.perSession, v: Math.round(samplePrice / 12) },
      12,
      { ...sampleFormulas.tuition, v: samplePrice },
      today,
      '',
      '',
      0,
      '',
    ],
  ];

  for (let r = 6; r <= MAX_INPUT_ROW; r += 1) {
    const f = makeAutoFormulas(r);
    hvRows.push([
      f.stt, '', '', '', '', '', '', '',
      '', f.level, '', '', '', '', '', '', '',
      f.course, f.perSession, '', f.tuition,
      '', '', '', '', '',
    ]);
  }

  const wsHv = XLSX.utils.aoa_to_sheet(hvRows);
  wsHv['!cols'] = [
    { wch: 5 },  { wch: 11 }, { wch: 24 }, { wch: 12 }, { wch: 9 },  { wch: 20 },
    { wch: 13 }, { wch: 13 }, { wch: 22 }, { wch: 10 }, { wch: 14 }, { wch: 12 },
    { wch: 12 }, { wch: 10 }, { wch: 14 }, { wch: 10 }, { wch: 13 }, { wch: 24 },
    { wch: 14 }, { wch: 10 }, { wch: 14 }, { wch: 13 }, { wch: 14 }, { wch: 14 },
    { wch: 12 }, { wch: 24 },
  ];
  wsHv['!autofilter'] = { ref: `A4:Z${MAX_INPUT_ROW}` };

  const wsCurr = XLSX.utils.aoa_to_sheet(currSheetRows);
  wsCurr['!cols'] = [
    { wch: 28 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 16 },
  ];

  const wsHoliday = XLSX.utils.aoa_to_sheet(holidaySheetRows);
  wsHoliday['!cols'] = [{ wch: 15 }, { wch: 30 }, { wch: 16 }];

  const wsCourse = XLSX.utils.aoa_to_sheet(courseSheetRows);
  wsCourse['!cols'] = [{ wch: 6 }, { wch: 26 }, { wch: 16 }, { wch: 15 }, { wch: 14 }, { wch: 14 }, { wch: 14 }];

  const wsTeacher = XLSX.utils.aoa_to_sheet(teacherSheetRows);
  wsTeacher['!cols'] = [
    { wch: 22 }, { wch: 14 }, { wch: 24 }, { wch: 13 }, { wch: 22 }, { wch: 14 }, { wch: 16 }, { wch: 18 },
  ];

  const wsRef = XLSX.utils.aoa_to_sheet(refRows);
  wsRef['!cols'] = [
    { wch: 24 }, { wch: 10 }, { wch: 13 }, { wch: 14 }, { wch: 10 },
    { wch: 13 }, { wch: 10 }, { wch: 10 }, { wch: 12 }, { wch: 14 }, { wch: 3 },
    { wch: 28 }, { wch: 22 }, { wch: 13 }, { wch: 14 }, { wch: 10 }, { wch: 14 }, { wch: 12 },
  ];

  XLSX.utils.book_append_sheet(wb, wsHv, 'DS HỌC VIÊN Full');
  XLSX.utils.book_append_sheet(wb, wsCurr, 'GIÁO TRÌNH');
  XLSX.utils.book_append_sheet(wb, wsHoliday, 'NGÀY LỄ NGHỈ');
  XLSX.utils.book_append_sheet(wb, wsCourse, 'KHÓA HỌC');
  XLSX.utils.book_append_sheet(wb, wsTeacher, 'GIÁO VIÊN');
  XLSX.utils.book_append_sheet(wb, wsRef, 'NHẬP KHÓA HỌC');

  const rawBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  const dropdowns = [
    { sqref: `H5:H${MAX_INPUT_ROW}`, formula1: `'NHẬP KHÓA HỌC'!$F$2:$F$${1 + subjectChoices.length}`, errorStyle: 'information' },
    {
      sqref: `I5:I${MAX_INPUT_ROW}`,
      formula1: `'NHẬP KHÓA HỌC'!$A$2:$A$${currLastRow}`,
      errorStyle: 'information',
      promptTitle: '1. Chọn Giáo trình',
      prompt: 'Chọn giáo trình Piano hoặc LCM để tự động điền Trình độ (J), Khóa học (R) và Mức HP (U).',
    },
    {
      sqref: `K5:K${MAX_INPUT_ROW}`,
      formula1: `'NHẬP KHÓA HỌC'!$D$2:$D$${1 + formatNames.length}`,
      errorStyle: 'information',
      promptTitle: '2. Chọn Hình thức lớp',
      prompt: "Chọn Nhóm, Cá nhân 30', Cá nhân 45' hoặc 2HV.",
    },
    { sqref: `M5:M${MAX_INPUT_ROW}`, formula1: `'NHẬP KHÓA HỌC'!$I$2:$I$${1 + religionChoices.length}`, errorStyle: 'information' },
    { sqref: `N5:N${MAX_INPUT_ROW}`, formula1: `'NHẬP KHÓA HỌC'!$H$2:$H$${1 + genderChoices.length}` },
    { sqref: `O5:O${MAX_INPUT_ROW}`, formula1: `'GIÁO VIÊN'!$B$2:$B$${teacherLastRow}`, errorStyle: 'information' },
    { sqref: `P5:P${MAX_INPUT_ROW}`, formula1: `'NHẬP KHÓA HỌC'!$G$2:$G$${1 + studyDayChoices.length}`, errorStyle: 'information' },
    {
      sqref: `R5:R${MAX_INPUT_ROW}`,
      formula1: `'KHÓA HỌC'!$B$2:$B$${courseLastRow}`,
      errorStyle: 'information',
      promptTitle: 'Khóa học (Tự động hoặc chọn tay)',
      prompt: 'Tự động điền khi chọn Giáo trình (I) + Hình thức lớp (K) + Số buổi (T). Với môn khác có thể xổ xuống chọn trực tiếp.',
    },
    {
      sqref: `T5:T${MAX_INPUT_ROW}`,
      formula1: `'NHẬP KHÓA HỌC'!$E$2:$E$${1 + sessionChoices.length}`,
      errorStyle: 'information',
      promptTitle: '3. Chọn Số buổi',
      prompt: "Khóa thường: Nhóm (8/12/24), Cá nhân & 2HV (12). LCM: Nhóm (57), 2HV & CN 45' (30).",
    },
  ];

  const S = XLSX_STYLES;
  const TEAL_HEADER_COLS = new Set([8, 9, 11, 20]);       // H: BỘ MÔN, I: GIÁO TRÌNH, K: HÌNH THỨC LỚP, T: SỐ BUỔI
  const AMBER_HEADER_COLS = new Set([10, 18, 19, 21]);    // J: TRÌNH ĐỘ, R: KHÓA HỌC, S: MỨC HP/BUỔI, U: MỨC HP
  const CENTER_COLS = new Set([1, 4, 5, 12, 13, 14, 16, 17, 22, 23, 24]);

  const sheetConfigs = {
    'xl/worksheets/sheet1.xml': {
      validations: dropdowns,
      freeze: { ySplit: 4, xSplit: 3 },
      merges: ['A1:Z1', 'A2:Z2'],
      ensureEmptyGrid: { fromRow: 1, toRow: MAX_INPUT_ROW, fromCol: 1, toCol: 26 },
      rowHeights: (r) => (r === 1 ? 34 : r === 2 ? 24 : r === 3 ? 8 : r === 4 ? 34 : 24),
      cellStyle: (r, c) => {
        if (r === 1) return S.TITLE_BANNER;
        if (r === 2) return S.SUBTITLE_BAR;
        if (r === 3) return S.DEFAULT;
        if (r === 4) {
          if (TEAL_HEADER_COLS.has(c)) return S.HEADER_TEAL;
          if (AMBER_HEADER_COLS.has(c)) return S.HEADER_AMBER;
          return S.HEADER_INDIGO;
        }
        // Data rows 5..200
        if (c === 9) return S.INPUT_LEFT;               // GIÁO TRÌNH (dropdown)
        if (c === 8 || c === 11) return S.INPUT_CENTER; // BỘ MÔN, HÌNH THỨC LỚP (dropdown)
        if (c === 20) return S.INPUT_BOLD_CENTER;       // SỐ BUỔI (dropdown)
        if (c === 10) return S.AUTO_CENTER;             // TRÌNH ĐỘ (auto)
        if (c === 18) return S.AUTO_BOLD_LEFT;          // KHÓA HỌC (auto)
        if (c === 19) return S.AUTO_MONEY;              // MỨC HP/BUỔI (auto)
        if (c === 21) return S.AUTO_MONEY_BOLD;         // MỨC HP (auto highlight)
        const zebra = r % 2 === 0;
        if (c === 3) return zebra ? S.ZEBRA_BOLD_LEFT : S.BODY_BOLD_LEFT;
        if (c === 7) return zebra ? S.ZEBRA_PHONE : S.TEXT_PHONE;
        if (c === 25) return zebra ? S.ZEBRA_MONEY : S.BODY_MONEY;
        if (CENTER_COLS.has(c)) return zebra ? S.ZEBRA_CENTER : S.BODY_CENTER;
        return zebra ? S.ZEBRA_LEFT : S.BODY_LEFT;
      },
    },
    // Sheet 2: GIÁO TRÌNH
    'xl/worksheets/sheet2.xml': {
      freeze: { ySplit: 1 },
      ensureEmptyGrid: { fromRow: 1, toRow: Math.max(2, currSheetRows.length), fromCol: 1, toCol: 9 },
      rowHeights: (r) => (r === 1 ? 30 : 22),
      cellStyle: (r, c) => {
        if (r === 1) return S.HEADER_INDIGO;
        const zebra = r % 2 === 1;
        if (c === 1) return zebra ? S.ZEBRA_BOLD_LEFT : S.BODY_BOLD_LEFT;
        if (c === 3 || c === 4) return zebra ? S.ZEBRA_MONEY : S.BODY_MONEY;
        if (c === 2 || c === 5 || c === 6 || c === 7 || c === 8) return zebra ? S.ZEBRA_CENTER : S.BODY_CENTER;
        return zebra ? S.ZEBRA_LEFT : S.BODY_LEFT;
      },
    },
    // Sheet 3: NGÀY LỄ NGHỈ
    'xl/worksheets/sheet3.xml': {
      freeze: { ySplit: 1 },
      ensureEmptyGrid: { fromRow: 1, toRow: Math.max(2, holidaySheetRows.length), fromCol: 1, toCol: 3 },
      rowHeights: (r) => (r === 1 ? 30 : 22),
      cellStyle: (r, c) => {
        if (r === 1) return S.HEADER_INDIGO;
        const zebra = r % 2 === 1;
        if (c === 1 || c === 3) return zebra ? S.ZEBRA_CENTER : S.BODY_CENTER;
        return zebra ? S.ZEBRA_BOLD_LEFT : S.BODY_BOLD_LEFT;
      },
    },
    // Sheet 4: KHÓA HỌC
    'xl/worksheets/sheet4.xml': {
      freeze: { ySplit: 1 },
      ensureEmptyGrid: { fromRow: 1, toRow: courseLastRow, fromCol: 1, toCol: 7 },
      rowHeights: (r) => (r === 1 ? 30 : 22),
      cellStyle: (r, c) => {
        if (r === 1) return S.HEADER_INDIGO;
        const zebra = r % 2 === 1;
        if (c === 2) return zebra ? S.ZEBRA_BOLD_LEFT : S.BODY_BOLD_LEFT;
        if (c === 4) return S.AUTO_MONEY_BOLD;
        if (c === 7) return zebra ? S.ZEBRA_MONEY : S.BODY_MONEY;
        if (c === 1 || c === 3 || c === 5 || c === 6) return zebra ? S.ZEBRA_CENTER : S.BODY_CENTER;
        return zebra ? S.ZEBRA_LEFT : S.BODY_LEFT;
      },
    },
    // Sheet 5: GIÁO VIÊN
    'xl/worksheets/sheet5.xml': {
      freeze: { ySplit: 1 },
      ensureEmptyGrid: { fromRow: 1, toRow: teacherLastRow, fromCol: 1, toCol: 8 },
      rowHeights: (r) => (r === 1 ? 30 : 22),
      cellStyle: (r, c) => {
        if (r === 1) return S.HEADER_INDIGO;
        const zebra = r % 2 === 1;
        if (c === 2) return zebra ? S.ZEBRA_BOLD_LEFT : S.BODY_BOLD_LEFT;
        if (c === 4) return zebra ? S.ZEBRA_PHONE : S.TEXT_PHONE;
        return zebra ? S.ZEBRA_LEFT : S.BODY_LEFT;
      },
    },
    // Sheet 6: NHẬP KHÓA HỌC
    'xl/worksheets/sheet6.xml': {
      freeze: { ySplit: 1 },
      ensureEmptyGrid: { fromRow: 1, toRow: refRows.length, fromCol: 1, toCol: 18 },
      rowHeights: (r) => (r === 1 ? 30 : 21),
      cellStyle: (r, c) => {
        if (c === 11) return S.DEFAULT; // clean spacer column K
        if (r === 1) {
          if (c <= 10) return S.HEADER_TEAL;
          return S.HEADER_AMBER;
        }
        const zebra = r % 2 === 1;
        if (c === 13) return S.AUTO_BOLD_LEFT;
        if (c === 17) return S.AUTO_MONEY_BOLD;
        if (c === 18) return S.AUTO_MONEY;
        if (c === 2 || c === 3 || c === 4 || c === 5 || c === 7 || c === 8 || c === 14 || c === 15 || c === 16) {
          return zebra ? S.ZEBRA_CENTER : S.BODY_CENTER;
        }
        return zebra ? S.ZEBRA_LEFT : S.BODY_LEFT;
      },
    },
  };

  return enhanceXlsxWorkbook(rawBuf, sheetConfigs, { applyThemeStyles: true });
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
  if (mode === 'template') return buildTemplateWorkbookBuffer();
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

function normalizeDateFlexible(val) {
  if (!val) return '';
  if (typeof val === 'number') {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed && parsed.y) {
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return '';
}

function normalizePhoneVN(val) {
  const raw = String(val ?? '').replace(/\s+/g, '').trim();
  if (!raw) return '';
  if (/^\d{9}$/.test(raw)) return `0${raw}`;
  return raw;
}

function normalizeStudyTime(val) {
  const s = String(val || '').trim();
  if (!s) return '17:00-18:00';
  return s.replace(/(\d{1,2})h(\d{2})/gi, '$1:$2');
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

function readSheetObjects(wb, sheetNames) {
  for (const name of sheetNames) {
    const ws = wb.Sheets[name];
    if (!ws) continue;
    const matrix = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
    let headerIdx = 0;
    for (let i = 0; i < Math.min(matrix.length, 8); i++) {
      const joined = matrix[i].map((c) => String(c).toUpperCase()).join('|');
      if (
        joined.includes('HỌ VÀ TÊN') ||
        joined.includes('TÊN HỌC CỤ') ||
        joined.includes('TÊN KHOÁ HỌC') ||
        joined.includes('TÊN KHÓA HỌC') ||
        joined.includes('NGÀY NGHỈ')
      ) {
        headerIdx = i;
        break;
      }
    }
    const headers = matrix[headerIdx] || [];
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
  const { allowTeachers = true } = options;
  const db = await getDb();
  const wb = XLSX.read(buffer, { type: 'buffer' });
  const summary = {
    importedStudents: 0,
    importedEnrollments: 0,
    importedCourses: 0,
    importedTeachers: 0,
    importedCurriculums: 0,
    importedHolidays: 0,
    skipped: 0,
    sheetName: wb.SheetNames[0] || '',
  };

  // 1. Import KHÓA HỌC if present
  const khSheet = readSheetObjects(wb, ['KHÓA HỌC', 'KHOA HOC']);
  if (khSheet) {
    const existingCourseKeys = new Set(
      (await db.all('SELECT name FROM courses')).map((c) => String(c.name || '').replace(/\s+/g, ' ').trim().toLowerCase())
    );
    const legacyKeys = new Set([
      ...Object.keys(LEGACY_TO_OFFICIAL_COURSE_MAP).map((k) => k.replace(/\s+/g, ' ').trim().toLowerCase()),
      'piano 2hv 12b_sc 1&2',
    ]);
    for (const r of khSheet.rows) {
      const name = String(pickCol(r, ['TÊN KHÓA HỌC', 'TÊN KHOÁ HỌC'])).replace(/\s+/g, ' ').trim();
      if (!name) continue;
      const normKey = name.toLowerCase();
      if (existingCourseKeys.has(normKey) || legacyKeys.has(normKey)) continue;
      const dept = String(pickCol(r, ['PHÂN MÔN']) || (name.toLowerCase().includes('english') || name.toLowerCase().includes('ielts') || name.toLowerCase().includes('cambridge') ? 'Tiếng Anh' : 'Âm nhạc')).trim();
      const subj = String(pickCol(r, ['BỘ MÔN']) || name.split(/\s+/)[0]).trim();
      const fmt = String(pickCol(r, ['HÌNH THỨC']) || (name.includes('2HV') ? '2HV' : name.includes('Nhóm') ? 'Nhóm' : 'Cá nhân')).trim();
      const lvl = String(pickCol(r, ['TRÌNH ĐỘ']) || '').trim();
      const sess = Math.max(1, Number(pickCol(r, ['SỐ BUỔI'])) || 12);
      const price = Math.max(0, Number(pickCol(r, ['GIÁ KHÓA HỌC'])) || 0);
      const dur = Math.max(15, Number(pickCol(r, ['THỜI LƯỢNG'])) || 60);
      await db.run(
        'INSERT INTO courses (name, department, subject, class_format, level, sessions_count, price, duration_minutes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        name, dept, subj, fmt, lvl, sess, price, dur
      );
      existingCourseKeys.add(normKey);
      summary.importedCourses += 1;
    }
  }

  // 2. Import GIÁO VIÊN if present
  const gvSheet = allowTeachers ? readSheetObjects(wb, ['GIÁO VIÊN', 'GIAO VIEN']) : null;
  if (gvSheet) {
    for (const r of gvSheet.rows) {
      const fullName = String(pickCol(r, ['HỌ VÀ TÊN'])).trim();
      const shortName = String(pickCol(r, ['TÊN GỌI', 'TÊN GV']) || fullName).trim();
      if (!fullName) continue;
      const exists = await db.get('SELECT id FROM teachers WHERE full_name = ? OR short_name = ?', fullName, shortName);
      if (exists) continue;
      const dept = String(pickCol(r, ['PHÂN MÔN']) || 'Âm nhạc').trim();
      const rateRaw = String(pickCol(r, ['MỨC LƯƠNG', 'ĐƠN GIÁ']) || '80000').replace(/[^\d]/g, '');
      const rate = Number(rateRaw) || 80000;
      await db.run(
        'INSERT INTO teachers (full_name, short_name, department, subjects, phone, email, work_days, periods_note, pay_type, rate_amount, work_history, branch_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        fullName,
        shortName,
        dept,
        String(pickCol(r, ['CHUYÊN MÔN']) || '').trim(),
        normalizePhoneVN(pickCol(r, ['SĐT'])),
        String(pickCol(r, ['EMAIL']) || '').trim(),
        String(pickCol(r, ['NGÀY LÀM VIỆC']) || '').trim(),
        String(pickCol(r, ['SỐ TIẾT']) || '').trim(),
        String(pickCol(r, ['LOẠI LƯƠNG']) || '').includes('tháng') ? 'base_salary' : 'per_session',
        rate,
        String(pickCol(r, ['LỊCH SỬ LÀM VIỆC']) || '').trim(),
        1
      );
      summary.importedTeachers += 1;
    }
  }

  // 3. Import GIÁO TRÌNH if present
  const gtSheet = readSheetObjects(wb, ['GIÁO TRÌNH', 'GIAO TRINH']);
  if (gtSheet) {
    const normCurrKey = (s) => String(s || '').replace(/\s+/g, '').toLowerCase();
    const existingCurrKeys = new Set((await db.all('SELECT name FROM curriculums')).map((c) => normCurrKey(c.name)));
    for (const r of gtSheet.rows) {
      const name = String(pickCol(r, ['TÊN HỌC CỤ'])).replace(/\s+/g, ' ').trim();
      if (!name) continue;
      const key = normCurrKey(name);
      if (existingCurrKeys.has(key)) continue;
      const qtyIn = Math.max(0, Number(pickCol(r, ['SL NHẬP'])) || 0);
      const qtySold = Math.max(0, Number(pickCol(r, ['SL ĐÃ BÁN'])) || 0);
      const stock = Math.max(0, Number(pickCol(r, ['TỒN KHO'])) || (qtyIn - qtySold));
      await db.run(
        'INSERT INTO curriculums (name, department, import_date, cost_price, sell_price, qty_in, qty_sold, stock, min_stock, branch_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 5, ?)',
        name,
        String(pickCol(r, ['PHÂN MÔN']) || 'Âm nhạc').trim(),
        String(pickCol(r, ['NGÀY NHẬP', 'NGÀY']) || todayISO()).trim(),
        Number(pickCol(r, ['GIÁ NHẬP'])) || 0,
        Number(pickCol(r, ['GIÁ BÁN'])) || 0,
        qtyIn,
        qtySold,
        stock,
        String(pickCol(r, ['CƠ SỞ', 'TRUNG TÂM']) || 'Happy Days').trim()
      );
      existingCurrKeys.add(key);
      summary.importedCurriculums += 1;
    }
  }

  // 4. Import NGÀY LỄ NGHỈ if present
  const hlSheet = readSheetObjects(wb, ['NGÀY LỄ NGHỈ', 'NGAY LE NGHI']);
  if (hlSheet) {
    for (const r of hlSheet.rows) {
      const d = normalizeDateFlexible(pickCol(r, ['NGÀY NGHỈ']));
      const nm = String(pickCol(r, ['TÊN DỊP LỄ']) || '').trim();
      if (!d || !nm) continue;
      await db.run('INSERT INTO holidays (holiday_date, name) VALUES (?, ?) ON CONFLICT (holiday_date) DO NOTHING', d, nm);
      summary.importedHolidays += 1;
    }
  }

  // 5. Import DS HỌC VIÊN
  const hvSheet = readSheetObjects(wb, ['DS HỌC VIÊN', 'DS HỌC VIÊN Full', wb.SheetNames[0]]);
  if (hvSheet) {
    summary.sheetName = hvSheet.name;
    const branches = await db.all('SELECT id, name FROM branches');
    const teachers = await db.all('SELECT id, short_name, full_name FROM teachers');
    const courses = await db.all('SELECT * FROM courses');
    const holidays = (await db.all('SELECT holiday_date FROM holidays')).map((h) => h.holiday_date);

    for (const r of hvSheet.rows) {
      const fullName = String(pickCol(r, ['HỌ VÀ TÊN HV', 'HỌ VÀ TÊN', 'FULL_NAME'])).trim();
      if (!fullName || fullName.startsWith('DANH SÁCH')) {
        summary.skipped += 1;
        continue;
      }

      const dob = normalizeDateFlexible(pickCol(r, ['NGÀY SINH']));
      const birthYear = Number(pickCol(r, ['NĂM SINH'])) || (dob ? Number(dob.slice(0, 4)) : null);
      const shortName = String(pickCol(r, ['TÊN']) || fullName.split(/\s+/).pop()).trim();
      const parentName = String(pickCol(r, ['TÊN PHỤ HUYNH', 'PHỤ HUYNH'])).trim();
      const parentPhone = normalizePhoneVN(pickCol(r, ['ĐIỆN THOẠI', 'SĐT']));
      const gender = String(pickCol(r, ['GIỚI TÍNH']) || 'Nữ').trim();
      const religion = String(pickCol(r, ['TÔN GIÁO']) || '').trim();
      const competitionsCertificates = String(pickCol(r, ['CÁC CUỘC THI', 'CUỘC THI', 'CHỨNG CHỈ']) || '').trim();
      const notes = String(pickCol(r, ['GHI CHÚ']) || '').trim();
      const branchText = String(pickCol(r, ['CƠ SỞ']) || '').trim().toLowerCase();
      const branch = branches.find((b) => branchText && b.name.toLowerCase().includes(branchText)) || branches[0];

      let student = await db.get('SELECT * FROM students WHERE full_name = ?', fullName);
      if (!student) {
        const code = await nextCode(db, 'students', 'code', 'HV');
        const token = generatePortalToken('ph');
        const info = await db.run(
          `INSERT INTO students (code, short_name, full_name, dob, birth_year, gender, religion, parent_name, parent_phone, branch_id, portal_token, notes, competitions_certificates)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          code, shortName, fullName, dob, birthYear, gender, religion, parentName, parentPhone, branch ? branch.id : 1, token, notes, competitionsCertificates
        );
        student = await db.get('SELECT * FROM students WHERE id = ?', info.lastInsertRowid);
        summary.importedStudents += 1;
      } else {
        summary.skipped += 1;
      }

      const subject = String(pickCol(r, ['BỘ MÔN']) || '').trim();
      const courseInput = String(pickCol(r, ['KHÓA HỌC']) || '').trim();
      const rawCurriculumInput = String(pickCol(r, ['GIÁO TRÌNH']) || '').trim();
      if (subject || courseInput || rawCurriculumInput) {
        const mappedCourseName = LEGACY_TO_OFFICIAL_COURSE_MAP[courseInput] || courseInput;
        let matchedCourse = courses.find(
          (c) => c.name.toLowerCase() === mappedCourseName.toLowerCase() || c.name.toLowerCase() === courseInput.toLowerCase()
        );
        const rawFmt = String(pickCol(r, ['HÌNH THỨC']) || matchedCourse?.class_format || '').trim();
        const rawSess = Number(pickCol(r, ['SỐ BUỔI'])) || matchedCourse?.sessions_count || 0;
        const rawLvl = String(pickCol(r, ['TRÌNH ĐỘ']) || matchedCourse?.level || '').trim();
        const autoPiano =
          rawCurriculumInput && (!courseInput || courseInput === 'Theo sheet')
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
        const level = autoPiano?.level || rawLvl || '';
        const curriculumName = autoPiano?.curriculumName || rawCurriculumInput;
        const teacherText = String(pickCol(r, ['GIÁO VIÊN']) || '').trim().toLowerCase();
        const matchedTeacher = teachers.find((t) => teacherText && (t.short_name.toLowerCase() === teacherText || t.full_name.toLowerCase() === teacherText));
        const totalSessions = Math.max(1, rawSess || autoPiano?.sessionsCount || 12);
        const perSession = Number(pickCol(r, ['MỨC HP/BUỔI'])) || autoPiano?.feePerSession || (matchedCourse ? Math.round(matchedCourse.price / Math.max(1, matchedCourse.sessions_count)) : 250000);
        const rawTuition = Number(pickCol(r, ['MỨC HP'])) || autoPiano?.tuitionFee || (matchedCourse?.price || perSession * totalSessions);
        const discount = Math.max(0, Number(pickCol(r, ['GIẢM HP'])) || 0);
        const finalFee = Math.max(0, rawTuition - discount);
        const studyDays = normalizeStudyDaysCompact(pickCol(r, ['NGÀY HỌC']));
        const studyTime = normalizeStudyTime(pickCol(r, ['GIỜ HỌC']));
        const startDate = normalizeDateFlexible(pickCol(r, ['NGÀY BẮT ĐẦU', 'NGÀY ĐỔI GT'])) || todayISO();
        const courseName =
          courseInput && courseInput !== 'Theo sheet'
            ? mappedCourseName
            : autoPiano?.courseName || matchedCourse?.name || `${finalSubject} ${classFormat} ${totalSessions}b`;

        const dupEnr = await db.get(
          "SELECT id FROM enrollments WHERE student_id = ? AND course_name = ? AND status = 'Đang học'",
          student.id,
          courseName
        );

        if (!dupEnr) {
          const { expectedEndDate } = calculateCourseSchedule({
            startDate,
            studyDays,
            totalSessions,
            holidays,
            excusedCount: 0,
          });
          const enrInfo = await db.run(
            `INSERT INTO enrollments (
              student_id, course_id, teacher_id, branch_id, department, subject, class_format, level,
              curriculum_name, course_name, is_custom_sessions, total_sessions, remaining_sessions,
              fee_per_session, tuition_fee, discount_amount, final_fee, study_days, study_time, room,
              start_date, expected_end_date
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?)`,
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
            expectedEndDate
          );
          if (curriculumName && curriculumName !== 'Theo sheet') {
            await db.run(
              'INSERT INTO curriculum_history (student_id, enrollment_id, curriculum_name, level, changed_date, note) VALUES (?, ?, ?, ?, ?, ?)',
              student.id, enrInfo.lastInsertRowid, curriculumName, level, startDate, 'Import từ Excel'
            );
          }
          if (finalFee > 0) {
            const invNo = await nextCode(db, 'invoices', 'invoice_no', `HP-${currentYear()}-`);
            await db.run(
              `INSERT INTO invoices (invoice_no, student_id, enrollment_id, title, items_json, total_amount, paid_amount, due_date, status, note)
               VALUES (?, ?, ?, ?, ?, ?, 0, ?, 'Chưa thu', 'Tạo từ import Excel')`,
              invNo, student.id, enrInfo.lastInsertRowid, `Học phí ${courseName}`, JSON.stringify([{ name: courseName, qty: 1, price: finalFee }]), finalFee, startDate
            );
          }
          summary.importedEnrollments += 1;
        }
      }
    }
  }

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
