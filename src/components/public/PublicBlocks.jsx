'use client';

import { useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Calendar, ChevronDown, Clock, GraduationCap, Music, Users } from 'lucide-react';
import { trackEvent } from '../../lib/analytics';
import { formatDateVN } from '../../lib/format.mjs';

export function AnalyticsLink({ href, className = 'pub-btn', eventName = 'cta_click', division = 'am_nhac', location = '', children, ...rest }) {
  return (
    <Link
      href={href}
      className={className}
      onClick={() => trackEvent(eventName, { division, location })}
      {...rest}
    >
      {children}
    </Link>
  );
}

export function AnalyticsExternalLink({ href, className = '', eventName = 'zalo_click', division = 'am_nhac', location = '', children, ...rest }) {
  return (
    <a
      href={href}
      className={className}
      onClick={() => trackEvent(eventName, { division, location })}
      {...rest}
    >
      {children}
    </a>
  );
}

export function CourseViewTracker({ courseId, courseTitle, division = 'am_nhac' }) {
  useEffect(() => {
    trackEvent('course_view', { division, location: 'course_detail', meta: { courseId, courseTitle } });
  }, [courseId, courseTitle, division]);
  return null;
}

export function DivisionCard({ division }) {
  return (
    <article className="pub-div-card" data-division="am_nhac">
      <div>
        <div className="pub-brand-banner" aria-label="Logo Trung tâm Âm nhạc Happy Days">
          <img src="/images/logo-emblem.jpg" alt="Happy Days Music Center" className="pub-brand-banner-emblem" />
          <img src="/images/logo-wordmark.jpg" alt="Happy Days Education" className="pub-brand-banner-wordmark" />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 14, gap: 8 }}>
          <span className="badge badge-music">Piano • Guitar • Violin • Trống • Thanh nhạc</span>
        </div>

        <h2 style={{ margin: '10px 0 6px', fontSize: 22 }}>{division.shortTitle}</h2>
        <p style={{ margin: '0 0 8px', fontWeight: 600, fontSize: 15, color: 'var(--pub-ink)' }}>
          {division.tagline}
        </p>
        <p style={{ margin: 0, fontSize: 14, color: 'var(--pub-muted)', lineHeight: 1.55 }}>
          {division.heroDescription}
        </p>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        <Link
          href={division.coursesHref}
          className="pub-btn pub-btn-accent"
          style={{ flex: 1 }}
          onClick={() => trackEvent('cta_click', { division: 'am_nhac', location: 'home_music_catalog' })}
        >
          Xem danh sách khóa học <ArrowRight size={16} />
        </Link>
        <Link
          href="/dang-ky-hoc-thu"
          className="pub-btn"
          onClick={() => trackEvent('cta_click', { division: 'am_nhac', location: 'home_music_trial' })}
        >
          Đăng ký học thử
        </Link>
      </div>
    </article>
  );
}

export function CourseCard({ course }) {
  return (
    <article className="pub-card" data-division="am_nhac">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <span className="badge badge-music">{course.subject}</span>
        <span className="badge badge-neutral">{course.format}</span>
      </div>

      <h3 style={{ margin: '4px 0 0', fontSize: 18, lineHeight: 1.35 }}>{course.name}</h3>
      <p style={{ margin: 0, fontSize: 14, color: 'var(--pub-muted)', lineHeight: 1.55, flex: 1 }}>
        {course.summary || course.description}
      </p>

      <div style={{ fontSize: 13, color: 'var(--text-secondary)', display: 'grid', gap: 4 }}>
        <div><Users size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />Đối tượng: {course.audience || 'Mọi lứa tuổi phù hợp'}</div>
        <div><Clock size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />Thời lượng: {course.duration}</div>
        <div>
          Học phí tham khảo: <strong style={{ color: 'var(--pub-accent)' }}>{course.tuitionDisplay}</strong>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
        <Link href={course.href} className="pub-btn pub-btn-accent" style={{ flex: 1 }}>
          Xem chi tiết
        </Link>
      </div>
    </article>
  );
}

export function TeacherGrid({ teachers = [] }) {
  return teachers.length ? (
    <div className="pub-grid-3">
      {teachers.map((t) => (
        <article key={t.id} className="pub-card">
          <div className="pub-media-placeholder" style={{ aspectRatio: '4 / 3' }}>
            <GraduationCap size={24} />
            <span style={{ marginTop: 4 }}>{t.short_name || t.full_name} — GV Âm nhạc</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span className="badge badge-music">{t.department || 'Âm nhạc'}</span>
          </div>
          <h3 style={{ margin: 0, fontSize: 18 }}>{t.full_name}</h3>
          <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: 'var(--pub-accent)' }}>
            Chuyên môn: {t.specialty}
          </p>
          <p style={{ margin: 0, fontSize: 14, color: 'var(--pub-muted)', lineHeight: 1.5 }}>
            {t.bio}
          </p>
          {Array.isArray(t.credentials) && t.credentials.length > 0 && (
            <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 13, color: 'var(--text-secondary)' }}>
              {t.credentials.map((cred, idx) => (
                <li key={idx}>{cred}</li>
              ))}
            </ul>
          )}
        </article>
      ))}
    </div>
  ) : (
    <div className="empty-state">Chưa có giáo viên nào được công bố.</div>
  );
}

export function IntakeList({ intakes = [] }) {
  return intakes.length ? (
    <div className="pub-grid-2">
      {intakes.map((item) => {
        const isClosed = item.status === 'Đã đóng';
        const trialHref = item.course_id
          ? `/dang-ky-hoc-thu?course=${item.course_id}`
          : '/dang-ky-hoc-thu';
        return (
          <article key={item.id} className="pub-card" data-division="am_nhac">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge-music">Âm nhạc</span>
              <span
                className={`badge ${
                  item.status === 'Sắp đầy'
                    ? 'badge-warning'
                    : isClosed
                    ? 'badge-danger'
                    : 'badge-success'
                }`}
              >
                {item.status}
              </span>
            </div>

            <h3 style={{ margin: 0, fontSize: 18 }}>{item.title}</h3>
            <div style={{ fontSize: 14, color: 'var(--text-secondary)', display: 'grid', gap: 4 }}>
              <div>
                <Calendar size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                Khai giảng dự kiến: <strong>{formatDateVN(item.startDate)}</strong>
              </div>
              <div>Hình thức: {item.format}{item.schedule_text ? ` • ${item.schedule_text}` : ''}</div>
              {item.note && <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{item.note}</div>}
            </div>

            <div style={{ display: 'flex', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
              {item.courseHref && (
                <Link href={item.courseHref} className="pub-btn">
                  Chi tiết khóa
                </Link>
              )}
              {!isClosed && (
                <Link
                  href={trialHref}
                  className="pub-btn pub-btn-accent"
                  onClick={() => trackEvent('cta_click', { division: 'am_nhac', location: 'intake_list' })}
                >
                  Đăng ký giữ chỗ
                </Link>
              )}
            </div>
          </article>
        );
      })}
    </div>
  ) : (
    <div className="empty-state">Hiện chưa có lịch khai giảng sắp tới. Phụ huynh vui lòng đăng ký học thử để được xếp lớp linh hoạt.</div>
  );
}

export function FaqAccordion({ items = [] }) {
  const [openIndex, setOpenIndex] = useState(0);
  const baseId = useId();

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {items.map((item, idx) => {
        const isOpen = openIndex === idx;
        const triggerId = `${baseId}-btn-${idx}`;
        const panelId = `${baseId}-panel-${idx}`;
        return (
          <div key={idx} className="pub-faq-item">
            <h3 style={{ margin: 0, fontSize: 16 }}>
              <button
                id={triggerId}
                type="button"
                className="pub-faq-trigger"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpenIndex(isOpen ? -1 : idx)}
              >
                <span>{item.question}</span>
                <ChevronDown
                  size={18}
                  style={{
                    flexShrink: 0,
                    transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                    transition: 'transform 0.15s ease',
                  }}
                />
              </button>
            </h3>
            <div id={panelId} role="region" aria-labelledby={triggerId} hidden={!isOpen} className="pub-faq-panel">
              {item.answer}
            </div>
          </div>
        );
      })}
    </div>
  );
}
