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
