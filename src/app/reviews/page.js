'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Copy, MessageSquarePlus, RotateCcw } from 'lucide-react';
import { AppShell, apiJson, useApp } from '../../components/AppShell';
import { DeptBadge, ModalDialog } from '../../components/UiPrimitives';
import { PrintPageButton } from '../../components/PrintButton';
import { copyToClipboard } from '../../components/CenterModals';
import { formatDateVN, todayISO } from '../../lib/format';

const MUSIC_SKILLS = ['Nhịp điệu', 'Kỹ thuật ngón / Hơi', 'Nhạc lý / Đọc sheet', 'Biểu cảm'];
const SKILL_PLACEHOLDERS = {
  'Nhịp điệu': 'VD: Vững nhịp, đều đặn...',
  'Kỹ thuật ngón / Hơi': 'VD: Tay mềm, bấm phím gọn...',
  'Nhạc lý / Đọc sheet': 'VD: Đọc nốt nhanh, đúng cao độ...',
  'Biểu cảm': 'VD: Tự tin, có sắc thái tốt...',
};
const formatSkillVal = (v) => (typeof v === 'number' ? `${v}/10` : String(v ?? ''));

function ApprovalStatusBadge({ status }) {
  if (status === 'pending') return <span className="badge badge-warning">Chờ giáo vụ duyệt</span>;
  if (status === 'rejected') return <span className="badge badge-danger">Giáo vụ trả lại sửa</span>;
  return <span className="badge badge-success">Đã duyệt • Hiện trên Cổng PH</span>;
}

function ReviewsContent() {
  const { user, toast } = useApp();
  const isAdmin = user.role === 'admin';
  const isTeacher = user.role === 'teacher';
  const canApprove = isAdmin || user.role === 'staff' || Boolean(user.permissions?.canApproveReviews);
  const fixedScope = !isAdmin && user.department_scope && user.department_scope !== 'all' ? user.department_scope : '';

  const [dept, setDept] = useState(fixedScope);
  const [noteType, setNoteType] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [q, setQ] = useState('');
  const [notes, setNotes] = useState([]);
  const [counts, setCounts] = useState({ total: 0, pending: 0, approved: 0, rejected: 0 });
  const [pendingEndReviews, setPendingEndReviews] = useState([]);
  const [students, setStudents] = useState([]);
  const [modalData, setModalData] = useState(undefined); // undefined=closed, null=new, obj=edit/preset

  useEffect(() => {
    if (fixedScope) setDept(fixedScope);
  }, [fixedScope]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const s = new URLSearchParams(window.location.search).get('status');
      if (s === 'pending' || s === 'approved' || s === 'rejected') setStatusFilter(s);
    }
  }, []);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (dept) params.set('department', dept);
    if (noteType) params.set('note_type', noteType);
    if (statusFilter) params.set('approval_status', statusFilter);
    if (q) params.set('q', q);
    try {
      const [revRes, stRes] = await Promise.all([
        apiJson(`/api/progress-notes?${params.toString()}`),
        apiJson('/api/students'),
      ]);
      setNotes(revRes.notes || []);
      setCounts(revRes.counts || { total: 0, pending: 0, approved: 0, rejected: 0 });
      setPendingEndReviews(revRes.pendingEndReviews || []);
      setStudents(stRes.students || []);
    } catch (err) {
      toast(err.message, 'error');
    }
  }, [dept, noteType, statusFilter, q, toast]);

  useEffect(() => {
    const t = setTimeout(load, 180);
    return () => clearTimeout(t);
  }, [load]);

  const deleteNote = async (n) => {
    if (!confirm(`Xóa nhận xét của bé ${n.student_name}?`)) return;
    try {
      await apiJson(`/api/progress-notes/${n.id}`, { method: 'DELETE' });
      toast('Đã xóa nhận xét', 'success');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const approveNote = async (n) => {
    try {
      await apiJson(`/api/progress-notes/${n.id}`, {
        method: 'PUT',
        body: { action: 'approve', review_note: '' },
      });
      toast(`Đã duyệt nhận xét bé ${n.student_name} sang Cổng Phụ Huynh`, 'success');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const rejectNote = async (n) => {
    const reason = prompt(`Nhập ghi chú để Giáo viên sửa lại nhận xét cho bé ${n.student_name}:`, n.review_note || 'Vui lòng bổ sung chi tiết phần cần luyện tập.');
    if (reason === null) return;
    try {
      await apiJson(`/api/progress-notes/${n.id}`, {
        method: 'PUT',
        body: { action: 'reject', review_note: reason.trim() },
      });
      toast(`Đã trả lại nhận xét bé ${n.student_name} cho Giáo viên sửa`, 'info');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const copyReviewForParent = (n, scores) => {
    if ((n.approval_status || 'approved') !== 'approved') {
      toast('Nhận xét chưa được Giáo vụ duyệt nên chưa thể gửi phụ huynh', 'error');
      return;
    }
    const portalUrl = `${window.location.origin}/parent/${encodeURIComponent(n.portal_token)}`;
    const scoreLines = Object.entries(scores)
      .filter(([, v]) => String(v ?? '').trim() !== '')
      .map(([k, v]) => `  + ${k}: ${formatSkillVal(v)}`)
      .join('\n');
    const msg = [
      `[HAPPY DAYS - NHẬN XÉT HỌC TẬP (${n.department || 'Âm nhạc'})]`,
      `Kính gửi ${n.parent_name || 'Quý phụ huynh'},`,
      `Giáo viên ${n.teacher_name || 'trung tâm'} gửi nhận xét ${n.note_type.toLowerCase()} của bé ${n.student_name}:`,
      n.course_name ? `- Khóa học: ${n.course_name}` : '',
      scoreLines ? `- Đánh giá kỹ năng:\n${scoreLines}` : '',
      `- Nhận xét chi tiết: ${n.comment}`,
      `Xem đầy đủ lịch sử học tập tại: ${portalUrl}`,
    ].filter(Boolean).join('\n');
    copyToClipboard(msg, toast, 'Đã sao chép nhận xét gửi phụ huynh');
  };

  return (
    <>
      {canApprove && counts.pending > 0 && (
        <section
          className="card no-print"
          style={{
            marginBottom: 16,
            borderColor: 'var(--warning-fg)',
            background: '#fffbeb',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <strong style={{ color: 'var(--warning-fg)' }}>
              Có {counts.pending} nhận xét từ Giáo viên đang chờ Giáo vụ duyệt trước khi gửi Phụ huynh
            </strong>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
              Nhận xét chỉ hiển thị trên Cổng Phụ Huynh và cho phép Copy gửi phụ huynh sau khi Giáo vụ kiểm tra và duyệt.
            </div>
          </div>
          {statusFilter !== 'pending' && (
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setStatusFilter('pending')}>
              Lọc nhận xét chờ duyệt ({counts.pending})
            </button>
          )}
        </section>
      )}

      {pendingEndReviews.length > 0 && (
        <section className="card no-print" style={{ marginBottom: 16, borderColor: 'var(--warning-fg)' }}>
          <div className="card-header">
            <div>
              <h2 className="card-title">Học viên sắp kết khóa cần nhận xét tổng kết ({pendingEndReviews.length})</h2>
              <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Các học viên còn ≤ 2 buổi hoặc đã hoàn thành khóa nhưng chưa có đánh giá kết khóa</span>
            </div>
          </div>
          <div className="list-stack">
            {pendingEndReviews.map((p) => (
              <div key={p.enrollment_id} className="list-item">
                <div>
                  <DeptBadge department={p.department} /> <strong>{p.student_name}</strong> ({p.student_code}) — {p.course_name}
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                    GV: {p.teacher_name || '—'} • Còn {p.remaining_sessions}/{p.total_sessions} buổi
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() =>
                    setModalData({
                      isNew: true,
                      student_id: p.student_id,
                      enrollment_id: p.enrollment_id,
                      department: p.department,
                      note_type: 'Kết khóa',
                    })
                  }
                >
                  <MessageSquarePlus size={14} /> Viết nhận xét kết khóa
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Sổ Nhận xét &amp; Đánh giá Học viên ({notes.length})</h2>
            <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              {isTeacher
                ? 'Mọi nhận xét giáo viên viết sẽ gửi về Giáo vụ kiểm duyệt trước khi hiển thị cho phụ huynh.'
                : 'Giáo vụ kiểm duyệt nhận xét của Giáo viên trước khi xuất hiện trên Cổng Phụ Huynh.'}
            </span>
          </div>
          <div className="row-actions">
            <PrintPageButton label="In sổ nhận xét" docTitle="Nhan-xet-Hoc-vien-Happy-Days" />
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setModalData({ isNew: true, department: 'Âm nhạc' })}>
              <MessageSquarePlus size={15} /> Viết nhận xét mới
            </button>
          </div>
        </div>

        <div className="tabs no-print" style={{ marginBottom: 12 }}>
          <button type="button" className={`tab-btn ${statusFilter === '' ? 'active' : ''}`} onClick={() => setStatusFilter('')}>
            Tất cả ({counts.total})
          </button>
          <button type="button" className={`tab-btn ${statusFilter === 'pending' ? 'active' : ''}`} onClick={() => setStatusFilter('pending')}>
            Chờ giáo vụ duyệt ({counts.pending})
          </button>
          <button type="button" className={`tab-btn ${statusFilter === 'approved' ? 'active' : ''}`} onClick={() => setStatusFilter('approved')}>
            Đã duyệt gửi PH ({counts.approved})
          </button>
          <button type="button" className={`tab-btn ${statusFilter === 'rejected' ? 'active' : ''}`} onClick={() => setStatusFilter('rejected')}>
            Cần sửa lại ({counts.rejected})
          </button>
        </div>

        <div className="toolbar">
          <input className="input search-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tên học viên, khóa học, giáo viên, nội dung nhận xét..." />
          <select className="select" value={noteType} onChange={(e) => setNoteType(e.target.value)}>
            <option value="">Tất cả loại nhận xét</option>
            <option value="Định kỳ">Nhận xét định kỳ</option>
            <option value="Kết khóa">Đánh giá kết khóa</option>
          </select>
        </div>

        {!notes.length ? (
          <div className="empty-state">Chưa có nhận xét nào trong mục này.</div>
        ) : (
          <div className="list-stack">
            {notes.map((n) => {
              let scores = {};
              try { scores = JSON.parse(n.skill_scores || '{}'); } catch { scores = {}; }
              const apStatus = n.approval_status || 'approved';
              return (
                <article key={n.id} className="list-item" style={{ alignItems: 'flex-start' }}>
                  <div style={{ flex: 1, minWidth: 240 }}>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                      <DeptBadge department={n.department} />
                      <Link href={`/students/${n.student_id}`}><strong>{n.student_name}</strong></Link>
                      <span className="badge badge-neutral">{n.note_type}</span>
                      <span className="badge badge-neutral">{formatDateVN(n.note_date)}</span>
                      <ApprovalStatusBadge status={apStatus} />
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
                      {n.course_name || 'Chung'} • GV đánh giá: <strong>{n.teacher_name || 'Trung tâm'}</strong>
                      {apStatus === 'approved' && n.reviewed_by_name ? ` • Duyệt bởi: ${n.reviewed_by_name}` : ''}
                    </div>
                    {n.review_note && (
                      <div style={{ marginTop: 6, padding: '6px 10px', borderRadius: 8, background: apStatus === 'rejected' ? '#fef2f2' : 'var(--bg-subtle)', color: apStatus === 'rejected' ? 'var(--danger-fg)' : 'var(--text-secondary)', fontSize: 12.5 }}>
                        <strong>Ghi chú Giáo vụ:</strong> {n.review_note}
                      </div>
                    )}
                    {Object.keys(scores).length > 0 && (
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                        {Object.entries(scores)
                          .filter(([, v]) => String(v ?? '').trim() !== '')
                          .map(([k, v]) => (
                            <span key={k} className="badge badge-primary">{k}: {formatSkillVal(v)}</span>
                          ))}
                      </div>
                    )}
                    <p style={{ margin: '8px 0 0', fontSize: 14 }}>{n.comment}</p>
                  </div>
                  <div className="row-actions no-print" style={{ flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    {canApprove && apStatus !== 'approved' && (
                      <button type="button" className="btn btn-sm btn-success" onClick={() => approveNote(n)}>
                        <CheckCircle2 size={14} /> Duyệt gửi PH
                      </button>
                    )}
                    {canApprove && apStatus === 'pending' && (
                      <button type="button" className="btn btn-sm" onClick={() => rejectNote(n)}>
                        <RotateCcw size={14} /> Trả lại sửa
                      </button>
                    )}
                    {!isTeacher && apStatus === 'approved' && (
                      <button type="button" className="btn btn-sm" onClick={() => copyReviewForParent(n, scores)}>
                        <Copy size={14} /> Copy gửi PH
                      </button>
                    )}
                    <button type="button" className="btn btn-sm" onClick={() => setModalData({ ...n, isNew: false })}>
                      {canApprove && apStatus !== 'approved' ? 'Sửa & Duyệt' : isTeacher && apStatus === 'rejected' ? 'Sửa & Gửi lại' : 'Sửa'}
                    </button>
                    {!(isTeacher && apStatus === 'approved') && (
                      <button type="button" className="btn btn-sm btn-danger" onClick={() => deleteNote(n)}>Xóa</button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      <ReviewModal data={modalData} students={students} canApprove={canApprove} isTeacher={isTeacher} onClose={() => setModalData(undefined)} onSaved={load} />
    </>
  );
}

function ReviewModal({ data, students, canApprove, isTeacher, onClose, onSaved }) {
  const { toast } = useApp();
  const open = data !== undefined;
  const isEdit = Boolean(data && !data.isNew);
  const [studentId, setStudentId] = useState('');
  const [enrollmentId, setEnrollmentId] = useState('');
  const [noteType, setNoteType] = useState('Định kỳ');
  const [noteDate, setNoteDate] = useState(todayISO());
  const [scores, setScores] = useState({});
  const [comment, setComment] = useState('');
  const [reviewNote, setReviewNote] = useState('');

  const selectedStudent = students.find((s) => String(s.id) === String(studentId));
  const studentEnrollments = selectedStudent?.enrollments || [];
  const skillKeys = MUSIC_SKILLS;

  useEffect(() => {
    if (!open) return;
    if (isEdit) {
      setStudentId(String(data.student_id));
      setEnrollmentId(data.enrollment_id ? String(data.enrollment_id) : '');
      setNoteType(data.note_type || 'Định kỳ');
      setNoteDate(data.note_date || todayISO());
      setComment(data.comment || '');
      setReviewNote(data.review_note || '');
      try {
        setScores(JSON.parse(data.skill_scores || '{}'));
      } catch {
        setScores({});
      }
    } else {
      const initSt = data?.student_id ? String(data.student_id) : (students[0] ? String(students[0].id) : '');
      setStudentId(initSt);
      const st = students.find((s) => String(s.id) === initSt);
      const initEnr = data?.enrollment_id ? String(data.enrollment_id) : (st?.enrollments?.[0] ? String(st.enrollments[0].id) : '');
      setEnrollmentId(initEnr);
      setNoteType(data?.note_type || 'Định kỳ');
      setNoteDate(todayISO());
      setComment('');
      setReviewNote('');
      const initScores = {};
      MUSIC_SKILLS.forEach((k) => { initScores[k] = ''; });
      setScores(initScores);
    }
  }, [open, isEdit, data, students]);

  const handleStudentChange = (nextId) => {
    setStudentId(nextId);
    const st = students.find((s) => String(s.id) === nextId);
    const firstEnr = st?.enrollments?.[0];
    setEnrollmentId(firstEnr ? String(firstEnr.id) : '');
    const initScores = {};
    MUSIC_SKILLS.forEach((k) => { initScores[k] = ''; });
    setScores(initScores);
  };

  if (!open) return null;

  const saveNote = async (approveImmediately = false) => {
    try {
      const cleanScores = {};
      skillKeys.forEach((k) => {
        const val = String(scores[k] ?? '').trim();
        if (val) cleanScores[k] = val;
      });
      if (isEdit) {
        const body = { note_type: noteType, note_date: noteDate, skill_scores: cleanScores, comment };
        if (canApprove) {
          body.review_note = reviewNote;
          if (approveImmediately) body.action = 'approve';
        }
        await apiJson(`/api/progress-notes/${data.id}`, { method: 'PUT', body });
        toast(
          approveImmediately
            ? 'Đã lưu & duyệt nhận xét gửi Phụ huynh'
            : isTeacher
            ? 'Đã gửi lại nhận xét về Giáo vụ chờ duyệt'
            : 'Đã cập nhật nhận xét',
          'success'
        );
      } else {
        await apiJson('/api/progress-notes', {
          method: 'POST',
          body: {
            student_id: Number(studentId),
            enrollment_id: enrollmentId ? Number(enrollmentId) : null,
            note_type: noteType,
            note_date: noteDate,
            skill_scores: cleanScores,
            comment,
          },
        });
        toast(
          isTeacher
            ? 'Đã gửi nhận xét về Giáo vụ duyệt trước khi qua bên Phụ huynh'
            : 'Đã lưu & duyệt nhận xét học viên',
          'success'
        );
      }
      onClose();
      onSaved();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const submit = (e) => {
    e.preventDefault();
    saveNote(canApprove && isEdit && (data?.approval_status || 'approved') !== 'approved');
  };

  return (
    <ModalDialog open={open} title={isEdit ? `Sửa nhận xét: ${data.student_name}` : 'Viết nhận xét học viên'} onClose={onClose} maxWidth={600}>
      <form onSubmit={submit} className="form-grid">
        {!isEdit && (
          <>
            <div className="field">
              <label>Học viên *</label>
              <select className="select" required value={studentId} onChange={(e) => handleStudentChange(e.target.value)}>
                {students.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.code})</option>)}
              </select>
            </div>
            <div className="field">
              <label>Khóa học</label>
              <select className="select" value={enrollmentId} onChange={(e) => setEnrollmentId(e.target.value)}>
                <option value="">-- Nhận xét chung --</option>
                {studentEnrollments.map((e) => <option key={e.id} value={e.id}>{e.department} | {e.course_name}</option>)}
              </select>
            </div>
          </>
        )}
        <div className="field">
          <label>Loại nhận xét</label>
          <select className="select" value={noteType} onChange={(e) => setNoteType(e.target.value)}>
            <option value="Định kỳ">Nhận xét định kỳ</option>
            <option value="Kết khóa">Đánh giá kết khóa</option>
          </select>
        </div>
        <div className="field">
          <label>Ngày đánh giá</label>
          <input className="input" type="date" value={noteDate} onChange={(e) => setNoteDate(e.target.value)} />
        </div>

        <div className="field field-full">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <DeptBadge department="Âm nhạc" />
            <span style={{ fontSize: 13, fontWeight: 600 }}>Đánh giá từng kỹ năng Âm nhạc (nhập nhận xét ngắn)</span>
          </div>
          {isTeacher && (
            <div style={{ fontSize: 12.5, color: 'var(--warning-fg)', marginTop: 4 }}>
              Lưu ý: Nhận xét sẽ được gửi về Giáo vụ kiểm duyệt trước khi hiển thị cho phụ huynh.
            </div>
          )}
        </div>

        {skillKeys.map((k) => (
          <div key={k} className="field">
            <label>{k}</label>
            <input
              className="input"
              type="text"
              value={scores[k] ?? ''}
              placeholder={SKILL_PLACEHOLDERS[k] || 'Nhập đánh giá...'}
              onChange={(e) => setScores({ ...scores, [k]: e.target.value })}
            />
          </div>
        ))}

        <div className="field field-full">
          <label>Lời nhận xét chi tiết của giáo viên *</label>
          <textarea className="textarea" required value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Nhận xét về tiến bộ, điểm mạnh và phần cần luyện tập thêm..." />
        </div>
        {canApprove && isEdit && (
          <div className="field field-full">
            <label>Ghi chú kiểm duyệt của Giáo vụ (nội bộ)</label>
            <input className="input" value={reviewNote} onChange={(e) => setReviewNote(e.target.value)} placeholder="Ghi chú nếu cần lưu ý hoặc trả lại giáo viên sửa..." />
          </div>
        )}
        <div className="modal-footer field-full">
          <button type="button" className="btn" onClick={onClose}>Hủy</button>
          {canApprove && isEdit && (data?.approval_status || 'approved') !== 'approved' && (
            <button type="button" className="btn" onClick={() => saveNote(false)}>Chỉ lưu nội dung</button>
          )}
          <button type="submit" className="btn btn-primary">
            {isTeacher
              ? 'Gửi Giáo vụ duyệt'
              : isEdit && (data?.approval_status || 'approved') !== 'approved'
              ? 'Lưu & Duyệt gửi PH'
              : isEdit
              ? 'Lưu thay đổi'
              : 'Lưu & Duyệt gửi PH'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}

export default function ReviewsPage() {
  return (
    <AppShell title="Nhận xét Học viên">
      <ReviewsContent />
    </AppShell>
  );
}
