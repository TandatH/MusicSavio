'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, BookOpen, Check, Clock, Users } from 'lucide-react';
import { PublicShell } from './PublicShell';
import { AnalyticsLink, CourseCard, CourseViewTracker, FaqAccordion } from './PublicBlocks';

export function DivisionCoursesCatalogView({ division, centerInfo, courses = [] }) {
  const [subject, setSubject] = useState('all');
  const [format, setFormat] = useState('all');

  const subjects = useMemo(
    () => Array.from(new Set(courses.map((c) => c.subject).filter(Boolean))),
    [courses]
  );

  const filtered = useMemo(
    () =>
      courses.filter((c) => {
        if (subject !== 'all' && c.subject !== subject) return false;
        if (format !== 'all') {
          if (format === 'Cá nhân') {
            if (!String(c.class_format || '').startsWith('Cá nhân')) return false;
          } else if (c.class_format !== format) {
            return false;
          }
        }
        return true;
      }),
    [courses, subject, format]
  );

  return (
    <PublicShell division={division.id} centerInfo={centerInfo}>
      <section className="pub-hero">
        <div className="pub-container">
          <Link href={division.slug} className="pub-nav-link" style={{ paddingLeft: 0, marginBottom: 8 }}>
            <ArrowLeft size={16} style={{ marginRight: 6 }} /> Quay lại {division.shortTitle}
          </Link>
          <h1 className="pub-h1">Danh sách Khóa học {division.name}</h1>
          <p className="pub-lead-text">
            Tổng hợp các khóa học thuộc mảng {division.name} tại {centerInfo.name}. Chọn một khóa học để xem giáo trình chi tiết và đặt lịch học thử.
          </p>
        </div>
      </section>

      <section className="pub-section">
        <div className="pub-container">
          <div className="toolbar" style={{ marginBottom: 20, justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button
                type="button"
                className={`pub-btn ${subject === 'all' ? 'pub-btn-accent' : ''}`}
                onClick={() => setSubject('all')}
              >
                Tất cả bộ môn ({courses.length})
              </button>
              {subjects.map((sub) => (
                <button
                  key={sub}
                  type="button"
                  className={`pub-btn ${subject === sub ? 'pub-btn-accent' : ''}`}
                  onClick={() => setSubject(sub)}
                >
                  {sub}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <label htmlFor="catalog-format-filter" style={{ fontSize: 13, fontWeight: 600 }}>Hình thức:</label>
              <select
                id="catalog-format-filter"
                className="select"
                style={{ width: 'auto', minWidth: 140 }}
                value={format}
                onChange={(e) => setFormat(e.target.value)}
              >
                <option value="all">Tất cả hình thức</option>
                <option value="Nhóm">Nhóm nhỏ (N)</option>
                <option value="Cá nhân">Cá nhân (1-1)</option>
                <option value="Cá nhân 30'">Cá nhân 30'</option>
                <option value="Cá nhân 45'">Cá nhân 45'</option>
                <option value="2HV">2 học viên (2HV)</option>
              </select>
            </div>
          </div>

          {filtered.length ? (
            <div className="pub-grid-3">
              {filtered.map((c) => (
                <CourseCard key={c.id} course={c} />
              ))}
            </div>
          ) : (
            <div className="empty-state">Không có khóa học nào khớp bộ lọc đang chọn.</div>
          )}
        </div>
      </section>
    </PublicShell>
  );
}

export function CourseDetailView({ division, centerInfo, course, teachers = [], jsonLd }) {
  const trialHref = `/dang-ky-hoc-thu?division=${division.id}&course=${course.id}`;

  return (
    <PublicShell division={division.id} centerInfo={centerInfo}>
      {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />}
      <CourseViewTracker courseId={course.id} courseTitle={course.name} division={division.id} />

      <section className="pub-hero">
        <div className="pub-container">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: 12 }}>
            <Link href={division.coursesHref} className="pub-nav-link" style={{ paddingLeft: 0 }}>
              <ArrowLeft size={16} style={{ marginRight: 6 }} /> Khóa học {division.name}
            </Link>
            <span className={`badge ${division.id === 'tieng_anh' ? 'badge-english' : 'badge-music'}`}>
              {division.name} • {course.subject}
            </span>
            <span className="badge badge-neutral">{course.format}</span>
            {course.level && <span className="badge badge-neutral">Trình độ: {course.level}</span>}
          </div>

          <h1 className="pub-h1">{course.name}</h1>
          <p className="pub-lead-text">{course.summary || course.description}</p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
            <AnalyticsLink
              href={trialHref}
              className="pub-btn pub-btn-accent"
              division={division.id}
              location="course_detail_hero"
            >
              Đăng ký học thử khóa này
            </AnalyticsLink>
            <Link href="/lich-khai-giang" className="pub-btn">
              Xem lịch khai giảng
            </Link>
          </div>
        </div>
      </section>

      <section className="pub-section">
        <div className="pub-container">
          <div className="pub-grid-2" style={{ gap: 24, alignItems: 'start' }}>
            <div style={{ display: 'grid', gap: 18 }}>
              <article className="pub-card">
                <h2 style={{ margin: 0, fontSize: 20 }}>Mục tiêu đầu ra &amp; Đối tượng</h2>
                <p style={{ margin: 0, fontSize: 14, color: 'var(--text-secondary)' }}>
                  <strong>Đối tượng phù hợp:</strong> {course.audience || 'Phù hợp theo độ tuổi và trình độ đầu vào'}
                </p>
                {Array.isArray(course.outcomes) && course.outcomes.length > 0 && (
                  <ul style={{ margin: 0, paddingLeft: 0, listStyle: 'none', display: 'grid', gap: 8 }}>
                    {course.outcomes.map((o, idx) => (
                      <li key={idx} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 14, lineHeight: 1.5 }}>
                        <Check size={17} style={{ color: 'var(--pub-accent)', flexShrink: 0, marginTop: 2 }} />
                        <span>{o}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </article>

              <article className="pub-card">
                <h2 style={{ margin: 0, fontSize: 20 }}>Nội dung trọng tâm / Giáo trình</h2>
                {Array.isArray(course.syllabus) && course.syllabus.length > 0 ? (
                  <ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 8, fontSize: 14, lineHeight: 1.6 }}>
                    {course.syllabus.map((s, idx) => (
                      <li key={idx}>{s}</li>
                    ))}
                  </ol>
                ) : (
                  <p style={{ margin: 0, fontSize: 14, color: 'var(--pub-muted)' }}>
                    {course.description || 'Giáo trình được giáo viên lựa chọn phù hợp trình độ thực tế của học viên.'}
                  </p>
                )}
              </article>

              {Array.isArray(course.faq) && course.faq.length > 0 && (
                <div>
                  <h2 style={{ margin: '6px 0 12px', fontSize: 20 }}>Câu hỏi thường gặp về khóa học</h2>
                  <FaqAccordion items={course.faq} />
                </div>
              )}
            </div>

            <aside style={{ display: 'grid', gap: 16 }}>
              <div className="pub-card" style={{ borderColor: 'var(--pub-accent-border)' }}>
                <h2 style={{ margin: 0, fontSize: 18 }}>Thông tin nhanh khóa học</h2>
                <div style={{ display: 'grid', gap: 10, fontSize: 14 }}>
                  <div>
                    <Clock size={15} style={{ verticalAlign: 'middle', marginRight: 6, color: 'var(--pub-accent)' }} />
                    Thời lượng: <strong>{course.duration}</strong>
                  </div>
                  <div>
                    <Users size={15} style={{ verticalAlign: 'middle', marginRight: 6, color: 'var(--pub-accent)' }} />
                    Hình thức lớp: <strong>{course.format}</strong>
                  </div>
                  <div>
                    <BookOpen size={15} style={{ verticalAlign: 'middle', marginRight: 6, color: 'var(--pub-accent)' }} />
                    Học phí tham khảo:{' '}
                    <strong style={{ fontSize: 16, color: 'var(--pub-accent)' }}>{course.tuitionDisplay}</strong>
                  </div>
                </div>
                <AnalyticsLink
                  href={trialHref}
                  className="pub-btn pub-btn-accent"
                  style={{ width: '100%', marginTop: 6 }}
                  division={division.id}
                  location="course_detail_sidebar"
                >
                  Đăng ký học thử khóa này
                </AnalyticsLink>
              </div>

              {teachers.length > 0 && (
                <div className="pub-card">
                  <h2 style={{ margin: 0, fontSize: 18 }}>Giáo viên mảng {division.name}</h2>
                  <div style={{ display: 'grid', gap: 10 }}>
                    {teachers.slice(0, 3).map((t) => (
                      <div key={t.id} style={{ paddingBottom: 10, borderBottom: '1px solid var(--border-color)' }}>
                        <strong style={{ display: 'block', fontSize: 15 }}>{t.full_name}</strong>
                        <span style={{ fontSize: 13, color: 'var(--pub-accent)' }}>{t.specialty}</span>
                      </div>
                    ))}
                  </div>
                  <Link href="/giao-vien" className="pub-btn">Xem hồ sơ giáo viên</Link>
                </div>
              )}
            </aside>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
