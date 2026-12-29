// Modular Excel (.xlsx) Import Template Builders for Trung tâm Âm nhạc Happy Days.
// Each module generates its own dedicated, uncluttered single-sheet template (with hidden lookup
// reference sheet when needed) featuring native Calendar Date Pickers (OOXML type="date" + dd/mm/yyyy)
// and standardized Time Slot dropdowns (HH:mm-HH:mm) so users never hit date/time format errors.

import * as XLSX from 'xlsx';
import {
  CLASS_FORMATS,
  OFFICIAL_PIANO_COURSES,
  PIANO_CURRICULUMS,
} from './piano-curriculum.mjs';
import {
  XLSX_STYLES,
  enhanceXlsxWorkbook,
  isoToExcelSerial,
  makeDateValidation,
} from './xlsx-dropdowns.mjs';
import { groupHolidayRanges } from './schedule.mjs';

export const STANDARD_STUDY_TIME_SLOTS = [
  '07:30-08:30',
  '08:00-08:30',
  '08:00-08:45',
  '08:00-09:00',
  '08:30-09:00',
  '08:30-09:30',
  '09:00-09:30',
  '09:00-09:45',
  '09:00-10:00',
  '09:30-10:30',
  '10:00-10:30',
  '10:00-11:00',
  '14:00-14:30',
  '14:00-15:00',
  '14:30-15:00',
  '14:30-15:30',
  '15:00-15:30',
  '15:00-15:45',
  '15:00-16:00',
  '15:30-16:00',
  '15:30-16:30',
  '16:00-16:30',
  '16:00-16:45',
  '16:00-17:00',
  '16:30-17:00',
  '16:30-17:15',
  '16:30-17:30',
  '17:00-17:30',
  '17:00-17:45',
  '17:00-18:00',
  '17:30-18:00',
  '17:30-18:15',
  '17:30-18:30',
  '18:00-18:30',
  '18:00-18:45',
  '18:00-19:00',
  '18:30-19:00',
  '18:30-19:15',
  '18:30-19:30',
  '19:00-19:30',
  '19:00-19:45',
  '19:00-20:00',
  '19:30-20:00',
  '19:30-20:15',
  '19:30-20:30',
  '20:00-20:30',
  '20:00-20:45',
  '20:00-21:00',
];

export const STUDY_DAY_CHOICES = [
  '2,4',
  '3,5',
  '4,6',
  '5,7',
  '2,6',
  '3,7',
  '7,CN',
  '2,4,6',
  '3,5,7',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  'CN',
];

export const TEACHER_WORK_DAY_CHOICES = [
  'Thứ 2, 4, 6',
  'Thứ 3, 5, 7',
  'Thứ 2 - Thứ 6',
  'Thứ 2 - Thứ 7',
  'Thứ 7, CN',
  'Cả tuần',
  '2,4',
  '3,5',
  '4,6',
  '5,7',
  '7,CN',
];

export const SUBJECT_CHOICES = ['Piano', 'Piano LCM', 'Guitar', 'Trống', 'Thanh nhạc', 'Violin'];
export const GENDER_CHOICES = ['Nữ', 'Nam'];
export const RELIGION_CHOICES = ['Không', 'Công giáo', 'Phật giáo', 'Tin Lành'];
export const SESSION_CHOICES = [24, 12, 8, 57, 30];
export const DURATION_CHOICES = [30, 45, 60, 90];
export const LEVEL_CHOICES = [
  'SC1', 'SC2', 'SC3', 'CB1', 'CB2', 'CB3', 'TC1', 'TC2', 'TC3', 'NC', 'ĐB',
  'LCM 1', 'LCM 2', 'LCM 3', 'LCM 4', 'LCM 5', 'LCM 6', 'LCM 7', 'LCM 8',
];
export const PAY_TYPE_CHOICES = ['Theo tiết', 'Lương tháng'];
export const LEAD_SOURCE_CHOICES = ['Facebook', 'Zalo', 'Website', 'Giới thiệu', 'Trực tiếp'];
export const LEAD_STATUS_CHOICES = ['Mới đăng ký', 'Đã liên hệ', 'Đã hẹn học thử', 'Đã ghi danh', 'Không phù hợp'];

export const EXCEL_IMPORT_MODULES = {
  students: {
    key: 'students',
    label: 'Học viên',
    filename: 'Mau-Import-Hoc-Vien.xlsx',
    sheetName: 'DS HỌC VIÊN',
    permission: 'canManageStudents',
    description: 'Nhập danh sách Học viên & khóa đăng ký (có chọn lịch ngày sinh/ngày bắt đầu & khung giờ học)',
  },
  courses: {
    key: 'courses',
    label: 'Khóa học',
    filename: 'Mau-Import-Khoa-Hoc.xlsx',
    sheetName: 'KHÓA HỌC',
    permission: 'canManageCourses',
    description: 'Nhập bảng giá & danh mục Khóa học mới',
  },
  teachers: {
    key: 'teachers',
    label: 'Giáo viên',
    filename: 'Mau-Import-Giao-Vien.xlsx',
    sheetName: 'GIÁO VIÊN',
    permission: 'canManageTeachers',
    description: 'Nhập hồ sơ Giáo viên, ngày làm việc & mức lương',
  },
  curriculums: {
    key: 'curriculums',
    label: 'Kho Giáo trình',
    filename: 'Mau-Import-Giao-Trinh.xlsx',
    sheetName: 'GIÁO TRÌNH',
    permission: 'canManageFinance',
    description: 'Nhập danh mục Giáo trình / Học cụ & tồn kho (có chọn lịch ngày nhập)',
  },
  holidays: {
    key: 'holidays',
    label: 'Ngày lễ nghỉ',
    filename: 'Mau-Import-Ngay-Le.xlsx',
    sheetName: 'NGÀY LỄ NGHỈ',
    permission: 'canManageCourses',
    description: 'Nhập lịch Ngày lễ nghỉ toàn trung tâm (có chọn lịch ngày nghỉ, tự dời lịch học)',
  },
  leads: {
    key: 'leads',
    label: 'Khách học thử',
    filename: 'Mau-Import-Khach-Hoc-Thu.xlsx',
    sheetName: 'KHÁCH HỌC THỬ',
    permission: 'canManageLeads',
    description: 'Nhập danh sách Khách đăng ký tư vấn / học thử (có chọn lịch & khung giờ hẹn)',
  },
  all: {
    key: 'all',
    label: 'Tổng hợp (Nhiều sheet)',
    filename: 'Mau-Import-Happy-Days.xlsx',
    sheetName: 'DS HỌC VIÊN Full',
    permission: 'canManageStudents',
    description: 'File mẫu đầy đủ 6 sheet (tương thích cấu trúc cũ)',
  },
};

export function normalizeTemplateModule(raw) {
  const key = String(raw || '').trim().toLowerCase();
  if (key && key in EXCEL_IMPORT_MODULES) return key;
  return 'all';
}

function makeDateCell(isoStr) {
  const serial = isoToExcelSerial(isoStr);
  if (serial !== null) return { t: 'n', v: serial };
  return '';
}

function mergeTimeSlots(existingTimes = []) {
  const set = new Set(STANDARD_STUDY_TIME_SLOTS);
  for (const t of existingTimes || []) {
    const clean = String(t || '').trim();
    if (/^\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}$/.test(clean)) {
      const normalized = clean.replace(/\s+/g, '');
      set.add(normalized);
    }
  }
  return Array.from(set).sort();
}

function buildLookupPairs(courses) {
  const livePriceByName = new Map(
    (courses || []).map((c) => [String(c.name || '').trim().toLowerCase(), Number(c.price || 0)])
  );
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
  return { lookupPairs, livePriceByName };
}

function buildStudentsSheetData({
  refSheetName,
  teacherFormula,
  courseNameFormula,
  coursePriceLookupRange,
  currLastRow,
  lookupLastRow,
  timeSlotsCount,
  teacherNames,
  livePriceByName,
  today,
  maxInputRow = 200,
  titleText = 'MẪU NHẬP DANH SÁCH HỌC VIÊN — TRUNG TÂM ÂM NHẠC HAPPY DAYS',
}) {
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

  const makeAutoFormulas = (r) => ({
    stt: { t: 'n', f: `IF(C${r}="","",ROW()-4)` },
    birthYear: { t: 'n', f: `IF(D${r}="","",YEAR(D${r}))` },
    level: { t: 's', f: `IF(I${r}="","",IFERROR(VLOOKUP(I${r},'${refSheetName}'!$A$2:$C$${currLastRow},2,FALSE),""))` },
    course: {
      t: 's',
      f: `IF(OR(I${r}="",K${r}="",T${r}=""),"",IFERROR(VLOOKUP(VLOOKUP(I${r},'${refSheetName}'!$A$2:$C$${currLastRow},3,FALSE)&"|"&K${r}&"|"&T${r},'${refSheetName}'!$L$2:$R$${lookupLastRow},2,FALSE),""))`,
    },
    perSession: { t: 'n', f: `IF(OR(U${r}="",T${r}=""),"",ROUND(U${r}/T${r},0))` },
    tuition: {
      t: 'n',
      f: `IF(R${r}="","",IFERROR(VLOOKUP(R${r},${coursePriceLookupRange},FALSE),""))`,
    },
  });

  const sampleFormulas = makeAutoFormulas(5);
  const samplePrice = livePriceByName.get('sc1 & sc2_cn 30_12b') || 3060000;

  const hvRows = [
    [titleText],
    [
      'Hướng dẫn: Điền học viên từ dòng 5 (dòng 5 là mẫu). Các cột Xanh dương (NGÀY SINH, NGÀY ĐỔI GT, NGÀY BẮT ĐẦU): nhấp đúp mở Lịch trên Google Sheets hoặc nhập dd/mm/yyyy trên Excel • Cột GIỜ HỌC chọn từ mũi tên xổ xuống • Chọn 3 cột Xanh ngọc (I: GIÁO TRÌNH • K: HÌNH THỨC • T: SỐ BUỔI) → tự nhảy TRÌNH ĐỘ, KHÓA HỌC & MỨC HP!',
    ],
    [],
    hvHeaders,
    [
      { ...sampleFormulas.stt, v: 1 },
      'An',
      'Lê Thụy Tâm An',
      makeDateCell('2016-01-30'),
      { ...sampleFormulas.birthYear, v: 2016 },
      'Chị Diệu Trang',
      '0909759026',
      'Piano',
      'Adv 1',
      { ...sampleFormulas.level, v: 'SC2' },
      "Cá nhân 30'",
      makeDateCell('2026-10-12'),
      'Công giáo',
      'Nữ',
      teacherNames[0] || 'Sr Mỹ Anh',
      '2,4',
      '17:00-17:30',
      { ...sampleFormulas.course, v: 'SC1 & SC2_CN 30_12b' },
      { ...sampleFormulas.perSession, v: Math.round(samplePrice / 12) },
      12,
      { ...sampleFormulas.tuition, v: samplePrice },
      makeDateCell(today),
      '',
      '',
      0,
      '',
    ],
  ];

  for (let r = 6; r <= maxInputRow; r += 1) {
    const f = makeAutoFormulas(r);
    hvRows.push([
      f.stt, '', '', '', f.birthYear, '', '', '',
      '', f.level, '', '', '', '', '', '', '',
      f.course, f.perSession, '', f.tuition,
      '', '', '', '', '',
    ]);
  }

  const wsHv = XLSX.utils.aoa_to_sheet(hvRows);
  wsHv['!cols'] = [
    { wch: 5 },  { wch: 11 }, { wch: 24 }, { wch: 14 }, { wch: 10 }, { wch: 20 },
    { wch: 13 }, { wch: 13 }, { wch: 22 }, { wch: 10 }, { wch: 14 }, { wch: 14 },
    { wch: 12 }, { wch: 10 }, { wch: 14 }, { wch: 11 }, { wch: 15 }, { wch: 24 },
    { wch: 14 }, { wch: 10 }, { wch: 15 }, { wch: 14 }, { wch: 15 }, { wch: 14 },
    { wch: 12 }, { wch: 24 },
  ];
  wsHv['!autofilter'] = { ref: `A4:Z${maxInputRow}` };

  const formatCount = CLASS_FORMATS.length;
  const validations = [
    // Native Calendar Date Pickers (dd/mm/yyyy)
    makeDateValidation(`D5:D${maxInputRow}`, {
      minDate: '1950-01-01',
      maxDate: '2099-12-31',
      promptTitle: 'Chọn Ngày sinh (dd/mm/yyyy)',
      prompt: 'Google Sheets: nhấp đúp để mở LỊCH chọn ngày sinh (Năm sinh sẽ tự tính). Excel: nhập dd/mm/yyyy (VD: 30/01/2016).',
    }),
    makeDateValidation(`L5:L${maxInputRow}`, {
      minDate: '2000-01-01',
      maxDate: '2099-12-31',
      promptTitle: 'Chọn Ngày đổi giáo trình',
      prompt: 'Google Sheets: nhấp đúp mở LỊCH chọn ngày. Excel: nhập dd/mm/yyyy (VD: 15/12/2026). Có thể bỏ trống.',
    }),
    makeDateValidation(`V5:V${maxInputRow}`, {
      minDate: '2000-01-01',
      maxDate: '2099-12-31',
      promptTitle: 'Chọn Ngày bắt đầu khóa học',
      prompt: 'Google Sheets: nhấp đúp mở LỊCH chọn ngày khai giảng. Excel: nhập dd/mm/yyyy (VD: 18/12/2026).',
    }),
    makeDateValidation(`W5:W${maxInputRow}`, {
      minDate: '2000-01-01',
      maxDate: '2099-12-31',
      promptTitle: 'Ngày dự kiến kết thúc (Tùy chọn)',
      prompt: 'Có thể bỏ trống — hệ thống sẽ tự động tính ngày kết thúc theo lịch học & ngày lễ khi Import.',
      errorStyle: 'warning',
    }),
    // Dropdowns
    { sqref: `H5:H${maxInputRow}`, formula1: `'${refSheetName}'!$F$2:$F$${1 + SUBJECT_CHOICES.length}`, errorStyle: 'information' },
    {
      sqref: `I5:I${maxInputRow}`,
      formula1: `'${refSheetName}'!$A$2:$A$${currLastRow}`,
      errorStyle: 'information',
      promptTitle: '1. Chọn Giáo trình',
      prompt: 'Chọn giáo trình Piano hoặc LCM để tự động điền Trình độ (J), Khóa học (R) và Mức HP (U).',
    },
    {
      sqref: `K5:K${maxInputRow}`,
      formula1: `'${refSheetName}'!$D$2:$D$${1 + formatCount}`,
      errorStyle: 'information',
      promptTitle: '2. Chọn Hình thức lớp',
      prompt: "Chọn Nhóm, Cá nhân 30', Cá nhân 45' hoặc 2HV.",
    },
    { sqref: `M5:M${maxInputRow}`, formula1: `'${refSheetName}'!$I$2:$I$${1 + RELIGION_CHOICES.length}`, errorStyle: 'information' },
    { sqref: `N5:N${maxInputRow}`, formula1: `'${refSheetName}'!$H$2:$H$${1 + GENDER_CHOICES.length}` },
    { sqref: `O5:O${maxInputRow}`, formula1: teacherFormula, errorStyle: 'information' },
    {
      sqref: `P5:P${maxInputRow}`,
      formula1: `'${refSheetName}'!$G$2:$G$${1 + STUDY_DAY_CHOICES.length}`,
      errorStyle: 'information',
      promptTitle: 'Chọn Thứ / Ngày học',
      prompt: 'Chọn cặp thứ học trong tuần (VD: 2,4 • 3,5 • 7,CN).',
    },
    {
      sqref: `Q5:Q${maxInputRow}`,
      formula1: `'${refSheetName}'!$S$2:$S$${1 + timeSlotsCount}`,
      errorStyle: 'warning',
      promptTitle: 'Chọn Khung giờ học (HH:mm-HH:mm)',
      prompt: 'Chọn giờ học từ danh sách xổ xuống (VD: 17:00-17:30, 18:00-19:00) để tránh sai định dạng thời gian.',
      errorTitle: 'Kiểm tra lại định dạng giờ học',
      error: 'Nên chọn khung giờ chuẩn HH:mm-HH:mm từ danh sách (VD: 17:00-18:00).',
    },
    {
      sqref: `R5:R${maxInputRow}`,
      formula1: courseNameFormula,
      errorStyle: 'information',
      promptTitle: 'Khóa học (Tự động / Chọn tay)',
      prompt: 'Tự động điền khi chọn Giáo trình (I) + Hình thức lớp (K) + Số buổi (T). Với môn khác có thể xổ xuống chọn trực tiếp.',
    },
    {
      sqref: `T5:T${maxInputRow}`,
      formula1: `'${refSheetName}'!$E$2:$E$${1 + SESSION_CHOICES.length}`,
      errorStyle: 'information',
      promptTitle: '3. Chọn Số buổi',
      prompt: "Khóa thường: Nhóm (8/12/24), Cá nhân & 2HV (12). LCM: Nhóm (57), 2HV & CN 45' (30).",
    },
  ];

  const S = XLSX_STYLES;
  const TEAL_HEADER_COLS = new Set([8, 9, 11, 15, 16, 20]); // Dropdown cols: H, I, K, O, P, T
  const DATE_HEADER_COLS = new Set([4, 12, 17, 22, 23]);    // Date/Time cols: D, L, Q, V, W
  const AMBER_HEADER_COLS = new Set([5, 10, 18, 19, 21]);   // Auto-formula cols: E, J, R, S, U
  const CENTER_COLS = new Set([1, 13, 14, 24]);

  const sheetConfig = {
    validations,
    freeze: { ySplit: 4, xSplit: 3 },
    merges: ['A1:Z1', 'A2:Z2'],
    ensureEmptyGrid: { fromRow: 1, toRow: maxInputRow, fromCol: 1, toCol: 26 },
    rowHeights: (r) => (r === 1 ? 34 : r === 2 ? 32 : r === 3 ? 8 : r === 4 ? 34 : 24),
    cellStyle: (r, c) => {
      if (r === 1) return S.TITLE_BANNER;
      if (r === 2) return S.SUBTITLE_BAR;
      if (r === 3) return S.DEFAULT;
      if (r === 4) {
        if (DATE_HEADER_COLS.has(c)) return S.HEADER_DATE;
        if (TEAL_HEADER_COLS.has(c)) return S.HEADER_TEAL;
        if (AMBER_HEADER_COLS.has(c)) return S.HEADER_AMBER;
        return S.HEADER_INDIGO;
      }
      const zebra = r % 2 === 0;
      // Date picker columns
      if (c === 4 || c === 12 || c === 22 || c === 23) return zebra ? S.DATE_ZEBRA : S.DATE_INPUT;
      // Time slot dropdown column
      if (c === 17) return S.TIME_SLOT_INPUT;
      // Auto-formula columns
      if (c === 5 || c === 10) return S.AUTO_CENTER;
      if (c === 18) return S.AUTO_BOLD_LEFT;
      if (c === 19) return S.AUTO_MONEY;
      if (c === 21) return S.AUTO_MONEY_BOLD;
      // Dropdown input columns
      if (c === 9) return S.INPUT_LEFT;
      if (c === 8 || c === 11 || c === 15 || c === 16) return S.INPUT_CENTER;
      if (c === 20) return S.INPUT_BOLD_CENTER;
      // Regular columns
      if (c === 3) return zebra ? S.ZEBRA_BOLD_LEFT : S.BODY_BOLD_LEFT;
      if (c === 7) return zebra ? S.ZEBRA_PHONE : S.TEXT_PHONE;
      if (c === 25) return zebra ? S.ZEBRA_MONEY : S.BODY_MONEY;
      if (CENTER_COLS.has(c)) return zebra ? S.ZEBRA_CENTER : S.BODY_CENTER;
      return zebra ? S.ZEBRA_LEFT : S.BODY_LEFT;
    },
  };

  return { wsHv, sheetConfig };
}

function buildRefSheet({ courses, teacherNames, timeSlots, lookupPairs }) {
  const formatNames = CLASS_FORMATS.map((f) => f.value);
  const courseList = (courses || []).map((c) => [c.name, Number(c.price || 0)]);
  const maxRefRows = Math.max(
    PIANO_CURRICULUMS.length,
    lookupPairs.length,
    formatNames.length,
    SESSION_CHOICES.length,
    STUDY_DAY_CHOICES.length,
    GENDER_CHOICES.length,
    RELIGION_CHOICES.length,
    SUBJECT_CHOICES.length,
    teacherNames.length,
    timeSlots.length,
    courseList.length
  );

  // Columns:
  // A: GIÁO TRÌNH | B: TRÌNH ĐỘ | C: NHÓM GIÁ | D: HÌNH THỨC LỚP | E: SỐ BUỔI
  // F: BỘ MÔN | G: NGÀY HỌC | H: GIỚI TÍNH | I: TÔN GIÁO | J: GIÁO VIÊN | K: ''
  // L: MÃ TRA CỨU | M: KHÓA HỌC | N: NHÓM GIÁ | O: HÌNH THỨC | P: SỐ BUỔI | Q: HỌC PHÍ | R: HP/TIẾT
  // S: KHUNG GIỜ HỌC | T: DS KHÓA HỌC | U: GIÁ KHÓA HỌC
  const refRows = [
    [
      'GIÁO TRÌNH', 'TRÌNH ĐỘ', 'NHÓM GIÁ', 'HÌNH THỨC LỚP', 'SỐ BUỔI',
      'BỘ MÔN', 'NGÀY HỌC', 'GIỚI TÍNH', 'TÔN GIÁO', 'GIÁO VIÊN', '',
      'MÃ TRA CỨU', 'KHÓA HỌC', 'NHÓM GIÁ', 'HÌNH THỨC', 'SỐ BUỔI', 'HỌC PHÍ', 'HP/TIẾT',
      'KHUNG GIỜ HỌC', 'DS KHÓA HỌC', 'GIÁ KHÓA HỌC',
    ],
  ];

  for (let i = 0; i < maxRefRows; i += 1) {
    const curr = PIANO_CURRICULUMS[i];
    const lk = lookupPairs[i];
    const cr = courseList[i];
    refRows.push([
      curr ? curr.name : '',
      curr ? curr.level : '',
      curr ? curr.pricingGroup : '',
      formatNames[i] ?? '',
      SESSION_CHOICES[i] ?? '',
      SUBJECT_CHOICES[i] ?? '',
      STUDY_DAY_CHOICES[i] ?? '',
      GENDER_CHOICES[i] ?? '',
      RELIGION_CHOICES[i] ?? '',
      teacherNames[i] ?? '',
      '',
      lk ? lk[0] : '',
      lk ? lk[1] : '',
      lk ? lk[2] : '',
      lk ? lk[3] : '',
      lk ? lk[4] : '',
      lk ? lk[5] : '',
      lk ? lk[6] : '',
      timeSlots[i] ?? '',
      cr ? cr[0] : '',
      cr ? cr[1] : '',
    ]);
  }

  const wsRef = XLSX.utils.aoa_to_sheet(refRows);
  wsRef['!cols'] = [
    { wch: 24 }, { wch: 10 }, { wch: 13 }, { wch: 14 }, { wch: 10 },
    { wch: 13 }, { wch: 10 }, { wch: 10 }, { wch: 12 }, { wch: 14 }, { wch: 3 },
    { wch: 28 }, { wch: 22 }, { wch: 13 }, { wch: 14 }, { wch: 10 }, { wch: 14 }, { wch: 12 },
    { wch: 14 }, { wch: 26 }, { wch: 14 },
  ];

  const S = XLSX_STYLES;
  const refConfig = {
    freeze: { ySplit: 1 },
    ensureEmptyGrid: { fromRow: 1, toRow: refRows.length, fromCol: 1, toCol: 21 },
    rowHeights: (r) => (r === 1 ? 30 : 21),
    cellStyle: (r, c) => {
      if (c === 11) return S.DEFAULT;
      if (r === 1) {
        if (c <= 10 || c === 19) return S.HEADER_TEAL;
        return S.HEADER_AMBER;
      }
      const zebra = r % 2 === 1;
      if (c === 13 || c === 20) return S.AUTO_BOLD_LEFT;
      if (c === 17 || c === 21) return S.AUTO_MONEY_BOLD;
      if (c === 18) return S.AUTO_MONEY;
      if (c === 2 || c === 3 || c === 4 || c === 5 || c === 7 || c === 8 || c === 14 || c === 15 || c === 16 || c === 19) {
        return zebra ? S.ZEBRA_CENTER : S.BODY_CENTER;
      }
      return zebra ? S.ZEBRA_LEFT : S.BODY_LEFT;
    },
  };

  return {
    wsRef,
    refConfig,
    currLastRow: PIANO_CURRICULUMS.length + 1,
    lookupLastRow: lookupPairs.length + 1,
    courseRefLastRow: Math.max(2, courseList.length + 1),
    teacherRefLastRow: Math.max(2, teacherNames.length + 1),
  };
}

/**
 * Module 1: STUDENTS ONLY (1 visible sheet: 'DS HỌC VIÊN' + hidden 'TRA CỨU')
 */
function buildStudentsOnlyTemplate(ctx) {
  const { courses, teacherNames, timeSlots, today } = ctx;
  const { lookupPairs, livePriceByName } = buildLookupPairs(courses);
  const refSheetName = 'TRA CỨU';
  const ref = buildRefSheet({ courses, teacherNames, timeSlots, lookupPairs });

  const { wsHv, sheetConfig } = buildStudentsSheetData({
    refSheetName,
    teacherFormula: `'${refSheetName}'!$J$2:$J$${ref.teacherRefLastRow}`,
    courseNameFormula: `'${refSheetName}'!$T$2:$T$${ref.courseRefLastRow}`,
    coursePriceLookupRange: `'${refSheetName}'!$T$2:$U$${ref.courseRefLastRow},2`,
    currLastRow: ref.currLastRow,
    lookupLastRow: ref.lookupLastRow,
    timeSlotsCount: timeSlots.length,
    teacherNames,
    livePriceByName,
    today,
  });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsHv, 'DS HỌC VIÊN');
  XLSX.utils.book_append_sheet(wb, ref.wsRef, refSheetName);
  const rawBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  return enhanceXlsxWorkbook(
    rawBuf,
    {
      'xl/worksheets/sheet1.xml': sheetConfig,
      'xl/worksheets/sheet2.xml': ref.refConfig,
    },
    { applyThemeStyles: true, hiddenSheets: [refSheetName] }
  );
}

/**
 * Module 2: COURSES ONLY (1 visible sheet: 'KHÓA HỌC' + hidden 'TRA CỨU')
 */
function buildCoursesOnlyTemplate(ctx) {
  const { courses } = ctx;
  const MAX_ROW = 150;
  const refSheetName = 'TRA CỨU';
  const formatNames = CLASS_FORMATS.map((f) => f.value);
  const deptChoices = ['Âm nhạc'];

  const headers = [
    'STT',
    'PHÂN MÔN',
    'BỘ MÔN',
    'HÌNH THỨC',
    'TRÌNH ĐỘ',
    'TÊN KHÓA HỌC',
    'SỐ BUỔI',
    'GIÁ KHÓA HỌC',
    'HP / BUỔI',
    'THỜI LƯỢNG (PHÚT)',
  ];

  const sampleCourse = courses[0] || {
    department: 'Âm nhạc',
    subject: 'Piano',
    class_format: 'Nhóm',
    level: 'SC1',
    name: 'SC1 & SC2_N_24b',
    sessions_count: 24,
    price: 3500000,
    duration_minutes: 60,
  };

  const rows = [
    ['MẪU NHẬP DANH MỤC KHÓA HỌC — TRUNG TÂM ÂM NHẠC HAPPY DAYS'],
    ['Hướng dẫn: Nhập các khóa học mới từ dòng 6 (dòng 5 là mẫu sẵn trong hệ thống, sẽ tự bỏ qua nếu trùng). Các cột Xanh ngọc hỗ trợ chọn từ mũi tên xổ xuống; cột HP / BUỔI tự động tính.'],
    [],
    headers,
    [
      { t: 'n', f: 'IF(F5="","",ROW()-4)', v: 1 },
      sampleCourse.department || 'Âm nhạc',
      sampleCourse.subject || 'Piano',
      sampleCourse.class_format || 'Nhóm',
      sampleCourse.level || 'SC1',
      sampleCourse.name,
      Number(sampleCourse.sessions_count || 12),
      Number(sampleCourse.price || 0),
      {
        t: 'n',
        f: 'IF(OR(G5="",H5=""),"",ROUND(H5/MAX(1,G5),0))',
        v: Math.round(Number(sampleCourse.price || 0) / Math.max(1, Number(sampleCourse.sessions_count || 12))),
      },
      Number(sampleCourse.duration_minutes || 60),
    ],
  ];

  for (let r = 6; r <= MAX_ROW; r += 1) {
    rows.push([
      { t: 'n', f: `IF(F${r}="","",ROW()-4)` },
      '', '', '', '', '', '', '',
      { t: 'n', f: `IF(OR(G${r}="",H${r}=""),"",ROUND(H${r}/MAX(1,G${r}),0))` },
      '',
    ]);
  }

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 6 }, { wch: 13 }, { wch: 15 }, { wch: 15 }, { wch: 12 },
    { wch: 30 }, { wch: 11 }, { wch: 16 }, { wch: 15 }, { wch: 18 },
  ];
  ws['!autofilter'] = { ref: `A4:J${MAX_ROW}` };

  const maxRef = Math.max(deptChoices.length, SUBJECT_CHOICES.length, formatNames.length, LEVEL_CHOICES.length, SESSION_CHOICES.length, DURATION_CHOICES.length);
  const refRows = [['PHÂN MÔN', 'BỘ MÔN', 'HÌNH THỨC', 'TRÌNH ĐỘ', 'SỐ BUỔI', 'THỜI LƯỢNG']];
  for (let i = 0; i < maxRef; i += 1) {
    refRows.push([
      deptChoices[i] ?? '',
      SUBJECT_CHOICES[i] ?? '',
      formatNames[i] ?? '',
      LEVEL_CHOICES[i] ?? '',
      SESSION_CHOICES[i] ?? '',
      DURATION_CHOICES[i] ?? '',
    ]);
  }
  const wsRef = XLSX.utils.aoa_to_sheet(refRows);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'KHÓA HỌC');
  XLSX.utils.book_append_sheet(wb, wsRef, refSheetName);
  const rawBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  const S = XLSX_STYLES;
  const TEAL_COLS = new Set([2, 3, 4, 5, 7, 10]);
  return enhanceXlsxWorkbook(
    rawBuf,
    {
      'xl/worksheets/sheet1.xml': {
        validations: [
          { sqref: `B5:B${MAX_ROW}`, formula1: `'${refSheetName}'!$A$2:$A$${1 + deptChoices.length}`, errorStyle: 'information' },
          { sqref: `C5:C${MAX_ROW}`, formula1: `'${refSheetName}'!$B$2:$B$${1 + SUBJECT_CHOICES.length}`, errorStyle: 'information' },
          { sqref: `D5:D${MAX_ROW}`, formula1: `'${refSheetName}'!$C$2:$C$${1 + formatNames.length}`, errorStyle: 'information' },
          { sqref: `E5:E${MAX_ROW}`, formula1: `'${refSheetName}'!$D$2:$D$${1 + LEVEL_CHOICES.length}`, errorStyle: 'information' },
          { sqref: `G5:G${MAX_ROW}`, formula1: `'${refSheetName}'!$E$2:$E$${1 + SESSION_CHOICES.length}`, errorStyle: 'information' },
          { sqref: `J5:J${MAX_ROW}`, formula1: `'${refSheetName}'!$F$2:$F$${1 + DURATION_CHOICES.length}`, errorStyle: 'information' },
        ],
        freeze: { ySplit: 4 },
        merges: ['A1:J1', 'A2:J2'],
        ensureEmptyGrid: { fromRow: 1, toRow: MAX_ROW, fromCol: 1, toCol: 10 },
        rowHeights: (r) => (r === 1 ? 34 : r === 2 ? 28 : r === 3 ? 8 : r === 4 ? 32 : 24),
        cellStyle: (r, c) => {
          if (r === 1) return S.TITLE_BANNER;
          if (r === 2) return S.SUBTITLE_BAR;
          if (r === 3) return S.DEFAULT;
          if (r === 4) {
            if (c === 9) return S.HEADER_AMBER;
            if (TEAL_COLS.has(c)) return S.HEADER_TEAL;
            return S.HEADER_INDIGO;
          }
          const zebra = r % 2 === 0;
          if (c === 9) return S.AUTO_MONEY;
          if (TEAL_COLS.has(c)) return S.INPUT_CENTER;
          if (c === 6) return zebra ? S.ZEBRA_BOLD_LEFT : S.BODY_BOLD_LEFT;
          if (c === 8) return zebra ? S.ZEBRA_MONEY : S.BODY_MONEY;
          if (c === 1) return zebra ? S.ZEBRA_CENTER : S.BODY_CENTER;
          return zebra ? S.ZEBRA_LEFT : S.BODY_LEFT;
        },
      },
    },
    { applyThemeStyles: true, hiddenSheets: [refSheetName] }
  );
}

/**
 * Module 3: TEACHERS ONLY (1 visible sheet: 'GIÁO VIÊN' + hidden 'TRA CỨU')
 */
function buildTeachersOnlyTemplate(ctx) {
  const { teachers, branches } = ctx;
  const MAX_ROW = 100;
  const refSheetName = 'TRA CỨU';
  const branchChoices = branches.length ? branches : ['Happy Days'];
  const deptChoices = ['Âm nhạc'];

  const headers = [
    'STT',
    'HỌ VÀ TÊN',
    'TÊN GỌI',
    'PHÂN MÔN',
    'CHUYÊN MÔN',
    'SĐT',
    'EMAIL',
    'NGÀY LÀM VIỆC',
    'SỐ TIẾT / BUỔI',
    'LOẠI LƯƠNG',
    'MỨC LƯƠNG',
    'CƠ SỞ',
    'LỊCH SỬ LÀM VIỆC',
  ];

  const sampleT = teachers[0] || {
    full_name: 'Sr Nguyễn Mỹ Anh',
    short_name: 'Sr Mỹ Anh',
    department: 'Âm nhạc',
    subjects: 'Piano, Piano LCM',
    phone: '0909111222',
    email: 'myanh@happydays.edu.vn',
    work_days: 'Thứ 2, 4, 6',
    periods_note: '4 tiết/buổi',
    pay_type: 'per_session',
    rate_amount: 120000,
    branch_name: branchChoices[0],
    work_history: '',
  };

  const rows = [
    ['MẪU NHẬP HỒ SƠ GIÁO VIÊN — TRUNG TÂM ÂM NHẠC HAPPY DAYS'],
    ['Hướng dẫn: Nhập giáo viên mới từ dòng 6 (dòng 5 là mẫu, tự bỏ qua nếu trùng tên). Chọn nhanh Phân môn, Ngày làm việc, Loại lương & Cơ sở từ mũi tên xổ xuống; cột SĐT đã định dạng chữ giữ số 0 đầu.'],
    [],
    headers,
    [
      { t: 'n', f: 'IF(B5="","",ROW()-4)', v: 1 },
      sampleT.full_name,
      sampleT.short_name,
      sampleT.department || 'Âm nhạc',
      sampleT.subjects || 'Piano',
      sampleT.phone || '',
      sampleT.email || '',
      sampleT.work_days || 'Thứ 2, 4, 6',
      sampleT.periods_note || '',
      sampleT.pay_type === 'base_salary' ? 'Lương tháng' : 'Theo tiết',
      Number(sampleT.rate_amount || 80000),
      sampleT.branch_name || branchChoices[0],
      sampleT.work_history || '',
    ],
  ];

  for (let r = 6; r <= MAX_ROW; r += 1) {
    rows.push([
      { t: 'n', f: `IF(B${r}="","",ROW()-4)` },
      '', '', '', '', '', '', '', '', '', '', '', '',
    ]);
  }

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 6 }, { wch: 24 }, { wch: 15 }, { wch: 13 }, { wch: 22 }, { wch: 14 },
    { wch: 24 }, { wch: 18 }, { wch: 15 }, { wch: 14 }, { wch: 15 }, { wch: 18 }, { wch: 24 },
  ];
  ws['!autofilter'] = { ref: `A4:M${MAX_ROW}` };

  const maxRef = Math.max(deptChoices.length, SUBJECT_CHOICES.length, TEACHER_WORK_DAY_CHOICES.length, PAY_TYPE_CHOICES.length, branchChoices.length);
  const refRows = [['PHÂN MÔN', 'CHUYÊN MÔN', 'NGÀY LÀM VIỆC', 'LOẠI LƯƠNG', 'CƠ SỞ']];
  for (let i = 0; i < maxRef; i += 1) {
    refRows.push([
      deptChoices[i] ?? '',
      SUBJECT_CHOICES[i] ?? '',
      TEACHER_WORK_DAY_CHOICES[i] ?? '',
      PAY_TYPE_CHOICES[i] ?? '',
      branchChoices[i] ?? '',
    ]);
  }
  const wsRef = XLSX.utils.aoa_to_sheet(refRows);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'GIÁO VIÊN');
  XLSX.utils.book_append_sheet(wb, wsRef, refSheetName);
  const rawBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  const S = XLSX_STYLES;
  const TEAL_COLS = new Set([4, 8, 10, 12]);
  return enhanceXlsxWorkbook(
    rawBuf,
    {
      'xl/worksheets/sheet1.xml': {
        validations: [
          { sqref: `D5:D${MAX_ROW}`, formula1: `'${refSheetName}'!$A$2:$A$${1 + deptChoices.length}`, errorStyle: 'information' },
          { sqref: `E5:E${MAX_ROW}`, formula1: `'${refSheetName}'!$B$2:$B$${1 + SUBJECT_CHOICES.length}`, errorStyle: 'information' },
          { sqref: `H5:H${MAX_ROW}`, formula1: `'${refSheetName}'!$C$2:$C$${1 + TEACHER_WORK_DAY_CHOICES.length}`, errorStyle: 'information' },
          { sqref: `J5:J${MAX_ROW}`, formula1: `'${refSheetName}'!$D$2:$D$${1 + PAY_TYPE_CHOICES.length}` },
          { sqref: `L5:L${MAX_ROW}`, formula1: `'${refSheetName}'!$E$2:$E$${1 + branchChoices.length}`, errorStyle: 'information' },
        ],
        freeze: { ySplit: 4, xSplit: 3 },
        merges: ['A1:M1', 'A2:M2'],
        ensureEmptyGrid: { fromRow: 1, toRow: MAX_ROW, fromCol: 1, toCol: 13 },
        rowHeights: (r) => (r === 1 ? 34 : r === 2 ? 28 : r === 3 ? 8 : r === 4 ? 32 : 24),
        cellStyle: (r, c) => {
          if (r === 1) return S.TITLE_BANNER;
          if (r === 2) return S.SUBTITLE_BAR;
          if (r === 3) return S.DEFAULT;
          if (r === 4) {
            if (TEAL_COLS.has(c)) return S.HEADER_TEAL;
            return S.HEADER_INDIGO;
          }
          const zebra = r % 2 === 0;
          if (TEAL_COLS.has(c)) return S.INPUT_CENTER;
          if (c === 2 || c === 3) return zebra ? S.ZEBRA_BOLD_LEFT : S.BODY_BOLD_LEFT;
          if (c === 6) return zebra ? S.ZEBRA_PHONE : S.TEXT_PHONE;
          if (c === 11) return zebra ? S.ZEBRA_MONEY : S.BODY_MONEY;
          if (c === 1) return zebra ? S.ZEBRA_CENTER : S.BODY_CENTER;
          return zebra ? S.ZEBRA_LEFT : S.BODY_LEFT;
        },
      },
    },
    { applyThemeStyles: true, hiddenSheets: [refSheetName] }
  );
}

/**
 * Module 4: CURRICULUMS ONLY (1 visible sheet: 'GIÁO TRÌNH' + hidden 'TRA CỨU')
 */
function buildCurriculumsOnlyTemplate(ctx) {
  const { curriculums, branches, today } = ctx;
  const MAX_ROW = 150;
  const refSheetName = 'TRA CỨU';
  const branchChoices = branches.length ? branches : ['Happy Days'];
  const deptChoices = ['Âm nhạc'];

  const headers = [
    'STT',
    'TÊN HỌC CỤ / GIÁO TRÌNH',
    'PHÂN MÔN',
    'NGÀY NHẬP',
    'GIÁ NHẬP',
    'GIÁ BÁN',
    'SL NHẬP',
    'SL ĐÃ BÁN',
    'TỒN KHO',
    'SẮP HẾT?',
    'CƠ SỞ',
  ];

  const sampleG = curriculums[0] || {
    name: 'Happy Piano 1A',
    department: 'Âm nhạc',
    import_date: today,
    cost_price: 80000,
    sell_price: 120000,
    qty_in: 20,
    qty_sold: 5,
    stock: 15,
    branch_name: branchChoices[0],
  };

  const sampleDateIso = /^\d{4}-\d{2}-\d{2}/.test(String(sampleG.import_date || ''))
    ? String(sampleG.import_date).slice(0, 10)
    : today;

  const rows = [
    ['MẪU NHẬP KHO GIÁO TRÌNH & HỌC CỤ — TRUNG TÂM ÂM NHẠC HAPPY DAYS'],
    ['Hướng dẫn: Nhập giáo trình mới từ dòng 6 (dòng 5 là mẫu). Cột NGÀY NHẬP (Xanh dương): nhấp đúp mở Lịch chọn ngày trên Google Sheets hoặc nhập dd/mm/yyyy trên Excel. Cột TỒN KHO & SẮP HẾT tự động tính.'],
    [],
    headers,
    [
      { t: 'n', f: 'IF(B5="","",ROW()-4)', v: 1 },
      sampleG.name,
      sampleG.department || 'Âm nhạc',
      makeDateCell(sampleDateIso),
      Number(sampleG.cost_price || 0),
      Number(sampleG.sell_price || 0),
      Number(sampleG.qty_in || 0),
      Number(sampleG.qty_sold || 0),
      { t: 'n', f: 'IF(G5="","",G5-IF(H5="",0,H5))', v: Math.max(0, Number(sampleG.qty_in || 0) - Number(sampleG.qty_sold || 0)) },
      { t: 's', f: 'IF(I5="","",IF(I5<=5,"Có","Không"))', v: Number(sampleG.stock || 0) <= 5 ? 'Có' : 'Không' },
      sampleG.branch_name || branchChoices[0],
    ],
  ];

  for (let r = 6; r <= MAX_ROW; r += 1) {
    rows.push([
      { t: 'n', f: `IF(B${r}="","",ROW()-4)` },
      '', '', '', '', '', '', '',
      { t: 'n', f: `IF(G${r}="","",G${r}-IF(H${r}="",0,H${r}))` },
      { t: 's', f: `IF(I${r}="","",IF(I${r}<=5,"Có","Không"))` },
      '',
    ]);
  }

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 6 }, { wch: 30 }, { wch: 13 }, { wch: 14 }, { wch: 14 }, { wch: 14 },
    { wch: 10 }, { wch: 11 }, { wch: 11 }, { wch: 11 }, { wch: 18 },
  ];
  ws['!autofilter'] = { ref: `A4:K${MAX_ROW}` };

  const maxRef = Math.max(deptChoices.length, branchChoices.length);
  const refRows = [['PHÂN MÔN', 'CƠ SỞ']];
  for (let i = 0; i < maxRef; i += 1) {
    refRows.push([deptChoices[i] ?? '', branchChoices[i] ?? '']);
  }
  const wsRef = XLSX.utils.aoa_to_sheet(refRows);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'GIÁO TRÌNH');
  XLSX.utils.book_append_sheet(wb, wsRef, refSheetName);
  const rawBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  const S = XLSX_STYLES;
  return enhanceXlsxWorkbook(
    rawBuf,
    {
      'xl/worksheets/sheet1.xml': {
        validations: [
          { sqref: `C5:C${MAX_ROW}`, formula1: `'${refSheetName}'!$A$2:$A$${1 + deptChoices.length}`, errorStyle: 'information' },
          makeDateValidation(`D5:D${MAX_ROW}`, {
            minDate: '2000-01-01',
            maxDate: '2099-12-31',
            promptTitle: 'Chọn Ngày nhập kho (dd/mm/yyyy)',
            prompt: 'Google Sheets: nhấp đúp mở LỊCH chọn ngày. Excel: nhập dd/mm/yyyy (VD: 18/12/2026).',
          }),
          { sqref: `K5:K${MAX_ROW}`, formula1: `'${refSheetName}'!$B$2:$B$${1 + branchChoices.length}`, errorStyle: 'information' },
        ],
        freeze: { ySplit: 4 },
        merges: ['A1:K1', 'A2:K2'],
        ensureEmptyGrid: { fromRow: 1, toRow: MAX_ROW, fromCol: 1, toCol: 11 },
        rowHeights: (r) => (r === 1 ? 34 : r === 2 ? 28 : r === 3 ? 8 : r === 4 ? 32 : 24),
        cellStyle: (r, c) => {
          if (r === 1) return S.TITLE_BANNER;
          if (r === 2) return S.SUBTITLE_BAR;
          if (r === 3) return S.DEFAULT;
          if (r === 4) {
            if (c === 4) return S.HEADER_DATE;
            if (c === 3 || c === 11) return S.HEADER_TEAL;
            if (c === 9 || c === 10) return S.HEADER_AMBER;
            return S.HEADER_INDIGO;
          }
          const zebra = r % 2 === 0;
          if (c === 4) return zebra ? S.DATE_ZEBRA : S.DATE_INPUT;
          if (c === 3 || c === 11) return S.INPUT_CENTER;
          if (c === 9 || c === 10) return S.AUTO_CENTER;
          if (c === 2) return zebra ? S.ZEBRA_BOLD_LEFT : S.BODY_BOLD_LEFT;
          if (c === 5 || c === 6) return zebra ? S.ZEBRA_MONEY : S.BODY_MONEY;
          if (c === 1 || c === 7 || c === 8) return zebra ? S.ZEBRA_CENTER : S.BODY_CENTER;
          return zebra ? S.ZEBRA_LEFT : S.BODY_LEFT;
        },
      },
    },
    { applyThemeStyles: true, hiddenSheets: [refSheetName] }
  );
}

/**
 * Module 5: HOLIDAYS ONLY (1 visible sheet: 'NGÀY LỄ NGHỈ' + hidden 'TRA CỨU')
 */
function buildHolidaysOnlyTemplate(ctx) {
  const { holidays, branches, today } = ctx;
  const MAX_ROW = 100;
  const refSheetName = 'TRA CỨU';
  const branchChoices = ['Tất cả', ...branches];

  const headers = ['STT', 'NGÀY BẮT ĐẦU NGHỈ', 'NGÀY KẾT THÚC NGHỈ', 'TÊN DỊP LỄ / NGHỈ', 'ÁP DỤNG CƠ SỞ'];
  const grouped = groupHolidayRanges(holidays);
  const sampleH = grouped[0] || {
    start_date: today,
    end_date: today,
    name: 'Nghỉ lễ Giáng Sinh',
    branch_name: 'Tất cả',
  };

  const rows = [
    ['MẪU NHẬP LỊCH NGÀY LỄ NGHỈ — TRUNG TÂM ÂM NHẠC HAPPY DAYS'],
    ['Hướng dẫn: Nhập các đợt nghỉ từ dòng 5 (hoặc dòng 6). Cột NGÀY BẮT ĐẦU NGHỈ & NGÀY KẾT THÚC NGHỈ (Xanh dương): nhấp đúp mở Lịch trên Google Sheets hoặc nhập dd/mm/yyyy trên Excel (để trống Ngày kết thúc nếu nghỉ 1 ngày). Hệ thống tự động dời ngày kết thúc các khóa học.'],
    [],
    headers,
    [
      { t: 'n', f: 'IF(B5="","",ROW()-4)', v: 1 },
      makeDateCell(sampleH.start_date || today),
      makeDateCell(sampleH.end_date || sampleH.start_date || today),
      sampleH.name,
      sampleH.branch_name || 'Tất cả',
    ],
  ];

  for (let r = 6; r <= MAX_ROW; r += 1) {
    rows.push([
      { t: 'n', f: `IF(B${r}="","",ROW()-4)` },
      '', '', '', '',
    ]);
  }

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 6 }, { wch: 20 }, { wch: 20 }, { wch: 36 }, { wch: 24 }];
  ws['!autofilter'] = { ref: `A4:E${MAX_ROW}` };

  const refRows = [['CƠ SỞ'], ...branchChoices.map((b) => [b])];
  const wsRef = XLSX.utils.aoa_to_sheet(refRows);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'NGÀY LỄ NGHỈ');
  XLSX.utils.book_append_sheet(wb, wsRef, refSheetName);
  const rawBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  const S = XLSX_STYLES;
  return enhanceXlsxWorkbook(
    rawBuf,
    {
      'xl/worksheets/sheet1.xml': {
        validations: [
          makeDateValidation(`B5:B${MAX_ROW}`, {
            minDate: '2020-01-01',
            maxDate: '2099-12-31',
            promptTitle: 'Chọn Ngày bắt đầu nghỉ (dd/mm/yyyy)',
            prompt: 'Google Sheets: nhấp đúp mở LỊCH chọn ngày bắt đầu. Excel: nhập dd/mm/yyyy (VD: 30/04/2027).',
          }),
          makeDateValidation(`C5:C${MAX_ROW}`, {
            minDate: '2020-01-01',
            maxDate: '2099-12-31',
            promptTitle: 'Chọn Ngày kết thúc nghỉ (dd/mm/yyyy)',
            prompt: 'Để trống nếu nghỉ 1 ngày. Google Sheets: nhấp đúp mở LỊCH. Excel: nhập dd/mm/yyyy (VD: 01/05/2027).',
          }),
          { sqref: `E5:E${MAX_ROW}`, formula1: `'${refSheetName}'!$A$2:$A$${1 + branchChoices.length}`, errorStyle: 'information' },
        ],
        freeze: { ySplit: 4 },
        merges: ['A1:E1', 'A2:E2'],
        ensureEmptyGrid: { fromRow: 1, toRow: MAX_ROW, fromCol: 1, toCol: 5 },
        rowHeights: (r) => (r === 1 ? 34 : r === 2 ? 30 : r === 3 ? 8 : r === 4 ? 32 : 24),
        cellStyle: (r, c) => {
          if (r === 1) return S.TITLE_BANNER;
          if (r === 2) return S.SUBTITLE_BAR;
          if (r === 3) return S.DEFAULT;
          if (r === 4) {
            if (c === 2 || c === 3) return S.HEADER_DATE;
            if (c === 5) return S.HEADER_TEAL;
            return S.HEADER_INDIGO;
          }
          const zebra = r % 2 === 0;
          if (c === 2 || c === 3) return zebra ? S.DATE_ZEBRA : S.DATE_INPUT;
          if (c === 5) return S.INPUT_CENTER;
          if (c === 4) return zebra ? S.ZEBRA_BOLD_LEFT : S.BODY_BOLD_LEFT;
          return zebra ? S.ZEBRA_CENTER : S.BODY_CENTER;
        },
      },
    },
    { applyThemeStyles: true, hiddenSheets: [refSheetName] }
  );
}

/**
 * Module 6: LEADS / TRIAL STUDENTS ONLY (1 visible sheet: 'KHÁCH HỌC THỬ' + hidden 'TRA CỨU')
 */
function buildLeadsOnlyTemplate(ctx) {
  const { courses, timeSlots, today } = ctx;
  const MAX_ROW = 150;
  const refSheetName = 'TRA CỨU';
  const courseChoices = Array.from(new Set([...SUBJECT_CHOICES, ...(courses || []).map((c) => c.name)]));

  const headers = [
    'STT',
    'HỌ TÊN KHÁCH / PHỤ HUYNH',
    'ĐIỆN THOẠI',
    'EMAIL',
    'KHÓA HỌC QUAN TÂM',
    'ĐỘ TUỔI / GHI CHÚ BÉ',
    'NGÀY HẸN HỌC THỬ',
    'KHUNG GIỜ HẸN',
    'NGUỒN',
    'TRẠNG THÁI',
    'GHI CHÚ TƯ VẤN',
  ];

  const rows = [
    ['MẪU NHẬP KHÁCH ĐĂNG KÝ TƯ VẤN & HỌC THỬ — HAPPY DAYS'],
    ['Hướng dẫn: Nhập danh sách khách từ dòng 5 (xóa hoặc ghi đè dòng mẫu). Cột NGÀY HẸN (Xanh dương): nhấp đúp mở Lịch trên Google Sheets hoặc nhập dd/mm/yyyy trên Excel • Cột KHUNG GIỜ HẸN chọn từ mũi tên xổ xuống.'],
    [],
    headers,
    [
      { t: 'n', f: 'IF(B5="","",ROW()-4)', v: 1 },
      'Chị Minh Châu (Mẫu)',
      '0909000111',
      '',
      'Piano',
      'Bé 7 tuổi, mới bắt đầu',
      makeDateCell(today),
      '17:00-18:00',
      'Facebook',
      'Mới đăng ký',
      'Muốn học thử Piano nhóm chiều T2/T4',
    ],
  ];

  for (let r = 6; r <= MAX_ROW; r += 1) {
    rows.push([
      { t: 'n', f: `IF(B${r}="","",ROW()-4)` },
      '', '', '', '', '', '', '', '', '', '',
    ]);
  }

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 6 }, { wch: 24 }, { wch: 14 }, { wch: 22 }, { wch: 24 }, { wch: 22 },
    { wch: 16 }, { wch: 15 }, { wch: 14 }, { wch: 16 }, { wch: 30 },
  ];
  ws['!autofilter'] = { ref: `A4:K${MAX_ROW}` };

  const maxRef = Math.max(courseChoices.length, timeSlots.length, LEAD_SOURCE_CHOICES.length, LEAD_STATUS_CHOICES.length);
  const refRows = [['KHÓA QUAN TÂM', 'KHUNG GIỜ HẸN', 'NGUỒN', 'TRẠNG THÁI']];
  for (let i = 0; i < maxRef; i += 1) {
    refRows.push([
      courseChoices[i] ?? '',
      timeSlots[i] ?? '',
      LEAD_SOURCE_CHOICES[i] ?? '',
      LEAD_STATUS_CHOICES[i] ?? '',
    ]);
  }
  const wsRef = XLSX.utils.aoa_to_sheet(refRows);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'KHÁCH HỌC THỬ');
  XLSX.utils.book_append_sheet(wb, wsRef, refSheetName);
  const rawBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  const S = XLSX_STYLES;
  return enhanceXlsxWorkbook(
    rawBuf,
    {
      'xl/worksheets/sheet1.xml': {
        validations: [
          { sqref: `E5:E${MAX_ROW}`, formula1: `'${refSheetName}'!$A$2:$A$${1 + courseChoices.length}`, errorStyle: 'information' },
          makeDateValidation(`G5:G${MAX_ROW}`, {
            minDate: '2024-01-01',
            maxDate: '2099-12-31',
            promptTitle: 'Chọn Ngày hẹn học thử (dd/mm/yyyy)',
            prompt: 'Google Sheets: nhấp đúp mở LỊCH chọn ngày hẹn. Excel: nhập dd/mm/yyyy.',
          }),
          {
            sqref: `H5:H${MAX_ROW}`,
            formula1: `'${refSheetName}'!$B$2:$B$${1 + timeSlots.length}`,
            errorStyle: 'warning',
            promptTitle: 'Chọn Khung giờ hẹn (HH:mm-HH:mm)',
            prompt: 'Chọn khung giờ hẹn học thử để không sai định dạng.',
          },
          { sqref: `I5:I${MAX_ROW}`, formula1: `'${refSheetName}'!$C$2:$C$${1 + LEAD_SOURCE_CHOICES.length}`, errorStyle: 'information' },
          { sqref: `J5:J${MAX_ROW}`, formula1: `'${refSheetName}'!$D$2:$D$${1 + LEAD_STATUS_CHOICES.length}`, errorStyle: 'information' },
        ],
        freeze: { ySplit: 4 },
        merges: ['A1:K1', 'A2:K2'],
        ensureEmptyGrid: { fromRow: 1, toRow: MAX_ROW, fromCol: 1, toCol: 11 },
        rowHeights: (r) => (r === 1 ? 34 : r === 2 ? 30 : r === 3 ? 8 : r === 4 ? 32 : 24),
        cellStyle: (r, c) => {
          if (r === 1) return S.TITLE_BANNER;
          if (r === 2) return S.SUBTITLE_BAR;
          if (r === 3) return S.DEFAULT;
          if (r === 4) {
            if (c === 7 || c === 8) return S.HEADER_DATE;
            if (c === 5 || c === 9 || c === 10) return S.HEADER_TEAL;
            return S.HEADER_INDIGO;
          }
          const zebra = r % 2 === 0;
          if (c === 7) return zebra ? S.DATE_ZEBRA : S.DATE_INPUT;
          if (c === 8) return S.TIME_SLOT_INPUT;
          if (c === 5 || c === 9 || c === 10) return S.INPUT_CENTER;
          if (c === 2) return zebra ? S.ZEBRA_BOLD_LEFT : S.BODY_BOLD_LEFT;
          if (c === 3) return zebra ? S.ZEBRA_PHONE : S.TEXT_PHONE;
          if (c === 1) return zebra ? S.ZEBRA_CENTER : S.BODY_CENTER;
          return zebra ? S.ZEBRA_LEFT : S.BODY_LEFT;
        },
      },
    },
    { applyThemeStyles: true, hiddenSheets: [refSheetName] }
  );
}

/**
 * Legacy Full 6-Sheet Workbook ('all') — backwards compatible, now also upgraded with
 * native Calendar Date Pickers and standardized Time Slot dropdowns!
 */
function buildAllSheetsTemplate(ctx) {
  const { courses, teachers, curriculums, holidays, teacherNames, timeSlots, today } = ctx;
  const { lookupPairs, livePriceByName } = buildLookupPairs(courses);
  const refSheetName = 'NHẬP KHÓA HỌC';
  const ref = buildRefSheet({ courses, teacherNames, timeSlots, lookupPairs });

  // Sheet 2: GIÁO TRÌNH
  const currSheetRows = [['Tên học cụ', 'Ngày', 'Giá nhập', 'Giá bán', 'SL nhập', 'SL đã bán', 'Tồn kho', 'Sắp hết?', 'Trung tâm']];
  for (const g of curriculums) {
    const rIdx = currSheetRows.length + 1;
    const dtIso = /^\d{4}-\d{2}-\d{2}/.test(String(g.import_date || '')) ? String(g.import_date).slice(0, 10) : '';
    currSheetRows.push([
      g.name,
      dtIso ? makeDateCell(dtIso) : (g.import_date || ''),
      Number(g.cost_price || 0),
      Number(g.sell_price || 0),
      Number(g.qty_in || 0),
      Number(g.qty_sold || 0),
      { t: 'n', f: `E${rIdx}-F${rIdx}`, v: Number(g.stock || 0) },
      { t: 's', f: `IF(G${rIdx}<=5,"Có","Không")`, v: Number(g.stock || 0) <= 5 ? 'Có' : 'Không' },
      g.branch_name || 'Happy Days',
    ]);
  }
  const currMaxRow = Math.max(50, currSheetRows.length + 20);

  // Sheet 3: NGÀY LỄ NGHỈ
  const holidaySheetRows = [['NGÀY BẮT ĐẦU NGHỈ', 'NGÀY KẾT THÚC NGHỈ', 'TÊN DỊP LỄ / NGHỈ', 'CƠ SỞ']];
  for (const h of groupHolidayRanges(holidays)) {
    holidaySheetRows.push([
      makeDateCell(h.start_date),
      makeDateCell(h.end_date),
      h.name,
      h.branch_name || 'Tất cả',
    ]);
  }
  const holMaxRow = Math.max(50, holidaySheetRows.length + 20);

  // Sheet 4: KHÓA HỌC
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

  // Sheet 5: GIÁO VIÊN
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
      t.pay_type === 'base_salary'
        ? `${Number(t.rate_amount || 0).toLocaleString('vi-VN')}/tháng`
        : `${Number(t.rate_amount || 0).toLocaleString('vi-VN')}/tiết`,
      t.work_history || '',
    ]);
  }
  const teacherLastRow = Math.max(2, teacherSheetRows.length);

  // Sheet 1: DS HỌC VIÊN Full
  const { wsHv, sheetConfig: hvConfig } = buildStudentsSheetData({
    refSheetName,
    teacherFormula: `'GIÁO VIÊN'!$B$2:$B$${teacherLastRow}`,
    courseNameFormula: `'KHÓA HỌC'!$B$2:$B$${courseLastRow}`,
    coursePriceLookupRange: `'KHÓA HỌC'!$B$2:$D$${courseLastRow},3`,
    currLastRow: ref.currLastRow,
    lookupLastRow: ref.lookupLastRow,
    timeSlotsCount: timeSlots.length,
    teacherNames,
    livePriceByName,
    today,
    titleText: 'DANH SÁCH HỌC VIÊN 2026 - 2027 — TRUNG TÂM ÂM NHẠC HAPPY DAYS',
  });

  const wsCurr = XLSX.utils.aoa_to_sheet(currSheetRows);
  wsCurr['!cols'] = [
    { wch: 28 }, { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 16 },
  ];

  const wsHoliday = XLSX.utils.aoa_to_sheet(holidaySheetRows);
  wsHoliday['!cols'] = [{ wch: 20 }, { wch: 20 }, { wch: 30 }, { wch: 16 }];

  const wsCourse = XLSX.utils.aoa_to_sheet(courseSheetRows);
  wsCourse['!cols'] = [{ wch: 6 }, { wch: 26 }, { wch: 16 }, { wch: 15 }, { wch: 14 }, { wch: 14 }, { wch: 14 }];

  const wsTeacher = XLSX.utils.aoa_to_sheet(teacherSheetRows);
  wsTeacher['!cols'] = [
    { wch: 22 }, { wch: 14 }, { wch: 24 }, { wch: 13 }, { wch: 22 }, { wch: 14 }, { wch: 16 }, { wch: 18 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsHv, 'DS HỌC VIÊN Full');
  XLSX.utils.book_append_sheet(wb, wsCurr, 'GIÁO TRÌNH');
  XLSX.utils.book_append_sheet(wb, wsHoliday, 'NGÀY LỄ NGHỈ');
  XLSX.utils.book_append_sheet(wb, wsCourse, 'KHÓA HỌC');
  XLSX.utils.book_append_sheet(wb, wsTeacher, 'GIÁO VIÊN');
  XLSX.utils.book_append_sheet(wb, ref.wsRef, refSheetName);

  const rawBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  const S = XLSX_STYLES;

  const sheetConfigs = {
    'xl/worksheets/sheet1.xml': hvConfig,
    'xl/worksheets/sheet2.xml': {
      validations: [
        makeDateValidation(`B2:B${currMaxRow}`, {
          minDate: '2000-01-01',
          maxDate: '2099-12-31',
          promptTitle: 'Chọn Ngày nhập (dd/mm/yyyy)',
        }),
      ],
      freeze: { ySplit: 1 },
      ensureEmptyGrid: { fromRow: 1, toRow: currMaxRow, fromCol: 1, toCol: 9 },
      rowHeights: (r) => (r === 1 ? 30 : 22),
      cellStyle: (r, c) => {
        if (r === 1) return c === 2 ? S.HEADER_DATE : S.HEADER_INDIGO;
        const zebra = r % 2 === 1;
        if (c === 2) return zebra ? S.DATE_ZEBRA : S.DATE_INPUT;
        if (c === 1) return zebra ? S.ZEBRA_BOLD_LEFT : S.BODY_BOLD_LEFT;
        if (c === 3 || c === 4) return zebra ? S.ZEBRA_MONEY : S.BODY_MONEY;
        if (c === 5 || c === 6 || c === 7 || c === 8) return zebra ? S.ZEBRA_CENTER : S.BODY_CENTER;
        return zebra ? S.ZEBRA_LEFT : S.BODY_LEFT;
      },
    },
    'xl/worksheets/sheet3.xml': {
      validations: [
        makeDateValidation(`A2:A${holMaxRow}`, {
          minDate: '2020-01-01',
          maxDate: '2099-12-31',
          promptTitle: 'Chọn Ngày bắt đầu nghỉ (dd/mm/yyyy)',
        }),
        makeDateValidation(`B2:B${holMaxRow}`, {
          minDate: '2020-01-01',
          maxDate: '2099-12-31',
          promptTitle: 'Chọn Ngày kết thúc nghỉ (dd/mm/yyyy)',
        }),
      ],
      freeze: { ySplit: 1 },
      ensureEmptyGrid: { fromRow: 1, toRow: holMaxRow, fromCol: 1, toCol: 4 },
      rowHeights: (r) => (r === 1 ? 30 : 22),
      cellStyle: (r, c) => {
        if (r === 1) return c === 1 || c === 2 ? S.HEADER_DATE : S.HEADER_INDIGO;
        const zebra = r % 2 === 1;
        if (c === 1 || c === 2) return zebra ? S.DATE_ZEBRA : S.DATE_INPUT;
        if (c === 4) return zebra ? S.ZEBRA_CENTER : S.BODY_CENTER;
        return zebra ? S.ZEBRA_BOLD_LEFT : S.BODY_BOLD_LEFT;
      },
    },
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
    'xl/worksheets/sheet6.xml': ref.refConfig,
  };

  return enhanceXlsxWorkbook(rawBuf, sheetConfigs, { applyThemeStyles: true });
}

/**
 * Generates an executive-styled .xlsx import template Buffer for the requested module.
 * @param {string} moduleKey - 'students' | 'courses' | 'teachers' | 'curriculums' | 'holidays' | 'leads' | 'all'
 * @param {object} data - { courses, teachers, curriculums, holidays, branches, existingTimes, today }
 */
export function buildModuleTemplateWorkbook(moduleKey, data = {}) {
  const key = normalizeTemplateModule(moduleKey);
  const courses = data.courses || [];
  const teachers = data.teachers || [];
  const curriculums = data.curriculums || [];
  const holidays = data.holidays || [];
  const branches = (data.branches && data.branches.length) ? data.branches : ['Happy Days'];
  const teacherNames = teachers.length ? teachers.map((t) => t.short_name) : ['Sr Mỹ Anh', 'Sr Hà', 'Sr Bích'];
  const timeSlots = mergeTimeSlots(data.existingTimes || []);
  const today = data.today || new Date().toISOString().slice(0, 10);

  const ctx = { courses, teachers, curriculums, holidays, branches, teacherNames, timeSlots, today };

  switch (key) {
    case 'students':
      return buildStudentsOnlyTemplate(ctx);
    case 'courses':
      return buildCoursesOnlyTemplate(ctx);
    case 'teachers':
      return buildTeachersOnlyTemplate(ctx);
    case 'curriculums':
      return buildCurriculumsOnlyTemplate(ctx);
    case 'holidays':
      return buildHolidaysOnlyTemplate(ctx);
    case 'leads':
      return buildLeadsOnlyTemplate(ctx);
    case 'all':
    default:
      return buildAllSheetsTemplate(ctx);
  }
}
