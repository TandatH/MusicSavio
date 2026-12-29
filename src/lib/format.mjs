export function formatMoney(amount) {
  const n = Number(amount) || 0;
  return `${n.toLocaleString('vi-VN')} đ`;
}

export function formatDateVN(isoDate) {
  if (!isoDate) return '—';
  const s = String(isoDate).slice(0, 10);
  const parts = s.split('-');
  if (parts.length !== 3) return s;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatHolidayRangeVN(startDate, endDate = '') {
  const start = String(startDate || '').slice(0, 10);
  const end = String(endDate || start).slice(0, 10);
  if (!start) return '—';
  if (!end || end === start) return formatDateVN(start);
  return `${formatDateVN(start)} → ${formatDateVN(end)}`;
}

export function groupHolidayRanges(holidays = []) {
  const nextIso = (iso) => {
    const parts = String(iso || '').slice(0, 10).split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return '';
    const d = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
    d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  const sorted = [...(holidays || [])]
    .filter((h) => h && h.holiday_date)
    .sort((a, b) => {
      const cmp = String(a.holiday_date).localeCompare(String(b.holiday_date));
      if (cmp !== 0) return cmp;
      return Number(a.id || 0) - Number(b.id || 0);
    });

  const groups = [];
  for (const h of sorted) {
    const iso = String(h.holiday_date).slice(0, 10);
    const name = String(h.name || '').trim();
    const branchId = h.branch_id == null ? null : Number(h.branch_id);
    const prev = groups[groups.length - 1];

    if (prev && prev.name === name && prev.branch_id === branchId) {
      if (iso === prev.end_date || iso === nextIso(prev.end_date)) {
        prev.end_date = iso;
        if (h.id != null) prev.ids.push(h.id);
        prev.dates.push(iso);
        prev.days = prev.dates.length;
        continue;
      }
    }

    groups.push({
      key: `${iso}_${h.id ?? groups.length}`,
      ids: h.id != null ? [h.id] : [],
      dates: [iso],
      start_date: iso,
      end_date: iso,
      days: 1,
      name,
      branch_id: branchId,
      branch_name: h.branch_name || null,
    });
  }
  return groups;
}

export function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function formatStudyDays(studyDays) {
  if (!studyDays) return '—';
  return String(studyDays)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((p) => (p === 'CN' ? 'CN' : `T${p}`))
    .join(' - ');
}

export function buildFeeNoticeMessage({
  studentName,
  parentName,
  courseName,
  totalAmount,
  paidAmount,
  remainingSessions,
  expectedEndDate,
  portalUrl,
}) {
  const balance = Math.max(0, (Number(totalAmount) || 0) - (Number(paidAmount) || 0));
  return [
    '[HAPPY DAYS - TRUNG TÂM ÂM NHẠC]',
    `Kính gửi ${parentName || 'Quý phụ huynh'},`,
    `Trung tâm xin thông báo học phí của bé ${studentName}:`,
    `- Khóa học: ${courseName}`,
    remainingSessions !== undefined
      ? `- Số buổi còn lại: ${remainingSessions} buổi (Dự kiến kết khóa: ${formatDateVN(expectedEndDate)})`
      : '',
    `- Số tiền cần thanh toán: ${formatMoney(balance)}`,
    portalUrl ? `Quý phụ huynh xem chi tiết buổi học, bài tập & biên lai tại: ${portalUrl}` : '',
    'Trân trọng cảm ơn!',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildFirstPackageRenewalMessage({
  studentName,
  parentName,
  courseName,
  packageNo = 1,
  usedSessions = 0,
  totalSessions = 0,
  remainingSessions = 0,
  startDate = '',
  expectedEndDate = '',
  joinedExistingGroup = false,
  groupRefStartDate = '',
  currentBalance = 0,
  nextCourseName = '',
  nextSessions = 0,
  nextFee = 0,
  portalUrl = '',
}) {
  const pkgLabel = Number(packageNo || 1) === 1 ? 'Khóa học Gói đầu' : `Khóa học Gói ${packageNo}`;
  const lines = [
    `[HAPPY DAYS — THÔNG BÁO ${pkgLabel.toUpperCase()} & GIA HẠN]`,
    `Kính gửi ${parentName || 'Quý phụ huynh'},`,
    `Trung tâm Âm nhạc Happy Days xin thông báo tiến độ ${pkgLabel} của bé ${studentName}:`,
    `- Khóa hiện tại: ${courseName}`,
    joinedExistingGroup && startDate
      ? `- Lưu ý ghép nhóm: Bé vào học từ ngày ${formatDateVN(startDate)}${groupRefStartDate && groupRefStartDate < startDate ? ` (ghép vào nhóm mở ngày ${formatDateVN(groupRefStartDate)})` : ''} và được tính đủ trọn gói ${totalSessions} buổi riêng của bé.`
      : startDate
      ? `- Ngày bắt đầu: ${formatDateVN(startDate)}`
      : '',
    `- Tiến độ gói hiện tại: Đã học ${usedSessions}/${totalSessions} buổi • Còn lại ${remainingSessions} buổi`,
    expectedEndDate ? `- Dự kiến kết thúc ${pkgLabel.toLowerCase()}: ${formatDateVN(expectedEndDate)}` : '',
    Number(currentBalance) > 0 ? `- Học phí còn lại của gói hiện tại: ${formatMoney(currentBalance)}` : '',
  ];

  if (nextCourseName || Number(nextFee) > 0) {
    lines.push('');
    lines.push('📌 Thông tin Học phí nếu đăng ký gia hạn tiếp:');
    if (nextCourseName) {
      lines.push(`- Gói đề xuất tiếp theo: ${nextCourseName}${nextSessions ? ` (${nextSessions} buổi)` : ''}`);
    }
    if (Number(nextFee) > 0) {
      lines.push(`- Học phí dự kiến: ${formatMoney(nextFee)}`);
    }
  }

  lines.push('');
  lines.push('Quý phụ huynh vui lòng phản hồi giúp trung tâm xem gia đình có dự định đăng ký gia hạn thêm gói tiếp theo cho bé hay không để trung tâm sắp xếp lịch học & giữ chỗ cho bé ạ.');
  if (portalUrl) {
    lines.push(`👉 Xem chi tiết buổi học & bấm xác nhận gia hạn trực tiếp tại Cổng Phụ huynh: ${portalUrl}`);
  }
  lines.push('Trân trọng cảm ơn Quý phụ huynh!');

  return lines.filter((line, idx, arr) => line !== '' || (idx > 0 && arr[idx - 1] !== '')).join('\n');
}
