export function getPrimaryEnrollment(student) {
  const list = student?.enrollments || [];
  return list.find((e) => e.status === 'Đang học') || list[0] || null;
}

export function normalizeDayTokens(studyDays) {
  const raw = String(studyDays || '').trim().toUpperCase();
  if (!raw) return [];
  return raw
    .split(/[\s,;/|-]+/)
    .map((t) => t.replace(/^T(?=[2-7]$)/, '').trim())
    .filter(Boolean);
}

export function applyStudentFiltersAndSort(students, params = {}) {
  const {
    q = '',
    status = '',
    birth_year = '',
    subject = '',
    class_format = '',
    level = '',
    curriculum = '',
    religion = '',
    gender = '',
    teacher = '',
    study_days = '',
    has_discount = '',
    remaining_filter = '',
    sort_by = 'id',
    sort_dir = 'desc',
  } = params;

  const qLower = String(q || '').trim().toLowerCase();
  const studyDayQuery = String(study_days || '').trim().toUpperCase();

  const filtered = (students || []).filter((s) => {
    const e = getPrimaryEnrollment(s);

    if (status && s.status !== status) return false;
    if (birth_year && String(s.birth_year || '') !== String(birth_year)) return false;
    if (gender && String(s.gender || '').trim() !== String(gender).trim()) return false;
    if (religion) {
      const sRel = String(s.religion || '').trim() || 'Không';
      if (sRel !== religion) return false;
    }
    if (subject && String(e?.subject || '').trim() !== String(subject).trim()) return false;
    if (class_format && String(e?.class_format || '').trim() !== String(class_format).trim()) return false;
    if (level && String(e?.level || '').trim() !== String(level).trim()) return false;
    if (curriculum && String(e?.curriculum_name || '').trim() !== String(curriculum).trim()) return false;
    if (teacher && String(e?.teacher_name || '').trim() !== String(teacher).trim()) return false;

    if (studyDayQuery) {
      const tokens = normalizeDayTokens(e?.study_days);
      const rawDays = String(e?.study_days || '').trim().toUpperCase();
      if (rawDays !== studyDayQuery && !tokens.includes(studyDayQuery)) return false;
    }

    if (has_discount === 'yes' && !(Number(e?.discount_amount || 0) > 0)) return false;
    if (has_discount === 'no' && Number(e?.discount_amount || 0) > 0) return false;

    if (remaining_filter) {
      const rem = e ? Number(e.remaining_sessions ?? 0) : null;
      if (remaining_filter === '0' && rem !== 0) return false;
      if (remaining_filter === 'lte3' && (rem === null || rem > 3)) return false;
      if (remaining_filter === 'gt3' && (rem === null || rem <= 3)) return false;
    }

    if (qLower) {
      const hay = [
        s.code,
        s.full_name,
        s.short_name,
        s.birth_year,
        s.gender,
        s.religion,
        s.parent_name,
        s.parent_phone,
        s.competitions_certificates,
        ...(s.enrollments || []).map((en) =>
          `${en.subject} ${en.class_format} ${en.level} ${en.curriculum_name} ${en.course_name} ${en.teacher_name} ${en.study_days}`
        ),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(qLower)) return false;
    }

    return true;
  });

  const dir = sort_dir === 'asc' ? 1 : -1;
  const cmpStr = (a, b) => String(a || '').localeCompare(String(b || ''), 'vi', { numeric: true });
  const cmpNum = (a, b, fallback = 0) => (Number(a ?? fallback) - Number(b ?? fallback));

  const sorted = [...filtered].sort((a, b) => {
    const ea = getPrimaryEnrollment(a);
    const eb = getPrimaryEnrollment(b);

    switch (sort_by) {
      case 'code':
        return dir * cmpStr(a.code, b.code);
      case 'name':
        return dir * cmpStr(a.full_name, b.full_name);
      case 'birth_year':
        return dir * cmpNum(a.birth_year, b.birth_year, sort_dir === 'asc' ? 9999 : 0);
      case 'gender':
        return dir * cmpStr(a.gender, b.gender);
      case 'religion':
        return dir * cmpStr(a.religion || 'Không', b.religion || 'Không');
      case 'subject':
        return dir * cmpStr(ea?.subject, eb?.subject);
      case 'class_format':
        return dir * cmpStr(ea?.class_format, eb?.class_format);
      case 'level':
        return dir * cmpStr(ea?.level, eb?.level);
      case 'curriculum':
        return dir * cmpStr(ea?.curriculum_name, eb?.curriculum_name);
      case 'teacher':
        return dir * cmpStr(ea?.teacher_name, eb?.teacher_name);
      case 'study_days':
        return dir * cmpStr(ea?.study_days, eb?.study_days);
      case 'discount':
        return dir * cmpNum(ea?.discount_amount, eb?.discount_amount, 0);
      case 'remaining':
        return dir * cmpNum(ea?.remaining_sessions, eb?.remaining_sessions, sort_dir === 'asc' ? 9999 : -1);
      case 'end_date':
        return dir * cmpStr(ea?.expected_end_date || '9999-12-31', eb?.expected_end_date || '9999-12-31');
      case 'debt':
        return dir * cmpNum(a.debt_balance, b.debt_balance, 0);
      case 'status':
        return dir * cmpStr(a.status, b.status);
      case 'id':
      default:
        return dir * (Number(a.id) - Number(b.id));
    }
  });

  return sorted;
}

export function extractStudentFilterOptions(students) {
  const sets = {
    birth_year: new Set(),
    subject: new Set(),
    class_format: new Set(),
    level: new Set(),
    curriculum: new Set(),
    religion: new Set(),
    gender: new Set(),
    teacher: new Set(),
    study_days: new Set(),
  };

  for (const s of students || []) {
    if (s.birth_year) sets.birth_year.add(String(s.birth_year));
    if (s.gender) sets.gender.add(String(s.gender).trim());
    sets.religion.add(String(s.religion || '').trim() || 'Không');

    const e = getPrimaryEnrollment(s);
    if (e) {
      if (e.subject) sets.subject.add(String(e.subject).trim());
      if (e.class_format) sets.class_format.add(String(e.class_format).trim());
      if (e.level) sets.level.add(String(e.level).trim());
      if (e.curriculum_name) sets.curriculum.add(String(e.curriculum_name).trim());
      if (e.teacher_name) sets.teacher.add(String(e.teacher_name).trim());
      if (e.study_days) sets.study_days.add(String(e.study_days).trim());
    }
  }

  const sortVi = (arr) => arr.sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
  return {
    birth_years: Array.from(sets.birth_year).sort((a, b) => Number(a) - Number(b)),
    subjects: sortVi(Array.from(sets.subject)),
    class_formats: sortVi(Array.from(sets.class_format)),
    levels: sortVi(Array.from(sets.level)),
    curriculums: sortVi(Array.from(sets.curriculum)),
    religions: sortVi(Array.from(sets.religion)),
    genders: sortVi(Array.from(sets.gender)),
    teachers: sortVi(Array.from(sets.teacher)),
    study_days: sortVi(Array.from(sets.study_days)),
  };
}
