'use client';

import { useCallback, useEffect, useState } from 'react';
import { Download, Lock, MapPin, Plus, RotateCcw, ShieldCheck, Unlock } from 'lucide-react';
import { AppShell, apiJson, useApp } from '../../components/AppShell';
import { ModalDialog } from '../../components/UiPrimitives';
import { googleMapsUrl, requestBrowserGps } from '../../lib/client-geo';

function AdminContent() {
  const { user, meta, refreshMeta, toast } = useApp();
  const [users, setUsers] = useState([]);
  const [settings, setSettings] = useState(meta?.settings || {});
  const [permState, setPermState] = useState({ catalog: [], effective: { staff: {}, teacher: {} } });
  const [savingPerms, setSavingPerms] = useState(false);
  const [userModal, setUserModal] = useState(undefined);
  const [branchModal, setBranchModal] = useState(false);
  const [editBranch, setEditBranch] = useState(null);

  const load = useCallback(async () => {
    try {
      const [uRes, sRes, pRes] = await Promise.all([
        apiJson('/api/users'),
        apiJson('/api/settings'),
        apiJson('/api/permissions'),
      ]);
      setUsers(uRes.users);
      setSettings(sRes.settings);
      setPermState({
        catalog: pRes.catalog || [],
        effective: pRes.effective || { staff: {}, teacher: {} },
      });
    } catch (err) { toast(err.message, 'error'); }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const toggleRolePerm = (role, key) => {
    setPermState((prev) => ({
      ...prev,
      effective: {
        ...prev.effective,
        [role]: {
          ...(prev.effective[role] || {}),
          [key]: !prev.effective?.[role]?.[key],
        },
      },
    }));
  };

  const saveRolePermissions = async () => {
    setSavingPerms(true);
    try {
      await apiJson('/api/permissions', {
        method: 'PUT',
        body: {
          staff: permState.effective.staff,
          teacher: permState.effective.teacher,
        },
      });
      toast('Đã lưu cấu hình khóa / mở chức năng theo vai trò', 'success');
      await load();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSavingPerms(false);
    }
  };

  const resetRolePermissions = async () => {
    if (!confirm('Khôi phục toàn bộ phân quyền Giáo vụ & Giáo viên về mặc định chuẩn?')) return;
    setSavingPerms(true);
    try {
      await apiJson('/api/permissions', { method: 'PUT', body: { reset: true } });
      toast('Đã khôi phục phân quyền mặc định', 'success');
      await load();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSavingPerms(false);
    }
  };

  const saveSettings = async (e) => {
    e.preventDefault();
    try {
      await apiJson('/api/settings', { method: 'PUT', body: settings });
      toast('Đã lưu thông tin Trung tâm & VietQR', 'success');
      await refreshMeta();
    } catch (err) { toast(err.message, 'error'); }
  };

  return (
    <>
      <div className="grid-2" style={{ marginBottom: 18 }}>
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Tài khoản &amp; Phân quyền</h2>
              <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Admin • Giáo vụ • Giáo viên</span>
            </div>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setUserModal(null)}><Plus size={15} /> Tạo tài khoản</button>
          </div>
          <div className="list-stack">
            {users.map((u) => (
              <div key={u.id} className="list-item">
                <div>
                  <strong>{u.full_name}</strong>{' '}
                  <span className="badge badge-primary">{meta?.rolePermissions?.[u.role]?.label || u.role}</span>{' '}
                  {u.role !== 'admin' && (
                    <span className="badge badge-music">
                      {u.department_scope === 'all' ? 'Âm nhạc' : u.department_scope}
                    </span>
                  )}
                  {u.role !== 'admin' && u.permissions_override && (
                    <span className="badge badge-warning" style={{ marginLeft: 4 }}>Quyền riêng</span>
                  )}
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Tài khoản: <code>{u.username}</code> • {u.active ? 'Đang hoạt động' : 'Đã khóa'}</div>
                </div>
                <div className="row-actions">
                  <button type="button" className="btn btn-sm" onClick={() => setUserModal(u)}>Sửa</button>
                  {u.id !== user.id && (
                    <button type="button" className="btn btn-sm btn-danger" onClick={async () => { if (confirm('Xóa tài khoản?')) { await apiJson(`/api/users/${u.id}`, { method: 'DELETE' }); load(); } }}>Xóa</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Cơ sở Trung tâm &amp; Xuất dữ liệu</h2>
            <button type="button" className="btn btn-sm" onClick={() => setBranchModal(true)}><Plus size={15} /> Thêm cơ sở</button>
          </div>
          <div className="list-stack" style={{ marginBottom: 18 }}>
            {(meta?.branches || []).map((b) => (
              <div key={b.id} className="list-item">
                <div>
                  <strong>{b.name}</strong>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {b.address || '—'} • QR: <code>{b.qr_secret}</code>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                    {b.latitude != null && b.longitude != null ? (
                      <>
                        GPS: <code>{b.latitude}, {b.longitude}</code> (Bán kính {b.gps_radius_m}m • {b.strict_gps ? 'Bắt buộc GPS' : 'Cảnh báo nếu xa'}){' '}
                        <a href={googleMapsUrl(b.latitude, b.longitude)} target="_blank" rel="noopener noreferrer">Bản đồ</a>
                      </>
                    ) : (
                      <span style={{ color: 'var(--warning-fg)' }}>Chưa ghim tọa độ GPS cơ sở</span>
                    )}
                  </div>
                </div>
                <button type="button" className="btn btn-sm" onClick={() => setEditBranch(b)}>
                  <MapPin size={14} /> Cấu hình GPS
                </button>
              </div>
            ))}
          </div>

          <h3 style={{ fontSize: 15, margin: '12px 0 8px' }}>Xuất dữ liệu Báo cáo</h3>
          <div className="row-actions" style={{ marginBottom: 12 }}>
            <a className="btn btn-sm btn-primary" href="/api/export/xlsx"><Download size={15} /> Xuất báo cáo đẹp (.xlsx)</a>
            <a className="btn btn-sm" href="/api/export/students"><Download size={15} /> CSV Học viên</a>
            <a className="btn btn-sm" href="/api/export/invoices"><Download size={15} /> CSV Học phí</a>
            <a className="btn btn-sm" href="/api/export/attendance"><Download size={15} /> CSV Điểm danh</a>
          </div>

          <h3 style={{ fontSize: 15, margin: '12px 0 6px' }}>Tải File mẫu Import tách riêng từng Module (.xlsx)</h3>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '0 0 8px' }}>
            Mỗi module có file riêng 1 sheet gọn gàng, có ô chọn lịch ngày (dd/mm/yyyy) &amp; khung giờ chuẩn để không lỗi định dạng.
          </p>
          <div className="row-actions">
            <a className="btn btn-sm" href="/api/export/template?module=students"><Download size={14} /> Mẫu Học viên</a>
            <a className="btn btn-sm" href="/api/export/template?module=courses"><Download size={14} /> Mẫu Khóa học</a>
            <a className="btn btn-sm" href="/api/export/template?module=teachers"><Download size={14} /> Mẫu Giáo viên</a>
            <a className="btn btn-sm" href="/api/export/template?module=curriculums"><Download size={14} /> Mẫu Kho Giáo trình</a>
            <a className="btn btn-sm" href="/api/export/template?module=holidays"><Download size={14} /> Mẫu Ngày lễ nghỉ</a>
            <a className="btn btn-sm" href="/api/export/template?module=leads"><Download size={14} /> Mẫu Khách học thử</a>
          </div>
        </section>
      </div>

      <section className="card" style={{ marginBottom: 18 }}>
        <div className="card-header">
          <div>
            <h2 className="card-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <ShieldCheck size={18} /> Toàn quyền Admin — Khóa / Mở chức năng theo Vai trò
            </h2>
            <span style={{ display: 'block', fontSize: 13, color: 'var(--text-muted)' }}>
              Admin luôn giữ toàn quyền hệ thống. Bấm từng nút để khóa hoặc mở chức năng cho Giáo vụ &amp; Giáo viên (hoặc tùy chỉnh riêng từng tài khoản ở nút Sửa phía trên).
            </span>
          </div>
          <div className="row-actions">
            <button type="button" className="btn btn-sm" disabled={savingPerms} onClick={resetRolePermissions}>
              <RotateCcw size={14} /> Mặc định chuẩn
            </button>
            <button type="button" className="btn btn-sm btn-primary" disabled={savingPerms} onClick={saveRolePermissions}>
              {savingPerms ? 'Đang lưu...' : 'Lưu phân quyền'}
            </button>
          </div>
        </div>
        <div className="table-wrap">
          <table className="data-table responsive-table">
            <thead>
              <tr>
                <th>Chức năng hệ thống</th>
                <th style={{ textAlign: 'center', width: 130 }}>Admin</th>
                <th style={{ textAlign: 'center', width: 150 }}>Giáo vụ</th>
                <th style={{ textAlign: 'center', width: 150 }}>Giáo viên</th>
              </tr>
            </thead>
            <tbody>
              {(permState.catalog || []).map((item) => {
                const staffOn = Boolean(permState.effective?.staff?.[item.key]);
                const teacherOn = Boolean(permState.effective?.teacher?.[item.key]);
                return (
                  <tr key={item.key}>
                    <td data-label="Chức năng">
                      <strong>{item.label}</strong>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{item.desc}</div>
                    </td>
                    <td data-label="Admin" style={{ textAlign: 'center' }}>
                      <span className="badge badge-success">Toàn quyền</span>
                    </td>
                    <td data-label="Giáo vụ" style={{ textAlign: 'center' }}>
                      <button
                        type="button"
                        className={`btn btn-sm ${staffOn ? 'btn-success' : ''}`}
                        onClick={() => toggleRolePerm('staff', item.key)}
                        style={{ minWidth: 108, justifyContent: 'center' }}
                      >
                        {staffOn ? <><Unlock size={13} /> Đang mở</> : <><Lock size={13} /> Đã khóa</>}
                      </button>
                    </td>
                    <td data-label="Giáo viên" style={{ textAlign: 'center' }}>
                      <button
                        type="button"
                        className={`btn btn-sm ${teacherOn ? 'btn-success' : ''}`}
                        onClick={() => toggleRolePerm('teacher', item.key)}
                        style={{ minWidth: 108, justifyContent: 'center' }}
                      >
                        {teacherOn ? <><Unlock size={13} /> Đang mở</> : <><Lock size={13} /> Đã khóa</>}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Cấu hình Trung tâm &amp; Tài khoản VietQR nhận học phí</h2>
            <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Tự động hiển thị mã QR chuyển khoản trên Biên lai và Cổng Phụ huynh</span>
          </div>
        </div>
        <form onSubmit={saveSettings} className="form-grid">
          <div className="field"><label>Tên Trung tâm</label><input className="input" value={settings.center_name || ''} onChange={(e) => setSettings({ ...settings, center_name: e.target.value })} /></div>
          <div className="field"><label>Mô tả ngắn</label><input className="input" value={settings.center_subtitle || ''} onChange={(e) => setSettings({ ...settings, center_subtitle: e.target.value })} /></div>
          <div className="field">
            <label>Ngân hàng nhận học phí</label>
            <select className="select" value={settings.bank_code || 'MB'} onChange={(e) => setSettings({ ...settings, bank_code: e.target.value })}>
              {(meta?.supportedBanks || []).map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}
            </select>
          </div>
          <div className="field"><label>Số tài khoản ngân hàng</label><input className="input" value={settings.bank_account || ''} onChange={(e) => setSettings({ ...settings, bank_account: e.target.value })} /></div>
          <div className="field field-full"><label>Tên chủ tài khoản</label><input className="input" value={settings.bank_account_name || ''} onChange={(e) => setSettings({ ...settings, bank_account_name: e.target.value })} /></div>
          <div className="field field-full"><button type="submit" className="btn btn-primary" style={{ width: 'fit-content' }}>Lưu cấu hình</button></div>
        </form>
      </section>

      <UserFormModal
        userObj={userModal}
        permCatalog={permState.catalog}
        roleEffective={permState.effective}
        onClose={() => setUserModal(undefined)}
        onSaved={load}
      />
      <BranchModal
        open={branchModal || Boolean(editBranch)}
        branch={editBranch}
        onClose={() => { setBranchModal(false); setEditBranch(null); }}
        onSaved={async () => { await refreshMeta(); load(); }}
      />
    </>
  );
}

function UserFormModal({ userObj, permCatalog = [], roleEffective = {}, onClose, onSaved }) {
  const { meta, toast } = useApp();
  const open = userObj !== undefined;
  const isEdit = Boolean(userObj);
  const [form, setForm] = useState({ username: '', full_name: '', role: 'staff', department_scope: 'Âm nhạc', teacher_id: '', password: '', active: true });
  const [useCustomPerms, setUseCustomPerms] = useState(false);
  const [customPerms, setCustomPerms] = useState({});

  useEffect(() => {
    if (userObj) {
      setForm({
        username: userObj.username,
        full_name: userObj.full_name,
        role: userObj.role,
        department_scope: userObj.department_scope || (userObj.role === 'admin' ? 'all' : 'Âm nhạc'),
        teacher_id: userObj.teacher_id || '',
        password: '',
        active: Boolean(userObj.active),
      });
      const hasOverride = Boolean(userObj.permissions_override && Object.keys(userObj.permissions_override).length > 0);
      setUseCustomPerms(hasOverride);
      setCustomPerms({ ...(userObj.effective_permissions || roleEffective[userObj.role] || {}) });
    } else {
      setForm({ username: '', full_name: '', role: 'staff', department_scope: 'Âm nhạc', teacher_id: '', password: '', active: true });
      setUseCustomPerms(false);
      setCustomPerms({ ...(roleEffective.staff || {}) });
    }
  }, [userObj, roleEffective]);

  if (!open) return null;
  const submit = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        ...form,
        department_scope: form.role === 'admin' ? 'all' : form.department_scope,
        permissions_override: form.role === 'admin' || !useCustomPerms ? null : customPerms,
      };
      if (isEdit) await apiJson(`/api/users/${userObj.id}`, { method: 'PUT', body: payload });
      else await apiJson('/api/users', { method: 'POST', body: payload });
      toast(isEdit ? 'Đã cập nhật tài khoản & phân quyền' : 'Đã tạo tài khoản mới', 'success');
      onClose();
      onSaved();
    } catch (err) { toast(err.message, 'error'); }
  };

  return (
    <ModalDialog open={open} title={isEdit ? `Sửa: ${userObj.username}` : 'Tạo tài khoản mới'} onClose={onClose} maxWidth={620}>
      <form onSubmit={submit} className="form-grid">
        {!isEdit && <div className="field"><label>Tên đăng nhập *</label><input className="input" required value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} /></div>}
        <div className="field"><label>Họ và tên *</label><input className="input" required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></div>
        <div className="field">
          <label>Quyền hạn</label>
          <select
            className="select"
            value={form.role}
            onChange={(e) => {
              const r = e.target.value;
              setForm({ ...form, role: r, department_scope: r === 'admin' ? 'all' : (form.department_scope === 'all' ? 'Âm nhạc' : form.department_scope) });
              if (!useCustomPerms) setCustomPerms({ ...(roleEffective[r] || {}) });
            }}
          >
            <option value="admin">Admin (Quản lý chung)</option>
            <option value="staff">Giáo vụ</option>
            <option value="teacher">Giáo viên</option>
          </select>
        </div>
        <div className="field">
          <label>Phân hệ phụ trách</label>
          <select className="select" disabled={form.role === 'admin'} value={form.role === 'admin' ? 'all' : 'Âm nhạc'} onChange={(e) => setForm({ ...form, department_scope: e.target.value })}>
            {form.role === 'admin' && <option value="all">Toàn trung tâm (Âm nhạc)</option>}
            <option value="Âm nhạc">Âm nhạc</option>
          </select>
        </div>
        <div className="field"><label>Gắn Giáo viên</label><select className="select" value={form.teacher_id} onChange={(e) => setForm({ ...form, teacher_id: e.target.value })}><option value="">-- Không --</option>{(meta?.teachers || []).map((t) => <option key={t.id} value={t.id}>{t.short_name}</option>)}</select></div>
        <div className="field"><label>{isEdit ? 'Mật khẩu mới (bỏ trống nếu giữ)' : 'Mật khẩu *'}</label><input className="input" type="password" required={!isEdit} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></div>
        {isEdit && (
          <div className="field field-full">
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
              Cho phép tài khoản hoạt động (bỏ tích để khóa đăng nhập)
            </label>
          </div>
        )}
        {form.role !== 'admin' && permCatalog.length > 0 && (
          <div className="field field-full" style={{ padding: 12, borderRadius: 10, background: 'var(--bg-subtle)' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={useCustomPerms}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setUseCustomPerms(checked);
                  if (checked) setCustomPerms((prev) => ({ ...(roleEffective[form.role] || {}), ...prev }));
                }}
              />
              Khóa / mở chức năng riêng cho tài khoản này (ghi đè quy tắc chung của vai trò)
            </label>
            {useCustomPerms && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 8, marginTop: 10 }}>
                {permCatalog.map((item) => (
                  <label key={item.key} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
                    <input
                      type="checkbox"
                      checked={Boolean(customPerms[item.key])}
                      onChange={(e) => setCustomPerms((prev) => ({ ...prev, [item.key]: e.target.checked }))}
                    />
                    {item.label}
                  </label>
                ))}
              </div>
            )}
          </div>
        )}
        <div className="modal-footer field-full">
          <button type="button" className="btn" onClick={onClose}>Hủy</button>
          <button type="submit" className="btn btn-primary">{isEdit ? 'Lưu' : 'Tạo tài khoản'}</button>
        </div>
      </form>
    </ModalDialog>
  );
}

function BranchModal({ open, branch, onClose, onSaved }) {
  const { toast } = useApp();
  const isEdit = Boolean(branch);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [radius, setRadius] = useState(150);
  const [strictGps, setStrictGps] = useState(false);

  useEffect(() => {
    if (branch) {
      setName(branch.name || '');
      setAddress(branch.address || '');
      setPhone(branch.phone || '');
      setLat(branch.latitude ?? '');
      setLng(branch.longitude ?? '');
      setRadius(branch.gps_radius_m || 150);
      setStrictGps(Boolean(branch.strict_gps));
    } else {
      setName(''); setAddress(''); setPhone(''); setLat(''); setLng(''); setRadius(150); setStrictGps(false);
    }
  }, [branch, open]);

  const pinCurrentGps = async () => {
    try {
      const c = await requestBrowserGps();
      setLat(String(c.latitude));
      setLng(String(c.longitude));
      toast(`Đã lấy tọa độ hiện tại (±${c.accuracy_m}m)`, 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    try {
      const payload = { name, address, phone, latitude: lat, longitude: lng, gps_radius_m: radius, strict_gps: strictGps };
      if (isEdit) {
        await apiJson(`/api/branches/${branch.id}`, { method: 'PUT', body: payload });
        toast('Đã cập nhật cơ sở & tọa độ GPS', 'success');
      } else {
        await apiJson('/api/branches', { method: 'POST', body: payload });
        toast('Đã thêm cơ sở mới', 'success');
      }
      onClose();
      onSaved();
    } catch (err) { toast(err.message, 'error'); }
  };

  return (
    <ModalDialog open={open} title={isEdit ? `Cấu hình GPS: ${branch.name}` : 'Thêm cơ sở mới'} onClose={onClose} maxWidth={520}>
      <form onSubmit={submit} className="form-grid">
        <div className="field field-full"><label>Tên cơ sở *</label><input className="input" required value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="field"><label>Địa chỉ</label><input className="input" value={address} onChange={(e) => setAddress(e.target.value)} /></div>
        <div className="field"><label>Số điện thoại</label><input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
        <div className="field field-full">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <label>Tọa độ GPS cơ sở (Vĩ độ / Kinh độ)</label>
            <button type="button" className="btn btn-sm" onClick={pinCurrentGps}><MapPin size={14} /> Lấy tọa độ hiện tại</button>
          </div>
        </div>
        <div className="field"><label>Vĩ độ (Latitude)</label><input className="input" value={lat} onChange={(e) => setLat(e.target.value)} placeholder="VD: 10.7769" /></div>
        <div className="field"><label>Kinh độ (Longitude)</label><input className="input" value={lng} onChange={(e) => setLng(e.target.value)} placeholder="VD: 106.7009" /></div>
        <div className="field"><label>Bán kính cho phép (mét)</label><input className="input" type="number" min="20" max="5000" value={radius} onChange={(e) => setRadius(Number(e.target.value))} /></div>
        <div className="field" style={{ justifyContent: 'center' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 18 }}>
            <input type="checkbox" checked={strictGps} onChange={(e) => setStrictGps(e.target.checked)} />
            Chặn check-in nếu ngoài phạm vi
          </label>
        </div>
        <div className="modal-footer field-full">
          <button type="button" className="btn" onClick={onClose}>Hủy</button>
          <button type="submit" className="btn btn-primary">{isEdit ? 'Lưu cấu hình GPS' : 'Tạo cơ sở'}</button>
        </div>
      </form>
    </ModalDialog>
  );
}

export default function AdminPage() {
  return (
    <AppShell title="Phân quyền & Cài đặt">
      <AdminContent />
    </AppShell>
  );
}
