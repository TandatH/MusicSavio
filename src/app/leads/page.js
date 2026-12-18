'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Trash2, UserPlus } from 'lucide-react';
import { AppShell, apiJson, useApp } from '../../components/AppShell';
import { ExcelModuleActions } from '../../components/ExcelModuleActions';
import { DeptBadge, ModalDialog } from '../../components/UiPrimitives';
import { formatDateVN, formatMoney, todayISO } from '../../lib/format.mjs';

function LeadsAndCmsContent() {
  const { user, toast } = useApp();
  const router = useRouter();
  const isScoped = Boolean(user && user.role !== 'admin' && user.department_scope && user.department_scope !== 'all');
  const [tab, setTab] = useState('leads');
  const [deptFilter, setDeptFilter] = useState('');
  const [leads, setLeads] = useState([]);
  const [cms, setCms] = useState({ intakes: [], posts: [], courses: [] });
  const [openIntake, setOpenIntake] = useState(false);
  const [openPost, setOpenPost] = useState(false);

  const [intakeForm, setIntakeForm] = useState({
    title: '',
    department: isScoped ? user.department_scope : 'Âm nhạc',
    course_id: '',
    start_date: todayISO(),
    format: 'Nhóm nhỏ',
    schedule_text: '',
    status: 'Đang nhận đăng ký',
    note: '',
  });

  const [postForm, setPostForm] = useState({
    title: '',
    department: isScoped ? user.department_scope : 'Chung',
    summary: '',
    body: '',
    published_at: todayISO(),
  });

  const load = useCallback(async () => {
    try {
      const qs = !isScoped && deptFilter ? `?department=${encodeURIComponent(deptFilter)}` : '';
      const [leadRes, cmsRes] = await Promise.all([
        apiJson(`/api/leads${qs}`),
        apiJson('/api/public-cms'),
      ]);
      setLeads(leadRes.leads || []);
      setCms({
        intakes: cmsRes.intakes || [],
        posts: cmsRes.posts || [],
        courses: cmsRes.courses || [],
      });
    } catch (err) {
      toast(err.message, 'error');
    }
  }, [deptFilter, isScoped, toast]);

  useEffect(() => { load(); }, [load]);

  const updateLeadStatus = async (lead, nextStatus) => {
    try {
      await apiJson(`/api/leads/${lead.id}`, {
        method: 'PUT',
        body: { status: nextStatus, assigned_note: lead.assigned_note || '' },
      });
      toast('Đã cập nhật trạng thái tư vấn', 'success');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const convertToStudent = async (lead) => {
    if (!window.confirm(`Chuyển "${lead.name}" (${lead.department}) thành Hồ sơ Học viên chính thức?`)) return;
    try {
      const res = await apiJson(`/api/leads/${lead.id}/convert`, { method: 'POST', body: {} });
      toast(`Đã tạo hồ sơ học viên ${res.student.code}`, 'success');
      router.push(`/students/${res.student.id}`);
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const deleteLead = async (id) => {
    if (!window.confirm('Xóa đăng ký tư vấn này?')) return;
    try {
      await apiJson(`/api/leads/${id}`, { method: 'DELETE' });
      toast('Đã xóa đăng ký', 'info');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const createIntake = async (e) => {
    e.preventDefault();
    try {
      await apiJson('/api/public-cms', {
        method: 'POST',
        body: { kind: 'intake', ...intakeForm },
      });
      toast('Đã đăng lịch khai giảng lên website', 'success');
      setOpenIntake(false);
      setIntakeForm((p) => ({ ...p, title: '', schedule_text: '', note: '' }));
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const createPost = async (e) => {
    e.preventDefault();
    try {
      await apiJson('/api/public-cms', {
        method: 'POST',
        body: { kind: 'post', ...postForm },
      });
      toast('Đã đăng bài viết mới', 'success');
      setOpenPost(false);
      setPostForm((p) => ({ ...p, title: '', summary: '', body: '' }));
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const toggleCourseFlag = async (c, patch) => {
    try {
      await apiJson('/api/public-cms', {
        method: 'PUT',
        body: {
          kind: 'course_visibility',
          id: c.id,
          published: patch.published ?? Boolean(c.published),
          show_tuition: patch.show_tuition ?? Boolean(c.show_tuition),
          featured: patch.featured ?? Boolean(c.featured),
        },
      });
      toast('Đã cập nhật hiển thị khóa học trên web công khai', 'success');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const deleteCmsItem = async (kind, id) => {
    if (!window.confirm('Xác nhận xóa mục này?')) return;
    try {
      await apiJson(`/api/public-cms?kind=${kind}&id=${id}`, { method: 'DELETE' });
      toast('Đã xóa mục nội dung', 'info');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  return (
    <>
      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'leads' ? 'active' : ''}`} onClick={() => setTab('leads')}>
          Khách đăng ký học thử ({leads.length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'intakes' ? 'active' : ''}`} onClick={() => setTab('intakes')}>
          Lịch khai giảng Web ({cms.intakes.length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'courses' ? 'active' : ''}`} onClick={() => setTab('courses')}>
          Hiển thị Khóa học ({cms.courses.length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'posts' ? 'active' : ''}`} onClick={() => setTab('posts')}>
          Tin tức &amp; Sự kiện ({cms.posts.length})
        </button>
      </div>

      {tab === 'leads' && (
        <section className="card">
          <div className="toolbar" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <h2 className="card-title">Danh sách Khách đăng ký học thử từ Website</h2>
            </div>
            <div className="row-actions" style={{ alignItems: 'center' }}>
              <ExcelModuleActions moduleKey="leads" onImported={load} />
              <span className="badge badge-primary">
                {isScoped ? `Phân hệ ${user.department_scope}` : 'Admin xem toàn bộ'}
              </span>
            </div>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Ngày gửi</th>
                  <th>Khách hàng</th>
                  <th>Mảng / Khóa</th>
                  <th>Ghi chú</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {leads.length ? (
                  leads.map((l) => (
                    <tr key={l.id}>
                      <td>{formatDateVN(String(l.created_at || '').slice(0, 10))}</td>
                      <td>
                        <strong>{l.name}</strong>
                        <div style={{ fontSize: 13, color: 'var(--primary)', fontWeight: 700 }}>{l.phone}</div>
                        {l.email && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{l.email}</div>}
                      </td>
                      <td>
                        <DeptBadge department={l.department} />
                        <div style={{ fontSize: 13, marginTop: 4 }}>{l.course_name || 'Chưa chọn khóa cụ thể'}</div>
                        {l.age_note && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Độ tuổi: {l.age_note}</div>}
                      </td>
                      <td style={{ maxWidth: 240, fontSize: 13 }}>{l.note || '—'}</td>
                      <td>
                        <select
                          className="select"
                          style={{ minWidth: 150 }}
                          value={l.status}
                          onChange={(e) => updateLeadStatus(l, e.target.value)}
                        >
                          {['Mới đăng ký', 'Đã liên hệ', 'Đã hẹn học thử', 'Đã ghi danh', 'Không phù hợp'].map((st) => (
                            <option key={st} value={st}>{st}</option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <div className="row-actions">
                          {l.status !== 'Đã ghi danh' && (
                            <button type="button" className="btn btn-sm btn-primary" onClick={() => convertToStudent(l)}>
                              <UserPlus size={14} /> Tạo HV
                            </button>
                          )}
                          <button type="button" className="btn btn-sm btn-danger" onClick={() => deleteLead(l.id)} aria-label="Xóa">
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6}><div className="empty-state">Chưa có đăng ký học thử nào trong phân hệ này.</div></td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'intakes' && (
        <section className="card">
          <div className="toolbar" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
            <h2 className="card-title">Lịch khai giảng hiển thị công khai</h2>
            <button type="button" className="btn btn-primary" onClick={() => setOpenIntake(true)}>
              <Plus size={16} /> Thêm đợt khai giảng
            </button>
          </div>

          <div className="list-stack">
            {cms.intakes.map((i) => (
              <div key={i.id} className="list-item">
                <div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <DeptBadge department={i.department} />
                    <strong>{i.title}</strong>
                    <span className="badge badge-neutral">{formatDateVN(i.start_date)}</span>
                    <span className="badge badge-primary">{i.status}</span>
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
                    {i.format} • {i.schedule_text} {i.note ? `• ${i.note}` : ''}
                  </div>
                </div>
                <button type="button" className="btn btn-sm btn-danger" onClick={() => deleteCmsItem('intake', i.id)}>
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {tab === 'courses' && (
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Bật / tắt hiển thị Khóa học &amp; Học phí trên Website công khai</h2>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Mảng</th>
                  <th>Tên khóa học</th>
                  <th>Học phí nội bộ</th>
                  <th>Công khai Web</th>
                  <th>Hiện giá công khai</th>
                  <th>Nổi bật trang chủ</th>
                </tr>
              </thead>
              <tbody>
                {cms.courses.map((c) => (
                  <tr key={c.id}>
                    <td><DeptBadge department={c.department} /></td>
                    <td><strong>{c.name}</strong><div style={{ fontSize: 12, color: 'var(--text-muted)' }}>/{c.slug}</div></td>
                    <td>{formatMoney(c.price)}</td>
                    <td>
                      <input
                        type="checkbox"
                        checked={Boolean(c.published)}
                        onChange={(e) => toggleCourseFlag(c, { published: e.target.checked })}
                      />
                    </td>
                    <td>
                      <input
                        type="checkbox"
                        checked={Boolean(c.show_tuition)}
                        onChange={(e) => toggleCourseFlag(c, { show_tuition: e.target.checked })}
                      />
                    </td>
                    <td>
                      <input
                        type="checkbox"
                        checked={Boolean(c.featured)}
                        onChange={(e) => toggleCourseFlag(c, { featured: e.target.checked })}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'posts' && (
        <section className="card">
          <div className="toolbar" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
            <h2 className="card-title">Tin tức &amp; Sự kiện công khai</h2>
            <button type="button" className="btn btn-primary" onClick={() => setOpenPost(true)}>
              <Plus size={16} /> Đăng bài viết mới
            </button>
          </div>
          <div className="list-stack">
            {cms.posts.map((p) => (
              <div key={p.id} className="list-item">
                <div>
                  <DeptBadge department={p.department} /> <strong>{p.title}</strong>
                  <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
                    {formatDateVN(p.published_at)} • {p.summary}
                  </div>
                </div>
                <button type="button" className="btn btn-sm btn-danger" onClick={() => deleteCmsItem('post', p.id)}>
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <ModalDialog open={openIntake} title="Thêm đợt khai giảng công khai" onClose={() => setOpenIntake(false)}>
        <form onSubmit={createIntake} className="form-grid">
          <div className="field field-full">
            <label>Tên lớp / đợt khai giảng *</label>
            <input className="input" required value={intakeForm.title} onChange={(e) => setIntakeForm({ ...intakeForm, title: e.target.value })} />
          </div>
          <div className="field">
            <label>Phân hệ</label>
            <input className="input" disabled value="Âm nhạc" />
          </div>
          <div className="field">
            <label>Ngày khai giảng *</label>
            <input className="input" type="date" required value={intakeForm.start_date} onChange={(e) => setIntakeForm({ ...intakeForm, start_date: e.target.value })} />
          </div>
          <div className="field">
            <label>Hình thức</label>
            <input className="input" value={intakeForm.format} onChange={(e) => setIntakeForm({ ...intakeForm, format: e.target.value })} />
          </div>
          <div className="field">
            <label>Lịch học dự kiến</label>
            <input className="input" placeholder="VD: Thứ 3 & 5 • 17:30–18:30" value={intakeForm.schedule_text} onChange={(e) => setIntakeForm({ ...intakeForm, schedule_text: e.target.value })} />
          </div>
          <div className="field">
            <label>Trạng thái</label>
            <select className="select" value={intakeForm.status} onChange={(e) => setIntakeForm({ ...intakeForm, status: e.target.value })}>
              <option value="Đang nhận đăng ký">Đang nhận đăng ký</option>
              <option value="Sắp đầy">Sắp đầy</option>
              <option value="Đã đóng">Đã đóng</option>
            </select>
          </div>
          <div className="field">
            <label>Ghi chú thêm</label>
            <input className="input" value={intakeForm.note} onChange={(e) => setIntakeForm({ ...intakeForm, note: e.target.value })} />
          </div>
          <div className="modal-footer field-full">
            <button type="button" className="btn" onClick={() => setOpenIntake(false)}>Hủy</button>
            <button type="submit" className="btn btn-primary">Đăng lịch khai giảng</button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog open={openPost} title="Đăng bài viết Tin tức / Sự kiện" onClose={() => setOpenPost(false)}>
        <form onSubmit={createPost} className="form-grid" style={{ gridTemplateColumns: '1fr' }}>
          <div className="field">
            <label>Tiêu đề bài viết *</label>
            <input className="input" required value={postForm.title} onChange={(e) => setPostForm({ ...postForm, title: e.target.value })} />
          </div>
          <div className="field">
            <label>Phân mục</label>
            <select className="select" disabled={isScoped} value={postForm.department} onChange={(e) => setPostForm({ ...postForm, department: e.target.value })}>
              <option value="Chung">Chung trung tâm</option>
              <option value="Âm nhạc">Âm nhạc</option>
            </select>
          </div>
          <div className="field">
            <label>Tóm tắt ngắn</label>
            <input className="input" value={postForm.summary} onChange={(e) => setPostForm({ ...postForm, summary: e.target.value })} />
          </div>
          <div className="field">
            <label>Nội dung bài viết *</label>
            <textarea className="textarea" style={{ minHeight: 140 }} required value={postForm.body} onChange={(e) => setPostForm({ ...postForm, body: e.target.value })} />
          </div>
          <div className="modal-footer">
            <button type="button" className="btn" onClick={() => setOpenPost(false)}>Hủy</button>
            <button type="submit" className="btn btn-primary">Đăng bài</button>
          </div>
        </form>
      </ModalDialog>
    </>
  );
}

export default function LeadsAndCmsPage() {
  return (
    <AppShell title="Khách học thử & Nội dung Web">
      <LeadsAndCmsContent />
    </AppShell>
  );
}
