// Pure-JS helpers for Group Class matching, mid-course group joining (counting student's own sessions
// forward from their join date), and First-Package / Renewal status metadata.

import { calculateCourseSchedule, parseStudyDays } from './schedule.mjs';
import { isIndividualClassFormat } from './piano-curriculum.mjs';

export const RENEWAL_STATUS_META = {
  '': {
    value: '',
    label: 'Chưa báo PH',
    shortLabel: 'Chưa báo',
    badgeClass: 'badge-neutral',
  },
  notified: {
    value: 'notified',
    label: 'Đã báo gói đầu — Chờ PH phản hồi',
    shortLabel: 'Đã báo PH',
    badgeClass: 'badge-warning',
  },
  renewed: {
    value: 'renewed',
    label: 'PH đồng ý gia hạn',
    shortLabel: 'PH đồng ý gia hạn',
    badgeClass: 'badge-success',
  },
  declined: {
    value: 'declined',
    label: 'PH chưa gia hạn / Tạm ngưng',
    shortLabel: 'Chưa gia hạn',
    badgeClass: 'badge-danger',
  },
};

export function getRenewalStatusMeta(status) {
  return RENEWAL_STATUS_META[String(status || '')] || RENEWAL_STATUS_META[''];
}

export function isGroupClassFormat(classFormat) {
  const fmt = String(classFormat || '').trim();
  if (!fmt) return false;
  return !isIndividualClassFormat(fmt);
}

function normalizeCompactDaysKey(studyDays) {
  const jsDays = parseStudyDays(studyDays);
  if (!jsDays.length) return String(studyDays || '').trim().toLowerCase();
  return jsDays.map((d) => (d === 0 ? 'CN' : String(d + 1))).join(',');
}

function normalizeTimeKey(studyTime) {
  return String(studyTime || '')
    .trim()
    .replace(/\s+/g, '')
    .replace(/–|—/g, '-')
    .toLowerCase();
}

/**
 * Groups active Nhóm / 2HV enrollments into distinct running group classes
 * so staff can pick an existing running group when adding a student mid-course.
 */
export function buildActiveGroupClasses(activeEnrollments = []) {
  const map = new Map();

  for (const enr of activeEnrollments || []) {
    if (enr.status && enr.status !== 'Đang học') continue;
    if (!isGroupClassFormat(enr.class_format)) continue;

    const daysKey = normalizeCompactDaysKey(enr.study_days);
    const timeKey = normalizeTimeKey(enr.study_time);
    const roomKey = String(enr.room || '').trim().toLowerCase();
    const key = [
      enr.branch_id || 1,
      enr.teacher_id || 0,
      daysKey,
      timeKey,
      roomKey,
      String(enr.class_format || 'Nhóm').trim().toLowerCase(),
      String(enr.subject || 'Piano').trim().toLowerCase(),
    ].join('|');

    if (!map.has(key)) {
      map.set(key, {
        groupKey: key,
        sampleEnrollmentId: enr.id,
        branch_id: enr.branch_id || 1,
        branch_name: enr.branch_name || '',
        department: enr.department || 'Âm nhạc',
        subject: enr.subject || 'Piano',
        class_format: enr.class_format || 'Nhóm',
        level: enr.level || '',
        curriculum_name: enr.curriculum_name || '',
        course_id: enr.course_id || null,
        course_name: enr.course_name || '',
        teacher_id: enr.teacher_id || null,
        teacher_name: enr.teacher_name || 'Chưa phân GV',
        study_days: enr.study_days || '2,4',
        study_time: enr.study_time || '17:00-18:00',
        room: enr.room || '',
        groupStartDate: enr.group_ref_start_date || enr.start_date || '',
        groupSessionsElapsed: Number(enr.used_sessions || 0),
        groupLatestEndDate: enr.expected_end_date || '',
        members: [],
      });
    }

    const grp = map.get(key);
    grp.members.push({
      enrollment_id: enr.id,
      student_id: enr.student_id,
      student_name: enr.student_name || enr.student_short_name || '',
      start_date: enr.start_date || '',
      expected_end_date: enr.expected_end_date || '',
      used_sessions: Number(enr.used_sessions || 0),
      total_sessions: Number(enr.total_sessions || 0),
      remaining_sessions: Number(enr.remaining_sessions || 0),
      package_no: Number(enr.package_no || 1),
    });

    const candidateStart = enr.group_ref_start_date || enr.start_date || '';
    if (candidateStart && (!grp.groupStartDate || candidateStart < grp.groupStartDate)) {
      grp.groupStartDate = candidateStart;
    }
    if (Number(enr.used_sessions || 0) > grp.groupSessionsElapsed) {
      grp.groupSessionsElapsed = Number(enr.used_sessions || 0);
    }
    if (enr.expected_end_date && (!grp.groupLatestEndDate || enr.expected_end_date > grp.groupLatestEndDate)) {
      grp.groupLatestEndDate = enr.expected_end_date;
    }
  }

  return Array.from(map.values())
    .map((grp) => ({
      ...grp,
      memberCount: grp.members.length,
    }))
    .sort((a, b) => {
      if (a.study_days !== b.study_days) return a.study_days.localeCompare(b.study_days);
      if (a.study_time !== b.study_time) return a.study_time.localeCompare(b.study_time);
      return b.memberCount - a.memberCount;
    });
}

/**
 * Computes a student's independent schedule when joining an existing running group mid-course.
 * Always counts UP the student's FULL `totalSessions` from their own `joinDate` on the group's `study_days`,
 * never deducting sessions that the group already ran before the student joined.
 */
export function previewMidGroupJoinPlan({
  groupStartDate = '',
  groupSessionsElapsed = 0,
  studyDays = '2,4',
  joinDate,
  totalSessions = 24,
  holidays = [],
}) {
  const safeSessions = Math.max(1, Number(totalSessions) || 1);
  const { sessionDates, expectedEndDate } = calculateCourseSchedule({
    startDate: joinDate,
    studyDays,
    totalSessions: safeSessions,
    holidays,
    excusedCount: 0,
  });

  const joinedAfterGroupStarted = Boolean(
    (groupStartDate && joinDate && joinDate > groupStartDate) || Number(groupSessionsElapsed || 0) > 0
  );

  return {
    startDate: joinDate,
    totalSessions: safeSessions,
    expectedEndDate,
    sessionCountPlanned: sessionDates.length,
    groupStartDate: groupStartDate || '',
    groupSessionsElapsed: Number(groupSessionsElapsed || 0),
    joinedAfterGroupStarted,
  };
}
