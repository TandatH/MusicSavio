import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import {
  ROLE_PERMISSIONS,
  createSessionToken,
  generatePortalToken,
  hashPassword,
  parseCookies,
  verifyPassword,
  verifySessionToken,
} from './lib/auth.mjs';
import { initDatabase, recalculateAllActiveEnrollments, recalculateEnrollment } from './lib/db.mjs';
import { generateQrSvg } from './lib/qr.mjs';
import {
  addDays,
  calculateCourseSchedule,
  daysBetweenISO,
  expandHolidayDateRange,
  parseISODate,
  parseStudyDays,
  toISODate,
} from './lib/schedule.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const DEFAULT_DB_PATH = path.join(__dirname, 'data', 'center.sqlite');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

function sendJson(res, status, data, headers = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(body);
}

function sendError(res, status, message) {
  sendJson(res, status, { error: message });
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 2 * 1024 * 1024) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('JSON không hợp lệ'));
      }
    });
    req.on('error', reject);
  });
}

function csvCell(val) {
  const s = val == null ? '' : String(val);
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function buildCsv(headers, rows) {
  const lines = [headers.map(csvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(csvCell).join(','));
  }
  return '\uFEFF' + lines.join('\r\n');
}

function todayISO() {
  return toISODate(new Date());
}

function nowTimeHM() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function createAppServer({ dbPath = DEFAULT_DB_PATH } = {}) {
  const db = initDatabase(dbPath);

  function getAuthUser(req) {
    const cookies = parseCookies(req.headers.cookie || '');
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const token = bearer || cookies.hd_session;
    const payload = verifySessionToken(token);
    if (!payload) return null;
    const user = db
      .prepare('SELECT id, username, full_name, role, teacher_id, active FROM users WHERE id = ?')
      .get(payload.id);
    if (!user || !user.active) return null;
    return {
      ...user,
      permissions: ROLE_PERMISSIONS[user.role] || ROLE_PERMISSIONS.staff,
    };
  }

  function requireAuth(req, res) {
    const user = getAuthUser(req);
    if (!user) {
      sendError(res, 401, 'Vui lòng đăng nhập để tiếp tục');
      return null;
    }
    return user;
  }

  function requirePerm(user, res, permKey) {
    if (!user) return false;
    if (user.role === 'admin') return true;
    if (user.permissions && user.permissions[permKey]) return true;
    sendError(res, 403, 'Bạn không có quyền thực hiện thao tác này');
    return false;
  }

  function nextCode(table, col, prefix) {
    const rows = db.prepare(`SELECT ${col} as code FROM ${table} ORDER BY id DESC LIMIT 1`).all();
    let num = 1;
    if (rows.length > 0) {
      const m = String(rows[0].code).match(/(\d+)$/);
      if (m) num = Number(m[1]) + 1;
    }
    return `${prefix}${String(num).padStart(3, '0')}`;
  }

  function getScheduleEvents(fromISO, toISO, filters = {}) {
    const start = parseISODate(fromISO);
    const end = parseISODate(toISO);
    if (!start || !end) return [];

    const holidays = db.prepare('SELECT * FROM holidays').all();
    const holidayByDate = new Map();
    for (const h of holidays) holidayByDate.set(h.holiday_date, h);

    let sql = `
      SELECT e.*, s.full_name as student_name, s.short_name as student_short_name,
             s.parent_phone, t.short_name as teacher_name, b.name as branch_name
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

    const enrollments = db.prepare(sql).all(...params);
    const attRows = db
      .prepare('SELECT * FROM attendance WHERE session_date BETWEEN ? AND ?')
      .all(fromISO, toISO);
    const attMap = new Map();
    for (const a of attRows) {
      attMap.set(`${a.enrollment_id}_${a.session_date}`, a);
    }

    const events = [];
    const seenKeys = new Set();

    // Planned occurrences within range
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
            teacher_id: enr.teacher_id,
            teacher_name: enr.teacher_name || 'Chưa phân công',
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
          });
          seenKeys.add(key);
        }
        cur = addDays(cur, 1);
        guard += 1;
      }
    }

    // Also include makeup sessions that fell on a non-regular day inside range
    for (const a of attRows) {
      const key = `${a.enrollment_id}_${a.session_date}`;
      if (seenKeys.has(key)) continue;
      const enr = enrollments.find((e) => e.id === a.enrollment_id);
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

  async function handleApi(req, res, urlObj) {
    const pathname = urlObj.pathname;
    const method = req.method;

    // 1. Auth routes
    if (pathname === '/api/auth/login' && method === 'POST') {
      const body = await readJsonBody(req);
      const username = String(body.username || '').trim();
      const password = String(body.password || '');
      const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
      if (!user || !user.active || !verifyPassword(password, user.password_hash)) {
        return sendError(res, 401, 'Tên đăng nhập hoặc mật khẩu không đúng');
      }
      const token = createSessionToken(user);
      return sendJson(
        res,
        200,
        {
          token,
          user: {
            id: user.id,
            username: user.username,
            full_name: user.full_name,
            role: user.role,
            teacher_id: user.teacher_id,
            permissions: ROLE_PERMISSIONS[user.role] || ROLE_PERMISSIONS.staff,
          },
        },
        {
          'Set-Cookie': `hd_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`,
        }
      );
    }

    if (pathname === '/api/auth/logout' && method === 'POST') {
      return sendJson(
        res,
        200,
        { ok: true },
        { 'Set-Cookie': 'hd_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' }
      );
    }

    if (pathname === '/api/auth/me' && method === 'GET') {
      const user = getAuthUser(req);
      return sendJson(res, 200, { user });
    }

    // 2. Public Parent Portal
    if (pathname.startsWith('/api/public/parent/') && method === 'GET') {
      const token = decodeURIComponent(pathname.replace('/api/public/parent/', ''));
      const student = db
        .prepare(
          `SELECT s.*, b.name as branch_name, b.address as branch_address, b.phone as branch_phone
           FROM students s
           LEFT JOIN branches b ON b.id = s.branch_id
           WHERE s.portal_token = ?`
        )
        .get(token);
      if (!student) return sendError(res, 404, 'Không tìm thấy hồ sơ học viên hoặc liên kết đã thay đổi');

      const enrollments = db
        .prepare(
          `SELECT e.*, t.short_name as teacher_name, t.full_name as teacher_full_name, b.name as branch_name
           FROM enrollments e
           LEFT JOIN teachers t ON t.id = e.teacher_id
           LEFT JOIN branches b ON b.id = e.branch_id
           WHERE e.student_id = ?
           ORDER BY CASE WHEN e.status = 'Đang học' THEN 0 ELSE 1 END, e.start_date DESC`
        )
        .all(student.id);

      const attendance = db
        .prepare(
          `SELECT a.*, e.course_name, e.subject, e.department, t.short_name as teacher_name
           FROM attendance a
           JOIN enrollments e ON e.id = a.enrollment_id
           LEFT JOIN teachers t ON t.id = a.teacher_id
           WHERE a.student_id = ?
           ORDER BY a.session_date DESC`
        )
        .all(student.id);

      const notes = db
        .prepare(
          `SELECT p.*, e.course_name, e.subject, e.department, t.short_name as teacher_name
           FROM progress_notes p
           LEFT JOIN enrollments e ON e.id = p.enrollment_id
           LEFT JOIN teachers t ON t.id = p.teacher_id
           WHERE p.student_id = ?
           ORDER BY p.note_date DESC`
        )
        .all(student.id);

      const invoices = db
        .prepare(
          `SELECT i.*, (i.total_amount - i.paid_amount) as balance
           FROM invoices i
           WHERE i.student_id = ?
           ORDER BY i.created_at DESC`
        )
        .all(student.id);

      const payments = db
        .prepare(
          `SELECT p.*, i.invoice_no, i.title as invoice_title
           FROM payments p
           JOIN invoices i ON i.id = p.invoice_id
           WHERE i.student_id = ?
           ORDER BY p.paid_date DESC`
        )
        .all(student.id);

      const holidays = db.prepare('SELECT * FROM holidays ORDER BY holiday_date ASC').all();

      return sendJson(res, 200, {
        student,
        enrollments,
        attendance,
        notes,
        invoices,
        payments,
        holidays,
      });
    }

    // 3. Public QR Check-in info & submission (for teachers scanning QR with phone)
    if (pathname === '/api/public/checkin-info' && method === 'GET') {
      const code = urlObj.searchParams.get('code') || '';
      const branch = code
        ? db.prepare('SELECT id, name, address, qr_secret FROM branches WHERE qr_secret = ?').get(code)
        : db.prepare('SELECT id, name, address, qr_secret FROM branches ORDER BY id ASC LIMIT 1').get();
      const teachers = db
        .prepare('SELECT id, full_name, short_name, department, branch_id FROM teachers WHERE active = 1 ORDER BY short_name ASC')
        .all();
      const branches = db.prepare('SELECT id, name, qr_secret FROM branches ORDER BY id ASC').all();
      return sendJson(res, 200, { branch, branches, teachers, today: todayISO(), nowTime: nowTimeHM() });
    }

    if (pathname === '/api/public/qr-checkin' && method === 'POST') {
      const body = await readJsonBody(req);
      const teacherId = Number(body.teacher_id);
      const qrSecret = String(body.qr_secret || '').trim();
      const action = body.action === 'checkout' ? 'checkout' : 'checkin';
      if (!teacherId) return sendError(res, 400, 'Vui lòng chọn giáo viên');

      const branch = db.prepare('SELECT * FROM branches WHERE qr_secret = ?').get(qrSecret);
      if (!branch) return sendError(res, 400, 'Mã QR cơ sở không hợp lệ');

      const date = todayISO();
      const time = nowTimeHM();

      if (action === 'checkout') {
        const existing = db
          .prepare('SELECT * FROM teacher_checkins WHERE teacher_id = ? AND checkin_date = ? ORDER BY id DESC LIMIT 1')
          .get(teacherId, date);
        if (!existing) return sendError(res, 400, 'Chưa có lượt check-in hôm nay để check-out');
        db.prepare('UPDATE teacher_checkins SET checkout_time = ?, sessions_taught = ?, note = ? WHERE id = ?').run(
          time,
          Math.max(1, Number(body.sessions_taught) || existing.sessions_taught),
          body.note || existing.note,
          existing.id
        );
        return sendJson(res, 200, { ok: true, action: 'checkout', time, branch: branch.name });
      }

      db.prepare(
        `INSERT INTO teacher_checkins (teacher_id, branch_id, checkin_date, checkin_time, sessions_taught, method, note)
         VALUES (?, ?, ?, ?, ?, 'QR', ?)`
      ).run(teacherId, branch.id, date, time, Math.max(1, Number(body.sessions_taught) || 1), body.note || 'Check-in QR');

      return sendJson(res, 200, { ok: true, action: 'checkin', time, branch: branch.name });
    }

    // All endpoints below require login
    const user = requireAuth(req, res);
    if (!user) return;

    // 4. Meta & Branches
    if (pathname === '/api/meta' && method === 'GET') {
      const branches = db.prepare('SELECT id, name, address, phone, qr_secret FROM branches ORDER BY id ASC').all();
      const teachers = db.prepare('SELECT id, full_name, short_name, department, branch_id, active FROM teachers ORDER BY short_name ASC').all();
      const courses = db.prepare('SELECT * FROM courses WHERE active = 1 ORDER BY department, subject, name').all();
      return sendJson(res, 200, { branches, teachers, courses, rolePermissions: ROLE_PERMISSIONS });
    }

    if (pathname === '/api/branches' && method === 'POST') {
      if (!requirePerm(user, res, 'canManageUsers')) return;
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim();
      if (!name) return sendError(res, 400, 'Tên cơ sở không được để trống');
      const secret = generatePortalToken('QR').toUpperCase();
      const info = db
        .prepare('INSERT INTO branches (name, address, phone, qr_secret) VALUES (?, ?, ?, ?)')
        .run(name, body.address || '', body.phone || '', secret);
      return sendJson(res, 201, { id: info.lastInsertRowid, name, qr_secret: secret });
    }

    // 5. Dashboard
    if (pathname === '/api/dashboard' && method === 'GET') {
      const today = todayISO();
      const teacherFilter = user.role === 'teacher' && user.teacher_id ? user.teacher_id : null;

      const totalStudents = teacherFilter
        ? db.prepare(`SELECT COUNT(DISTINCT student_id) as c FROM enrollments WHERE teacher_id = ? AND status = 'Đang học'`).get(teacherFilter).c
        : db.prepare(`SELECT COUNT(*) as c FROM students WHERE status = 'Đang học'`).get().c;

      const activeEnrollmentsSql = teacherFilter
        ? `SELECT e.*, s.full_name as student_name, s.short_name as student_short_name, s.parent_name, s.parent_phone, s.portal_token,
                  t.short_name as teacher_name, b.name as branch_name
           FROM enrollments e
           JOIN students s ON s.id = e.student_id
           LEFT JOIN teachers t ON t.id = e.teacher_id
           LEFT JOIN branches b ON b.id = e.branch_id
           WHERE e.status = 'Đang học' AND e.teacher_id = ?`
        : `SELECT e.*, s.full_name as student_name, s.short_name as student_short_name, s.parent_name, s.parent_phone, s.portal_token,
                  t.short_name as teacher_name, b.name as branch_name
           FROM enrollments e
           JOIN students s ON s.id = e.student_id
           LEFT JOIN teachers t ON t.id = e.teacher_id
           LEFT JOIN branches b ON b.id = e.branch_id
           WHERE e.status = 'Đang học'`;

      const activeEnrollments = teacherFilter
        ? db.prepare(activeEnrollmentsSql).all(teacherFilter)
        : db.prepare(activeEnrollmentsSql).all();

      const musicActive = activeEnrollments.filter((e) => e.department === 'Âm nhạc').length;
      const englishActive = activeEnrollments.filter((e) => e.department === 'Tiếng Anh').length;

      // Expiring alerts: remaining <= 3 sessions OR expected_end_date within 5 days
      const expiringAlerts = activeEnrollments
        .map((e) => {
          const daysLeft = daysBetweenISO(today, e.expected_end_date);
          return { ...e, days_left: daysLeft };
        })
        .filter((e) => e.remaining_sessions <= 3 || (e.days_left !== null && e.days_left <= 5))
        .sort((a, b) => a.remaining_sessions - b.remaining_sessions || (a.days_left ?? 99) - (b.days_left ?? 99));

      const todaySessions = getScheduleEvents(today, today, { teacherId: teacherFilter });
      const lowStockCurriculums = db.prepare('SELECT * FROM curriculums WHERE stock <= min_stock ORDER BY stock ASC').all();

      let financeSummary = null;
      if (user.role === 'admin' || user.permissions.canManageFinance) {
        const monthPrefix = today.slice(0, 7);
        const monthCollected = db
          .prepare('SELECT COALESCE(SUM(amount), 0) as s FROM payments WHERE paid_date LIKE ?')
          .get(`${monthPrefix}%`).s;
        const totalDebt = db
          .prepare(`SELECT COALESCE(SUM(total_amount - paid_amount), 0) as s FROM invoices WHERE status != 'Đã thanh toán'`)
          .get().s;
        const unpaidInvoices = db
          .prepare(
            `SELECT i.*, s.full_name as student_name, s.parent_phone
             FROM invoices i JOIN students s ON s.id = i.student_id
             WHERE i.status != 'Đã thanh toán' ORDER BY i.due_date ASC LIMIT 8`
          )
          .all();
        financeSummary = { monthCollected, totalDebt, unpaidInvoices };
      }

      return sendJson(res, 200, {
        today,
        stats: {
          totalStudents,
          activeEnrollments: activeEnrollments.length,
          musicActive,
          englishActive,
          todaySessionsCount: todaySessions.length,
          expiringCount: expiringAlerts.length,
          lowStockCount: lowStockCurriculums.length,
        },
        expiringAlerts,
        todaySessions,
        lowStockCurriculums,
        financeSummary,
      });
    }

    // 6. Students CRUD & Detail
    if (pathname === '/api/students' && method === 'GET') {
      const q = (urlObj.searchParams.get('q') || '').trim().toLowerCase();
      const dept = urlObj.searchParams.get('department') || '';
      const branchId = urlObj.searchParams.get('branch_id') || '';
      const teacherIdParam = user.role === 'teacher' && user.teacher_id ? String(user.teacher_id) : urlObj.searchParams.get('teacher_id') || '';

      const students = db
        .prepare(
          `SELECT s.*, b.name as branch_name
           FROM students s
           LEFT JOIN branches b ON b.id = s.branch_id
           ORDER BY s.id DESC`
        )
        .all();

      const enrollments = db
        .prepare(
          `SELECT e.*, t.short_name as teacher_name
           FROM enrollments e
           LEFT JOIN teachers t ON t.id = e.teacher_id
           ORDER BY CASE WHEN e.status = 'Đang học' THEN 0 ELSE 1 END, e.id DESC`
        )
        .all();

      const enrollMap = new Map();
      for (const e of enrollments) {
        if (!enrollMap.has(e.student_id)) enrollMap.set(e.student_id, []);
        enrollMap.get(e.student_id).push(e);
      }

      const enriched = students
        .map((s) => ({
          ...s,
          enrollments: enrollMap.get(s.id) || [],
        }))
        .filter((s) => {
          if (branchId && String(s.branch_id) !== String(branchId)) return false;
          if (dept && !s.enrollments.some((e) => e.department === dept)) return false;
          if (teacherIdParam && !s.enrollments.some((e) => String(e.teacher_id) === String(teacherIdParam))) return false;
          if (q) {
            const hay = `${s.code} ${s.full_name} ${s.short_name} ${s.parent_name} ${s.parent_phone} ${s.enrollments.map((e) => `${e.subject} ${e.course_name} ${e.level}`).join(' ')}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });

      return sendJson(res, 200, { students: enriched });
    }

    if (pathname === '/api/students' && method === 'POST') {
      if (!requirePerm(user, res, 'canManageStudents')) return;
      const body = await readJsonBody(req);
      const fullName = String(body.full_name || '').trim();
      if (!fullName) return sendError(res, 400, 'Vui lòng nhập họ và tên học viên');

      const shortName = String(body.short_name || '').trim() || fullName.split(/\s+/).pop();
      const code = body.code || nextCode('students', 'code', 'HV');
      const dob = body.dob || '';
      const birthYear = body.birth_year ? Number(body.birth_year) : dob ? Number(dob.slice(0, 4)) : null;
      const portalToken = generatePortalToken('ph');

      const info = db
        .prepare(
          `INSERT INTO students (code, short_name, full_name, dob, birth_year, gender, religion, parent_name, parent_phone, branch_id, portal_token, notes, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          code,
          shortName,
          fullName,
          dob,
          birthYear,
          body.gender || 'Nữ',
          body.religion || '',
          body.parent_name || '',
          body.parent_phone || '',
          body.branch_id ? Number(body.branch_id) : 1,
          portalToken,
          body.notes || '',
          body.status || 'Đang học'
        );

      return sendJson(res, 201, { id: info.lastInsertRowid, code, portal_token: portalToken });
    }

    const studentDetailMatch = pathname.match(/^\/api\/students\/(\d+)\/detail$/);
    if (studentDetailMatch && method === 'GET') {
      const id = Number(studentDetailMatch[1]);
      const student = db
        .prepare('SELECT s.*, b.name as branch_name FROM students s LEFT JOIN branches b ON b.id = s.branch_id WHERE s.id = ?')
        .get(id);
      if (!student) return sendError(res, 404, 'Không tìm thấy học viên');

      const enrollments = db
        .prepare(
          `SELECT e.*, t.short_name as teacher_name, b.name as branch_name
           FROM enrollments e
           LEFT JOIN teachers t ON t.id = e.teacher_id
           LEFT JOIN branches b ON b.id = e.branch_id
           WHERE e.student_id = ?
           ORDER BY CASE WHEN e.status = 'Đang học' THEN 0 ELSE 1 END, e.id DESC`
        )
        .all(id);

      const curriculumHistory = db
        .prepare('SELECT * FROM curriculum_history WHERE student_id = ? ORDER BY changed_date DESC, id DESC')
        .all(id);
      const attendance = db
        .prepare(
          `SELECT a.*, e.course_name, e.subject, t.short_name as teacher_name
           FROM attendance a
           JOIN enrollments e ON e.id = a.enrollment_id
           LEFT JOIN teachers t ON t.id = a.teacher_id
           WHERE a.student_id = ?
           ORDER BY a.session_date DESC`
        )
        .all(id);
      const progressNotes = db
        .prepare(
          `SELECT p.*, e.course_name, e.subject, t.short_name as teacher_name
           FROM progress_notes p
           LEFT JOIN enrollments e ON e.id = p.enrollment_id
           LEFT JOIN teachers t ON t.id = p.teacher_id
           WHERE p.student_id = ?
           ORDER BY p.note_date DESC, p.id DESC`
        )
        .all(id);
      const invoices = db
        .prepare('SELECT *, (total_amount - paid_amount) as balance FROM invoices WHERE student_id = ? ORDER BY id DESC')
        .all(id);

      return sendJson(res, 200, { student, enrollments, curriculumHistory, attendance, progressNotes, invoices });
    }

    const studentCurrMatch = pathname.match(/^\/api\/students\/(\d+)\/curriculum-change$/);
    if (studentCurrMatch && method === 'POST') {
      if (!requirePerm(user, res, 'canTakeAttendance')) return;
      const studentId = Number(studentCurrMatch[1]);
      const body = await readJsonBody(req);
      const curriculumName = String(body.curriculum_name || '').trim();
      if (!curriculumName) return sendError(res, 400, 'Vui lòng nhập tên giáo trình');
      const changedDate = body.changed_date || todayISO();

      db.prepare(
        'INSERT INTO curriculum_history (student_id, enrollment_id, curriculum_name, level, changed_date, note) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(studentId, body.enrollment_id ? Number(body.enrollment_id) : null, curriculumName, body.level || '', changedDate, body.note || '');

      if (body.enrollment_id) {
        db.prepare(`UPDATE enrollments SET curriculum_name = ?, level = COALESCE(NULLIF(?, ''), level) WHERE id = ?`).run(
          curriculumName,
          body.level || '',
          Number(body.enrollment_id)
        );
      }
      return sendJson(res, 201, { ok: true });
    }

    const studentIdMatch = pathname.match(/^\/api\/students\/(\d+)$/);
    if (studentIdMatch) {
      const id = Number(studentIdMatch[1]);
      if (method === 'PUT') {
        if (!requirePerm(user, res, 'canManageStudents')) return;
        const body = await readJsonBody(req);
        const existing = db.prepare('SELECT * FROM students WHERE id = ?').get(id);
        if (!existing) return sendError(res, 404, 'Không tìm thấy học viên');
        const dob = body.dob ?? existing.dob;
        const birthYear = body.birth_year ? Number(body.birth_year) : dob ? Number(dob.slice(0, 4)) : existing.birth_year;
        db.prepare(
          `UPDATE students
           SET short_name = ?, full_name = ?, dob = ?, birth_year = ?, gender = ?, religion = ?,
               parent_name = ?, parent_phone = ?, branch_id = ?, notes = ?, status = ?
           WHERE id = ?`
        ).run(
          body.short_name ?? existing.short_name,
          body.full_name ?? existing.full_name,
          dob,
          birthYear,
          body.gender ?? existing.gender,
          body.religion ?? existing.religion,
          body.parent_name ?? existing.parent_name,
          body.parent_phone ?? existing.parent_phone,
          body.branch_id ? Number(body.branch_id) : existing.branch_id,
          body.notes ?? existing.notes,
          body.status ?? existing.status,
          id
        );
        return sendJson(res, 200, { ok: true });
      }
      if (method === 'DELETE') {
        if (!requirePerm(user, res, 'canManageStudents')) return;
        db.prepare('DELETE FROM students WHERE id = ?').run(id);
        return sendJson(res, 200, { ok: true });
      }
    }

    // 7. Courses CRUD
    if (pathname === '/api/courses' && method === 'GET') {
      const dept = urlObj.searchParams.get('department') || '';
      const courses = dept
        ? db.prepare('SELECT * FROM courses WHERE department = ? ORDER BY subject, name').all(dept)
        : db.prepare('SELECT * FROM courses ORDER BY department, subject, name').all();
      return sendJson(res, 200, { courses });
    }

    if (pathname === '/api/courses' && method === 'POST') {
      if (!requirePerm(user, res, 'canManageCourses')) return;
      const body = await readJsonBody(req);
      if (!body.name) return sendError(res, 400, 'Vui lòng nhập tên khóa học');
      const info = db
        .prepare(
          `INSERT INTO courses (name, department, subject, class_format, level, sessions_count, price, duration_minutes, description)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          body.name.trim(),
          body.department || 'Âm nhạc',
          body.subject || 'Piano',
          body.class_format || 'Cá nhân',
          body.level || '',
          Math.max(1, Number(body.sessions_count) || 12),
          Math.max(0, Number(body.price) || 0),
          Math.max(15, Number(body.duration_minutes) || 60),
          body.description || ''
        );
      return sendJson(res, 201, { id: info.lastInsertRowid });
    }

    const courseIdMatch = pathname.match(/^\/api\/courses\/(\d+)$/);
    if (courseIdMatch) {
      const id = Number(courseIdMatch[1]);
      if (method === 'PUT') {
        if (!requirePerm(user, res, 'canManageCourses')) return;
        const body = await readJsonBody(req);
        const existing = db.prepare('SELECT * FROM courses WHERE id = ?').get(id);
        if (!existing) return sendError(res, 404, 'Không tìm thấy khóa học');
        db.prepare(
          `UPDATE courses SET name = ?, department = ?, subject = ?, class_format = ?, level = ?,
           sessions_count = ?, price = ?, duration_minutes = ?, description = ? WHERE id = ?`
        ).run(
          body.name ?? existing.name,
          body.department ?? existing.department,
          body.subject ?? existing.subject,
          body.class_format ?? existing.class_format,
          body.level ?? existing.level,
          Number(body.sessions_count ?? existing.sessions_count),
          Number(body.price ?? existing.price),
          Number(body.duration_minutes ?? existing.duration_minutes),
          body.description ?? existing.description,
          id
        );
        return sendJson(res, 200, { ok: true });
      }
      if (method === 'DELETE') {
        if (!requirePerm(user, res, 'canManageCourses')) return;
        db.prepare('DELETE FROM courses WHERE id = ?').run(id);
        return sendJson(res, 200, { ok: true });
      }
    }

    // 8. Enrollments
    if (pathname === '/api/enrollments' && method === 'GET') {
      const studentId = urlObj.searchParams.get('student_id');
      const status = urlObj.searchParams.get('status');
      let sql = `
        SELECT e.*, s.full_name as student_name, s.short_name as student_short_name, s.parent_phone,
               t.short_name as teacher_name, b.name as branch_name
        FROM enrollments e
        JOIN students s ON s.id = e.student_id
        LEFT JOIN teachers t ON t.id = e.teacher_id
        LEFT JOIN branches b ON b.id = e.branch_id
        WHERE 1=1
      `;
      const params = [];
      if (user.role === 'teacher' && user.teacher_id) {
        sql += ' AND e.teacher_id = ?';
        params.push(user.teacher_id);
      }
      if (studentId) {
        sql += ' AND e.student_id = ?';
        params.push(Number(studentId));
      }
      if (status) {
        sql += ' AND e.status = ?';
        params.push(status);
      }
      sql += ' ORDER BY e.id DESC';
      return sendJson(res, 200, { enrollments: db.prepare(sql).all(...params) });
    }

    if (pathname === '/api/enrollments' && method === 'POST') {
      if (!requirePerm(user, res, 'canManageStudents')) return;
      const body = await readJsonBody(req);
      const studentId = Number(body.student_id);
      if (!studentId) return sendError(res, 400, 'Vui lòng chọn học viên');

      const course = body.course_id ? db.prepare('SELECT * FROM courses WHERE id = ?').get(Number(body.course_id)) : null;
      const isCustom = body.is_custom_sessions ? 1 : 0;
      const totalSessions = Math.max(1, Number(body.total_sessions) || (course ? course.sessions_count : 12));

      let feePerSession = Number(body.fee_per_session) || 0;
      let tuitionFee = Number(body.tuition_fee) || 0;
      if (course && !isCustom && !tuitionFee) {
        tuitionFee = course.price;
        feePerSession = Math.round(course.price / Math.max(1, course.sessions_count));
      } else if (isCustom) {
        if (!feePerSession && course) {
          feePerSession = Math.round(course.price / Math.max(1, course.sessions_count));
        }
        tuitionFee = feePerSession * totalSessions;
      } else if (tuitionFee && !feePerSession) {
        feePerSession = Math.round(tuitionFee / totalSessions);
      }

      const discount = Math.max(0, Number(body.discount_amount) || 0);
      const finalFee = Math.max(0, tuitionFee - discount);
      const startDate = body.start_date || todayISO();
      const studyDays = body.study_days || '2,4';
      const branchId = body.branch_id ? Number(body.branch_id) : 1;

      const holidays = db
        .prepare('SELECT holiday_date FROM holidays WHERE branch_id IS NULL OR branch_id = ?')
        .all(branchId)
        .map((h) => h.holiday_date);
      const { expectedEndDate } = calculateCourseSchedule({
        startDate,
        studyDays,
        totalSessions,
        holidays,
        excusedCount: 0,
      });

      const courseName = body.course_name || (course ? course.name : `${body.subject || 'Piano'} (${totalSessions} buổi)`);
      const curriculumName = body.curriculum_name || '';

      const info = db
        .prepare(
          `INSERT INTO enrollments (
            student_id, course_id, teacher_id, branch_id, department, subject, class_format, level,
            curriculum_name, course_name, is_custom_sessions, total_sessions, remaining_sessions,
            fee_per_session, tuition_fee, discount_amount, final_fee, study_days, study_time, room,
            start_date, expected_end_date
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          studentId,
          course ? course.id : null,
          body.teacher_id ? Number(body.teacher_id) : null,
          branchId,
          body.department || (course ? course.department : 'Âm nhạc'),
          body.subject || (course ? course.subject : 'Piano'),
          body.class_format || (course ? course.class_format : 'Cá nhân'),
          body.level || (course ? course.level : ''),
          curriculumName,
          courseName,
          isCustom,
          totalSessions,
          totalSessions,
          feePerSession,
          tuitionFee,
          discount,
          finalFee,
          studyDays,
          body.study_time || '17:00-18:00',
          body.room || '',
          startDate,
          expectedEndDate
        );

      const enrollmentId = Number(info.lastInsertRowid);
      if (curriculumName) {
        db.prepare(
          'INSERT INTO curriculum_history (student_id, enrollment_id, curriculum_name, level, changed_date, note) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(studentId, enrollmentId, curriculumName, body.level || (course ? course.level : ''), startDate, 'Đăng ký khóa học');
      }

      // Optionally create tuition invoice automatically
      if (body.create_invoice !== false && finalFee > 0) {
        const invNo = nextCode('invoices', 'invoice_no', 'HP-2026-');
        db.prepare(
          `INSERT INTO invoices (invoice_no, student_id, enrollment_id, title, items_json, total_amount, paid_amount, due_date, status, note)
           VALUES (?, ?, ?, ?, ?, ?, 0, ?, 'Chưa thu', ?)`
        ).run(
          invNo,
          studentId,
          enrollmentId,
          `Học phí ${courseName}`,
          JSON.stringify([{ name: courseName, qty: 1, price: finalFee }]),
          finalFee,
          startDate,
          discount > 0 ? `Đã giảm học phí ${discount.toLocaleString('vi-VN')}đ` : ''
        );
      }

      return sendJson(res, 201, { id: enrollmentId, expected_end_date: expectedEndDate, final_fee: finalFee });
    }

    const enrollIdMatch = pathname.match(/^\/api\/enrollments\/(\d+)$/);
    if (enrollIdMatch) {
      const id = Number(enrollIdMatch[1]);
      if (method === 'PUT') {
        if (!requirePerm(user, res, 'canManageStudents')) return;
        const body = await readJsonBody(req);
        const existing = db.prepare('SELECT * FROM enrollments WHERE id = ?').get(id);
        if (!existing) return sendError(res, 404, 'Không tìm thấy khóa đăng ký');
        db.prepare(
          `UPDATE enrollments SET teacher_id = ?, branch_id = ?, study_days = ?, study_time = ?, room = ?,
           status = ?, level = ?, curriculum_name = ?, total_sessions = ?, start_date = ? WHERE id = ?`
        ).run(
          body.teacher_id !== undefined ? (body.teacher_id ? Number(body.teacher_id) : null) : existing.teacher_id,
          body.branch_id ? Number(body.branch_id) : existing.branch_id,
          body.study_days ?? existing.study_days,
          body.study_time ?? existing.study_time,
          body.room ?? existing.room,
          body.status ?? existing.status,
          body.level ?? existing.level,
          body.curriculum_name ?? existing.curriculum_name,
          body.total_sessions ? Number(body.total_sessions) : existing.total_sessions,
          body.start_date ?? existing.start_date,
          id
        );
        const updated = recalculateEnrollment(db, id);
        return sendJson(res, 200, { enrollment: updated });
      }
      if (method === 'DELETE') {
        if (!requirePerm(user, res, 'canManageStudents')) return;
        db.prepare('DELETE FROM enrollments WHERE id = ?').run(id);
        return sendJson(res, 200, { ok: true });
      }
    }

    // 9. Schedule & Attendance
    if (pathname === '/api/schedule' && method === 'GET') {
      const fromISO = urlObj.searchParams.get('from') || todayISO();
      const toISO = urlObj.searchParams.get('to') || fromISO;
      const teacherId = user.role === 'teacher' && user.teacher_id ? user.teacher_id : urlObj.searchParams.get('teacher_id');
      const branchId = urlObj.searchParams.get('branch_id');
      const department = urlObj.searchParams.get('department');
      const events = getScheduleEvents(fromISO, toISO, { teacherId, branchId, department });
      const holidays = db
        .prepare('SELECT * FROM holidays WHERE holiday_date BETWEEN ? AND ? ORDER BY holiday_date ASC')
        .all(fromISO, toISO);
      return sendJson(res, 200, { events, holidays });
    }

    if (pathname === '/api/attendance' && method === 'POST') {
      if (!requirePerm(user, res, 'canTakeAttendance')) return;
      const body = await readJsonBody(req);
      const enrollmentId = Number(body.enrollment_id);
      const sessionDate = String(body.session_date || todayISO()).slice(0, 10);
      const status = body.status || 'present';
      if (!['present', 'excused', 'absent', 'makeup'].includes(status)) {
        return sendError(res, 400, 'Trạng thái điểm danh không hợp lệ');
      }

      const enr = db.prepare('SELECT * FROM enrollments WHERE id = ?').get(enrollmentId);
      if (!enr) return sendError(res, 404, 'Không tìm thấy khóa học của học viên');
      if (user.role === 'teacher' && user.teacher_id && enr.teacher_id !== user.teacher_id) {
        return sendError(res, 403, 'Giáo viên chỉ điểm danh lớp mình phụ trách');
      }

      db.prepare(
        `INSERT INTO attendance (enrollment_id, student_id, teacher_id, session_date, study_time, status, note, recorded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(enrollment_id, session_date) DO UPDATE SET
           status = excluded.status,
           note = excluded.note,
           study_time = excluded.study_time,
           recorded_by = excluded.recorded_by`
      ).run(enrollmentId, enr.student_id, enr.teacher_id, sessionDate, body.study_time || enr.study_time, status, body.note || '', user.id);

      const updated = recalculateEnrollment(db, enrollmentId);
      return sendJson(res, 200, { enrollment: updated });
    }

    // 10. Progress Notes (Giáo viên nhận xét)
    if (pathname === '/api/progress-notes' && method === 'POST') {
      if (!requirePerm(user, res, 'canTakeAttendance')) return;
      const body = await readJsonBody(req);
      const studentId = Number(body.student_id);
      const comment = String(body.comment || '').trim();
      if (!studentId || !comment) return sendError(res, 400, 'Vui lòng nhập nội dung nhận xét');

      const info = db
        .prepare(
          `INSERT INTO progress_notes (student_id, enrollment_id, teacher_id, note_date, note_type, skill_scores, comment)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          studentId,
          body.enrollment_id ? Number(body.enrollment_id) : null,
          body.teacher_id ? Number(body.teacher_id) : user.teacher_id || null,
          body.note_date || todayISO(),
          body.note_type || 'Định kỳ',
          JSON.stringify(body.skill_scores || {}),
          comment
        );
      return sendJson(res, 201, { id: info.lastInsertRowid });
    }

    // 11. Teachers, Payroll & QR Check-in
    if (pathname === '/api/teachers' && method === 'GET') {
      const month = urlObj.searchParams.get('month') || todayISO().slice(0, 7);
      const teachers = db
        .prepare(
          `SELECT t.*, b.name as branch_name,
                  (SELECT COUNT(*) FROM enrollments e WHERE e.teacher_id = t.id AND e.status = 'Đang học') as active_students
           FROM teachers t
           LEFT JOIN branches b ON b.id = t.branch_id
           ORDER BY t.short_name ASC`
        )
        .all();

      const checkins = db
        .prepare(
          `SELECT c.*, t.short_name as teacher_name, b.name as branch_name
           FROM teacher_checkins c
           JOIN teachers t ON t.id = c.teacher_id
           LEFT JOIN branches b ON b.id = c.branch_id
           WHERE c.checkin_date LIKE ?
           ORDER BY c.checkin_date DESC, c.checkin_time DESC`
        )
        .all(`${month}%`);

      const sessionsByTeacher = new Map();
      for (const c of checkins) {
        sessionsByTeacher.set(c.teacher_id, (sessionsByTeacher.get(c.teacher_id) || 0) + (c.sessions_taught || 0));
      }

      const enriched = teachers.map((t) => {
        const sessionsMonth = sessionsByTeacher.get(t.id) || 0;
        const estimatedPay = t.pay_type === 'base_salary' ? t.rate_amount : sessionsMonth * t.rate_amount;
        return { ...t, sessions_month: sessionsMonth, estimated_pay: estimatedPay };
      });

      return sendJson(res, 200, { teachers: enriched, checkins, month });
    }

    if (pathname === '/api/teachers' && method === 'POST') {
      if (!requirePerm(user, res, 'canManageTeachers')) return;
      const body = await readJsonBody(req);
      const fullName = String(body.full_name || '').trim();
      if (!fullName) return sendError(res, 400, 'Vui lòng nhập họ tên giáo viên');
      const info = db
        .prepare(
          `INSERT INTO teachers (full_name, short_name, department, subjects, phone, email, work_days, periods_note, pay_type, rate_amount, work_history, branch_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          fullName,
          body.short_name || fullName,
          body.department || 'Âm nhạc',
          body.subjects || '',
          body.phone || '',
          body.email || '',
          body.work_days || '',
          body.periods_note || '',
          body.pay_type || 'per_session',
          Number(body.rate_amount) || 80000,
          body.work_history || '',
          body.branch_id ? Number(body.branch_id) : 1
        );
      return sendJson(res, 201, { id: info.lastInsertRowid });
    }

    const teacherIdMatch = pathname.match(/^\/api\/teachers\/(\d+)$/);
    if (teacherIdMatch) {
      const id = Number(teacherIdMatch[1]);
      if (method === 'PUT') {
        if (!requirePerm(user, res, 'canManageTeachers')) return;
        const body = await readJsonBody(req);
        const ex = db.prepare('SELECT * FROM teachers WHERE id = ?').get(id);
        if (!ex) return sendError(res, 404, 'Không tìm thấy giáo viên');
        db.prepare(
          `UPDATE teachers SET full_name=?, short_name=?, department=?, subjects=?, phone=?, email=?,
           work_days=?, periods_note=?, pay_type=?, rate_amount=?, work_history=?, branch_id=?, active=? WHERE id=?`
        ).run(
          body.full_name ?? ex.full_name,
          body.short_name ?? ex.short_name,
          body.department ?? ex.department,
          body.subjects ?? ex.subjects,
          body.phone ?? ex.phone,
          body.email ?? ex.email,
          body.work_days ?? ex.work_days,
          body.periods_note ?? ex.periods_note,
          body.pay_type ?? ex.pay_type,
          Number(body.rate_amount ?? ex.rate_amount),
          body.work_history ?? ex.work_history,
          body.branch_id ? Number(body.branch_id) : ex.branch_id,
          body.active !== undefined ? (body.active ? 1 : 0) : ex.active,
          id
        );
        return sendJson(res, 200, { ok: true });
      }
      if (method === 'DELETE') {
        if (!requirePerm(user, res, 'canManageTeachers')) return;
        db.prepare('DELETE FROM teachers WHERE id = ?').run(id);
        return sendJson(res, 200, { ok: true });
      }
    }

    if (pathname === '/api/qr-checkin/code' && method === 'GET') {
      const branchId = Number(urlObj.searchParams.get('branch_id')) || 1;
      const branch = db.prepare('SELECT * FROM branches WHERE id = ?').get(branchId) || db.prepare('SELECT * FROM branches LIMIT 1').get();
      const host = req.headers.host || 'localhost:3000';
      const proto = req.headers['x-forwarded-proto'] || 'http';
      const checkinUrl = `${proto}://${host}/?checkin=${encodeURIComponent(branch.qr_secret)}`;
      const svg = generateQrSvg(checkinUrl, { sizePx: 240, margin: 2 });
      return sendJson(res, 200, { branch, checkinUrl, svg });
    }

    // 12. Finance: Invoices, Payments, Curriculums, Expenses, Reports
    if (pathname === '/api/invoices' && method === 'GET') {
      if (!requirePerm(user, res, 'canManageFinance')) return;
      const status = urlObj.searchParams.get('status') || '';
      let sql = `
        SELECT i.*, (i.total_amount - i.paid_amount) as balance,
               s.full_name as student_name, s.short_name as student_short_name, s.code as student_code,
               s.parent_name, s.parent_phone, s.portal_token,
               e.department, e.subject, e.expected_end_date, e.remaining_sessions
        FROM invoices i
        JOIN students s ON s.id = i.student_id
        LEFT JOIN enrollments e ON e.id = i.enrollment_id
      `;
      const params = [];
      if (status) {
        sql += ' WHERE i.status = ?';
        params.push(status);
      }
      sql += ' ORDER BY i.id DESC';
      const invoices = db.prepare(sql).all(...params);
      const payments = db
        .prepare(
          `SELECT p.*, i.invoice_no, s.full_name as student_name
           FROM payments p
           JOIN invoices i ON i.id = p.invoice_id
           JOIN students s ON s.id = i.student_id
           ORDER BY p.id DESC LIMIT 50`
        )
        .all();
      return sendJson(res, 200, { invoices, payments });
    }

    if (pathname === '/api/invoices' && method === 'POST') {
      if (!requirePerm(user, res, 'canManageFinance')) return;
      const body = await readJsonBody(req);
      const studentId = Number(body.student_id);
      if (!studentId || !body.title) return sendError(res, 400, 'Vui lòng chọn học viên và nhập nội dung hóa đơn');
      const items = Array.isArray(body.items) ? body.items : [{ name: body.title, qty: 1, price: Number(body.total_amount) || 0 }];
      const totalAmount = items.reduce((sum, it) => sum + Number(it.qty || 1) * Number(it.price || 0), 0);
      const invNo = nextCode('invoices', 'invoice_no', 'HP-2026-');
      const info = db
        .prepare(
          `INSERT INTO invoices (invoice_no, student_id, enrollment_id, title, items_json, total_amount, paid_amount, due_date, status, note)
           VALUES (?, ?, ?, ?, ?, ?, 0, ?, 'Chưa thu', ?)`
        )
        .run(
          invNo,
          studentId,
          body.enrollment_id ? Number(body.enrollment_id) : null,
          body.title,
          JSON.stringify(items),
          totalAmount,
          body.due_date || todayISO(),
          body.note || ''
        );
      return sendJson(res, 201, { id: info.lastInsertRowid, invoice_no: invNo, total_amount: totalAmount });
    }

    const invPayMatch = pathname.match(/^\/api\/invoices\/(\d+)\/payments$/);
    if (invPayMatch && method === 'POST') {
      if (!requirePerm(user, res, 'canManageFinance')) return;
      const invoiceId = Number(invPayMatch[1]);
      const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(invoiceId);
      if (!inv) return sendError(res, 404, 'Không tìm thấy hóa đơn');
      const body = await readJsonBody(req);
      const amount = Number(body.amount);
      if (!amount || amount <= 0) return sendError(res, 400, 'Số tiền thanh toán phải lớn hơn 0');

      const receiptNo = nextCode('payments', 'receipt_no', 'BL-2026-');
      const paidDate = body.paid_date || todayISO();
      db.prepare(
        'INSERT INTO payments (invoice_id, receipt_no, amount, method, paid_date, note, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(invoiceId, receiptNo, amount, body.method || 'Chuyển khoản', paidDate, body.note || '', user.id);

      const newPaid = inv.paid_amount + amount;
      const newStatus = newPaid >= inv.total_amount ? 'Đã thanh toán' : 'Thu một phần';
      db.prepare('UPDATE invoices SET paid_amount = ?, status = ? WHERE id = ?').run(newPaid, newStatus, invoiceId);

      return sendJson(res, 201, { receipt_no: receiptNo, paid_amount: newPaid, status: newStatus });
    }

    const invReceiptMatch = pathname.match(/^\/api\/invoices\/(\d+)\/receipt$/);
    if (invReceiptMatch && method === 'GET') {
      if (!requirePerm(user, res, 'canManageFinance')) return;
      const invoiceId = Number(invReceiptMatch[1]);
      const invoice = db
        .prepare(
          `SELECT i.*, s.full_name as student_name, s.code as student_code, s.parent_name, s.parent_phone,
                  s.portal_token, b.name as branch_name, b.address as branch_address, b.phone as branch_phone
           FROM invoices i
           JOIN students s ON s.id = i.student_id
           LEFT JOIN branches b ON b.id = s.branch_id
           WHERE i.id = ?`
        )
        .get(invoiceId);
      if (!invoice) return sendError(res, 404, 'Không tìm thấy hóa đơn');
      const payments = db.prepare('SELECT * FROM payments WHERE invoice_id = ? ORDER BY id DESC').all(invoiceId);
      return sendJson(res, 200, { invoice, payments });
    }

    // Curriculums inventory
    if (pathname === '/api/curriculums' && method === 'GET') {
      const items = db.prepare('SELECT * FROM curriculums ORDER BY department, name').all();
      return sendJson(res, 200, { curriculums: items });
    }

    if (pathname === '/api/curriculums' && method === 'POST') {
      if (!requirePerm(user, res, 'canManageFinance')) return;
      const body = await readJsonBody(req);
      if (!body.name) return sendError(res, 400, 'Vui lòng nhập tên giáo trình');
      const qtyIn = Math.max(0, Number(body.qty_in) || 0);
      const qtySold = Math.max(0, Number(body.qty_sold) || 0);
      const stock = body.stock !== undefined ? Number(body.stock) : Math.max(0, qtyIn - qtySold);
      const info = db
        .prepare(
          `INSERT INTO curriculums (name, department, import_date, cost_price, sell_price, qty_in, qty_sold, stock, min_stock, branch_name)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          body.name.trim(),
          body.department || 'Âm nhạc',
          body.import_date || todayISO(),
          Number(body.cost_price) || 0,
          Number(body.sell_price) || 0,
          qtyIn,
          qtySold,
          stock,
          Number(body.min_stock) || 5,
          body.branch_name || 'Happy Music 1'
        );
      return sendJson(res, 201, { id: info.lastInsertRowid });
    }

    const currSellMatch = pathname.match(/^\/api\/curriculums\/(\d+)\/sell$/);
    if (currSellMatch && method === 'POST') {
      if (!requirePerm(user, res, 'canManageFinance')) return;
      const id = Number(currSellMatch[1]);
      const curr = db.prepare('SELECT * FROM curriculums WHERE id = ?').get(id);
      if (!curr) return sendError(res, 404, 'Không tìm thấy giáo trình');
      const body = await readJsonBody(req);
      const qty = Math.max(1, Number(body.qty) || 1);
      if (curr.stock < qty) return sendError(res, 400, `Tồn kho chỉ còn ${curr.stock} cuốn`);

      db.prepare('UPDATE curriculums SET qty_sold = qty_sold + ?, stock = stock - ? WHERE id = ?').run(qty, qty, id);
      if (body.student_id) {
        const studentId = Number(body.student_id);
        const invNo = nextCode('invoices', 'invoice_no', 'GT-2026-');
        const total = curr.sell_price * qty;
        const paidNow = body.paid_now ? total : 0;
        const status = paidNow >= total ? 'Đã thanh toán' : 'Chưa thu';
        const invInfo = db
          .prepare(
            `INSERT INTO invoices (invoice_no, student_id, title, items_json, total_amount, paid_amount, due_date, status, note)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(invNo, studentId, `Giáo trình: ${curr.name}`, JSON.stringify([{ name: curr.name, qty, price: curr.sell_price }]), total, paidNow, todayISO(), status, 'Xuất bán giáo trình');
        if (paidNow > 0) {
          const receiptNo = nextCode('payments', 'receipt_no', 'BL-2026-');
          db.prepare('INSERT INTO payments (invoice_id, receipt_no, amount, method, paid_date, note, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
            invInfo.lastInsertRowid,
            receiptNo,
            paidNow,
            body.method || 'Tiền mặt',
            todayISO(),
            `Mua giáo trình ${curr.name}`,
            user.id
          );
        }
      }
      return sendJson(res, 200, { ok: true, remaining_stock: curr.stock - qty });
    }

    const currRestockMatch = pathname.match(/^\/api\/curriculums\/(\d+)\/restock$/);
    if (currRestockMatch && method === 'POST') {
      if (!requirePerm(user, res, 'canManageFinance')) return;
      const id = Number(currRestockMatch[1]);
      const body = await readJsonBody(req);
      const qty = Math.max(1, Number(body.qty) || 1);
      db.prepare('UPDATE curriculums SET qty_in = qty_in + ?, stock = stock + ?, import_date = ? WHERE id = ?').run(qty, qty, todayISO(), id);
      return sendJson(res, 200, { ok: true });
    }

    // Expenses & Financial Report
    if (pathname === '/api/finance/report' && method === 'GET') {
      if (!requirePerm(user, res, 'canViewFinanceProfit')) return;
      const month = urlObj.searchParams.get('month') || todayISO().slice(0, 7);

      const payments = db
        .prepare(
          `SELECT p.*, i.title, i.invoice_no, COALESCE(e.department, 'Giáo trình / Khác') as department
           FROM payments p
           JOIN invoices i ON i.id = p.invoice_id
           LEFT JOIN enrollments e ON e.id = i.enrollment_id
           WHERE p.paid_date LIKE ?
           ORDER BY p.paid_date DESC`
        )
        .all(`${month}%`);

      const totalRevenue = payments.reduce((s, p) => s + p.amount, 0);
      const musicRevenue = payments.filter((p) => p.department === 'Âm nhạc').reduce((s, p) => s + p.amount, 0);
      const englishRevenue = payments.filter((p) => p.department === 'Tiếng Anh').reduce((s, p) => s + p.amount, 0);
      const otherRevenue = totalRevenue - musicRevenue - englishRevenue;

      const expenses = db.prepare('SELECT * FROM expenses WHERE expense_date LIKE ? ORDER BY expense_date DESC').all(`${month}%`);
      const manualExpenseTotal = expenses.reduce((s, e) => s + e.amount, 0);

      // Estimated teacher payroll from checkins in month
      const payrollRows = db
        .prepare(
          `SELECT t.id, t.short_name, t.department, t.pay_type, t.rate_amount,
                  COALESCE(SUM(c.sessions_taught), 0) as sessions
           FROM teachers t
           LEFT JOIN teacher_checkins c ON c.teacher_id = t.id AND c.checkin_date LIKE ?
           WHERE t.active = 1
           GROUP BY t.id`
        )
        .all(`${month}%`)
        .map((t) => ({
          ...t,
          payroll_amount: t.pay_type === 'base_salary' ? t.rate_amount : t.sessions * t.rate_amount,
        }));

      const teacherPayrollTotal = payrollRows.reduce((s, t) => s + t.payroll_amount, 0);
      const totalExpense = manualExpenseTotal + teacherPayrollTotal;
      const netProfit = totalRevenue - totalExpense;

      return sendJson(res, 200, {
        month,
        totalRevenue,
        musicRevenue,
        englishRevenue,
        otherRevenue,
        manualExpenseTotal,
        teacherPayrollTotal,
        totalExpense,
        netProfit,
        expenses,
        payrollRows,
      });
    }

    if (pathname === '/api/expenses' && method === 'POST') {
      if (!requirePerm(user, res, 'canViewFinanceProfit')) return;
      const body = await readJsonBody(req);
      if (!body.title || !body.amount) return sendError(res, 400, 'Vui lòng nhập nội dung và số tiền chi');
      const info = db
        .prepare('INSERT INTO expenses (expense_date, category, department, title, amount, branch_id, note) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(
          body.expense_date || todayISO(),
          body.category || 'Khác',
          body.department || 'Chung',
          body.title,
          Number(body.amount),
          body.branch_id ? Number(body.branch_id) : null,
          body.note || ''
        );
      return sendJson(res, 201, { id: info.lastInsertRowid });
    }

    const expIdMatch = pathname.match(/^\/api\/expenses\/(\d+)$/);
    if (expIdMatch && method === 'DELETE') {
      if (!requirePerm(user, res, 'canViewFinanceProfit')) return;
      db.prepare('DELETE FROM expenses WHERE id = ?').run(Number(expIdMatch[1]));
      return sendJson(res, 200, { ok: true });
    }

    // 13. Holidays (Ngày lễ nghỉ)
    if (pathname === '/api/holidays' && method === 'GET') {
      const holidays = db
        .prepare('SELECT h.*, b.name as branch_name FROM holidays h LEFT JOIN branches b ON b.id = h.branch_id ORDER BY h.holiday_date ASC')
        .all();
      return sendJson(res, 200, { holidays });
    }

    if (pathname === '/api/holidays' && method === 'POST') {
      if (!requirePerm(user, res, 'canManageCourses')) return;
      const body = await readJsonBody(req);
      const startDate = String(body.start_date || body.holiday_date || '').trim().slice(0, 10);
      const endDate = String(body.end_date || startDate).trim().slice(0, 10);
      const name = String(body.name || '').trim();
      if (!startDate || !name) return sendError(res, 400, 'Vui lòng chọn ngày bắt đầu nghỉ và nhập tên dịp lễ');
      let dates;
      try {
        dates = expandHolidayDateRange(startDate, endDate);
      } catch (rangeErr) {
        return sendError(res, 400, rangeErr.message);
      }
      const branchId = body.branch_id ? Number(body.branch_id) : null;
      const stmt = db.prepare('INSERT OR REPLACE INTO holidays (holiday_date, name, branch_id) VALUES (?, ?, ?)');
      for (const d of dates) {
        stmt.run(d, name, branchId);
      }
      recalculateAllActiveEnrollments(db);
      return sendJson(res, 201, { ok: true, count: dates.length, start_date: startDate, end_date: endDate, dates });
    }

    if (pathname === '/api/holidays' && method === 'DELETE') {
      if (!requirePerm(user, res, 'canManageCourses')) return;
      const body = await readJsonBody(req);
      const queryIds = urlObj.searchParams.get('ids');
      const rawIds = queryIds ? queryIds.split(',') : Array.isArray(body?.ids) ? body.ids : [];
      const ids = Array.from(new Set(rawIds.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0)));
      if (!ids.length) return sendError(res, 400, 'Danh sách ID ngày lễ không hợp lệ');
      const placeholders = ids.map(() => '?').join(', ');
      db.prepare(`DELETE FROM holidays WHERE id IN (${placeholders})`).run(...ids);
      recalculateAllActiveEnrollments(db);
      return sendJson(res, 200, { ok: true, deleted: ids.length });
    }

    const holIdMatch = pathname.match(/^\/api\/holidays\/(\d+)$/);
    if (holIdMatch && method === 'DELETE') {
      if (!requirePerm(user, res, 'canManageCourses')) return;
      db.prepare('DELETE FROM holidays WHERE id = ?').run(Number(holIdMatch[1]));
      recalculateAllActiveEnrollments(db);
      return sendJson(res, 200, { ok: true });
    }

    // 14. Users & Permissions (Admin only)
    if (pathname === '/api/users' && method === 'GET') {
      if (!requirePerm(user, res, 'canManageUsers')) return;
      const users = db
        .prepare('SELECT id, username, full_name, role, teacher_id, active, created_at FROM users ORDER BY id ASC')
        .all();
      return sendJson(res, 200, { users });
    }

    if (pathname === '/api/users' && method === 'POST') {
      if (!requirePerm(user, res, 'canManageUsers')) return;
      const body = await readJsonBody(req);
      if (!body.username || !body.password || !body.full_name) {
        return sendError(res, 400, 'Vui lòng nhập đầy đủ tên đăng nhập, mật khẩu và họ tên');
      }
      const info = db
        .prepare('INSERT INTO users (username, password_hash, full_name, role, teacher_id) VALUES (?, ?, ?, ?, ?)')
        .run(
          body.username.trim(),
          hashPassword(body.password),
          body.full_name.trim(),
          body.role || 'staff',
          body.teacher_id ? Number(body.teacher_id) : null
        );
      return sendJson(res, 201, { id: info.lastInsertRowid });
    }

    const userIdMatch = pathname.match(/^\/api\/users\/(\d+)$/);
    if (userIdMatch) {
      if (!requirePerm(user, res, 'canManageUsers')) return;
      const id = Number(userIdMatch[1]);
      if (method === 'PUT') {
        const body = await readJsonBody(req);
        const ex = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
        if (!ex) return sendError(res, 404, 'Không tìm thấy tài khoản');
        const pwHash = body.password ? hashPassword(body.password) : ex.password_hash;
        db.prepare('UPDATE users SET full_name = ?, role = ?, teacher_id = ?, active = ?, password_hash = ? WHERE id = ?').run(
          body.full_name ?? ex.full_name,
          body.role ?? ex.role,
          body.teacher_id !== undefined ? (body.teacher_id ? Number(body.teacher_id) : null) : ex.teacher_id,
          body.active !== undefined ? (body.active ? 1 : 0) : ex.active,
          pwHash,
          id
        );
        return sendJson(res, 200, { ok: true });
      }
      if (method === 'DELETE') {
        if (id === user.id) return sendError(res, 400, 'Không thể xóa tài khoản đang đăng nhập');
        db.prepare('DELETE FROM users WHERE id = ?').run(id);
        return sendJson(res, 200, { ok: true });
      }
    }

    // 15. CSV Export (UTF-8 BOM for Excel)
    const exportMatch = pathname.match(/^\/api\/export\/([a-z]+)$/);
    if (exportMatch && method === 'GET') {
      if (!requirePerm(user, res, 'canExport')) return;
      const type = exportMatch[1];
      let csv = '';
      let filename = `${type}.csv`;

      if (type === 'students') {
        const rows = db
          .prepare(
            `SELECT s.code, s.full_name, s.short_name, s.dob, s.gender, s.parent_name, s.parent_phone,
                    b.name as branch_name, e.department, e.subject, e.course_name, e.level, e.curriculum_name,
                    t.short_name as teacher_name, e.study_days, e.study_time, e.start_date, e.expected_end_date,
                    e.used_sessions, e.remaining_sessions, e.final_fee, e.status as enroll_status
             FROM students s
             LEFT JOIN branches b ON b.id = s.branch_id
             LEFT JOIN enrollments e ON e.student_id = s.id
             LEFT JOIN teachers t ON t.id = e.teacher_id
             ORDER BY s.code ASC`
          )
          .all();
        csv = buildCsv(
          [
            'Mã HV', 'Họ và tên', 'Tên gọi', 'Ngày sinh', 'Giới tính', 'Phụ huynh', 'SĐT', 'Cơ sở',
            'Phân môn', 'Bộ môn', 'Khóa học', 'Trình độ', 'Giáo trình', 'Giáo viên', 'Ngày học', 'Giờ học',
            'Ngày bắt đầu', 'Dự kiến kết thúc', 'Đã học', 'Còn lại', 'Học phí', 'Trạng thái',
          ],
          rows.map((r) => [
            r.code, r.full_name, r.short_name, r.dob, r.gender, r.parent_name, r.parent_phone, r.branch_name,
            r.department, r.subject, r.course_name, r.level, r.curriculum_name, r.teacher_name, r.study_days, r.study_time,
            r.start_date, r.expected_end_date, r.used_sessions, r.remaining_sessions, r.final_fee, r.enroll_status,
          ])
        );
        filename = `danh-sach-hoc-vien-${todayISO()}.csv`;
      } else if (type === 'invoices') {
        const rows = db
          .prepare(
            `SELECT i.invoice_no, s.code, s.full_name, s.parent_name, s.parent_phone, i.title,
                    i.total_amount, i.paid_amount, (i.total_amount - i.paid_amount) as balance, i.due_date, i.status
             FROM invoices i JOIN students s ON s.id = i.student_id ORDER BY i.id DESC`
          )
          .all();
        csv = buildCsv(
          ['Số hóa đơn', 'Mã HV', 'Học viên', 'Phụ huynh', 'SĐT', 'Nội dung', 'Tổng tiền', 'Đã thu', 'Còn nợ', 'Hạn thu', 'Trạng thái'],
          rows.map((r) => [
            r.invoice_no, r.code, r.full_name, r.parent_name, r.parent_phone, r.title,
            r.total_amount, r.paid_amount, r.balance, r.due_date, r.status,
          ])
        );
        filename = `hoc-phi-cong-no-${todayISO()}.csv`;
      } else if (type === 'curriculums') {
        const rows = db.prepare('SELECT * FROM curriculums ORDER BY department, name').all();
        csv = buildCsv(
          ['Tên giáo trình', 'Phân môn', 'Ngày nhập', 'Giá nhập', 'Giá bán', 'SL nhập', 'SL đã bán', 'Tồn kho', 'Cơ sở'],
          rows.map((r) => [r.name, r.department, r.import_date, r.cost_price, r.sell_price, r.qty_in, r.qty_sold, r.stock, r.branch_name])
        );
        filename = `ton-kho-giao-trinh-${todayISO()}.csv`;
      } else if (type === 'attendance') {
        const rows = db
          .prepare(
            `SELECT a.session_date, a.study_time, s.code, s.full_name, e.department, e.subject, e.course_name,
                    t.short_name as teacher_name, a.status, a.note
             FROM attendance a
             JOIN students s ON s.id = a.student_id
             JOIN enrollments e ON e.id = a.enrollment_id
             LEFT JOIN teachers t ON t.id = a.teacher_id
             ORDER BY a.session_date DESC`
          )
          .all();
        csv = buildCsv(
          ['Ngày học', 'Giờ học', 'Mã HV', 'Học viên', 'Phân môn', 'Bộ môn', 'Khóa học', 'Giáo viên', 'Trạng thái', 'Ghi chú'],
          rows.map((r) => [r.session_date, r.study_time, r.code, r.full_name, r.department, r.subject, r.course_name, r.teacher_name, r.status, r.note])
        );
        filename = `diem-danh-${todayISO()}.csv`;
      } else {
        return sendError(res, 404, 'Loại file xuất không hỗ trợ');
      }

      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
      });
      return res.end(csv);
    }

    return sendError(res, 404, 'API endpoint không tồn tại');
  }

  function serveStatic(req, res, urlObj) {
    let reqPath = decodeURIComponent(urlObj.pathname);
    if (reqPath === '/') reqPath = '/index.html';
    const safePath = path.normalize(reqPath).replace(/^(\.\.(\/|\\|$))+/, '');
    let filePath = path.join(PUBLIC_DIR, safePath);

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(PUBLIC_DIR, 'index.html');
    }

    const ext = path.extname(filePath).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    const content = fs.readFileSync(filePath);
    res.writeHead(200, { 'Content-Type': mime });
    res.end(content);
  }

  const server = http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      if (urlObj.pathname.startsWith('/api/')) {
        await handleApi(req, res, urlObj);
      } else {
        serveStatic(req, res, urlObj);
      }
    } catch (err) {
      console.error('Server error:', err);
      if (!res.headersSent) {
        sendError(res, 500, err.message || 'Lỗi máy chủ nội bộ');
      }
    }
  });

  server.db = db;
  return server;
}

function getLanUrls(port) {
  const urls = [];
  const ifaces = os.networkInterfaces();
  for (const list of Object.values(ifaces)) {
    for (const iface of list || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        urls.push(`http://${iface.address}:${port}`);
      }
    }
  }
  return urls;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const PORT = Number(process.env.PORT) || 3000;
  const server = createAppServer();
  server.listen(PORT, '0.0.0.0', () => {
    console.log('======================================================');
    console.log('  HAPPY DAYS - QUAN LY TRUNG TAM AM NHAC & TIENG ANH');
    console.log('======================================================');
    console.log(`  May tinh (Local) : http://localhost:${PORT}`);
    for (const url of getLanUrls(PORT)) {
      console.log(`  Dien thoai (WiFi): ${url}`);
    }
    console.log('  Tai khoan mac dinh: admin / admin123');
    console.log('======================================================');
  });
}
