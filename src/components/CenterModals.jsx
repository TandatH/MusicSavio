'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, BellRing, CheckCircle2, Copy, Printer, RefreshCw, Sparkles, Users } from 'lucide-react';
import { apiJson, useApp } from './AppShell';
import { InvoiceBadge, ModalDialog } from './UiPrimitives';
import { buildFeeNoticeMessage, buildFirstPackageRenewalMessage, formatDateVN, formatMoney, formatStudyDays, todayISO } from '../lib/format';
import { printElement } from '../lib/print';
import {
  buildActiveGroupClasses,
  getRenewalStatusMeta,
  isGroupClassFormat,
  previewMidGroupJoinPlan,
} from '../../lib/group-classes.mjs';
import { nextStudyDateAfter } from '../../lib/schedule.mjs';
import {
  CLASS_FORMATS,
  PIANO_CURRICULUMS,
  findCurriculumInfo,
  getAllowedFormatsForCurriculum,
  getAllowedSessionsForSelection,
  normalizeClassFormat,
  resolvePianoCourse,
} from '../../lib/piano-curriculum.mjs';

const REGULAR_CURRICULUMS = PIANO_CURRICULUMS.filter((c) => c.track === 'regular');
const LCM_CURRICULUMS = PIANO_CURRICULUMS.filter((c) => c.track === 'lcm');
const SPECIAL_CURRICULUMS = PIANO_CURRICULUMS.filter((c) => c.track === 'special');

export function renderCurriculumOptions() {
  return (
    <>
      <optgroup label="Piano theo lộ trình (SC1 → NC)">
        {REGULAR_CURRICULUMS.map((c) => (
          <option key={c.name} value={c.name}>
            {c.name} — {c.level} ({c.pricingGroup})
          </option>
        ))}
      </optgroup>
      <optgroup label="Khóa Luyện thi LCM (Grade 1 → 8)">
        {LCM_CURRICULUMS.map((c) => (
          <option key={c.name} value={c.name}>
            {c.name} — {c.level}
          </option>
        ))}
      </optgroup>
      <optgroup label="Khóa Đặc biệt">
        {SPECIAL_CURRICULUMS.map((c) => (
          <option key={c.name} value={c.name}>
            {c.name} — {c.level}
          </option>
        ))}
      </optgroup>
    </>
  );
}

export function getFormatLabel(value) {
  const found = CLASS_FORMATS.find((f) => f.value === value);
  return found ? found.label : value;
}

export function copyToClipboard(text, toast, label = 'Đã sao chép') {
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(
      () => toast(label, 'success'),
      () => toast(label, 'success')
    );
  }
}

const SUBJECT_OPTIONS = ['Piano', 'Piano LCM', 'Guitar', 'Trống', 'Thanh nhạc', 'Violin', 'Kèn / Ukulele'];
const LEVEL_OPTIONS = ['SC1', 'SC2', 'SC3', 'CB1', 'CB2', 'CB3', 'TC1', 'TC2', 'TC3', 'NC', 'ĐB', 'LCM 1', 'LCM 2', 'LCM 3', 'LCM 4', 'LCM 5', 'LCM 6', 'LCM 7', 'LCM 8'];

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
    course_name: '',
    department: 'Âm nhạc',
    subject: 'Piano',
    class_format: 'Nhóm',
    level: 'SC1',
    curriculum_name: 'HP 1A',
    curriculum_changed_date: todayISO(),
    teacher_id: '',
    study_days: ['2', '4'],
    study_time: '17:00-18:00',
    room: 'Phòng Piano 1',
    total_sessions: 24,
    fee_per_session: 145833,
    tuition_fee: 3500000,
    discount_amount: 0,
    start_date: todayISO(),
    create_invoice: true,
    joined_existing_group: false,
    group_ref_start_date: '',
  });
  const [groupJoinMode, setGroupJoinMode] = useState('new'); // 'new' | 'join_existing'
  const [activeClasses, setActiveClasses] = useState([]);
  const [selectedGroupKey, setSelectedGroupKey] = useState('');
  const [conflicts, setConflicts] = useState([]);
  const [autoNotice, setAutoNotice] = useState('');

  useEffect(() => {
    if (!open || isEdit) return;
    apiJson('/api/enrollments?status=Đang%20học')
      .then((res) => setActiveClasses(res.enrollments || []))
      .catch(() => setActiveClasses([]));
  }, [open, isEdit]);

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
      const defaultResolved = resolvePianoCourse({
        curriculumName: 'HP 1A',
        classFormat: 'Nhóm',
        sessionsCount: 24,
        dbCourses: meta?.courses || [],
      });
      setAutoNotice('');
      setGroupJoinMode('new');
      setSelectedGroupKey('');
      setEnrForm({
        course_id: defaultResolved?.courseId ? String(defaultResolved.courseId) : '',
        course_name: defaultResolved?.courseName || 'SC1 & SC2_N_24b',
        department: 'Âm nhạc',
        subject: defaultResolved?.subject || 'Piano',
        class_format: defaultResolved?.classFormat || 'Nhóm',
        level: defaultResolved?.level || 'SC1',
        curriculum_name: defaultResolved?.curriculumName || 'HP 1A',
        curriculum_changed_date: today,
        teacher_id: '',
        study_days: ['2', '4'],
        study_time: '17:00-18:00',
        room: 'Phòng Piano 1',
        total_sessions: defaultResolved?.sessionsCount || 24,
        fee_per_session: defaultResolved?.feePerSession || 145833,
        tuition_fee: defaultResolved?.tuitionFee || 3500000,
        discount_amount: 0,
        start_date: today,
        create_invoice: true,
        joined_existing_group: false,
        group_ref_start_date: '',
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
        start_date: enrForm.start_date,
        total_sessions: Number(enrForm.total_sessions) || 12,
        branch_id: form.branch_id || 1,
      },
    })
      .then((res) => setConflicts(res.conflicts || []))
      .catch(() => setConflicts([]));
  }, [open, isEdit, enrollNow, enrForm.teacher_id, enrForm.room, enrForm.study_days, enrForm.study_time, enrForm.start_date, enrForm.total_sessions, form.branch_id]);

  const applyAutoCourseVars = (nextCurriculum, nextFormat, nextSessions) => {
    const resolved = resolvePianoCourse({
      curriculumName: nextCurriculum,
      classFormat: nextFormat,
      sessionsCount: Number(nextSessions) || 0,
      dbCourses: meta?.courses || [],
    });
    if (!resolved) {
      setAutoNotice('');
      setEnrForm((prev) => ({
        ...prev,
        curriculum_name: nextCurriculum,
        class_format: nextFormat,
        total_sessions: Number(nextSessions) || prev.total_sessions,
      }));
      return;
    }
    const notes = [];
    if (resolved.formatAutoAdjusted) notes.push(`tự chuyển hình thức sang ${resolved.classFormat}`);
    if (resolved.sessionsAutoAdjusted) notes.push(`tự chọn gói ${resolved.sessionsCount} buổi`);
    setAutoNotice(notes.length ? `Phù hợp trình độ ${resolved.level}: đã ${notes.join(' & ')}.` : '');

    setEnrForm((prev) => ({
      ...prev,
      curriculum_name: resolved.curriculumName,
      level: resolved.level,
      subject: resolved.subject,
      department: 'Âm nhạc',
      class_format: resolved.classFormat,
      total_sessions: resolved.sessionsCount,
      course_id: resolved.courseId ? String(resolved.courseId) : '',
      course_name: resolved.courseName,
      fee_per_session: resolved.feePerSession,
      tuition_fee: resolved.tuitionFee,
    }));
  };

  const handleCourseSelect = (courseIdStr) => {
    const c = (meta?.courses || []).find((x) => String(x.id) === courseIdStr);
    if (!c) {
      setEnrForm((prev) => ({ ...prev, course_id: '', course_name: '' }));
      return;
    }
    const per = Math.round(c.price / Math.max(1, c.sessions_count));
    setAutoNotice('');
    setEnrForm((prev) => ({
      ...prev,
      course_id: courseIdStr,
      course_name: c.name,
      department: c.department || 'Âm nhạc',
      subject: c.subject || prev.subject,
      class_format: c.class_format || prev.class_format,
      level: c.level || prev.level,
      total_sessions: c.sessions_count || 12,
      fee_per_session: per,
      tuition_fee: c.price || per * (c.sessions_count || 12),
    }));
  };

  const matchedStudentCurr = findCurriculumInfo(enrForm.curriculum_name);
  const allowedStudentFormats = matchedStudentCurr
    ? getAllowedFormatsForCurriculum(matchedStudentCurr.name)
    : CLASS_FORMATS.map((f) => f.value);
  const allowedStudentSessions = matchedStudentCurr
    ? getAllowedSessionsForSelection(matchedStudentCurr.name, enrForm.class_format)
    : [8, 12, 24, 30, 57];

  const toggleEnrDay = (d) => {
    setEnrForm((prev) => ({
      ...prev,
      study_days: prev.study_days.includes(d) ? prev.study_days.filter((x) => x !== d) : [...prev.study_days, d],
    }));
  };

  const runningGroups = buildActiveGroupClasses(activeClasses);
  const selectedRunningGroup = runningGroups.find((g) => g.groupKey === selectedGroupKey) || null;
  const studentIsGroup = isGroupClassFormat(enrForm.class_format);
  const studentJoinPreview =
    studentIsGroup && groupJoinMode === 'join_existing' && selectedRunningGroup
      ? previewMidGroupJoinPlan({
          groupStartDate: selectedRunningGroup.groupStartDate,
          groupSessionsElapsed: selectedRunningGroup.groupSessionsElapsed,
          studyDays: enrForm.study_days.join(','),
          joinDate: enrForm.start_date,
          totalSessions: enrForm.total_sessions,
        })
      : null;

  const handleSelectRunningGroupForNewStudent = (gKey) => {
    setSelectedGroupKey(gKey);
    const grp = runningGroups.find((g) => g.groupKey === gKey);
    if (!grp) {
      setEnrForm((prev) => ({ ...prev, joined_existing_group: false, group_ref_start_date: '' }));
      return;
    }
    const nextFmt = isGroupClassFormat(grp.class_format) ? grp.class_format : 'Nhóm';
    const grpDays = String(grp.study_days || '2,4')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    setForm((prev) => ({ ...prev, branch_id: grp.branch_id || prev.branch_id }));
    setEnrForm((prev) => ({
      ...prev,
      department: grp.department || 'Âm nhạc',
      subject: grp.subject || prev.subject,
      class_format: nextFmt,
      teacher_id: grp.teacher_id ? String(grp.teacher_id) : prev.teacher_id,
      study_days: grpDays.length ? grpDays : prev.study_days,
      study_time: grp.study_time || prev.study_time,
      room: grp.room || prev.room,
      joined_existing_group: true,
      group_ref_start_date: grp.groupStartDate || '',
    }));
    if (matchedStudentCurr) {
      applyAutoCourseVars(matchedStudentCurr.name, nextFmt, enrForm.total_sessions);
    }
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
                  joined_existing_group: Boolean(studentIsGroup && groupJoinMode === 'join_existing' && enrForm.joined_existing_group),
                  group_ref_start_date: studentIsGroup && groupJoinMode === 'join_existing' ? enrForm.group_ref_start_date : '',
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
                {/* Nhập 3 biến tự động: Giáo trình -> Hình thức lớp -> Số buổi */}
                <div
                  className="field field-full"
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    background: 'var(--primary-soft)',
                    border: '1px solid var(--border-strong)',
                    display: 'grid',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                    <strong style={{ fontSize: 13, color: 'var(--primary)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <Sparkles size={15} /> Tự động tạo Khóa học &amp; Học phí (chọn 3 trường: Giáo trình • Hình thức • Số buổi)
                    </strong>
                    {matchedStudentCurr && (
                      <span className="badge badge-primary">
                        Trình độ: {matchedStudentCurr.level} ({matchedStudentCurr.pricingGroup})
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10 }}>
                    <div className="field" style={{ margin: 0 }}>
                      <label>1. Giáo trình *</label>
                      <select
                        className="select"
                        value={matchedStudentCurr ? matchedStudentCurr.name : '__custom__'}
                        onChange={(e) => {
                          if (e.target.value === '__custom__') {
                            setAutoNotice('');
                            setEnrForm((prev) => ({ ...prev, curriculum_name: '', course_id: '', course_name: '' }));
                          } else {
                            applyAutoCourseVars(e.target.value, enrForm.class_format, enrForm.total_sessions);
                          }
                        }}
                      >
                        {renderCurriculumOptions()}
                        <option value="__custom__">-- Nhập giáo trình / bộ môn khác --</option>
                      </select>
                    </div>

                    <div className="field" style={{ margin: 0 }}>
                      <label>2. Hình thức lớp *</label>
                      <select
                        className="select"
                        value={normalizeClassFormat(enrForm.class_format, enrForm.level)}
                        onChange={(e) => {
                          if (matchedStudentCurr) {
                            applyAutoCourseVars(matchedStudentCurr.name, e.target.value, enrForm.total_sessions);
                          } else {
                            setEnrForm((prev) => ({ ...prev, class_format: e.target.value }));
                          }
                        }}
                      >
                        {allowedStudentFormats.map((fmt) => (
                          <option key={fmt} value={fmt}>{getFormatLabel(fmt)}</option>
                        ))}
                      </select>
                    </div>

                    <div className="field" style={{ margin: 0 }}>
                      <label>3. Số buổi *</label>
                      {matchedStudentCurr ? (
                        <select
                          className="select"
                          value={allowedStudentSessions.includes(Number(enrForm.total_sessions)) ? String(enrForm.total_sessions) : String(allowedStudentSessions[0])}
                          onChange={(e) => applyAutoCourseVars(matchedStudentCurr.name, enrForm.class_format, Number(e.target.value))}
                        >
                          {allowedStudentSessions.map((s) => (
                            <option key={s} value={s}>{s} buổi</option>
                          ))}
                        </select>
                      ) : (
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
                      )}
                    </div>
                  </div>

                  {matchedStudentCurr && (
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 8,
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: 'var(--bg-surface)',
                        fontSize: 13,
                      }}
                    >
                      <div>
                        Khóa học tự động: <strong style={{ color: 'var(--primary)' }}>{enrForm.course_name}</strong> •{' '}
                        <strong>{enrForm.total_sessions} buổi</strong> • Đơn giá: <strong>{formatMoney(enrForm.fee_per_session)}/tiết</strong>
                      </div>
                      <div style={{ fontWeight: 800, fontSize: 14, color: 'var(--primary)' }}>
                        Học phí: {formatMoney(enrForm.tuition_fee)}
                      </div>
                    </div>
                  )}
                  {autoNotice && <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>ℹ️ {autoNotice}</div>}
                </div>

                {/* Khối định nghĩa học viên nhóm: Mở nhóm mới vs Ghép xen vào nhóm đang học */}
                {studentIsGroup && (
                  <div
                    className="field field-full"
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      background: 'var(--bg-subtle)',
                      border: '1px solid var(--border-color)',
                      display: 'grid',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                      <strong style={{ fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <Users size={15} /> Xếp lớp Nhóm ({enrForm.class_format})
                      </strong>
                      <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        Vào sau vẫn tính đủ gói {enrForm.total_sessions} buổi riêng của HV từ ngày vào
                      </span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 8 }}>
                      {[
                        ['new', 'Mở nhóm mới', 'Tạo nhóm mới bắt đầu từ ngày khai giảng'],
                        ['join_existing', 'Ghép xen vào nhóm đang học', 'Nhóm đã học vài ngày — vẫn tính đủ số buổi riêng của HV tính lên từ ngày vào'],
                      ].map(([mVal, mTitle, mDesc]) => {
                        const active = groupJoinMode === mVal;
                        return (
                          <button
                            key={mVal}
                            type="button"
                            onClick={() => {
                              setGroupJoinMode(mVal);
                              if (mVal === 'new') {
                                setSelectedGroupKey('');
                                setEnrForm((prev) => ({ ...prev, joined_existing_group: false, group_ref_start_date: '' }));
                              }
                            }}
                            style={{
                              textAlign: 'left',
                              padding: '9px 11px',
                              borderRadius: 9,
                              border: active ? '2px solid var(--primary)' : '1px solid var(--border-strong)',
                              background: active ? 'var(--primary-soft)' : 'var(--bg-surface)',
                              cursor: 'pointer',
                            }}
                          >
                            <div style={{ fontWeight: 700, fontSize: 12.5, color: active ? 'var(--primary)' : 'var(--text-primary)' }}>{mTitle}</div>
                            <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>{mDesc}</div>
                          </button>
                        );
                      })}
                    </div>

                    {groupJoinMode === 'join_existing' && (
                      <div style={{ display: 'grid', gap: 8 }}>
                        <div className="field" style={{ margin: 0 }}>
                          <label>Chọn nhóm đang chạy để ghép học viên vào *</label>
                          <select
                            className="select"
                            value={selectedGroupKey}
                            onChange={(e) => handleSelectRunningGroupForNewStudent(e.target.value)}
                          >
                            <option value="">-- Chọn nhóm đang học ({runningGroups.length} nhóm đang hoạt động) --</option>
                            {runningGroups.map((g) => (
                              <option key={g.groupKey} value={g.groupKey}>
                                {g.class_format} {g.subject} • {formatStudyDays(g.study_days)} ({g.study_time}) • GV {g.teacher_name} {g.room ? `• ${g.room}` : ''} — {g.memberCount} HV (nhóm mở {formatDateVN(g.groupStartDate)}, đã học {g.groupSessionsElapsed}b)
                              </option>
                            ))}
                          </select>
                        </div>

                        {studentJoinPreview && selectedRunningGroup && (
                          <div
                            style={{
                              padding: '10px 12px',
                              borderRadius: 8,
                              background: 'var(--bg-surface)',
                              border: '1px solid var(--primary)',
                              fontSize: 12.5,
                              lineHeight: 1.55,
                            }}
                          >
                            <div>
                              <strong>Ghép vào nhóm:</strong> {selectedRunningGroup.class_format} {selectedRunningGroup.subject} • GV <strong>{selectedRunningGroup.teacher_name}</strong> • Lịch <strong>{formatStudyDays(selectedRunningGroup.study_days)} ({selectedRunningGroup.study_time})</strong>
                            </div>
                            <div style={{ color: 'var(--text-secondary)', marginTop: 2 }}>
                              • Nhóm hiện có <strong>{selectedRunningGroup.memberCount} HV</strong>, đã bắt đầu từ <strong>{formatDateVN(selectedRunningGroup.groupStartDate)}</strong> (đã chạy <strong>{selectedRunningGroup.groupSessionsElapsed} buổi</strong>).
                            </div>
                            <div style={{ color: 'var(--primary)', fontWeight: 600, marginTop: 2 }}>
                              ✓ Học viên mới vào ngày <strong>{formatDateVN(studentJoinPreview.startDate)}</strong> được tính đủ trọn <strong>Gói đầu {studentJoinPreview.totalSessions} buổi</strong> tính lên từ ngày vào → Dự kiến kết thúc gói đầu: <strong>{formatDateVN(studentJoinPreview.expectedEndDate)}</strong>.
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {!matchedStudentCurr && (
                  <>
                    <div className="field field-full">
                      <label>Chọn từ danh mục khóa học (Guitar, Trống, Thanh nhạc, Violin...)</label>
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
                      <label>Tên giáo trình (nhập tay)</label>
                      <input className="input" list="curriculum-options" value={enrForm.curriculum_name} onChange={(e) => setEnrForm({ ...enrForm, curriculum_name: e.target.value })} placeholder="VD: Guitar Đệm hát Cơ bản" />
                      <datalist id="curriculum-options">
                        {(meta?.curriculums || []).map((c) => <option key={c.id} value={c.name} />)}
                      </datalist>
                    </div>
                  </>
                )}

                <div className="field">
                  <label>Bộ môn</label>
                  <select className="select" value={enrForm.subject} onChange={(e) => setEnrForm({ ...enrForm, subject: e.target.value })}>
                    {SUBJECT_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label>Trình độ (tự điền theo giáo trình)</label>
                  <input className="input" list="level-options" value={enrForm.level} onChange={(e) => setEnrForm({ ...enrForm, level: e.target.value })} placeholder="SC1, CB1, TC1, LCM 1..." />
                  <datalist id="level-options">
                    {LEVEL_OPTIONS.map((lv) => <option key={lv} value={lv} />)}
                  </datalist>
                </div>
                <div className="field">
                  <label>Mã khóa học (tự điền)</label>
                  <input className="input" value={enrForm.course_name} onChange={(e) => setEnrForm({ ...enrForm, course_name: e.target.value })} placeholder="VD: SC1 & SC2_N_24b" />
                </div>
                <div className="field">
                  <label>Ngày bắt đầu giáo trình</label>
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
                  <label>Số buổi (tự động hoặc nhập lẻ)</label>
                  <input
                    className="input"
                    type="number"
                    min="1"
                    value={enrForm.total_sessions}
                    onChange={(e) => {
                      const sess = Number(e.target.value) || 1;
                      if (matchedStudentCurr && allowedStudentSessions.includes(sess)) {
                        applyAutoCourseVars(matchedStudentCurr.name, enrForm.class_format, sess);
                      } else {
                        setEnrForm((prev) => ({ ...prev, total_sessions: sess, tuition_fee: sess * (Number(prev.fee_per_session) || 0) }));
                      }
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

                {conflicts.filter((c) => !(studentIsGroup && groupJoinMode === 'join_existing' && isGroupClassFormat(c.class_format))).length > 0 && (
                  <div className="field field-full">
                    <div style={{ padding: '10px 12px', borderRadius: 8, background: 'var(--warning-bg)', color: 'var(--warning-fg)', fontSize: 13 }}>
                      <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <AlertTriangle size={15} /> Phát hiện trùng lịch:
                      </strong>
                      {conflicts
                        .filter((c) => !(studentIsGroup && groupJoinMode === 'join_existing' && isGroupClassFormat(c.class_format)))
                        .map((c) => (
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
  const [enrollMode, setEnrollMode] = useState('full'); // 'full' | 'join_group' | 'custom_sessions'
  const [activeClasses, setActiveClasses] = useState([]);
  const [selectedGroupKey, setSelectedGroupKey] = useState('');
  const [groupRefStartDate, setGroupRefStartDate] = useState('');
  const [courseId, setCourseId] = useState('');
  const [courseNameManual, setCourseNameManual] = useState('');
  const [department, setDepartment] = useState(fixedDept || 'Âm nhạc');
  const [subject, setSubject] = useState('Piano');
  const [classFormat, setClassFormat] = useState('Nhóm');
  const [level, setLevel] = useState('SC1');
  const [curriculumName, setCurriculumName] = useState('HP 1A');
  const [teacherId, setTeacherId] = useState('');
  const [isCustom, setIsCustom] = useState(false);
  const [totalSessions, setTotalSessions] = useState(24);
  const [feePerSession, setFeePerSession] = useState(145833);
  const [tuitionFee, setTuitionFee] = useState(3500000);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [days, setDays] = useState(['2', '4']);
  const [studyTime, setStudyTime] = useState('17:00-18:00');
  const [startDate, setStartDate] = useState(todayISO());
  const [branchId, setBranchId] = useState(1);
  const [room, setRoom] = useState('Phòng Piano 1');
  const [createInvoice, setCreateInvoice] = useState(true);
  const [conflicts, setConflicts] = useState([]);
  const [autoNotice, setAutoNotice] = useState('');

  useEffect(() => {
    if (!open) return;
    apiJson('/api/enrollments?status=Đang%20học')
      .then((res) => setActiveClasses(res.enrollments || []))
      .catch(() => setActiveClasses([]));
  }, [open]);

  const applyAutoVars = (nextCurr, nextFmt, nextSess, modeOverride = enrollMode) => {
    const resolved = resolvePianoCourse({
      curriculumName: nextCurr,
      classFormat: nextFmt,
      sessionsCount: Number(nextSess) || 0,
      dbCourses: meta?.courses || [],
    });
    if (!resolved) {
      setAutoNotice('');
      setCurriculumName(nextCurr);
      setClassFormat(nextFmt);
      if (Number(nextSess) > 0) setTotalSessions(Number(nextSess));
      return;
    }

    const notes = [];
    if (resolved.formatAutoAdjusted) notes.push(`tự chuyển hình thức sang ${resolved.classFormat}`);
    if (resolved.sessionsAutoAdjusted && modeOverride !== 'custom_sessions') notes.push(`tự chọn gói ${resolved.sessionsCount} buổi`);
    setAutoNotice(notes.length ? `Phù hợp trình độ ${resolved.level}: đã ${notes.join(' & ')}.` : '');

    setCurriculumName(resolved.curriculumName);
    setLevel(resolved.level);
    setSubject(resolved.subject);
    setDepartment('Âm nhạc');
    setClassFormat(resolved.classFormat);
    setCourseId(resolved.courseId ? String(resolved.courseId) : '');
    setCourseNameManual(resolved.courseName);
    setFeePerSession(resolved.feePerSession);

    if (modeOverride === 'custom_sessions') {
      const rem = Math.max(1, Number(nextSess) || totalSessions || 1);
      setIsCustom(true);
      setTotalSessions(rem);
      setTuitionFee(rem * resolved.feePerSession);
    } else {
      setIsCustom(false);
      setTotalSessions(resolved.sessionsCount);
      setTuitionFee(resolved.tuitionFee);
    }
  };

  useEffect(() => {
    if (!open) return;
    if (presetEnrollment) {
      setEnrollMode('full');
      setSelectedGroupKey('');
      setGroupRefStartDate('');
      const normFmt = normalizeClassFormat(presetEnrollment.class_format || 'Nhóm', presetEnrollment.level || '');
      const resolved = resolvePianoCourse({
        curriculumName: presetEnrollment.curriculum_name || '',
        classFormat: normFmt,
        sessionsCount: presetEnrollment.total_sessions || 12,
        fallbackLevel: presetEnrollment.level || '',
        dbCourses: meta?.courses || [],
      });
      setAutoNotice('');
      setDepartment(presetEnrollment.department || 'Âm nhạc');
      setTeacherId(presetEnrollment.teacher_id ? String(presetEnrollment.teacher_id) : '');
      setIsCustom(false);
      setDiscountAmount(0);
      setDays(String(presetEnrollment.study_days || '2,4').split(',').map((s) => s.trim()).filter(Boolean));
      setStudyTime(presetEnrollment.study_time || '17:00-18:00');
      setRoom(presetEnrollment.room || 'Phòng Piano 1');
      setBranchId(presetEnrollment.branch_id || 1);
      const suggestedNextStart = presetEnrollment.expected_end_date
        ? nextStudyDateAfter(presetEnrollment.expected_end_date, presetEnrollment.study_days || '2,4')
        : '';
      setStartDate(suggestedNextStart || todayISO());

      if (resolved) {
        setCourseId(resolved.courseId ? String(resolved.courseId) : (presetEnrollment.course_id ? String(presetEnrollment.course_id) : ''));
        setCourseNameManual(resolved.courseName);
        setSubject(resolved.subject);
        setClassFormat(resolved.classFormat);
        setLevel(resolved.level);
        setCurriculumName(resolved.curriculumName || presetEnrollment.curriculum_name || '');
        setTotalSessions(resolved.sessionsCount);
        setFeePerSession(resolved.feePerSession);
        setTuitionFee(resolved.tuitionFee);
      } else {
        setCourseId(presetEnrollment.course_id ? String(presetEnrollment.course_id) : '');
        setCourseNameManual(presetEnrollment.course_name || '');
        setSubject(presetEnrollment.subject || 'Piano');
        setClassFormat(normFmt);
        setLevel(presetEnrollment.level || '');
        setCurriculumName(presetEnrollment.curriculum_name || '');
        const sess = presetEnrollment.total_sessions || 12;
        const fee = presetEnrollment.tuition_fee || 3000000;
        setTotalSessions(sess);
        setFeePerSession(presetEnrollment.fee_per_session || Math.round(fee / Math.max(1, sess)));
        setTuitionFee(fee);
      }
      return;
    }

    // Default fresh enrollment: HP 1A + Nhóm + 24b -> SC1 & SC2_N_24b (3,500,000đ)
    setEnrollMode('full');
    setSelectedGroupKey('');
    setGroupRefStartDate('');
    setIsCustom(false);
    setDiscountAmount(0);
    setStartDate(todayISO());
    const def = resolvePianoCourse({
      curriculumName: 'HP 1A',
      classFormat: 'Nhóm',
      sessionsCount: 24,
      dbCourses: meta?.courses || [],
    });
    setAutoNotice('');
    setCourseId(def?.courseId ? String(def.courseId) : '');
    setCourseNameManual(def?.courseName || 'SC1 & SC2_N_24b');
    setDepartment('Âm nhạc');
    setSubject(def?.subject || 'Piano');
    setClassFormat(def?.classFormat || 'Nhóm');
    setLevel(def?.level || 'SC1');
    setCurriculumName(def?.curriculumName || 'HP 1A');
    setTotalSessions(def?.sessionsCount || 24);
    setFeePerSession(def?.feePerSession || 145833);
    setTuitionFee(def?.tuitionFee || 3500000);
  }, [open, presetEnrollment, meta]);

  useEffect(() => {
    if (!open) return;
    apiJson('/api/enrollments/conflicts', {
      method: 'POST',
      body: {
        student_id: studentId || null,
        teacher_id: teacherId || null,
        room,
        study_days: days.join(','),
        study_time: studyTime,
        start_date: startDate,
        total_sessions: Number(totalSessions) || 12,
        branch_id: branchId || 1,
      },
    })
      .then((res) => setConflicts(res.conflicts || []))
      .catch(() => setConflicts([]));
  }, [open, studentId, teacherId, room, days, studyTime, startDate, totalSessions, branchId]);

  const runningGroups = buildActiveGroupClasses(activeClasses);
  const selectedGroup = runningGroups.find((g) => g.groupKey === selectedGroupKey) || null;

  const applyMode = (nextMode) => {
    setEnrollMode(nextMode);
    if (nextMode === 'custom_sessions') {
      setIsCustom(true);
      setTuitionFee(Math.max(1, Number(totalSessions) || 1) * Number(feePerSession));
    } else if (nextMode === 'join_group') {
      setIsCustom(false);
      // Keep student's own full package sessions & tuition; ensure group format
      const targetFmt = isGroupClassFormat(classFormat) ? classFormat : 'Nhóm';
      if (matchedCurr) {
        applyAutoVars(matchedCurr.name, targetFmt, totalSessions, 'join_group');
      } else {
        setClassFormat(targetFmt);
      }
    } else {
      setIsCustom(false);
      setSelectedGroupKey('');
      setGroupRefStartDate('');
      const course = (meta?.courses || []).find((x) => String(x.id) === courseId);
      if (course) {
        setTotalSessions(course.sessions_count);
        setTuitionFee(course.price);
      }
    }
  };

  const handleJoinRunningGroup = (gKey) => {
    setSelectedGroupKey(gKey);
    const grp = runningGroups.find((g) => g.groupKey === gKey);
    if (!grp) {
      setGroupRefStartDate('');
      return;
    }
    const targetFmt = isGroupClassFormat(grp.class_format) ? grp.class_format : 'Nhóm';
    setDepartment(grp.department || 'Âm nhạc');
    setSubject(grp.subject || 'Piano');
    setClassFormat(targetFmt);
    setTeacherId(grp.teacher_id ? String(grp.teacher_id) : '');
    setDays(String(grp.study_days || '2,4').split(',').map((s) => s.trim()).filter(Boolean));
    setStudyTime(grp.study_time || '17:00-18:00');
    setRoom(grp.room || 'Phòng Piano 1');
    setBranchId(grp.branch_id || 1);
    setGroupRefStartDate(grp.groupStartDate || '');

    // Keep the student's OWN package sessions (NOT the group's remaining sessions!)
    if (matchedCurr) {
      applyAutoVars(matchedCurr.name, targetFmt, totalSessions, enrollMode);
    } else if (grp.course_id && !courseId) {
      const c = (meta?.courses || []).find((x) => Number(x.id) === Number(grp.course_id));
      if (c) {
        setCourseId(String(c.id));
        setCourseNameManual(c.name);
        const per = Math.round(c.price / Math.max(1, c.sessions_count));
        setFeePerSession(per);
        if (enrollMode !== 'custom_sessions') {
          setTotalSessions(c.sessions_count);
          setTuitionFee(c.price);
        }
      }
    }
  };

  const handleSelectCourse = (idStr) => {
    setCourseId(idStr);
    const c = (meta?.courses || []).find((x) => String(x.id) === idStr);
    if (!c) {
      setCourseNameManual('');
      return;
    }
    setCourseNameManual(c.name);
    setDepartment(c.department);
    setSubject(c.subject);
    setClassFormat(c.class_format);
    setLevel(c.level || '');
    const per = Math.round(c.price / Math.max(1, c.sessions_count));
    setFeePerSession(per);
    if (enrollMode === 'custom_sessions') {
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

  const matchedCurr = findCurriculumInfo(curriculumName);
  const allowedFormats = matchedCurr
    ? getAllowedFormatsForCurriculum(matchedCurr.name)
    : CLASS_FORMATS.map((f) => f.value);
  const allowedSessions = matchedCurr
    ? getAllowedSessionsForSelection(matchedCurr.name, classFormat)
    : [8, 12, 24, 30, 57];
  const computedTuition = isCustom || enrollMode === 'custom_sessions' ? Number(totalSessions) * Number(feePerSession) : Number(tuitionFee);
  const finalAmount = Math.max(0, computedTuition - (Number(discountAmount) || 0));

  const joinPlanPreview =
    enrollMode === 'join_group' && selectedGroup
      ? previewMidGroupJoinPlan({
          groupStartDate: selectedGroup.groupStartDate,
          groupSessionsElapsed: selectedGroup.groupSessionsElapsed,
          studyDays: days.join(','),
          joinDate: startDate,
          totalSessions,
        })
      : null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (days.length === 0) {
      toast('Vui lòng chọn ít nhất 1 ngày học trong tuần', 'error');
      return;
    }
    const course = (meta?.courses || []).find((x) => String(x.id) === courseId);
    const baseName = courseNameManual.trim() || (course ? course.name : `${subject} ${classFormat} ${totalSessions}b`);
    const courseName =
      enrollMode === 'custom_sessions' && isCustom
        ? `${baseName} (Gói lẻ ${totalSessions}b)`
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
          is_custom_sessions: isCustom || enrollMode === 'custom_sessions',
          total_sessions: Number(totalSessions),
          fee_per_session: Number(feePerSession),
          tuition_fee: computedTuition,
          discount_amount: Number(discountAmount) || 0,
          study_days: days.join(','),
          study_time: studyTime,
          start_date: startDate,
          branch_id: Number(branchId),
          room,
          joined_existing_group: enrollMode === 'join_group' && Boolean(selectedGroupKey),
          group_ref_start_date: enrollMode === 'join_group' ? groupRefStartDate : '',
          renew_from_enrollment_id: presetEnrollment?.id || null,
          create_invoice: createInvoice,
        },
      });
      const pkgText = res.package_no === 1 ? 'Gói đầu' : `Gói ${res.package_no}`;
      toast(`Đăng ký thành công ${pkgText} — ${courseName} (${formatMoney(res.final_fee)})! Dự kiến KT: ${formatDateVN(res.expected_end_date)}`, 'success');
      onClose();
      onSaved?.();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const isGroupJoin = classFormat === 'Nhóm' || classFormat === '2HV';

  return (
    <ModalDialog open={open} title={presetEnrollment ? `Gia hạn khóa học — ${studentName}` : `Đăng ký khóa học — ${studentName}`} onClose={onClose} maxWidth={820}>
      <form onSubmit={handleSubmit} className="form-grid">
        {/* 3-mode selector: Full new course | Join existing running group (full student sessions) | Custom sessions */}
        <div className="field field-full">
          <label>Hình thức đăng ký khóa học</label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: 8 }}>
            {[
              ['full', 'Khóa mới trọn gói', 'Mở lớp/nhóm mới hoặc cá nhân, tính đủ số buổi từ đầu'],
              ['join_group', 'Ghép xen vào nhóm đang học', 'Nhóm đã học vài ngày — tính đủ số buổi riêng của HV tính lên từ ngày vào'],
              ['custom_sessions', 'Buổi lẻ tùy chỉnh', 'Tự nhập số buổi lẻ theo thỏa thuận (đơn giá × số buổi)'],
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

        {(enrollMode === 'join_group' || enrollMode === 'custom_sessions') && (
          <div className="field field-full" style={{ padding: 12, borderRadius: 10, background: 'var(--bg-subtle)', display: 'grid', gap: 8 }}>
            <label>
              {enrollMode === 'join_group'
                ? 'Chọn nhóm đang học để ghép học viên vào (tự điền GV, thứ, giờ & phòng học)'
                : 'Ghép chung ca nhóm đang chạy (tùy chọn — bỏ trống nếu xếp lịch riêng)'}
            </label>
            <select className="select" value={selectedGroupKey} onChange={(e) => handleJoinRunningGroup(e.target.value)}>
              <option value="">-- Chọn nhóm đang hoạt động ({runningGroups.length} nhóm) --</option>
              {runningGroups.map((g) => (
                <option key={g.groupKey} value={g.groupKey}>
                  {g.class_format} {g.subject} • {formatStudyDays(g.study_days)} ({g.study_time}) • GV {g.teacher_name} {g.room ? `• ${g.room}` : ''} — {g.memberCount} HV (nhóm mở {formatDateVN(g.groupStartDate)}, đã học {g.groupSessionsElapsed}b)
                </option>
              ))}
            </select>
            {joinPlanPreview && selectedGroup ? (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--primary)',
                  fontSize: 12.5,
                  lineHeight: 1.55,
                }}
              >
                <div>
                  <strong>Đang ghép vào:</strong> {selectedGroup.class_format} {selectedGroup.subject} • GV <strong>{selectedGroup.teacher_name}</strong> • {formatStudyDays(selectedGroup.study_days)} ({selectedGroup.study_time})
                </div>
                <div style={{ color: 'var(--text-secondary)', marginTop: 2 }}>
                  • Nhóm hiện có <strong>{selectedGroup.memberCount} HV</strong> ({selectedGroup.members.map((m) => `${m.student_name}: ${m.used_sessions}/${m.total_sessions}b`).join(', ')}) — Nhóm mở từ <strong>{formatDateVN(selectedGroup.groupStartDate)}</strong>.
                </div>
                <div style={{ color: 'var(--primary)', fontWeight: 600, marginTop: 2 }}>
                  ✓ Mặc dù vào sau, HV vẫn được tính đủ <strong>{joinPlanPreview.totalSessions} buổi riêng</strong> bắt đầu từ <strong>{formatDateVN(joinPlanPreview.startDate)}</strong> → Dự kiến hoàn thành: <strong>{formatDateVN(joinPlanPreview.expectedEndDate)}</strong>.
                </div>
              </div>
            ) : (
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {enrollMode === 'join_group'
                  ? 'Khi ghép vào nhóm đã học vài ngày, học viên mới tự kế thừa GV/lịch/phòng của nhóm nhưng số buổi (8/12/24b...) và ngày kết thúc vẫn được tính đủ theo đúng gói riêng của học viên tính lên từ ngày vào.'
                  : 'Chế độ buổi lẻ: tính Học phí = Số buổi tùy chỉnh × Đơn giá/buổi.'}
              </div>
            )}
          </div>
        )}

        {/* Khối nhập 3 trường tự động: Giáo trình + Hình thức lớp + Số buổi */}
        <div
          className="field field-full"
          style={{
            padding: 12,
            borderRadius: 10,
            background: 'var(--primary-soft)',
            border: '1px solid var(--border-strong)',
            display: 'grid',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
            <strong style={{ fontSize: 13, color: 'var(--primary)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Sparkles size={15} /> Nhập 3 trường tự động (Giáo trình • Hình thức lớp • Số buổi)
            </strong>
            {matchedCurr && (
              <span className="badge badge-primary">
                Trình độ: {matchedCurr.level} ({matchedCurr.pricingGroup})
              </span>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
            <div className="field" style={{ margin: 0 }}>
              <label>1. Giáo trình *</label>
              <select
                className="select"
                value={matchedCurr ? matchedCurr.name : '__custom__'}
                onChange={(e) => {
                  if (e.target.value === '__custom__') {
                    setAutoNotice('');
                    setCurriculumName('');
                    setCourseId('');
                    setCourseNameManual('');
                  } else {
                    applyAutoVars(e.target.value, classFormat, totalSessions);
                  }
                }}
              >
                {renderCurriculumOptions()}
                <option value="__custom__">-- Khác (Guitar, Violin, Trống, Thanh nhạc...) --</option>
              </select>
            </div>

            <div className="field" style={{ margin: 0 }}>
              <label>2. Hình thức lớp *</label>
              <select
                className="select"
                value={normalizeClassFormat(classFormat, level)}
                onChange={(e) => {
                  if (matchedCurr) {
                    applyAutoVars(matchedCurr.name, e.target.value, totalSessions);
                  } else {
                    setClassFormat(e.target.value);
                  }
                }}
              >
                {allowedFormats.map((fmt) => (
                  <option key={fmt} value={fmt}>{getFormatLabel(fmt)}</option>
                ))}
              </select>
            </div>

            <div className="field" style={{ margin: 0 }}>
              <label>3. Số buổi *</label>
              {matchedCurr && !isCustom && enrollMode !== 'custom_sessions' ? (
                <select
                  className="select"
                  value={allowedSessions.includes(Number(totalSessions)) ? String(totalSessions) : String(allowedSessions[0])}
                  onChange={(e) => applyAutoVars(matchedCurr.name, classFormat, Number(e.target.value))}
                >
                  {allowedSessions.map((s) => (
                    <option key={s} value={s}>{s} buổi</option>
                  ))}
                </select>
              ) : (
                <input
                  className="input"
                  type="number"
                  min="1"
                  value={totalSessions}
                  onChange={(e) => {
                    const v = Number(e.target.value) || 1;
                    setTotalSessions(v);
                    if (isCustom || enrollMode === 'custom_sessions') setTuitionFee(v * Number(feePerSession));
                  }}
                />
              )}
            </div>
          </div>

          {matchedCurr && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 8,
                padding: '8px 10px',
                borderRadius: 8,
                background: 'var(--bg-surface)',
                fontSize: 13,
              }}
            >
              <div>
                Khóa học tự động: <strong style={{ color: 'var(--primary)' }}>{courseNameManual}</strong> •{' '}
                <strong>{totalSessions} buổi</strong> • Đơn giá: <strong>{formatMoney(feePerSession)}/tiết</strong>
              </div>
              <div style={{ fontWeight: 800, fontSize: 14.5, color: 'var(--primary)' }}>
                Thành tiền: {formatMoney(finalAmount)}
              </div>
            </div>
          )}
          {autoNotice && <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>ℹ️ {autoNotice}</div>}
        </div>

        {!matchedCurr && (
          <>
            <div className="field field-full">
              <label>Chọn khóa học từ danh mục (Guitar, Trống, Thanh nhạc, Violin...)</label>
              <select className="select" value={courseId} onChange={(e) => handleSelectCourse(e.target.value)}>
                <option value="">-- Tự nhập / Khóa buổi lẻ tự chọn --</option>
                {(meta?.courses || []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.subject} | {c.name} ({c.sessions_count}b - {formatMoney(c.price)})
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Giáo trình (nhập tay)</label>
              <input className="input" value={curriculumName} onChange={(e) => setCurriculumName(e.target.value)} placeholder="VD: Guitar Đệm hát Cơ bản" />
            </div>
          </>
        )}

        <div className="field">
          <label>Bộ môn</label>
          <input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Piano, Guitar, Violin..." />
        </div>
        <div className="field">
          <label>Trình độ (tự điền)</label>
          <input className="input" value={level} onChange={(e) => setLevel(e.target.value)} placeholder="SC1, CB1, TC1, LCM 1..." />
        </div>
        <div className="field">
          <label>Mã khóa học (tự điền)</label>
          <input className="input" value={courseNameManual} onChange={(e) => setCourseNameManual(e.target.value)} placeholder="SC1 & SC2_N_24b" />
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
          <label>Mức HP / buổi (đ)</label>
          <input
            className="input"
            type="number"
            step="1000"
            value={feePerSession}
            onChange={(e) => {
              const v = Number(e.target.value) || 0;
              setFeePerSession(v);
              if (isCustom || enrollMode === 'custom_sessions') setTuitionFee(Number(totalSessions) * v);
            }}
          />
        </div>
        <div className="field">
          <label>Tổng học phí (đ)</label>
          <input className="input" type="number" step="1000" value={computedTuition} onChange={(e) => setTuitionFee(Number(e.target.value) || 0)} />
        </div>
        <div className="field">
          <label>Giảm học phí (đ)</label>
          <input className="input" type="number" step="1000" min="0" value={discountAmount} onChange={(e) => setDiscountAmount(Number(e.target.value) || 0)} />
        </div>
        <div className="field">
          <label>Thành tiền sau giảm</label>
          <input className="input" disabled value={formatMoney(finalAmount)} style={{ fontWeight: 700, color: 'var(--primary)' }} />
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
  const [classFormat, setClassFormat] = useState('Nhóm');
  const [level, setLevel] = useState('');
  const [curriculumName, setCurriculumName] = useState('');
  const [status, setStatus] = useState('Đang học');
  const [startDate, setStartDate] = useState('');
  const [totalSessions, setTotalSessions] = useState(12);
  const [syncInvoice, setSyncInvoice] = useState(true);
  const [changeReason, setChangeReason] = useState('');
  const [conflicts, setConflicts] = useState([]);

  useEffect(() => {
    if (!enrollment) return;
    setTeacherId(enrollment.teacher_id ? String(enrollment.teacher_id) : '');
    setDays(String(enrollment.study_days || '2,4').split(',').map((s) => s.trim()).filter(Boolean));
    setStudyTime(enrollment.study_time || '17:00-17:45');
    setRoom(enrollment.room || '');
    setClassFormat(normalizeClassFormat(enrollment.class_format || 'Nhóm', enrollment.level || ''));
    setLevel(enrollment.level || '');
    setCurriculumName(enrollment.curriculum_name || '');
    setStatus(enrollment.status || 'Đang học');
    setStartDate(enrollment.start_date || todayISO());
    setTotalSessions(enrollment.total_sessions || 12);
    setSyncInvoice(true);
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
        start_date: startDate,
        total_sessions: Number(totalSessions) || 12,
        branch_id: enrollment.branch_id || 1,
      },
    })
      .then((res) => setConflicts(res.conflicts || []))
      .catch(() => setConflicts([]));
  }, [enrollment, status, teacherId, room, days, studyTime, startDate, totalSessions]);

  if (!enrollment) return null;

  const toggleDay = (d) => setDays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));

  const matchedEditCurr = findCurriculumInfo(curriculumName);
  const editAllowedFormats = matchedEditCurr
    ? getAllowedFormatsForCurriculum(matchedEditCurr.name)
    : CLASS_FORMATS.map((f) => f.value);
  const editAllowedSessions = matchedEditCurr
    ? getAllowedSessionsForSelection(matchedEditCurr.name, classFormat)
    : [8, 12, 24, 30, 57];

  const resolvedPreview = matchedEditCurr
    ? resolvePianoCourse({
        curriculumName: matchedEditCurr.name,
        classFormat,
        sessionsCount: Number(totalSessions),
        dbCourses: meta?.courses || [],
      })
    : null;

  const previewFinalFee = resolvedPreview
    ? Math.max(0, resolvedPreview.tuitionFee - Number(enrollment.discount_amount || 0))
    : null;
  const courseWillChange =
    resolvedPreview &&
    (resolvedPreview.courseName !== enrollment.course_name ||
      Number(previewFinalFee) !== Number(enrollment.final_fee || 0));

  const submit = async (e) => {
    e.preventDefault();
    if (!days.length) {
      toast('Vui lòng chọn ít nhất 1 ngày học', 'error');
      return;
    }
    try {
      const res = await apiJson(`/api/enrollments/${enrollment.id}`, {
        method: 'PUT',
        body: {
          teacher_id: teacherId || null,
          study_days: days.join(','),
          study_time: studyTime,
          room,
          class_format: resolvedPreview ? resolvedPreview.classFormat : classFormat,
          level: resolvedPreview ? resolvedPreview.level : level,
          curriculum_name: resolvedPreview ? resolvedPreview.curriculumName : curriculumName,
          status,
          start_date: startDate,
          total_sessions: resolvedPreview ? resolvedPreview.sessionsCount : Number(totalSessions),
          auto_upgrade_course: Boolean(resolvedPreview),
          sync_invoice: syncInvoice,
          change_reason: changeReason,
        },
      });
      toast(
        res.invoiceSync?.updated
          ? `Đã cập nhật ${res.enrollment?.course_name} & đồng bộ hóa đơn + Cổng Phụ huynh`
          : 'Đã cập nhật khóa học & lịch sử học viên',
        'success'
      );
      onClose();
      onSaved?.();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  return (
    <ModalDialog open={Boolean(enrollment)} title={`Đổi ca / Đổi ngày / Sửa khóa: ${enrollment.course_name}`} onClose={onClose} maxWidth={760}>
      <form onSubmit={submit} className="form-grid">
        <div
          className="field field-full"
          style={{
            padding: 12,
            borderRadius: 10,
            background: 'var(--primary-soft)',
            border: '1px solid var(--border-strong)',
            display: 'grid',
            gap: 10,
          }}
        >
          <strong style={{ fontSize: 13, color: 'var(--primary)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Sparkles size={15} /> Giáo trình • Hình thức • Số buổi (đổi sẽ tự động nâng khóa &amp; tính lại học phí)
          </strong>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 10 }}>
            <div className="field" style={{ margin: 0 }}>
              <label>Giáo trình</label>
              <select
                className="select"
                value={matchedEditCurr ? matchedEditCurr.name : '__custom__'}
                onChange={(e) => {
                  if (e.target.value === '__custom__') {
                    setCurriculumName('');
                  } else {
                    const nextRes = resolvePianoCourse({
                      curriculumName: e.target.value,
                      classFormat,
                      sessionsCount: totalSessions,
                      dbCourses: meta?.courses || [],
                    });
                    setCurriculumName(e.target.value);
                    if (nextRes) {
                      setClassFormat(nextRes.classFormat);
                      setLevel(nextRes.level);
                      setTotalSessions(nextRes.sessionsCount);
                    }
                  }
                }}
              >
                {renderCurriculumOptions()}
                <option value="__custom__">-- Nhập tay ({curriculumName || 'Khác'}) --</option>
              </select>
            </div>
            <div className="field" style={{ margin: 0 }}>
              <label>Hình thức lớp</label>
              <select
                className="select"
                value={normalizeClassFormat(classFormat, level)}
                onChange={(e) => {
                  const nextFmt = e.target.value;
                  setClassFormat(nextFmt);
                  if (matchedEditCurr) {
                    const nextRes = resolvePianoCourse({
                      curriculumName: matchedEditCurr.name,
                      classFormat: nextFmt,
                      sessionsCount: totalSessions,
                      dbCourses: meta?.courses || [],
                    });
                    if (nextRes) setTotalSessions(nextRes.sessionsCount);
                  }
                }}
              >
                {editAllowedFormats.map((fmt) => (
                  <option key={fmt} value={fmt}>{getFormatLabel(fmt)}</option>
                ))}
              </select>
            </div>
            <div className="field" style={{ margin: 0 }}>
              <label>Tổng số buổi</label>
              {matchedEditCurr ? (
                <select
                  className="select"
                  value={editAllowedSessions.includes(Number(totalSessions)) ? String(totalSessions) : String(editAllowedSessions[0])}
                  onChange={(e) => setTotalSessions(Number(e.target.value))}
                >
                  {editAllowedSessions.map((s) => (
                    <option key={s} value={s}>{s} buổi</option>
                  ))}
                </select>
              ) : (
                <input className="input" type="number" min="1" value={totalSessions} onChange={(e) => setTotalSessions(Number(e.target.value))} />
              )}
            </div>
          </div>

          {!matchedEditCurr && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div className="field" style={{ margin: 0 }}>
                <label>Tên giáo trình (nhập tay)</label>
                <input className="input" value={curriculumName} onChange={(e) => setCurriculumName(e.target.value)} />
              </div>
              <div className="field" style={{ margin: 0 }}>
                <label>Trình độ</label>
                <input className="input" value={level} onChange={(e) => setLevel(e.target.value)} />
              </div>
            </div>
          )}

          {resolvedPreview && (
            <div style={{ padding: '8px 10px', borderRadius: 8, background: 'var(--bg-surface)', fontSize: 13, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <div>
                Khóa học: <strong style={{ color: 'var(--primary)' }}>{resolvedPreview.courseName}</strong> ({resolvedPreview.level} • {resolvedPreview.classFormat} • {resolvedPreview.sessionsCount}b)
              </div>
              <div>
                Thành tiền: <strong style={{ color: 'var(--primary)' }}>{formatMoney(previewFinalFee)}</strong>
                {courseWillChange && (
                  <span style={{ fontSize: 12, color: 'var(--text-muted)', marginLeft: 6 }}>
                    (cũ: {formatMoney(enrollment.final_fee)})
                  </span>
                )}
              </div>
            </div>
          )}

          {courseWillChange && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
              <input type="checkbox" checked={syncInvoice} onChange={(e) => setSyncInvoice(e.target.checked)} />
              Đồng bộ hóa đơn học phí &amp; Cổng Phụ huynh theo khóa mới
            </label>
          )}
        </div>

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
        <div className="field">
          <label>Ghi chú / Lý do thay đổi</label>
          <input className="input" value={changeReason} onChange={(e) => setChangeReason(e.target.value)} placeholder="VD: Nâng giáo trình lên Adv 2B" />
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

export function FirstPackageRenewalModal({
  open,
  enrollment,
  student,
  onClose,
  onSaved,
  onOpenRenew,
}) {
  const { meta, toast } = useApp();
  const [nextCurriculum, setNextCurriculum] = useState('');
  const [nextFormat, setNextFormat] = useState('Nhóm');
  const [nextSessions, setNextSessions] = useState(24);
  const [nextCourseName, setNextCourseName] = useState('');
  const [nextFee, setNextFee] = useState(0);
  const [renewalStatus, setRenewalStatus] = useState('');
  const [renewalNote, setRenewalNote] = useState('');
  const [customMsg, setCustomMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const studentName = student?.full_name || enrollment?.student_name || '';
  const parentName = student?.parent_name || enrollment?.parent_name || '';
  const parentPhone = student?.parent_phone || enrollment?.parent_phone || '';
  const portalToken = student?.portal_token || enrollment?.portal_token || '';
  const portalUrl =
    typeof window !== 'undefined' && portalToken
      ? `${window.location.origin}/parent/${encodeURIComponent(portalToken)}`
      : '';

  const rebuildMessage = (opts = {}) => {
    if (!enrollment) return '';
    return buildFirstPackageRenewalMessage({
      studentName,
      parentName,
      courseName: enrollment.course_name,
      packageNo: enrollment.package_no || 1,
      usedSessions: enrollment.used_sessions || 0,
      totalSessions: enrollment.total_sessions || 0,
      remainingSessions: enrollment.remaining_sessions || 0,
      startDate: enrollment.start_date || '',
      expectedEndDate: enrollment.expected_end_date || '',
      joinedExistingGroup: Boolean(enrollment.joined_existing_group),
      groupRefStartDate: enrollment.group_ref_start_date || '',
      currentBalance: Number(enrollment.invoice_balance || 0),
      nextCourseName: opts.nextCourseName ?? nextCourseName,
      nextSessions: opts.nextSessions ?? nextSessions,
      nextFee: opts.nextFee ?? nextFee,
      portalUrl,
    });
  };

  useEffect(() => {
    if (!open || !enrollment) return;
    const normFmt = normalizeClassFormat(enrollment.class_format || 'Nhóm', enrollment.level || '');
    const resolved = resolvePianoCourse({
      curriculumName: enrollment.curriculum_name || '',
      classFormat: normFmt,
      sessionsCount: enrollment.total_sessions || 12,
      fallbackLevel: enrollment.level || '',
      dbCourses: meta?.courses || [],
    });
    const initCurr = resolved?.curriculumName || enrollment.curriculum_name || '';
    const initFmt = resolved?.classFormat || normFmt;
    const initSess = resolved?.sessionsCount || enrollment.total_sessions || 12;
    const initCourse = resolved?.courseName || enrollment.course_name || '';
    const initFee = resolved?.tuitionFee || Number(enrollment.final_fee || enrollment.tuition_fee || 0);

    setNextCurriculum(initCurr);
    setNextFormat(initFmt);
    setNextSessions(initSess);
    setNextCourseName(initCourse);
    setNextFee(initFee);
    setRenewalStatus(enrollment.renewal_status || '');
    setRenewalNote(enrollment.renewal_note || '');
    setCustomMsg(
      buildFirstPackageRenewalMessage({
        studentName,
        parentName,
        courseName: enrollment.course_name,
        packageNo: enrollment.package_no || 1,
        usedSessions: enrollment.used_sessions || 0,
        totalSessions: enrollment.total_sessions || 0,
        remainingSessions: enrollment.remaining_sessions || 0,
        startDate: enrollment.start_date || '',
        expectedEndDate: enrollment.expected_end_date || '',
        joinedExistingGroup: Boolean(enrollment.joined_existing_group),
        groupRefStartDate: enrollment.group_ref_start_date || '',
        currentBalance: Number(enrollment.invoice_balance || 0),
        nextCourseName: initCourse,
        nextSessions: initSess,
        nextFee: initFee,
        portalUrl,
      })
    );
  }, [open, enrollment, meta, studentName, parentName, portalUrl]);

  if (!open || !enrollment) return null;

  const matchedNextCurr = findCurriculumInfo(nextCurriculum);
  const allowedNextFormats = matchedNextCurr
    ? getAllowedFormatsForCurriculum(matchedNextCurr.name)
    : CLASS_FORMATS.map((f) => f.value);
  const allowedNextSessions = matchedNextCurr
    ? getAllowedSessionsForSelection(matchedNextCurr.name, nextFormat)
    : [8, 12, 24, 30, 57];

  const applyNextPackageVars = (cName, fmt, sess) => {
    const resolved = resolvePianoCourse({
      curriculumName: cName,
      classFormat: fmt,
      sessionsCount: Number(sess) || 12,
      dbCourses: meta?.courses || [],
    });
    const finalCurr = resolved?.curriculumName || cName;
    const finalFmt = resolved?.classFormat || fmt;
    const finalSess = resolved?.sessionsCount || Number(sess) || 12;
    const finalCourse = resolved?.courseName || enrollment.course_name;
    const finalFee = resolved?.tuitionFee || Number(enrollment.final_fee || 0);

    setNextCurriculum(finalCurr);
    setNextFormat(finalFmt);
    setNextSessions(finalSess);
    setNextCourseName(finalCourse);
    setNextFee(finalFee);
    setCustomMsg(
      rebuildMessage({
        nextCourseName: finalCourse,
        nextSessions: finalSess,
        nextFee: finalFee,
      })
    );
  };

  const saveStatus = async (statusOverride = renewalStatus, noteOverride = renewalNote, toastText = 'Đã cập nhật trạng thái báo gói đầu / gia hạn') => {
    setSaving(true);
    try {
      await apiJson(`/api/enrollments/${enrollment.id}/renewal`, {
        method: 'PATCH',
        body: {
          renewal_status: statusOverride,
          renewal_note: noteOverride,
        },
      });
      setRenewalStatus(statusOverride);
      setRenewalNote(noteOverride);
      toast(toastText, 'success');
      onSaved?.();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const copyAndMarkNotified = async () => {
    copyToClipboard(customMsg, toast, 'Đã sao chép tin nhắn báo khóa học gói đầu');
    const autoNote = renewalNote.trim()
      ? renewalNote.trim()
      : `Đã báo gói tiếp theo: ${nextCourseName} (${nextSessions}b — ${formatMoney(nextFee)})`;
    await saveStatus('notified', autoNote, 'Đã sao chép tin nhắn & đánh dấu Đã báo PH');
  };

  const pkgNo = Number(enrollment.package_no || 1);
  const statusMeta = getRenewalStatusMeta(renewalStatus);

  return (
    <ModalDialog
      open={open}
      title={`${pkgNo === 1 ? 'Báo Khóa học Gói đầu' : `Báo Khóa học Gói ${pkgNo}`} & Hỏi Gia hạn — ${studentName}`}
      onClose={onClose}
      maxWidth={760}
    >
      <div className="form-grid">
        {/* Summary banner */}
        <div
          className="field field-full"
          style={{
            padding: 12,
            borderRadius: 10,
            background: 'var(--bg-subtle)',
            border: '1px solid var(--border-color)',
            display: 'grid',
            gap: 6,
            fontSize: 13,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <span className="badge badge-primary">{pkgNo === 1 ? 'Gói đầu (Gói 1)' : `Gói ${pkgNo}`}</span>
              <strong>{enrollment.course_name}</strong>
              <span className="badge badge-neutral">{enrollment.class_format}</span>
              {Boolean(enrollment.joined_existing_group) && (
                <span className="badge badge-music">Vào ghép nhóm sau</span>
              )}
            </div>
            <span className={`badge ${statusMeta.badgeClass}`}>{statusMeta.label}</span>
          </div>
          <div style={{ color: 'var(--text-secondary)' }}>
            Phụ huynh: <strong>{parentName || '—'}</strong> ({parentPhone || '—'}) • Lịch: {formatStudyDays(enrollment.study_days)} ({enrollment.study_time})
          </div>
          <div>
            Tiến độ riêng của bé: <strong>Đã học {enrollment.used_sessions || 0}/{enrollment.total_sessions} buổi</strong> • Còn{' '}
            <strong style={{ color: Number(enrollment.remaining_sessions) <= 3 ? 'var(--danger-fg)' : 'var(--primary)' }}>
              {enrollment.remaining_sessions} buổi
            </strong>{' '}
            • Bắt đầu: {formatDateVN(enrollment.start_date)} → Dự kiến kết thúc gói: <strong>{formatDateVN(enrollment.expected_end_date)}</strong>
          </div>
          {Boolean(enrollment.joined_existing_group) && enrollment.group_ref_start_date && (
            <div style={{ fontSize: 12, color: 'var(--primary)' }}>
              ℹ️ Bé ghép xen vào nhóm mở từ {formatDateVN(enrollment.group_ref_start_date)}, bắt đầu học từ {formatDateVN(enrollment.start_date)} và được tính đủ {enrollment.total_sessions} buổi riêng.
            </div>
          )}
        </div>

        {/* Next package tuition proposal */}
        <div
          className="field field-full"
          style={{
            padding: 12,
            borderRadius: 10,
            background: 'var(--primary-soft)',
            border: '1px solid var(--border-strong)',
            display: 'grid',
            gap: 10,
          }}
        >
          <strong style={{ fontSize: 13, color: 'var(--primary)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <BellRing size={15} /> Chọn gói đề xuất gia hạn để báo Học phí cho Phụ huynh
          </strong>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
            <div className="field" style={{ margin: 0 }}>
              <label>Giáo trình dự kiến</label>
              <select
                className="select"
                value={matchedNextCurr ? matchedNextCurr.name : '__custom__'}
                onChange={(e) => {
                  if (e.target.value !== '__custom__') {
                    applyNextPackageVars(e.target.value, nextFormat, nextSessions);
                  }
                }}
              >
                {renderCurriculumOptions()}
                <option value="__custom__">-- Giữ nguyên / Tự nhập --</option>
              </select>
            </div>
            <div className="field" style={{ margin: 0 }}>
              <label>Hình thức</label>
              <select
                className="select"
                value={normalizeClassFormat(nextFormat, enrollment.level || '')}
                onChange={(e) => applyNextPackageVars(nextCurriculum, e.target.value, nextSessions)}
              >
                {allowedNextFormats.map((f) => (
                  <option key={f} value={f}>{getFormatLabel(f)}</option>
                ))}
              </select>
            </div>
            <div className="field" style={{ margin: 0 }}>
              <label>Số buổi gói tiếp theo</label>
              <select
                className="select"
                value={allowedNextSessions.includes(Number(nextSessions)) ? String(nextSessions) : String(allowedNextSessions[0])}
                onChange={(e) => applyNextPackageVars(nextCurriculum, nextFormat, Number(e.target.value))}
              >
                {allowedNextSessions.map((s) => (
                  <option key={s} value={s}>{s} buổi</option>
                ))}
              </select>
            </div>
            <div className="field" style={{ margin: 0 }}>
              <label>Học phí dự kiến (đ)</label>
              <input
                className="input"
                type="number"
                step="10000"
                value={nextFee}
                onChange={(e) => {
                  const f = Number(e.target.value) || 0;
                  setNextFee(f);
                  setCustomMsg(rebuildMessage({ nextFee: f }));
                }}
              />
            </div>
          </div>
        </div>

        {/* Message preview */}
        <div className="field field-full">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <label style={{ margin: 0 }}>Nội dung thông báo gửi Phụ huynh (Zalo / SMS)</label>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={saving}
              onClick={copyAndMarkNotified}
            >
              <Copy size={14} /> Copy tin nhắn &amp; Đánh dấu Đã báo PH
            </button>
          </div>
          <textarea
            className="textarea"
            rows={9}
            value={customMsg}
            onChange={(e) => setCustomMsg(e.target.value)}
            style={{ fontSize: 13, lineHeight: 1.55 }}
          />
        </div>

        {/* Parent renewal confirmation tracking */}
        <div className="field field-full" style={{ padding: 12, borderRadius: 10, background: 'var(--bg-subtle)', display: 'grid', gap: 10 }}>
          <label style={{ margin: 0 }}>Trạng thái phản hồi gia hạn của Phụ huynh</label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {[
              ['notified', 'Đã báo gói đầu — Chờ PH'],
              ['renewed', 'PH đồng ý gia hạn'],
              ['declined', 'PH không gia hạn / Tạm ngưng'],
              ['', 'Đặt lại: Chưa báo'],
            ].map(([val, lbl]) => {
              const active = renewalStatus === val;
              return (
                <button
                  key={val || 'none'}
                  type="button"
                  className={`btn btn-sm ${active ? (val === 'renewed' ? 'btn-success' : val === 'declined' ? 'btn-danger' : 'btn-primary') : ''}`}
                  onClick={() => setRenewalStatus(val)}
                >
                  {active && <CheckCircle2 size={13} />} {lbl}
                </button>
              );
            })}
          </div>
          <div className="field" style={{ margin: 0 }}>
            <label>Ghi chú phản hồi của Phụ huynh</label>
            <input
              className="input"
              value={renewalNote}
              onChange={(e) => setRenewalNote(e.target.value)}
              placeholder="VD: Phụ huynh đồng ý đóng tiếp gói 24 buổi, chuyển khoản vào thứ 6..."
            />
          </div>
        </div>

        <div className="modal-footer field-full" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <div>
            {onOpenRenew && (
              <button
                type="button"
                className="btn btn-success"
                onClick={() => {
                  onClose();
                  onOpenRenew(enrollment);
                }}
              >
                <RefreshCw size={14} /> Tạo khóa gia hạn ngay
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn" onClick={onClose}>Đóng</button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={saving}
              onClick={() => saveStatus(renewalStatus, renewalNote)}
            >
              {saving ? 'Đang lưu...' : 'Lưu trạng thái'}
            </button>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
