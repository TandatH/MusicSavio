'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BookOpen,
  CalendarDays,
  ClipboardList,
  CreditCard,
  Globe,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  Moon,
  Music,
  QrCode,
  Search,
  Settings,
  Sun,
  UserCheck,
  Users,
} from 'lucide-react';
import { ModalDialog } from './UiPrimitives';

const AppContext = createContext(null);

export function useApp() {
  return useContext(AppContext);
}

export async function apiJson(url, options = {}) {
  const opts = {
    credentials: 'same-origin',
    headers: {
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(options.headers || {}),
    },
    ...options,
  };
  if (opts.body && !(opts.body instanceof FormData) && typeof opts.body !== 'string') {
    opts.body = JSON.stringify(opts.body);
  }
  const res = await fetch(url, opts);
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('application/json') ? await res.json() : await res.text();
  if (!res.ok) throw new Error((data && data.error) || `Lỗi HTTP ${res.status}`);
  return data;
}

export function AppShell({ title, children }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState([]);
  const [theme, setTheme] = useState('light');
  const [moreOpen, setMoreOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchStudents, setSearchStudents] = useState([]);

  const toast = useCallback((message, type = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type }]);
    const duration = type === 'error' || type === 'warning' ? 7000 : 3800;
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), duration);
  }, []);

  const refreshMeta = useCallback(async () => {
    const m = await apiJson('/api/meta');
    setMeta(m);
    return m;
  }, []);

  const bootstrap = useCallback(async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const { user: me } = await apiJson('/api/auth/me', { signal: controller.signal });
      if (me) {
        setUser(me);
        await refreshMeta();
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      clearTimeout(timer);
      setLoading(false);
    }
  }, [refreshMeta]);

  useEffect(() => {
    bootstrap();
    const savedTheme = localStorage.getItem('hd_theme') || 'light';
    setTheme(savedTheme);
    document.documentElement.setAttribute('data-theme', savedTheme);
  }, [bootstrap]);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (user) openCommandSearch();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    localStorage.setItem('hd_theme', next);
    document.documentElement.setAttribute('data-theme', next);
  };

  const openCommandSearch = async () => {
    setSearchOpen(true);
    setSearchQuery('');
    try {
      const { students } = await apiJson('/api/students');
      setSearchStudents(students);
    } catch {
      // ignore
    }
  };

  const navItems = useMemo(() => {
    if (!user) return [];
    const perms = user.permissions || {};
    if (user.role === 'teacher') {
      return [
        { href: '/quan-ly', label: 'Tổng quan', short: 'Tổng quan', icon: LayoutDashboard },
        { href: '/schedule', label: 'Lịch & Điểm danh', short: 'Lịch học', icon: CalendarDays },
        { href: '/checkin', label: 'Quét QR Check-in', short: 'Check-in', icon: QrCode },
        { href: '/students', label: 'Học viên của tôi', short: 'Học viên', icon: Users },
        { href: '/reviews', label: 'Nhận xét HV', short: 'Nhận xét', icon: MessageSquareText },
        { href: '/teachers', label: 'Chấm công', short: 'Chấm công', icon: UserCheck },
      ];
    }
    const items = [
      { href: '/quan-ly', label: 'Tổng quan', short: 'Tổng quan', icon: LayoutDashboard },
      { href: '/students', label: 'Học viên', short: 'Học viên', icon: Users },
      { href: '/schedule', label: 'Lịch & Điểm danh', short: 'Lịch học', icon: CalendarDays },
      { href: '/reviews', label: 'Nhận xét HV', short: 'Nhận xét', icon: MessageSquareText },
    ];
    if (perms.canManageCourses) items.push({ href: '/courses', label: 'Khóa học', short: 'Khóa học', icon: BookOpen });
    items.push({ href: '/teachers', label: 'Giáo viên & QR', short: 'Giáo viên', icon: UserCheck });
    items.push({ href: '/checkin', label: 'Camera QR Check-in', short: 'Check-in', icon: QrCode });
    if (perms.canManageLeads) items.push({ href: '/leads', label: 'Khách học thử & Web', short: 'Tư vấn', icon: ClipboardList });
    if (perms.canManageFinance) items.push({ href: '/finance', label: 'Tài chính & Sách', short: 'Tài chính', icon: CreditCard });
    if (perms.canManageUsers) items.push({ href: '/admin', label: 'Phân quyền & Cài đặt', short: 'Cài đặt', icon: Settings });
    return items;
  }, [user]);

  const logout = async () => {
    await apiJson('/api/auth/logout', { method: 'POST' });
    setUser(null);
    setMeta(null);
  };

  const ctxValue = useMemo(
    () => ({ user, meta, refreshMeta, toast, logout, openCommandSearch }),
    [user, meta, refreshMeta, toast]
  );

  if (loading) {
    return (
      <div className="boot-loader">
        <div className="spinner" />
        <p>Đang khởi động Happy Days...</p>
      </div>
    );
  }

  if (!user) {
    return <LoginView onSuccess={bootstrap} toast={toast} />;
  }

  const perms = user.permissions || {};
  const isUnauthorizedRoute =
    (pathname.startsWith('/admin') && !perms.canManageUsers) ||
    (pathname.startsWith('/finance') && !perms.canManageFinance) ||
    (pathname.startsWith('/courses') && !perms.canManageCourses) ||
    (pathname.startsWith('/leads') && !perms.canManageLeads);

  const mobilePrimary = navItems.slice(0, 4);
  const q = searchQuery.trim().toLowerCase();
  const isTeacher = user.role === 'teacher';
  const matchedStudents = q
    ? searchStudents
        .filter((s) =>
          (isTeacher ? `${s.code} ${s.full_name}` : `${s.code} ${s.full_name} ${s.parent_phone || ''}`)
            .toLowerCase()
            .includes(q)
        )
        .slice(0, 6)
    : searchStudents.slice(0, 5);

  return (
    <AppContext.Provider value={ctxValue}>
      <div className="app-shell">
        <aside className="sidebar" aria-label="Menu chính">
          <div className="brand-box">
            <div className="brand-logo">
              <img src="/images/logo-emblem.jpg" alt="Happy Days Music Center" />
            </div>
            <div>
              <div className="brand-title">{meta?.settings?.center_name || 'Happy Days'}</div>
              <div className="brand-sub">Trung tâm Âm nhạc</div>
            </div>
          </div>

          <nav className="nav-list">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = item.href === '/quan-ly' ? pathname === '/quan-ly' : pathname.startsWith(item.href);
              return (
                <Link key={item.href} href={item.href} className={`nav-btn ${active ? 'active' : ''}`}>
                  <Icon size={19} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
            <Link href="/" className="nav-btn">
              <Globe size={19} />
              <span>Website tuyển sinh</span>
            </Link>
          </nav>

          <div className="sidebar-footer">
            <button type="button" className="btn btn-sm" onClick={openCommandSearch} style={{ justifyContent: 'space-between' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Search size={15} /> Tìm nhanh...
              </span>
              <span className="badge badge-neutral">Ctrl+K</span>
            </button>

            <div className="user-chip">
              <div style={{ minWidth: 0 }}>
                <div className="user-chip-name">{user.full_name}</div>
                <div className="user-chip-role">
                  {user.permissions?.label}
                  {user.role !== 'admin' && user.department_scope && user.department_scope !== 'all' ? ` • ${user.department_scope}` : ''}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 2 }}>
                <button type="button" className="icon-btn" onClick={() => setPwOpen(true)} title="Đổi mật khẩu" aria-label="Đổi mật khẩu">
                  <KeyRound size={16} />
                </button>
                <button type="button" className="icon-btn" onClick={logout} title="Đăng xuất" aria-label="Đăng xuất">
                  <LogOut size={18} />
                </button>
              </div>
            </div>
          </div>
        </aside>

        <div className="main-area">
          <header className="topbar">
            <h1 className="topbar-title">{title}</h1>
            <div className="topbar-actions">
              <button type="button" className="icon-btn mobile-only" onClick={openCommandSearch} aria-label="Tìm nhanh">
                <Search size={19} />
              </button>
              {user.role === 'admin' ? (
                <span className="badge badge-primary">Quản lý chung</span>
              ) : (
                <span className="badge badge-music">{user.permissions?.label || 'Nhân sự'}</span>
              )}
              <button type="button" className="icon-btn" onClick={toggleTheme} title="Đổi giao diện Sáng / Tối" aria-label="Đổi giao diện Sáng / Tối">
                {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
              </button>
            </div>
          </header>

          <main className="page-content">
            {isUnauthorizedRoute ? (
              <div className="card" style={{ maxWidth: 520, margin: '24px auto', textAlign: 'center', padding: 28 }}>
                <h2 className="card-title" style={{ marginBottom: 8 }}>Bạn không có quyền truy cập trang này</h2>
                <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginBottom: 16 }}>
                  Tài khoản hiện tại không được phân quyền sử dụng chức năng quản trị này.
                </p>
                <Link href="/quan-ly" className="btn btn-primary">Quay về Tổng quan</Link>
              </div>
            ) : (
              children
            )}
          </main>
        </div>

        <nav className="bottom-nav" aria-label="Điều hướng điện thoại">
            {mobilePrimary.map((item) => {
            const Icon = item.icon;
            const active = item.href === '/quan-ly' ? pathname === '/quan-ly' : pathname.startsWith(item.href);
            return (
              <Link key={item.href} href={item.href} className={`bottom-nav-btn ${active ? 'active' : ''}`}>
                <Icon size={20} />
                <span>{item.short}</span>
              </Link>
            );
          })}
          <button type="button" className="bottom-nav-btn" onClick={() => setMoreOpen(true)}>
            <Menu size={20} />
            <span>Thêm</span>
          </button>
        </nav>
      </div>

      {/* Mobile More Menu */}
      <ModalDialog open={moreOpen} title="Chức năng & Tài khoản" onClose={() => setMoreOpen(false)} maxWidth={420}>
        <div className="list-stack">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.href}
                type="button"
                className="btn"
                style={{ justifyContent: 'flex-start', minHeight: 46 }}
                onClick={() => {
                  setMoreOpen(false);
                  router.push(item.href);
                }}
              >
                <Icon size={18} /> {item.label}
              </button>
            );
          })}
          <button
            type="button"
            className="btn"
            style={{ justifyContent: 'flex-start', minHeight: 46 }}
            onClick={() => {
              setMoreOpen(false);
              setPwOpen(true);
            }}
          >
            <KeyRound size={18} /> Đổi mật khẩu cá nhân
          </button>
          <button
            type="button"
            className="btn btn-danger"
            style={{ justifyContent: 'flex-start', minHeight: 46 }}
            onClick={() => {
              setMoreOpen(false);
              logout();
            }}
          >
            <LogOut size={18} /> Đăng xuất ({user.full_name})
          </button>
        </div>
      </ModalDialog>

      {/* Command Palette Ctrl+K */}
      <ModalDialog open={searchOpen} title={isTeacher ? 'Tìm nhanh Học viên của tôi' : 'Tìm nhanh Học viên & Điều hướng'} onClose={() => setSearchOpen(false)} maxWidth={560}>
        <input
          className="input"
          autoFocus
          placeholder={isTeacher ? 'Gõ tên học viên hoặc mã HV...' : 'Gõ tên học viên, mã HV, số điện thoại phụ huynh...'}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        <div className="list-stack" style={{ marginTop: 12 }}>
          {matchedStudents.map((s) => (
            <button
              key={s.id}
              type="button"
              className="list-item"
              style={{ width: '100%', cursor: 'pointer', textAlign: 'left' }}
              onClick={() => {
                setSearchOpen(false);
                router.push(`/students/${s.id}`);
              }}
            >
              <div>
                <strong>{s.full_name}</strong> <span className="badge badge-neutral">{s.code}</span>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {isTeacher
                    ? (s.enrollments || []).map((e) => e.course_name).join(', ') || 'Lớp đang phụ trách'
                    : `PH: ${s.parent_name || '—'} (${s.parent_phone || '—'})`}
                </div>
              </div>
              <span className="badge badge-primary">{isTeacher ? 'Xem lớp' : 'Mở hồ sơ'}</span>
            </button>
          ))}
        </div>
      </ModalDialog>

      <ChangePasswordModal open={pwOpen} onClose={() => setPwOpen(false)} toast={toast} />

      <div className="toast-region" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.type}`}>
            {t.message}
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}

function ChangePasswordModal({ open, onClose, toast }) {
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    if (newPw !== confirmPw) {
      toast('Mật khẩu xác nhận không khớp', 'error');
      return;
    }
    try {
      await apiJson('/api/auth/change-password', { method: 'POST', body: { current_password: curPw, new_password: newPw } });
      toast('Đã đổi mật khẩu thành công', 'success');
      setCurPw(''); setNewPw(''); setConfirmPw('');
      onClose();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  return (
    <ModalDialog open={open} title="Đổi mật khẩu cá nhân" onClose={onClose} maxWidth={420}>
      <form onSubmit={submit} className="form-grid" style={{ gridTemplateColumns: '1fr' }}>
        <div className="field"><label>Mật khẩu hiện tại *</label><input className="input" type="password" required value={curPw} onChange={(e) => setCurPw(e.target.value)} /></div>
        <div className="field"><label>Mật khẩu mới *</label><input className="input" type="password" required minLength={4} value={newPw} onChange={(e) => setNewPw(e.target.value)} /></div>
        <div className="field"><label>Nhập lại mật khẩu mới *</label><input className="input" type="password" required minLength={4} value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} /></div>
        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>Hủy</button>
          <button type="submit" className="btn btn-primary">Lưu mật khẩu mới</button>
        </div>
      </form>
    </ModalDialog>
  );
}

const SHOW_DEV_QUICK_LOGIN =
  process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_HIDE_DEMO_LOGIN !== 'true';

function LoginView({ onSuccess, toast }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg('');
    try {
      await apiJson('/api/auth/login', { method: 'POST', body: { username, password } });
      await onSuccess();
    } catch (err) {
      setErrorMsg(err.message || 'Đăng nhập thất bại');
      toast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-screen">
      <div className="auth-card">
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, paddingBottom: 16, marginBottom: 18, borderBottom: '1px solid var(--border-color)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, padding: '8px 14px', borderRadius: 12, background: '#ffffff', border: '1px solid var(--border-color)' }}>
            <img src="/images/logo-emblem.jpg" alt="Happy Days Music Center" style={{ width: 52, height: 52, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
            <img src="/images/logo-wordmark.jpg" alt="Happy Days Education" style={{ height: 50, width: 'auto', objectFit: 'contain' }} />
          </div>
          <div className="brand-sub" style={{ fontWeight: 600 }}>Hệ thống Quản lý Trung tâm Âm nhạc Happy Days</div>
        </div>

        <form onSubmit={handleSubmit} className="form-grid" style={{ gridTemplateColumns: '1fr' }}>
          <div className="field">
            <label htmlFor="login-user">Tên đăng nhập</label>
            <input
              id="login-user"
              className="input"
              autoComplete="username"
              placeholder="Nhập tên đăng nhập"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="login-pass">Mật khẩu</label>
            <input
              id="login-pass"
              className="input"
              type="password"
              autoComplete="current-password"
              placeholder="Nhập mật khẩu"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          {errorMsg && (
            <div
              role="alert"
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: 'var(--danger-bg, #fee2e2)',
                color: 'var(--danger-fg, #b91c1c)',
                fontSize: 13,
                lineHeight: 1.45,
              }}
            >
              {errorMsg}
            </div>
          )}
          <button type="submit" className="btn btn-primary" disabled={submitting} style={{ width: '100%', minHeight: 46 }}>
            {submitting ? 'Đang đăng nhập...' : 'Đăng nhập hệ thống'}
          </button>
        </form>

        <div className="demo-accounts">
          {SHOW_DEV_QUICK_LOGIN && (
            <>
              <div style={{ fontWeight: 700, marginBottom: 8 }}>Điền nhanh tên tài khoản (Chế độ nội bộ):</div>
              <div className="row-actions">
                <button type="button" className="btn btn-sm btn-primary" onClick={() => setUsername('admin')}>Admin</button>
                <button type="button" className="btn btn-sm" onClick={() => setUsername('giaovu')}>Giáo vụ</button>
                <button type="button" className="btn btn-sm" onClick={() => setUsername('srha')}>Sr Hà</button>
                <button type="button" className="btn btn-sm" onClick={() => setUsername('srmyanh')}>Sr Mỹ Anh</button>
                <button type="button" className="btn btn-sm" onClick={() => setUsername('srbich')}>Sr Bích</button>
              </div>
            </>
          )}
          <div style={{ marginTop: SHOW_DEV_QUICK_LOGIN ? 14 : 6, paddingTop: SHOW_DEV_QUICK_LOGIN ? 12 : 4, borderTop: SHOW_DEV_QUICK_LOGIN ? '1px dashed var(--border-color)' : 'none' }}>
            <Link href="/" style={{ fontSize: 13, fontWeight: 600, color: 'var(--primary)' }}>← Quay lại Website giới thiệu Happy Days</Link>
          </div>
        </div>
      </div>
    </main>
  );
}
