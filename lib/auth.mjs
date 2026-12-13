import crypto from 'node:crypto';

const DEFAULT_DEV_SECRET = 'happy-days-center-secret-2026';
if (process.env.NODE_ENV === 'production' && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET === 'change-this-to-a-long-random-secret-in-production')) {
  console.warn('[SECURITY] SESSION_SECRET chưa được cấu hình riêng cho môi trường production. Vui lòng thiết lập biến môi trường SESSION_SECRET (>= 32 ký tự).');
}
const SECRET_KEY = process.env.SESSION_SECRET || crypto.createHash('sha256').update(DEFAULT_DEV_SECRET).digest();
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const derived = crypto.scryptSync(password, salt, 32);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function createSessionToken(user) {
  const payload = {
    id: user.id,
    username: user.username,
    role: user.role,
    department_scope: user.department_scope || 'all',
    teacherId: user.teacher_id || null,
    fullName: user.full_name,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET_KEY).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token) {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  const expectedSig = crypto.createHmac('sha256', SECRET_KEY).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader = '') {
  const cookies = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    cookies[key] = decodeURIComponent(val);
  }
  return cookies;
}

export function generatePortalToken(prefix = 'ph') {
  return `${prefix}-${crypto.randomBytes(8).toString('hex')}`;
}

export const PERMISSION_CATALOG = [
  { key: 'canManageStudents', label: 'Nhập liệu & Quản lý Học viên', desc: 'Thêm/sửa/xóa hồ sơ học viên, nhập Excel, đăng ký & đổi ca khóa học' },
  { key: 'canTakeAttendance', label: 'Điểm danh buổi học', desc: 'Chấm Có mặt / Vắng hàng ngày trên Lịch học' },
  { key: 'canManageMakeup', label: 'Xếp lịch bù & 3 trường hợp vắng', desc: 'Phân loại TH1/TH2/TH3, xếp lịch bù, chọn GV dạy thay, bật/tắt công TH1' },
  { key: 'canViewStudentContact', label: 'Xem SĐT Phụ huynh & Cổng PH', desc: 'Xem ngày sinh, giới tính, tôn giáo, phụ huynh, SĐT và link Cổng Phụ huynh' },
  { key: 'canAddStudentNotes', label: 'Ghi lịch sử hồ sơ hành chính', desc: 'Ghi chú nội bộ và lịch sử hồ sơ học viên' },
  { key: 'canApproveReviews', label: 'Duyệt nhận xét gửi Phụ huynh', desc: 'Kiểm duyệt / trả lại sửa nhận xét của giáo viên trước khi hiển thị ở Cổng PH' },
  { key: 'canManageCourses', label: 'Quản lý Khóa học & Ngày lễ', desc: 'Thêm/sửa/xóa danh mục khóa học và lịch ngày lễ nghỉ trung tâm' },
  { key: 'canManageLeads', label: 'Khách học thử & Nội dung Web', desc: 'Quản lý khách đăng ký học thử, lịch khai giảng, hiển thị khóa học & tin tức' },
  { key: 'canManageFinance', label: 'Học phí, Hóa đơn & Kho giáo trình', desc: 'Tạo hóa đơn, thu học phí, xuất biên lai VietQR, nhập/bán kho sách' },
  { key: 'canViewFinanceProfit', label: 'Xem Báo cáo Thu-Chi-Lợi nhuận', desc: 'Xem báo cáo lãi lỗ, chi phí vận hành và chốt chi lương' },
  { key: 'canManageTeachers', label: 'Quản lý Giáo viên & Bảng lương', desc: 'Thêm/sửa hồ sơ GV, đơn giá ca, xem bảng lương và cộng/trừ lương' },
  { key: 'canExport', label: 'Xuất dữ liệu Excel / CSV', desc: 'Tải file Excel báo cáo, danh sách đang lọc và file mẫu import' },
];

export const ROLE_PERMISSIONS = {
  admin: {
    label: 'Quản trị viên (Admin)',
    canManageUsers: true,
    canViewFinanceProfit: true,
    canManageFinance: true,
    canManageStudents: true,
    canManageCourses: true,
    canManageLeads: true,
    canManageTeachers: true,
    canTakeAttendance: true,
    canManageMakeup: true,
    canViewStudentContact: true,
    canAddStudentNotes: true,
    canApproveReviews: true,
    canExport: true,
  },
  staff: {
    label: 'Giáo vụ / Thu ngân',
    canManageUsers: false,
    canViewFinanceProfit: false,
    canManageFinance: true,
    canManageStudents: true,
    canManageCourses: true,
    canManageLeads: true,
    canManageTeachers: false,
    canTakeAttendance: true,
    canManageMakeup: true,
    canViewStudentContact: true,
    canAddStudentNotes: true,
    canApproveReviews: true,
    canExport: true,
  },
  teacher: {
    label: 'Giáo viên',
    canManageUsers: false,
    canViewFinanceProfit: false,
    canManageFinance: false,
    canManageStudents: false,
    canManageCourses: false,
    canManageLeads: false,
    canManageTeachers: false,
    canTakeAttendance: true,
    canManageMakeup: false,
    canViewStudentContact: false,
    canAddStudentNotes: false,
    canApproveReviews: false,
    canExport: false,
  },
};

export function resolveEffectivePermissions(role, roleOverridesMap = {}, userOverrides = null) {
  const base = ROLE_PERMISSIONS[role] || ROLE_PERMISSIONS.staff;
  if (role === 'admin') {
    return { ...ROLE_PERMISSIONS.admin };
  }
  const merged = { ...base };
  const rolePatch = roleOverridesMap && typeof roleOverridesMap[role] === 'object' ? roleOverridesMap[role] : null;
  if (rolePatch) {
    for (const item of PERMISSION_CATALOG) {
      if (typeof rolePatch[item.key] === 'boolean') {
        merged[item.key] = rolePatch[item.key];
      }
    }
  }
  if (userOverrides && typeof userOverrides === 'object') {
    for (const item of PERMISSION_CATALOG) {
      if (typeof userOverrides[item.key] === 'boolean') {
        merged[item.key] = userOverrides[item.key];
      }
    }
  }
  merged.canManageUsers = false;
  return merged;
}
