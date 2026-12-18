'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { BellRing, ExternalLink, Link2 } from 'lucide-react';
import { AppShell, apiJson, useApp } from '../../components/AppShell';
import { AttendanceBadge, DeptBadge } from '../../components/UiPrimitives';
import { EnrollmentModal, FirstPackageRenewalModal, ReceiptModal } from '../../components/CenterModals';
import { getRenewalStatusMeta } from '../../../lib/group-classes.mjs';
import { formatDateVN, formatMoney } from '../../lib/format';

function DashboardContent() {
  const { user, toast } = useApp();
  const isTeacher = user.role === 'teacher';
  const [data, setData] = useState(null);
  const [receiptInvoiceId, setReceiptInvoiceId] = useState(null);
  const [renewalTarget, setRenewalTarget] = useState(null);
  const [renewCourseTarget, setRenewCourseTarget] = useState(null);
  const [showAllFirstPkg, setShowAllFirstPkg] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiJson('/api/dashboard');
      setData(res);
    } catch (err) {
      toast(err.message, 'error');
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const markAttendance = async (enrollmentId, sessionDate, status) => {
    try {
      await apiJson('/api/attendance', {
        method: 'POST',
        body: { enrollment_id: enrollmentId, session_date: sessionDate, status },
      });
      toast('Đã cập nhật điểm danh', 'success');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  if (!data) {
    return <div className="boot-loader" style={{ minHeight: 260 }}><div className="spinner" /></div>;
  }

  const { stats, expiringAlerts, firstPackageNotices = [], todaySessions, lowStockCurriculums, financeSummary, subjectBreakdown, today } = data;
  const maxSubj = Math.max(1, ...(subjectBreakdown || []).map((s) => s.count));
  const revTotal = Math.max(1, (financeSummary?.musicRev || 0) + (financeSummary?.otherRev || 0));
  const visibleFirstPackages = showAllFirstPkg
    ? firstPackageNotices
    : firstPackageNotices.filter((e) => e.remaining_sessions <= 5 || Boolean(e.renewal_status)).slice(0, 8);
  const displayFirstPackages = visibleFirstPackages.length > 0 ? visibleFirstPackages : firstPackageNotices.slice(0, 6);

  return (
    <>
      <div className="toolbar" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
        <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-secondary)' }}>
          {isTeacher ? `Lớp phụ trách của ${user.full_name}` : 'Trung tâm Âm nhạc Happy Days'}
        </div>
        <div className="row-actions">
          {isTeacher && <Link href="/checkin" className="btn btn-sm btn-primary">Quét QR Check-in</Link>}
          <Link href="/schedule" className="btn btn-sm">Lịch &amp; Điểm danh</Link>
          <Link href="/students" className="btn btn-sm">{isTeacher ? 'Học viên của tôi' : 'Danh sách HV / Nút tắt PH'}</Link>
          {!isTeacher && <Link href="/leads" className="btn btn-sm">Khách học thử (Web)</Link>}
          <Link href="/reviews" className="btn btn-sm btn-primary">Nhập Nhận xét Học viên</Link>
        </div>
      </div>

      <div className="grid-kpi">
        <div className="card kpi-card">
          <span className="kpi-label">Học viên đang học</span>
          <span className="kpi-value">{stats.totalStudents}</span>
          <span className="kpi-sub">
            {isTeacher
              ? `${stats.activeEnrollments} lớp đang phụ trách`
              : `${stats.activeEnrollments} khóa đang chạy${stats.unenrolledStudentsCount > 0 ? ` • ${stats.unenrolledStudentsCount} HV chưa ĐK khóa` : ''}`}
          </span>
        </div>
        <div className="card kpi-card">
          <span className="kpi-label">Ca học hôm nay ({formatDateVN(today)})</span>
          <span className="kpi-value">{stats.todaySessionsCount}</span>
          <span className="kpi-sub">Chạm nhanh để điểm danh buổi học</span>
        </div>
        <div className="card kpi-card">
          <span className="kpi-label">Sắp hết khóa (3–5 ngày / ≤3b)</span>
          <span className="kpi-value" style={{ color: stats.expiringCount ? 'var(--warning-fg)' : 'var(--success-fg)' }}>{stats.expiringCount}</span>
          <span className="kpi-sub">{isTeacher ? 'Theo dõi tiến độ & nhận xét cuối khóa' : 'Cần nhắc gia hạn & gửi báo phí'}</span>
        </div>
        {!isTeacher && financeSummary ? (
          <div className="card kpi-card">
            <span className="kpi-label">Thực thu tháng {today.slice(5, 7)}/{today.slice(0, 4)}</span>
            <span className="kpi-value" style={{ color: 'var(--primary)' }}>{formatMoney(financeSummary.monthCollected)}</span>
            <span className="kpi-sub">Công nợ: <strong style={{ color: 'var(--danger-fg)' }}>{formatMoney(financeSummary.totalDebt)}</strong></span>
          </div>
        ) : !isTeacher ? (
          <div className="card kpi-card">
            <span className="kpi-label">Giáo trình sắp hết kho</span>
            <span className="kpi-value">{stats.lowStockCount}</span>
            <span className="kpi-sub">Tồn kho ≤ 5 cuốn</span>
          </div>
        ) : (
          <div className="card kpi-card">
            <span className="kpi-label">Thao tác nhanh Giáo viên</span>
            <Link href="/reviews" className="btn btn-sm btn-primary" style={{ marginTop: 6 }}>Nhận xét &amp; Biểu diễn HV</Link>
            <span className="kpi-sub">
              {stats.pendingReviewsCount > 0
                ? `${stats.pendingReviewsCount} nhận xét đang chờ Giáo vụ duyệt / sửa`
                : 'Nhập nhận xét gửi Giáo vụ duyệt & điểm danh'}
            </span>
          </div>
        )}
      </div>

      {!isTeacher && stats.pendingReviewsCount > 0 && (
        <div
          className="card"
          style={{
            marginBottom: 16,
            borderColor: 'var(--warning-fg)',
            background: 'var(--warning-bg)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <strong style={{ color: 'var(--warning-fg)' }}>
              Có {stats.pendingReviewsCount} nhận xét học viên từ Giáo viên đang chờ Giáo vụ duyệt
            </strong>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
              Nhận xét chỉ hiển thị bên Cổng Phụ Huynh sau khi Giáo vụ kiểm tra và bấm duyệt.
            </div>
          </div>
          <Link href="/reviews?status=pending" className="btn btn-sm btn-primary">
            Kiểm tra &amp; Duyệt ngay
          </Link>
        </div>
      )}

      {/* Analytics Row: hidden for teacher per requirement (không cần phân bổ môn học) */}
      {!isTeacher && (
        <div className="grid-2" style={{ marginBottom: 18 }}>
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Phân bổ bộ môn đang học</h2>
              <span className="badge badge-neutral">{stats.activeEnrollments} khóa</span>
            </div>
            <div className="list-stack">
              {(subjectBreakdown || []).map((item) => (
                <div key={item.subject} style={{ display: 'grid', gridTemplateColumns: '96px 1fr 96px', alignItems: 'center', gap: 10, fontSize: 13 }}>
                  <strong>{item.subject}</strong>
                  <div className="progress-track" style={{ height: 10 }}>
                    <div className="progress-fill" style={{ width: `${Math.round((item.count / maxSubj) * 100)}%` }} />
                  </div>
                  <span style={{ textAlign: 'right', fontWeight: 600 }}>
                    {item.count} HV{item.coursesCount && item.coursesCount !== item.count ? ` (${item.coursesCount} khóa)` : ''}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {financeSummary && (
            <section className="card">
              <div className="card-header">
                <h2 className="card-title">Cơ cấu doanh thu tháng {today.slice(5, 7)}/{today.slice(0, 4)}</h2>
                <Link href="/finance" className="btn btn-sm">Chi tiết tài chính</Link>
              </div>
              <div className="list-stack">
                {[
                  ['Học phí Âm nhạc', financeSummary.musicRev, '#ea580c'],
                  ['Giáo trình / Khác', financeSummary.otherRev, '#2d4fe0'],
                ].map(([label, amt, color]) => (
                  <div key={label} style={{ display: 'grid', gridTemplateColumns: '120px 1fr 110px', alignItems: 'center', gap: 10, fontSize: 13 }}>
                    <strong>{label}</strong>
                    <div className="progress-track" style={{ height: 10 }}>
                      <div className="progress-fill" style={{ width: `${Math.round((amt / revTotal) * 100)}%`, background: color }} />
                    </div>
                    <span style={{ textAlign: 'right', fontWeight: 600 }}>{formatMoney(amt)}</span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      <div className="grid-2">
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Lịch dạy &amp; Điểm danh hôm nay</h2>
            <Link href="/schedule" className="btn btn-sm">Xem toàn lịch</Link>
          </div>
          <div className="list-stack">
            {todaySessions.length ? (
              todaySessions.map((ev) => (
                <div key={`${ev.enrollment_id}_${ev.session_date}`} className="list-item">
                  <div>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                      <DeptBadge department={ev.department} />
                      <Link href={`/students/${ev.student_id}`} style={{ fontWeight: 700 }}>{ev.student_name}</Link>
                      <span className="badge badge-neutral">{ev.study_time}</span>
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 3 }}>
                      {ev.course_name} • GV: {ev.teacher_name} • Còn {ev.remaining_sessions}b
                    </div>
                  </div>
                  <div className="row-actions" style={{ alignItems: 'center' }}>
                    <AttendanceBadge status={ev.attendance_status} />
                    <button type="button" className="btn btn-sm btn-success" onClick={() => markAttendance(ev.enrollment_id, ev.session_date, 'present')}>Có mặt</button>
                    <button type="button" className="btn btn-sm" onClick={() => markAttendance(ev.enrollment_id, ev.session_date, 'absent')}>Vắng</button>
                    {!isTeacher && ev.portal_token && (
                      <a href={`/parent/${encodeURIComponent(ev.portal_token)}`} target="_blank" rel="noopener noreferrer" className="btn btn-sm" title="Mở Cổng Phụ huynh">
                        <ExternalLink size={13} /> PH
                      </a>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <div className="empty-state">Hôm nay chưa có ca học nào được xếp lịch.</div>
            )}
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Nhắc sắp kết khóa</h2>
            <span className="badge badge-warning">{expiringAlerts.length} khóa</span>
          </div>
          <div className="list-stack">
            {expiringAlerts.length ? (
              expiringAlerts.map((e) => (
                <div key={e.id} className="list-item">
                  <div>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                      <DeptBadge department={e.department} />
                      <strong>{e.student_name}</strong>
                      {Number(e.package_no || 1) === 1 && <span className="badge badge-primary">Gói đầu</span>}
                      <span className="badge badge-danger">Còn {e.remaining_sessions} buổi</span>
                      {!isTeacher && e.renewal_status && (
                        <span className={`badge ${getRenewalStatusMeta(e.renewal_status).badgeClass}`}>
                          {getRenewalStatusMeta(e.renewal_status).shortLabel}
                        </span>
                      )}
                      {e.days_left !== null && e.days_left < 0 && (
                        <span className="badge badge-warning">Quá ngày dự kiến</span>
                      )}
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 3 }}>
                      {e.course_name} • Dự kiến kết thúc: <strong>{formatDateVN(e.expected_end_date)}</strong>
                    </div>
                  </div>
                  <div className="row-actions">
                    <Link href={`/students/${e.student_id}`} className="btn btn-sm">{isTeacher ? 'Xem lớp & Nhận xét' : 'Hồ sơ'}</Link>
                    {!isTeacher && e.portal_token && (
                      <a href={`/parent/${encodeURIComponent(e.portal_token)}`} target="_blank" rel="noopener noreferrer" className="btn btn-sm" title="Mở Cổng Phụ huynh">
                        <Link2 size={13} /> PH
                      </a>
                    )}
                    {/* Teacher does NOT see fee reminder copy action per requirement (Nhắc sắp kết khóa nên để và KHÔNG báo phí) */}
                    {!isTeacher && (
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => setRenewalTarget(e)}
                      >
                        <BellRing size={13} /> {Number(e.package_no || 1) === 1 ? 'Báo gói đầu' : 'Báo gia hạn'}
                      </button>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <div className="empty-state">Chưa có khóa học nào sắp kết thúc trong 5 ngày tới.</div>
            )}
          </div>
        </section>
      </div>

      {/* Dedicated First-Package Renewal Tracking card (non-teacher) */}
      {!isTeacher && firstPackageNotices.length > 0 && (
        <section className="card" style={{ marginTop: 18 }}>
          <div className="card-header">
            <div>
              <h2 className="card-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <BellRing size={17} /> Báo Khóa học Gói đầu &amp; Theo dõi PH Gia hạn ({firstPackageNotices.length} HV)
              </h2>
              <span style={{ display: 'block', fontSize: 12.5, color: 'var(--text-muted)' }}>
                Gửi thông báo tiến độ Gói đầu kèm Học phí dự kiến để Phụ huynh xác nhận có đăng ký gia hạn thêm hay không
              </span>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setShowAllFirstPkg((v) => !v)}
            >
              {showAllFirstPkg ? 'Thu gọn ưu tiên' : `Xem tất cả (${firstPackageNotices.length})`}
            </button>
          </div>
          <div className="list-stack">
            {displayFirstPackages.map((e) => {
              const rMeta = getRenewalStatusMeta(e.renewal_status);
              return (
                <div key={`fp-${e.id}`} className="list-item">
                  <div>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                      <span className="badge badge-primary">Gói đầu</span>
                      <Link href={`/students/${e.student_id}`} style={{ fontWeight: 700 }}>{e.student_name}</Link>
                      <span className={`badge ${e.remaining_sessions <= 3 ? 'badge-danger' : e.remaining_sessions <= 5 ? 'badge-warning' : 'badge-neutral'}`}>
                        Còn {e.remaining_sessions}/{e.total_sessions}b
                      </span>
                      {Boolean(e.joined_existing_group) && <span className="badge badge-music">Vào ghép nhóm sau</span>}
                      <span className={`badge ${rMeta.badgeClass}`}>{rMeta.shortLabel}</span>
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 3 }}>
                      {e.course_name} • PH: {e.parent_name || '—'} ({e.parent_phone || '—'}) • Bắt đầu {formatDateVN(e.start_date)} → KT dự kiến: <strong>{formatDateVN(e.expected_end_date)}</strong>
                    </div>
                    {e.renewal_note && (
                      <div style={{ fontSize: 12, color: 'var(--primary)', marginTop: 2 }}>
                        📝 {e.renewal_note}
                      </div>
                    )}
                  </div>
                  <div className="row-actions">
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => setRenewalTarget(e)}>
                      <BellRing size={13} /> Báo gói đầu / Gia hạn
                    </button>
                    {e.renewal_status === 'renewed' && (
                      <button type="button" className="btn btn-sm btn-success" onClick={() => setRenewCourseTarget(e)}>
                        + Tạo gói tiếp theo
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Bottom financial/inventory row: hidden for teacher per requirement (không cần giáo trình / sắp hết kho) */}
      {!isTeacher && (
        <div className="grid-2" style={{ marginTop: 18 }}>
          {financeSummary && (
            <section className="card">
              <div className="card-header">
                <h2 className="card-title">Hóa đơn chưa hoàn tất</h2>
                <Link href="/finance" className="btn btn-sm">Quản lý thu phí</Link>
              </div>
              <div className="list-stack">
                {financeSummary.unpaidInvoices.length ? (
                  financeSummary.unpaidInvoices.map((inv) => (
                    <div key={inv.id} className="list-item">
                      <div>
                        <strong>{inv.student_name}</strong> — {inv.title}
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          Còn nợ: <strong style={{ color: 'var(--danger-fg)' }}>{formatMoney(inv.total_amount - inv.paid_amount)}</strong> • Hạn: {formatDateVN(inv.due_date)}
                        </div>
                      </div>
                      <button type="button" className="btn btn-sm" onClick={() => setReceiptInvoiceId(inv.id)}>Biên lai / VietQR</button>
                    </div>
                  ))
                ) : (
                  <div className="empty-state">Tất cả hóa đơn đã thanh toán.</div>
                )}
              </div>
            </section>
          )}

          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Giáo trình sắp hết kho (≤ 5 cuốn)</h2>
              <Link href="/finance?tab=curriculums" className="btn btn-sm">Kho giáo trình</Link>
            </div>
            <div className="list-stack">
              {lowStockCurriculums.length ? (
                lowStockCurriculums.map((c) => (
                  <div key={c.id} className="list-item">
                    <div>
                      <DeptBadge department={c.department} /> <strong>{c.name}</strong>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{c.branch_name} • Giá bán: {formatMoney(c.sell_price)}</div>
                    </div>
                    <span className="badge badge-danger">Còn {c.stock}</span>
                  </div>
                ))
              ) : (
                <div className="empty-state">Kho giáo trình đều đủ số lượng.</div>
              )}
            </div>
          </section>
        </div>
      )}

      <ReceiptModal invoiceId={receiptInvoiceId} onClose={() => setReceiptInvoiceId(null)} />
      <FirstPackageRenewalModal
        open={Boolean(renewalTarget)}
        enrollment={renewalTarget}
        onClose={() => setRenewalTarget(null)}
        onSaved={load}
        onOpenRenew={(enr) => setRenewCourseTarget(enr)}
      />
      <EnrollmentModal
        open={Boolean(renewCourseTarget)}
        studentId={renewCourseTarget?.student_id}
        studentName={renewCourseTarget?.student_name}
        presetEnrollment={renewCourseTarget}
        onClose={() => setRenewCourseTarget(null)}
        onSaved={load}
      />
    </>
  );
}

export default function InternalDashboardPage() {
  return (
    <AppShell title="Tổng quan Trung tâm">
      <DashboardContent />
    </AppShell>
  );
}
