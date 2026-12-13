import Link from 'next/link';
import { ArrowRight, Sparkles } from 'lucide-react';
import { PublicShell } from '../components/public/PublicShell';
import { CourseCard, DivisionCard, IntakeList, TeacherGrid } from '../components/public/PublicBlocks';
import { TrialForm } from '../components/public/TrialForm';
import {
  DIVISIONS,
  PUBLIC_COPY,
  SITE_URL,
  buildOrganizationJsonLd,
  getCenterInfo,
  getPublicCourses,
  getPublicTeachers,
  getUpcomingIntakes,
} from '../lib/public-content.mjs';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Happy Days — Trung tâm Âm nhạc',
  description:
    'Trung tâm Âm nhạc Happy Days: đào tạo Piano, Guitar, Violin, Trống và Thanh nhạc từ cơ bản đến nâng cao. Đăng ký học thử miễn phí.',
  alternates: { canonical: `${SITE_URL}/` },
  openGraph: {
    title: 'Happy Days — Trung tâm Âm nhạc',
    description: 'Đào tạo Piano, Guitar, Violin, Trống và Thanh nhạc cho thiếu nhi và người lớn.',
    type: 'website',
    locale: 'vi_VN',
    url: `${SITE_URL}/`,
  },
};

export default async function PublicHomePage() {
  const centerInfo = await getCenterInfo();
  const featuredCourses = (await getPublicCourses('am_nhac', { featuredOnly: true })).slice(0, 6);
  const allCourses = await getPublicCourses('am_nhac');
  const teachers = (await getPublicTeachers('am_nhac')).slice(0, 6);
  const intakes = (await getUpcomingIntakes('am_nhac')).slice(0, 4);
  const jsonLd = buildOrganizationJsonLd(centerInfo);

  return (
    <PublicShell division="am_nhac" centerInfo={centerInfo}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      {/* 1. Hero */}
      <section className="pub-hero">
        <div className="pub-container">
          <div className="pub-hero-kicker">
            <Sparkles size={15} /> {centerInfo.name} — {centerInfo.subtitle}
          </div>
          <h1 className="pub-h1">{PUBLIC_COPY.heroTitle}</h1>
          <p className="pub-lead-text">{PUBLIC_COPY.heroSubtitle}</p>

          <div className="pub-grid-2" style={{ gap: 20, alignItems: 'stretch' }}>
            <DivisionCard division={DIVISIONS.am_nhac} />

            <div className="pub-div-card" style={{ borderStyle: 'dashed', borderColor: 'var(--border-strong)' }}>
              <div>
                <span className="badge badge-primary">5 Bộ môn Âm nhạc</span>
                <h2 style={{ margin: '10px 0 8px', fontSize: 21 }}>Lựa chọn lớp học phù hợp mọi lứa tuổi</h2>
                <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 8, fontSize: 14.5, color: 'var(--pub-muted)', lineHeight: 1.55 }}>
                  <li><strong>Piano:</strong> Cá nhân (1-1), lớp 2HV và Nhóm thiếu nhi / cơ bản / nâng cao.</li>
                  <li><strong>Guitar:</strong> Đệm hát căn bản &amp; kỹ thuật solo.</li>
                  <li><strong>Thanh nhạc:</strong> Luyện thanh, hơi thở &amp; xử lý ca khúc.</li>
                  <li><strong>Trống &amp; Violin:</strong> Nhịp phách thực hành trực quan trên nhạc cụ.</li>
                </ul>
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <Link href="/am-nhac" className="pub-btn">Tìm hiểu lộ trình</Link>
                <Link href="/lich-khai-giang" className="pub-btn">Xem lịch khai giảng</Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Vì sao chọn trung tâm */}
      <section className="pub-section">
        <div className="pub-container">
          <div className="pub-section-head">
            <div>
              <h2 className="pub-h2">Vì sao phụ huynh &amp; học viên chọn Happy Days?</h2>
              <p style={{ margin: '4px 0 0', fontSize: 14, color: 'var(--pub-muted)' }}>
                Cơ sở tại {centerInfo.address} • {centerInfo.hours}
              </p>
            </div>
            <Link href="/gioi-thieu" className="pub-btn">Tìm hiểu trung tâm</Link>
          </div>
          <div className="pub-grid-4">
            {PUBLIC_COPY.whyChoose.map((item, idx) => (
              <div key={idx} className="pub-card">
                <span className="badge badge-music" style={{ alignSelf: 'flex-start' }}>0{idx + 1}</span>
                <h3 style={{ margin: 0, fontSize: 17 }}>{item.title}</h3>
                <p style={{ margin: 0, fontSize: 14, color: 'var(--pub-muted)', lineHeight: 1.55 }}>{item.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Khóa học nổi bật */}
      <section className="pub-section pub-section-alt">
        <div className="pub-container">
          <div className="pub-section-head">
            <div>
              <h2 className="pub-h2">Khóa học Âm nhạc nổi bật</h2>
              <p style={{ margin: '4px 0 0', fontSize: 14, color: 'var(--pub-muted)' }}>
                Chọn khóa học phù hợp để xem giáo trình, học phí tham khảo và đăng ký học thử trong 1 phút.
              </p>
            </div>
            <Link href="/am-nhac/khoa-hoc" className="pub-btn">Tất cả khóa học <ArrowRight size={15} /></Link>
          </div>

          <div className="pub-grid-3">
            {featuredCourses.map((course) => (
              <CourseCard key={course.id} course={course} />
            ))}
          </div>
        </div>
      </section>

      {/* 4. Giáo viên tiêu biểu */}
      <section className="pub-section">
        <div className="pub-container">
          <div className="pub-section-head">
            <div>
              <h2 className="pub-h2">Đội ngũ Giáo viên Happy Days</h2>
              <p style={{ margin: '4px 0 0', fontSize: 14, color: 'var(--pub-muted)' }}>
                Giáo viên chuyên môn Piano, Guitar, Violin, Trống và Thanh nhạc.
              </p>
            </div>
            <Link href="/giao-vien" className="pub-btn">Xem tất cả giáo viên</Link>
          </div>
          <TeacherGrid teachers={teachers} />
        </div>
      </section>

      {/* 5. Lịch khai giảng sắp tới */}
      <section className="pub-section pub-section-alt">
        <div className="pub-container">
          <div className="pub-section-head">
            <div>
              <h2 className="pub-h2">Lịch khai giảng sắp tới</h2>
              <p style={{ margin: '4px 0 0', fontSize: 14, color: 'var(--pub-muted)' }}>
                Các lớp đang mở nhận đăng ký; lớp 1 kèm 1 có thể xếp lịch linh hoạt quanh năm.
              </p>
            </div>
            <Link href="/lich-khai-giang" className="pub-btn">Xem đầy đủ lịch</Link>
          </div>
          <IntakeList intakes={intakes} />
        </div>
      </section>

      {/* 6. Cảm nhận phụ huynh & học viên */}
      {PUBLIC_COPY.testimonialsSample.length > 0 && (
        <section className="pub-section">
          <div className="pub-container">
            <div className="pub-section-head">
              <div>
                <h2 className="pub-h2">Chia sẻ từ phụ huynh &amp; học viên</h2>
                <p style={{ margin: '4px 0 0', fontSize: 14, color: 'var(--pub-muted)' }}>
                  Cảm nhận thực tế từ phụ huynh và học viên đang theo học tại Trung tâm Âm nhạc Happy Days.
                </p>
              </div>
              <Link href="/tin-tuc-su-kien" className="pub-btn">Tin tức &amp; Sự kiện</Link>
            </div>
            <div className="pub-grid-2">
              {PUBLIC_COPY.testimonialsSample.map((t, idx) => (
                <blockquote key={idx} className="pub-card" style={{ margin: 0 }}>
                  <span className="badge badge-music" style={{ alignSelf: 'flex-start' }}>Âm nhạc Happy Days</span>
                  <p style={{ margin: 0, fontSize: 15, lineHeight: 1.65, color: 'var(--pub-ink)' }}>“{t.quote}”</p>
                  <footer style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-secondary)' }}>— {t.author}</footer>
                </blockquote>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 7. CTA Form rút gọn cuối trang */}
      <section className="pub-section pub-section-alt" id="dang-ky-nhanh">
        <div className="pub-container">
          <div className="pub-grid-2" style={{ alignItems: 'center', gap: 24 }}>
            <div>
              <span className="badge badge-music">Đặt lịch trong 3 bước</span>
              <h2 className="pub-h2" style={{ marginTop: 10, marginBottom: 10 }}>
                Đăng ký học thử Âm nhạc miễn phí
              </h2>
              <p style={{ margin: '0 0 12px', color: 'var(--pub-muted)', lineHeight: 1.6 }}>
                Để lại họ tên, số điện thoại và bộ môn quan tâm. Giáo vụ của Happy Days sẽ liên hệ tư vấn khung giờ và sắp xếp buổi học thử phù hợp nhất.
              </p>
              <Link href="/dang-ky-hoc-thu" className="pub-btn">
                Mở form đăng ký đầy đủ (thêm độ tuổi &amp; ghi chú)
              </Link>
            </div>

            <TrialForm courses={allCourses} source="home_compact" compact />
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
