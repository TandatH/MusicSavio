'use client';

import { useEffect } from 'react';
import { X } from 'lucide-react';

export function ModalDialog({ open, title, onClose, children, maxWidth = 740 }) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-box" style={{ maxWidth }}>
        <header className="modal-header">
          <h2 className="modal-title">{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Đóng hộp thoại">
            <X size={20} />
          </button>
        </header>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

export function DeptBadge({ department }) {
  return (
    <span className={`badge ${department === 'Tiếng Anh' ? 'badge-english' : 'badge-music'}`}>
      {department || 'Âm nhạc'}
    </span>
  );
}

export function AttendanceBadge({ status }) {
  const map = {
    present: ['Có mặt', 'badge-success'],
    absent: ['Vắng không bù', 'badge-danger'],
    excused: ['Vắng có bù', 'badge-warning'],
    excused_no_makeup: ['Vắng CP (không bù)', 'badge-neutral'],
    makeup: ['Đã học bù', 'badge-primary'],
    pending: ['Chưa điểm danh', 'badge-neutral'],
  };
  const [label, cls] = map[status] || [status, 'badge-neutral'];
  return <span className={`badge ${cls}`}>{label}</span>;
}

export function InvoiceBadge({ status }) {
  if (status === 'Đã thanh toán') return <span className="badge badge-success">{status}</span>;
  if (status === 'Thu một phần') return <span className="badge badge-warning">{status}</span>;
  return <span className="badge badge-danger">{status || 'Chưa thu'}</span>;
}
