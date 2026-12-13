import Link from 'next/link';
import { ArrowRight, Sparkles } from 'lucide-react';
import { PublicShell } from './PublicShell';
import { AnalyticsLink, CourseCard, FaqAccordion, IntakeList, TeacherGrid } from './PublicBlocks';

/**
 * Program page template for Happy Days Music Center (/am-nhac).
 */
export function DivisionPage({
  division,
  centerInfo,
  courses = [],
  teachers = [],
  intakes = [],
}) {
  const trialUrl = `/dang-ky-hoc-thu?division=${division.id}`;
  const showcaseCourses = courses.slice(0, 6);

  return (
    <PublicShell division={division.id} centerInfo={centerInfo}>
      {/* 1. Hero */}
      <section className="pub-hero">
        <div className="pub-container">
          <div className="pub-hero-kicker">
            <Sparkles size={15} /> {division.shortTitle}
          </div>
          <h1 className="pub-h1">{division.tagline}</h1>
          <p className="pub-lead-text">{division.heroDescription}</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <AnalyticsLink
              href={trialUrl}
              className="pub-btn pub-btn-accent"
              division={division.id}
              location="division_hero"
            >
              Đăng ký học thử Âm nhạc
            </AnalyticsLink>
            <Link href={division.coursesHref} className="pub-btn">
              Xem tất cả khóa học ({courses.length})
            </Link>
          </div>
        </div>
      </section>

      {/* 2. Điểm nổi bật đặc thù & Lộ trình */}
      <section className="pub-section">
        <div className="pub-container">
          <div className="pub-section-head">
            <h2 className="pub-h2">{division.highlightsTitle}</h2>
          </div>

          <div className="pub-grid-4" style={{ marginBottom: 24 }}>
            {division.specialties.map((sp, i) => (
              <div key={i} className="pub-card">
                <strong style={{ color: 'var(--pub-accent)', fontSize: 15 }}>{sp.title}</strong>
                <p style={{ margin: 0, fontSize: 14, color: 'var(--pub-muted)', lineHeight: 1.55 }}>{sp.detail}</p>
              </div>
            ))}
          </div>

          <div className="pub-grid-3">
            {division.pathways.map((p, idx) => (
              <div key={idx} className="pub-card" style={{ borderLeft: '4px solid var(--pub-accent)' }}>
                <span className="badge badge-neutral" style={{ alignSelf: 'flex-start' }}>Bước {idx + 1}</span>
                <h3 style={{ margin: 0, fontSize: 17 }}>{p.level}</h3>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--pub-accent)' }}>Phù hợp: {p.audience}</div>
                <p style={{ margin: 0, fontSize: 14, color: 'var(--pub-muted)', lineHeight: 1.55 }}>{p.focus}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Khóa học */}
      <section className="pub-section pub-section-alt">
        <div className="pub-container">
          <div className="pub-section-head">
            <div>
              <h2 className="pub-h2">Khóa học Âm nhạc nổi bật</h2>
              <p style={{ margin: '4px 0 0', fontSize: 14, color: 'var(--pub-muted)' }}>
                Các khóa học tiêu biểu đang mở tuyển sinh.
              </p>
            </div>
            <Link href={division.coursesHref} className="pub-btn">
              Xem toàn bộ ({courses.length}) <ArrowRight size={16} />
            </Link>
          </div>
          <div className="pub-grid-3">
            {showcaseCourses.map((c) => (
              <CourseCard key={c.id} course={c} />
            ))}
          </div>
        </div>
      </section>

      {/* 4. Giáo viên */}
      <section className="pub-section">
        <div className="pub-container">
          <div className="pub-section-head">
            <h2 className="pub-h2">Giáo viên Âm nhạc Happy Days</h2>
            <Link href="/giao-vien" className="pub-btn">Tất cả giáo viên</Link>
          </div>
          <TeacherGrid teachers={teachers} />
        </div>
      </section>

      {/* 5. Lịch khai giảng */}
      <section className="pub-section pub-section-alt">
        <div className="pub-container">
          <div className="pub-section-head">
            <h2 className="pub-h2">Lịch khai giảng sắp tới</h2>
            <Link href="/lich-khai-giang" className="pub-btn">Xem đầy đủ lịch</Link>
          </div>
          <IntakeList intakes={intakes} />
        </div>
      </section>

      {/* 6. FAQ Accordion */}
      <section className="pub-section">
        <div className="pub-container">
          <h2 className="pub-h2" style={{ marginBottom: 16 }}>Câu hỏi thường gặp</h2>
          <div style={{ maxWidth: 820 }}>
            <FaqAccordion items={division.faq} />
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
