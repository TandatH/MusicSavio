'use client';

import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { AppShell, apiJson, useApp } from '../../components/AppShell';
import { ExcelModuleActions } from '../../components/ExcelModuleActions';
import { DeptBadge, ModalDialog } from '../../components/UiPrimitives';
import { formatDateVN, formatMoney } from '../../lib/format';

function CoursesContent() {
  const { user, refreshMeta, toast } = useApp();
  const perms = user.permissions || {};
  const [tab, setTab] = useState('catalog');
  const [dept, setDept] = useState('');
  const [q, setQ] = useState('');
  const [courses, setCourses] = useState([]);
  const [enrollments, setEnrollments] = useState([]);
  const [modalCourse, setModalCourse] = useState(undefined); // undefined=closed, null=new, obj=edit

  const load = useCallback(async () => {
    try {
      const [cRes, eRes] = await Promise.all([apiJson('/api/courses'), apiJson('/api/enrollments')]);
      setCourses(cRes.courses);
      setEnrollments(eRes.enrollments);
    } catch (err) {
      toast(err.message, 'error');
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const query = q.trim().toLowerCase();
  const filteredCourses = courses.filter((c) => {
    if (dept && c.department !== dept) return false;
    if (query && !`${c.name} ${c.subject} ${c.level} ${c.class_format}`.toLowerCase().includes(query)) return false;
    return true;
  });
  const filteredEnrollments = enrollments.filter((e) => {
    if (dept && e.department !== dept) return false;
    if (query && !`${e.student_name} ${e.course_name} ${e.subject} ${e.teacher_name}`.toLowerCase().includes(query)) return false;
    return true;
  });

  const delCourse = async (id) => {
    if (!confirm('Xóa khóa học này?')) return;
    await apiJson(`/api/courses/${id}`, { method: 'DELETE' });
    toast('Đã xóa khóa học', 'success');
    await refreshMeta();
    load();
  };

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Khóa học Âm nhạc Happy Days</h2>
          <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Bảng giá khóa học chuẩn (Piano, Guitar, Trống, Thanh nhạc, Violin...)</span>
        </div>
        {perms.canManageCourses && (
          <div className="row-actions">
            <ExcelModuleActions
              moduleKey="courses"
              onImported={async () => {
                await refreshMeta();
                await load();
              }}
            />
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setModalCourse(null)}>
              <Plus size={15} /> Thêm khóa học
            </button>
          </div>
        )}
      </div>

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'catalog' ? 'active' : ''}`} onClick={() => setTab('catalog')}>Danh mục khóa học ({filteredCourses.length})</button>
        <button type="button" className={`tab-btn ${tab === 'enrollments' ? 'active' : ''}`} onClick={() => setTab('enrollments')}>Lượt đăng ký ({filteredEnrollments.length})</button>
      </div>

      <div style={{ marginBottom: 14, padding: '10px 14px', borderRadius: 10, background: 'var(--bg-subtle)', fontSize: 13, color: 'var(--text-secondary)' }}>
        <strong>Quy tắc học viên Nhóm vào sau (Ghép xen nhóm đang học):</strong> Khi tạo học viên mới hoặc bấm <code>+ Khóa</code> và chọn <strong>Ghép xen vào nhóm đang học</strong>, học viên tự nhận chung GV, phòng, thứ và giờ của nhóm nhưng <strong>số buổi &amp; ngày kết thúc luôn được tính đủ theo đúng gói buổi riêng của học viên tính lên từ ngày vào học</strong> (không bị trừ các buổi nhóm đã học trước đó).
      </div>

      <div className="toolbar">
        <input className="input search-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Lọc theo tên khóa học, bộ môn (Piano, Guitar, Trống...), trình độ..." />
      </div>

      {tab === 'catalog' ? (
        <div className="table-wrap">
          <table className="data-table responsive-table">
            <thead>
              <tr><th>Phân môn</th><th>Tên khóa học</th><th>Hình thức &amp; Trình độ</th><th>Số buổi</th><th>Học phí</th><th>Đơn giá / buổi</th>{perms.canManageCourses && <th>Thao tác</th>}</tr>
            </thead>
            <tbody>
              {filteredCourses.map((c) => (
                <tr key={c.id}>
                  <td data-label="Phân môn"><DeptBadge department={c.department} /> <strong>{c.subject}</strong></td>
                  <td data-label="Tên khóa"><strong>{c.name}</strong></td>
                  <td data-label="Hình thức">{c.class_format} • {c.level || 'Cơ bản'} ({c.duration_minutes}p)</td>
                  <td data-label="Số buổi">{c.sessions_count} buổi</td>
                  <td data-label="Học phí"><strong>{formatMoney(c.price)}</strong></td>
                  <td data-label="Đơn giá/buổi">{formatMoney(Math.round(c.price / Math.max(1, c.sessions_count)))}</td>
                  {perms.canManageCourses && (
                    <td data-label="Thao tác">
                      <div className="row-actions">
                        <button type="button" className="btn btn-sm" onClick={() => setModalCourse(c)}>Sửa</button>
                        <button type="button" className="btn btn-sm btn-danger" onClick={() => delCourse(c.id)}>Xóa</button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data-table responsive-table">
            <thead>
              <tr><th>Học viên</th><th>Khóa học</th><th>Giáo viên</th><th>Số buổi</th><th>Bắt đầu → Dự kiến KT</th><th>Trạng thái</th></tr>
            </thead>
            <tbody>
              {filteredEnrollments.map((e) => (
                <tr key={e.id}>
                  <td data-label="Học viên"><strong>{e.student_name}</strong><br /><span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{e.branch_name}</span></td>
                  <td data-label="Khóa học"><DeptBadge department={e.department} /> {e.course_name} {e.is_custom_sessions ? <span className="badge badge-neutral">Buổi lẻ</span> : null}</td>
                  <td data-label="Giáo viên">{e.teacher_name || '—'}</td>
                  <td data-label="Số buổi"><strong>{e.used_sessions}/{e.total_sessions}</strong> (Còn {e.remaining_sessions}b • Phép {e.excused_sessions})</td>
                  <td data-label="Thời gian">{formatDateVN(e.start_date)} → <strong>{formatDateVN(e.expected_end_date)}</strong></td>
                  <td data-label="Trạng thái"><span className={`badge ${e.status === 'Đang học' ? 'badge-success' : 'badge-neutral'}`}>{e.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <CourseFormModal
        course={modalCourse}
        onClose={() => setModalCourse(undefined)}
        onSaved={async () => {
          await refreshMeta();
          load();
        }}
      />
    </div>
  );
}

function CourseFormModal({ course, onClose, onSaved }) {
  const { toast } = useApp();
  const open = course !== undefined;
  const isEdit = Boolean(course);
  const [form, setForm] = useState({ name: '', department: 'Âm nhạc', subject: 'Piano', class_format: 'Cá nhân', level: '', sessions_count: 12, price: 3000000, duration_minutes: 60, description: '' });

  useEffect(() => {
    if (course) setForm({ ...course });
    else setForm({ name: '', department: 'Âm nhạc', subject: 'Piano', class_format: 'Cá nhân', level: '', sessions_count: 12, price: 3000000, duration_minutes: 60, description: '' });
  }, [course]);

  if (!open) return null;

  const submit = async (e) => {
    e.preventDefault();
    try {
      if (isEdit) {
        await apiJson(`/api/courses/${course.id}`, { method: 'PUT', body: form });
        toast('Đã cập nhật khóa học', 'success');
      } else {
        await apiJson('/api/courses', { method: 'POST', body: form });
        toast('Đã thêm khóa học mới', 'success');
      }
      onClose();
      onSaved();
    } catch (err) { toast(err.message, 'error'); }
  };

  return (
    <ModalDialog open={open} title={isEdit ? `Sửa: ${course.name}` : 'Thêm khóa học mới'} onClose={onClose}>
      <form onSubmit={submit} className="form-grid">
        <div className="field field-full"><label>Tên khóa học *</label><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
        <div className="field"><label>Bộ môn</label><input className="input" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="Piano, Guitar, Trống, Thanh nhạc, Violin" /></div>
        <div className="field">
          <label>Hình thức</label>
          <select className="select" value={form.class_format} onChange={(e) => setForm({ ...form, class_format: e.target.value })}>
            <option value="Nhóm">Nhóm (N)</option>
            <option value="Cá nhân 30'">Cá nhân 30' (CN 30')</option>
            <option value="Cá nhân 45'">Cá nhân 45' (CN 45')</option>
            <option value="2HV">2HV/60' (2HV)</option>
            <option value="Cá nhân">Cá nhân (chung)</option>
          </select>
        </div>
        <div className="field"><label>Trình độ</label><input className="input" value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })} /></div>
        <div className="field"><label>Số buổi</label><input className="input" type="number" min="1" value={form.sessions_count} onChange={(e) => setForm({ ...form, sessions_count: Number(e.target.value) })} /></div>
        <div className="field"><label>Học phí (đ)</label><input className="input" type="number" step="1000" value={form.price} onChange={(e) => setForm({ ...form, price: Number(e.target.value) })} /></div>
        <div className="field"><label>Thời lượng (phút)</label><input className="input" type="number" value={form.duration_minutes} onChange={(e) => setForm({ ...form, duration_minutes: Number(e.target.value) })} /></div>
        <div className="field field-full"><label>Mô tả</label><input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
        <div className="modal-footer field-full"><button type="submit" className="btn btn-primary">{isEdit ? 'Lưu thay đổi' : 'Tạo khóa học'}</button></div>
      </form>
    </ModalDialog>
  );
}

export default function CoursesPage() {
  return (
    <AppShell title="Quản lý Khóa học">
      <CoursesContent />
    </AppShell>
  );
}
