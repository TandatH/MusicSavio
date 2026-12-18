'use client';

import { useState } from 'react';
import { BellRing, CheckCircle2, PauseCircle } from 'lucide-react';
import { formatDateVN, formatMoney } from '../lib/format';

export function ParentRenewalCard({ token, enrollment }) {
  const [status, setStatus] = useState(enrollment.renewal_status || '');
  const [note, setNote] = useState('');
  const [savedNote, setSavedNote] = useState(enrollment.renewal_note || '');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const pkgNo = Number(enrollment.package_no || 1);
  const pkgLabel = pkgNo === 1 ? 'Khóa học Gói đầu' : `Khóa học Gói ${pkgNo}`;

  const submitDecision = async (decision) => {
    setSubmitting(true);
    setError('');
    setFeedback('');
    try {
      const res = await fetch(`/api/public/parent/${encodeURIComponent(token)}/renewal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enrollment_id: enrollment.id,
          decision,
          note: note.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Không thể gửi phản hồi');
      setStatus(data.enrollment?.renewal_status || decision);
      setSavedNote(data.enrollment?.renewal_note || note.trim());
      setNote('');
      setFeedback(
        decision === 'renewed'
          ? 'Cảm ơn Quý phụ huynh! Trung tâm đã nhận xác nhận ĐĂNG KÝ GIA HẠN và sẽ liên hệ sắp xếp lịch tiếp theo.'
          : 'Cảm ơn Quý phụ huynh đã phản hồi! Giáo vụ trung tâm sẽ liên hệ hỗ trợ thêm khi cần.'
      );
    } catch (err) {
      setError(err.message || 'Có lỗi xảy ra, vui lòng thử lại');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="card no-print"
      style={{
        marginBottom: 14,
        borderColor: status === 'renewed' ? 'var(--success-fg)' : status === 'declined' ? 'var(--border-strong)' : 'var(--primary)',
        background: status === 'renewed' ? 'var(--success-bg, #ecfdf5)' : 'var(--primary-soft)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
        <strong style={{ fontSize: 15, color: 'var(--primary)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <BellRing size={17} /> Thông báo {pkgLabel} &amp; Xác nhận Gia hạn
        </strong>
        {status === 'renewed' && <span className="badge badge-success">Đã xác nhận đăng ký gia hạn</span>}
        {status === 'declined' && <span className="badge badge-neutral">Chưa gia hạn / Cần tư vấn thêm</span>}
        {status === 'notified' && <span className="badge badge-warning">Chờ Quý phụ huynh xác nhận</span>}
      </div>

      <div style={{ fontSize: 13.5, lineHeight: 1.6, color: 'var(--text-primary)' }}>
        <div>
          Khóa hiện tại: <strong>{enrollment.course_name}</strong> ({enrollment.class_format})
        </div>
        <div>
          Tiến độ riêng của bé: Đã học <strong>{enrollment.used_sessions}/{enrollment.total_sessions} buổi</strong> • Còn{' '}
          <strong style={{ color: Number(enrollment.remaining_sessions) <= 3 ? 'var(--danger-fg)' : 'var(--primary)' }}>
            {enrollment.remaining_sessions} buổi
          </strong>{' '}
          • Dự kiến kết thúc gói: <strong>{formatDateVN(enrollment.expected_end_date)}</strong>
        </div>
        {Boolean(enrollment.joined_existing_group) && (
          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>
            ℹ️ Bé vào ghép nhóm từ ngày <strong>{formatDateVN(enrollment.start_date)}</strong> và được tính đủ trọn <strong>{enrollment.total_sessions} buổi</strong> riêng của bé.
          </div>
        )}
        {Number(enrollment.final_fee) > 0 && (
          <div style={{ marginTop: 4 }}>
            Học phí tham khảo gói tiếp theo (cùng lộ trình):{' '}
            <strong style={{ color: 'var(--primary)' }}>{formatMoney(enrollment.final_fee)}</strong> ({enrollment.total_sessions} buổi)
          </div>
        )}
      </div>

      {savedNote && (
        <div
          style={{
            marginTop: 8,
            padding: '8px 10px',
            borderRadius: 8,
            background: 'var(--bg-surface)',
            fontSize: 12.5,
            color: 'var(--text-secondary)',
          }}
        >
          <strong>Ghi chú gần nhất:</strong> {savedNote}
        </div>
      )}

      <div style={{ marginTop: 10, display: 'grid', gap: 8 }}>
        <input
          className="input"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Lời nhắn gửi trung tâm (VD: Đăng ký tiếp gói 24 buổi, giữ nguyên lịch T2-T4...)"
          style={{ background: 'var(--bg-surface)' }}
        />
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-sm btn-success"
            disabled={submitting}
            onClick={() => submitDecision('renewed')}
          >
            <CheckCircle2 size={15} /> {submitting ? 'Đang gửi...' : 'Đăng ký gia hạn tiếp'}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={submitting}
            onClick={() => submitDecision('declined')}
          >
            <PauseCircle size={15} /> Chưa gia hạn / Cần tư vấn thêm
          </button>
        </div>
      </div>

      {feedback && (
        <div style={{ marginTop: 8, fontSize: 13, fontWeight: 600, color: 'var(--success-fg)' }}>{feedback}</div>
      )}
      {error && (
        <div style={{ marginTop: 8, fontSize: 13, fontWeight: 600, color: 'var(--danger-fg)' }}>{error}</div>
      )}
    </div>
  );
}
