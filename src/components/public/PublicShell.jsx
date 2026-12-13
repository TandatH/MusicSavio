'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, Music, Phone, X } from 'lucide-react';
import { PUBLIC_COPY } from '../../lib/public-config.mjs';
import { trackEvent } from '../../lib/analytics';

export function PublicShell({ division = 'am_nhac', centerInfo, children }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  const phone = centerInfo?.phone || '0909 759 026';
  const phoneHref = centerInfo?.phoneHref || 'tel:0909759026';
  const zaloLink = centerInfo?.socials?.find((s) => s.id === 'zalo')?.href || 'https://zalo.me/0909759026';
  const fbLink = centerInfo?.socials?.find((s) => s.id === 'facebook')?.href || 'https://facebook.com';

  return (
    <div className="pub-wrap" data-division="am_nhac">
      <a href="#main-content" className="skip-link">
        Chuyển tới nội dung chính
      </a>

      <header className="pub-header">
        <div className="pub-container pub-header-inner">
          <Link href="/" className="pub-brand" aria-label="Trang chủ Happy Days">
            <span className="pub-brand-mark" aria-hidden="true">
              <img src="/images/logo-emblem.jpg" alt="Happy Days Music Center" />
            </span>
            <span>
              <strong style={{ display: 'block', fontSize: 16, lineHeight: 1.1 }}>{centerInfo?.name || PUBLIC_COPY.brandName}</strong>
              <span style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)' }}>
                {centerInfo?.subtitle || PUBLIC_COPY.brandSubtitle}
              </span>
            </span>
          </Link>

          <nav className="pub-nav" aria-label="Điều hướng chính">
            {PUBLIC_COPY.navLinks.map((item) => {
              const active = pathname === item.href || (item.href !== '/am-nhac' && pathname.startsWith(`${item.href}/`));
              return (
                <Link key={item.href} href={item.href} className={`pub-nav-link ${active ? 'active' : ''}`}>
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="pub-header-actions">
            <Link
              href="/dang-ky-hoc-thu"
              className="pub-btn pub-btn-accent pub-desktop-only"
              onClick={() => trackEvent('cta_click', { division, location: 'header' })}
            >
              {PUBLIC_COPY.primaryCtaLabel}
            </Link>
            <button
              type="button"
              className="pub-menu-btn"
              aria-expanded={menuOpen}
              aria-controls="mobile-primary-menu"
              aria-label={menuOpen ? 'Đóng menu điều hướng' : 'Mở menu điều hướng'}
              onClick={() => setMenuOpen((v) => !v)}
            >
              {menuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <nav id="mobile-primary-menu" className="pub-mobile-drawer" aria-label="Menu di động">
            <Link href="/" className={pathname === '/' ? 'active' : ''}>
              Trang chủ Happy Days
            </Link>
            <Link href="/gioi-thieu" className={pathname === '/gioi-thieu' ? 'active' : ''}>
              Giới thiệu trung tâm
            </Link>
            {PUBLIC_COPY.navLinks.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link key={item.href} href={item.href} className={active ? 'active' : ''}>
                  {item.label}
                </Link>
              );
            })}
            <Link
              href="/dang-ky-hoc-thu"
              className="pub-btn pub-btn-accent"
              style={{ marginTop: 6 }}
              onClick={() => trackEvent('cta_click', { division, location: 'mobile_menu' })}
            >
              {PUBLIC_COPY.primaryCtaLabel}
            </Link>
            <Link href="/quan-ly" style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              Cổng quản trị &amp; Giáo viên →
            </Link>
          </nav>
        )}
      </header>

      <main id="main-content" tabIndex={-1} style={{ flex: 1 }}>
        {children}
      </main>

      <footer className="pub-footer">
        <div className="pub-container">
          <div className="pub-grid-3" style={{ gap: 24 }}>
            <div>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderRadius: 12, background: '#ffffff', marginBottom: 12 }}>
                <img src="/images/logo-emblem.jpg" alt="Happy Days Music Center" style={{ width: 44, height: 44, borderRadius: '50%', objectFit: 'cover' }} />
                <img src="/images/logo-wordmark.jpg" alt="Happy Days Education" style={{ height: 40, width: 'auto', objectFit: 'contain' }} />
              </div>
              <h2 style={{ margin: '0 0 8px', fontSize: 18, color: '#ffffff' }}>
                {centerInfo?.name || PUBLIC_COPY.brandName}
              </h2>
              <p style={{ margin: '0 0 10px', fontSize: 14, color: '#cbd5e1', lineHeight: 1.6 }}>
                {centerInfo?.subtitle || PUBLIC_COPY.brandSubtitle}. Đào tạo Piano, Guitar, Violin, Trống và Thanh nhạc cho mọi lứa tuổi.
              </p>
              <p style={{ margin: 0, fontSize: 13, color: '#94a3b8' }}>
                Địa chỉ: {centerInfo?.address}
              </p>
            </div>

            <div>
              <h3 style={{ margin: '0 0 10px', fontSize: 15, color: '#ffffff' }}>Thông tin liên hệ</h3>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8, fontSize: 14 }}>
                <li>
                  Hotline:{' '}
                  <a href={phoneHref} onClick={() => trackEvent('phone_click', { division, location: 'footer' })}>
                    <strong>{phone}</strong>
                  </a>
                </li>
                <li>Giờ làm việc: {centerInfo?.hours}</li>
                <li>
                  <a
                    href={zaloLink}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => trackEvent('zalo_click', { division, location: 'footer' })}
                  >
                    Zalo tư vấn Happy Days
                  </a>
                  {' • '}
                  <a href={fbLink} target="_blank" rel="noreferrer">
                    Facebook
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h3 style={{ margin: '0 0 10px', fontSize: 15, color: '#ffffff' }}>Khám phá &amp; Hệ thống</h3>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8, fontSize: 14 }}>
                <li><Link href="/gioi-thieu">Giới thiệu trung tâm</Link></li>
                <li><Link href="/am-nhac">Chương trình Âm nhạc</Link></li>
                <li><Link href="/am-nhac/khoa-hoc">Khóa học Âm nhạc</Link></li>
                <li><Link href="/chinh-sach-bao-mat">Chính sách bảo mật</Link></li>
                <li><Link href="/quan-ly">Cổng Nội bộ (Admin / Giáo vụ / GV)</Link></li>
              </ul>
            </div>
          </div>

          <div
            style={{
              marginTop: 24,
              paddingTop: 16,
              borderTop: '1px solid #334155',
              fontSize: 13,
              color: '#94a3b8',
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <span>© {new Date().getFullYear()} {centerInfo?.name || 'HAPPY DAYS'}. Trung tâm Âm nhạc.</span>
            <span>Hotline tư vấn: {phone}</span>
          </div>
        </div>
      </footer>

      <div className="pub-sticky-cta" role="region" aria-label="Thao tác nhanh trên di động">
        <a
          href={phoneHref}
          className="pub-btn"
          style={{ flex: '0 0 auto' }}
          onClick={() => trackEvent('phone_click', { division, location: 'sticky_mobile' })}
          aria-label={`Gọi hotline ${phone}`}
        >
          <Phone size={17} /> Gọi tư vấn
        </a>
        <Link
          href="/dang-ky-hoc-thu"
          className="pub-btn pub-btn-accent"
          style={{ flex: 1 }}
          onClick={() => trackEvent('cta_click', { division, location: 'sticky_mobile' })}
        >
          {PUBLIC_COPY.primaryCtaLabel}
        </Link>
      </div>
    </div>
  );
}
