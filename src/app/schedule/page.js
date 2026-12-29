'use client';

import { useCallback, useEffect, useState } from 'react';
import { CalendarClock, ExternalLink, Plus } from 'lucide-react';
import { AppShell, apiJson, useApp } from '../../components/AppShell';
import { ExcelModuleActions } from '../../components/ExcelModuleActions';
import { AttendanceBadge, DeptBadge, ModalDialog } from '../../components/UiPrimitives';
import { EditEnrollmentModal } from '../../components/CenterModals';
import { PrintPageButton } from '../../components/PrintButton';
import { formatDateVN, formatHolidayRangeVN, groupHolidayRanges, todayISO } from '../../lib/format';

function addDaysISO(iso, days) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d, 12, 0, 0);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function ScheduleContent() {
  const { user, meta, toast } = useApp();
  const perms = user.permissions || {};
  const isTeacher = user.role === 'teacher';
  const canManageMakeup = user.role === 'admin' || Boolean(perms.canManageMakeup);
  const today = todayISO();
  const [mode, setMode] = useState('week');
  const [anchor, setAnchor] = useState(today);
  const [dept, setDept] = useState('');
  const [teacherId, setTeacherId] = useState(user.role === 'teacher' && user.teacher_id ? String(user.teacher_id) : '');
  const [events, setEvents] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [pendingMakeups, setPendingMakeups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [holOpen, setHolOpen] = useState(false);
  const [makeupOpen, setMakeupOpen] = useState(false);
  const [makeupPresetId, setMakeupPresetId] = useState('');
  const [attNoteTarget, setAttNoteTarget] = useState(null);
  const [swapEnrollment, setSwapEnrollment] = useState(null);

  const getRange = useCallback(() => {
    if (mode === 'day') return { from: anchor, to: anchor };
    if (mode === 'month') {
      const prefix = anchor.slice(0, 7);
      const [y, m] = prefix.split('-').map(Number);
      const lastDay = new Date(y, m, 0).getDate();
      return { from: `${prefix}-01`, to: `${prefix}-${String(lastDay).padStart(2, '0')}` };
    }
    const [y, m, d] = anchor.split('-').map(Number);
    const dt = new Date(y, m - 1, d, 12, 0, 0);
    const diffToMon = (dt.getDay() + 6) % 7;
    const mon = addDaysISO(anchor, -diffToMon);
    return { from: mon, to: addDaysISO(mon, 6) };
  }, [mode, anchor]);

  const load = useCallback(async () => {
    setLoading(true);
    const { from, to } = getRange();
    const params = new URLSearchParams({ from, to });
    if (dept) params.set('department', dept);
    if (teacherId) params.set('teacher_id', teacherId);
    try {
      const res = await apiJson(`/api/schedule?${params.toString()}`);
      setEvents(res.events || []);
      setHolidays(res.holidays || []);
      setPendingMakeups(res.pendingMakeups || []);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [getRange, dept, teacherId, toast]);

  const openSwapModal = async (enrollmentId) => {
    try {
      const res = await apiJson(`/api/enrollments?status=${encodeURIComponent('Đang học')}`);
      const found = (res.enrollments || []).find((e) => e.id === enrollmentId);
      if (found) setSwapEnrollment(found);
      else toast('Chỉ hỗ trợ đổi ca/ngày với khóa đang học', 'info');
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  useEffect(() => { load(); }, [load]);

  const mark = async (enrId, date, status) => {
    try {
      await apiJson('/api/attendance', { method: 'POST', body: { enrollment_id: enrId, session_date: date, status } });
      toast('Đã lưu điểm danh & cập nhật ngày kết thúc', 'success');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const grouped = new Map();
  for (const ev of events) {
    if (!grouped.has(ev.session_date)) grouped.set(ev.session_date, []);
    grouped.get(ev.session_date).push(ev);
  }
  const holidayRanges = groupHolidayRanges(holidays);

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">{isTeacher ? 'Lịch dạy & Điểm danh lớp của tôi' : 'Lịch học & Điểm danh Ngày / Tuần / Tháng'}</h2>
          <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            {isTeacher
              ? 'Điểm danh Có mặt / Vắng và ghi chú chuyên môn buổi học (việc xếp lịch bù do Giáo vụ phụ trách)'
              : 'Nghỉ có phép hoặc thêm ngày lễ sẽ tự động dời ngày kết thúc khóa'}
          </span>
        </div>
        <div className="row-actions">
          <PrintPageButton label="In lịch dạy" docTitle="Lich-day-Happy-Days" />
          {perms.canManageCourses && <button type="button" className="btn btn-sm" onClick={() => setHolOpen(true)}>Ngày lễ nghỉ</button>}
          {canManageMakeup && <button type="button" className="btn btn-sm btn-primary" onClick={() => setMakeupOpen(true)}><Plus size={15} /> Học bù</button>}
        </div>
      </div>

      <div className="toolbar">
        <div className="tabs" style={{ marginBottom: 0, borderBottom: 'none' }}>
          {[['day', 'Ngày'], ['week', 'Tuần'], ['month', 'Tháng']].map(([m, lbl]) => (
            <button key={m} type="button" className={`tab-btn ${mode === m ? 'active' : ''}`} onClick={() => setMode(m)}>{lbl}</button>
          ))}
        </div>
        <input type="date" className="input" value={anchor} onChange={(e) => setAnchor(e.target.value)} />
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAnchor(todayISO())}>Hôm nay</button>
        {!isTeacher && (
          <select className="select" value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
            <option value="">Tất cả giáo viên</option>
            {(meta?.teachers || []).map((t) => <option key={t.id} value={t.id}>{t.short_name}</option>)}
          </select>
        )}
      </div>

      {holidayRanges.length > 0 && (
        <div style={{ marginBottom: 12, padding: '10px 12px', borderRadius: 8, background: 'var(--warning-bg)', color: 'var(--warning-fg)', fontSize: 13 }}>
          <strong>Ngày lễ trong kỳ:</strong>{' '}
          {holidayRanges
            .map((h) => `${formatHolidayRangeVN(h.start_date, h.end_date)}${h.days > 1 ? ` (${h.days} ngày)` : ''} — ${h.name}`)
            .join(' • ')}
        </div>
      )}

      {canManageMakeup && pendingMakeups.length > 0 && (
        <div style={{ marginBottom: 14, padding: 12, borderRadius: 10, background: 'var(--bg-subtle)', border: '1px solid var(--border-color)' }}>
          <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 8 }}>
            Theo dõi Vắng có bù (TH2) đang chờ xếp / hoàn tất bù ({pendingMakeups.length})
          </div>
          <div style={{ display: 'grid', gap: 8 }}>
            {pendingMakeups.slice(0, 6).map((m) => {
              const isExpired = m.makeup_deadline && m.makeup_deadline < today;
              return (
                <div key={m.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, fontSize: 13 }}>
                  <div>
                    <DeptBadge department={m.department} /> <strong>{m.student_name}</strong> — Nghỉ ngày {formatDateVN(m.session_date)} ({m.course_name})
                    <span className={`badge ${isExpired ? 'badge-danger' : 'badge-warning'}`} style={{ marginLeft: 6 }}>
                      {m.makeup_mode === 'center_scheduled' ? 'TT xếp ngày bù' : 'Bù trong thời gian khóa'}
                      {m.makeup_date ? ` • Ngày bù: ${formatDateVN(m.makeup_date)}` : ''}
                      {m.makeup_deadline ? ` • Hạn: ${formatDateVN(m.makeup_deadline)}${isExpired ? ' (Quá hạn)' : ''}` : ''}
                    </span>
                  </div>
                  {perms.canTakeAttendance && (
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => {
                        setMakeupPresetId(String(m.enrollment_id));
                        setMakeupOpen(true);
                      }}
                    >
                      Chấm đã học bù
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {loading ? (
        <div className="boot-loader" style={{ minHeight: 160 }}><div className="spinner" /></div>
      ) : mode === 'month' ? (
        <MonthCalendar anchor={anchor} today={today} events={events} holidays={holidays} />
      ) : !events.length ? (
        <div className="empty-state">Không có buổi học nào trong khoảng thời gian đã chọn.</div>
      ) : (
        <div className="list-stack">
          {Array.from(grouped.entries()).map(([dateStr, list]) => (
            <div key={dateStr} style={{ marginTop: 8 }}>
              <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--primary)', marginBottom: 8 }}>
                {formatDateVN(dateStr)} {dateStr === today ? '(Hôm nay)' : ''} — {list.length} ca học
              </div>
              <div className="list-stack">
                {list.map((ev) => (
                  <div key={`${ev.enrollment_id}_${ev.session_date}`} className="list-item">
                    <div>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                        <DeptBadge department={ev.department} />
                        <strong>{ev.student_name}</strong>
                        <span className="badge badge-neutral">{ev.study_time}</span>
                        <span className="badge badge-neutral">{ev.room || ev.branch_name}</span>
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
                        {ev.course_name} • GV: <strong>{ev.teacher_name}</strong>
                        {ev.is_substitute && <span className="badge badge-primary" style={{ marginLeft: 6 }}>Dạy thay</span>}
                        {canManageMakeup && ev.attendance_status === 'absent' && ev.count_teacher_pay === true && (
                          <span className="badge badge-success" style={{ marginLeft: 6 }}>Tính công GV</span>
                        )}
                        {canManageMakeup && ev.attendance_status === 'absent' && ev.count_teacher_pay === false && (
                          <span className="badge badge-neutral" style={{ marginLeft: 6 }}>Không tính công GV</span>
                        )}
                        {' '}• Đã học: {ev.used_sessions}/{ev.total_sessions}b (Còn {ev.remaining_sessions}b)
                      </div>
                      {canManageMakeup && ev.attendance_status === 'excused' && (
                        <div style={{ fontSize: 12, color: 'var(--warning-fg)', marginTop: 2 }}>
                          {ev.makeup_mode === 'center_scheduled' ? 'TT xếp lịch bù' : 'Bù trong thời gian khóa'}
                          {ev.makeup_date ? ` • Ngày bù: ${formatDateVN(ev.makeup_date)}` : ''}
                          {ev.makeup_deadline ? ` • Hạn bù: ${formatDateVN(ev.makeup_deadline)}` : ''}
                        </div>
                      )}
                      {ev.attendance_note && (
                        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>Ghi chú: {ev.attendance_note}</div>
                      )}
                    </div>
                    <div className="row-actions" style={{ alignItems: 'center' }}>
                      <AttendanceBadge status={ev.attendance_status} />
                      <button type="button" className="btn btn-sm btn-success" onClick={() => mark(ev.enrollment_id, ev.session_date, 'present')}>Có mặt</button>
                      {canManageMakeup ? (
                        <>
                          <button type="button" className="btn btn-sm" onClick={() => setAttNoteTarget({ ...ev, presetStatus: 'excused' })}>Vắng (3 TH)</button>
                          <button type="button" className="btn btn-sm btn-danger" onClick={() => mark(ev.enrollment_id, ev.session_date, 'absent')}>Vắng KB</button>
                        </>
                      ) : (
                        <>
                          <button type="button" className="btn btn-sm btn-danger" onClick={() => mark(ev.enrollment_id, ev.session_date, 'absent')}>Vắng</button>
                          <button type="button" className="btn btn-sm" onClick={() => setAttNoteTarget({ ...ev, presetStatus: ev.attendance_status === 'absent' ? 'absent' : 'present' })}>Ghi chú</button>
                        </>
                      )}
                      {perms.canManageStudents && (
                        <button type="button" className="btn btn-sm" onClick={() => openSwapModal(ev.enrollment_id)} title="Đổi ca / Đổi ngày học">
                          <CalendarClock size={13} /> Đổi ca/ngày
                        </button>
                      )}
                      {!isTeacher && ev.portal_token && (
                        <a href={`/parent/${encodeURIComponent(ev.portal_token)}`} target="_blank" rel="noopener noreferrer" className="btn btn-sm" title="Mở Cổng Phụ huynh">
                          <ExternalLink size={13} /> PH
                        </a>
                      )}
                      {canManageMakeup && (ev.attendance_status === 'excused' || ev.attendance_status === 'absent') && (
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() => {
                            setMakeupPresetId(String(ev.enrollment_id));
                            setMakeupOpen(true);
                          }}
                        >
                          Xếp bù
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {perms.canManageCourses && <HolidaysModal open={holOpen} onClose={() => setHolOpen(false)} onChanged={load} />}
      {canManageMakeup && <MakeupModal open={makeupOpen} presetEnrollmentId={makeupPresetId} onClose={() => { setMakeupOpen(false); setMakeupPresetId(''); }} onSaved={load} />}
      <AttendanceNoteModal event={attNoteTarget} canManageMakeup={canManageMakeup} onClose={() => setAttNoteTarget(null)} onSaved={load} />
      {perms.canManageStudents && <EditEnrollmentModal enrollment={swapEnrollment} onClose={() => setSwapEnrollment(null)} onSaved={load} />}
    </div>
  );
}

function MonthCalendar({ anchor, today, events, holidays = [] }) {
  const [y, m] = anchor.slice(0, 7).split('-').map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const byDate = new Map();
  for (const ev of events) {
    if (!byDate.has(ev.session_date)) byDate.set(ev.session_date, []);
    byDate.get(ev.session_date).push(ev);
  }
  const holidayByDate = new Map();
  for (const h of holidays) {
    if (h?.holiday_date) holidayByDate.set(String(h.holiday_date).slice(0, 10), h);
  }
  const cells = [];
  for (let day = 1; day <= daysInMonth; day++) {
    const iso = `${anchor.slice(0, 7)}-${String(day).padStart(2, '0')}`;
    const list = byDate.get(iso) || [];
    const hol = holidayByDate.get(iso);
    cells.push(
      <div key={iso} className={`month-cell ${iso === today ? 'today' : ''}`}>
        <div style={{ fontWeight: 700, display: 'flex', justifyContent: 'space-between' }}>
          <span>{day}/{m}</span>
          {list.length > 0 && <span style={{ color: 'var(--primary)' }}>{list.length} ca</span>}
        </div>
        {hol && (
          <span className="month-pill badge-warning" title={hol.name}>
            Nghỉ: {hol.name}
          </span>
        )}
        {list.slice(0, 4).map((ev) => (
          <span key={ev.enrollment_id} className={`month-pill ${ev.department === 'Tiếng Anh' ? 'badge-english' : 'badge-music'}`}>
            {ev.study_time.split('-')[0]} {ev.student_short_name}
          </span>
        ))}
        {list.length > 4 && <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>+{list.length - 4} ca</span>}
      </div>
    );
  }
  return <div className="month-grid">{cells}</div>;
}

function HolidaysModal({ open, onClose, onChanged }) {
  const { toast } = useApp();
  const [list, setList] = useState([]);
  const [startDate, setStartDate] = useState(todayISO());
  const [endDate, setEndDate] = useState(todayISO());
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiJson('/api/holidays');
      setList(res.holidays || []);
    } catch (err) {
      toast(err.message, 'error');
    }
  }, [toast]);

  useEffect(() => { if (open) load(); }, [open, load]);

  const handleStartDateChange = (val) => {
    setStartDate(val);
    if (!endDate || (val && endDate < val)) {
      setEndDate(val);
    }
  };

  const effectiveEnd = endDate || startDate;
  const rangeDays = (() => {
    if (!startDate || !effectiveEnd || effectiveEnd < startDate) return 0;
    const [sy, sm, sd] = startDate.split('-').map(Number);
    const [ey, em, ed] = effectiveEnd.split('-').map(Number);
    const s = new Date(sy, sm - 1, sd, 12, 0, 0);
    const e = new Date(ey, em - 1, ed, 12, 0, 0);
    return Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  })();

  const add = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (effectiveEnd < startDate) {
      toast('Ngày kết thúc nghỉ phải lớn hơn hoặc bằng ngày bắt đầu nghỉ', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await apiJson('/api/holidays', {
        method: 'POST',
        body: { start_date: startDate, end_date: effectiveEnd, name },
      });
      const count = Number(res?.count || rangeDays || 1);
      toast(
        count > 1
          ? `Đã thêm đợt nghỉ ${count} ngày & tự dời lịch khóa học`
          : 'Đã thêm ngày lễ & tự dời lịch khóa học',
        'success'
      );
      setName('');
      await load();
      onChanged();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const delRange = async (range) => {
    if (saving || !range?.ids?.length) return;
    setSaving(true);
    try {
      if (range.ids.length === 1) {
        await apiJson(`/api/holidays/${range.ids[0]}`, { method: 'DELETE' });
      } else {
        await apiJson('/api/holidays', { method: 'DELETE', body: { ids: range.ids } });
      }
      toast(range.days > 1 ? `Đã xóa đợt nghỉ ${range.days} ngày` : 'Đã xóa ngày lễ', 'success');
      await load();
      onChanged();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const groupedList = groupHolidayRanges(list);

  return (
    <ModalDialog open={open} title="Quản lý Ngày lễ / Nghỉ toàn trung tâm" onClose={onClose} maxWidth={580}>
      <div className="row-actions" style={{ marginBottom: 12, padding: '8px 10px', borderRadius: 8, background: 'var(--bg-subtle)', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Nhập nhanh nhiều ngày lễ từ Excel (chọn lịch):</span>
        <div className="row-actions">
          <ExcelModuleActions
            moduleKey="holidays"
            onImported={async () => {
              await load();
              onChanged();
            }}
          />
        </div>
      </div>
      <form onSubmit={add} className="form-grid" style={{ marginBottom: 14 }}>
        <div className="field">
          <label>Ngày bắt đầu nghỉ *</label>
          <input
            className="input"
            type="date"
            required
            value={startDate}
            onChange={(e) => handleStartDateChange(e.target.value)}
            disabled={saving}
          />
        </div>
        <div className="field">
          <label>Ngày kết thúc nghỉ</label>
          <input
            className="input"
            type="date"
            min={startDate}
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            disabled={saving}
          />
        </div>
        <div className="field field-full">
          <label>Tên dịp lễ / đợt nghỉ *</label>
          <input
            className="input"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Tết Nguyên Đán, Lễ 30/4 - 1/5..."
            disabled={saving}
          />
        </div>
        {rangeDays > 0 && (
          <div className="field field-full" style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: -4 }}>
            Khoảng nghỉ: <strong>{formatHolidayRangeVN(startDate, effectiveEnd)}</strong> ({rangeDays} ngày)
          </div>
        )}
        <div className="field field-full">
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving
              ? 'Đang cập nhật lịch...'
              : rangeDays > 1
              ? `Thêm đợt nghỉ ${rangeDays} ngày (Tự dời lịch kết thúc)`
              : 'Thêm ngày nghỉ (Tự dời lịch kết thúc)'}
          </button>
        </div>
      </form>
      <div className="list-stack">
        {groupedList.map((h) => (
          <div key={h.key} className="list-item">
            <div>
              <strong>{formatHolidayRangeVN(h.start_date, h.end_date)}</strong>
              {h.days > 1 && <span className="badge badge-warning" style={{ marginLeft: 6 }}>{h.days} ngày</span>}
              {' — '}{h.name}
            </div>
            <button type="button" className="btn btn-sm btn-danger" disabled={saving} onClick={() => delRange(h)}>Xóa</button>
          </div>
        ))}
      </div>
    </ModalDialog>
  );
}

function MakeupModal({ open, presetEnrollmentId = '', onClose, onSaved }) {
  const { toast } = useApp();
  const [enrs, setEnrs] = useState([]);
  const [enrId, setEnrId] = useState('');
  const [date, setDate] = useState(todayISO());
  const [time, setTime] = useState('16:00-17:00');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!open) return;
    apiJson('/api/enrollments?status=Đang%20học').then((res) => {
      setEnrs(res.enrollments);
      if (presetEnrollmentId) setEnrId(presetEnrollmentId);
      else if (res.enrollments[0]) setEnrId(String(res.enrollments[0].id));
    });
  }, [open, presetEnrollmentId]);

  const submit = async (e) => {
    e.preventDefault();
    try {
      await apiJson('/api/attendance', { method: 'POST', body: { enrollment_id: Number(enrId), session_date: date, study_time: time, status: 'makeup', note } });
      toast('Đã ghi nhận buổi học bù', 'success');
      onClose();
      onSaved();
    } catch (err) { toast(err.message, 'error'); }
  };

  return (
    <ModalDialog open={open} title="Điểm danh buổi học bù" onClose={onClose} maxWidth={520}>
      <form onSubmit={submit} className="form-grid">
        <div className="field field-full">
          <label>Học viên &amp; Khóa học</label>
          <select className="select" value={enrId} onChange={(e) => setEnrId(e.target.value)}>
            {enrs.map((e) => <option key={e.id} value={e.id}>{e.student_name} — {e.course_name} (Còn {e.remaining_sessions}b)</option>)}
          </select>
        </div>
        <div className="field"><label>Ngày học bù</label><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <div className="field"><label>Giờ học bù</label><input className="input" value={time} onChange={(e) => setTime(e.target.value)} /></div>
        <div className="field field-full"><label>Ghi chú</label><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></div>
        <div className="modal-footer field-full"><button type="submit" className="btn btn-primary">Xác nhận học bù</button></div>
      </form>
    </ModalDialog>
  );
}

function AttendanceNoteModal({ event, canManageMakeup = false, onClose, onSaved }) {
  const { meta, toast } = useApp();
  const defaultPayOnAbsent = meta?.settings?.pay_teacher_on_absent_th1 === '1';
  const [status, setStatus] = useState('present');
  const [teacherId, setTeacherId] = useState('');
  const [countTeacherPay, setCountTeacherPay] = useState(false);
  const [makeupMode, setMakeupMode] = useState('in_course');
  const [makeupDate, setMakeupDate] = useState('');
  const [makeupDeadline, setMakeupDeadline] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!event) return;
    const raw = event.presetStatus || (event.attendance_status === 'pending' ? 'present' : event.attendance_status);
    setStatus(canManageMakeup ? raw : (raw === 'absent' ? 'absent' : 'present'));
    setTeacherId(event.teacher_id ? String(event.teacher_id) : '');
    setCountTeacherPay(
      event.count_teacher_pay !== null && event.count_teacher_pay !== undefined
        ? Boolean(event.count_teacher_pay)
        : defaultPayOnAbsent
    );
    setMakeupMode(event.makeup_mode || 'in_course');
    setMakeupDate(event.makeup_date || '');
    setMakeupDeadline(event.makeup_deadline || '');
    setNote(event.attendance_note || '');
  }, [event, canManageMakeup, defaultPayOnAbsent]);

  if (!event) return null;
  const submit = async (e) => {
    e.preventDefault();
    try {
      await apiJson('/api/attendance', {
        method: 'POST',
        body: {
          enrollment_id: event.enrollment_id,
          session_date: event.session_date,
          study_time: event.study_time,
          status,
          teacher_id: canManageMakeup && teacherId ? Number(teacherId) : undefined,
          count_teacher_pay: canManageMakeup && status === 'absent' ? countTeacherPay : undefined,
          makeup_mode: canManageMakeup && status === 'excused' ? makeupMode : '',
          makeup_date: canManageMakeup && status === 'excused' ? makeupDate : '',
          makeup_deadline: canManageMakeup && status === 'excused' ? makeupDeadline : '',
          note,
        },
      });
      toast(canManageMakeup ? 'Đã lưu điểm danh & cập nhật lịch / công giáo viên' : 'Đã lưu điểm danh & ghi chú buổi học', 'success');
      onClose();
      onSaved();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  return (
    <ModalDialog open={Boolean(event)} title={`Điểm danh & Ghi chú — ${event.student_name}`} onClose={onClose} maxWidth={540}>
      <form onSubmit={submit} className="form-grid" style={{ gridTemplateColumns: '1fr' }}>
        <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
          {event.course_name} • Ngày {formatDateVN(event.session_date)} ({event.study_time})
        </div>
        <div className="field">
          <label>{canManageMakeup ? 'Trạng thái điểm danh / 3 Trường hợp vắng' : 'Trạng thái điểm danh'}</label>
          <select className="select" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="present">Có mặt</option>
            {canManageMakeup ? (
              <>
                <option value="absent">TH1: Vắng không bù (xem như đã học buổi đó)</option>
                <option value="excused">TH2: Vắng có phép có bù</option>
                <option value="excused_no_makeup">TH3: Vắng có phép nhưng KHÔNG bù (trừ buổi, không dời lịch)</option>
                <option value="makeup">Đã học bù</option>
              </>
            ) : (
              <option value="absent">Vắng mặt</option>
            )}
          </select>
        </div>

        {canManageMakeup && (
          <div className="field">
            <label>Giáo viên đứng lớp buổi này (đổi nếu có GV dạy thay)</label>
            <select className="select" value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
              <option value="">-- Giữ GV phụ trách lớp --</option>
              {(meta?.teachers || []).map((t) => (
                <option key={t.id} value={t.id}>{t.short_name} ({t.full_name})</option>
              ))}
            </select>
          </div>
        )}

        {canManageMakeup && status === 'absent' && (
          <div className="card" style={{ padding: 12, background: 'var(--bg-subtle)' }}>
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer', fontSize: 13 }}>
              <input
                type="checkbox"
                checked={countTeacherPay}
                onChange={(e) => setCountTeacherPay(e.target.checked)}
                style={{ marginTop: 3 }}
              />
              <span>
                <strong>Vẫn tính 1 ca công cho giáo viên buổi vắng đột xuất (TH1) này</strong>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  Mặc định trung tâm đang {defaultPayOnAbsent ? 'BẬT' : 'TẮT'} — bạn có thể bật/tắt linh động riêng cho buổi này.
                </div>
              </span>
            </label>
          </div>
        )}

        {canManageMakeup && status === 'excused' && (
          <div className="card" style={{ padding: 12, background: 'var(--bg-subtle)' }}>
            <div className="form-grid">
              <div className="field field-full">
                <label>Hình thức bù (TH2)</label>
                <select className="select" value={makeupMode} onChange={(e) => setMakeupMode(e.target.value)}>
                  <option value="in_course">Bù trong thời gian khóa học diễn ra</option>
                  <option value="center_scheduled">Trung tâm xếp ngày bù riêng (có giới hạn thời gian)</option>
                </select>
              </div>
              <div className="field">
                <label>Ngày bù dự kiến</label>
                <input className="input" type="date" value={makeupDate} onChange={(e) => setMakeupDate(e.target.value)} />
              </div>
              <div className="field">
                <label>Giới hạn thời gian (Hạn chót bù)</label>
                <input className="input" type="date" value={makeupDeadline} onChange={(e) => setMakeupDeadline(e.target.value)} />
              </div>
            </div>
          </div>
        )}

        <div className="field">
          <label>{canManageMakeup ? 'Ghi chú buổi học / Lý do vắng' : 'Ghi chú chuyên môn buổi học'}</label>
          <textarea
            className="textarea"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={canManageMakeup ? 'VD: Bé nghỉ có phép, hẹn bù chiều Thứ 7...' : 'VD: Con giữ nhịp ổn định, cần luyện thêm đoạn chuyển hợp âm...'}
          />
        </div>
        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>Hủy</button>
          <button type="submit" className="btn btn-primary">Lưu điểm danh</button>
        </div>
      </form>
    </ModalDialog>
  );
}

export default function SchedulePage() {
  return (
    <AppShell title="Lịch học & Điểm danh">
      <ScheduleContent />
    </AppShell>
  );
}
