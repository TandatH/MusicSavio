'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Printer, Copy } from 'lucide-react';
import { apiJson, useApp } from './AppShell';
import { InvoiceBadge, ModalDialog } from './UiPrimitives';
import { buildFeeNoticeMessage, formatDateVN, formatMoney, todayISO } from '../lib/format';
import { printElement } from '../lib/print';

export function copyToClipboard(text, toast, label = 'Đã sao chép') {
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(
      () => toast(label, 'success'),
      () => toast(label, 'success')
    );
  }
}

const SUBJECT_OPTIONS = ['Piano', 'Guitar', 'Trống', 'Thanh nhạc', 'Violin', 'Kèn / Ukulele'];
const LEVEL_OPTIONS = ['SC 1', 'SC 2', 'SC 3', 'SC 1&2', 'SC3 & CB1', 'CB 1', 'CB 2', 'CB 3', 'CB 2&3', 'TC 1', 'TC 2', 'TC 3', 'TC 2&3', 'NC', 'ĐB'];

export function StudentFormModal({ open, student, onClose, onSaved }) {
  const { meta, toast } = useApp();
  const isEdit = Boolean(student);
  const [form, setForm] = useState({
    full_name: '',
    short_name: '',
    dob: '',
    birth_year: '',
    gender: 'Nữ',
    parent_name: '',
    parent_phone: '',
    branch_id: 1,
    religion: '',
    status: 'Đang học',
    competitions_certificates: '',
    notes: '',
  });
  const [enrollNow, setEnrollNow] = useState(true);
  const [enrForm, setEnrForm] = useState({
    course_id: '',
    department: 'Âm nhạc',
    subject: 'Piano',
    class_format: 'Cá nhân',
    level: 'SC 1',
    curriculum_name: '',
    curriculum_changed_date: todayISO(),
    teacher_id: '',
    study_days: ['2', '4'],
    study_time: '17:00-17:45',
    room: 'Phòng Piano 1',
    total_sessions: 12,
    fee_per_session: 255000,
    tuition_fee: 3060000,
    discount_amount: 0,
    start_date: todayISO(),
    create_invoice: true,
  });
  const [conflicts, setConflicts] = useState([]);

  useEffect(() => {
    if (student) {
      setForm({
        full_name: student.full_name || '',
        short_name: student.short_name || '',
        dob: student.dob || '',
        birth_year: student.birth_year ? String(student.birth_year) : '',
        gender: student.gender || 'Nữ',
        parent_name: student.parent_name || '',
        parent_phone: student.parent_phone || '',
        branch_id: student.branch_id || 1,
        religion: student.religion || '',
        status: student.status || 'Đang học',
        competitions_certificates: student.competitions_certificates || '',
        notes: student.notes || '',
      });
      setEnrollNow(false);
    } else {
      const today = todayISO();
      setForm({
        full_name: '',
        short_name: '',
        dob: '',
        birth_year: '',
        gender: 'Nữ',
        parent_name: '',
        parent_phone: '',
        branch_id: meta?.branches?.[0]?.id || 1,
        religion: '',
        status: 'Đang học',
        competitions_certificates: '',
        notes: '',
      });
      setEnrollNow(true);
      setEnrForm({
        course_id: '',
        department: 'Âm nhạc',
        subject: 'Piano',
        class_format: 'Cá nhân',
        level: 'SC 1',
        curriculum_name: '',
        curriculum_changed_date: today,
        teacher_id: '',
        study_days: ['2', '4'],
        study_time: '17:00-17:45',
        room: 'Phòng Piano 1',
        total_sessions: 12,
        fee_per_session: 255000,
        tuition_fee: 3060000,
        discount_amount: 0,
        start_date: today,
        create_invoice: true,
      });
    }
  }, [student, open, meta]);

  useEffect(() => {
    if (!open || isEdit || !enrollNow) {
      setConflicts([]);
      return;
    }
    apiJson('/api/enrollments/conflicts', {
      method: 'POST',
      body: {
        teacher_id: enrForm.teacher_id || null,
        room: enrForm.room,
        study_days: enrForm.study_days.join(','),
        study_time: enrForm.study_time,
      },
    })
      .then((res) => setConflicts(res.conflicts || []))
      .catch(() => setConflicts([]));
  }, [open, isEdit, enrollNow, enrForm.teacher_id, enrForm.room, enrForm.study_days, enrForm.study_time]);

  const handleCourseSelect = (courseIdStr) => {
    const c = (meta?.courses || []).find((x) => String(x.id) === courseIdStr);
    if (!c) {
      setEnrForm((prev) => ({ ...prev, course_id: '' }));
      return;
    }
    const per = Math.round(c.price / Math.max(1, c.sessions_count));
    setEnrForm((prev) => ({
      ...prev,
      course_id: courseIdStr,
      department: c.department || 'Âm nhạc',
      subject: c.subject || prev.subject,
      class_format: c.class_format || prev.class_format,
      level: c.level || prev.level,
      total_sessions: c.sessions_count || 12,
      fee_per_session: per,
      tuition_fee: c.price || per * (c.sessions_count || 12),
    }));
  };

  const toggleEnrDay = (d) => {
    setEnrForm((prev) => ({
      ...prev,
      study_days: prev.study_days.includes(d) ? prev.study_days.filter((x) => x !== d) : [...prev.study_days, d],
    }));
  };

  const finalFee = Math.max(0, (Number(enrForm.tuition_fee) || 0) - (Number(enrForm.discount_amount) || 0));

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      if (isEdit) {
        await apiJson(`/api/students/${student.id}`, {
          method: 'PUT',
          body: { ...form, birth_year: form.birth_year ? Number(form.birth_year) : null },
        });
        toast('Đã cập nhật hồ sơ học viên', 'success');
      } else {
        if (enrollNow && enrForm.study_days.length === 0) {
          toast('Vui lòng chọn ít nhất 1 ngày học trong tuần', 'error');
          return;
        }
        const payload = {
          ...form,
          birth_year: form.birth_year ? Number(form.birth_year) : null,
          ...(enrollNow
            ? {
                initial_enrollment: {
                  ...enrForm,
                  course_id: enrForm.course_id || null,
                  teacher_id: enrForm.teacher_id || null,
                  study_days: enrForm.study_days.join(','),
                  total_sessions: Number(enrForm.total_sessions) || 12,
                  fee_per_session: Number(enrForm.fee_per_session) || 0,
                  tuition_fee: Number(enrForm.tuition_fee) || 0,
                  discount_amount: Number(enrForm.discount_amount) || 0,
                },
              }
            : {}),
        };
        const res = await apiJson('/api/students', { method: 'POST', body: payload });
        toast(
          res.expected_end_date
            ? `Đã thêm học viên ${res.code} & đăng ký khóa học (KT dự kiến: ${formatDateVN(res.expected_end_date)})`
            : `Đã thêm học viên mới (${res.code})`,
          'success'
        );
      }
      onClose();
      onSaved?.();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  return (
    <ModalDialog
      open={open}
      title={isEdit ? `Sửa hồ sơ: ${student?.full_name}` : 'Thêm học viên mới (Đầy đủ mục theo file mẫu)'}
      onClose={onClose}
      maxWidth={isEdit ? 740 : 880}
    >
      <form onSubmit={handleSubmit} className="form-grid">
        <div className="field field-full" style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--primary)', borderBottom: '1px solid var(--border-color)', paddingBottom: 6 }}>
          1. Thông tin Học viên &amp; Phụ huynh
        </div>

        <div className="field">
          <label>Họ và tên học viên *</label>
          <input className="input" required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} placeholder="VD: Lê Thụy Tâm An" />
        </div>
        <div className="field">
          <label>Tên gọi thân mật</label>
          <input className="input" value={form.short_name} onChange={(e) => setForm({ ...form, short_name: e.target.value })} placeholder="Tự lấy từ tên nếu bỏ trống" />
        </div>
        <div className="field">
          <label>Ngày sinh</label>
          <input
            className="input"
            type="date"
            value={form.dob}
            onChange={(e) => {
              const nextDob = e.target.value;
              setForm({ ...form, dob: nextDob, birth_year: nextDob ? nextDob.slice(0, 4) : form.birth_year });
            }}
          />
        </div>
        <div className="field">
          <label>Năm sinh</label>
          <input
            className="input"
            type="number"
            min="1950"
            max="2030"
            value={form.birth_year}
            onChange={(e) => setForm({ ...form, birth_year: e.target.value })}
            placeholder="VD: 2016 (tự điền theo ngày sinh)"
          />
        </div>
        <div className="field">
          <label>Giới tính</label>
          <select className="select" value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
            <option value="Nữ">Nữ</option>
            <option value="Nam">Nam</option>
          </select>
        </div>
        <div className="field">
          <label>Tôn giáo</label>
          <input className="input" list="religion-options" value={form.religion} onChange={(e) => setForm({ ...form, religion: e.target.value })} placeholder="Không / Công giáo / Phật giáo..." />
          <datalist id="religion-options">
            <option value="Không" />
            <option value="Công giáo" />
            <option value="Phật giáo" />
            <option value="Tin Lành" />
          </datalist>
        </div>
        <div className="field">
          <label>Tên phụ huynh</label>
          <input className="input" value={form.parent_name} onChange={(e) => setForm({ ...form, parent_name: e.target.value })} placeholder="VD: Chị Diệu Trang" />
        </div>
        <div className="field">
          <label>Điện thoại phụ huynh</label>
          <input className="input" value={form.parent_phone} onChange={(e) => setForm({ ...form, parent_phone: e.target.value })} placeholder="VD: 0909759026" />
        </div>
        <div className="field">
          <label>Cơ sở</label>
          <select className="select" value={form.branch_id} onChange={(e) => setForm({ ...form, branch_id: Number(e.target.value) })}>
            {(meta?.branches || []).map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        </div>
        {isEdit && (
          <div className="field">
            <label>Trạng thái</label>
            <select className="select" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              <option value="Đang học">Đang học</option>
              <option value="Bảo lưu">Bảo lưu</option>
              <option value="Đã nghỉ">Đã nghỉ</option>
            </select>
          </div>
        )}
        <div className="field field-full">
          <label>Các cuộc thi &amp; Chứng chỉ <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>(Hiển thị cho Phụ huynh &amp; Giáo viên)</span></label>
          <textarea
            className="textarea"
            rows={3}
            value={form.competitions_certificates}
            onChange={(e) => setForm({ ...form, competitions_certificates: e.target.value })}
            placeholder={'VD:\n- Giải Nhì Cuộc thi Piano Happy Days 2026\n- Chứng chỉ LCM Grade 2 (Merit)'}
          />
        </div>
        <div className="field field-full">
          <label>Ghi chú học tập (Nội bộ trung tâm)</label>
          <textarea className="textarea" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="VD: Giảm HP anh em ruột, đặc điểm tiếp thu..." />
        </div>

        {!isEdit && (
          <>
            <div className="field field-full" style={{ marginTop: 6, paddingTop: 10, borderTop: '1px solid var(--border-color)' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 13.5, color: 'var(--primary)', cursor: 'pointer' }}>
                <input type="checkbox" checked={enrollNow} onChange={(e) => setEnrollNow(e.target.checked)} />
                2. Đăng ký Khóa học, Giáo trình, Lịch học &amp; Học phí ngay (đầy đủ như file mẫu Excel)
              </label>
            </div>

            {enrollNow && (
              <>
                <div className="field field-full">
                  <label>Khóa học (chọn nhanh để tự điền bộ môn, hình thức, trình độ, số buổi &amp; học phí)</label>
                  <select className="select" value={enrForm.course_id} onChange={(e) => handleCourseSelect(e.target.value)}>
                    <option value="">-- Tự nhập hoặc chọn từ danh mục khóa học --</option>
                    {(meta?.courses || []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.sessions_count}b — {formatMoney(c.price)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label>Phân môn</label>
                  <input className="input" disabled value="Âm nhạc" />
                </div>
                <div className="field">
                  <label>Bộ môn</label>
                  <select className="select" value={enrForm.subject} onChange={(e) => setEnrForm({ ...enrForm, subject: e.target.value })}>
                    {SUBJECT_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label>Hình thức</label>
                  <select className="select" value={enrForm.class_format} onChange={(e) => setEnrForm({ ...enrForm, class_format: e.target.value })}>
                    <option value="Cá nhân">Cá nhân (1-1)</option>
                    <option value="2HV">Lớp 2HV</option>
                    <option value="Nhóm">Lớp Nhóm</option>
                  </select>
                </div>
                <div className="field">
                  <label>Trình độ</label>
                  <input className="input" list="level-options" value={enrForm.level} onChange={(e) => setEnrForm({ ...enrForm, level: e.target.value })} placeholder="SC 1, CB 1, TC 1..." />
                  <datalist id="level-options">
                    {LEVEL_OPTIONS.map((lv) => <option key={lv} value={lv} />)}
                  </datalist>
                </div>

                <div className="field">
                  <label>Giáo trình</label>
                  <input className="input" list="curriculum-options" value={enrForm.curriculum_name} onChange={(e) => setEnrForm({ ...enrForm, curriculum_name: e.target.value })} placeholder="VD: Adventures Level 2A" />
                  <datalist id="curriculum-options">
                    {(meta?.curriculums || []).map((c) => <option key={c.id} value={c.name} />)}
                  </datalist>
                </div>
                <div className="field">
                  <label>Ngày đổi giáo trình</label>
                  <input className="input" type="date" value={enrForm.curriculum_changed_date} onChange={(e) => setEnrForm({ ...enrForm, curriculum_changed_date: e.target.value })} />
                </div>

                <div className="field">
                  <label>Giáo viên phụ trách</label>
                  <select className="select" value={enrForm.teacher_id} onChange={(e) => setEnrForm({ ...enrForm, teacher_id: e.target.value })}>
                    <option value="">-- Chọn giáo viên --</option>
                    {(meta?.teachers || []).map((t) => (
                      <option key={t.id} value={t.id}>{t.short_name} ({t.full_name})</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Phòng học</label>
                  <input className="input" value={enrForm.room} onChange={(e) => setEnrForm({ ...enrForm, room: e.target.value })} placeholder="VD: Phòng Piano 1" />
                </div>

                <div className="field field-full">
                  <label>Ngày học trong tuần</label>
                  <div className="checkbox-row">
                    {WEEKDAYS.map(([val, lbl]) => (
                      <label key={val} className="day-pill">
                        <input type="checkbox" checked={enrForm.study_days.includes(val)} onChange={() => toggleEnrDay(val)} />
                        {lbl}
                      </label>
                    ))}
                  </div>
                </div>

                <div className="field">
                  <label>Giờ học</label>
                  <input className="input" value={enrForm.study_time} onChange={(e) => setEnrForm({ ...enrForm, study_time: e.target.value })} placeholder="VD: 17:00-17:45" />
                </div>
                <div className="field">
                  <label>Ngày bắt đầu</label>
                  <input className="input" type="date" value={enrForm.start_date} onChange={(e) => setEnrForm({ ...enrForm, start_date: e.target.value })} />
                </div>

                <div className="field">
                  <label>Mức HP / buổi (đ)</label>
                  <input
                    className="input"
                    type="number"
                    step="1000"
                    value={enrForm.fee_per_session}
                    onChange={(e) => {
                      const per = Number(e.target.value) || 0;
                      setEnrForm((prev) => ({ ...prev, fee_per_session: per, tuition_fee: per * (Number(prev.total_sessions) || 1) }));
                    }}
                  />
                </div>
                <div className="field">
                  <label>Số buổi</label>
                  <input
                    className="input"
                    type="number"
                    min="1"
                    value={enrForm.total_sessions}
                    onChange={(e) => {
                      const sess = Number(e.target.value) || 1;
                      setEnrForm((prev) => ({ ...prev, total_sessions: sess, tuition_fee: sess * (Number(prev.fee_per_session) || 0) }));
                    }}
                  />
                </div>
                <div className="field">
                  <label>Mức HP (đ)</label>
                  <input
                    className="input"
                    type="number"
                    step="1000"
                    value={enrForm.tuition_fee}
                    onChange={(e) => setEnrForm({ ...enrForm, tuition_fee: Number(e.target.value) || 0 })}
                  />
                </div>
                <div className="field">
                  <label>Giảm HP (đ)</label>
                  <input
                    className="input"
                    type="number"
                    step="1000"
                    min="0"
                    value={enrForm.discount_amount}
                    onChange={(e) => setEnrForm({ ...enrForm, discount_amount: Number(e.target.value) || 0 })}
                  />
                </div>

                <div className="field field-full" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, padding: '10px 12px', borderRadius: 10, background: 'var(--bg-subtle)' }}>
                  <div style={{ fontSize: 14 }}>
                    Thành tiền (Mức HP − Giảm HP): <strong style={{ fontSize: 16, color: 'var(--primary)' }}>{formatMoney(finalFee)}</strong>
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                    <input type="checkbox" checked={enrForm.create_invoice} onChange={(e) => setEnrForm({ ...enrForm, create_invoice: e.target.checked })} />
                    Tự động tạo hóa đơn học phí
                  </label>
                </div>

                {conflicts.length > 0 && (
                  <div className="field field-full">
                    <div style={{ padding: '10px 12px', borderRadius: 8, background: 'var(--warning-bg)', color: 'var(--warning-fg)', fontSize: 13 }}>
                      <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <AlertTriangle size={15} /> Phát hiện trùng lịch ({conflicts.length}):
                      </strong>
                      {conflicts.map((c) => (
                        <div key={c.enrollment_id}>
                          • {c.student_name} ({c.course_name} - {c.class_format}, {c.study_time})
                          {c.sameTeacher ? ' [Cùng GV]' : ''}
                          {c.sameRoom ? ' [Cùng Phòng]' : ''}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        )}

        <div className="modal-footer field-full">
          <button type="button" className="btn" onClick={onClose}>Hủy</button>
          <button type="submit" className="btn btn-primary">{isEdit ? 'Lưu thay đổi' : enrollNow ? 'Tạo hồ sơ & Đăng ký khóa' : 'Tạo hồ sơ'}</button>
        </div>
      </form>
    </ModalDialog>
  );
}

const WEEKDAYS = [
  ['2', 'T2'],
  ['3', 'T3'],
  ['4', 'T4'],
  ['5', 'T5'],
  ['6', 'T6'],
  ['7', 'T7'],
  ['CN', 'CN'],
];

export function EnrollmentModal({ open, studentId, studentName, presetEnrollment = null, onClose, onSaved }) {
  const { user, meta, toast } = useApp();
  const fixedDept = user?.role !== 'admin' && user?.department_scope && user.department_scope !== 'all' ? user.department_scope : '';
  const [enrollMode, setEnrollMode] = useState('full'); // 'full' | 'mid_remaining' | 'mid_rolling'
  const [activeClasses, setActiveClasses] = useState([]);
  const [joinEnrollmentId, setJoinEnrollmentId] = useState('');
  const [courseId, setCourseId] = useState('');
  const [department, setDepartment] = useState(fixedDept || 'Âm nhạc');
  const [subject, setSubject] = useState(fixedDept === 'Tiếng Anh' ? 'Starters' : 'Piano');
  const [classFormat, setClassFormat] = useState('Cá nhân');
  const [level, setLevel] = useState('');
  const [curriculumName, setCurriculumName] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [isCustom, setIsCustom] = useState(false);
  const [totalSessions, setTotalSessions] = useState(12);
  const [feePerSession, setFeePerSession] = useState(250000);
  const [tuitionFee, setTuitionFee] = useState(3000000);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [days, setDays] = useState(['2', '4']);
  const [studyTime, setStudyTime] = useState('17:00-17:45');
  const [startDate, setStartDate] = useState(todayISO());
  const [branchId, setBranchId] = useState(1);
  const [room, setRoom] = useState('Phòng Piano 1');
  const [createInvoice, setCreateInvoice] = useState(true);
  const [conflicts, setConflicts] = useState([]);

  useEffect(() => {
    if (!open) return;
    apiJson('/api/enrollments?status=Đang%20học')
      .then((res) => setActiveClasses(res.enrollments || []))
      .catch(() => setActiveClasses([]));
  }, [open]);

  useEffect(() => {
    if (!open || !presetEnrollment) return;
    setEnrollMode('full');
    setJoinEnrollmentId('');
    setCourseId(presetEnrollment.course_id ? String(presetEnrollment.course_id) : '');
    setDepartment(presetEnrollment.department || 'Âm nhạc');
    setSubject(presetEnrollment.subject || 'Piano');
    setClassFormat(presetEnrollment.class_format || 'Cá nhân');
    setLevel(presetEnrollment.level || '');
    setCurriculumName(presetEnrollment.curriculum_name || '');
    setTeacherId(presetEnrollment.teacher_id ? String(presetEnrollment.teacher_id) : '');
    setIsCustom(false);
    const sess = presetEnrollment.total_sessions || 12;
    const fee = presetEnrollment.tuition_fee || 3000000;
    setTotalSessions(sess);
    setFeePerSession(presetEnrollment.fee_per_session || Math.round(fee / Math.max(1, sess)));
    setTuitionFee(fee);
    setDiscountAmount(0);
    setDays(String(presetEnrollment.study_days || '2,4').split(',').map((s) => s.trim()).filter(Boolean));
    setStudyTime(presetEnrollment.study_time || '17:00-17:45');
    setRoom(presetEnrollment.room || 'Phòng Piano 1');
    setBranchId(presetEnrollment.branch_id || 1);
    setStartDate(todayISO());
  }, [open, presetEnrollment]);

  useEffect(() => {
    if (!open) return;
    apiJson('/api/enrollments/conflicts', {
      method: 'POST',
      body: { student_id: studentId || null, teacher_id: teacherId || null, room, study_days: days.join(','), study_time: studyTime },
    })
      .then((res) => setConflicts(res.conflicts || []))
      .catch(() => setConflicts([]));
  }, [open, studentId, teacherId, room, days, studyTime]);

  const applyMode = (nextMode) => {
    setEnrollMode(nextMode);
    if (nextMode === 'mid_remaining') {
      setIsCustom(true);
      const joined = activeClasses.find((x) => String(x.id) === joinEnrollmentId);
      const sess = joined ? Math.max(1, joined.remaining_sessions) : totalSessions;
      setTotalSessions(sess);
      setTuitionFee(sess * Number(feePerSession));
    } else if (nextMode === 'mid_rolling') {
      setIsCustom(false);
      const joined = activeClasses.find((x) => String(x.id) === joinEnrollmentId);
      const course = (meta?.courses || []).find((x) => String(x.id) === (joined?.course_id ? String(joined.course_id) : courseId));
      if (course) {
        setTotalSessions(course.sessions_count);
        setTuitionFee(course.price);
      }
    } else {
      setIsCustom(false);
      setJoinEnrollmentId('');
      const course = (meta?.courses || []).find((x) => String(x.id) === courseId);
      if (course) {
        setTotalSessions(course.sessions_count);
        setTuitionFee(course.price);
      }
    }
  };

  const handleJoinClass = (enrIdStr) => {
    setJoinEnrollmentId(enrIdStr);
    const enr = activeClasses.find((x) => String(x.id) === enrIdStr);
    if (!enr) return;
    setCourseId(enr.course_id ? String(enr.course_id) : '');
    setDepartment(enr.department);
    setSubject(enr.subject);
    setClassFormat(enr.class_format === 'Cá nhân' ? '2HV' : enr.class_format);
    setLevel(enr.level || '');
    setCurriculumName(enr.curriculum_name || '');
    setTeacherId(enr.teacher_id ? String(enr.teacher_id) : '');
    setDays(String(enr.study_days || '2,4').split(',').map((s) => s.trim()).filter(Boolean));
    setStudyTime(enr.study_time || '17:00-17:45');
    setRoom(enr.room || 'Phòng Piano 1');
    setBranchId(enr.branch_id || 1);

    const per = enr.fee_per_session || Math.round((enr.tuition_fee || 0) / Math.max(1, enr.total_sessions));
    setFeePerSession(per);
    if (enrollMode === 'mid_remaining') {
      const rem = Math.max(1, enr.remaining_sessions);
      setIsCustom(true);
      setTotalSessions(rem);
      setTuitionFee(rem * per);
    } else {
      setIsCustom(false);
      setTotalSessions(enr.total_sessions);
      setTuitionFee(enr.tuition_fee || enr.total_sessions * per);
    }
  };

  const handleSelectCourse = (idStr) => {
    setCourseId(idStr);
    const c = (meta?.courses || []).find((x) => String(x.id) === idStr);
    if (!c) return;
    setDepartment(c.department);
    setSubject(c.subject);
    setClassFormat(c.class_format);
    setLevel(c.level || '');
    const per = Math.round(c.price / Math.max(1, c.sessions_count));
    setFeePerSession(per);
    if (enrollMode === 'mid_remaining') {
      setIsCustom(true);
      setTuitionFee(Number(totalSessions) * per);
    } else {
      setTotalSessions(c.sessions_count);
      setTuitionFee(isCustom ? per * c.sessions_count : c.price);
    }
  };

  const toggleDay = (d) => {
    setDays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (days.length === 0) {
      toast('Vui lòng chọn ít nhất 1 ngày học trong tuần', 'error');
      return;
    }
    const course = (meta?.courses || []).find((x) => String(x.id) === courseId);
    const baseName = course ? course.name : `${subject} ${classFormat} ${totalSessions}b`;
    const courseName =
      enrollMode === 'mid_remaining'
        ? `${baseName} (Vào giữa khóa - ${totalSessions}b)`
        : enrollMode === 'mid_rolling'
        ? `${baseName} (Nối tiếp ${totalSessions}b)`
        : baseName;

    try {
      const res = await apiJson('/api/enrollments', {
        method: 'POST',
        body: {
          student_id: studentId,
          course_id: courseId || null,
          course_name: courseName,
          department,
          subject,
          class_format: classFormat,
          level,
          curriculum_name: curriculumName,
          teacher_id: teacherId || null,
          is_custom_sessions: isCustom || enrollMode === 'mid_remaining',
          total_sessions: Number(totalSessions),
          fee_per_session: Number(feePerSession),
          tuition_fee: isCustom || enrollMode === 'mid_remaining' ? Number(totalSessions) * Number(feePerSession) : Number(tuitionFee),
          discount_amount: Number(discountAmount) || 0,
          study_days: days.join(','),
          study_time: studyTime,
          start_date: startDate,
          branch_id: Number(branchId),
          room,
          create_invoice: createInvoice,
        },
      });
      toast(`Đăng ký thành công! Dự kiến kết thúc: ${formatDateVN(res.expected_end_date)}`, 'success');
      onClose();
      onSaved?.();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const isGroupJoin = classFormat === 'Nhóm' || classFormat === '2HV';

  return (
    <ModalDialog open={open} title={`Đăng ký khóa học — ${studentName}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="form-grid">
        {/* Explicit 3-mode selector for new vs mid-course enrollment */}
        <div className="field field-full">
          <label>Hình thức đăng ký khóa học</label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 8 }}>
            {[
              ['full', 'Khóa mới trọn gói', 'Học đủ số buổi chuẩn từ đầu khóa'],
              ['mid_remaining', 'Vào giữa khóa (Cách 1)', 'Đóng buổi lẻ còn lại, kết thúc cùng lớp'],
              ['mid_rolling', 'Vào giữa khóa (Cách 2)', 'Đóng trọn gói từ ngày vào, học nối tiếp'],
            ].map(([modeVal, title, desc]) => {
              const active = enrollMode === modeVal;
              return (
                <button
                  key={modeVal}
                  type="button"
                  onClick={() => applyMode(modeVal)}
                  style={{
                    textAlign: 'left',
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: active ? '2px solid var(--primary)' : '1px solid var(--border-strong)',
                    background: active ? 'var(--primary-soft)' : 'var(--bg-surface)',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: 13, color: active ? 'var(--primary)' : 'var(--text-primary)' }}>{title}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>{desc}</div>
                </button>
              );
            })}
          </div>
        </div>

        {(enrollMode === 'mid_remaining' || enrollMode === 'mid_rolling') && (
          <div className="field field-full" style={{ padding: 12, borderRadius: 10, background: 'var(--bg-subtle)' }}>
            <label>Ghép vào lớp / ca học đang diễn ra (tự điền lịch, GV, phòng &amp; số buổi)</label>
            <select className="select" value={joinEnrollmentId} onChange={(e) => handleJoinClass(e.target.value)}>
              <option value="">-- Chọn học viên / lớp đang chạy để ghép chung ca --</option>
              {activeClasses.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.course_name} • {e.student_name} • GV {e.teacher_name || '—'} ({e.study_time}) — Còn {e.remaining_sessions}/{e.total_sessions}b
                </option>
              ))}
            </select>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 5 }}>
              {enrollMode === 'mid_remaining'
                ? 'Cách 1: Hệ thống tự lấy số buổi còn lại của lớp (ví dụ còn 10b), tính HP = 10 × đơn giá/buổi và kết thúc cùng đợt lớp.'
                : 'Cách 2: Giữ nguyên trọn gói (ví dụ 12b) tính từ ngày học sinh vào học, tự dời ngày kết thúc thêm đủ số buổi.'}
            </div>
          </div>
        )}

        <div className="field field-full">
          <label>Chọn khóa học chuẩn (hoặc tự nhập buổi lẻ)</label>
          <select className="select" value={courseId} onChange={(e) => handleSelectCourse(e.target.value)}>
            <option value="">-- Tự nhập / Khóa buổi lẻ tự chọn --</option>
            {(meta?.courses || []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.department} | {c.name} ({c.sessions_count}b - {formatMoney(c.price)})
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label>Bộ môn</label>
          <input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Piano, Guitar, Violin..." />
        </div>

        <div className="field">
          <label>Hình thức lớp</label>
          <select className="select" value={classFormat} onChange={(e) => setClassFormat(e.target.value)}>
            <option value="Cá nhân">Cá nhân (1-1)</option>
            <option value="2HV">Lớp 2HV</option>
            <option value="Nhóm">Lớp Nhóm</option>
          </select>
        </div>
        <div className="field">
          <label>Trình độ</label>
          <input className="input" value={level} onChange={(e) => setLevel(e.target.value)} placeholder="SC 1, CB 1, CB 2, TC 1..." />
        </div>

        <div className="field">
          <label>Giáo trình</label>
          <input className="input" value={curriculumName} onChange={(e) => setCurriculumName(e.target.value)} placeholder="Adventures 2A / Piano Method" />
        </div>
        <div className="field">
          <label>Giáo viên phụ trách</label>
          <select className="select" value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
            <option value="">-- Chọn giáo viên --</option>
            {(meta?.teachers || []).map((t) => (
              <option key={t.id} value={t.id}>{t.short_name} ({t.department})</option>
            ))}
          </select>
        </div>

        <div className="field field-full">
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              type="checkbox"
              checked={isCustom}
              onChange={(e) => {
                setIsCustom(e.target.checked);
                if (e.target.checked) setTuitionFee(Number(totalSessions) * Number(feePerSession));
              }}
            />
            Tính theo buổi lẻ tự chọn (= Đơn giá/buổi × Số buổi)
          </label>
        </div>

        <div className="field">
          <label>Tổng số buổi</label>
          <input
            className="input"
            type="number"
            min="1"
            value={totalSessions}
            onChange={(e) => {
              const v = Number(e.target.value) || 1;
              setTotalSessions(v);
              if (isCustom) setTuitionFee(v * Number(feePerSession));
            }}
          />
        </div>
        <div className="field">
          <label>Mức HP / buổi (đ)</label>
          <input
            className="input"
            type="number"
            step="1000"
            value={feePerSession}
            onChange={(e) => {
              const v = Number(e.target.value) || 0;
              setFeePerSession(v);
              if (isCustom) setTuitionFee(Number(totalSessions) * v);
            }}
          />
        </div>
        <div className="field">
          <label>Tổng học phí (đ)</label>
          <input className="input" type="number" step="1000" value={tuitionFee} onChange={(e) => setTuitionFee(Number(e.target.value) || 0)} />
        </div>
        <div className="field">
          <label>Giảm học phí (đ)</label>
          <input className="input" type="number" step="1000" value={discountAmount} onChange={(e) => setDiscountAmount(Number(e.target.value) || 0)} />
        </div>

        <div className="field field-full">
          <label>Ngày học trong tuần</label>
          <div className="checkbox-row">
            {WEEKDAYS.map(([val, lbl]) => (
              <label key={val} className="day-pill">
                <input type="checkbox" checked={days.includes(val)} onChange={() => toggleDay(val)} />
                {lbl}
              </label>
            ))}
          </div>
        </div>

        <div className="field">
          <label>Giờ học</label>
          <input className="input" value={studyTime} onChange={(e) => setStudyTime(e.target.value)} />
        </div>
        <div className="field">
          <label>Ngày bắt đầu</label>
          <input className="input" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </div>
        <div className="field">
          <label>Cơ sở</label>
          <select className="select" value={branchId} onChange={(e) => setBranchId(Number(e.target.value))}>
            {(meta?.branches || []).map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>Phòng học</label>
          <input className="input" value={room} onChange={(e) => setRoom(e.target.value)} />
        </div>

        {conflicts.length > 0 && (
          <div className="field field-full">
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 8,
                background: isGroupJoin ? 'var(--primary-soft)' : 'var(--warning-bg)',
                color: isGroupJoin ? 'var(--primary)' : 'var(--warning-fg)',
                fontSize: 13,
              }}
            >
              <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <AlertTriangle size={15} />{' '}
                {isGroupJoin
                  ? `Đang ghép chung khung giờ lớp ${classFormat} với ${conflicts.length} học viên:`
                  : `Phát hiện trùng ca / phòng (${conflicts.length}):`}
              </strong>
              {conflicts.map((c) => (
                <div key={c.enrollment_id}>
                  • {c.student_name} ({c.course_name} - {c.class_format}, {c.study_time})
                  {c.sameStudent ? ' [Trùng lịch HV]' : ''}
                  {c.sameTeacher ? ' [Cùng GV]' : ''}
                  {c.sameRoom ? ' [Cùng Phòng]' : ''}
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="field field-full">
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input type="checkbox" checked={createInvoice} onChange={(e) => setCreateInvoice(e.target.checked)} />
            Tự động tạo hóa đơn học phí
          </label>
        </div>

        <div className="modal-footer field-full">
          <button type="button" className="btn" onClick={onClose}>Hủy</button>
          <button type="submit" className="btn btn-primary">Xác nhận đăng ký</button>
        </div>
      </form>
    </ModalDialog>
  );
}

export function ReceiptModal({ invoiceId, onClose }) {
  const { toast } = useApp();
  const [data, setData] = useState(null);
  const receiptRef = useRef(null);

  useEffect(() => {
    if (!invoiceId) {
      setData(null);
      return;
    }
    apiJson(`/api/invoices/${invoiceId}/receipt`)
      .then(setData)
      .catch((err) => toast(err.message, 'error'));
  }, [invoiceId, toast]);

  if (!invoiceId) return null;

  const invoice = data?.invoice;
  const payments = data?.payments || [];
  const items = invoice ? JSON.parse(invoice.items_json || '[]') : [];
  const balance = invoice ? Math.max(0, invoice.total_amount - invoice.paid_amount) : 0;

  return (
    <ModalDialog open={Boolean(invoiceId)} title={invoice ? `Biên lai & VietQR — ${invoice.invoice_no}` : 'Đang tải biên lai...'} onClose={onClose}>
      {!invoice ? (
        <div className="boot-loader" style={{ minHeight: 160 }}><div className="spinner" /></div>
      ) : (
        <>
          <div className="receipt-paper" ref={receiptRef}>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #e2e0d8', paddingBottom: 12, marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <img src="/images/logo-emblem.jpg" alt="Happy Days Music Center" style={{ width: 50, height: 50, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
                <div>
                  <div style={{ fontWeight: 800, fontSize: 17, color: '#2d4fe0' }}>{data.settings?.center_name || 'HAPPY DAYS'}</div>
                  <div style={{ fontSize: 12, color: '#4b5565' }}>{data.settings?.center_subtitle} • {invoice.branch_name || 'Cơ sở 1'}</div>
                  <div style={{ fontSize: 12, color: '#697586' }}>Hotline: {invoice.branch_phone || '0909 759 026'}</div>
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontWeight: 700 }}>BIÊN LAI HỌC PHÍ</div>
                <div style={{ fontSize: 13 }}>Số: <strong>{invoice.invoice_no}</strong></div>
                <InvoiceBadge status={invoice.status} />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 13, marginBottom: 12 }}>
              <div><strong>Học viên:</strong> {invoice.student_name} ({invoice.student_code})</div>
              <div><strong>Phụ huynh:</strong> {invoice.parent_name || '—'} ({invoice.parent_phone || '—'})</div>
              {invoice.course_name && (
                <div><strong>Khóa học:</strong> {invoice.course_name} {invoice.study_time ? `(${invoice.study_time})` : ''}</div>
              )}
              {(invoice.course_start_date || invoice.course_end_date) && (
                <div>
                  <strong>Thời gian khóa:</strong> {formatDateVN(invoice.course_start_date)} → {formatDateVN(invoice.course_end_date)}
                </div>
              )}
            </div>

            <table className="data-table" style={{ marginBottom: 12 }}>
              <thead><tr><th>Nội dung</th><th>SL</th><th style={{ textAlign: 'right' }}>Thành tiền</th></tr></thead>
              <tbody>
                {items.map((it, idx) => (
                  <tr key={idx}>
                    <td>{it.name}</td>
                    <td>{it.qty || 1}</td>
                    <td style={{ textAlign: 'right' }}>{formatMoney((it.qty || 1) * (it.price || 0))}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
              {balance > 0 && data.vietqrSvg ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, border: '1px solid #e2e0d8', borderRadius: 10, padding: 10 }}>
                  <div dangerouslySetInnerHTML={{ __html: data.vietqrSvg }} />
                  <div style={{ fontSize: 12 }}>
                    <div style={{ fontWeight: 700, color: '#2d4fe0' }}>QUÉT MÃ VIETQR THANH TOÁN</div>
                    <div>Ngân hàng: <strong>{data.settings?.bank_code}</strong></div>
                    <div>STK: <strong>{data.settings?.bank_account}</strong></div>
                    <div>Chủ TK: {data.settings?.bank_account_name}</div>
                    <div>Nội dung: <code>{invoice.student_code} {invoice.invoice_no}</code></div>
                  </div>
                </div>
              ) : <div />}

              <div style={{ textAlign: 'right', fontSize: 14 }}>
                <div>Tổng cộng: <strong>{formatMoney(invoice.total_amount)}</strong></div>
                <div>Đã thu: <strong style={{ color: '#15803d' }}>{formatMoney(invoice.paid_amount)}</strong></div>
                <div>Còn lại: <strong style={{ color: balance > 0 ? '#b91c1c' : '#15803d' }}>{formatMoney(balance)}</strong></div>
              </div>
            </div>

            {payments.length > 0 && (
              <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px dashed #cbd2d9', fontSize: 12, color: '#4b5565' }}>
                <strong>Lịch sử giao dịch:</strong>
                {payments.map((p) => (
                  <div key={p.id}>• {formatDateVN(p.paid_date)} — {p.receipt_no}: {formatMoney(p.amount)} ({p.method})</div>
                ))}
              </div>
            )}
          </div>

          <div className="modal-footer no-print" style={{ flexWrap: 'wrap' }}>
            {invoice.portal_token && (
              <a
                href={`/parent/${encodeURIComponent(invoice.portal_token)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn"
              >
                Mở Trang Phụ huynh
              </a>
            )}
            <button
              type="button"
              className="btn"
              onClick={() => {
                const portalUrl = `${window.location.origin}/parent/${encodeURIComponent(invoice.portal_token)}`;
                const msg = buildFeeNoticeMessage({
                  studentName: invoice.student_name,
                  parentName: invoice.parent_name,
                  courseName: `${invoice.title}${invoice.course_start_date ? ` (${formatDateVN(invoice.course_start_date)} → ${formatDateVN(invoice.course_end_date)})` : ''}`,
                  totalAmount: invoice.total_amount,
                  paidAmount: invoice.paid_amount,
                  portalUrl,
                });
                copyToClipboard(msg, toast, 'Đã sao chép tin báo phí kèm link Phụ huynh');
              }}
            >
              <Copy size={15} /> Copy tin báo phí Zalo
            </button>
            <button type="button" className="btn btn-primary" onClick={() => printElement(receiptRef.current, `Bien-lai-${invoice.invoice_no}`)}>
              <Printer size={15} /> In / Lưu PDF biên lai
            </button>
          </div>
        </>
      )}
    </ModalDialog>
  );
}

export function EditEnrollmentModal({ enrollment, onClose, onSaved }) {
  const { meta, toast } = useApp();
  const [teacherId, setTeacherId] = useState('');
  const [days, setDays] = useState(['2', '4']);
  const [studyTime, setStudyTime] = useState('');
  const [room, setRoom] = useState('');
  const [level, setLevel] = useState('');
  const [curriculumName, setCurriculumName] = useState('');
  const [status, setStatus] = useState('Đang học');
  const [startDate, setStartDate] = useState('');
  const [totalSessions, setTotalSessions] = useState(12);
  const [changeReason, setChangeReason] = useState('');
  const [conflicts, setConflicts] = useState([]);

  useEffect(() => {
    if (!enrollment) return;
    setTeacherId(enrollment.teacher_id ? String(enrollment.teacher_id) : '');
    setDays(String(enrollment.study_days || '2,4').split(',').map((s) => s.trim()).filter(Boolean));
    setStudyTime(enrollment.study_time || '17:00-17:45');
    setRoom(enrollment.room || '');
    setLevel(enrollment.level || '');
    setCurriculumName(enrollment.curriculum_name || '');
    setStatus(enrollment.status || 'Đang học');
    setStartDate(enrollment.start_date || todayISO());
    setTotalSessions(enrollment.total_sessions || 12);
    setChangeReason('');
  }, [enrollment]);

  useEffect(() => {
    if (!enrollment || status !== 'Đang học') {
      setConflicts([]);
      return;
    }
    apiJson('/api/enrollments/conflicts', {
      method: 'POST',
      body: {
        id: enrollment.id,
        student_id: enrollment.student_id,
        teacher_id: teacherId || null,
        room,
        study_days: days.join(','),
        study_time: studyTime,
      },
    })
      .then((res) => setConflicts(res.conflicts || []))
      .catch(() => setConflicts([]));
  }, [enrollment, status, teacherId, room, days, studyTime]);

  if (!enrollment) return null;

  const toggleDay = (d) => setDays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));

  const submit = async (e) => {
    e.preventDefault();
    if (!days.length) {
      toast('Vui lòng chọn ít nhất 1 ngày học', 'error');
      return;
    }
    try {
      await apiJson(`/api/enrollments/${enrollment.id}`, {
        method: 'PUT',
        body: {
          teacher_id: teacherId || null,
          study_days: days.join(','),
          study_time: studyTime,
          room,
          level,
          curriculum_name: curriculumName,
          status,
          start_date: startDate,
          total_sessions: Number(totalSessions),
          change_reason: changeReason,
        },
      });
      toast('Đã đổi ca / đổi ngày & cập nhật lịch sử học viên', 'success');
      onClose();
      onSaved?.();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  return (
    <ModalDialog open={Boolean(enrollment)} title={`Đổi ca / Đổi ngày / Sửa khóa: ${enrollment.course_name}`} onClose={onClose}>
      <form onSubmit={submit} className="form-grid">
        <div className="field">
          <label>Giáo viên phụ trách</label>
          <select className="select" value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
            <option value="">-- Chưa phân công --</option>
            {(meta?.teachers || []).map((t) => (
              <option key={t.id} value={t.id}>{t.short_name} ({t.department})</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>Trạng thái khóa</label>
          <select className="select" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="Đang học">Đang học</option>
            <option value="Bảo lưu">Bảo lưu</option>
            <option value="Hoàn thành">Hoàn thành</option>
            <option value="Đã hủy">Đã hủy</option>
          </select>
        </div>
        <div className="field">
          <label>Trình độ</label>
          <input className="input" value={level} onChange={(e) => setLevel(e.target.value)} />
        </div>
        <div className="field">
          <label>Giáo trình</label>
          <input className="input" value={curriculumName} onChange={(e) => setCurriculumName(e.target.value)} />
        </div>
        <div className="field field-full">
          <label>Ngày học trong tuần</label>
          <div className="checkbox-row">
            {WEEKDAYS.map(([val, lbl]) => (
              <label key={val} className="day-pill">
                <input type="checkbox" checked={days.includes(val)} onChange={() => toggleDay(val)} />
                {lbl}
              </label>
            ))}
          </div>
        </div>
        <div className="field"><label>Giờ học</label><input className="input" value={studyTime} onChange={(e) => setStudyTime(e.target.value)} /></div>
        <div className="field"><label>Phòng học</label><input className="input" value={room} onChange={(e) => setRoom(e.target.value)} /></div>
        <div className="field"><label>Ngày bắt đầu</label><input className="input" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></div>
        <div className="field"><label>Tổng số buổi</label><input className="input" type="number" min="1" value={totalSessions} onChange={(e) => setTotalSessions(Number(e.target.value))} /></div>
        <div className="field field-full">
          <label>Ghi chú / Lý do đổi ca, đổi ngày (lưu lịch sử học viên)</label>
          <input className="input" value={changeReason} onChange={(e) => setChangeReason(e.target.value)} placeholder="VD: Phụ huynh xin đổi từ Thứ 2 sang Thứ 4 ca 18:00" />
        </div>
        {conflicts.length > 0 && (
          <div className="field field-full">
            <div style={{ padding: '10px 12px', borderRadius: 8, background: 'var(--warning-bg)', color: 'var(--warning-fg)', fontSize: 13 }}>
              <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <AlertTriangle size={15} /> Phát hiện trùng lịch ({conflicts.length}):
              </strong>
              {conflicts.map((c) => (
                <div key={c.enrollment_id}>
                  • {c.student_name} ({c.course_name} - {c.class_format}, {c.study_time})
                  {c.sameStudent ? ' [Trùng lịch HV]' : ''}
                  {c.sameTeacher ? ' [Cùng GV]' : ''}
                  {c.sameRoom ? ' [Cùng Phòng]' : ''}
                </div>
              ))}
            </div>
          </div>
        )}
        <div className="modal-footer field-full">
          <button type="button" className="btn" onClick={onClose}>Hủy</button>
          <button type="submit" className="btn btn-primary">Lưu thay đổi</button>
        </div>
      </form>
    </ModalDialog>
  );
}
