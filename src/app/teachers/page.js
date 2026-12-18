'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Camera, Download, Link2, MapPin, Plus, Printer, Trash2, Users, Wallet } from 'lucide-react';
import { AppShell, apiJson, useApp } from '../../components/AppShell';
import { ExcelModuleActions } from '../../components/ExcelModuleActions';
import { DeptBadge, ModalDialog } from '../../components/UiPrimitives';
import { copyToClipboard } from '../../components/CenterModals';
import { formatDateVN, formatMoney, formatStudyDays, todayISO } from '../../lib/format';
import { googleMapsUrl, requestBrowserGps } from '../../lib/client-geo';
import { printElement } from '../../lib/print';

function TeachersContent() {
  const { user, meta, refreshMeta, toast } = useApp();
  const perms = user.permissions || {};
  const isTeacher = user.role === 'teacher';
  const canViewPayroll = user.role === 'admin' || perms.canManageTeachers || perms.canViewFinanceProfit;
  const canExportPayroll = user.role === 'admin' || perms.canManageTeachers;
  const [month, setMonth] = useState(todayISO().slice(0, 7));
  const [teachers, setTeachers] = useState([]);
  const [checkins, setCheckins] = useState([]);
  const [payOnAbsentTh1, setPayOnAbsentTh1] = useState(false);
  const [togglingTh1, setTogglingTh1] = useState(false);
  const [qrBranchId, setQrBranchId] = useState(meta?.branches?.[0]?.id || 1);
  const [qrData, setQrData] = useState(null);
  const [teacherModal, setTeacherModal] = useState(undefined);
  const [checkinModal, setCheckinModal] = useState(null);
  const [rosterTeacher, setRosterTeacher] = useState(null);
  const [payrollTeacherId, setPayrollTeacherId] = useState(null);
  const qrPosterRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const res = await apiJson(`/api/teachers?month=${month}`);
      setTeachers(res.teachers);
      setCheckins(res.checkins);
      setPayOnAbsentTh1(Boolean(res.payTeacherOnAbsentTh1));
    } catch (err) { toast(err.message, 'error'); }
  }, [month, toast]);

  const togglePayOnAbsentTh1 = async () => {
    setTogglingTh1(true);
    const nextVal = !payOnAbsentTh1;
    try {
      await apiJson('/api/settings', {
        method: 'PUT',
        body: { pay_teacher_on_absent_th1: nextVal ? '1' : '0' },
      });
      setPayOnAbsentTh1(nextVal);
      await refreshMeta();
      await load();
      toast(
        nextVal
          ? 'Đã BẬT: Vẫn tính 1 ca công cho GV khi HV vắng đột xuất (TH1)'
          : 'Đã TẮT: Không tự tính công cho GV khi HV vắng đột xuất (TH1)',
        'success'
      );
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setTogglingTh1(false);
    }
  };

  const loadQr = useCallback(async (bId) => {
    if (isTeacher) return;
    try {
      const res = await apiJson(`/api/qr-checkin/code?branch_id=${bId}`);
      setQrData(res);
    } catch {
      // ignore
    }
  }, [isTeacher]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadQr(qrBranchId); }, [qrBranchId, loadQr]);

  return (
    <>
      <div className={isTeacher ? '' : 'grid-2'} style={{ marginBottom: 18 }}>
        {isTeacher && (
          <section className="card" style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', borderColor: 'var(--primary)' }}>
            <div>
              <h2 className="card-title" style={{ marginBottom: 4 }}>Chấm công Giáo viên bằng Camera QR</h2>
              <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                Khi đến lớp hoặc tan ca, bấm nút bên cạnh để mở Camera điện thoại và quét mã QR tại cơ sở Happy Days.
              </span>
            </div>
            <Link href="/checkin" className="btn btn-primary">
              <Camera size={16} /> Mở Camera Quét mã QR
            </Link>
          </section>
        )}
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">{isTeacher ? `Hồ sơ & Chấm công tháng ${month.slice(5, 7)}/${month.slice(0, 4)}` : canViewPayroll ? `Đội ngũ Giáo viên & Lương tháng ${month.slice(5, 7)}/${month.slice(0, 4)}` : `Đội ngũ Giáo viên & Chấm công tháng ${month.slice(5, 7)}/${month.slice(0, 4)}`}</h2>
              <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                {canViewPayroll ? 'Hồ sơ, số buổi dạy từng học viên, thưởng/trừ (+-)' : 'Hồ sơ giáo viên, lớp phụ trách & lịch sử chấm công QR'}
              </span>
            </div>
            <div className="row-actions" style={{ alignItems: 'center' }}>
              <input type="month" className="input" style={{ width: 'auto' }} value={month} onChange={(e) => setMonth(e.target.value)} />
              {canExportPayroll && (
                <a className="btn btn-sm" href={`/api/export/payroll?month=${month}`}>
                  <Download size={14} /> Xuất Excel Lương tất cả GV
                </a>
              )}
              {perms.canManageTeachers && (
                <>
                  <ExcelModuleActions
                    moduleKey="teachers"
                    onImported={async () => {
                      await refreshMeta();
                      await load();
                    }}
                  />
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => setTeacherModal(null)}>
                    <Plus size={15} /> Thêm GV
                  </button>
                </>
              )}
            </div>
          </div>

          {user.role === 'admin' && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                flexWrap: 'wrap',
                padding: '10px 12px',
                marginBottom: 14,
                borderRadius: 10,
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-color)',
              }}
            >
              <div style={{ fontSize: 13 }}>
                <strong>Quy tắc tính công khi HV vắng đột xuất không báo trước (TH1):</strong>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  Công tắc linh động toàn trung tâm (vẫn có thể bật/tắt riêng từng buổi khi điểm danh ở mục Lịch học).
                </div>
              </div>
              <button
                type="button"
                className={`btn btn-sm ${payOnAbsentTh1 ? 'btn-success' : ''}`}
                disabled={togglingTh1}
                onClick={togglePayOnAbsentTh1}
              >
                {payOnAbsentTh1 ? 'Đang BẬT: Vẫn tính 1 ca công GV' : 'Đang TẮT: Không tính công buổi TH1'}
              </button>
            </div>
          )}

          <div className="list-stack">
            {teachers.map((t) => (
              <div key={t.id} className="list-item">
                <div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <DeptBadge department={t.department} />
                    <strong>{t.short_name}</strong> ({t.full_name})
                    <span className="badge badge-neutral">{t.active_students} HV</span>
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
                    Bộ môn: {t.subjects || '—'} • SĐT: {t.phone || '—'} • Lịch: {t.work_days || '—'}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                    Ca dạy: <strong>{t.sessions_month || 0} ca</strong>
                    {(t.sessions_month || 0) > 0 && ` (1-1: ${t.shifts_1on1 || 0} • 2HV: ${t.shifts_2hv || 0} • Nhóm: ${t.shifts_group || 0})`}
                    {' '}• QR: {t.checkin_days || 0} ngày
                    {canViewPayroll && !t.payroll_hidden && (
                      <>
                        {t.pay_type !== 'base_salary' && (
                          <div style={{ marginTop: 2 }}>
                            Đơn giá ca — 1-1: <strong>{formatMoney(t.rate_1on1 ?? t.rate_amount)}</strong> • 2HV: <strong>{formatMoney(t.rate_2hv ?? t.rate_amount)}</strong> • Nhóm: <strong>{formatMoney(t.rate_group ?? t.rate_amount)}</strong>
                          </div>
                        )}
                        <div style={{ marginTop: 2 }}>
                          Cơ bản: <strong>{formatMoney(t.base_pay)}</strong>
                          {t.bonus_total > 0 && <> • <span style={{ color: 'var(--success-fg)' }}>+{formatMoney(t.bonus_total)}</span></>}
                          {t.deduction_total > 0 && <> • <span style={{ color: 'var(--danger-fg)' }}>-{formatMoney(t.deduction_total)}</span></>}
                          {' '}• Thực lĩnh: <strong style={{ color: 'var(--primary)' }}>{formatMoney(t.estimated_pay)}</strong>
                        </div>
                      </>
                    )}
                  </div>
                </div>
                <div className="row-actions">
                  <button type="button" className="btn btn-sm" onClick={() => setRosterTeacher(t)}><Users size={13} /> HV ({t.active_students})</button>
                  {canViewPayroll && !t.payroll_hidden && (
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => setPayrollTeacherId(t.id)}><Wallet size={13} /> Bảng lương (+-)</button>
                  )}
                  {!isTeacher && <button type="button" className="btn btn-sm" onClick={() => setCheckinModal(t)}>Chấm công</button>}
                  {canExportPayroll && (
                    <a className="btn btn-sm" href={`/api/export/payroll?month=${month}&teacher_id=${t.id}`} title="Xuất Excel riêng giáo viên này">
                      <Download size={13} />
                    </a>
                  )}
                  {perms.canManageTeachers && <button type="button" className="btn btn-sm" onClick={() => setTeacherModal(t)}>Sửa</button>}
                </div>
              </div>
            ))}
          </div>
        </section>

        {!isTeacher && (
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">QR Check-in Giáo viên tại Cơ sở</h2>
                <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>In bảng mã QR để giáo viên quét bằng camera điện thoại</span>
              </div>
              <select className="select" style={{ width: 'auto' }} value={qrBranchId} onChange={(e) => setQrBranchId(Number(e.target.value))}>
                {(meta?.branches || []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>

            {qrData && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 10, padding: 10 }}>
                <div ref={qrPosterRef} className="qr-poster" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <img src="/images/logo-emblem.jpg" alt="Happy Days Music Center" style={{ width: 42, height: 42, borderRadius: '50%', objectFit: 'cover' }} />
                    <img src="/images/logo-wordmark.jpg" alt="Happy Days Education" style={{ height: 36, width: 'auto', objectFit: 'contain' }} />
                  </div>
                  <div style={{ fontWeight: 800, fontSize: 16, color: '#1e3a8a' }}>{qrData.branch.name}</div>
                  <div style={{ fontSize: 12, fontWeight: 600 }}>QUÉT MÃ QR CHẤM CÔNG GIÁO VIÊN (KÈM GPS)</div>
                  <div style={{ padding: 10, background: '#fff', border: '1px solid var(--border-color)', borderRadius: 12 }} dangerouslySetInnerHTML={{ __html: qrData.svg }} />
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Mã cơ sở: <strong>{qrData.branch.qr_secret}</strong></div>
                </div>
                <div className="row-actions" style={{ justifyContent: 'center' }}>
                  <button type="button" className="btn btn-sm" onClick={() => printElement(qrPosterRef.current, `Ma-QR-${qrData.branch.qr_secret}`)}>
                    <Printer size={14} /> In bảng mã QR
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => copyToClipboard(qrData.checkinUrl, toast, 'Đã sao chép link QR Check-in')}><Link2 size={14} /> Copy link</button>
                  <Link className="btn btn-sm btn-primary" href="/checkin">Mở Camera Check-in</Link>
                </div>
              </div>
            )}
          </section>
        )}
      </div>

      <section className="card">
        <div className="card-header"><h2 className="card-title">Lịch sử chấm công &amp; Định vị GPS tháng {month.slice(5, 7)}/{month.slice(0, 4)}</h2></div>
        <div className="table-wrap">
          <table className="data-table responsive-table">
            <thead><tr><th>Ngày</th><th>Giáo viên</th><th>Cơ sở</th><th>Giờ vào → ra</th><th>Lịch ca / Đối chiếu</th><th>Vị trí GPS</th><th>Ghi chú</th>{perms.canManageTeachers && <th>Thao tác</th>}</tr></thead>
            <tbody>
              {checkins.map((c) => {
                const locCls =
                  c.location_status === 'Hợp lệ'
                    ? 'badge-success'
                    : c.location_status === 'Ngoài phạm vi'
                    ? 'badge-danger'
                    : 'badge-neutral';
                const shiftCls =
                  c.shift_status_level === 'danger'
                    ? 'badge-danger'
                    : c.shift_status_level === 'warning'
                    ? 'badge-warning'
                    : c.shift_status_level === 'primary'
                    ? 'badge-primary'
                    : c.shift_status_level === 'success'
                    ? 'badge-success'
                    : 'badge-neutral';
                return (
                  <tr key={c.id}>
                    <td data-label="Ngày">{formatDateVN(c.checkin_date)}</td>
                    <td data-label="Giáo viên"><strong>{c.teacher_name}</strong></td>
                    <td data-label="Cơ sở">{c.branch_name || '—'}</td>
                    <td data-label="Giờ">{c.checkin_time} → {c.checkout_time || 'Chưa check-out'}</td>
                    <td data-label="Đối chiếu ca">
                      <div>
                        <span className={`badge ${shiftCls}`}>{c.shift_status || 'Đã ghi nhận'}</span>
                      </div>
                      {c.scheduled_shifts_count > 0 && (
                        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                          Lịch: {c.scheduled_shifts_count} ca ({c.scheduled_window})
                        </div>
                      )}
                    </td>
                    <td data-label="Vị trí GPS">
                      <span className={`badge ${locCls}`}>{c.location_status || 'Không có GPS'}</span>
                      {c.distance_m != null && <span style={{ fontSize: 12, marginLeft: 6 }}>({c.distance_m}m)</span>}
                      {c.latitude != null && c.longitude != null && (
                        <div>
                          <a href={googleMapsUrl(c.latitude, c.longitude)} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                            <MapPin size={12} /> Xem bản đồ
                          </a>
                        </div>
                      )}
                    </td>
                    <td data-label="Ghi chú">{c.note || '—'}</td>
                    {perms.canManageTeachers && (
                      <td data-label="Thao tác">
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          onClick={async () => {
                            if (!confirm('Xóa lượt chấm công này?')) return;
                            await apiJson(`/api/teachers/checkins/${c.id}`, { method: 'DELETE' });
                            toast('Đã xóa lượt chấm công', 'success');
                            load();
                          }}
                        >
                          Xóa
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <TeacherFormModal
        teacher={teacherModal}
        onClose={() => setTeacherModal(undefined)}
        onSaved={async () => { await refreshMeta(); load(); }}
      />
      <QuickCheckinModal teacher={checkinModal} onClose={() => setCheckinModal(null)} onSaved={load} />
      <TeacherStudentsModal teacher={rosterTeacher} isTeacher={isTeacher} onClose={() => setRosterTeacher(null)} />
      <TeacherPayrollModal
        teacher={teachers.find((t) => t.id === payrollTeacherId) || null}
        month={month}
        canManage={user.role === 'admin'}
        canExport={Boolean(perms.canExport)}
        onClose={() => setPayrollTeacherId(null)}
        onChanged={load}
      />
    </>
  );
}

function TeacherFormModal({ teacher, onClose, onSaved }) {
  const { meta, toast } = useApp();
  const open = teacher !== undefined;
  const isEdit = Boolean(teacher);
  const [form, setForm] = useState({ full_name: '', short_name: '', department: 'Âm nhạc', subjects: '', phone: '', email: '', work_days: '', branch_id: 1, pay_type: 'per_session', rate_amount: 80000, rate_2hv: 100000, rate_group: 120000, work_history: '' });

  useEffect(() => {
    if (teacher) {
      setForm({
        ...teacher,
        rate_2hv: teacher.rate_2hv ?? (Number(teacher.rate_amount || 80000) + 20000),
        rate_group: teacher.rate_group ?? (Number(teacher.rate_amount || 80000) + 40000),
      });
    } else {
      setForm({ full_name: '', short_name: '', department: 'Âm nhạc', subjects: '', phone: '', email: '', work_days: '', branch_id: 1, pay_type: 'per_session', rate_amount: 80000, rate_2hv: 100000, rate_group: 120000, work_history: '' });
    }
  }, [teacher]);

  if (!open) return null;

  const submit = async (e) => {
    e.preventDefault();
    try {
      if (isEdit) {
        await apiJson(`/api/teachers/${teacher.id}`, { method: 'PUT', body: form });
        toast('Đã cập nhật giáo viên', 'success');
      } else {
        await apiJson('/api/teachers', { method: 'POST', body: form });
        toast('Đã thêm giáo viên mới', 'success');
      }
      onClose();
      onSaved();
    } catch (err) { toast(err.message, 'error'); }
  };

  return (
    <ModalDialog open={open} title={isEdit ? `Cập nhật GV: ${teacher.short_name}` : 'Thêm giáo viên mới'} onClose={onClose}>
      <form onSubmit={submit} className="form-grid">
        <div className="field"><label>Họ và tên *</label><input className="input" required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></div>
        <div className="field"><label>Tên gọi *</label><input className="input" required value={form.short_name} onChange={(e) => setForm({ ...form, short_name: e.target.value })} /></div>
        <div className="field"><label>Bộ môn chính</label><input className="input" disabled value="Âm nhạc" /></div>
        <div className="field"><label>Chuyên môn</label><input className="input" value={form.subjects} onChange={(e) => setForm({ ...form, subjects: e.target.value })} /></div>
        <div className="field"><label>SĐT</label><input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
        <div className="field"><label>Email</label><input className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
        <div className="field"><label>Ngày làm việc</label><input className="input" value={form.work_days} onChange={(e) => setForm({ ...form, work_days: e.target.value })} /></div>
        <div className="field"><label>Cơ sở</label><select className="select" value={form.branch_id || 1} onChange={(e) => setForm({ ...form, branch_id: Number(e.target.value) })}>{(meta?.branches || []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
        <div className="field"><label>Hình thức lương</label><select className="select" value={form.pay_type} onChange={(e) => setForm({ ...form, pay_type: e.target.value })}><option value="per_session">Theo ca dạy (1-1 / 2HV / Nhóm)</option><option value="base_salary">Lương tháng cố định</option></select></div>
        <div className="field">
          <label>{form.pay_type === 'base_salary' ? 'Lương tháng (đ)' : 'Đơn giá ca Cá nhân 1-1 (đ/ca)'}</label>
          <input className="input" type="number" step="5000" value={form.rate_amount} onChange={(e) => setForm({ ...form, rate_amount: Number(e.target.value) })} />
        </div>
        {form.pay_type !== 'base_salary' && (
          <>
            <div className="field">
              <label>Đơn giá ca lớp 2HV (đ/ca)</label>
              <input className="input" type="number" step="5000" value={form.rate_2hv} onChange={(e) => setForm({ ...form, rate_2hv: Number(e.target.value) })} />
            </div>
            <div className="field">
              <label>Đơn giá ca lớp Nhóm (đ/ca)</label>
              <input className="input" type="number" step="5000" value={form.rate_group} onChange={(e) => setForm({ ...form, rate_group: Number(e.target.value) })} />
            </div>
          </>
        )}
        <div className="field field-full"><label>Lịch sử làm việc</label><input className="input" value={form.work_history} onChange={(e) => setForm({ ...form, work_history: e.target.value })} /></div>
        <div className="modal-footer field-full">
          <button type="button" className="btn" onClick={onClose}>Hủy</button>
          <button type="submit" className="btn btn-primary">{isEdit ? 'Lưu thay đổi' : 'Thêm giáo viên'}</button>
        </div>
      </form>
    </ModalDialog>
  );
}

function QuickCheckinModal({ teacher, onClose, onSaved }) {
  const { meta, toast } = useApp();
  const [qrSecret, setQrSecret] = useState(meta?.branches?.[0]?.qr_secret || 'QR-HAPPYDAY');
  const [action, setAction] = useState('checkin');
  const [sessions, setSessions] = useState(2);
  const [note, setNote] = useState('');
  const [gps, setGps] = useState(null);
  const [gpsStatus, setGpsStatus] = useState('');

  useEffect(() => {
    if (!teacher) return;
    setGpsStatus('Đang lấy GPS...');
    requestBrowserGps()
      .then((c) => {
        setGps(c);
        setGpsStatus(`Đã định vị: ${c.latitude}, ${c.longitude} (±${c.accuracy_m}m)`);
      })
      .catch((err) => setGpsStatus(err.message));
  }, [teacher]);

  if (!teacher) return null;
  const submit = async (e) => {
    e.preventDefault();
    try {
      const res = await apiJson('/api/public/qr-checkin', {
        method: 'POST',
        body: {
          teacher_id: teacher.id,
          qr_secret: qrSecret,
          action,
          sessions_taught: sessions,
          note,
          latitude: gps?.latitude ?? null,
          longitude: gps?.longitude ?? null,
          accuracy_m: gps?.accuracy_m ?? null,
        },
      });
      toast(`Đã chấm công cho ${teacher.short_name} (${res.location_status})`, 'success');
      onClose();
      onSaved();
    } catch (err) { toast(err.message, 'error'); }
  };

  return (
    <ModalDialog open={Boolean(teacher)} title={`Chấm công + GPS: ${teacher.short_name}`} onClose={onClose} maxWidth={480}>
      <form onSubmit={submit} className="form-grid">
        <div className="field field-full">
          <div style={{ padding: '8px 10px', borderRadius: 8, background: 'var(--bg-subtle)', fontSize: 12 }}>
            <MapPin size={13} style={{ marginRight: 4 }} /> {gpsStatus}
          </div>
        </div>
        <div className="field"><label>Cơ sở</label><select className="select" value={qrSecret} onChange={(e) => setQrSecret(e.target.value)}>{(meta?.branches || []).map((b) => <option key={b.id} value={b.qr_secret}>{b.name}</option>)}</select></div>
        <div className="field"><label>Thao tác</label><select className="select" value={action} onChange={(e) => setAction(e.target.value)}><option value="checkin">Check-in (Vào ca)</option><option value="checkout">Check-out (Tan ca)</option></select></div>
        <div className="field field-full"><label>Ghi chú (VD: về sớm đột xuất...)</label><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></div>
        <div className="modal-footer field-full">
          <button type="button" className="btn" onClick={onClose}>Hủy</button>
          <button type="submit" className="btn btn-primary">Xác nhận</button>
        </div>
      </form>
    </ModalDialog>
  );
}

function TeacherStudentsModal({ teacher, isTeacher = false, onClose }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!teacher) return;
    setLoading(true);
    apiJson('/api/enrollments?status=Đang%20học')
      .then((res) => setRows((res.enrollments || []).filter((e) => Number(e.teacher_id) === Number(teacher.id))))
      .finally(() => setLoading(false));
  }, [teacher]);

  if (!teacher) return null;
  return (
    <ModalDialog open={Boolean(teacher)} title={`Học viên của ${teacher.short_name} (${rows.length})`} onClose={onClose}>
      {loading ? (
        <div className="boot-loader" style={{ minHeight: 140 }}><div className="spinner" /></div>
      ) : rows.length === 0 ? (
        <div className="empty-state">Giáo viên này chưa được phân công học viên đang học nào.</div>
      ) : (
        <div className="list-stack">
          {rows.map((e) => (
            <div key={e.id} className="list-item">
              <div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  <DeptBadge department={e.department} />
                  <Link href={`/students/${e.student_id}`}><strong>{e.student_name}</strong></Link>
                  <span className="badge badge-neutral">{e.class_format}</span>
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 3 }}>
                  {e.course_name} • {formatStudyDays(e.study_days)} ({e.study_time}) • Còn <strong>{e.remaining_sessions}/{e.total_sessions}</strong> buổi
                </div>
              </div>
              <Link href={`/students/${e.student_id}`} className="btn btn-sm btn-primary" onClick={onClose}>{isTeacher ? 'Xem lớp & Nhận xét' : 'Hồ sơ & Nhận xét'}</Link>
            </div>
          ))}
        </div>
      )}
    </ModalDialog>
  );
}

function TeacherPayrollModal({ teacher, month, canManage, canExport, onClose, onChanged }) {
  const { toast } = useApp();
  const [adjType, setAdjType] = useState('bonus');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState(100000);
  const [note, setNote] = useState('');

  if (!teacher) return null;

  const addAdjustment = async (e) => {
    e.preventDefault();
    try {
      await apiJson('/api/teachers/salary-adjustments', {
        method: 'POST',
        body: { teacher_id: teacher.id, month_ym: month, adj_type: adjType, title, amount, note },
      });
      toast('Đã cập nhật khoản cộng / trừ lương', 'success');
      setTitle('');
      setNote('');
      onChanged();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const removeAdjustment = async (id) => {
    await apiJson(`/api/teachers/salary-adjustments?id=${id}`, { method: 'DELETE' });
    toast('Đã xóa khoản điều chỉnh', 'info');
    onChanged();
  };

  return (
    <ModalDialog open={Boolean(teacher)} title={`Chi tiết Lương & Điều chỉnh (+-) — ${teacher.short_name} (${month})`} onClose={onClose} maxWidth={780}>
      <div className="grid-kpi" style={{ marginBottom: 14 }}>
        <div className="card kpi-card">
          <span className="kpi-label">Lương theo ca dạy</span>
          <span className="kpi-value" style={{ fontSize: 18 }}>{formatMoney(teacher.base_pay)}</span>
          <span className="kpi-sub">
            {teacher.pay_type === 'base_salary'
              ? 'Lương tháng cố định'
              : `${teacher.sessions_month} ca (1-1: ${teacher.shifts_1on1 || 0} • 2HV: ${teacher.shifts_2hv || 0} • Nhóm: ${teacher.shifts_group || 0})`}
          </span>
        </div>
        <div className="card kpi-card">
          <span className="kpi-label">Cộng thêm (+)</span>
          <span className="kpi-value" style={{ fontSize: 18, color: 'var(--success-fg)' }}>+{formatMoney(teacher.bonus_total)}</span>
          <span className="kpi-sub">Thưởng, phụ cấp, trách nhiệm</span>
        </div>
        <div className="card kpi-card">
          <span className="kpi-label">Trừ bớt (-)</span>
          <span className="kpi-value" style={{ fontSize: 18, color: 'var(--danger-fg)' }}>-{formatMoney(teacher.deduction_total)}</span>
          <span className="kpi-sub">Tạm ứng, khấu trừ</span>
        </div>
        <div className="card kpi-card">
          <span className="kpi-label">Tổng thực lĩnh</span>
          <span className="kpi-value" style={{ fontSize: 18, color: 'var(--primary)' }}>{formatMoney(teacher.estimated_pay)}</span>
          <span className="kpi-sub">Đã cộng trừ (+-)</span>
        </div>
      </div>

      <h3 style={{ margin: '0 0 8px', fontSize: 15 }}>Chi tiết từng ca dạy trong tháng {month} (gộp theo ca, phân giá 1-1 / 2HV / Nhóm)</h3>
      <div className="table-wrap" style={{ marginBottom: 16 }}>
        <table className="data-table">
          <thead>
            <tr>
              <th>STT</th>
              <th>Ngày &amp; Giờ</th>
              <th>Loại ca</th>
              <th>Học viên trong ca</th>
              <th style={{ textAlign: 'right' }}>Đơn giá</th>
              <th style={{ textAlign: 'right' }}>Thành tiền</th>
            </tr>
          </thead>
          <tbody>
            {(teacher.shifts_breakdown || []).length ? (
              teacher.shifts_breakdown.map((sh, i) => (
                <tr key={sh.shift_key}>
                  <td>{i + 1}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <strong>{formatDateVN(sh.session_date)}</strong>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{sh.study_time}</div>
                  </td>
                  <td>
                    <span className="badge badge-neutral">{sh.class_format}</span>
                    {sh.has_th1_absent_pay && (
                      <div style={{ marginTop: 3 }}>
                        <span className="badge badge-warning">TH1 tính công</span>
                      </div>
                    )}
                  </td>
                  <td>
                    {(sh.students || []).map((st) => st.student_name).join(', ')}
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {sh.subject} • {sh.student_count} HV
                    </div>
                  </td>
                  <td style={{ textAlign: 'right' }}>{formatMoney(sh.rate)}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatMoney(sh.amount)}</td>
                </tr>
              ))
            ) : (
              <tr><td colSpan={6}><div className="empty-state">Chưa có ca điểm danh thực dạy nào trong tháng {month} (QR check-in: {teacher.checkin_days || 0} ngày).</div></td></tr>
            )}
          </tbody>
        </table>
      </div>

      <h3 style={{ margin: '0 0 8px', fontSize: 15 }}>Các khoản Lương + / - (Thưởng &amp; Khấu trừ)</h3>
      <div className="list-stack" style={{ marginBottom: 12 }}>
        {(teacher.adjustments || []).length ? (
          teacher.adjustments.map((adj) => (
            <div key={adj.id} className="list-item">
              <div>
                <span className={`badge ${adj.adj_type === 'bonus' ? 'badge-success' : 'badge-danger'}`}>
                  {adj.adj_type === 'bonus' ? '+ Cộng' : '- Trừ'}
                </span>{' '}
                <strong>{adj.title}</strong>
                {adj.note && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{adj.note}</div>}
              </div>
              <div className="row-actions" style={{ alignItems: 'center' }}>
                <strong style={{ color: adj.adj_type === 'bonus' ? 'var(--success-fg)' : 'var(--danger-fg)' }}>
                  {adj.adj_type === 'bonus' ? '+' : '-'}{formatMoney(adj.amount)}
                </strong>
                {canManage && (
                  <button type="button" className="btn btn-sm btn-danger" onClick={() => removeAdjustment(adj.id)} aria-label="Xóa">
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>
          ))
        ) : (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Chưa có khoản cộng/trừ nào trong tháng {month}.</div>
        )}
      </div>

      {canManage && (
        <form onSubmit={addAdjustment} className="form-grid" style={{ padding: 12, borderRadius: 10, background: 'var(--bg-subtle)' }}>
          <div className="field">
            <label>Loại điều chỉnh</label>
            <select className="select" value={adjType} onChange={(e) => setAdjType(e.target.value)}>
              <option value="bonus">+ Cộng thêm (Thưởng / Phụ cấp)</option>
              <option value="deduction">- Trừ bớt (Tạm ứng / Khấu trừ)</option>
            </select>
          </div>
          <div className="field">
            <label>Số tiền (đ) *</label>
            <input className="input" type="number" step="5000" min="1000" required value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
          </div>
          <div className="field">
            <label>Lý do / Nội dung *</label>
            <input className="input" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="VD: Phụ cấp dạy nhóm / Tạm ứng đợt 1" />
          </div>
          <div className="field">
            <label>Ghi chú thêm</label>
            <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <div className="field field-full" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <button type="submit" className="btn btn-primary"><Plus size={14} /> Thêm khoản (+ / -)</button>
            {canExport && (
              <a className="btn btn-success" href={`/api/export/payroll?month=${month}&teacher_id=${teacher.id}`}>
                <Download size={15} /> Xuất Excel Lương {teacher.short_name} (.xlsx)
              </a>
            )}
          </div>
        </form>
      )}
    </ModalDialog>
  );
}

export default function TeachersPage() {
  return (
    <AppShell title="Giáo viên & Chấm công QR">
      <TeachersContent />
    </AppShell>
  );
}
