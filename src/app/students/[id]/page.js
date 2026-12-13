'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Award, BookOpen, CalendarClock, Edit3, History, Link2, Plus, RefreshCw, Save, Sparkles, Trash2 } from 'lucide-react';
import { AppShell, apiJson, useApp } from '../../../components/AppShell';
import { AttendanceBadge, DeptBadge, InvoiceBadge, ModalDialog } from '../../../components/UiPrimitives';
import { EditEnrollmentModal, EnrollmentModal, ReceiptModal, copyToClipboard } from '../../../components/CenterModals';
import { PrintPageButton } from '../../../components/PrintButton';
import { formatDateVN, formatMoney, formatStudyDays, todayISO } from '../../../lib/format';

function StudentDetailContent() {
  const { id } = useParams();
  const router = useRouter();
  const { user, toast } = useApp();
  const perms = user.permissions || {};
  const isTeacher = user.role === 'teacher';
  const [data, setData] = useState(null);
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [renewPreset, setRenewPreset] = useState(null);
  const [editEnr, setEditEnr] = useState(null);
  const [currModal, setCurrModal] = useState(null);
  const [noteModal, setNoteModal] = useState(null);
  const [perfModal, setPerfModal] = useState(false);
  const [histModal, setHistModal] = useState(false);
  const [receiptId, setReceiptId] = useState(null);
  const [editingAwards, setEditingAwards] = useState(false);
  const [awardsDraft, setAwardsDraft] = useState('');
  const [savingAwards, setSavingAwards] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiJson(`/api/students/${id}/detail`);
      setData(res);
    } catch (err) {
      toast(err.message, 'error');
    }
  }, [id, toast]);

  useEffect(() => { load(); }, [load]);

  if (!data) {
    return <div className="boot-loader" style={{ minHeight: 260 }}><div className="spinner" /></div>;
  }

  const {
    student,
    enrollments,
    curriculumHistory,
    attendance,
    progressNotes,
    homework,
    invoices,
    studentHistory = [],
  } = data;
  const portalUrl = typeof window !== 'undefined' ? `${window.location.origin}/parent/${encodeURIComponent(student.portal_token)}` : '';

  const togglePerformance = async (hw) => {
    await apiJson('/api/homework', { method: 'PATCH', body: { id: hw.id, completed: !hw.completed } });
    load();
  };

  const deleteStudent = async () => {
    if (!confirm(`Xóa học viên "${student.full_name}" cùng toàn bộ lịch sử khóa học?`)) return;
    try {
      await apiJson(`/api/students/${student.id}`, { method: 'DELETE' });
      toast('Đã xóa hồ sơ học viên', 'success');
      router.push('/students');
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const deleteEnrollment = async (enr) => {
    if (!confirm(`Xóa lượt đăng ký "${enr.course_name}"?`)) return;
    try {
      await apiJson(`/api/enrollments/${enr.id}`, { method: 'DELETE' });
      toast('Đã xóa khóa học', 'success');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const saveCompetitionsCertificates = async () => {
    setSavingAwards(true);
    try {
      await apiJson(`/api/students/${student.id}`, {
        method: 'PUT',
        body: { competitions_certificates: awardsDraft },
      });
      toast('Đã cập nhật Các cuộc thi & Chứng chỉ (đồng bộ cho Phụ huynh & Giáo viên)', 'success');
      setEditingAwards(false);
      load();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSavingAwards(false);
    }
  };

  return (
    <>
      <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <Link href="/students" className="btn btn-sm"><ArrowLeft size={15} /> Quay lại danh sách</Link>
        <div className="row-actions">
          {!isTeacher && <PrintPageButton label="In phiếu học tập" docTitle={`Ho-so-${student.code}`} />}
          {!isTeacher && student.portal_token && (
            <button type="button" className="btn btn-sm" onClick={() => copyToClipboard(portalUrl, toast, 'Đã sao chép link Cổng phụ huynh')}>
              <Link2 size={15} /> Copy link Phụ huynh
            </button>
          )}
          {perms.canManageStudents && (
            <button
              type="button"
              className="btn btn-sm"
              title="Tạo link Cổng phụ huynh mới (vô hiệu hóa link cũ)"
              onClick={async () => {
                if (!confirm('Cấp lại link Cổng Phụ huynh mới? Link cũ sẽ không còn truy cập được.')) return;
                try {
                  await apiJson(`/api/students/${student.id}`, { method: 'PUT', body: { regenerate_token: true } });
                  toast('Đã cấp lại link Cổng Phụ huynh mới', 'success');
                  load();
                } catch (err) { toast(err.message, 'error'); }
              }}
            >
              <RefreshCw size={14} /> Đổi link PH
            </button>
          )}
          {!isTeacher && student.portal_token && (
            <a href={`/parent/${encodeURIComponent(student.portal_token)}`} target="_blank" rel="noopener noreferrer" className="btn btn-sm">
              Mở Cổng Phụ huynh
            </a>
          )}
          {perms.canAddStudentNotes && (
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setHistModal(true)}>
              <Plus size={15} /> Nhập thông tin HV
            </button>
          )}
          {perms.canManageStudents && (
            <>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => { setRenewPreset(null); setEnrollOpen(true); }}>
                <Plus size={15} /> Đăng ký khóa mới
              </button>
              <button type="button" className="btn btn-sm btn-danger" onClick={deleteStudent}>
                <Trash2 size={14} /> Xóa HV
              </button>
            </>
          )}
        </div>
      </div>

      <section className="card" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: isTeacher ? 0 : 10 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 20 }}>{student.full_name}</h2>
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              {student.code} • {student.branch_name || 'Happy Days'}
              {!isTeacher && (
                <> • {student.gender} • Sinh {student.birth_year || formatDateVN(student.dob)}</>
              )}
            </div>
          </div>
          <span className={`badge ${student.status === 'Đang học' ? 'badge-success' : 'badge-warning'}`}>{student.status}</span>
        </div>
        {!isTeacher && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 8, fontSize: 13, padding: 12, borderRadius: 10, background: 'var(--bg-subtle)' }}>
            <div><strong>Phụ huynh:</strong> {student.parent_name || '—'}</div>
            <div><strong>Điện thoại:</strong> {student.parent_phone || '—'}</div>
            <div><strong>Ghi chú:</strong> {student.notes || '—'}</div>
          </div>
        )}
      </section>

      <section className="card" style={{ marginBottom: 16 }}>
        <div className="card-header" style={{ marginBottom: 8 }}>
          <div>
            <h3 className="card-title">
              <Award size={16} style={{ verticalAlign: 'middle', marginRight: 6, color: 'var(--primary)' }} />
              Các cuộc thi &amp; Chứng chỉ
            </h3>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {isTeacher
                ? 'Thông tin do Giáo vụ cập nhật • Hiển thị đồng bộ trên Cổng Phụ huynh'
                : 'Giáo vụ cập nhật tại đây sẽ tự động hiển thị cho Phụ huynh và Giáo viên phụ trách'}
            </span>
          </div>
          {perms.canManageStudents && !editingAwards && (
            <button
              type="button"
              className="btn btn-sm btn-primary no-print"
              onClick={() => {
                setAwardsDraft(student.competitions_certificates || '');
                setEditingAwards(true);
              }}
            >
              <Edit3 size={14} /> {student.competitions_certificates ? 'Cập nhật' : 'Thêm cuộc thi / chứng chỉ'}
            </button>
          )}
        </div>
        {editingAwards ? (
          <div className="form-grid">
            <div className="field field-full">
              <textarea
                className="textarea"
                rows={4}
                value={awardsDraft}
                onChange={(e) => setAwardsDraft(e.target.value)}
                placeholder={'Nhập mỗi cuộc thi hoặc chứng chỉ trên một dòng...\nVD:\n- Giải Nhì Cuộc thi Piano Happy Days 2026\n- Chứng chỉ LCM Grade 2 (Merit)'}
              />
            </div>
            <div className="field field-full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-sm" onClick={() => setEditingAwards(false)} disabled={savingAwards}>
                Hủy
              </button>
              <button type="button" className="btn btn-sm btn-primary" onClick={saveCompetitionsCertificates} disabled={savingAwards}>
                <Save size={14} /> {savingAwards ? 'Đang lưu...' : 'Lưu cập nhật'}
              </button>
            </div>
          </div>
        ) : student.competitions_certificates ? (
          <div
            style={{
              fontSize: 13.5,
              lineHeight: 1.65,
              whiteSpace: 'pre-line',
              padding: '12px 14px',
              borderRadius: 10,
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-color)',
            }}
          >
            {student.competitions_certificates}
          </div>
        ) : (
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
            Chưa có thông tin cuộc thi hoặc chứng chỉ nào được ghi nhận.
          </p>
        )}
      </section>

      <section className="card" style={{ marginBottom: 16 }}>
        <div className="card-header">
          <h3 className="card-title">{isTeacher ? 'Lớp học tôi đang phụ trách' : 'Khóa học đang theo & Đổi ca / Đổi ngày'}</h3>
        </div>
        <div className="list-stack">
          {enrollments.map((e) => (
            <div key={e.id} className="list-item">
              <div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  <DeptBadge department={e.department} />
                  <strong>{e.course_name}</strong>
                  <span className="badge badge-neutral">{e.class_format} • {e.level || 'Cơ bản'}</span>
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
                  GV: <strong>{e.teacher_name || 'Chưa phân'}</strong> • Lịch: {formatStudyDays(e.study_days)} ({e.study_time}) {e.room ? `• ${e.room}` : ''} {!isTeacher && <>• Giáo trình: <strong>{e.curriculum_name || '—'}</strong></>}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  Bắt đầu: {formatDateVN(e.start_date)} → Dự kiến kết thúc: <strong>{formatDateVN(e.expected_end_date)}</strong> • Còn <strong>{e.remaining_sessions}/{e.total_sessions}</strong> buổi (Nghỉ phép: {e.excused_sessions})
                </div>
              </div>
              <div className="row-actions">
                {!isTeacher && <button type="button" className="btn btn-sm" onClick={() => setCurrModal(e)}>Đổi giáo trình</button>}
                <button type="button" className="btn btn-sm btn-primary" onClick={() => setNoteModal(e)}>Nhận xét</button>
                {perms.canManageStudents && (
                  <>
                    <button type="button" className="btn btn-sm" onClick={() => setEditEnr(e)}><CalendarClock size={13} /> Đổi ca / Đổi ngày</button>
                    <button type="button" className="btn btn-sm btn-success" onClick={() => { setRenewPreset(e); setEnrollOpen(true); }}><RefreshCw size={13} /> Gia hạn</button>
                    <button type="button" className="btn btn-sm btn-danger" onClick={() => deleteEnrollment(e)}>Xóa</button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="grid-2" style={{ marginBottom: 16 }}>
        <section className="card">
          <div className="card-header">
            <h3 className="card-title"><Sparkles size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />Lịch sử biểu diễn ({homework.length})</h3>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setPerfModal(true)}><Plus size={14} /> Thêm lần biểu diễn</button>
          </div>
          <div className="list-stack">
            {homework.length ? (
              homework.map((h) => (
                <div key={h.id} className="list-item">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <input type="checkbox" checked={Boolean(h.completed)} onChange={() => togglePerformance(h)} title="Đánh dấu đã hoàn thành biểu diễn" />
                      <strong>{h.title}</strong>
                      <span className={`badge ${h.completed ? 'badge-success' : 'badge-warning'}`}>{h.completed ? 'Đã biểu diễn' : 'Đang chuẩn bị'}</span>
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>{h.instructions}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      Ngày biểu diễn: {formatDateVN(h.assigned_date)} {h.due_date ? `• Sân khấu / Sự kiện: ${h.due_date}` : ''}
                      {h.resource_url && <> • <a href={h.resource_url} target="_blank" rel="noopener noreferrer">Xem video / tư liệu</a></>}
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>Chưa có lịch sử biểu diễn nào được ghi nhận.</p>
            )}
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <h3 className="card-title">Nhận xét của Giáo viên ({progressNotes.length})</h3>
          </div>
          <div className="list-stack">
            {progressNotes.length ? (
              progressNotes.map((n) => {
                let scores = {};
                try { scores = JSON.parse(n.skill_scores || '{}'); } catch { scores = {}; }
                const apStatus = n.approval_status || 'approved';
                return (
                  <div key={n.id} className="list-item" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                    <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 12, color: 'var(--text-muted)' }}>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                        <span><strong>{n.teacher_name || 'GV'}</strong> • {n.note_type}</span>
                        <span className={`badge ${apStatus === 'approved' ? 'badge-success' : apStatus === 'rejected' ? 'badge-danger' : 'badge-warning'}`}>
                          {apStatus === 'approved' ? 'Đã duyệt gửi PH' : apStatus === 'rejected' ? 'Cần sửa lại' : 'Chờ giáo vụ duyệt'}
                        </span>
                      </div>
                      <span>{formatDateVN(n.note_date)}</span>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {Object.entries(scores)
                        .filter(([, v]) => String(v ?? '').trim() !== '')
                        .map(([k, v]) => (
                          <span key={k} className="badge badge-primary">{k}: {typeof v === 'number' ? `${v}/10` : v}</span>
                        ))}
                    </div>
                    <div style={{ fontSize: 13 }}>{n.comment}</div>
                    {n.review_note && (
                      <div style={{ fontSize: 12, color: apStatus === 'rejected' ? 'var(--danger-fg)' : 'var(--text-muted)' }}>
                        Ghi chú Giáo vụ: {n.review_note}
                      </div>
                    )}
                    {!isTeacher && apStatus !== 'approved' && (
                      <div className="no-print" style={{ marginTop: 4 }}>
                        <button
                          type="button"
                          className="btn btn-sm btn-success"
                          onClick={async () => {
                            await apiJson(`/api/progress-notes/${n.id}`, { method: 'PUT', body: { action: 'approve' } });
                            toast('Đã duyệt nhận xét gửi Phụ huynh', 'success');
                            load();
                          }}
                        >
                          Duyệt gửi PH
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            ) : (
              <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>Chưa có nhận xét nào.</p>
            )}
          </div>
        </section>
      </div>

      <div className={isTeacher ? '' : 'grid-2'} style={{ marginBottom: 16 }}>
        {!isTeacher && (
          <section className="card">
            <div className="card-header">
              <h3 className="card-title"><History size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />Lịch sử thông tin, đổi ca &amp; học tập ({studentHistory.length})</h3>
              <button type="button" className="btn btn-sm" onClick={() => setHistModal(true)}><Plus size={13} /> Ghi nhận</button>
            </div>
            <div className="list-stack">
              {studentHistory.length ? (
                studentHistory.map((item) => (
                  <div key={item.id} className="list-item">
                    <div>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                        <span className="badge badge-neutral">{item.change_type}</span>
                        <strong>{item.title}</strong>
                      </div>
                      {item.detail && <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 3 }}>{item.detail}</div>}
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                        {item.changed_by ? `Bởi: ${item.changed_by} • ` : ''}{String(item.created_at || '').slice(0, 16)}
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>Các cập nhật hồ sơ, đổi ca/ngày, giáo trình và ghi chú giáo viên sẽ tự động lưu thành lịch sử tại đây.</p>
              )}
            </div>
          </section>
        )}

        <section className="card">
          <div className="card-header">
            <h3 className="card-title">Lịch sử Điểm danh {!isTeacher && '& Đổi giáo trình'}</h3>
          </div>
          <div className="list-stack">
            {!isTeacher && curriculumHistory.map((h) => (
              <div key={h.id} className="list-item">
                <div><BookOpen size={14} style={{ marginRight: 6 }} /><strong>{h.curriculum_name}</strong> ({h.level})<div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{h.note}</div></div>
                <span className="badge badge-neutral">{formatDateVN(h.changed_date)}</span>
              </div>
            ))}
            {attendance.slice(0, 12).map((a) => (
              <div key={a.id} className="list-item">
                <div>
                  <strong>{formatDateVN(a.session_date)}</strong> — {a.subject}
                  {!isTeacher && a.status === 'excused' && (
                    <div style={{ fontSize: 11.5, color: 'var(--warning-fg)' }}>
                      {a.makeup_mode === 'center_scheduled' ? 'TT xếp lịch bù' : 'Bù trong khóa'}
                      {a.makeup_date ? ` • Ngày bù: ${formatDateVN(a.makeup_date)}` : ''}
                      {a.makeup_deadline ? ` • Hạn bù: ${formatDateVN(a.makeup_deadline)}` : ''}
                    </div>
                  )}
                  {a.note && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{a.note}</div>}
                </div>
                <AttendanceBadge status={a.status} />
              </div>
            ))}
          </div>
        </section>
      </div>

      {!isTeacher && (
        <section className="card">
          <div className="card-header">
            <h3 className="card-title">Học phí &amp; Hóa đơn (kèm thời gian khóa)</h3>
          </div>
          <div className="list-stack">
            {invoices.map((inv) => (
              <div key={inv.id} className="list-item">
                <div>
                  <strong>{inv.invoice_no}</strong> — {inv.title}
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {(inv.course_start_date || inv.course_end_date) && <>Khóa: <strong>{formatDateVN(inv.course_start_date)} → {formatDateVN(inv.course_end_date)}</strong> • </>}
                    Tổng: {formatMoney(inv.total_amount)} • Đã thu: {formatMoney(inv.paid_amount)} • Nợ: <strong>{formatMoney(inv.balance)}</strong>
                  </div>
                </div>
                <div className="row-actions" style={{ alignItems: 'center' }}>
                  <InvoiceBadge status={inv.status} />
                  <button type="button" className="btn btn-sm" onClick={() => setReceiptId(inv.id)}>Biên lai</button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <EnrollmentModal open={enrollOpen} studentId={student.id} studentName={student.full_name} presetEnrollment={renewPreset} onClose={() => { setEnrollOpen(false); setRenewPreset(null); }} onSaved={load} />
      <EditEnrollmentModal enrollment={editEnr} onClose={() => setEditEnr(null)} onSaved={load} />
      <CurriculumChangeModal enrollment={currModal} studentId={student.id} onClose={() => setCurrModal(null)} onSaved={load} />
      <ProgressNoteModal enrollment={noteModal} student={student} onClose={() => setNoteModal(null)} onSaved={load} />
      <PerformanceModal open={perfModal} enrollments={enrollments} studentId={student.id} onClose={() => setPerfModal(false)} onSaved={load} />
      <StudentHistoryModal open={histModal} enrollments={enrollments} studentId={student.id} onClose={() => setHistModal(false)} onSaved={load} />
      <ReceiptModal invoiceId={receiptId} onClose={() => setReceiptId(null)} />
    </>
  );
}

function StudentHistoryModal({ open, enrollments, studentId, onClose, onSaved }) {
  const { toast } = useApp();
  const [enrId, setEnrId] = useState('');
  const [changeType, setChangeType] = useState('GV nhập thông tin');
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [appendToNotes, setAppendToNotes] = useState(true);

  useEffect(() => {
    if (enrollments?.length && !enrId) setEnrId(String(enrollments[0].id));
  }, [enrollments, enrId]);

  const submit = async (e) => {
    e.preventDefault();
    try {
      await apiJson(`/api/students/${studentId}/history`, {
        method: 'POST',
        body: {
          enrollment_id: enrId || null,
          change_type: changeType,
          title,
          detail,
          append_to_notes: appendToNotes,
        },
      });
      toast('Đã lưu vào lịch sử thông tin học viên', 'success');
      setTitle('');
      setDetail('');
      onClose();
      onSaved();
    } catch (err) { toast(err.message, 'error'); }
  };

  return (
    <ModalDialog open={open} title="Nhập thông tin / Lưu lịch sử học viên" onClose={onClose} maxWidth={540}>
      <form onSubmit={submit} className="form-grid">
        <div className="field">
          <label>Phân loại ghi nhận</label>
          <select className="select" value={changeType} onChange={(e) => setChangeType(e.target.value)}>
            <option value="GV nhập thông tin">Giáo viên nhập thông tin</option>
            <option value="Tiến độ học tập">Tiến độ / Mục tiêu mới</option>
            <option value="Trao đổi phụ huynh">Trao đổi với phụ huynh</option>
            <option value="Hồ sơ">Cập nhật hồ sơ khác</option>
          </select>
        </div>
        <div className="field">
          <label>Khóa học liên quan</label>
          <select className="select" value={enrId} onChange={(e) => setEnrId(e.target.value)}>
            <option value="">-- Chung --</option>
            {(enrollments || []).map((e) => <option key={e.id} value={e.id}>{e.course_name}</option>)}
          </select>
        </div>
        <div className="field field-full">
          <label>Tiêu đề thông tin *</label>
          <input className="input" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="VD: Bé chuyển sang tiết tấu mới / Lưu ý tay trái" />
        </div>
        <div className="field field-full">
          <label>Nội dung chi tiết</label>
          <textarea className="textarea" value={detail} onChange={(e) => setDetail(e.target.value)} placeholder="Nhập thông tin chi tiết để lưu lịch sử cho giáo vụ & giáo viên khác theo dõi..." />
        </div>
        <div className="field field-full">
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input type="checkbox" checked={appendToNotes} onChange={(e) => setAppendToNotes(e.target.checked)} />
            Đồng thời bổ sung vào Ghi chú tổng trên hồ sơ học viên
          </label>
        </div>
        <div className="modal-footer field-full">
          <button type="button" className="btn" onClick={onClose}>Hủy</button>
          <button type="submit" className="btn btn-primary">Lưu lịch sử</button>
        </div>
      </form>
    </ModalDialog>
  );
}

function CurriculumChangeModal({ enrollment, studentId, onClose, onSaved }) {
  const { toast } = useApp();
  const [name, setName] = useState('');
  const [level, setLevel] = useState('');
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState('');

  if (!enrollment) return null;
  const submit = async (e) => {
    e.preventDefault();
    try {
      await apiJson(`/api/students/${studentId}/curriculum-change`, {
        method: 'POST',
        body: { enrollment_id: enrollment.id, curriculum_name: name, level, changed_date: date, note },
      });
      toast('Đã cập nhật giáo trình', 'success');
      onClose();
      onSaved();
    } catch (err) { toast(err.message, 'error'); }
  };

  return (
    <ModalDialog open={Boolean(enrollment)} title="Cập nhật / Đổi giáo trình" onClose={onClose} maxWidth={520}>
      <form onSubmit={submit} className="form-grid">
        <div className="field field-full"><label>Tên giáo trình mới *</label><input className="input" required value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="field"><label>Trình độ mới</label><input className="input" value={level} onChange={(e) => setLevel(e.target.value)} /></div>
        <div className="field"><label>Ngày đổi</label><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <div className="field field-full"><label>Ghi chú</label><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></div>
        <div className="modal-footer field-full"><button type="submit" className="btn btn-primary">Lưu lịch sử</button></div>
      </form>
    </ModalDialog>
  );
}

function ProgressNoteModal({ enrollment, student, onClose, onSaved }) {
  const { user, toast } = useApp();
  const isTeacher = user.role === 'teacher';
  const keys = ['Nhịp điệu', 'Kỹ thuật ngón / Hơi', 'Nhạc lý / Đọc sheet', 'Biểu cảm'];
  const [noteType, setNoteType] = useState('Định kỳ');
  const [noteDate, setNoteDate] = useState(todayISO());
  const [scores, setScores] = useState({});
  const [comment, setComment] = useState('');

  useEffect(() => {
    const init = {};
    keys.forEach((k) => { init[k] = ''; });
    setScores(init);
  }, [enrollment]);

  if (!enrollment) return null;
  const submit = async (e) => {
    e.preventDefault();
    try {
      const cleanScores = {};
      keys.forEach((k) => {
        const val = String(scores[k] ?? '').trim();
        if (val) cleanScores[k] = val;
      });
      await apiJson('/api/progress-notes', {
        method: 'POST',
        body: { student_id: student.id, enrollment_id: enrollment.id, note_type: noteType, note_date: noteDate, skill_scores: cleanScores, comment },
      });
      toast(
        isTeacher
          ? 'Đã gửi nhận xét về Giáo vụ duyệt trước khi qua bên Phụ huynh'
          : 'Đã lưu & duyệt nhận xét học viên',
        'success'
      );
      onClose();
      onSaved();
    } catch (err) { toast(err.message, 'error'); }
  };

  return (
    <ModalDialog open={Boolean(enrollment)} title={`Nhận xét — ${student.full_name}`} onClose={onClose} maxWidth={560}>
      <form onSubmit={submit} className="form-grid">
        {isTeacher && (
          <div className="field field-full" style={{ fontSize: 12.5, color: 'var(--warning-fg)' }}>
            Nhận xét của giáo viên sẽ gửi về Giáo vụ kiểm duyệt trước khi hiển thị cho phụ huynh.
          </div>
        )}
        <div className="field"><label>Loại</label><select className="select" value={noteType} onChange={(e) => setNoteType(e.target.value)}><option value="Định kỳ">Định kỳ</option><option value="Kết khóa">Kết khóa</option></select></div>
        <div className="field"><label>Ngày</label><input className="input" type="date" value={noteDate} onChange={(e) => setNoteDate(e.target.value)} /></div>
        {keys.map((k) => (
          <div key={k} className="field">
            <label>{k}</label>
            <input
              className="input"
              type="text"
              value={scores[k] ?? ''}
              placeholder="VD: Tốt, vững nhịp..."
              onChange={(e) => setScores({ ...scores, [k]: e.target.value })}
            />
          </div>
        ))}
        <div className="field field-full"><label>Lời nhận xét *</label><textarea className="textarea" required value={comment} onChange={(e) => setComment(e.target.value)} /></div>
        <div className="modal-footer field-full">
          <button type="submit" className="btn btn-primary">{isTeacher ? 'Gửi Giáo vụ duyệt' : 'Lưu & Duyệt gửi PH'}</button>
        </div>
      </form>
    </ModalDialog>
  );
}

function PerformanceModal({ open, enrollments, studentId, onClose, onSaved }) {
  const { toast } = useApp();
  const [enrId, setEnrId] = useState('');
  const [title, setTitle] = useState('');
  const [assignedDate, setAssignedDate] = useState(todayISO());
  const [stageName, setStageName] = useState('');
  const [instructions, setInstructions] = useState('');
  const [url, setUrl] = useState('');

  useEffect(() => {
    if (enrollments?.length && !enrId) setEnrId(String(enrollments[0].id));
  }, [enrollments, enrId]);

  const submit = async (e) => {
    e.preventDefault();
    try {
      await apiJson('/api/homework', {
        method: 'POST',
        body: {
          student_id: studentId,
          enrollment_id: enrId || null,
          title,
          assigned_date: assignedDate,
          due_date: stageName,
          instructions,
          resource_url: url,
          completed: true,
        },
      });
      toast('Đã ghi nhận lịch sử biểu diễn', 'success');
      setTitle('');
      setStageName('');
      setInstructions('');
      setUrl('');
      onClose();
      onSaved();
    } catch (err) { toast(err.message, 'error'); }
  };

  return (
    <ModalDialog open={open} title="Thêm Lịch sử Biểu diễn" onClose={onClose} maxWidth={540}>
      <form onSubmit={submit} className="form-grid">
        <div className="field field-full">
          <label>Khóa học</label>
          <select className="select" value={enrId} onChange={(e) => setEnrId(e.target.value)}>
            {(enrollments || []).map((e) => <option key={e.id} value={e.id}>{e.course_name}</option>)}
          </select>
        </div>
        <div className="field field-full"><label>Tiết mục / Tác phẩm / Chủ đề biểu diễn *</label><input className="input" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="VD: Độc tấu Piano Minuet in G / Thuyết trình Starters" /></div>
        <div className="field"><label>Ngày biểu diễn</label><input className="input" type="date" value={assignedDate} onChange={(e) => setAssignedDate(e.target.value)} /></div>
        <div className="field"><label>Sân khấu / Chương trình</label><input className="input" value={stageName} onChange={(e) => setStageName(e.target.value)} placeholder="VD: Đêm nhạc Giáng Sinh Happy Days" /></div>
        <div className="field field-full"><label>Nhận xét &amp; Đánh giá biểu diễn *</label><textarea className="textarea" required value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="VD: Con tự tin làm chủ sân khấu, đúng nhịp..." /></div>
        <div className="field field-full"><label>Link Video / Ảnh biểu diễn</label><input className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." /></div>
        <div className="modal-footer field-full"><button type="submit" className="btn btn-primary">Lưu lịch sử biểu diễn</button></div>
      </form>
    </ModalDialog>
  );
}

export default function StudentDetailPage() {
  return (
    <AppShell title="Chi tiết Hồ sơ Học viên">
      <StudentDetailContent />
    </AppShell>
  );
}
