import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as XLSX from 'xlsx';
import {
  calculateCourseSchedule,
  expandHolidayDateRange,
  findScheduleConflicts,
  groupHolidayRanges,
  nextStudyDateAfter,
  parseStudyDays,
} from '../lib/schedule.mjs';
import { generateQrSvg } from '../lib/qr.mjs';
import { buildVietQrPayload } from '../lib/vietqr.mjs';
import { createSessionToken, hashPassword, resolveEffectivePermissions, ROLE_PERMISSIONS, verifyPassword, verifySessionToken } from '../lib/auth.mjs';
import { calculateDistanceMeters, evaluateCheckinGps } from '../lib/geo.mjs';
import { initDatabase, recalculateEnrollment } from '../lib/db.mjs';
import { convertPlaceholdersToPg, wrapSqliteDb } from '../lib/db-adapter.mjs';
import { recalculateAllActiveEnrollments as recalculateAllActiveEnrollmentsAsync } from '../lib/db-recalc.mjs';
import { execFileSync } from 'node:child_process';
import {
  buildExcelWorkbookBuffer,
  buildFilteredStudentsExcelBuffer,
  buildPayrollWorkbookBuffer,
  buildTemplateWorkbookBuffer,
  closeDb,
  computeTeacherPayroll,
  enrichCheckinsWithShiftStatus,
  ensurePianoCatalogSynced,
  ensureResolvedPianoCourse,
  getEffectiveDept,
  getEnrichedStudentsForUser,
  getParentPortalData,
  getTeacherScopeId,
  importStudentsFromExcelBuffer,
  logStudentHistory,
  nextCode,
  syncEnrollmentInvoice,
  teacherOwnsEnrollment,
  teacherTeachesStudent,
} from '../src/lib/center-service.mjs';
import { OFFICIAL_PIANO_COURSES, resolvePianoCourse } from '../lib/piano-curriculum.mjs';
import { buildActiveGroupClasses, previewMidGroupJoinPlan } from '../lib/group-classes.mjs';
import { buildFirstPackageRenewalMessage, formatHolidayRangeVN, groupHolidayRanges as groupHolidayRangesClient } from '../src/lib/format.mjs';
import { applyStudentFiltersAndSort, extractStudentFilterOptions } from '../src/lib/student-view.mjs';
import {
  filterActiveIntakes,
  filterPublicCourses,
  filterPublicTeachers,
  formatTuitionDisplay,
  isValidVNPhone,
  validateTrialLeadInput,
} from '../lib/validation.mjs';
import { createTrialLead } from '../lib/lead-adapter.mjs';

test('Schedule calculation skips holidays, shifts for excused absences, and detects conflicts', () => {
  assert.deepEqual(parseStudyDays('2,4'), [1, 3]);
  assert.deepEqual(parseStudyDays('7CN'), [0, 6]);

  const base = calculateCourseSchedule({
    startDate: '2026-11-02',
    studyDays: '2,4',
    totalSessions: 4,
    holidays: [],
    excusedCount: 0,
  });
  assert.deepEqual(base.sessionDates, ['2026-11-02', '2026-11-04', '2026-11-09', '2026-11-11']);

  const withHolidayAndExcused = calculateCourseSchedule({
    startDate: '2026-11-02',
    studyDays: '2,4',
    totalSessions: 4,
    holidays: ['2026-11-04'],
    excusedCount: 1,
  });
  assert.equal(withHolidayAndExcused.sessionDates.length, 5);
  assert.equal(withHolidayAndExcused.expectedEndDate, '2026-11-18');

  const conflicts = findScheduleConflicts(
    [
      {
        id: 10,
        status: 'Đang học',
        student_name: 'Tâm An',
        course_name: 'Piano 2HV',
        class_format: '2HV',
        study_days: '2,4',
        study_time: '17:00-17:45',
        teacher_id: 2,
        room: 'Phòng Piano 1',
      },
    ],
    {
      study_days: '4,6',
      study_time: '17:30-18:15',
      teacher_id: 2,
      room: 'Phòng Piano 1',
    }
  );
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].sameTeacher, true);
  assert.equal(conflicts[0].sameRoom, true);
});

test('Auth hashing & token verification', () => {
  const hash = hashPassword('secret123');
  assert.equal(verifyPassword('secret123', hash), true);
  assert.equal(verifyPassword('wrong', hash), false);

  const token = createSessionToken({ id: 1, username: 'admin', role: 'admin', full_name: 'Admin' });
  const payload = verifySessionToken(token);
  assert.equal(payload.username, 'admin');
  assert.equal(verifySessionToken(token + 'tamper'), null);
});

test('VietQR EMVCo payload & QR SVG generation', () => {
  const payload = buildVietQrPayload({
    bankCode: 'MB',
    accountNo: '0909759026',
    amount: 1800000,
    description: 'HV004 HP-2026-003',
  });
  assert.ok(payload.startsWith('000201'));
  assert.ok(payload.includes('970422'));
  assert.ok(payload.includes('1800000'));
  assert.equal(payload.slice(-8, -4), '6304');

  const svg = generateQrSvg(payload, { sizePx: 180 });
  assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(svg.endsWith('</svg>'));
});

test('Database schema initializes homework, settings, and Excel export works', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hd-next-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const db = initDatabase(dbPath);
  try {
    const hwCount = db.prepare('SELECT COUNT(*) as c FROM homework').get().c;
    assert.ok(hwCount >= 2);
    const bank = db.prepare("SELECT value FROM settings WHERE key = 'bank_code'").get();
    assert.equal(bank.value, 'MB');

    const students = db.prepare('SELECT code, full_name FROM students').all();
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(students), 'HV');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    assert.ok(buf.length > 100);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Python openpyxl generates styled template & export, and smart importer parses DSHV Happy Days.xlsx', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hd-xlsx-test-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const db = initDatabase(dbPath);
  db.close();

  const tplPath = path.join(tmpDir, 'template.xlsx');
  const expPath = path.join(tmpDir, 'export.xlsx');
  try {
    execFileSync('python', ['scripts/excel_tools.py', 'template', tplPath, dbPath]);
    execFileSync('python', ['scripts/excel_tools.py', 'export', expPath, dbPath]);

    assert.ok(fs.existsSync(tplPath));
    assert.ok(fs.existsSync(expPath));

    const tplWb = XLSX.read(fs.readFileSync(tplPath), { type: 'buffer' });
    assert.deepEqual(tplWb.SheetNames, ['DS HỌC VIÊN', 'KHÓA HỌC', 'GIÁO VIÊN', 'GIÁO TRÌNH', 'NGÀY LỄ NGHỈ']);

    const expWb = XLSX.read(fs.readFileSync(expPath), { type: 'buffer' });
    assert.ok(expWb.SheetNames.includes('TỔNG QUAN'));
    assert.ok(expWb.SheetNames.includes('HỌC PHÍ & CÔNG NỢ'));

    // Verify smart importer handles original DSHV Happy Days.xlsx cleanly
    if (fs.existsSync('DSHV Happy Days.xlsx')) {
      process.env.CENTER_DB_PATH = dbPath;
      const sampleBuf = fs.readFileSync('DSHV Happy Days.xlsx');
      const res = await importStudentsFromExcelBuffer(sampleBuf);
      // Lê Thụy Tâm An is already seeded, dropdown reference rows 6..16 must be skipped cleanly
      assert.equal(res.sheetName, 'DS HỌC VIÊN Full');
      assert.ok(res.skipped >= 1);
      // Normalized dedup should prevent 0-price duplicate course and spaced textbook duplicates
      assert.equal(res.importedCourses, 0);
      assert.equal(res.importedCurriculums, 0);
    }
  } finally {
    closeDb();
    delete process.env.CENTER_DB_PATH;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('GPS Haversine distance & check-in geofence evaluation', () => {
  const branch = { latitude: 10.7769, longitude: 106.7009, gps_radius_m: 150 };
  const sameSpot = evaluateCheckinGps(branch, { latitude: 10.7771, longitude: 106.7010, accuracy_m: 18 });
  assert.equal(sameSpot.hasTeacherGps, true);
  assert.equal(sameSpot.location_status, 'Hợp lệ');
  assert.ok(sameSpot.distance_m <= 50);

  const farSpot = evaluateCheckinGps(branch, { latitude: 10.7850, longitude: 106.7009, accuracy_m: 20 });
  assert.equal(farSpot.location_status, 'Ngoài phạm vi');
  assert.ok(farSpot.distance_m > 800);

  const noGps = evaluateCheckinGps(branch, {});
  assert.equal(noGps.hasTeacherGps, false);
  assert.equal(noGps.location_status, 'Không có GPS');

  assert.equal(calculateDistanceMeters(10.7769, 106.7009, 10.7769, 106.7009), 0);
});

test('Music-only Happy Day roles keep admin full control and isolate teacher permissions', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hd-scope-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const db = initDatabase(dbPath);
  try {
    const admin = db.prepare("SELECT * FROM users WHERE username = 'admin'").get();
    const gvMusic = db.prepare("SELECT * FROM users WHERE username = 'giaovu'").get();
    const removedGvEng = db.prepare("SELECT * FROM users WHERE username = 'giaovu_anhvan'").get();
    const tMusic = db.prepare("SELECT * FROM users WHERE username = 'srha'").get();
    const removedTEng = db.prepare("SELECT * FROM users WHERE username = 'cominhthu'").get();
    const engCourses = db.prepare("SELECT COUNT(*) as c FROM courses WHERE department = 'Tiếng Anh'").get().c;

    assert.equal(getEffectiveDept(admin), null);
    assert.equal(getEffectiveDept(gvMusic), null);
    assert.equal(gvMusic.role, 'staff');
    assert.equal(getEffectiveDept(tMusic), 'Âm nhạc');
    assert.equal(removedGvEng, undefined);
    assert.equal(removedTEng, undefined);
    assert.equal(engCourses, 0);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('T-01: Vietnamese phone validation accepts valid VN numbers and rejects invalid formats', () => {
  assert.equal(isValidVNPhone('0909759026'), true);
  assert.equal(isValidVNPhone('0909 759 026'), true);
  assert.equal(isValidVNPhone('+84918445566'), true);
  assert.equal(isValidVNPhone(''), false);
  assert.equal(isValidVNPhone('khongphaiso'), false);
  assert.equal(isValidVNPhone('09123'), false);
});

test('T-02 & T-03: Trial form validation blocks missing required fields, non-music division, or missing consent', () => {
  const missingReq = validateTrialLeadInput({
    name: 'A',
    phone: '',
    divisionId: '',
    consent: true,
  });
  assert.equal(missingReq.ok, false);
  assert.ok(missingReq.errors.name);
  assert.ok(missingReq.errors.phone);
  assert.ok(missingReq.errors.divisionId);

  const invalidDivision = validateTrialLeadInput({
    name: 'Chị Lan Anh',
    phone: '0918445566',
    divisionId: 'tieng_anh',
    consent: true,
  });
  assert.equal(invalidDivision.ok, false);
  assert.ok(invalidDivision.errors.divisionId);

  const missingConsent = validateTrialLeadInput({
    name: 'Chị Lan Anh',
    phone: '0918445566',
    divisionId: 'am_nhac',
    consent: false,
  });
  assert.equal(missingConsent.ok, false);
  assert.ok(missingConsent.errors.consent);
});

test('T-04 & T-05: createTrialLead persists valid Music lead with consent and ignores honeypot spam', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'happyday-leads-'));
  const db = initDatabase(path.join(tmpDir, 'test.sqlite'));
  try {
    const valid = await createTrialLead(db, {
      name: 'Chị Thanh Hà',
      phone: '0938221199',
      divisionId: 'am_nhac',
      consent: true,
      note: 'Học thử Piano',
    });
    assert.equal(valid.ok, true);
    assert.equal(valid.lead.division_id, 'am_nhac');
    assert.equal(valid.lead.department, 'Âm nhạc');
    assert.equal(valid.lead.consent, 1);

    const spam = await createTrialLead(db, {
      name: 'Spam Bot',
      phone: '0909759026',
      divisionId: 'am_nhac',
      consent: true,
      website: 'https://spam.example.com',
    });
    assert.equal(spam.ok, false);
    assert.equal(spam.honeypotTriggered, true);
    assert.equal(db.prepare('SELECT COUNT(*) as c FROM leads').get().c, 1);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('T-06, T-07, T-08, T-09, T-10: Public filtering hides unpublished items, missing tuition, and past intakes', () => {
  const courses = [
    { id: 1, name: 'Piano Cơ bản', department: 'Âm nhạc', divisionId: 'am_nhac', published: 1, show_tuition: 1, price: 3000000 },
    { id: 2, name: 'Piano Ẩn', department: 'Âm nhạc', divisionId: 'am_nhac', published: 0, show_tuition: 1, price: 3000000 },
    { id: 3, name: 'Guitar Liên hệ', department: 'Âm nhạc', divisionId: 'am_nhac', published: 1, show_tuition: 0, price: 1800000 },
  ];

  // T-06 & T-07 & T-10: Division filter excludes unpublished courses
  const musicOnly = filterPublicCourses(courses, 'am_nhac');
  assert.deepEqual(musicOnly.map((c) => c.id), [1, 3]);

  // T-07 on teachers
  const teachers = [
    { id: 1, department: 'Âm nhạc', published: 1 },
    { id: 2, department: 'Âm nhạc', published: 0 },
  ];
  assert.equal(filterPublicTeachers(teachers, 'am_nhac').length, 1);

  // T-08: Missing or disabled tuition shows contact label
  assert.equal(formatTuitionDisplay({ tuition: null }), 'Liên hệ để biết học phí');
  assert.equal(formatTuitionDisplay({ price: 4800000, show_tuition: 0 }), 'Liên hệ để biết học phí');
  assert.match(formatTuitionDisplay({ tuition: 3000000, show_tuition: 1 }), /3\.000\.000/);

  // T-09: Past intake dates are hidden
  const intakes = [
    { id: 1, title: 'Old', divisionId: 'am_nhac', startDate: '2026-10-01', published: 1 },
    { id: 2, title: 'Upcoming', divisionId: 'am_nhac', startDate: '2026-12-15', published: 1 },
  ];
  assert.deepEqual(
    filterActiveIntakes(intakes, 'all', '2026-11-27').map((i) => i.id),
    [2]
  );
});

test('3 absence cases (TH1 absent, TH2 excused makeup, TH3 excused_no_makeup), student history & teacher payroll +- export', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'happyday-ops-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const db = initDatabase(dbPath);
  try {
    const st = db.prepare('SELECT id FROM students LIMIT 1').get();
    const t = db.prepare('SELECT id, rate_amount FROM teachers LIMIT 1').get();

    // Create clean 4-session Mon/Wed enrollment starting 2026-11-02 -> base end 2026-11-11
    const enrId = Number(
      db.prepare(
        `INSERT INTO enrollments (student_id, teacher_id, branch_id, department, subject, course_name, total_sessions, remaining_sessions, study_days, study_time, start_date, expected_end_date)
         VALUES (?, ?, 1, 'Âm nhạc', 'Piano', 'Test 4 buổi', 4, 4, '2,4', '17:00-18:00', '2026-11-02', '2026-11-11')`
      ).run(st.id, t.id).lastInsertRowid
    );

    // TH1: absent -> counts as 1 used session, expected_end_date stays 2026-11-11
    db.prepare("INSERT INTO attendance (enrollment_id, student_id, teacher_id, session_date, status) VALUES (?, ?, ?, '2026-11-02', 'absent')").run(enrId, st.id, t.id);
    let enr = recalculateEnrollment(db, enrId);
    assert.equal(enr.used_sessions, 1);
    assert.equal(enr.expected_end_date, '2026-11-11');

    // TH3: excused_no_makeup -> counts as 1 used session & excused, expected_end_date does NOT shift
    db.prepare("INSERT INTO attendance (enrollment_id, student_id, teacher_id, session_date, status) VALUES (?, ?, ?, '2026-11-04', 'excused_no_makeup')").run(enrId, st.id, t.id);
    enr = recalculateEnrollment(db, enrId);
    assert.equal(enr.used_sessions, 2);
    assert.equal(enr.excused_sessions, 1);
    assert.equal(enr.expected_end_date, '2026-11-11');

    // TH2: excused with makeup -> does NOT consume used_sessions, extends expected_end_date to 2026-11-16 until compensated by makeup
    db.prepare(
      "INSERT INTO attendance (enrollment_id, student_id, teacher_id, session_date, status, makeup_mode, makeup_date, makeup_deadline) VALUES (?, ?, ?, '2026-11-09', 'excused', 'center_scheduled', '2026-11-14', '2026-11-20')"
    ).run(enrId, st.id, t.id);
    enr = recalculateEnrollment(db, enrId);
    assert.equal(enr.used_sessions, 2);
    assert.equal(enr.expected_end_date, '2026-11-16');

    // Complete makeup + 1 present session for payroll in 2026-11
    db.prepare("INSERT INTO attendance (enrollment_id, student_id, teacher_id, session_date, status) VALUES (?, ?, ?, '2026-11-14', 'makeup')").run(enrId, st.id, t.id);
    enr = recalculateEnrollment(db, enrId);
    assert.equal(enr.used_sessions, 3);
    assert.equal(enr.expected_end_date, '2026-11-11');

    // Student history log
    await logStudentHistory(db, { studentId: st.id, enrollmentId: enrId, changeType: 'Đổi ca/ngày', title: 'Đổi lịch test', detail: '17:00 -> 18:00' });
    assert.equal(db.prepare('SELECT COUNT(*) as c FROM student_history WHERE student_id = ?').get(st.id).c, 1);

    // Teacher salary adjustments (+-) & Python Excel payroll workbook export
    db.prepare("INSERT INTO teacher_salary_adjustments (teacher_id, month_ym, adj_type, title, amount) VALUES (?, '2026-11', 'bonus', 'Thưởng dạy tốt', 200000)").run(t.id);
    db.prepare("INSERT INTO teacher_salary_adjustments (teacher_id, month_ym, adj_type, title, amount) VALUES (?, '2026-11', 'deduction', 'Tạm ứng', 50000)").run(t.id);
    const payroll = await computeTeacherPayroll(db, '2026-11');
    const teacherRow = payroll.find((x) => x.id === t.id);
    assert.equal(teacherRow.bonus_total, 200000);
    assert.equal(teacherRow.deduction_total, 50000);
    assert.equal(teacherRow.estimated_pay, teacherRow.base_pay + 200000 - 50000);

    const payrollOut = path.join(tmpDir, 'payroll.xlsx');
    execFileSync('python', ['scripts/excel_tools.py', 'payroll', payrollOut, dbPath, '2026-11']);
    assert.equal(fs.existsSync(payrollOut), true);
    const wb = XLSX.read(fs.readFileSync(payrollOut), { type: 'buffer' });
    assert.ok(wb.SheetNames.includes('TỔNG HỢP LƯƠNG GV'));
    assert.ok(wb.SheetNames.length >= 2);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Teacher progress notes require Giáo vụ approval before appearing on Parent Portal', () => {
  assert.equal(ROLE_PERMISSIONS.teacher.canApproveReviews, false);
  assert.equal(ROLE_PERMISSIONS.staff.canApproveReviews, true);
  assert.equal(ROLE_PERMISSIONS.admin.canApproveReviews, true);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'happyday-reviews-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const db = initDatabase(dbPath);
  try {
    const st = db.prepare("SELECT id FROM students WHERE code = 'HV001'").get();
    const enr = db.prepare('SELECT id, teacher_id FROM enrollments WHERE student_id = ? LIMIT 1').get(st.id);
    const giaovu = db.prepare("SELECT id FROM users WHERE username = 'giaovu'").get();

    // Teacher inserts a new review -> defaults to 'pending' (not visible to parent)
    const noteId = Number(
      db
        .prepare(
          `INSERT INTO progress_notes (student_id, enrollment_id, teacher_id, note_date, note_type, comment)
           VALUES (?, ?, ?, '2026-12-04', 'Định kỳ', 'Nhận xét chờ duyệt test')`
        )
        .run(st.id, enr.id, enr.teacher_id).lastInsertRowid
    );
    const created = db.prepare('SELECT * FROM progress_notes WHERE id = ?').get(noteId);
    assert.equal(created.approval_status, 'pending');

    const parentVisibleBefore = db
      .prepare("SELECT id FROM progress_notes WHERE student_id = ? AND COALESCE(approval_status, 'approved') = 'approved'")
      .all(st.id)
      .map((r) => r.id);
    assert.equal(parentVisibleBefore.includes(noteId), false);

    // Giáo vụ rejects with feedback -> still hidden from parent
    db.prepare("UPDATE progress_notes SET approval_status = 'rejected', reviewed_by = ?, review_note = 'Cần ghi rõ bài tập' WHERE id = ?").run(giaovu.id, noteId);
    const parentVisibleRejected = db
      .prepare("SELECT id FROM progress_notes WHERE student_id = ? AND COALESCE(approval_status, 'approved') = 'approved'")
      .all(st.id)
      .map((r) => r.id);
    assert.equal(parentVisibleRejected.includes(noteId), false);

    // Giáo vụ approves -> visible to parent
    db.prepare("UPDATE progress_notes SET approval_status = 'approved', reviewed_by = ?, review_note = '' WHERE id = ?").run(giaovu.id, noteId);
    const parentVisibleAfter = db
      .prepare("SELECT id FROM progress_notes WHERE student_id = ? AND COALESCE(approval_status, 'approved') = 'approved'")
      .all(st.id)
      .map((r) => r.id);
    assert.equal(parentVisibleAfter.includes(noteId), true);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Fail-closed teacher scoping, ownership helpers, and admin permissions', async () => {
  assert.equal(ROLE_PERMISSIONS.admin.canAddStudentNotes, true);
  assert.equal(getTeacherScopeId({ role: 'admin', teacher_id: null }), null);
  assert.equal(getTeacherScopeId({ role: 'staff', teacher_id: null }), null);
  assert.equal(getTeacherScopeId({ role: 'teacher', teacher_id: null }), -1);
  assert.equal(getTeacherScopeId({ role: 'teacher', teacher_id: 2 }), 2);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'happyday-scope-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const db = initDatabase(dbPath);
  try {
    const t1 = db.prepare("SELECT id FROM teachers WHERE short_name = 'Sr Hà'").get();
    const t2 = db.prepare("SELECT id FROM teachers WHERE short_name = 'Sr Mỹ Anh'").get();
    const enrT1 = db.prepare('SELECT id, student_id FROM enrollments WHERE teacher_id = ? LIMIT 1').get(t1.id);
    assert.ok(enrT1);

    assert.equal(await teacherOwnsEnrollment(db, t1.id, enrT1.id), true);
    assert.equal(await teacherOwnsEnrollment(db, t2.id, enrT1.id), false);
    assert.equal(await teacherTeachesStudent(db, t1.id, enrT1.student_id), true);
    assert.equal(await teacherTeachesStudent(db, -1, enrT1.student_id), false);

    // Teacher without teacher_id gets 0 students (fail-closed)
    const brokenTeacherList = await getEnrichedStudentsForUser(db, { role: 'teacher', teacher_id: null, department_scope: 'Âm nhạc' });
    assert.equal(brokenTeacherList.length, 0);

    // Valid teacher only sees their own students and NO personal contact, portal links, or financial figures
    assert.equal(ROLE_PERMISSIONS.teacher.canManageMakeup, false);
    assert.equal(ROLE_PERMISSIONS.teacher.canViewStudentContact, false);
    assert.equal(ROLE_PERMISSIONS.teacher.canAddStudentNotes, false);
    const t1Students = await getEnrichedStudentsForUser(db, { role: 'teacher', teacher_id: t1.id, department_scope: 'Âm nhạc' });
    assert.ok(t1Students.length >= 1);
    for (const s of t1Students) {
      assert.equal(s.debt_balance, null);
      assert.equal(s.total_billed, null);
      assert.equal(s.parent_name, null);
      assert.equal(s.parent_phone, null);
      assert.equal(s.portal_token, null);
      assert.equal(s.dob, null);
      assert.equal(s.birth_year, null);
      assert.equal(s.gender, null);
      assert.equal(s.religion, null);
      assert.equal(s.notes, null);
      assert.ok(s.enrollments.every((e) => Number(e.teacher_id) === Number(t1.id)));
      assert.ok(s.enrollments.every((e) => e.tuition_fee === null && e.final_fee === null));
    }
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Highlighted student filters, sorting, and exact matching Excel export', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'happyday-filter-export-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const db = initDatabase(dbPath);
  try {
    const admin = { role: 'admin', department_scope: 'all', teacher_id: null };
    const allStudents = await getEnrichedStudentsForUser(db, admin);
    assert.ok(allStudents.length >= 3);

    const opts = extractStudentFilterOptions(allStudents);
    assert.ok(opts.subjects.length >= 1);
    assert.ok(opts.genders.length >= 1);
    assert.ok(opts.teachers.length >= 1);

    // Filter by subject = Piano, sort by remaining ascending
    const filtered = applyStudentFiltersAndSort(allStudents, {
      subject: 'Piano',
      sort_by: 'remaining',
      sort_dir: 'asc',
    });
    assert.ok(filtered.length >= 1);
    for (let i = 1; i < filtered.length; i++) {
      const prevRem = filtered[i - 1].enrollments[0]?.remaining_sessions ?? 9999;
      const curRem = filtered[i].enrollments[0]?.remaining_sessions ?? 9999;
      assert.ok(prevRem <= curRem);
    }

    // Export exact filtered & sorted view to Excel and verify 1-to-1 match
    const buf = buildFilteredStudentsExcelBuffer(filtered);
    const wb = XLSX.read(buf, { type: 'buffer' });
    assert.ok(wb.SheetNames.includes('DS HOC VIEN'));
    const exportedRows = XLSX.utils.sheet_to_json(wb.Sheets['DS HOC VIEN']);
    assert.equal(exportedRows.length, filtered.length);
    assert.equal(exportedRows[0]['MÃ HV'], filtered[0].code);
    assert.equal(exportedRows[0]['HỌ VÀ TÊN HV'], filtered[0].full_name);
    assert.ok('NĂM SINH' in exportedRows[0]);
    assert.ok('GIỚI TÍNH' in exportedRows[0]);
    assert.ok('TÔN GIÁO' in exportedRows[0]);
    assert.ok('BỘ MÔN' in exportedRows[0]);
    assert.ok('HÌNH THỨC' in exportedRows[0]);
    assert.ok('TRÌNH ĐỘ' in exportedRows[0]);
    assert.ok('GIÁO TRÌNH' in exportedRows[0]);
    assert.ok('GIÁO VIÊN' in exportedRows[0]);
    assert.ok('NGÀY HỌC' in exportedRows[0]);
    assert.ok('GIẢM HP' in exportedRows[0]);
    assert.ok('SỐ BUỔI CÒN LẠI' in exportedRows[0]);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('TH2 makeup auto-marks makeup_completed and conflict checker detects student self-overlap', () => {
  // Student self-overlap conflict even with different teacher & room
  const conflicts = findScheduleConflicts(
    [
      {
        id: 1,
        status: 'Đang học',
        student_id: 99,
        student_name: 'Tâm An',
        course_name: 'Piano 2HV',
        class_format: '2HV',
        study_days: '2,4',
        study_time: '17:00-17:45',
        teacher_id: 2,
        room: 'Phòng Piano 1',
      },
    ],
    {
      student_id: 99,
      teacher_id: 1,
      room: 'Phòng Piano 2',
      study_days: '2,4',
      study_time: '17:00-17:30',
    }
  );
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].sameStudent, true);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'happyday-makeup-sync-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const db = initDatabase(dbPath);
  try {
    const st = db.prepare('SELECT id FROM students LIMIT 1').get();
    const t = db.prepare('SELECT id FROM teachers LIMIT 1').get();
    const enrId = Number(
      db.prepare(
        `INSERT INTO enrollments (student_id, teacher_id, branch_id, department, subject, course_name, total_sessions, remaining_sessions, study_days, study_time, start_date, expected_end_date)
         VALUES (?, ?, 1, 'Âm nhạc', 'Piano', 'Test Makeup Sync', 4, 4, '2,4', '18:00-19:00', '2026-12-01', '2026-12-14')`
      ).run(st.id, t.id).lastInsertRowid
    );

    db.prepare("INSERT INTO attendance (enrollment_id, student_id, teacher_id, session_date, status, makeup_mode) VALUES (?, ?, ?, '2026-12-02', 'excused', 'in_course')").run(enrId, st.id, t.id);
    recalculateEnrollment(db, enrId);
    const before = db.prepare("SELECT makeup_completed FROM attendance WHERE enrollment_id = ? AND status = 'excused'").get(enrId);
    assert.equal(before.makeup_completed, 0);

    db.prepare("INSERT INTO attendance (enrollment_id, student_id, teacher_id, session_date, status) VALUES (?, ?, ?, '2026-12-05', 'makeup')").run(enrId, st.id, t.id);
    recalculateEnrollment(db, enrId);
    const after = db.prepare("SELECT makeup_completed FROM attendance WHERE enrollment_id = ? AND status = 'excused'").get(enrId);
    assert.equal(after.makeup_completed, 1);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Way-B shift payroll groups 2HV shifts, supports flexible TH1 toggle, and flags early checkout', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'happyday-wayb-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const db = initDatabase(dbPath);
  try {
    const tId = Number(
      db
        .prepare(
          `INSERT INTO teachers (full_name, short_name, department, subjects, pay_type, rate_amount, rate_2hv, rate_group, branch_id)
           VALUES ('GV Test Way B', 'GV WayB', 'Âm nhạc', 'Piano', 'per_session', 80000, 100000, 120000, 1)`
        )
        .run().lastInsertRowid
    );
    const stRows = db.prepare('SELECT id FROM students ORDER BY id ASC LIMIT 3').all();
    const [sA, sB, sC] = stRows.map((x) => x.id);

    // Shift 1 (2HV, 17:00-17:45): 2 students attending together
    const e2hv1 = Number(
      db.prepare(
        `INSERT INTO enrollments (student_id, teacher_id, branch_id, department, subject, class_format, course_name, total_sessions, remaining_sessions, study_days, study_time, start_date, expected_end_date)
         VALUES (?, ?, 1, 'Âm nhạc', 'Piano', '2HV', 'Piano 2HV', 12, 12, '2,4', '17:00-17:45', '2026-12-01', '2027-01-30')`
      ).run(sA, tId).lastInsertRowid
    );
    const e2hv2 = Number(
      db.prepare(
        `INSERT INTO enrollments (student_id, teacher_id, branch_id, department, subject, class_format, course_name, total_sessions, remaining_sessions, study_days, study_time, start_date, expected_end_date)
         VALUES (?, ?, 1, 'Âm nhạc', 'Piano', '2HV', 'Piano 2HV', 12, 12, '2,4', '17:00-17:45', '2026-12-01', '2027-01-30')`
      ).run(sB, tId).lastInsertRowid
    );
    // Shift 2 (1-1, 17:45-18:30): 1 student attending
    const e1on1 = Number(
      db.prepare(
        `INSERT INTO enrollments (student_id, teacher_id, branch_id, department, subject, class_format, course_name, total_sessions, remaining_sessions, study_days, study_time, start_date, expected_end_date)
         VALUES (?, ?, 1, 'Âm nhạc', 'Piano', 'Cá nhân', 'Piano 1-1', 12, 12, '2,4', '17:45-18:30', '2026-12-01', '2027-01-30')`
      ).run(sC, tId).lastInsertRowid
    );

    // Day 2026-12-07 (Monday): 2HV both present + 1-1 present => MUST be 2 shifts (100k + 80k = 180k), NOT 3!
    db.prepare("INSERT INTO attendance (enrollment_id, student_id, teacher_id, session_date, study_time, status) VALUES (?, ?, ?, '2026-12-07', '17:00-17:45', 'present')").run(e2hv1, sA, tId);
    db.prepare("INSERT INTO attendance (enrollment_id, student_id, teacher_id, session_date, study_time, status) VALUES (?, ?, ?, '2026-12-07', '17:00-17:45', 'present')").run(e2hv2, sB, tId);
    db.prepare("INSERT INTO attendance (enrollment_id, student_id, teacher_id, session_date, study_time, status) VALUES (?, ?, ?, '2026-12-07', '17:45-18:30', 'present')").run(e1on1, sC, tId);

    // Day 2026-12-09 (Wednesday): 1-1 student absent (TH1) with default global setting = 0 => not counted
    db.prepare("INSERT INTO attendance (enrollment_id, student_id, teacher_id, session_date, study_time, status, count_teacher_pay) VALUES (?, ?, ?, '2026-12-09', '17:45-18:30', 'absent', NULL)").run(e1on1, sC, tId);

    let row = (await computeTeacherPayroll(db, '2026-12')).find((x) => x.id === tId);
    assert.equal(row.sessions_month, 2);
    assert.equal(row.shifts_2hv, 1);
    assert.equal(row.shifts_1on1, 1);
    assert.equal(row.base_pay, 180000);

    // Turn ON global TH1 flexible toggle -> now 2026-12-09 TH1 absent counts as 1 extra 1-1 shift (+80k = 260k)
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('pay_teacher_on_absent_th1', '1')").run();
    row = (await computeTeacherPayroll(db, '2026-12')).find((x) => x.id === tId);
    assert.equal(row.sessions_month, 3);
    assert.equal(row.base_pay, 260000);

    // Override that specific session to count_teacher_pay = 0 -> back to 2 shifts (180k)
    db.prepare("UPDATE attendance SET count_teacher_pay = 0 WHERE enrollment_id = ? AND session_date = '2026-12-09'").run(e1on1);
    row = (await computeTeacherPayroll(db, '2026-12')).find((x) => x.id === tId);
    assert.equal(row.sessions_month, 2);
    assert.equal(row.base_pay, 180000);

    // Early checkout check: teacher leaves at 17:55 when schedule runs 17:00-18:30 -> flagged 35 min early
    const [enriched] = await enrichCheckinsWithShiftStatus(db, [
      { id: 1, teacher_id: tId, checkin_date: '2026-12-07', checkin_time: '16:55', checkout_time: '17:55' },
    ]);
    assert.equal(enriched.early_leave_minutes, 35);
    assert.equal(enriched.shift_status_level, 'danger');
    assert.match(enriched.shift_status, /Về sớm 35p/);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Admin dynamic feature-lock permissions keep Admin full control and apply role/user locks', () => {
  // Admin cannot be locked out even if overrides try
  const adminPerms = resolveEffectivePermissions(
    'admin',
    { admin: { canManageFinance: false, canManageUsers: false } },
    { canManageUsers: false }
  );
  assert.equal(adminPerms.canManageUsers, true);
  assert.equal(adminPerms.canManageFinance, true);
  assert.equal(adminPerms.canManageStudents, true);

  // Staff inherits defaults (full data entry) unless Admin locks a feature
  const staffDefault = resolveEffectivePermissions('staff', {});
  assert.equal(staffDefault.canManageStudents, true);
  assert.equal(staffDefault.canManageFinance, true);
  assert.equal(staffDefault.canManageLeads, true);
  assert.equal(staffDefault.canManageUsers, false);

  // Admin locks finance at role level, then overrides export off for a specific staff account
  const staffLocked = resolveEffectivePermissions(
    'staff',
    { staff: { canManageFinance: false, canManageUsers: true } },
    { canExport: false }
  );
  assert.equal(staffLocked.canManageFinance, false);
  assert.equal(staffLocked.canExport, false);
  assert.equal(staffLocked.canManageStudents, true);
  // Non-admin can NEVER gain canManageUsers
  assert.equal(staffLocked.canManageUsers, false);
});

test('nextCode picks true max numeric suffix per prefix and never collides on out-of-order rows', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'happyday-nextcode-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const db = initDatabase(dbPath);
  try {
    const st = db.prepare('SELECT id FROM students LIMIT 1').get();
    db.prepare('DELETE FROM invoices').run();
    // Insert out-of-order HP invoices + mixed GT prefix (exactly the scenario that used to trigger UNIQUE 500)
    db.prepare("INSERT INTO invoices (invoice_no, student_id, title, total_amount) VALUES ('HP-2026-001', ?, 'A', 1000)").run(st.id);
    db.prepare("INSERT INTO invoices (invoice_no, student_id, title, total_amount) VALUES ('HP-2026-003', ?, 'B', 1000)").run(st.id);
    db.prepare("INSERT INTO invoices (invoice_no, student_id, title, total_amount) VALUES ('HP-2026-004', ?, 'C', 1000)").run(st.id);
    db.prepare("INSERT INTO invoices (invoice_no, student_id, title, total_amount) VALUES ('HP-2026-002', ?, 'D', 1000)").run(st.id);
    db.prepare("INSERT INTO invoices (invoice_no, student_id, title, total_amount) VALUES ('GT-2026-001', ?, 'E', 1000)").run(st.id);

    assert.equal(await nextCode(db, 'invoices', 'invoice_no', 'HP-2026-'), 'HP-2026-005');
    assert.equal(await nextCode(db, 'invoices', 'invoice_no', 'GT-2026-'), 'GT-2026-002');
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('competitions_certificates text field syncs to Teacher and Parent Portal while keeping teacher privacy intact', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'happyday-awards-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const prevEnv = process.env.CENTER_DB_PATH;
  process.env.CENTER_DB_PATH = dbPath;
  closeDb();
  const db = initDatabase(dbPath);
  try {
    const st = db.prepare("SELECT id, portal_token FROM students WHERE code = 'HV001'").get();
    const enr = db.prepare('SELECT teacher_id FROM enrollments WHERE student_id = ? LIMIT 1').get(st.id);
    const sampleText = '- Giải Nhì Piano Happy Days 2026\n- Chứng chỉ LCM Grade 2 (Merit)';
    db.prepare('UPDATE students SET competitions_certificates = ? WHERE id = ?').run(sampleText, st.id);

    // Teacher sees competitions_certificates but still cannot see private contact fields
    const teacherList = await getEnrichedStudentsForUser(db, { role: 'teacher', teacher_id: enr.teacher_id });
    const row = teacherList.find((x) => x.id === st.id);
    assert.ok(row);
    assert.equal(row.competitions_certificates, sampleText);
    assert.equal(row.parent_phone, null);
    assert.equal(row.portal_token, null);

    // Parent portal sees competitions_certificates
    const portal = await getParentPortalData(st.portal_token);
    assert.ok(portal);
    assert.equal(portal.student.competitions_certificates, sampleText);
  } finally {
    closeDb();
    db.close();
    if (prevEnv === undefined) delete process.env.CENTER_DB_PATH;
    else process.env.CENTER_DB_PATH = prevEnv;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('PostgreSQL adapter converts ? placeholders safely without touching string literals', () => {
  assert.equal(
    convertPlaceholdersToPg("SELECT * FROM students WHERE code = ? AND notes != 'What?' AND status = ?"),
    "SELECT * FROM students WHERE code = $1 AND notes != 'What?' AND status = $2"
  );
  assert.equal(
    convertPlaceholdersToPg("INSERT INTO settings (key, value) VALUES (?, 'it''s ok?') ON CONFLICT (key) DO UPDATE SET value = ?"),
    "INSERT INTO settings (key, value) VALUES ($1, 'it''s ok?') ON CONFLICT (key) DO UPDATE SET value = $2"
  );
});

test('Piano & LCM 3-variable auto-pricing rules resolve exact courses, prices, and safe level upgrades', () => {
  assert.equal(OFFICIAL_PIANO_COURSES.length, 43);

  // SC1 & SC2
  const r1 = resolvePianoCourse({ curriculumName: 'HP 1A', classFormat: 'Nhóm', sessionsCount: 24 });
  assert.equal(r1.level, 'SC1');
  assert.equal(r1.courseName, 'SC1 & SC2_N_24b');
  assert.equal(r1.tuitionFee, 3500000);

  // Alias support: Adventures Level 2B -> Adv 2B (SC3 -> SC3 & CB1)
  const r2 = resolvePianoCourse({ curriculumName: 'Adventures Level 2B', classFormat: '2HV', sessionsCount: 12 });
  assert.equal(r2.curriculumName, 'Adv 2B');
  assert.equal(r2.level, 'SC3');
  assert.equal(r2.courseName, 'SC3 & CB1_2HV_12b');
  assert.equal(r2.tuitionFee, 3240000);

  // Upgrading from TC3 Nhóm (24b) -> Classic (NC) has no Nhóm class -> auto-adjusts to 2HV (12b)
  const rUpgradeNc = resolvePianoCourse({ curriculumName: 'Classic', classFormat: 'Nhóm', sessionsCount: 24 });
  assert.equal(rUpgradeNc.level, 'NC');
  assert.equal(rUpgradeNc.formatAutoAdjusted, true);
  assert.equal(rUpgradeNc.classFormat, '2HV');
  assert.equal(rUpgradeNc.sessionsCount, 12);
  assert.equal(rUpgradeNc.courseName, 'NC_2HV_12b');
  assert.equal(rUpgradeNc.tuitionFee, 3840000);

  // NC Cá nhân 45'
  const rNc45 = resolvePianoCourse({ curriculumName: 'Sonatinas 4', classFormat: "Cá nhân 45'", sessionsCount: 12 });
  assert.equal(rNc45.courseName, 'NC_CN 45_12b');
  assert.equal(rNc45.tuitionFee, 5040000);

  // LCM Grade 3 Nhóm -> LCM 3_N (57b, 12,180,000đ)
  const rLcm3 = resolvePianoCourse({ curriculumName: 'LCM Grade 3', classFormat: 'Nhóm', sessionsCount: 57 });
  assert.equal(rLcm3.level, 'LCM 3');
  assert.equal(rLcm3.courseName, 'LCM 3_N');
  assert.equal(rLcm3.tuitionFee, 12180000);

  // Upgrading LCM Grade 6 Nhóm -> LCM Grade 7 (no Nhóm in Grade 7-8) -> auto-adjusts to 2HV (30b, 12,720,000đ)
  const rLcm7Upgrade = resolvePianoCourse({ curriculumName: 'LCM Grade 7', classFormat: 'Nhóm', sessionsCount: 57 });
  assert.equal(rLcm7Upgrade.formatAutoAdjusted, true);
  assert.equal(rLcm7Upgrade.classFormat, '2HV');
  assert.equal(rLcm7Upgrade.courseName, 'LCM 7_2HV');
  assert.equal(rLcm7Upgrade.tuitionFee, 12720000);

  // LCM Grade 8 Cá nhân 45' -> LCM 7,8_CN 45 (15,500,000đ)
  const rLcm8Cn45 = resolvePianoCourse({ curriculumName: 'LCM Grade 8', classFormat: "Cá nhân 45'", sessionsCount: 30 });
  assert.equal(rLcm8Cn45.courseName, 'LCM 7,8_CN 45');
  assert.equal(rLcm8Cn45.tuitionFee, 15500000);
});

test('Piano catalog sync, curriculum upgrade, invoice sync, and Parent Portal reflection work end-to-end', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'happyday-piano-sync-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const prevEnv = process.env.CENTER_DB_PATH;
  process.env.CENTER_DB_PATH = dbPath;
  closeDb();
  const db = initDatabase(dbPath);
  try {
    // Force sync check ensures all 43 official Piano & LCM courses exist
    await ensurePianoCatalogSynced(db, { force: true });
    const officialNames = OFFICIAL_PIANO_COURSES.map((c) => c.name);
    const dbNames = new Set(db.prepare('SELECT name FROM courses WHERE active = 1').all().map((r) => r.name));
    for (const nm of officialNames) {
      assert.ok(dbNames.has(nm), `Missing official course: ${nm}`);
    }

    // Create a student enrollment at Adv 2A (SC2, Nhóm, 24b -> SC1 & SC2_N_24b, 3,500,000đ)
    const st = db.prepare("SELECT id, portal_token FROM students WHERE code = 'HV002'").get();
    const res1 = await ensureResolvedPianoCourse(db, { curriculumName: 'Adv 2A', classFormat: 'Nhóm', sessionsCount: 24 });
    assert.equal(res1.courseName, 'SC1 & SC2_N_24b');
    assert.ok(res1.courseId);

    const enrId = Number(
      db.prepare(
        `INSERT INTO enrollments (
          student_id, course_id, teacher_id, branch_id, department, subject, class_format, level,
          curriculum_name, course_name, is_custom_sessions, total_sessions, remaining_sessions,
          fee_per_session, tuition_fee, discount_amount, final_fee, study_days, study_time, room, start_date, expected_end_date
        ) VALUES (?, ?, 1, 1, 'Âm nhạc', 'Piano', ?, ?, ?, ?, 0, ?, ?, ?, ?, 0, ?, '2,4', '17:00-18:00', 'Phòng 1', '2026-12-01', '2027-02-25')`
      ).run(
        st.id, res1.courseId, res1.classFormat, res1.level, res1.curriculumName, res1.courseName,
        res1.sessionsCount, res1.sessionsCount, res1.feePerSession, res1.tuitionFee, res1.tuitionFee
      ).lastInsertRowid
    );
    db.prepare(
      `INSERT INTO invoices (invoice_no, student_id, enrollment_id, title, items_json, total_amount, paid_amount, due_date, status)
       VALUES ('HP-2026-999', ?, ?, ?, ?, ?, 1000000, '2026-12-01', 'Thu một phần')`
    ).run(st.id, enrId, `Học phí ${res1.courseName}`, JSON.stringify([{ name: res1.courseName, qty: 1, price: res1.tuitionFee }]), res1.tuitionFee);

    // Upgrade curriculum Adv 2A -> Adv 2B (SC3 -> SC3 & CB1_N_24b, 3,650,000đ)
    const res2 = await ensureResolvedPianoCourse(db, { curriculumName: 'Adv 2B', classFormat: 'Nhóm', sessionsCount: 24 });
    assert.equal(res2.level, 'SC3');
    assert.equal(res2.courseName, 'SC3 & CB1_N_24b');
    assert.equal(res2.tuitionFee, 3650000);

    db.prepare(
      `UPDATE enrollments SET course_id = ?, course_name = ?, level = ?, curriculum_name = ?, fee_per_session = ?, tuition_fee = ?, final_fee = ? WHERE id = ?`
    ).run(res2.courseId, res2.courseName, res2.level, res2.curriculumName, res2.feePerSession, res2.tuitionFee, res2.tuitionFee, enrId);
    db.prepare(
      `INSERT INTO curriculum_history (student_id, enrollment_id, curriculum_name, level, changed_date, note) VALUES (?, ?, ?, ?, '2026-12-15', 'Nâng khóa test')`
    ).run(st.id, enrId, res2.curriculumName, res2.level);

    const updatedEnr = db.prepare('SELECT * FROM enrollments WHERE id = ?').get(enrId);
    const invSync = await syncEnrollmentInvoice(db, updatedEnr, { reason: 'Đổi giáo trình → Adv 2B' });
    assert.equal(invSync.updated, true);
    assert.equal(invSync.totalAmount, 3650000);
    assert.equal(invSync.balance, 2650000);
    assert.equal(invSync.status, 'Thu một phần');

    // Verify Parent Portal immediately reflects upgraded course, curriculum history & updated invoice balance
    const portal = await getParentPortalData(st.portal_token);
    const portalEnr = portal.enrollments.find((e) => e.id === enrId);
    assert.equal(portalEnr.course_name, 'SC3 & CB1_N_24b');
    assert.equal(portalEnr.curriculum_name, 'Adv 2B');
    assert.equal(portalEnr.final_fee, 3650000);
    assert.ok(portal.curriculumHistory.some((h) => h.curriculum_name === 'Adv 2B' && h.level === 'SC3'));
    const portalInv = portal.invoices.find((i) => i.invoice_no === 'HP-2026-999');
    assert.equal(portalInv.title, 'Học phí SC3 & CB1_N_24b');
    assert.equal(portalInv.total_amount, 3650000);
    assert.equal(portalInv.balance, 2650000);
  } finally {
    closeDb();
    db.close();
    if (prevEnv === undefined) delete process.env.CENTER_DB_PATH;
    else process.env.CENTER_DB_PATH = prevEnv;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Web Excel import template includes native Excel dropdowns, live formulas, and supports round-trip auto-pricing import', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'happyday-tpl-dv-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const prevEnv = process.env.CENTER_DB_PATH;
  process.env.CENTER_DB_PATH = dbPath;
  closeDb();
  const db = initDatabase(dbPath);
  try {
    const buf = await buildTemplateWorkbookBuffer();
    const outPath = path.join(tmpDir, 'web-template.xlsx');
    fs.writeFileSync(outPath, buf);

    // 1. Verify openpyxl parses the generated OOXML cleanly and sees all dropdown data validations
    const pyCheck = execFileSync(
      'python',
      [
        '-c',
        `import json, openpyxl, sys, zipfile, xml.etree.ElementTree as ET
ECMA_ORDER = [
  'sheetPr','dimension','sheetViews','sheetFormatPr','cols','sheetData','sheetCalcPr',
  'sheetProtection','protectedRanges','scenarios','autoFilter','sortState','dataConsolidate',
  'customSheetViews','mergeCells','phoneticPr','conditionalFormatting','dataValidations',
  'hyperlinks','printOptions','pageMargins','pageSetup','headerFooter','rowBreaks','colBreaks',
  'customProperties','cellWatches','ignoredErrors','smartTags','drawing','legacyDrawing','extLst'
]
with zipfile.ZipFile(sys.argv[1]) as zf:
  for nm in sorted(zf.namelist()):
    if nm.startswith('xl/worksheets/') and nm.endswith('.xml'):
      root = ET.fromstring(zf.read(nm))
      tags = [c.tag.split('}')[-1] for c in root]
      idxs = [ECMA_ORDER.index(t) for t in tags]
      assert idxs == sorted(idxs), f'Invalid ECMA-376 tag order in {nm}: {tags}'
wb = openpyxl.load_workbook(sys.argv[1], data_only=False)
ws = wb['DS HỌC VIÊN Full']
dvs = [{'sqref': str(dv.sqref), 'formula1': dv.formula1, 'type': dv.type, 'showDropDown': dv.showDropDown} for dv in ws.data_validations.dataValidation]
print(json.dumps({
  'sheets': wb.sheetnames,
  'headers': [ws.cell(4, c).value for c in range(1, 27)],
  'dvs': dvs,
  'j5': ws['J5'].value,
  'r5': ws['R5'].value,
  's5': ws['S5'].value,
  'u5': ws['U5'].value,
}, ensure_ascii=False))`,
        outPath,
      ],
      { encoding: 'utf8' }
    );
    const info = JSON.parse(pyCheck);
    assert.deepEqual(info.sheets, ['DS HỌC VIÊN Full', 'GIÁO TRÌNH', 'NGÀY LỄ NGHỈ', 'KHÓA HỌC', 'GIÁO VIÊN', 'NHẬP KHÓA HỌC']);
    // Matches user's DSHV Happy Days.xlsx columns + HÌNH THỨC LỚP (K)
    assert.deepEqual(info.headers, [
      'STT', 'TÊN', 'HỌ VÀ TÊN HV', 'NGÀY SINH', 'Năm sinh', 'TÊN PHỤ HUYNH', 'ĐIỆN THOẠI',
      'BỘ MÔN', 'GIÁO TRÌNH', 'TRÌNH ĐỘ', 'HÌNH THỨC LỚP', 'NGÀY ĐỔI GT', 'TÔN GIÁO', 'GIỚI TÍNH',
      'GIÁO VIÊN', 'NGÀY HỌC', 'GIỜ HỌC', 'KHÓA HỌC', 'MỨC HP/BUỔI', 'SỐ BUỔI', 'MỨC HP',
      'NGÀY BẮT ĐẦU', 'DỰ KIẾN KẾT THÚC', 'SỐ BUỔI CÒN LẠI', 'GIẢM HP', 'GHI CHÚ',
    ]);
    assert.ok(info.dvs.length >= 9);

    const dvMap = Object.fromEntries(info.dvs.map((d) => [d.sqref, d]));
    assert.ok(dvMap['H5:H200'], 'Missing BỘ MÔN dropdown on H5:H200');
    assert.ok(dvMap['I5:I200'], 'Missing GIÁO TRÌNH dropdown on I5:I200');
    assert.ok(dvMap['K5:K200'], 'Missing HÌNH THỨC LỚP dropdown on K5:K200');
    assert.ok(dvMap['O5:O200'], 'Missing GIÁO VIÊN dropdown on O5:O200');
    assert.ok(dvMap['P5:P200'], 'Missing NGÀY HỌC dropdown on P5:P200');
    assert.ok(dvMap['R5:R200'], 'Missing KHÓA HỌC dropdown on R5:R200');
    assert.ok(dvMap['T5:T200'], 'Missing SỐ BUỔI dropdown on T5:T200');
    // Crucial OOXML check: showDropDown must NOT be True (True hides dropdown button in Excel)
    for (const d of info.dvs) {
      assert.notEqual(d.showDropDown, true);
    }
    assert.match(String(info.j5), /VLOOKUP\(I5/);
    assert.match(String(info.r5), /NHẬP KHÓA HỌC/);
    assert.match(String(info.u5), /KHÓA HỌC/);
    assert.match(String(info.s5), /ROUND\(U5\/T5,0\)/);

    // 2. Round-trip import: user enters only Name + Giáo trình (I) + Hình thức lớp (K) + Số buổi (T)
    const wb = XLSX.read(buf, { type: 'buffer' });
    const ws = wb.Sheets['DS HỌC VIÊN Full'];
    ws['B6'] = { t: 's', v: 'Bình' };
    ws['C6'] = { t: 's', v: 'Trần Minh Bình' };
    ws['I6'] = { t: 's', v: 'Adv 2B' };
    ws['K6'] = { t: 's', v: '2HV' };
    ws['P6'] = { t: 's', v: '3,5' };
    ws['Q6'] = { t: 's', v: '18:00-19:00' };
    ws['T6'] = { t: 'n', v: 12 };
    const modifiedBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    const importRes = await importStudentsFromExcelBuffer(modifiedBuf);
    assert.equal(importRes.importedStudents, 1);
    const st = db.prepare("SELECT id FROM students WHERE full_name = 'Trần Minh Bình'").get();
    assert.ok(st);
    const enr = db.prepare('SELECT * FROM enrollments WHERE student_id = ?').get(st.id);
    assert.equal(enr.curriculum_name, 'Adv 2B');
    assert.equal(enr.level, 'SC3');
    assert.equal(enr.class_format, '2HV');
    assert.equal(enr.course_name, 'SC3 & CB1_2HV_12b');
    assert.equal(enr.final_fee, 3240000);
  } finally {
    closeDb();
    db.close();
    if (prevEnv === undefined) delete process.env.CENTER_DB_PATH;
    else process.env.CENTER_DB_PATH = prevEnv;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Per-module separated Excel templates have 1 visible sheet, hidden lookup, date pickers, time dropdowns, and isolated round-trip imports', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'happyday-mod-xlsx-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const prevEnv = process.env.CENTER_DB_PATH;
  process.env.CENTER_DB_PATH = dbPath;
  closeDb();
  const db = initDatabase(dbPath);
  try {
    const moduleSpecs = [
      { key: 'students', visibleSheet: 'DS HỌC VIÊN', dateSqrefs: ['D5:D200', 'L5:L200', 'V5:V200', 'W5:W200'], timeSqref: 'Q5:Q200' },
      { key: 'courses', visibleSheet: 'KHÓA HỌC', dateSqrefs: [], timeSqref: null },
      { key: 'teachers', visibleSheet: 'GIÁO VIÊN', dateSqrefs: [], timeSqref: null },
      { key: 'curriculums', visibleSheet: 'GIÁO TRÌNH', dateSqrefs: ['D5:D150'], timeSqref: null },
      { key: 'holidays', visibleSheet: 'NGÀY LỄ NGHỈ', dateSqrefs: ['B5:B100', 'C5:C100'], timeSqref: null },
      { key: 'leads', visibleSheet: 'KHÁCH HỌC THỬ', dateSqrefs: ['G5:G150'], timeSqref: 'H5:H150' },
    ];

    const buffers = {};
    for (const spec of moduleSpecs) {
      const buf = await buildTemplateWorkbookBuffer(spec.key);
      buffers[spec.key] = buf;
      const outPath = path.join(tmpDir, `tpl-${spec.key}.xlsx`);
      fs.writeFileSync(outPath, buf);

      const pyOut = execFileSync(
        'python',
        [
          '-c',
          `import json, openpyxl, sys, zipfile, xml.etree.ElementTree as ET
ECMA_ORDER = [
  'sheetPr','dimension','sheetViews','sheetFormatPr','cols','sheetData','sheetCalcPr',
  'sheetProtection','protectedRanges','scenarios','autoFilter','sortState','dataConsolidate',
  'customSheetViews','mergeCells','phoneticPr','conditionalFormatting','dataValidations',
  'hyperlinks','printOptions','pageMargins','pageSetup','headerFooter','rowBreaks','colBreaks',
  'customProperties','cellWatches','ignoredErrors','smartTags','drawing','legacyDrawing','extLst'
]
with zipfile.ZipFile(sys.argv[1]) as zf:
  for nm in sorted(zf.namelist()):
    if nm.startswith('xl/worksheets/') and nm.endswith('.xml'):
      root = ET.fromstring(zf.read(nm))
      tags = [c.tag.split('}')[-1] for c in root]
      idxs = [ECMA_ORDER.index(t) for t in tags]
      assert idxs == sorted(idxs), f'Invalid ECMA-376 order in {nm}: {tags}'
wb = openpyxl.load_workbook(sys.argv[1], data_only=False)
visible = [ws.title for ws in wb.worksheets if ws.sheet_state == 'visible']
hidden = [ws.title for ws in wb.worksheets if ws.sheet_state == 'hidden']
ws = wb[visible[0]]
dvs = {str(dv.sqref): {'type': dv.type, 'operator': dv.operator, 'formula1': dv.formula1, 'formula2': dv.formula2} for dv in ws.data_validations.dataValidation}
sample_date_cells = {}
for coord in ['D5', 'L5', 'V5', 'B5', 'G5']:
  c = ws[coord]
  sample_date_cells[coord] = {'num_fmt': c.number_format, 'val_type': type(c.value).__name__}
print(json.dumps({'visible': visible, 'hidden': hidden, 'dvs': dvs, 'sample_date_cells': sample_date_cells}, ensure_ascii=False))`,
          outPath,
        ],
        { encoding: 'utf8' }
      );
      const parsed = JSON.parse(pyOut);
      assert.deepEqual(parsed.visible, [spec.visibleSheet], `Module ${spec.key} should show only 1 visible sheet`);
      assert.deepEqual(parsed.hidden, ['TRA CỨU'], `Module ${spec.key} should hide TRA CỨU lookup sheet`);
      for (const dRef of spec.dateSqrefs) {
        assert.ok(parsed.dvs[dRef], `Module ${spec.key} missing date validation on ${dRef}`);
        assert.equal(parsed.dvs[dRef].type, 'date');
        assert.equal(parsed.dvs[dRef].operator, 'between');
      }
      if (spec.timeSqref) {
        assert.ok(parsed.dvs[spec.timeSqref], `Module ${spec.key} missing time dropdown on ${spec.timeSqref}`);
        assert.equal(parsed.dvs[spec.timeSqref].type, 'list');
      }
      if (spec.key === 'students') {
        assert.equal(parsed.sample_date_cells.D5.num_fmt, 'dd/mm/yyyy');
        assert.equal(parsed.sample_date_cells.V5.num_fmt, 'dd/mm/yyyy');
      }
      if (spec.key === 'curriculums') {
        assert.equal(parsed.sample_date_cells.D5.num_fmt, 'dd/mm/yyyy');
      }
      if (spec.key === 'holidays') {
        assert.equal(parsed.sample_date_cells.B5.num_fmt, 'dd/mm/yyyy');
      }
      if (spec.key === 'leads') {
        assert.equal(parsed.sample_date_cells.G5.num_fmt, 'dd/mm/yyyy');
      }
    }

    // Wrong-module protection: uploading teachers file into students module must throw clear error
    await assert.rejects(
      () => importStudentsFromExcelBuffer(buffers.teachers, { module: 'students' }),
      /không đúng mẫu Học viên/i
    );
    await assert.rejects(
      () => importStudentsFromExcelBuffer(buffers.students, { module: 'holidays' }),
      /không đúng mẫu Ngày lễ nghỉ/i
    );

    // 1. Round-trip import: Students (with Excel serial date & numeric time fraction)
    {
      const wb = XLSX.read(buffers.students, { type: 'buffer' });
      const ws = wb.Sheets['DS HỌC VIÊN'];
      ws['B6'] = { t: 's', v: 'Chi' };
      ws['C6'] = { t: 's', v: 'Phạm Lan Chi' };
      ws['D6'] = { t: 'n', v: 43101 }; // 2018-01-01 Excel serial
      ws['I6'] = { t: 's', v: 'HP 1A' };
      ws['K6'] = { t: 's', v: 'Nhóm' };
      ws['P6'] = { t: 's', v: '2,4' };
      ws['Q6'] = { t: 'n', v: 18 / 24 }; // 18:00 numeric Excel time -> 18:00-19:00
      ws['T6'] = { t: 'n', v: 24 };
      ws['V6'] = { t: 'n', v: 46374 }; // 2026-12-18 Excel serial
      const res = await importStudentsFromExcelBuffer(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }), { module: 'students' });
      assert.equal(res.importedStudents, 1);
      const st = db.prepare("SELECT * FROM students WHERE full_name = 'Phạm Lan Chi'").get();
      assert.equal(st.dob, '2018-01-01');
      assert.equal(st.birth_year, 2018);
      const enr = db.prepare('SELECT * FROM enrollments WHERE student_id = ?').get(st.id);
      assert.equal(enr.start_date, '2026-12-18');
      assert.equal(enr.study_time, '18:00-19:00');
    }

    // 2. Round-trip import: Courses
    {
      const wb = XLSX.read(buffers.courses, { type: 'buffer' });
      const ws = wb.Sheets['KHÓA HỌC'];
      ws['B6'] = { t: 's', v: 'Âm nhạc' };
      ws['C6'] = { t: 's', v: 'Guitar' };
      ws['D6'] = { t: 's', v: "Cá nhân 30'" };
      ws['E6'] = { t: 's', v: 'CB1' };
      ws['F6'] = { t: 's', v: 'Guitar CB1_CN30_12b' };
      ws['G6'] = { t: 'n', v: 12 };
      ws['H6'] = { t: 'n', v: 2800000 };
      ws['J6'] = { t: 'n', v: 30 };
      const res = await importStudentsFromExcelBuffer(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }), { module: 'courses' });
      assert.equal(res.importedCourses, 1);
      const row = db.prepare("SELECT * FROM courses WHERE name = 'Guitar CB1_CN30_12b'").get();
      assert.equal(row.price, 2800000);
    }

    // 3. Round-trip import: Teachers
    {
      const wb = XLSX.read(buffers.teachers, { type: 'buffer' });
      const ws = wb.Sheets['GIÁO VIÊN'];
      ws['B6'] = { t: 's', v: 'Thầy Nguyễn Hoàng Nam' };
      ws['C6'] = { t: 's', v: 'Thầy Nam' };
      ws['D6'] = { t: 's', v: 'Âm nhạc' };
      ws['E6'] = { t: 's', v: 'Guitar' };
      ws['F6'] = { t: 's', v: '0909888777' };
      ws['H6'] = { t: 's', v: 'Thứ 3, 5, 7' };
      ws['J6'] = { t: 's', v: 'Theo tiết' };
      ws['K6'] = { t: 'n', v: 150000 };
      const res = await importStudentsFromExcelBuffer(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }), { module: 'teachers' });
      assert.equal(res.importedTeachers, 1);
      const row = db.prepare("SELECT * FROM teachers WHERE short_name = 'Thầy Nam'").get();
      assert.equal(row.rate_amount, 150000);
    }

    // 4. Round-trip import: Curriculums (with Excel serial date)
    {
      const wb = XLSX.read(buffers.curriculums, { type: 'buffer' });
      const ws = wb.Sheets['GIÁO TRÌNH'];
      ws['B6'] = { t: 's', v: 'Guitar Method Book 1' };
      ws['C6'] = { t: 's', v: 'Âm nhạc' };
      ws['D6'] = { t: 'n', v: 46374 }; // 2026-12-18
      ws['E6'] = { t: 'n', v: 90000 };
      ws['F6'] = { t: 'n', v: 140000 };
      ws['G6'] = { t: 'n', v: 15 };
      ws['H6'] = { t: 'n', v: 3 };
      ws['I6'] = { t: 'n', v: 12 };
      const res = await importStudentsFromExcelBuffer(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }), { module: 'curriculums' });
      assert.equal(res.importedCurriculums, 1);
      const row = db.prepare("SELECT * FROM curriculums WHERE name = 'Guitar Method Book 1'").get();
      assert.equal(row.import_date, '2026-12-18');
      assert.equal(row.stock, 12);
    }

    // 5. Round-trip import: Holidays (with Excel serial date range: start -> end)
    {
      const wb = XLSX.read(buffers.holidays, { type: 'buffer' });
      const ws = wb.Sheets['NGÀY LỄ NGHỈ'];
      ws['B6'] = { t: 'n', v: 46507 }; // 2027-04-30
      ws['C6'] = { t: 'n', v: 46509 }; // 2027-05-02
      ws['D6'] = { t: 's', v: 'Lễ 30/4 - 1/5' };
      ws['E6'] = { t: 's', v: 'Tất cả' };
      const res = await importStudentsFromExcelBuffer(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }), { module: 'holidays' });
      assert.equal(res.importedHolidays, 3);
      const rows = db.prepare("SELECT holiday_date, name FROM holidays WHERE holiday_date BETWEEN '2027-04-30' AND '2027-05-02' ORDER BY holiday_date ASC").all();
      assert.deepEqual(
        rows.map((r) => r.holiday_date),
        ['2027-04-30', '2027-05-01', '2027-05-02']
      );
      assert.equal(rows[0].name, 'Lễ 30/4 - 1/5');
    }

    // 6. Round-trip import: Leads (with Excel serial date & time slot)
    {
      const wb = XLSX.read(buffers.leads, { type: 'buffer' });
      const ws = wb.Sheets['KHÁCH HỌC THỬ'];
      ws['B6'] = { t: 's', v: 'Anh Hoàng Tuấn' };
      ws['C6'] = { t: 's', v: '0912345678' };
      ws['E6'] = { t: 's', v: 'Piano' };
      ws['G6'] = { t: 'n', v: 46380 }; // 2026-12-24
      ws['H6'] = { t: 's', v: '18:00-19:00' };
      ws['I6'] = { t: 's', v: 'Zalo' };
      ws['J6'] = { t: 's', v: 'Đã hẹn học thử' };
      const res = await importStudentsFromExcelBuffer(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }), { module: 'leads' });
      assert.ok(res.importedLeads >= 1);
      const row = db.prepare("SELECT * FROM leads WHERE phone = '0912345678'").get();
      assert.equal(row.status, 'Đã hẹn học thử');
      assert.match(row.note, /2026-12-24/);
      assert.match(row.note, /18:00-19:00/);
    }
  } finally {
    closeDb();
    db.close();
    if (prevEnv === undefined) delete process.env.CENTER_DB_PATH;
    else process.env.CENTER_DB_PATH = prevEnv;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Mid-course group join counts full student sessions forward from join date & first-package renewal tracking works end-to-end', async () => {
  // 1. Pure group-class grouping & late-joiner schedule math
  const running = buildActiveGroupClasses([
    {
      id: 101,
      student_id: 1,
      student_name: 'Tâm An',
      status: 'Đang học',
      branch_id: 1,
      teacher_id: 2,
      teacher_name: 'Sr Mỹ Anh',
      department: 'Âm nhạc',
      subject: 'Piano',
      class_format: 'Nhóm',
      study_days: '2,4',
      study_time: '17:00-18:00',
      room: 'Phòng Piano 1',
      start_date: '2026-12-02',
      expected_end_date: '2027-01-13',
      used_sessions: 4,
      total_sessions: 12,
      remaining_sessions: 8,
    },
    {
      id: 102,
      student_id: 2,
      student_name: 'Minh Khôi',
      status: 'Đang học',
      branch_id: 1,
      teacher_id: 2,
      teacher_name: 'Sr Mỹ Anh',
      department: 'Âm nhạc',
      subject: 'Piano',
      class_format: 'Nhóm',
      study_days: '2,4',
      study_time: '17:00-18:00',
      room: 'Phòng Piano 1',
      start_date: '2026-12-07',
      expected_end_date: '2027-01-18',
      used_sessions: 3,
      total_sessions: 12,
      remaining_sessions: 9,
    },
    {
      id: 103,
      student_id: 3,
      student_name: 'Gia Huy',
      status: 'Đang học',
      branch_id: 1,
      teacher_id: 2,
      teacher_name: 'Sr Mỹ Anh',
      department: 'Âm nhạc',
      subject: 'Piano',
      class_format: "Cá nhân 30'", // Individual class must NOT appear as a joinable group
      study_days: '3,5',
      study_time: '18:00-18:30',
      room: 'Phòng Piano 1',
      start_date: '2026-12-01',
      expected_end_date: '2027-01-12',
      used_sessions: 2,
      total_sessions: 12,
      remaining_sessions: 10,
    },
  ]);

  assert.equal(running.length, 1);
  assert.equal(running[0].memberCount, 2);
  assert.equal(running[0].groupStartDate, '2026-12-02');
  assert.equal(running[0].groupSessionsElapsed, 4);

  // Late joiner enters on 2026-12-16 with their OWN 12-session package (despite group already running 4 sessions)
  const plan = previewMidGroupJoinPlan({
    groupStartDate: running[0].groupStartDate,
    groupSessionsElapsed: running[0].groupSessionsElapsed,
    studyDays: running[0].study_days,
    joinDate: '2026-12-16',
    totalSessions: 12,
    holidays: ['2026-12-25', '2027-01-01'],
  });
  assert.equal(plan.joinedAfterGroupStarted, true);
  assert.equal(plan.totalSessions, 12);
  assert.equal(plan.sessionCountPlanned, 12);
  // 2026-12-16 (Wed) counting 12 Mon/Wed sessions forward lands on 2027-01-25 (later than original group's 2027-01-13!)
  assert.equal(plan.expectedEndDate, '2027-01-25');
  assert.ok(plan.expectedEndDate > running[0].groupLatestEndDate);

  // 2. Database schema, package_no, mid-group join columns, renewal status & message builder
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'happyday-group-ren-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const prevEnv = process.env.CENTER_DB_PATH;
  process.env.CENTER_DB_PATH = dbPath;
  closeDb();
  const db = initDatabase(dbPath);
  try {
    const st = db.prepare("SELECT id, full_name, parent_name, portal_token FROM students WHERE code = 'HV001'").get();
    const firstEnr = db.prepare('SELECT * FROM enrollments WHERE student_id = ? ORDER BY id ASC LIMIT 1').get(st.id);
    assert.equal(Number(firstEnr.package_no), 1);

    // Mark joined_existing_group + renewal notified -> renewed and check Parent Portal reflects it
    db.prepare(
      `UPDATE enrollments
       SET joined_existing_group = 1, group_ref_start_date = '2026-11-15',
           renewal_status = 'notified', renewal_notified_at = '2026-12-18',
           renewal_note = 'Đã báo gói đầu 24b'
       WHERE id = ?`
    ).run(firstEnr.id);

    const portal = await getParentPortalData(st.portal_token);
    const pEnr = portal.enrollments.find((e) => e.id === firstEnr.id);
    assert.equal(Number(pEnr.package_no), 1);
    assert.equal(Number(pEnr.joined_existing_group), 1);
    assert.equal(pEnr.group_ref_start_date, '2026-11-15');
    assert.equal(pEnr.renewal_status, 'notified');

    const msg = buildFirstPackageRenewalMessage({
      studentName: st.full_name,
      parentName: st.parent_name,
      courseName: pEnr.course_name,
      packageNo: 1,
      usedSessions: 9,
      totalSessions: 12,
      remainingSessions: 3,
      startDate: '2026-12-16',
      expectedEndDate: '2027-01-25',
      joinedExistingGroup: true,
      groupRefStartDate: '2026-12-02',
      nextCourseName: 'SC1 & SC2_N_24b',
      nextSessions: 24,
      nextFee: 3500000,
      portalUrl: `https://happydays.vn/parent/${st.portal_token}`,
    });
    assert.match(msg, /GÓI ĐẦU/i);
    assert.match(msg, /tính đủ trọn gói 12 buổi riêng/i);
    assert.match(msg, /SC1 & SC2_N_24b/);
    assert.match(msg, /3\.500\.000 đ/);
    assert.match(msg, /gia hạn/i);

    // 3. Consecutive renewal package on the SAME student/days/time/room after previous package ends must NOT conflict
    assert.equal(nextStudyDateAfter('2026-12-28', '2,4'), '2026-12-30');
    const existingPkg1 = [
      {
        id: 2,
        student_id: 4,
        student_name: 'Huỳnh Tấn Đạt',
        course_name: 'SC1 & SC2_N_8b',
        class_format: 'Nhóm',
        study_days: '2,4',
        study_time: '17:00-18:00',
        teacher_id: 1,
        room: 'Phòng Piano 1',
        start_date: '2026-12-02',
        expected_end_date: '2026-12-28',
        status: 'Đang học',
      },
    ];
    const noConflictRenewal = findScheduleConflicts(existingPkg1, {
      student_id: 4,
      teacher_id: 1,
      room: 'Phòng Piano 1',
      study_days: '2,4',
      study_time: '17:00-18:00',
      start_date: '2026-12-30',
      expected_end_date: '2027-03-24',
    });
    assert.equal(noConflictRenewal.length, 0);

    // Overlapping date range BEFORE 2026-12-28 MUST still be flagged as sameStudent conflict
    const realOverlap = findScheduleConflicts(existingPkg1, {
      student_id: 4,
      teacher_id: 1,
      room: 'Phòng Piano 1',
      study_days: '2,4',
      study_time: '17:00-18:00',
      start_date: '2026-12-21',
      expected_end_date: '2027-03-15',
    });
    assert.equal(realOverlap.length, 1);
    assert.equal(realOverlap[0].sameStudent, true);
    assert.equal(realOverlap[0].expected_end_date, '2026-12-28');
  } finally {
    closeDb();
    db.close();
    if (prevEnv === undefined) delete process.env.CENTER_DB_PATH;
    else process.env.CENTER_DB_PATH = prevEnv;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Fast native OOXML reader & single-transaction student Excel import handles real-world workbook cleanly', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'happyday-fast-xlsx-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const prevEnv = process.env.CENTER_DB_PATH;
  process.env.CENTER_DB_PATH = dbPath;
  closeDb();

  const db = initDatabase(dbPath);
  try {
    db.exec('DELETE FROM invoices; DELETE FROM curriculum_history; DELETE FROM enrollments; DELETE FROM students; DELETE FROM teachers;');
    const prodTeachers = [
      ['Sr Mỹ Anh', 'Sr Mỹ Anh'],
      ['Sr Thúy Hà', 'Sr Thúy Hà'],
      ['Ngọc Bích', 'Sr Ngọc Bích'],
      ['Cô Hưởng', 'Cô Hưởng'],
      ['Thầy Khoa', 'Thầy Khoa'],
      ['Thầy Khôi', 'Thầy Khôi'],
      ['Sr Kim Loan', 'Sr Kim Loan'],
    ];
    for (const [full, short] of prodTeachers) {
      db.prepare('INSERT INTO teachers (full_name, short_name, department, branch_id) VALUES (?, ?, ?, 1)').run(full, short, 'Âm nhạc');
    }
    await ensurePianoCatalogSynced(db, { force: true });

    const tplBuf = await buildTemplateWorkbookBuffer('students');
    const wb = XLSX.read(tplBuf, { type: 'buffer' });
    const ws = wb.Sheets['DS HỌC VIÊN'];

    const rows = [
      [5, 'An', 'Trần Hồng An', 42129, 2015, 'Chị Ngọc', 977717300, 'Piano', 'Adv 3B', 'CB2', 'Nhóm', 'Nam', '', 'Cô Hưởng', '2,4', '19:00-20:00', 'CB2 & CB3_N_24b', 157500, 24, 3780000, 46384],
      [6, 'An', 'Nguyễn Cát Bảo  An', 44178, 2020, 'Chị Hoàn ', '0975 533 908', 'Piano', 'Adv 1', 'SC2', 'Nhóm', 'Nữ', 'Công giáo', 'Thầy Khoa', '2,4', '18:00-19:00', 'SC1 & SC2_N_24b', 145833, 24, 3500000, 46384],
      [7, 'An', 'Tô Nhã An', 42402, 2016, ' AnhTô Bình', 933639456, 'Piano', 'Adv 1', 'SC2', 'Nhóm', 'Nữ', 'Công giáo', 'Minh Khôi', '2,4', '19:00-20:00', 'SC1 & SC2_N_24b', 145833, 24, 3500000, 46386],
      [8, 'An', 'Lê Nguyễn Khánh An', 42696, 2016, 'Chị Thủy', 987152598, 'Piano', 'Acc 1A', 'SC1', 'Nhóm', 'Nữ', 'Công giáo', 'Cô Hưởng', '3,5', '18:00-19:00', 'SC1 & SC2_N_24b', 145833, 24, 3500000, 46385],
      [9, 'An', 'Nguyễn Minh  An', 42797, 2017, ' Chị Mai Hương ', 989250709, 'Piano', 'Adv 1', 'SC2', 'Nhóm', 'Nữ', '', 'Cô Thiện', '3,5', '19:00-20:00', 'SC1 & SC2_N_24b', 145833, 24, 3500000, 46378],
      [10, 'An', 'Khuất Hà An', 43416, 2018, ' Chị Tuyết Hậu', 985149596, 'Piano', 'Adv 2B', 'SC3', 'Nhóm', 'Nữ', 'Công giáo', 'Cô Hưởng', '3,5', '19:00-20:00', 'SC3 & CB1_N_24b', 152083, 24, 3650000, 46385],
    ];
    for (const [r, short, full, dob, year, parent, phone, subj, curr, lvl, fmt, gender, rel, teacher, days, time, course, perSess, sess, tuition, start] of rows) {
      ws[`A${r}`] = { t: 'n', v: r - 4 };
      ws[`B${r}`] = { t: 's', v: short };
      ws[`C${r}`] = { t: 's', v: full };
      ws[`D${r}`] = { t: 'n', v: dob };
      ws[`E${r}`] = { t: 'n', v: year };
      ws[`F${r}`] = { t: 's', v: parent };
      ws[`G${r}`] = typeof phone === 'number' ? { t: 'n', v: phone } : { t: 's', v: phone };
      ws[`H${r}`] = { t: 's', v: subj };
      ws[`I${r}`] = { t: 's', v: curr };
      ws[`J${r}`] = { t: 's', v: lvl };
      ws[`K${r}`] = { t: 's', v: fmt };
      ws[`M${r}`] = { t: 's', v: rel };
      ws[`N${r}`] = { t: 's', v: gender };
      ws[`O${r}`] = { t: 's', v: teacher };
      ws[`P${r}`] = { t: 's', v: days };
      ws[`Q${r}`] = { t: 's', v: time };
      ws[`R${r}`] = { t: 's', v: course };
      ws[`S${r}`] = { t: 'n', v: perSess };
      ws[`T${r}`] = { t: 'n', v: sess };
      ws[`U${r}`] = { t: 'n', v: tuition };
      ws[`V${r}`] = { t: 'n', v: start };
    }

    const userBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx', compression: true });
    const res = await importStudentsFromExcelBuffer(userBuf, { module: 'students', allowTeachers: true });
    assert.equal(res.importedStudents, 6);
    assert.equal(res.importedEnrollments, 6);
    assert.ok(Array.isArray(res.warnings) && res.warnings.some((w) => w.includes('Cô Thiện')));

    const imported = db.prepare(`
      SELECT s.code, s.full_name, s.dob, s.parent_phone, e.course_name, e.level, e.final_fee, e.study_days, e.study_time, e.start_date, t.short_name as teacher_name
      FROM students s
      LEFT JOIN enrollments e ON e.student_id = s.id
      LEFT JOIN teachers t ON t.id = e.teacher_id
      ORDER BY s.id ASC
    `).all();
    assert.equal(imported.length, 6);
    assert.equal(imported[0].full_name, 'Trần Hồng An');
    assert.equal(imported[0].course_name, 'CB2 & CB3_N_24b');
    assert.equal(imported[0].final_fee, 3780000);
    assert.equal(imported[0].teacher_name, 'Cô Hưởng');
    assert.equal(imported[1].full_name, 'Nguyễn Cát Bảo An');
    assert.equal(imported[1].dob, '2020-12-13');
    assert.equal(imported[1].parent_phone, '0975533908');
    assert.equal(imported[2].teacher_name, 'Thầy Khôi');
    assert.equal(imported[3].parent_phone, '0987152598');
    assert.equal(imported[4].full_name, 'Nguyễn Minh An');
    assert.equal(imported[4].teacher_name, null);
    assert.equal(imported[5].course_name, 'SC3 & CB1_N_24b');
  } finally {
    closeDb();
    db.close();
    if (prevEnv === undefined) delete process.env.CENTER_DB_PATH;
    else process.env.CENTER_DB_PATH = prevEnv;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Upgraded styled Excel exports (full report, filtered 40-col student list, payroll) include executive styling, totals, and complete student info', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'happyday-exports-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const prevEnv = process.env.CENTER_DB_PATH;
  process.env.CENTER_DB_PATH = dbPath;
  closeDb();

  const db = initDatabase(dbPath);
  try {
    // 1. Full 5-sheet report export
    const fullBuf = await buildExcelWorkbookBuffer();
    assert.ok(fullBuf.length > 2000);
    const fullWb = XLSX.read(fullBuf, { type: 'buffer' });
    assert.deepEqual(fullWb.SheetNames, ['TỔNG QUAN', 'DS HỌC VIÊN', 'HỌC PHÍ CÔNG NỢ', 'KHO GIÁO TRÌNH', 'ĐIỂM DANH']);

    const hvMatrix = XLSX.utils.sheet_to_json(fullWb.Sheets['DS HỌC VIÊN'], { header: 1, defval: '' });
    assert.equal(hvMatrix[3].length, 40);
    for (const col of ['MÃ HV', 'HỌ VÀ TÊN HV', 'NGÀY SINH', 'TÊN PHỤ HUYNH', 'ĐIỆN THOẠI', 'GIÁO TRÌNH', 'GÓI HỌC', 'PHÒNG HỌC', 'NGHỈ PHÉP', 'VẮNG KP', 'HỌC BÙ', 'HP / BUỔI', 'MỨC HP', 'GIẢM HP', 'THÀNH TIỀN', 'ĐÃ THU', 'CÔNG NỢ', 'CÁC CUỘC THI & CHỨNG CHỈ', 'GHI CHÚ']) {
      assert.ok(hvMatrix[3].includes(col), `Missing column ${col} in full report DS HỌC VIÊN`);
    }
    const lastHvRow = hvMatrix[hvMatrix.length - 1];
    assert.match(String(lastHvRow[3]), /TỔNG CỘNG/);

    // 2. Filtered student export (40 columns + TỔNG HỢP sheet)
    const students = await getEnrichedStudentsForUser(db, { role: 'admin', permissions: {} }, {});
    const filteredBuf = buildFilteredStudentsExcelBuffer(students);
    const filteredWb = XLSX.read(filteredBuf, { type: 'buffer' });
    assert.deepEqual(filteredWb.SheetNames, ['DS HOC VIEN', 'TỔNG HỢP']);
    const filteredRows = XLSX.utils.sheet_to_json(filteredWb.Sheets['DS HOC VIEN']);
    assert.equal(filteredRows.length, students.length);
    assert.ok('GÓI HỌC' in filteredRows[0]);
    assert.ok('PHÒNG HỌC' in filteredRows[0]);
    assert.ok('NGHỈ PHÉP' in filteredRows[0]);
    assert.ok('HP / BUỔI' in filteredRows[0]);
    assert.ok('ĐÃ THU' in filteredRows[0]);
    assert.ok('TRẠNG THÁI KHÓA' in filteredRows[0]);

    // 3. Payroll export (summary + per-teacher detail sheets)
    const monthYm = new Date().toISOString().slice(0, 7);
    const payrollBuf = await buildPayrollWorkbookBuffer(monthYm);
    const payrollWb = XLSX.read(payrollBuf, { type: 'buffer' });
    assert.equal(payrollWb.SheetNames[0], 'TỔNG HỢP LƯƠNG GV');
    assert.ok(payrollWb.SheetNames.length >= 2);
    const sumMatrix = XLSX.utils.sheet_to_json(payrollWb.Sheets['TỔNG HỢP LƯƠNG GV'], { header: 1, defval: '' });
    assert.ok(sumMatrix[3].includes('THỰC NHẬN'));
    assert.match(String(sumMatrix[sumMatrix.length - 1][1]), /TỔNG QUỸ LƯƠNG/);
  } finally {
    closeDb();
    db.close();
    if (prevEnv === undefined) delete process.env.CENTER_DB_PATH;
    else process.env.CENTER_DB_PATH = prevEnv;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Bulk recalculateAllActiveEnrollments shifts 160+ enrollments in one transaction and uses Postgres UNNEST bulk updates', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'happyday-recalc-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const rawDb = initDatabase(dbPath);
  try {
    const asyncDb = wrapSqliteDb(rawDb);
    const student = await asyncDb.get('SELECT id FROM students LIMIT 1');
    const branch = await asyncDb.get('SELECT id FROM branches LIMIT 1');

    // Clear seeded holidays so expected_end_date assertion is deterministic
    await asyncDb.run('DELETE FROM holidays');

    // Insert 160 active Friday enrollments starting 2026-12-04 (30 sessions -> ends 2027-06-25 without holiday)
    await asyncDb.transaction(async (tx) => {
      for (let i = 0; i < 160; i += 1) {
        await tx.run(
          `INSERT INTO enrollments (
            student_id, branch_id, department, subject, class_format, course_name,
            total_sessions, remaining_sessions, study_days, study_time, start_date, expected_end_date, status
          ) VALUES (?, ?, 'Âm nhạc', 'Piano', 'Cá nhân', 'Piano Test', 30, 30, '6', '17:00-18:00', '2026-12-04', '2027-06-25', 'Đang học')`,
          student.id,
          branch.id
        );
      }
    });

    // Add holiday on Friday 2026-12-25 inside a nested transaction (same pattern as POST /api/holidays)
    const recalcResult = await asyncDb.transaction(async (tx) => {
      await tx.run(
        "INSERT INTO holidays (holiday_date, name, branch_id) VALUES ('2026-12-25', 'Lễ Giáng Sinh', NULL) ON CONFLICT (holiday_date) DO UPDATE SET name = excluded.name"
      );
      return recalculateAllActiveEnrollmentsAsync(tx);
    });

    assert.ok(recalcResult.total >= 160);
    assert.ok(recalcResult.updated >= 160);

    const shiftedCount = (
      await asyncDb.get(
        "SELECT COUNT(*) as c FROM enrollments WHERE course_name = 'Piano Test' AND expected_end_date = '2027-07-02'"
      )
    ).c;
    assert.equal(shiftedCount, 160);

    // Verify Postgres dialect path runs strictly inside 1 transaction with <= 5 total queries (bulk UNNEST, no N+1)
    const pgQueries = [];
    let txCalls = 0;
    const fakePgEnrollments = Array.from({ length: 150 }, (_, idx) => ({
      id: idx + 1,
      branch_id: 1,
      start_date: '2026-12-04',
      study_days: '6',
      total_sessions: 30,
      used_sessions: 0,
      excused_sessions: 0,
      absent_sessions: 0,
      makeup_sessions: 0,
      remaining_sessions: 30,
      expected_end_date: '2027-06-25',
      status: 'Đang học',
    }));
    const fakePgTx = {
      dialect: 'postgres',
      isAsyncDbAdapter: true,
      async all(sql) {
        pgQueries.push(sql);
        if (sql.includes('FROM enrollments')) return fakePgEnrollments;
        if (sql.includes('FROM holidays')) return [{ holiday_date: '2026-12-25', branch_id: null }];
        if (sql.includes('FROM attendance')) return [];
        return [];
      },
      async run(sql, ...params) {
        pgQueries.push({ sql, params });
        return { lastInsertRowid: 0, changes: 150 };
      },
      async transaction(fn) {
        return fn(this);
      },
    };
    const fakePgDb = {
      dialect: 'postgres',
      isAsyncDbAdapter: true,
      async transaction(fn) {
        txCalls += 1;
        return fn(fakePgTx);
      },
    };

    const pgRes = await recalculateAllActiveEnrollmentsAsync(fakePgDb);
    assert.equal(txCalls, 1);
    assert.equal(pgRes.total, 150);
    assert.equal(pgRes.updated, 150);
    assert.equal(pgQueries.length, 4); // 3 SELECTs + 1 bulk UNNEST UPDATE
    const bulkUpdate = pgQueries[3];
    assert.match(bulkUpdate.sql, /FROM UNNEST\(/i);
    assert.equal(bulkUpdate.params[0].length, 150);
    assert.equal(bulkUpdate.params[6][0], '2027-07-02');
    assert.equal(bulkUpdate.params[6][149], '2027-07-02');
    const convertedSql = convertPlaceholdersToPg(bulkUpdate.sql);
    assert.match(convertedSql, /\$1::bigint\[\]/);
    assert.match(convertedSql, /\$8::text\[\]/);
  } finally {
    rawDb.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Custom sessions & tuition mode in PUT /api/enrollments/[id] preserves custom 13-session package and syncs invoice without snapping to 24b', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'happyday-custom-enr-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const prevEnv = process.env.CENTER_DB_PATH;
  process.env.CENTER_DB_PATH = dbPath;
  closeDb();

  const rawDb = initDatabase(dbPath);
  try {
    const asyncDb = wrapSqliteDb(rawDb);
    const adminUser = await asyncDb.get("SELECT id, username, role, full_name FROM users WHERE role = 'admin' LIMIT 1");
    const token = createSessionToken(adminUser);
    const student = await asyncDb.get('SELECT id FROM students LIMIT 1');
    const teachers = await asyncDb.all('SELECT id FROM teachers ORDER BY id ASC LIMIT 2');
    const course = await asyncDb.get("SELECT id FROM courses WHERE name = 'SC1 & SC2_N_24b' LIMIT 1");

    const enrInfo = await asyncDb.run(
      `INSERT INTO enrollments (
        student_id, course_id, teacher_id, branch_id, department, subject, class_format, level,
        curriculum_name, course_name, is_custom_sessions, total_sessions, remaining_sessions,
        fee_per_session, tuition_fee, discount_amount, final_fee, study_days, study_time, room,
        start_date, expected_end_date, status
      ) VALUES (?, ?, ?, 1, 'Âm nhạc', 'Piano', 'Nhóm', 'SC2', 'Adv 1', 'SC1 & SC2_N_24b', 0, 13, 13, 146000, 1898000, 0, 1898000, '2,4', '19:10-20:10', '', '2026-12-07', '2027-01-18', 'Đang học')`,
      student.id,
      course ? course.id : null,
      teachers[0]?.id || null
    );
    const enrId = Number(enrInfo.lastInsertRowid);
    await asyncDb.run(
      `INSERT INTO invoices (invoice_no, student_id, enrollment_id, title, items_json, total_amount, paid_amount, due_date, course_start_date, course_end_date, status)
       VALUES ('HP-CUSTOM-1', ?, ?, 'Học phí SC1 & SC2_N_24b', '[{"name":"SC1 & SC2_N_24b","qty":1,"price":1898000}]', 1898000, 0, '2026-12-07', '2026-12-07', '2027-01-18', 'Chưa thu')`,
      student.id,
      enrId
    );

    const { PUT } = await import('../src/app/api/enrollments/[id]/route.js');

    // 1. Editing teacher in custom mode preserves 13 sessions & 1,898,000đ (does NOT snap to 24b / 3,500,000đ)
    const req1 = new Request(`http://localhost/api/enrollments/${enrId}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({
        teacher_id: teachers[1]?.id || teachers[0]?.id || null,
        study_days: '2,4',
        study_time: '19:10-20:10',
        room: '',
        course_name: 'SC1 & SC2_N_24b',
        class_format: 'Nhóm',
        level: 'SC2',
        curriculum_name: 'Adv 1',
        status: 'Đang học',
        start_date: '2026-12-07',
        is_custom_sessions: true,
        total_sessions: 13,
        fee_per_session: 146000,
        tuition_fee: 1898000,
        discount_amount: 0,
        auto_upgrade_course: false,
        sync_invoice: true,
      }),
    });
    const res1 = await PUT(req1, { params: Promise.resolve({ id: String(enrId) }) });
    assert.equal(res1.status, 200);
    const data1 = await res1.json();
    assert.equal(data1.enrollment.is_custom_sessions, 1);
    assert.equal(data1.enrollment.total_sessions, 13);
    assert.equal(data1.enrollment.final_fee, 1898000);
    assert.equal(data1.enrollment.expected_end_date, '2027-01-18');

    // 2. Freely updating to arbitrary 10 sessions & 1,550,000đ (with 50,000đ discount -> 1,500,000đ) syncs invoice accurately
    const req2 = new Request(`http://localhost/api/enrollments/${enrId}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({
        is_custom_sessions: true,
        total_sessions: 10,
        fee_per_session: 155000,
        tuition_fee: 1550000,
        discount_amount: 50000,
        auto_upgrade_course: false,
        sync_invoice: true,
      }),
    });
    const res2 = await PUT(req2, { params: Promise.resolve({ id: String(enrId) }) });
    assert.equal(res2.status, 200);
    const data2 = await res2.json();
    assert.equal(data2.enrollment.total_sessions, 10);
    assert.equal(data2.enrollment.remaining_sessions, 10);
    assert.equal(data2.enrollment.tuition_fee, 1550000);
    assert.equal(data2.enrollment.discount_amount, 50000);
    assert.equal(data2.enrollment.final_fee, 1500000);
    assert.equal(data2.invoiceSync.updated, true);
    assert.equal(data2.invoiceSync.totalAmount, 1500000);

    const inv = await asyncDb.get('SELECT total_amount, course_end_date FROM invoices WHERE enrollment_id = ?', enrId);
    assert.equal(inv.total_amount, 1500000);
    assert.equal(inv.course_end_date, data2.enrollment.expected_end_date);
  } finally {
    closeDb();
    rawDb.close();
    if (prevEnv === undefined) delete process.env.CENTER_DB_PATH;
    else process.env.CENTER_DB_PATH = prevEnv;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Holiday date ranges expand, group cleanly, shift enrollments via POST /api/holidays, and bulk delete via DELETE /api/holidays', async () => {
  // 1. Pure helper tests
  assert.deepEqual(expandHolidayDateRange('2027-02-05'), ['2027-02-05']);
  assert.deepEqual(expandHolidayDateRange('2027-02-05', '2027-02-07'), ['2027-02-05', '2027-02-06', '2027-02-07']);
  assert.throws(() => expandHolidayDateRange('2027-02-10', '2027-02-05'), /lớn hơn hoặc bằng/i);
  assert.throws(() => expandHolidayDateRange('2027-01-01', '2029-01-01'), /tối đa/i);

  const sampleRows = [
    { id: 1, holiday_date: '2027-02-05', name: 'Tết Nguyên Đán', branch_id: null },
    { id: 2, holiday_date: '2027-02-06', name: 'Tết Nguyên Đán', branch_id: null },
    { id: 3, holiday_date: '2027-02-07', name: 'Tết Nguyên Đán', branch_id: null },
    { id: 4, holiday_date: '2027-04-30', name: 'Lễ 30/4', branch_id: null },
    { id: 5, holiday_date: '2027-05-01', name: 'Quốc tế Lao động', branch_id: null },
  ];
  const grouped = groupHolidayRanges(sampleRows);
  assert.equal(grouped.length, 3);
  assert.deepEqual(grouped[0].ids, [1, 2, 3]);
  assert.equal(grouped[0].start_date, '2027-02-05');
  assert.equal(grouped[0].end_date, '2027-02-07');
  assert.equal(grouped[0].days, 3);
  assert.equal(formatHolidayRangeVN(grouped[0].start_date, grouped[0].end_date), '05/02/2027 → 07/02/2027');
  assert.equal(formatHolidayRangeVN(grouped[1].start_date, grouped[1].end_date), '30/04/2027');
  assert.equal(groupHolidayRangesClient(sampleRows).length, 3);

  // 2. End-to-end API tests
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'happy-days-holiday-range-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const prevEnv = process.env.CENTER_DB_PATH;
  process.env.CENTER_DB_PATH = dbPath;
  closeDb();
  const rawDb = initDatabase(dbPath);
  try {
    const asyncDb = wrapSqliteDb(rawDb);
    await asyncDb.run('DELETE FROM holidays');

    const admin = await asyncDb.get("SELECT id, username, role FROM users WHERE role = 'admin' LIMIT 1");
    const token = createSessionToken(admin);
    const student = await asyncDb.get('SELECT id FROM students LIMIT 1');
    const branch = await asyncDb.get('SELECT id FROM branches LIMIT 1');

    // Active enrollment: Mon/Wed starting 2027-02-01, 4 sessions -> Mon 01, Wed 03, Mon 08, Wed 10 (ends 2027-02-10)
    const ins = await asyncDb.run(
      `INSERT INTO enrollments (
        student_id, branch_id, department, subject, class_format, course_name,
        total_sessions, remaining_sessions, study_days, study_time, start_date, expected_end_date, status
      ) VALUES (?, ?, 'Âm nhạc', 'Piano', 'Cá nhân', 'Piano Holiday Test', 4, 4, '2,4', '17:00-18:00', '2027-02-01', '2027-02-10', 'Đang học')`,
      student.id,
      branch.id
    );
    const enrId = Number(ins.lastInsertRowid);

    const { GET, POST, DELETE } = await import('../src/app/api/holidays/route.js');

    // Invalid reversed range -> 400
    const badRes = await POST(
      new Request('http://localhost/api/holidays', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ start_date: '2027-02-12', end_date: '2027-02-08', name: 'Tết lỗi' }),
      })
    );
    assert.equal(badRes.status, 400);

    // Valid 5-day holiday range: Mon 2027-02-08 -> Fri 2027-02-12 (skips Mon 08 & Wed 10 -> shifts end date to Wed 2027-02-17)
    const postRes = await POST(
      new Request('http://localhost/api/holidays', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ start_date: '2027-02-08', end_date: '2027-02-12', name: 'Nghỉ Tết Nguyên Đán' }),
      })
    );
    assert.equal(postRes.status, 201);
    const postData = await postRes.json();
    assert.equal(postData.count, 5);
    assert.equal(postData.start_date, '2027-02-08');
    assert.equal(postData.end_date, '2027-02-12');

    const shiftedEnr = await asyncDb.get('SELECT expected_end_date FROM enrollments WHERE id = ?', enrId);
    assert.equal(shiftedEnr.expected_end_date, '2027-02-17');

    // GET lists all 5 days which group into 1 range
    const getRes = await GET(new Request('http://localhost/api/holidays', { headers: { authorization: `Bearer ${token}` } }));
    const getData = await getRes.json();
    assert.equal(getData.holidays.length, 5);
    const ranges = groupHolidayRanges(getData.holidays);
    assert.equal(ranges.length, 1);
    assert.equal(ranges[0].days, 5);

    // Bulk DELETE entire range -> enrollment shifts back to 2027-02-10
    const delRes = await DELETE(
      new Request('http://localhost/api/holidays', {
        method: 'DELETE',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ ids: ranges[0].ids }),
      })
    );
    assert.equal(delRes.status, 200);
    const delData = await delRes.json();
    assert.equal(delData.deleted, 5);

    const restoredEnr = await asyncDb.get('SELECT expected_end_date FROM enrollments WHERE id = ?', enrId);
    assert.equal(restoredEnr.expected_end_date, '2027-02-10');
  } finally {
    closeDb();
    rawDb.close();
    if (prevEnv === undefined) delete process.env.CENTER_DB_PATH;
    else process.env.CENTER_DB_PATH = prevEnv;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Flexible dynamic enrollment (POST /api/enrollments with is_custom_sessions) attaches to existing course with shorter sessions & auto-calculated fee', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'happy-days-flex-enr-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const prevEnv = process.env.CENTER_DB_PATH;
  process.env.CENTER_DB_PATH = dbPath;
  closeDb();
  const rawDb = initDatabase(dbPath);
  try {
    const asyncDb = wrapSqliteDb(rawDb);
    await asyncDb.run('DELETE FROM holidays');

    const admin = await asyncDb.get("SELECT id, username, role FROM users WHERE role = 'admin' LIMIT 1");
    const token = createSessionToken(admin);
    const branch = await asyncDb.get('SELECT id FROM branches LIMIT 1');
    const teacher = await asyncDb.get('SELECT id FROM teachers LIMIT 1');
    const existingCourse = await asyncDb.get("SELECT * FROM courses WHERE sessions_count >= 12 LIMIT 1");
    assert.ok(existingCourse, 'Seeded catalog course should exist');

    // Create a clean student with no conflicting enrollments
    const stuIns = await asyncDb.run(
      `INSERT INTO students (code, full_name, short_name, gender, branch_id, portal_token, status)
       VALUES ('HV-FLEX-01', 'Bé Minh Anh', 'Minh Anh', 'Nữ', ?, 'tok-flex-01', 'Đang học')`,
      branch.id
    );
    const studentId = Number(stuIns.lastInsertRowid);

    const { POST } = await import('../src/app/api/enrollments/route.js');

    // 1. Attach student to existing course with shorter 7 sessions, 1 day/week (Mon), 160,000đ/tiết, omitting tuition_fee -> auto-calculates 1,120,000đ
    const res1 = await POST(
      new Request('http://localhost/api/enrollments', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({
          student_id: studentId,
          course_id: existingCourse.id,
          course_name: existingCourse.name,
          department: existingCourse.department || 'Âm nhạc',
          subject: existingCourse.subject || 'Piano',
          class_format: 'Nhóm',
          curriculum_name: 'HP 1A',
          teacher_id: teacher.id,
          is_custom_sessions: true,
          auto_resolve_course: false,
          total_sessions: 7,
          fee_per_session: 160000,
          discount_amount: 20000,
          study_days: '2',
          study_time: '18:00-19:00',
          start_date: '2027-03-01', // Monday
          branch_id: branch.id,
          room: 'Phòng Piano 2',
          create_invoice: true,
        }),
      })
    );
    assert.equal(res1.status, 201);
    const data1 = await res1.json();
    assert.equal(data1.final_fee, 1100000); // 7 * 160,000 - 20,000
    assert.equal(data1.expected_end_date, '2027-04-12'); // 7 Mondays starting 2027-03-01

    const saved = await asyncDb.get('SELECT * FROM enrollments WHERE id = ?', data1.id);
    assert.equal(saved.is_custom_sessions, 1);
    assert.equal(saved.course_id, existingCourse.id);
    assert.equal(saved.total_sessions, 7);
    assert.equal(saved.remaining_sessions, 7);
    assert.equal(saved.fee_per_session, 160000);
    assert.equal(saved.tuition_fee, 1120000);
    assert.equal(saved.discount_amount, 20000);
    assert.equal(saved.final_fee, 1100000);

    const inv = await asyncDb.get('SELECT total_amount, course_end_date FROM invoices WHERE enrollment_id = ?', data1.id);
    assert.equal(inv.total_amount, 1100000);
    assert.equal(inv.course_end_date, '2027-04-12');
  } finally {
    closeDb();
    rawDb.close();
    if (prevEnv === undefined) delete process.env.CENTER_DB_PATH;
    else process.env.CENTER_DB_PATH = prevEnv;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
