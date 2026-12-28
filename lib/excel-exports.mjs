// Executive-styled Excel (.xlsx) Export Builders for Trung tâm Âm nhạc Happy Days.
// Uses pure-JS OOXML styling (lib/xlsx-dropdowns.mjs) + DEFLATE compression so exports look
// polished in Microsoft Excel & Google Sheets and run cleanly on Node.js & Cloudflare Workers.

import * as XLSX from 'xlsx';
import { XLSX_STYLES, enhanceXlsxWorkbook, isoToExcelSerial } from './xlsx-dropdowns.mjs';

const S = XLSX_STYLES;

export function formatAttendanceStatusVN(status) {
  switch (String(status || '').trim().toLowerCase()) {
    case 'present':
      return 'Có mặt';
    case 'absent':
      return 'Vắng không phép (TH1)';
    case 'excused':
      return 'Nghỉ phép có bù (TH2)';
    case 'excused_no_makeup':
      return 'Nghỉ phép bảo lưu (TH3)';
    case 'makeup':
      return 'Học bù';
    default:
      return String(status || '');
  }
}

function formatDateDisplayVN(isoStr) {
  const m = String(isoStr || '').trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!m) return String(isoStr || '');
  return `${m[3].padStart(2, '0')}/${m[2].padStart(2, '0')}/${m[1]}`;
}

function makeDateCell(isoStr) {
  const serial = isoToExcelSerial(isoStr);
  if (serial !== null) return { t: 'n', v: serial };
  return String(isoStr || '').trim();
}

function colLetter(n) {
  let num = n;
  let s = '';
  while (num > 0) {
    const r = (num - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    num = Math.floor((num - 1) / 26);
  }
  return s;
}

function getPrimaryEnrollmentSafe(student) {
  const list = student?.enrollments || [];
  return list.find((e) => e.status === 'Đang học') || list[0] || null;
}

const STUDENT_EXPORT_HEADERS = [
  'STT',                       // 1  A
  'MÃ HV',                     // 2  B
  'TÊN',                       // 3  C
  'HỌ VÀ TÊN HV',              // 4  D
  'NGÀY SINH',                 // 5  E
  'NĂM SINH',                  // 6  F
  'GIỚI TÍNH',                 // 7  G
  'TÔN GIÁO',                  // 8  H
  'TÊN PHỤ HUYNH',             // 9  I
  'ĐIỆN THOẠI',                // 10 J
  'CƠ SỞ',                     // 11 K
  'PHÂN MÔN',                  // 12 L
  'BỘ MÔN',                    // 13 M
  'HÌNH THỨC',                 // 14 N
  'TRÌNH ĐỘ',                  // 15 O
  'GIÁO TRÌNH',                // 16 P
  'KHÓA HỌC',                  // 17 Q
  'GÓI HỌC',                   // 18 R
  'GIÁO VIÊN',                 // 19 S
  'NGÀY HỌC',                  // 20 T
  'GIỜ HỌC',                   // 21 U
  'PHÒNG HỌC',                 // 22 V
  'NGÀY BẮT ĐẦU',              // 23 W
  'DỰ KIẾN KT',                // 24 X
  'SỐ BUỔI',                   // 25 Y
  'ĐÃ HỌC',                    // 26 Z
  'NGHỈ PHÉP',                 // 27 AA
  'VẮNG KP',                   // 28 AB
  'HỌC BÙ',                    // 29 AC
  'SỐ BUỔI CÒN LẠI',           // 30 AD
  'HP / BUỔI',                 // 31 AE
  'MỨC HP',                    // 32 AF
  'GIẢM HP',                   // 33 AG
  'THÀNH TIỀN',                // 34 AH
  'ĐÃ THU',                    // 35 AI
  'CÔNG NỢ',                   // 36 AJ
  'TRẠNG THÁI',                // 37 AK
  'TRẠNG THÁI KHÓA',           // 38 AL
  'CÁC CUỘC THI & CHỨNG CHỈ',  // 39 AM
  'GHI CHÚ',                   // 40 AN
];

const STUDENT_EXPORT_COLS = [
  { wch: 5 },  { wch: 10 }, { wch: 11 }, { wch: 24 }, { wch: 12 }, { wch: 9 },
  { wch: 10 }, { wch: 12 }, { wch: 20 }, { wch: 13 }, { wch: 14 }, { wch: 11 },
  { wch: 12 }, { wch: 13 }, { wch: 10 }, { wch: 22 }, { wch: 22 }, { wch: 10 },
  { wch: 14 }, { wch: 10 }, { wch: 14 }, { wch: 14 }, { wch: 12 }, { wch: 12 },
  { wch: 9 },  { wch: 9 },  { wch: 10 }, { wch: 9 },  { wch: 9 },  { wch: 13 },
  { wch: 13 }, { wch: 14 }, { wch: 13 }, { wch: 14 }, { wch: 14 }, { wch: 14 },
  { wch: 12 }, { wch: 13 }, { wch: 28 }, { wch: 30 },
];

function buildStudentRowTuple(s, idx) {
  const e = getPrimaryEnrollmentSafe(s);
  const activeEnrs = (s.enrollments || []).filter((en) => en.status === 'Đang học');
  const multi = activeEnrs.length > 1;
  const listForSum = multi ? activeEnrs : e ? [e] : [];
  const sumField = (key) => listForSum.reduce((acc, x) => acc + Number(x[key] || 0), 0);

  const pkgLabel = e
    ? (multi
      ? `${activeEnrs.length} khóa`
      : (Number(e.package_no || 1) === 1 ? 'Gói đầu' : `Gói ${e.package_no}`))
    : '';

  const totalSessions = listForSum.length ? sumField('total_sessions') : '';
  const usedSessions = listForSum.length ? sumField('used_sessions') : '';
  const excusedSessions = listForSum.length ? sumField('excused_sessions') : '';
  const absentSessions = listForSum.length ? sumField('absent_sessions') : '';
  const makeupSessions = listForSum.length ? sumField('makeup_sessions') : '';
  const remainingSessions = listForSum.length ? sumField('remaining_sessions') : '';
  const feePerSession = e && e.fee_per_session != null ? Number(e.fee_per_session || 0) : '';
  const tuitionFee = listForSum.length && e?.tuition_fee != null ? sumField('tuition_fee') : '';
  const discountAmt = listForSum.length && e?.discount_amount != null ? sumField('discount_amount') : '';
  const finalFee = listForSum.length && e?.final_fee != null ? sumField('final_fee') : '';
  const totalPaid = s.total_paid != null ? Number(s.total_paid || 0) : '';
  const debtBalance = s.debt_balance != null ? Number(s.debt_balance || 0) : '';

  const row = [
    idx + 1,
    s.code || '',
    s.short_name || '',
    s.full_name || '',
    makeDateCell(s.dob),
    s.birth_year ? Number(s.birth_year) : '',
    s.gender || '',
    s.religion || (s.dob === null && s.parent_phone === null ? '' : 'Không'),
    s.parent_name || '',
    s.parent_phone || '',
    s.branch_name || '',
    e?.department || s.department || 'Âm nhạc',
    multi ? Array.from(new Set(activeEnrs.map((x) => x.subject).filter(Boolean))).join(', ') : (e?.subject || ''),
    e?.class_format || '',
    e?.level || '',
    e?.curriculum_name || '',
    multi ? activeEnrs.map((x) => x.course_name).join(' + ') : (e?.course_name || ''),
    pkgLabel,
    multi ? Array.from(new Set(activeEnrs.map((x) => x.teacher_name).filter(Boolean))).join(', ') : (e?.teacher_name || ''),
    multi ? activeEnrs.map((x) => x.study_days).filter(Boolean).join(' / ') : (e?.study_days || ''),
    multi ? activeEnrs.map((x) => x.study_time).filter(Boolean).join(' / ') : (e?.study_time || ''),
    multi ? Array.from(new Set(activeEnrs.map((x) => x.room).filter(Boolean))).join(' / ') : (e?.room || ''),
    makeDateCell(e?.start_date),
    makeDateCell(e?.expected_end_date),
    totalSessions,
    usedSessions,
    excusedSessions,
    absentSessions,
    makeupSessions,
    remainingSessions,
    feePerSession,
    tuitionFee,
    discountAmt,
    finalFee,
    totalPaid,
    debtBalance,
    s.status || '',
    e?.status || '',
    s.competitions_certificates || '',
    s.notes || '',
  ];

  return {
    row,
    meta: {
      remaining: typeof remainingSessions === 'number' ? remainingSessions : null,
      debt: typeof debtBalance === 'number' ? debtBalance : 0,
      discount: typeof discountAmt === 'number' ? discountAmt : 0,
      status: s.status || '',
      enrStatus: e?.status || '',
    },
  };
}

function styleStudentCell(r, c, { headerRow, totalRow, rowMetas }) {
  if (r === headerRow) {
    if (c === 5 || c === 23 || c === 24) return S.HEADER_DATE;
    if (c >= 13 && c <= 22) return S.HEADER_TEAL;
    if (c >= 31 && c <= 36) return S.HEADER_AMBER;
    return S.HEADER_INDIGO;
  }
  if (totalRow && r === totalRow) {
    if (c === 1 || c === 4) return S.TOTAL_LABEL;
    if (c >= 31 && c <= 36) return S.TOTAL_MONEY;
    if (c >= 25 && c <= 30) return S.TOTAL_CENTER;
    return S.TOTAL_LABEL;
  }
  const dataIdx = r - headerRow - 1;
  const meta = rowMetas[dataIdx] || {};
  const zebra = dataIdx % 2 === 1;

  if (c === 4) return zebra ? S.ZEBRA_BOLD_LEFT : S.BODY_BOLD_LEFT;
  if (c === 5 || c === 23 || c === 24) return zebra ? S.DATE_BODY_ZEBRA : S.DATE_BODY;
  if (c === 10) return zebra ? S.ZEBRA_PHONE : S.TEXT_PHONE;
  if (c === 30) {
    if (meta.remaining !== null && meta.remaining <= 3) return S.WARNING_CENTER;
    return zebra ? S.ZEBRA_CENTER : S.BODY_CENTER;
  }
  if (c === 34) return S.AUTO_MONEY_BOLD;
  if (c === 36) {
    if (meta.debt > 0) return S.DANGER_MONEY;
    return zebra ? S.ZEBRA_MONEY : S.BODY_MONEY;
  }
  if (c === 33 && meta.discount > 0) return S.AUTO_MONEY;
  if (c >= 31 && c <= 35) return zebra ? S.ZEBRA_MONEY : S.BODY_MONEY;
  if (c === 37) {
    if (meta.status === 'Đang học') return S.SUCCESS_CENTER;
    if (meta.status === 'Bảo lưu') return S.WARNING_CENTER;
    if (meta.status) return S.DANGER_CENTER;
  }
  if (c === 38) {
    if (meta.enrStatus === 'Đang học') return S.SUCCESS_CENTER;
    if (meta.enrStatus === 'Hoàn thành') return S.INPUT_CENTER;
    if (meta.enrStatus) return S.WARNING_CENTER;
  }
  if ([1, 2, 6, 7, 8, 12, 13, 14, 15, 18, 20, 21, 25, 26, 27, 28, 29].includes(c)) {
    return zebra ? S.ZEBRA_CENTER : S.BODY_CENTER;
  }
  return zebra ? S.ZEBRA_LEFT : S.BODY_LEFT;
}

function buildTeacherSummaryRows(students) {
  const byTeacher = new Map();
  for (const s of students || []) {
    const activeEnrs = (s.enrollments || []).filter((e) => e.status === 'Đang học');
    const targetEnrs = activeEnrs.length ? activeEnrs : [getPrimaryEnrollmentSafe(s)].filter(Boolean);
    const seenForStudent = new Set();
    for (const e of targetEnrs) {
      const tName = e.teacher_name || '(Chưa phân giáo viên)';
      if (!byTeacher.has(tName)) {
        byTeacher.set(tName, { teacher: tName, studentIds: new Set(), classes: 0, remaining: 0, finalFee: 0, debt: 0 });
      }
      const bucket = byTeacher.get(tName);
      bucket.studentIds.add(s.id);
      bucket.classes += 1;
      bucket.remaining += Number(e.remaining_sessions || 0);
      bucket.finalFee += Number(e.final_fee || 0);
      if (!seenForStudent.has(tName)) {
        bucket.debt += Number(s.debt_balance || 0);
        seenForStudent.add(tName);
      }
    }
  }
  return Array.from(byTeacher.values())
    .map((b) => ({
      teacher: b.teacher,
      students: b.studentIds.size,
      classes: b.classes,
      remaining: b.remaining,
      finalFee: b.finalFee,
      debt: b.debt,
    }))
    .sort((a, b) => b.students - a.students || a.teacher.localeCompare(b.teacher, 'vi'));
}

function buildExecutiveOverviewSheet({ title, subtitle, students, invoices = null, curriculums = null, expenses = null }) {
  const totalStudents = (students || []).length;
  const studyingStudents = (students || []).filter((s) => s.status === 'Đang học').length;
  const pausedStopped = totalStudents - studyingStudents;
  let activeClasses = 0;
  let expiringSoon = 0;
  let totalRemaining = 0;
  let totalTuition = 0;
  let totalDiscount = 0;
  let totalFinalFee = 0;
  let totalPaid = 0;
  let totalDebt = 0;

  for (const s of students || []) {
    totalPaid += Number(s.total_paid || 0);
    totalDebt += Number(s.debt_balance || 0);
    for (const e of s.enrollments || []) {
      if (e.status === 'Đang học') {
        activeClasses += 1;
        totalRemaining += Number(e.remaining_sessions || 0);
        if (Number(e.remaining_sessions || 0) <= 3) expiringSoon += 1;
        totalTuition += Number(e.tuition_fee || 0);
        totalDiscount += Number(e.discount_amount || 0);
        totalFinalFee += Number(e.final_fee || 0);
      }
    }
  }

  const invBilled = invoices ? invoices.reduce((sum, i) => sum + Number(i.total_amount || 0), 0) : totalFinalFee;
  const invPaid = invoices ? invoices.reduce((sum, i) => sum + Number(i.paid_amount || 0), 0) : totalPaid;
  const invDebt = invoices ? invoices.reduce((sum, i) => sum + Math.max(0, Number(i.total_amount || 0) - Number(i.paid_amount || 0)), 0) : totalDebt;
  const totalExpenses = expenses ? expenses.reduce((sum, ex) => sum + Number(ex.amount || 0), 0) : null;
  const totalStockQty = curriculums ? curriculums.reduce((sum, c) => sum + Number(c.stock || 0), 0) : null;
  const totalStockVal = curriculums ? curriculums.reduce((sum, c) => sum + Number(c.stock || 0) * Number(c.cost_price || 0), 0) : null;

  const kpiRows = [
    ['Tổng số học viên', totalStudents, 'Học viên', 'Đang học: ' + studyingStudents + ' • Bảo lưu/Nghỉ: ' + pausedStopped],
    ['Tổng số lớp đang học', activeClasses, 'Lớp / Khóa', 'Sắp hết khóa (≤ 3 buổi): ' + expiringSoon],
    ['Tổng số buổi còn lại', totalRemaining, 'Buổi học', 'Tính trên toàn bộ khóa đang học'],
    ['Tổng học phí gốc (Đang học)', totalTuition, 'VNĐ', 'Tổng mức HP chưa trừ giảm giá'],
    ['Tổng giảm học phí', totalDiscount, 'VNĐ', 'Ưu đãi / giảm anh chị em'],
    ['Tổng học phí phải thu', invBilled, 'VNĐ', invoices ? `Trên ${invoices.length} hóa đơn` : 'Sau khi trừ giảm học phí'],
    ['Tổng học phí đã thu', invPaid, 'VNĐ', 'Đã ghi nhận thanh toán'],
    ['Tổng công nợ chưa thu', invDebt, 'VNĐ', invDebt > 0 ? 'Cần nhắc phụ huynh thanh toán' : 'Đã thu đủ 100%'],
  ];
  if (totalExpenses !== null) {
    kpiRows.push(['Tổng chi phí vận hành', totalExpenses, 'VNĐ', `Trên ${expenses.length} phiếu chi`]);
  }
  if (totalStockQty !== null) {
    kpiRows.push(['Tồn kho giáo trình / học cụ', totalStockQty, 'Cuốn / Món', `Giá trị vốn tồn: ${(totalStockVal || 0).toLocaleString('vi-VN')} đ`]);
  }

  const teacherStats = buildTeacherSummaryRows(students);

  const aoa = [
    [title],
    [subtitle],
    [],
    ['1. CHỈ SỐ TỔNG QUAN TRUNG TÂM'],
    ['CHỈ TIÊU', 'GIÁ TRỊ', 'ĐƠN VỊ', 'GHI CHÚ / DIỄN GIẢI', '', ''],
  ];
  const kpiStartRow = 6;
  const moneyKpiRowNums = new Set();
  const debtKpiRowNums = new Set();
  kpiRows.forEach((k, idx) => {
    const rNum = kpiStartRow + idx;
    if (k[2] === 'VNĐ') {
      moneyKpiRowNums.add(rNum);
      if (k[0].includes('công nợ') && Number(k[1]) > 0) debtKpiRowNums.add(rNum);
    }
    aoa.push([k[0], k[1], k[2], k[3], '', '']);
  });

  const teacherSectionRow = aoa.length + 2; // 1-based after 1 blank row
  aoa.push([]);
  aoa.push(['2. THỐNG KÊ HỌC VIÊN & HỌC PHÍ THEO GIÁO VIÊN']);
  const teacherHeaderRow = aoa.length + 1;
  aoa.push(['STT', 'GIÁO VIÊN', 'SỐ HỌC VIÊN', 'SỐ LỚP ĐANG HỌC', 'TỔNG BUỔI CÒN LẠI', 'TỔNG HỌC PHÍ']);
  const teacherDataStart = aoa.length + 1;
  if (teacherStats.length) {
    teacherStats.forEach((t, idx) => {
      aoa.push([idx + 1, t.teacher, t.students, t.classes, t.remaining, t.finalFee]);
    });
  } else {
    aoa.push(['', 'Chưa có dữ liệu giáo viên / lớp học', 0, 0, 0, 0]);
  }
  const teacherDataEnd = aoa.length;
  const teacherTotalRow = aoa.length + 1;
  aoa.push([
    '',
    'TỔNG CỘNG',
    { t: 'n', f: `SUM(C${teacherDataStart}:C${teacherDataEnd})`, v: teacherStats.reduce((a, b) => a + b.students, 0) },
    { t: 'n', f: `SUM(D${teacherDataStart}:D${teacherDataEnd})`, v: teacherStats.reduce((a, b) => a + b.classes, 0) },
    { t: 'n', f: `SUM(E${teacherDataStart}:E${teacherDataEnd})`, v: teacherStats.reduce((a, b) => a + b.remaining, 0) },
    { t: 'n', f: `SUM(F${teacherDataStart}:F${teacherDataEnd})`, v: teacherStats.reduce((a, b) => a + b.finalFee, 0) },
  ]);

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [{ wch: 32 }, { wch: 24 }, { wch: 15 }, { wch: 36 }, { wch: 18 }, { wch: 18 }];

  const config = {
    freeze: { ySplit: 2 },
    merges: [
      'A1:F1',
      'A2:F2',
      'A4:F4',
      `A${teacherSectionRow}:F${teacherSectionRow}`,
      ...kpiRows.map((_, i) => `D${kpiStartRow + i}:F${kpiStartRow + i}`),
      'D5:F5',
    ],
    ensureEmptyGrid: { fromRow: 1, toRow: aoa.length, fromCol: 1, toCol: 6 },
    rowHeights: (r) => {
      if (r === 1) return 34;
      if (r === 2) return 26;
      if (r === 4 || r === teacherSectionRow) return 28;
      if (r === 5 || r === teacherHeaderRow) return 30;
      if (r === teacherTotalRow) return 26;
      return 22;
    },
    cellStyle: (r, c) => {
      if (r === 1) return S.TITLE_BANNER;
      if (r === 2) return S.SUBTITLE_BAR;
      if (r === 3 || r === teacherSectionRow - 1) return S.DEFAULT;
      if (r === 4 || r === teacherSectionRow) return S.SECTION_HEADER;
      if (r === 5) return S.HEADER_INDIGO;
      if (r >= kpiStartRow && r < kpiStartRow + kpiRows.length) {
        const zebra = (r - kpiStartRow) % 2 === 1;
        if (c === 1) return zebra ? S.ZEBRA_BOLD_LEFT : S.BODY_BOLD_LEFT;
        if (c === 2) {
          if (debtKpiRowNums.has(r)) return S.DANGER_MONEY;
          if (moneyKpiRowNums.has(r)) return S.AUTO_MONEY_BOLD;
          return S.AUTO_CENTER;
        }
        if (c === 3) return zebra ? S.ZEBRA_CENTER : S.BODY_CENTER;
        return zebra ? S.ZEBRA_LEFT : S.BODY_LEFT;
      }
      if (r === teacherHeaderRow) return c === 6 ? S.HEADER_AMBER : S.HEADER_TEAL;
      if (r === teacherTotalRow) {
        if (c === 6) return S.TOTAL_MONEY;
        if (c >= 3 && c <= 5) return S.TOTAL_CENTER;
        return S.TOTAL_LABEL;
      }
      const zebra = (r - teacherDataStart) % 2 === 1;
      if (c === 2) return zebra ? S.ZEBRA_BOLD_LEFT : S.BODY_BOLD_LEFT;
      if (c === 6) return zebra ? S.ZEBRA_MONEY : S.BODY_MONEY;
      return zebra ? S.ZEBRA_CENTER : S.BODY_CENTER;
    },
  };

  return { ws, config };
}

/**
 * 1. Filtered Students Export ("Xuất Excel đang soát" on /students)
 * Sheet 1: 'DS HOC VIEN' (Row 1 = styled headers, 40 full columns, 1-to-1 rows for instant sorting/filtering)
 * Sheet 2: 'TỔNG HỢP' (Executive KPI summary + teacher breakdown)
 */
export function buildStyledFilteredStudentsWorkbook(students, { today = '' } = {}) {
  const list = students || [];
  const aoa = [STUDENT_EXPORT_HEADERS];
  const rowMetas = [];
  list.forEach((s, idx) => {
    const { row, meta } = buildStudentRowTuple(s, idx);
    aoa.push(row);
    rowMetas.push(meta);
  });

  const wsHv = XLSX.utils.aoa_to_sheet(aoa);
  wsHv['!cols'] = STUDENT_EXPORT_COLS;
  wsHv['!autofilter'] = { ref: `A1:AN${Math.max(2, aoa.length)}` };

  const overview = buildExecutiveOverviewSheet({
    title: 'TỔNG HỢP DANH SÁCH HỌC VIÊN ĐANG SOÁT — TRUNG TÂM ÂM NHẠC HAPPY DAYS',
    subtitle: `Ngày xuất: ${formatDateDisplayVN(today) || 'Hôm nay'} • Tổng số học viên đang hiển thị: ${list.length} HV`,
    students: list,
  });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsHv, 'DS HOC VIEN');
  XLSX.utils.book_append_sheet(wb, overview.ws, 'TỔNG HỢP');
  const rawBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx', compression: true });

  return enhanceXlsxWorkbook(
    rawBuf,
    {
      'xl/worksheets/sheet1.xml': {
        freeze: { ySplit: 1, xSplit: 4 },
        ensureEmptyGrid: { fromRow: 1, toRow: Math.max(1, aoa.length), fromCol: 1, toCol: STUDENT_EXPORT_HEADERS.length },
        rowHeights: (r) => (r === 1 ? 34 : 23),
        cellStyle: (r, c) => styleStudentCell(r, c, { headerRow: 1, totalRow: null, rowMetas }),
      },
      'xl/worksheets/sheet2.xml': overview.config,
    },
    { applyThemeStyles: true }
  );
}

/**
 * 2. Full Center Report Export ("Xuất báo cáo đẹp (.xlsx)" / "Báo cáo tổng (.xlsx)")
 * 5 styled executive sheets:
 *   1. TỔNG QUAN
 *   2. DS HỌC VIÊN (Full 40 columns + SUM total row)
 *   3. HỌC PHÍ & CÔNG NỢ (+ SUM total row)
 *   4. KHO GIÁO TRÌNH (+ SUM total row)
 *   5. ĐIỂM DANH (Vietnamese statuses + color highlights)
 */
export function buildStyledFullReportWorkbook({
  students = [],
  invoices = [],
  curriculums = [],
  attendance = [],
  expenses = [],
  today = '',
}) {
  const dateVN = formatDateDisplayVN(today);

  // Sheet 1: TỔNG QUAN
  const overview = buildExecutiveOverviewSheet({
    title: 'BÁO CÁO TỔNG HỢP — TRUNG TÂM ÂM NHẠC HAPPY DAYS',
    subtitle: `Ngày xuất báo cáo: ${dateVN} • Bao gồm đầy đủ Học viên (${students.length}), Hóa đơn (${invoices.length}), Kho giáo trình (${curriculums.length}) & Điểm danh (${attendance.length})`,
    students,
    invoices,
    curriculums,
    expenses,
  });

  // Sheet 2: DS HỌC VIÊN (Full 40 columns!)
  const hvAoa = [
    ['DANH SÁCH CHI TIẾT HỌC VIÊN — TRUNG TÂM ÂM NHẠC HAPPY DAYS'],
    [`Ngày xuất: ${dateVN} • Tổng cộng: ${students.length} học viên • Đầy đủ thông tin cá nhân, phụ huynh, lộ trình giáo trình, lịch học, điểm danh, học phí & công nợ`],
    [],
    STUDENT_EXPORT_HEADERS,
  ];
  const hvMetas = [];
  let sumSess = 0; let sumUsed = 0; let sumExc = 0; let sumAbs = 0; let sumMake = 0; let sumRem = 0;
  let sumTuition = 0; let sumDisc = 0; let sumFinal = 0; let sumPaid = 0; let sumDebt = 0;

  students.forEach((s, idx) => {
    const { row, meta } = buildStudentRowTuple(s, idx);
    hvAoa.push(row);
    hvMetas.push(meta);
    sumSess += Number(row[24] || 0);
    sumUsed += Number(row[25] || 0);
    sumExc += Number(row[26] || 0);
    sumAbs += Number(row[27] || 0);
    sumMake += Number(row[28] || 0);
    sumRem += Number(row[29] || 0);
    sumTuition += Number(row[31] || 0);
    sumDisc += Number(row[32] || 0);
    sumFinal += Number(row[33] || 0);
    sumPaid += Number(row[34] || 0);
    sumDebt += Number(row[35] || 0);
  });

  const hvDataStart = 5;
  const hvDataEnd = Math.max(hvDataStart, hvAoa.length);
  const hvTotalRow = hvAoa.length + 1;
  const makeSum = (colIdx, cached) =>
    students.length
      ? { t: 'n', f: `SUM(${colLetter(colIdx)}${hvDataStart}:${colLetter(colIdx)}${hvDataEnd})`, v: cached }
      : 0;

  const hvTotalArr = new Array(STUDENT_EXPORT_HEADERS.length).fill('');
  hvTotalArr[0] = '';
  hvTotalArr[3] = `TỔNG CỘNG (${students.length} HỌC VIÊN)`;
  hvTotalArr[24] = makeSum(25, sumSess);
  hvTotalArr[25] = makeSum(26, sumUsed);
  hvTotalArr[26] = makeSum(27, sumExc);
  hvTotalArr[27] = makeSum(28, sumAbs);
  hvTotalArr[28] = makeSum(29, sumMake);
  hvTotalArr[29] = makeSum(30, sumRem);
  hvTotalArr[31] = makeSum(32, sumTuition);
  hvTotalArr[32] = makeSum(33, sumDisc);
  hvTotalArr[33] = makeSum(34, sumFinal);
  hvTotalArr[34] = makeSum(35, sumPaid);
  hvTotalArr[35] = makeSum(36, sumDebt);
  hvAoa.push(hvTotalArr);

  const wsHv = XLSX.utils.aoa_to_sheet(hvAoa);
  wsHv['!cols'] = STUDENT_EXPORT_COLS;
  wsHv['!autofilter'] = { ref: `A4:AN${Math.max(5, hvDataEnd)}` };

  // Sheet 3: HỌC PHÍ & CÔNG NỢ
  const invHeaders = [
    'STT', 'SỐ HÓA ĐƠN', 'MÃ HV', 'HỌ VÀ TÊN HV', 'PHỤ HUYNH', 'ĐIỆN THOẠI',
    'NỘI DUNG THU', 'TỔNG TIỀN', 'ĐÃ THU', 'CÒN NỢ', 'HẠN THU', 'TRẠNG THÁI', 'GHI CHÚ',
  ];
  const invAoa = [
    ['BÁO CÁO HỌC PHÍ & CÔNG NỢ — TRUNG TÂM ÂM NHẠC HAPPY DAYS'],
    [`Ngày xuất: ${dateVN} • Tổng số hóa đơn: ${invoices.length}`],
    [],
    invHeaders,
  ];
  let invSumTotal = 0; let invSumPaid = 0; let invSumBalance = 0;
  const invMetas = [];
  invoices.forEach((i, idx) => {
    const total = Number(i.total_amount || 0);
    const paid = Number(i.paid_amount || 0);
    const balance = Math.max(0, total - paid);
    invSumTotal += total;
    invSumPaid += paid;
    invSumBalance += balance;
    invMetas.push({ balance, status: i.status || '' });
    invAoa.push([
      idx + 1,
      i.invoice_no || '',
      i.student_code || '',
      i.student_name || '',
      i.parent_name || '',
      i.parent_phone || '',
      i.title || '',
      total,
      paid,
      balance,
      makeDateCell(i.due_date),
      i.status || '',
      i.note || '',
    ]);
  });
  const invDataStart = 5;
  const invDataEnd = Math.max(invDataStart, invAoa.length);
  const invTotalRow = invAoa.length + 1;
  invAoa.push([
    '', '', '', `TỔNG CỘNG (${invoices.length} HÓA ĐƠN)`, '', '', '',
    invoices.length ? { t: 'n', f: `SUM(H${invDataStart}:H${invDataEnd})`, v: invSumTotal } : 0,
    invoices.length ? { t: 'n', f: `SUM(I${invDataStart}:I${invDataEnd})`, v: invSumPaid } : 0,
    invoices.length ? { t: 'n', f: `SUM(J${invDataStart}:J${invDataEnd})`, v: invSumBalance } : 0,
    '', '', '',
  ]);
  const wsInv = XLSX.utils.aoa_to_sheet(invAoa);
  wsInv['!cols'] = [
    { wch: 5 }, { wch: 15 }, { wch: 10 }, { wch: 24 }, { wch: 18 }, { wch: 13 },
    { wch: 28 }, { wch: 15 }, { wch: 15 }, { wch: 15 }, { wch: 12 }, { wch: 14 }, { wch: 26 },
  ];
  wsInv['!autofilter'] = { ref: `A4:M${Math.max(5, invDataEnd)}` };

  // Sheet 4: KHO GIÁO TRÌNH
  const curHeaders = [
    'STT', 'TÊN GIÁO TRÌNH / HỌC CỤ', 'PHÂN MÔN', 'CƠ SỞ', 'NGÀY NHẬP',
    'GIÁ NHẬP', 'GIÁ BÁN', 'SL NHẬP', 'SL ĐÃ BÁN', 'TỒN KHO', 'GIÁ TRỊ TỒN KHO', 'TRẠNG THÁI KHO',
  ];
  const curAoa = [
    ['BÁO CÁO TỒN KHO GIÁO TRÌNH & HỌC CỤ — TRUNG TÂM ÂM NHẠC HAPPY DAYS'],
    [`Ngày xuất: ${dateVN} • Tổng danh mục: ${curriculums.length} đầu sách / học cụ`],
    [],
    curHeaders,
  ];
  let curIn = 0; let curSold = 0; let curStock = 0; let curStockVal = 0;
  const curMetas = [];
  curriculums.forEach((c, idx) => {
    const rNum = 5 + idx;
    const cost = Number(c.cost_price || 0);
    const sell = Number(c.sell_price || 0);
    const qIn = Number(c.qty_in || 0);
    const qSold = Number(c.qty_sold || 0);
    const stock = Number(c.stock || 0);
    const minStock = Number(c.min_stock ?? 5);
    const val = cost * stock;
    const isLow = stock <= minStock;
    curIn += qIn; curSold += qSold; curStock += stock; curStockVal += val;
    curMetas.push({ isLow });
    curAoa.push([
      idx + 1,
      c.name || '',
      c.department || 'Âm nhạc',
      c.branch_name || 'Happy Days',
      makeDateCell(c.import_date),
      cost,
      sell,
      qIn,
      qSold,
      stock,
      { t: 'n', f: `F${rNum}*J${rNum}`, v: val },
      isLow ? 'Cần nhập thêm' : 'Ổn định',
    ]);
  });
  const curDataStart = 5;
  const curDataEnd = Math.max(curDataStart, curAoa.length);
  const curTotalRow = curAoa.length + 1;
  curAoa.push([
    '', `TỔNG CỘNG (${curriculums.length} MẶT HÀNG)`, '', '', '', '', '',
    curriculums.length ? { t: 'n', f: `SUM(H${curDataStart}:H${curDataEnd})`, v: curIn } : 0,
    curriculums.length ? { t: 'n', f: `SUM(I${curDataStart}:I${curDataEnd})`, v: curSold } : 0,
    curriculums.length ? { t: 'n', f: `SUM(J${curDataStart}:J${curDataEnd})`, v: curStock } : 0,
    curriculums.length ? { t: 'n', f: `SUM(K${curDataStart}:K${curDataEnd})`, v: curStockVal } : 0,
    '',
  ]);
  const wsCur = XLSX.utils.aoa_to_sheet(curAoa);
  wsCur['!cols'] = [
    { wch: 5 }, { wch: 30 }, { wch: 12 }, { wch: 15 }, { wch: 12 },
    { wch: 14 }, { wch: 14 }, { wch: 10 }, { wch: 11 }, { wch: 10 }, { wch: 16 }, { wch: 15 },
  ];
  wsCur['!autofilter'] = { ref: `A4:L${Math.max(5, curDataEnd)}` };

  // Sheet 5: ĐIỂM DANH
  const attHeaders = [
    'STT', 'NGÀY HỌC', 'GIỜ HỌC', 'MÃ HV', 'HỌ VÀ TÊN HV', 'PHÂN MÔN',
    'BỘ MÔN', 'KHÓA HỌC', 'GIÁO VIÊN', 'TRẠNG THÁI', 'NGÀY HỌC BÙ', 'GHI CHÚ',
  ];
  const attAoa = [
    ['NHẬT KÝ ĐIỂM DANH HỌC VIÊN — TRUNG TÂM ÂM NHẠC HAPPY DAYS'],
    [`Ngày xuất: ${dateVN} • Tổng số lượt điểm danh: ${attendance.length}`],
    [],
    attHeaders,
  ];
  const attMetas = [];
  if (attendance.length) {
    attendance.forEach((a, idx) => {
      attMetas.push({ status: a.status || '' });
      attAoa.push([
        idx + 1,
        makeDateCell(a.session_date),
        a.study_time || '',
        a.student_code || '',
        a.student_name || '',
        a.department || 'Âm nhạc',
        a.subject || '',
        a.course_name || '',
        a.teacher_name || '',
        formatAttendanceStatusVN(a.status),
        makeDateCell(a.makeup_date),
        a.note || '',
      ]);
    });
  } else {
    attMetas.push({ status: '' });
    attAoa.push(['', '', '', '', 'Chưa có dữ liệu điểm danh', '', '', '', '', '', '', '']);
  }
  const wsAtt = XLSX.utils.aoa_to_sheet(attAoa);
  wsAtt['!cols'] = [
    { wch: 5 }, { wch: 12 }, { wch: 13 }, { wch: 10 }, { wch: 24 }, { wch: 11 },
    { wch: 12 }, { wch: 22 }, { wch: 14 }, { wch: 23 }, { wch: 13 }, { wch: 28 },
  ];
  wsAtt['!autofilter'] = { ref: `A4:L${Math.max(5, attAoa.length)}` };

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, overview.ws, 'TỔNG QUAN');
  XLSX.utils.book_append_sheet(wb, wsHv, 'DS HỌC VIÊN');
  XLSX.utils.book_append_sheet(wb, wsInv, 'HỌC PHÍ CÔNG NỢ');
  XLSX.utils.book_append_sheet(wb, wsCur, 'KHO GIÁO TRÌNH');
  XLSX.utils.book_append_sheet(wb, wsAtt, 'ĐIỂM DANH');
  const rawBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx', compression: true });

  return enhanceXlsxWorkbook(
    rawBuf,
    {
      'xl/worksheets/sheet1.xml': overview.config,
      'xl/worksheets/sheet2.xml': {
        freeze: { ySplit: 4, xSplit: 4 },
        merges: ['A1:AN1', 'A2:AN2'],
        ensureEmptyGrid: { fromRow: 1, toRow: hvAoa.length, fromCol: 1, toCol: STUDENT_EXPORT_HEADERS.length },
        rowHeights: (r) => (r === 1 ? 34 : r === 2 ? 26 : r === 3 ? 8 : r === 4 ? 34 : r === hvTotalRow ? 28 : 23),
        cellStyle: (r, c) => {
          if (r === 1) return S.TITLE_BANNER;
          if (r === 2) return S.SUBTITLE_BAR;
          if (r === 3) return S.DEFAULT;
          return styleStudentCell(r, c, { headerRow: 4, totalRow: hvTotalRow, rowMetas: hvMetas });
        },
      },
      'xl/worksheets/sheet3.xml': {
        freeze: { ySplit: 4, xSplit: 4 },
        merges: ['A1:M1', 'A2:M2'],
        ensureEmptyGrid: { fromRow: 1, toRow: invAoa.length, fromCol: 1, toCol: invHeaders.length },
        rowHeights: (r) => (r === 1 ? 34 : r === 2 ? 24 : r === 3 ? 8 : r === 4 ? 32 : r === invTotalRow ? 28 : 22),
        cellStyle: (r, c) => {
          if (r === 1) return S.TITLE_BANNER;
          if (r === 2) return S.SUBTITLE_BAR;
          if (r === 3) return S.DEFAULT;
          if (r === 4) return c >= 8 && c <= 10 ? S.HEADER_AMBER : c === 11 ? S.HEADER_DATE : S.HEADER_INDIGO;
          if (r === invTotalRow) return c >= 8 && c <= 10 ? S.TOTAL_MONEY : S.TOTAL_LABEL;
          const idx = r - 5;
          const meta = invMetas[idx] || {};
          const zebra = idx % 2 === 1;
          if (c === 4) return zebra ? S.ZEBRA_BOLD_LEFT : S.BODY_BOLD_LEFT;
          if (c === 6) return zebra ? S.ZEBRA_PHONE : S.TEXT_PHONE;
          if (c === 11) return zebra ? S.DATE_BODY_ZEBRA : S.DATE_BODY;
          if (c === 10) return meta.balance > 0 ? S.DANGER_MONEY : (zebra ? S.ZEBRA_MONEY : S.BODY_MONEY);
          if (c === 8 || c === 9) return zebra ? S.ZEBRA_MONEY : S.BODY_MONEY;
          if (c === 12) {
            if (meta.status === 'Đã thu đủ') return S.SUCCESS_CENTER;
            if (meta.status === 'Thu một phần') return S.WARNING_CENTER;
            if (meta.status) return S.DANGER_CENTER;
          }
          if (c === 1 || c === 2 || c === 3) return zebra ? S.ZEBRA_CENTER : S.BODY_CENTER;
          return zebra ? S.ZEBRA_LEFT : S.BODY_LEFT;
        },
      },
      'xl/worksheets/sheet4.xml': {
        freeze: { ySplit: 4, xSplit: 2 },
        merges: ['A1:L1', 'A2:L2'],
        ensureEmptyGrid: { fromRow: 1, toRow: curAoa.length, fromCol: 1, toCol: curHeaders.length },
        rowHeights: (r) => (r === 1 ? 34 : r === 2 ? 24 : r === 3 ? 8 : r === 4 ? 32 : r === curTotalRow ? 28 : 22),
        cellStyle: (r, c) => {
          if (r === 1) return S.TITLE_BANNER;
          if (r === 2) return S.SUBTITLE_BAR;
          if (r === 3) return S.DEFAULT;
          if (r === 4) return c === 5 ? S.HEADER_DATE : (c === 6 || c === 7 || c === 11) ? S.HEADER_AMBER : S.HEADER_TEAL;
          if (r === curTotalRow) {
            if (c === 11) return S.TOTAL_MONEY;
            if (c >= 8 && c <= 10) return S.TOTAL_CENTER;
            return S.TOTAL_LABEL;
          }
          const idx = r - 5;
          const meta = curMetas[idx] || {};
          const zebra = idx % 2 === 1;
          if (c === 2) return zebra ? S.ZEBRA_BOLD_LEFT : S.BODY_BOLD_LEFT;
          if (c === 5) return zebra ? S.DATE_BODY_ZEBRA : S.DATE_BODY;
          if (c === 6 || c === 7) return zebra ? S.ZEBRA_MONEY : S.BODY_MONEY;
          if (c === 11) return S.AUTO_MONEY_BOLD;
          if (c === 12) return meta.isLow ? S.WARNING_CENTER : S.SUCCESS_CENTER;
          if (c === 1 || c === 3 || (c >= 8 && c <= 10)) return zebra ? S.ZEBRA_CENTER : S.BODY_CENTER;
          return zebra ? S.ZEBRA_LEFT : S.BODY_LEFT;
        },
      },
      'xl/worksheets/sheet5.xml': {
        freeze: { ySplit: 4, xSplit: 5 },
        merges: ['A1:L1', 'A2:L2'],
        ensureEmptyGrid: { fromRow: 1, toRow: attAoa.length, fromCol: 1, toCol: attHeaders.length },
        rowHeights: (r) => (r === 1 ? 34 : r === 2 ? 24 : r === 3 ? 8 : r === 4 ? 32 : 22),
        cellStyle: (r, c) => {
          if (r === 1) return S.TITLE_BANNER;
          if (r === 2) return S.SUBTITLE_BAR;
          if (r === 3) return S.DEFAULT;
          if (r === 4) return c === 2 || c === 11 ? S.HEADER_DATE : S.HEADER_INDIGO;
          const idx = r - 5;
          const meta = attMetas[idx] || {};
          const zebra = idx % 2 === 1;
          if (c === 5) return zebra ? S.ZEBRA_BOLD_LEFT : S.BODY_BOLD_LEFT;
          if (c === 2 || c === 11) return zebra ? S.DATE_BODY_ZEBRA : S.DATE_BODY;
          if (c === 10) {
            if (meta.status === 'present' || meta.status === 'makeup') return S.SUCCESS_CENTER;
            if (meta.status === 'absent') return S.DANGER_CENTER;
            if (meta.status === 'excused' || meta.status === 'excused_no_makeup') return S.WARNING_CENTER;
          }
          if ([1, 3, 4, 6, 7].includes(c)) return zebra ? S.ZEBRA_CENTER : S.BODY_CENTER;
          return zebra ? S.ZEBRA_LEFT : S.BODY_LEFT;
        },
      },
    },
    { applyThemeStyles: true }
  );
}

/**
 * 3. Teacher Payroll Excel Export ("Xuất Excel Lương" on /teachers & /finance)
 * Styled summary sheet + detailed per-teacher shift & adjustment breakdown sheets.
 */
export function buildStyledPayrollWorkbook({ payroll = [], monthYm = '', teacherId = null, today = '' }) {
  const filtered = teacherId ? payroll.filter((t) => Number(t.id) === Number(teacherId)) : payroll;
  const [yr, mo] = String(monthYm || today.slice(0, 7)).split('-');
  const monthLabel = mo && yr ? `THÁNG ${mo}/${yr}` : monthYm;
  const dateVN = formatDateDisplayVN(today);

  const wb = XLSX.utils.book_new();
  const sheetConfigs = {};

  // Sheet 1: TỔNG HỢP LƯƠNG GV
  const sumHeaders = [
    'STT', 'GIÁO VIÊN', 'TÊN GỌI', 'HÌNH THỨC LƯƠNG', 'ĐƠN GIÁ 1-1', 'ĐƠN GIÁ 2HV',
    'ĐƠN GIÁ NHÓM', 'SỐ CA DẠY', 'CA 1-1', 'CA 2HV', 'CA NHÓM',
    'LƯƠNG CƠ BẢN', 'THƯỞNG (+)', 'TRỪ (-)', 'THỰC NHẬN',
  ];
  const sumAoa = [
    [`BẢNG TỔNG HỢP LƯƠNG GIÁO VIÊN ${monthLabel} — TRUNG TÂM ÂM NHẠC HAPPY DAYS`],
    [`Ngày xuất: ${dateVN} • Số giáo viên: ${filtered.length} • Lớp 2HV & Nhóm tính 1 đơn giá/ca dạy chung giờ`],
    [],
    sumHeaders,
  ];

  let totCa = 0; let tot11 = 0; let tot2hv = 0; let totGrp = 0;
  let totBase = 0; let totBonus = 0; let totDed = 0; let totNet = 0;

  filtered.forEach((t, idx) => {
    const base = Number(t.base_pay || 0);
    const bonus = Number(t.bonus_total || 0);
    const ded = Number(t.deduction_total || 0);
    const net = Number(t.estimated_pay || 0);
    totCa += Number(t.sessions_month || 0);
    tot11 += Number(t.shifts_1on1 || 0);
    tot2hv += Number(t.shifts_2hv || 0);
    totGrp += Number(t.shifts_group || 0);
    totBase += base; totBonus += bonus; totDed += ded; totNet += net;

    sumAoa.push([
      idx + 1,
      t.full_name || '',
      t.short_name || '',
      t.pay_type === 'base_salary' ? 'Lương tháng' : 'Theo ca',
      Number(t.rate_amount || 0),
      Number(t.rate_2hv || t.rate_amount || 0),
      Number(t.rate_group || t.rate_amount || 0),
      Number(t.sessions_month || 0),
      Number(t.shifts_1on1 || 0),
      Number(t.shifts_2hv || 0),
      Number(t.shifts_group || 0),
      base,
      bonus,
      ded,
      net,
    ]);
  });

  const sumDataStart = 5;
  const sumDataEnd = Math.max(sumDataStart, sumAoa.length);
  const sumTotalRow = sumAoa.length + 1;
  const mkSum = (col, cached) => (filtered.length ? { t: 'n', f: `SUM(${col}${sumDataStart}:${col}${sumDataEnd})`, v: cached } : 0);

  sumAoa.push([
    '', `TỔNG QUỸ LƯƠNG (${filtered.length} GV)`, '', '', '', '', '',
    mkSum('H', totCa), mkSum('I', tot11), mkSum('J', tot2hv), mkSum('K', totGrp),
    mkSum('L', totBase), mkSum('M', totBonus), mkSum('N', totDed), mkSum('O', totNet),
  ]);

  const wsSum = XLSX.utils.aoa_to_sheet(sumAoa);
  wsSum['!cols'] = [
    { wch: 5 }, { wch: 22 }, { wch: 15 }, { wch: 14 }, { wch: 13 }, { wch: 13 },
    { wch: 14 }, { wch: 11 }, { wch: 9 },  { wch: 9 },  { wch: 10 },
    { wch: 15 }, { wch: 14 }, { wch: 14 }, { wch: 16 },
  ];
  wsSum['!autofilter'] = { ref: `A4:O${Math.max(5, sumDataEnd)}` };
  XLSX.utils.book_append_sheet(wb, wsSum, 'TỔNG HỢP LƯƠNG GV');

  sheetConfigs['xl/worksheets/sheet1.xml'] = {
    freeze: { ySplit: 4, xSplit: 3 },
    merges: ['A1:O1', 'A2:O2'],
    ensureEmptyGrid: { fromRow: 1, toRow: sumAoa.length, fromCol: 1, toCol: sumHeaders.length },
    rowHeights: (r) => (r === 1 ? 34 : r === 2 ? 24 : r === 3 ? 8 : r === 4 ? 32 : r === sumTotalRow ? 28 : 22),
    cellStyle: (r, c) => {
      if (r === 1) return S.TITLE_BANNER;
      if (r === 2) return S.SUBTITLE_BAR;
      if (r === 3) return S.DEFAULT;
      if (r === 4) return c >= 12 ? S.HEADER_AMBER : c >= 8 ? S.HEADER_TEAL : S.HEADER_INDIGO;
      if (r === sumTotalRow) {
        if (c >= 12) return S.TOTAL_MONEY;
        if (c >= 8 && c <= 11) return S.TOTAL_CENTER;
        return S.TOTAL_LABEL;
      }
      const zebra = (r - 5) % 2 === 1;
      if (c === 2) return zebra ? S.ZEBRA_BOLD_LEFT : S.BODY_BOLD_LEFT;
      if (c === 15) return S.AUTO_MONEY_BOLD;
      if (c === 5 || c === 6 || c === 7 || (c >= 12 && c <= 14)) return zebra ? S.ZEBRA_MONEY : S.BODY_MONEY;
      if (c === 1 || c === 4 || (c >= 8 && c <= 11)) return zebra ? S.ZEBRA_CENTER : S.BODY_CENTER;
      return zebra ? S.ZEBRA_LEFT : S.BODY_LEFT;
    },
  };

  // Sheets 2..N: Per-teacher detail sheets
  const usedNames = new Set(['TỔNG HỢP LƯƠNG GV']);
  filtered.forEach((t, tIdx) => {
    const baseName = String(t.short_name || `GV_${t.id}`).replace(/[\\/*?:[\]]/g, '').trim().slice(0, 28) || `GV_${t.id}`;
    let sheetName = baseName;
    let dupIdx = 2;
    while (usedNames.has(sheetName.toUpperCase())) {
      sheetName = `${baseName.slice(0, 26)}_${dupIdx}`;
      dupIdx += 1;
    }
    usedNames.add(sheetName.toUpperCase());

    const shiftHeaders = ['STT', 'NGÀY DẠY', 'CA / GIỜ', 'BỘ MÔN', 'KHÓA HỌC', 'HÌNH THỨC', 'HỌC VIÊN', 'SỐ HV', 'ĐƠN GIÁ CA', 'THÀNH TIỀN'];
    const shifts = t.shifts_breakdown || [];
    const adjustments = t.adjustments || [];
    const payLabel = t.pay_type === 'base_salary' ? 'Lương tháng cố định' : 'Tính theo ca dạy';

    const aoa = [
      [`CHI TIẾT LƯƠNG GIÁO VIÊN: ${t.full_name} (${t.short_name}) — ${monthLabel}`],
      [`Hình thức: ${payLabel} • Tổng số ca: ${t.sessions_month || 0} (1-1: ${t.shifts_1on1 || 0}, 2HV: ${t.shifts_2hv || 0}, Nhóm: ${t.shifts_group || 0}) • Thực nhận: ${Number(t.estimated_pay || 0).toLocaleString('vi-VN')} đ`],
      [],
      shiftHeaders,
    ];

    let shiftTotal = 0;
    if (shifts.length) {
      shifts.forEach((sh, i) => {
        const amt = Number(sh.amount || 0);
        shiftTotal += amt;
        aoa.push([
          i + 1,
          makeDateCell(sh.session_date),
          sh.study_time || '',
          sh.subject || '',
          sh.course_name || '',
          sh.class_format || '',
          (sh.students || []).map((st) => st.student_name).join(', '),
          Number(sh.student_count || (sh.students || []).length || 1),
          Number(sh.rate || 0),
          amt,
        ]);
      });
    } else {
      aoa.push(['', '', '', '', 'Không có ca dạy phát sinh trong tháng', '', '', 0, 0, 0]);
    }

    const shiftDataStart = 5;
    const shiftDataEnd = aoa.length;
    const shiftTotalRow = aoa.length + 1;
    aoa.push([
      '', 'TỔNG LƯƠNG CA / CƠ BẢN', '', '', '', '', '',
      shifts.length ? shifts.length : 0,
      '',
      shifts.length ? { t: 'n', f: `SUM(J${shiftDataStart}:J${shiftDataEnd})`, v: shiftTotal } : Number(t.base_pay || 0),
    ]);

    let adjSectionRow = -1;
    let adjHeaderRow = -1;
    let adjStartRow = -1;
    let adjEndRow = -1;
    if (adjustments.length) {
      aoa.push([]);
      adjSectionRow = aoa.length + 1;
      aoa.push(['CÁC KHOẢN THƯỞNG (+) / KHẤU TRỪ (-) TRONG THÁNG']);
      adjHeaderRow = aoa.length + 1;
      aoa.push(['STT', 'NGÀY', 'LOẠI', 'GHI CHÚ / LÝ DO', '', '', '', '', '', 'SỐ TIỀN']);
      adjStartRow = aoa.length + 1;
      adjustments.forEach((adj, i) => {
        const isDed = adj.adj_type === 'deduction';
        const signedAmt = isDed ? -Math.abs(Number(adj.amount || 0)) : Math.abs(Number(adj.amount || 0));
        aoa.push([i + 1, makeDateCell(adj.created_at?.slice(0, 10) || ''), isDed ? 'Khấu trừ (-)' : 'Thưởng (+)', adj.reason || adj.note || '', '', '', '', '', '', signedAmt]);
      });
      adjEndRow = aoa.length;
    }

    aoa.push([]);
    const netRow = aoa.length + 1;
    aoa.push(['', `TỔNG THỰC NHẬN ${monthLabel}`, '', '', '', '', '', '', '', Number(t.estimated_pay || 0)]);

    const wsT = XLSX.utils.aoa_to_sheet(aoa);
    wsT['!cols'] = [
      { wch: 5 }, { wch: 13 }, { wch: 14 }, { wch: 12 }, { wch: 22 },
      { wch: 13 }, { wch: 30 }, { wch: 9 },  { wch: 14 }, { wch: 16 },
    ];
    XLSX.utils.book_append_sheet(wb, wsT, sheetName);

    const merges = ['A1:J1', 'A2:J2', `B${netRow}:I${netRow}`];
    if (adjSectionRow > 0) {
      merges.push(`A${adjSectionRow}:J${adjSectionRow}`, `D${adjHeaderRow}:I${adjHeaderRow}`);
      for (let r = adjStartRow; r <= adjEndRow; r += 1) merges.push(`D${r}:I${r}`);
    }

    sheetConfigs[`xl/worksheets/sheet${tIdx + 2}.xml`] = {
      freeze: { ySplit: 4 },
      merges,
      ensureEmptyGrid: { fromRow: 1, toRow: aoa.length, fromCol: 1, toCol: 10 },
      rowHeights: (r) => (r === 1 ? 34 : r === 2 ? 26 : r === 3 ? 8 : r === 4 || r === adjHeaderRow ? 30 : r === shiftTotalRow || r === netRow ? 28 : 22),
      cellStyle: (r, c) => {
        if (r === 1) return S.TITLE_BANNER;
        if (r === 2) return S.SUBTITLE_BAR;
        if (r === 3 || r === shiftTotalRow + 1 || r === netRow - 1) return S.DEFAULT;
        if (r === 4) return c === 2 ? S.HEADER_DATE : c >= 9 ? S.HEADER_AMBER : S.HEADER_TEAL;
        if (r === shiftTotalRow || r === netRow) return c === 10 ? S.TOTAL_MONEY : c === 8 ? S.TOTAL_CENTER : S.TOTAL_LABEL;
        if (r === adjSectionRow) return S.SECTION_HEADER;
        if (r === adjHeaderRow) return c === 10 ? S.HEADER_AMBER : S.HEADER_INDIGO;
        if (adjStartRow > 0 && r >= adjStartRow && r <= adjEndRow) {
          const adj = adjustments[r - adjStartRow];
          const isDed = adj?.adj_type === 'deduction';
          const zebra = (r - adjStartRow) % 2 === 1;
          if (c === 2) return zebra ? S.DATE_BODY_ZEBRA : S.DATE_BODY;
          if (c === 3) return isDed ? S.DANGER_CENTER : S.SUCCESS_CENTER;
          if (c === 10) return isDed ? S.DANGER_MONEY : S.AUTO_MONEY_BOLD;
          if (c === 1) return zebra ? S.ZEBRA_CENTER : S.BODY_CENTER;
          return zebra ? S.ZEBRA_LEFT : S.BODY_LEFT;
        }
        const zebra = (r - 5) % 2 === 1;
        if (c === 2) return zebra ? S.DATE_BODY_ZEBRA : S.DATE_BODY;
        if (c === 9 || c === 10) return zebra ? S.ZEBRA_MONEY : S.BODY_MONEY;
        if ([1, 3, 4, 6, 8].includes(c)) return zebra ? S.ZEBRA_CENTER : S.BODY_CENTER;
        return zebra ? S.ZEBRA_LEFT : S.BODY_LEFT;
      },
    };
  });

  const rawBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx', compression: true });
  return enhanceXlsxWorkbook(rawBuf, sheetConfigs, { applyThemeStyles: true });
}
