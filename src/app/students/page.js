'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowDown, ArrowUp, ArrowUpDown, BellRing, Download, ExternalLink, Filter, Link2, Plus, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { AppShell, apiJson, useApp } from '../../components/AppShell';
import { DeptBadge } from '../../components/UiPrimitives';
import { EditEnrollmentModal, EnrollmentModal, FirstPackageRenewalModal, FlexibleEnrollmentModal, StudentFormModal, copyToClipboard } from '../../components/CenterModals';
import { getRenewalStatusMeta } from '../../../lib/group-classes.mjs';
import { ExcelModuleActions } from '../../components/ExcelModuleActions';
import { PrintPageButton } from '../../components/PrintButton';
import { formatDateVN, formatMoney, formatStudyDays } from '../../lib/format';
import { applyStudentFiltersAndSort, extractStudentFilterOptions, getPrimaryEnrollment } from '../../lib/student-view.mjs';

const EMPTY_FILTERS = {
  birth_year: '',
  gender: '',
  religion: '',
  subject: '',
  class_format: '',
  level: '',
  curriculum: '',
  teacher: '',
  study_days: '',
  has_discount: '',
  remaining_filter: '',
};

function StudentsContent() {
  const { user, toast } = useApp();
  const perms = user.permissions || {};
  const isTeacher = user.role === 'teacher';
  const [students, setStudents] = useState([]);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [sortBy, setSortBy] = useState('id');
  const [sortDir, setSortDir] = useState('desc');
  const [formOpen, setFormOpen] = useState(false);
  const [editStudent, setEditStudent] = useState(null);
  const [enrollTarget, setEnrollTarget] = useState(null);
  const [renewPreset, setRenewPreset] = useState(null);
  const [renewalModalTarget, setRenewalModalTarget] = useState(null);
  const [editEnrTarget, setEditEnrTarget] = useState(null);
  const [flexTarget, setFlexTarget] = useState(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiJson('/api/students');
      setStudents(res.students || []);
    } catch (err) {
      toast(err.message, 'error');
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const filterOptions = useMemo(() => extractStudentFilterOptions(students), [students]);

  const activeFilterCount = useMemo(() => {
    let c = 0;
    if (q.trim()) c += 1;
    if (statusFilter) c += 1;
    for (const val of Object.values(filters)) {
      if (val) c += 1;
    }
    return c;
  }, [q, statusFilter, filters]);

  const handleSort = (field) => {
    if (sortBy === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir('asc');
    }
  };

  const resetAllFilters = () => {
    setQ('');
    setStatusFilter('');
    setFilters(EMPTY_FILTERS);
    setSortBy('id');
    setSortDir('desc');
  };

  const filteredAndSorted = useMemo(() => {
    return applyStudentFiltersAndSort(students, {
      q,
      status: statusFilter,
      ...filters,
      sort_by: sortBy,
      sort_dir: sortDir,
    });
  }, [students, q, statusFilter, filters, sortBy, sortDir]);

  const exportFilteredUrl = useMemo(() => {
    const sp = new URLSearchParams();
    sp.set('filtered', '1');
    if (q.trim()) sp.set('q', q.trim());
    if (statusFilter) sp.set('status', statusFilter);
    for (const [k, v] of Object.entries(filters)) {
      if (v) sp.set(k, v);
    }
    sp.set('sort_by', sortBy);
    sp.set('sort_dir', sortDir);
    return `/api/export/xlsx?${sp.toString()}`;
  }, [q, statusFilter, filters, sortBy, sortDir]);

  const summary = useMemo(() => {
    const total = filteredAndSorted.length;
    const studying = filteredAndSorted.filter((s) => s.status === 'Đang học').length;
    const pausedOrStopped = total - studying;
    let musicCourses = 0;
    let expiringSoon = 0;
    let totalRemaining = 0;
    let totalDebt = 0;

    for (const s of filteredAndSorted) {
      totalDebt += Number(s.debt_balance || 0);
      for (const e of s.enrollments) {
        if (e.status === 'Đang học') {
          if (e.department === 'Âm nhạc') musicCourses += 1;
          totalRemaining += Number(e.remaining_sessions || 0);
          if (e.remaining_sessions <= 3) expiringSoon += 1;
        }
      }
    }
    return { total, studying, pausedOrStopped, musicCourses, expiringSoon, totalRemaining, totalDebt };
  }, [filteredAndSorted]);

  const renderSortBtn = (field, label) => {
    const isActive = sortBy === field;
    return (
      <button
        type="button"
        onClick={() => handleSort(field)}
        style={{
          background: 'none',
          border: 'none',
          padding: 0,
          font: 'inherit',
          fontWeight: 700,
          color: isActive ? 'var(--primary)' : 'inherit',
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 3,
          whiteSpace: 'nowrap',
        }}
        title={`Sắp xếp theo ${label}`}
      >
        {label}
        {isActive ? (sortDir === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />) : <ArrowUpDown size={12} />}
      </button>
    );
  };

  const setFilterField = (key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <>
      {/* Thống kê chi tiết học viên */}
      <div className="grid-kpi" style={{ marginBottom: 16 }}>
        <div className="card kpi-card">
          <span className="kpi-label">Tổng học viên đang hiển thị</span>
          <span className="kpi-value">{summary.total}</span>
          <span className="kpi-sub">Đang học: <strong>{summary.studying}</strong> • Bảo lưu/Nghỉ: <strong>{summary.pausedOrStopped}</strong></span>
        </div>
        <div className="card kpi-card">
          <span className="kpi-label">Tổng số lớp đang học</span>
          <span className="kpi-value">{summary.musicCourses}</span>
          <span className="kpi-sub">Trung tâm Âm nhạc Happy Days</span>
        </div>
        <div className="card kpi-card">
          <span className="kpi-label">Tổng số buổi còn lại</span>
          <span className="kpi-value">{summary.totalRemaining}</span>
          <span className="kpi-sub">Sắp kết khóa (≤3b): <strong style={{ color: summary.expiringSoon ? 'var(--warning-fg)' : 'inherit' }}>{summary.expiringSoon}</strong></span>
        </div>
        {!isTeacher && (
          <div className="card kpi-card">
            <span className="kpi-label">Công nợ đang lọc</span>
            <span className="kpi-value" style={{ color: summary.totalDebt > 0 ? 'var(--danger-fg)' : 'var(--success-fg)' }}>{formatMoney(summary.totalDebt)}</span>
            <span className="kpi-sub">Tổng số dư chưa thanh toán</span>
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">{isTeacher ? `Học viên tôi phụ trách (${filteredAndSorted.length})` : `Bảng Chi tiết Học viên (${filteredAndSorted.length})`}</h2>
            <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              {isTeacher
                ? 'Theo dõi lịch học, tiến độ buổi học và vào ghi nhận xét / lịch sử biểu diễn'
                : 'Bấm tiêu đề cột để sắp xếp (sort), lọc nhanh theo các cột nổi bật và xuất Excel đúng nguyên trạng bảng đang soát'}
            </span>
          </div>
          <div className="row-actions">
            {!isTeacher && <PrintPageButton label="In danh sách" docTitle="Danh-sach-Hoc-vien-Happy-Days" />}
            {!isTeacher && (
              <ExcelModuleActions
                moduleKey="students"
                showTemplate={true}
                showImport={Boolean(perms.canManageStudents)}
                onImported={load}
              />
            )}
            {perms.canExport && (
              <>
                <a className="btn btn-sm btn-success" href={exportFilteredUrl} title="Xuất file Excel đúng theo bộ lọc và thứ tự sắp xếp đang hiển thị">
                  <Download size={15} /> Xuất Excel đang soát ({filteredAndSorted.length})
                </a>
                <a className="btn btn-sm" href="/api/export/xlsx" title="Xuất toàn bộ báo cáo nhiều sheet của trung tâm">
                  <Download size={15} /> Báo cáo tổng (.xlsx)
                </a>
              </>
            )}
            {perms.canManageStudents && (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => {
                  setEditStudent(null);
                  setFormOpen(true);
                }}
              >
                <Plus size={15} /> Thêm học viên
              </button>
            )}
          </div>
        </div>

        {/* Thanh tìm kiếm & sắp xếp nhanh */}
        <div className="toolbar" style={{ marginBottom: 10 }}>
          <input
            className="input search-input"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={isTeacher ? 'Tìm tên học viên, mã HV, bộ môn, khóa học...' : 'Tìm tên HV, mã HV, SĐT phụ huynh, bộ môn, giáo trình, giáo viên...'}
          />
          <select className="select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">Tất cả trạng thái HV</option>
            <option value="Đang học">Đang học</option>
            <option value="Bảo lưu">Bảo lưu</option>
            <option value="Đã nghỉ">Đã nghỉ</option>
          </select>
          <select
            className="select"
            value={`${sortBy}:${sortDir}`}
            onChange={(e) => {
              const [f, d] = e.target.value.split(':');
              setSortBy(f);
              setSortDir(d);
            }}
          >
            <option value="id:desc">Sắp xếp: Mới nhất</option>
            <option value="name:asc">Tên học viên (A → Z)</option>
            <option value="code:asc">Mã học viên (tăng dần)</option>
            {!isTeacher && <option value="birth_year:asc">Năm sinh (nhỏ → lớn)</option>}
            {!isTeacher && <option value="birth_year:desc">Năm sinh (lớn → nhỏ)</option>}
            {!isTeacher && <option value="gender:asc">Giới tính (A → Z)</option>}
            {!isTeacher && <option value="religion:asc">Tôn giáo (A → Z)</option>}
            <option value="subject:asc">Bộ môn (A → Z)</option>
            <option value="class_format:asc">Hình thức (A → Z)</option>
            <option value="level:asc">Trình độ (A → Z)</option>
            {!isTeacher && <option value="curriculum:asc">Giáo trình (A → Z)</option>}
            {!isTeacher && <option value="teacher:asc">Giáo viên (A → Z)</option>}
            <option value="study_days:asc">Ngày học (A → Z)</option>
            <option value="remaining:asc">Số buổi còn lại (ít → nhiều)</option>
            <option value="remaining:desc">Số buổi còn lại (nhiều → ít)</option>
            {!isTeacher && <option value="discount:desc">Giảm HP (cao → thấp)</option>}
            <option value="end_date:asc">Dự kiến kết khóa sớm nhất</option>
            {!isTeacher && <option value="debt:desc">Công nợ cao nhất</option>}
          </select>
          <button
            type="button"
            className={`btn btn-sm filter-panel-toggle ${mobileFiltersOpen ? 'btn-primary' : ''}`}
            onClick={() => setMobileFiltersOpen((v) => !v)}
            aria-expanded={mobileFiltersOpen}
          >
            <Filter size={14} /> {mobileFiltersOpen ? 'Ẩn bộ lọc cột' : 'Lọc theo cột'}
            {activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
          </button>
          {(activeFilterCount > 0 || sortBy !== 'id' || sortDir !== 'desc') && (
            <button type="button" className="btn btn-sm" onClick={resetAllFilters}>
              <RotateCcw size={14} /> Đặt lại ({activeFilterCount})
            </button>
          )}
        </div>

        {/* Bộ lọc chi tiết theo các cột highlight */}
        <div
          className={`no-print filter-panel ${mobileFiltersOpen ? '' : 'is-collapsed-mobile'}`}
        >
          <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>
            <Filter size={13} /> {isTeacher ? 'Lọc nhanh theo lớp học:' : 'Lọc nhanh theo cột (soát xong bấm “Xuất Excel đang soát” để xuất đúng danh sách này):'}
          </div>

          {!isTeacher && (
            <>
              <select className="select" value={filters.birth_year} onChange={(e) => setFilterField('birth_year', e.target.value)} aria-label="Lọc theo Năm sinh">
                <option value="">Năm sinh (Tất cả)</option>
                {filterOptions.birth_years.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>

              <select className="select" value={filters.gender} onChange={(e) => setFilterField('gender', e.target.value)} aria-label="Lọc theo Giới tính">
                <option value="">Giới tính (Tất cả)</option>
                {filterOptions.genders.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>

              <select className="select" value={filters.religion} onChange={(e) => setFilterField('religion', e.target.value)} aria-label="Lọc theo Tôn giáo">
                <option value="">Tôn giáo (Tất cả)</option>
                {filterOptions.religions.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </>
          )}

          <select className="select" value={filters.subject} onChange={(e) => setFilterField('subject', e.target.value)} aria-label="Lọc theo Bộ môn">
            <option value="">Bộ môn (Tất cả)</option>
            {filterOptions.subjects.map((v) => <option key={v} value={v}>{v}</option>)}
          </select>

          <select className="select" value={filters.class_format} onChange={(e) => setFilterField('class_format', e.target.value)} aria-label="Lọc theo Hình thức">
            <option value="">Hình thức (Tất cả)</option>
            {filterOptions.class_formats.map((v) => <option key={v} value={v}>{v}</option>)}
          </select>

          <select className="select" value={filters.level} onChange={(e) => setFilterField('level', e.target.value)} aria-label="Lọc theo Trình độ">
            <option value="">Trình độ (Tất cả)</option>
            {filterOptions.levels.map((v) => <option key={v} value={v}>{v}</option>)}
          </select>

          {!isTeacher && (
            <>
              <select className="select" value={filters.curriculum} onChange={(e) => setFilterField('curriculum', e.target.value)} aria-label="Lọc theo Giáo trình">
                <option value="">Giáo trình (Tất cả)</option>
                {filterOptions.curriculums.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>

              <select className="select" value={filters.teacher} onChange={(e) => setFilterField('teacher', e.target.value)} aria-label="Lọc theo Giáo viên">
                <option value="">Giáo viên (Tất cả)</option>
                {filterOptions.teachers.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </>
          )}

          <select className="select" value={filters.study_days} onChange={(e) => setFilterField('study_days', e.target.value)} aria-label="Lọc theo Ngày học">
            <option value="">Ngày học (Tất cả)</option>
            <option value="2">Có Thứ 2</option>
            <option value="3">Có Thứ 3</option>
            <option value="4">Có Thứ 4</option>
            <option value="5">Có Thứ 5</option>
            <option value="6">Có Thứ 6</option>
            <option value="7">Có Thứ 7</option>
            <option value="CN">Có Chủ nhật</option>
            {filterOptions.study_days.map((v) => <option key={v} value={v}>Lịch: {formatStudyDays(v)}</option>)}
          </select>

          <select className="select" value={filters.remaining_filter} onChange={(e) => setFilterField('remaining_filter', e.target.value)} aria-label="Lọc theo Số buổi còn lại">
            <option value="">Số buổi còn lại (Tất cả)</option>
            <option value="0">Hết buổi (0 buổi)</option>
            <option value="lte3">Sắp hết (≤ 3 buổi)</option>
            <option value="gt3">Còn nhiều (&gt; 3 buổi)</option>
          </select>

          {!isTeacher && (
            <select className="select" value={filters.has_discount} onChange={(e) => setFilterField('has_discount', e.target.value)} aria-label="Lọc theo Giảm HP">
              <option value="">Giảm HP (Tất cả)</option>
              <option value="yes">Có giảm HP (&gt; 0đ)</option>
              <option value="no">Không giảm HP (0đ)</option>
            </select>
          )}
        </div>

        {!filteredAndSorted.length ? (
          <div className="empty-state">Không tìm thấy học viên phù hợp với bộ lọc hiện tại.</div>
        ) : (
          <div className="table-wrap">
            <table className="data-table responsive-table">
              <thead>
                <tr>
                  <th style={{ width: 46, textAlign: 'center' }}>STT</th>
                  <th>{renderSortBtn('code', 'Mã')} &amp; {renderSortBtn('name', 'Học viên')}</th>
                  {!isTeacher && <th>{renderSortBtn('birth_year', 'Năm sinh')}</th>}
                  {!isTeacher && <th>{renderSortBtn('gender', 'Giới tính')}</th>}
                  {!isTeacher && <th>{renderSortBtn('religion', 'Tôn giáo')}</th>}
                  {!isTeacher && <th>Phụ huynh / SĐT</th>}
                  <th>{renderSortBtn('subject', 'Bộ môn')}</th>
                  <th>{renderSortBtn('class_format', 'Hình thức')}</th>
                  <th>{renderSortBtn('level', 'Trình độ')}</th>
                  {!isTeacher && <th>{renderSortBtn('curriculum', 'Giáo trình')}</th>}
                  {!isTeacher && <th>{renderSortBtn('teacher', 'Giáo viên')}</th>}
                  <th>{renderSortBtn('study_days', 'Ngày học')}</th>
                  <th>{renderSortBtn('remaining', 'Buổi còn lại')}</th>
                  {!isTeacher && <th>{renderSortBtn('discount', 'Giảm HP')}</th>}
                  {!isTeacher && <th>{renderSortBtn('debt', 'Tài chính')}</th>}
                  <th>{renderSortBtn('status', 'Trạng thái')}</th>
                  <th>{isTeacher ? 'Thao tác' : 'Thao tác & PH'}</th>
                </tr>
              </thead>
              <tbody>
                {filteredAndSorted.map((s, idx) => {
                  const activeEnrs = (s.enrollments || []).filter((e) => e.status === 'Đang học');
                  const activeEnr = getPrimaryEnrollment(s);
                  const extraEnrs = activeEnr ? activeEnrs.filter((e) => e.id !== activeEnr.id) : [];
                  const pct = activeEnr ? Math.round((activeEnr.used_sessions / Math.max(1, activeEnr.total_sessions)) * 100) : 0;
                  const portalPath = `/parent/${encodeURIComponent(s.portal_token)}`;
                  return (
                    <tr key={s.id}>
                      <td data-label="STT" style={{ textAlign: 'center', fontWeight: 700, color: 'var(--text-muted)' }}>
                        {idx + 1}
                      </td>
                      <td data-label="Học viên">
                        <Link href={`/students/${s.id}`} style={{ fontWeight: 700 }}>{s.full_name}</Link>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {s.code}{!isTeacher && s.dob ? ` • ${formatDateVN(s.dob)}` : ''}
                        </div>
                        {s.competitions_certificates && (
                          <div
                            title={s.competitions_certificates}
                            style={{
                              marginTop: 4,
                              fontSize: 11.5,
                              color: 'var(--primary)',
                              maxWidth: 220,
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            🏆 {s.competitions_certificates.split(/\r?\n/)[0]}
                          </div>
                        )}
                      </td>
                      {!isTeacher && (
                        <td data-label="Năm sinh" style={{ whiteSpace: 'nowrap' }}>
                          {s.birth_year || '—'}
                        </td>
                      )}
                      {!isTeacher && (
                        <td data-label="Giới tính" style={{ whiteSpace: 'nowrap' }}>
                          {s.gender || '—'}
                        </td>
                      )}
                      {!isTeacher && (
                        <td data-label="Tôn giáo" style={{ whiteSpace: 'nowrap' }}>
                          {s.religion || 'Không'}
                        </td>
                      )}
                      {!isTeacher && (
                        <td data-label="Phụ huynh">
                          <div>{s.parent_name || '—'}</div>
                          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{s.parent_phone || '—'}</div>
                        </td>
                      )}
                      <td data-label="Bộ môn">
                        {activeEnr ? (
                          <div>
                            <DeptBadge department={activeEnr.department} /> <strong>{activeEnr.subject}</strong>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{activeEnr.course_name}</div>
                            {extraEnrs.length > 0 && (
                              <div style={{ marginTop: 4, display: 'grid', gap: 2 }}>
                                {extraEnrs.map((ex) => (
                                  <div key={ex.id} style={{ fontSize: 11, color: 'var(--primary)', fontWeight: 600 }}>
                                    + {ex.course_name} ({formatStudyDays(ex.study_days)} {ex.study_time} • Còn {ex.remaining_sessions}b)
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="badge badge-neutral">Chưa ĐK</span>
                        )}
                      </td>
                      <td data-label="Hình thức" style={{ whiteSpace: 'nowrap' }}>
                        {activeEnr?.class_format || '—'}
                      </td>
                      <td data-label="Trình độ" style={{ whiteSpace: 'nowrap' }}>
                        {activeEnr?.level || '—'}
                      </td>
                      {!isTeacher && (
                        <td data-label="Giáo trình">
                          <span style={{ fontSize: 12.5 }}>{activeEnr?.curriculum_name || '—'}</span>
                        </td>
                      )}
                      {!isTeacher && (
                        <td data-label="Giáo viên" style={{ whiteSpace: 'nowrap' }}>
                          {activeEnr ? (
                            <>
                              <strong>{activeEnr.teacher_name || '—'}</strong>
                              {activeEnr.room && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{activeEnr.room}</div>}
                            </>
                          ) : '—'}
                        </td>
                      )}
                      <td data-label="Ngày học" style={{ whiteSpace: 'nowrap' }}>
                        {activeEnr ? (
                          <>
                            <div>{formatStudyDays(activeEnr.study_days)}</div>
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{activeEnr.study_time}</div>
                          </>
                        ) : '—'}
                      </td>
                      <td data-label="Buổi còn lại">
                        {activeEnr ? (
                          <>
                            <div style={{ fontSize: 13, fontWeight: 700, color: activeEnr.remaining_sessions <= 3 ? 'var(--warning-fg)' : 'inherit', whiteSpace: 'nowrap' }}>
                              Còn {activeEnr.remaining_sessions}/{activeEnr.total_sessions}b
                            </div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                              KT {formatDateVN(activeEnr.expected_end_date)}
                              {Number(activeEnr.package_no || 1) === 1 && ' • Gói đầu'}
                            </div>
                            <div className="progress-track" style={{ marginTop: 4 }}><div className="progress-fill" style={{ width: `${pct}%` }} /></div>
                            {!isTeacher && activeEnr.renewal_status && (
                              <div style={{ marginTop: 4 }}>
                                <span className={`badge ${getRenewalStatusMeta(activeEnr.renewal_status).badgeClass}`} style={{ fontSize: 10.5 }}>
                                  {getRenewalStatusMeta(activeEnr.renewal_status).shortLabel}
                                </span>
                              </div>
                            )}
                            {extraEnrs.length > 0 && (
                              <div style={{ fontSize: 11, color: 'var(--primary)', marginTop: 4, whiteSpace: 'nowrap' }}>
                                Tổng {activeEnrs.length} khóa: <strong>{activeEnrs.reduce((sum, x) => sum + Number(x.remaining_sessions || 0), 0)}b</strong>
                              </div>
                            )}
                          </>
                        ) : '—'}
                      </td>
                      {!isTeacher && (
                        <td data-label="Giảm HP" style={{ whiteSpace: 'nowrap' }}>
                          {activeEnr && Number(activeEnr.discount_amount || 0) > 0 ? (
                            <span className="badge badge-warning">-{formatMoney(activeEnr.discount_amount)}</span>
                          ) : (
                            <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>0 đ</span>
                          )}
                        </td>
                      )}
                      {!isTeacher && (
                        <td data-label="Tài chính" style={{ whiteSpace: 'nowrap' }}>
                          <div style={{ fontSize: 12 }}>HP: {formatMoney(s.total_billed || activeEnr?.final_fee || 0)}</div>
                          <div style={{ fontSize: 12, fontWeight: 700, color: (s.debt_balance || 0) > 0 ? 'var(--danger-fg)' : 'var(--success-fg)' }}>
                            {(s.debt_balance || 0) > 0 ? `Nợ ${formatMoney(s.debt_balance)}` : 'Đủ HP'}
                          </div>
                        </td>
                      )}
                      <td data-label="Trạng thái">
                        <span className={`badge ${s.status === 'Đang học' ? 'badge-success' : 'badge-warning'}`}>{s.status}</span>
                      </td>
                      <td data-label="Thao tác">
                        <div className="row-actions">
                          <Link href={`/students/${s.id}`} className="btn btn-sm btn-primary">{isTeacher ? 'Xem lớp & Nhận xét' : 'Chi tiết'}</Link>
                          {!isTeacher && s.portal_token && (
                            <>
                              <a href={portalPath} target="_blank" rel="noopener noreferrer" className="btn btn-sm" title="Mở Cổng Phụ huynh">
                                <ExternalLink size={13} /> PH
                              </a>
                              <button
                                type="button"
                                className="btn btn-sm"
                                title="Copy link Cổng phụ huynh"
                                onClick={() => copyToClipboard(`${window.location.origin}${portalPath}`, toast, 'Đã sao chép link Cổng phụ huynh')}
                              >
                                <Link2 size={14} />
                              </button>
                            </>
                          )}
                          {perms.canManageStudents && (
                            <>
                              {activeEnr && (
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  title="Báo khóa học gói đầu & hỏi PH gia hạn"
                                  onClick={() => setRenewalModalTarget({ student: s, enrollment: activeEnr })}
                                >
                                  <BellRing size={13} /> {Number(activeEnr.package_no || 1) === 1 ? 'Báo gói đầu' : 'Gia hạn'}
                                </button>
                              )}
                              {activeEnr && (
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  title="Sửa số buổi, học phí, giáo viên hoặc đổi ca/ngày"
                                  onClick={() => setEditEnrTarget(activeEnr)}
                                >
                                  Sửa khóa
                                </button>
                              )}
                              <button
                                type="button"
                                className="btn btn-sm"
                                style={{ borderColor: 'var(--primary)', color: 'var(--primary)', background: 'var(--primary-soft)' }}
                                title="Sửa động: Thêm học viên vào khóa học có sẵn với số buổi & số tiền/tiết tự do, tự nhảy tính tiền"
                                onClick={() => setFlexTarget(s)}
                              >
                                <SlidersHorizontal size={13} /> Sửa động
                              </button>
                              <button type="button" className="btn btn-sm" onClick={() => { setEditStudent(s); setFormOpen(true); }}>Sửa</button>
                              <button type="button" className="btn btn-sm" onClick={() => { setRenewPreset(null); setEnrollTarget(s); }}>+ Khóa</button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <StudentFormModal open={formOpen} student={editStudent} onClose={() => setFormOpen(false)} onSaved={load} />
        <EnrollmentModal
          open={Boolean(enrollTarget)}
          studentId={enrollTarget?.id}
          studentName={enrollTarget?.full_name}
          presetEnrollment={renewPreset}
          onClose={() => { setEnrollTarget(null); setRenewPreset(null); }}
          onSaved={load}
        />
        <FirstPackageRenewalModal
          open={Boolean(renewalModalTarget)}
          enrollment={renewalModalTarget?.enrollment}
          student={renewalModalTarget?.student}
          onClose={() => setRenewalModalTarget(null)}
          onSaved={load}
          onOpenRenew={(enr) => {
            setRenewPreset(enr);
            setEnrollTarget(renewalModalTarget?.student || null);
          }}
        />
        <EditEnrollmentModal enrollment={editEnrTarget} onClose={() => setEditEnrTarget(null)} onSaved={load} />
        <FlexibleEnrollmentModal
          open={Boolean(flexTarget)}
          studentId={flexTarget?.id}
          studentName={flexTarget?.full_name}
          defaultBranchId={flexTarget?.branch_id || 1}
          onClose={() => setFlexTarget(null)}
          onSaved={load}
        />
      </div>
    </>
  );
}

export default function StudentsPage() {
  return (
    <AppShell title="Quản lý Học viên">
      <StudentsContent />
    </AppShell>
  );
}
