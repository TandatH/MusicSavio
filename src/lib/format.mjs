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
