export function slugifyVN(input = '') {
  return String(input)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function normalizeVNPhone(phone = '') {
  const cleaned = String(phone).replace(/[\s.\-()]/g, '');
  if (cleaned.startsWith('+84')) return '0' + cleaned.slice(3);
  if (cleaned.startsWith('84') && cleaned.length >= 11) return '0' + cleaned.slice(2);
  return cleaned;
}

export function isValidVNPhone(phone = '') {
  const normalized = normalizeVNPhone(phone);
  return /^0(3|5|7|8|9)[0-9]{8}$/.test(normalized);
}

export function isValidEmail(email = '') {
  const val = String(email).trim();
  if (!val) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val);
}

export function divisionToDept(divisionId) {
  if (divisionId === 'am_nhac' || divisionId === 'Âm nhạc') return 'Âm nhạc';
  return 'Âm nhạc';
}

export function deptToDivision() {
  return 'am_nhac';
}

export function validateTrialLeadInput(payload = {}) {
  const honeypot = String(payload.website ?? payload.hp ?? '').trim();
  if (honeypot.length > 0) {
    return {
      ok: false,
      honeypotTriggered: true,
      errors: { form: 'Yêu cầu không hợp lệ.' },
    };
  }

  const name = String(payload.name || '').trim();
  const phoneRaw = String(payload.phone || '').trim();
  const phone = normalizeVNPhone(phoneRaw);
  const email = String(payload.email || '').trim();
  const divisionId = payload.divisionId === undefined ? 'am_nhac' : String(payload.divisionId).trim();
  const courseId = payload.courseId ? Number(payload.courseId) || String(payload.courseId).trim() : null;
  const ageNote = String(payload.ageNote || '').trim();
  const note = String(payload.note || '').trim();
  const consent = payload.consent === true || payload.consent === 'true' || payload.consent === 1 || payload.consent === 'on';
  const source = String(payload.source || 'website').trim().slice(0, 60);

  const errors = {};

  if (name.length < 2 || name.length > 100) {
    errors.name = 'Vui lòng nhập họ tên từ 2 đến 100 ký tự.';
  }

  if (!phoneRaw || !isValidVNPhone(phoneRaw)) {
    errors.phone = 'Số điện thoại Việt Nam chưa hợp lệ (ví dụ: 0909 759 026).';
  }

  if (email && !isValidEmail(email)) {
    errors.email = 'Địa chỉ email chưa đúng định dạng.';
  }

  if (divisionId !== 'am_nhac') {
    errors.divisionId = 'Vui lòng chọn chương trình Âm nhạc hợp lệ.';
  }

  if (ageNote.length > 80) {
    errors.ageNote = 'Thông tin độ tuổi không vượt quá 80 ký tự.';
  }

  if (note.length > 500) {
    errors.note = 'Ghi chú tối đa 500 ký tự.';
  }

  if (!consent) {
    errors.consent = 'Bạn cần đồng ý cho trung tâm liên hệ và xử lý thông tin đăng ký.';
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, honeypotTriggered: false, errors };
  }

  return {
    ok: true,
    honeypotTriggered: false,
    errors: {},
    data: {
      name,
      phone,
      email,
      divisionId,
      department: divisionToDept(divisionId),
      courseId,
      ageNote,
      note,
      consent: true,
      source,
    },
  };
}

export function filterPublicCourses(courses = [], divisionId = null) {
  return courses.filter((c) => {
    const isPublished = c.published === undefined ? c.active !== 0 && c.active !== false : Boolean(c.published) && c.active !== 0;
    if (!isPublished) return false;
    if (!divisionId || divisionId === 'all' || divisionId === 'chung') return true;
    const cDiv = c.divisionId || deptToDivision(c.department);
    return cDiv === divisionId;
  });
}

export function filterPublicTeachers(teachers = [], divisionId = null) {
  return teachers.filter((t) => {
    const isPublished = t.published === undefined ? t.active !== 0 && t.active !== false : Boolean(t.published) && t.active !== 0;
    if (!isPublished) return false;
    if (!divisionId || divisionId === 'all' || divisionId === 'chung') return true;
    const divIds = Array.isArray(t.divisionIds) ? t.divisionIds : [deptToDivision(t.department)];
    return divIds.includes(divisionId);
  });
}

export function filterActiveIntakes(intakes = [], divisionId = null, todayISO = null) {
  const cutoff = todayISO || new Date().toISOString().slice(0, 10);
  return intakes.filter((item) => {
    const isPublished = item.published === undefined ? true : Boolean(item.published);
    if (!isPublished) return false;
    const startDate = String(item.startDate || item.start_date || '');
    if (!startDate || startDate < cutoff) return false;
    if (!divisionId || divisionId === 'all' || divisionId === 'chung') return true;
    const itemDiv = item.divisionId || deptToDivision(item.department);
    return itemDiv === divisionId;
  });
}

export function formatTuitionDisplay(course = {}) {
  const rawShow = course.show_tuition !== undefined ? course.show_tuition : course.showTuition;
  const show = rawShow === undefined ? true : Boolean(rawShow);
  const amount = course.tuition !== undefined ? course.tuition : course.price;
  if (!show || amount === null || amount === undefined || Number(amount) <= 0) {
    return 'Liên hệ để biết học phí';
  }
  return `${new Intl.NumberFormat('vi-VN').format(Math.round(Number(amount)))}đ`;
}
