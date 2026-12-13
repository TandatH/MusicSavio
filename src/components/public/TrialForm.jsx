'use client';

import { useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import { validateTrialLeadInput } from '../../../lib/validation.mjs';
import { trackEvent } from '../../lib/analytics';

export function TrialForm({
  courses = [],
  initialCourseId = '',
  source = 'trial_page',
  compact = false,
}) {
  const formId = useId();
  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    divisionId: 'am_nhac',
    courseId: initialCourseId ? String(initialCourseId) : '',
    ageNote: '',
    note: '',
    consent: false,
    website: '', // honeypot
  });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState('');
  const [submittedLead, setSubmittedLead] = useState(null);

  useEffect(() => {
    trackEvent('form_view', { division: 'am_nhac', location: source });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setServerError('');
    const check = validateTrialLeadInput({ ...form, source });
    if (!check.ok) {
      setErrors(check.errors);
      trackEvent('form_submit_error', { division: 'am_nhac', location: source });
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      const res = await fetch('/api/public/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          source,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.errors) setErrors(data.errors);
        setServerError(data.error || 'Không thể gửi đăng ký. Vui lòng thử lại.');
        trackEvent('form_submit_error', { division: 'am_nhac', location: source });
        return;
      }
      setSubmittedLead(data.lead);
      trackEvent('form_submit_success', { division: 'am_nhac', location: source });
    } catch {
      setServerError('Mất kết nối mạng. Vui lòng thử lại hoặc gọi hotline trực tiếp.');
      trackEvent('form_submit_error', { division: 'am_nhac', location: source });
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedLead) {
    return (
      <div className="pub-card" role="status" aria-live="polite" style={{ borderColor: 'var(--success-fg)', background: '#f0fdf4' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--success-fg)' }}>
          <CheckCircle2 size={26} />
          <h3 style={{ margin: 0, fontSize: 20 }}>Đăng ký học thử thành công!</h3>
        </div>
        <p style={{ margin: 0, lineHeight: 1.6, color: 'var(--pub-ink)' }}>
          Trung tâm Âm nhạc <strong>Happy Days</strong> đã tiếp nhận thông tin của bạn
          {submittedLead.courseName ? ` cho khóa ${submittedLead.courseName}` : ''}. Giáo vụ sẽ liên hệ sắp xếp buổi học thử phù hợp trong thời gian sớm nhất.
        </p>
        <div>
          <button
            type="button"
            className="pub-btn"
            onClick={() => {
              setSubmittedLead(null);
              setForm((prev) => ({ ...prev, name: '', phone: '', email: '', note: '', ageNote: '', consent: false }));
            }}
          >
            Đăng ký cho học viên khác
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="pub-card" style={{ gap: 14 }}>
      {/* Honeypot chống spam */}
      <div className="pub-honeypot" aria-hidden="true">
        <label htmlFor={`${formId}-website`}>Website</label>
        <input
          id={`${formId}-website`}
          name="website"
          tabIndex={-1}
          autoComplete="off"
          value={form.website}
          onChange={(e) => setForm({ ...form, website: e.target.value })}
        />
      </div>

      {serverError && (
        <div role="alert" style={{ padding: 12, borderRadius: 10, background: 'var(--danger-bg)', color: 'var(--danger-fg)', fontWeight: 600, fontSize: 14 }}>
          {serverError}
        </div>
      )}

      <div className="pub-grid-2">
        <div className="field">
          <label htmlFor={`${formId}-name`}>Họ tên phụ huynh / học viên *</label>
          <input
            id={`${formId}-name`}
            className="input"
            required
            minLength={2}
            maxLength={100}
            autoComplete="name"
            placeholder="VD: Chị Minh Anh"
            value={form.name}
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? `${formId}-name-err` : undefined}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          {errors.name && <span id={`${formId}-name-err`} className="pub-form-error">{errors.name}</span>}
        </div>

        <div className="field">
          <label htmlFor={`${formId}-phone`}>Số điện thoại liên hệ *</label>
          <input
            id={`${formId}-phone`}
            className="input"
            type="tel"
            required
            autoComplete="tel"
            placeholder="VD: 0909 759 026"
            value={form.phone}
            aria-invalid={Boolean(errors.phone)}
            aria-describedby={errors.phone ? `${formId}-phone-err` : undefined}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />
          {errors.phone && <span id={`${formId}-phone-err`} className="pub-form-error">{errors.phone}</span>}
        </div>
      </div>

      <div className="field">
        <label htmlFor={`${formId}-course`}>Khóa học Âm nhạc quan tâm (tùy chọn)</label>
        <select
          id={`${formId}-course`}
          className="select"
          value={form.courseId}
          onChange={(e) => setForm({ ...form, courseId: e.target.value })}
        >
          <option value="">-- Tư vấn bộ môn &amp; lộ trình phù hợp --</option>
          {courses.map((c) => (
            <option key={c.id} value={String(c.id)}>
              {c.subject} • {c.name} ({c.format})
            </option>
          ))}
        </select>
      </div>

      {!compact && (
        <div className="pub-grid-2">
          <div className="field">
            <label htmlFor={`${formId}-age`}>Độ tuổi / Bộ môn mong muốn</label>
            <input
              id={`${formId}-age`}
              className="input"
              maxLength={80}
              placeholder="VD: Bé 7 tuổi, muốn học Piano hoặc Guitar"
              value={form.ageNote}
              onChange={(e) => setForm({ ...form, ageNote: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor={`${formId}-email`}>Email (không bắt buộc)</label>
            <input
              id={`${formId}-email`}
              className="input"
              type="email"
              autoComplete="email"
              placeholder="email@example.com"
              value={form.email}
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? `${formId}-email-err` : undefined}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
            {errors.email && <span id={`${formId}-email-err`} className="pub-form-error">{errors.email}</span>}
          </div>
        </div>
      )}

      {!compact && (
        <div className="field">
          <label htmlFor={`${formId}-note`}>Ghi chú khung giờ rảnh hoặc nhu cầu</label>
          <textarea
            id={`${formId}-note`}
            className="textarea"
            maxLength={500}
            placeholder="VD: Muốn học thử vào chiều Thứ 7..."
            value={form.note}
            aria-invalid={Boolean(errors.note)}
            aria-describedby={errors.note ? `${formId}-note-err` : undefined}
            onChange={(e) => setForm({ ...form, note: e.target.value })}
          />
          {errors.note && <span id={`${formId}-note-err`} className="pub-form-error">{errors.note}</span>}
        </div>
      )}

      <div>
        <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 13.5, cursor: 'pointer', lineHeight: 1.5 }}>
          <input
            type="checkbox"
            checked={form.consent}
            style={{ width: 20, height: 20, marginTop: 2, flexShrink: 0 }}
            aria-invalid={Boolean(errors.consent)}
            aria-describedby={errors.consent ? `${formId}-consent-err` : undefined}
            onChange={(e) => setForm({ ...form, consent: e.target.checked })}
          />
          <span>
            Tôi đồng ý để Trung tâm Âm nhạc Happy Days sử dụng thông tin trên để liên hệ tư vấn khóa học theo{' '}
            <Link href="/chinh-sach-bao-mat" style={{ color: 'var(--pub-accent)', fontWeight: 600 }}>
              Chính sách bảo mật
            </Link>
            . *
          </span>
        </label>
        {errors.consent && <span id={`${formId}-consent-err`} className="pub-form-error">{errors.consent}</span>}
      </div>

      <button type="submit" className="pub-btn pub-btn-accent" disabled={submitting} style={{ width: '100%', minHeight: 48 }}>
        {submitting ? 'Đang gửi thông tin...' : 'Gửi đăng ký học thử miễn phí'}
      </button>
    </form>
  );
}
