import Link from 'next/link';
import { PublicShell } from '../../components/public/PublicShell';
import { PUBLIC_COPY, SITE_URL, getCenterInfo } from '../../lib/public-content.mjs';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Giới thiệu Trung tâm Âm nhạc — Happy Days',
  description: 'Giới thiệu mô hình đào tạo Âm nhạc lớp nhỏ, tận tâm tại Trung tâm Âm nhạc Happy Days.',
  alternates: { canonical: `${SITE_URL}/gioi-thieu` },
};

export default async function AboutPage() {
  const centerInfo = await getCenterInfo();

  return (
    <PublicShell division="am_nhac" centerInfo={centerInfo}>
      <section className="pub-hero">
        <div className="pub-container">
          <h1 className="pub-h1">Giới thiệu {centerInfo.name}</h1>
          <p className="pub-lead-text">
            {centerInfo.subtitle} — xây dựng môi trường học tập ấm áp, lớp sĩ số nhỏ giúp học viên yêu thích nhạc cụ, nắm vững nhạc lý và tự tin biểu diễn.
          </p>
        </div>
      </section>

      <section className="pub-section">
        <div className="pub-container">
          <div className="pub-grid-2" style={{ gap: 20 }}>
            <article className="pub-card">
              <div className="pub-brand-banner" aria-label="Logo Trung tâm Âm nhạc Happy Days">
                <img src="/images/logo-emblem.jpg" alt="Happy Days Music Center" className="pub-brand-banner-emblem" />
                <img src="/images/logo-wordmark.jpg" alt="Happy Days Education" className="pub-brand-banner-wordmark" />
              </div>
              <h2 style={{ margin: '6px 0 0', fontSize: 20 }}>Không gian học Âm nhạc ấm áp &amp; bài bản</h2>
              <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.65, color: 'var(--pub-muted)' }}>
                Tại Happy Days, mỗi học viên được xây dựng lộ trình riêng theo độ tuổi và mục tiêu cá nhân — từ làm quen phím đàn, đệm hát giải trí cho tới biểu diễn sân khấu, kết nối minh bạch qua Cổng Phụ huynh.
              </p>
            </article>

            <div style={{ display: 'grid', gap: 14 }}>
              {PUBLIC_COPY.whyChoose.map((item, i) => (
                <div key={i} className="pub-card">
                  <strong style={{ color: 'var(--pub-accent)', fontSize: 15 }}>{item.title}</strong>
                  <p style={{ margin: 0, fontSize: 14, color: 'var(--pub-muted)', lineHeight: 1.55 }}>{item.detail}</p>
                </div>
              ))}
            </div>
          </div>

          <div style={{ marginTop: 24, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Link href="/am-nhac" className="pub-btn">Chương trình Âm nhạc</Link>
            <Link href="/am-nhac/khoa-hoc" className="pub-btn">Danh sách Khóa học</Link>
            <Link href="/dang-ky-hoc-thu" className="pub-btn pub-btn-accent">Đăng ký học thử</Link>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
