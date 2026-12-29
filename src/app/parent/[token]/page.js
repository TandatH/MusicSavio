import Link from 'next/link';
import { getParentPortalData } from '../../../lib/center-service.mjs';
import { AttendanceBadge, DeptBadge, InvoiceBadge } from '../../../components/UiPrimitives';
import { ParentRenewalCard } from '../../../components/ParentRenewalCard';
import { PrintPageButton } from '../../../components/PrintButton';
import { formatDateVN, formatHolidayRangeVN, formatMoney, formatStudyDays, groupHolidayRanges } from '../../../lib/format';

export const dynamic = 'force-dynamic';

export default async function ParentPortalPage({ params }) {
  const { token } = await params;
  const data = await getParentPortalData(decodeURIComponent(token));

  if (!data) {
    return (
      <main className="auth-screen">
        <div className="auth-card" style={{ textAlign: 'center' }}>
          <h2>Không mở được Cổng Phụ Huynh</h2>
          <p style={{ color: 'var(--text-secondary)' }}>Liên kết không tồn tại hoặc đã được thay đổi. Vui lòng liên hệ trung tâm.</p>
          <Link href="/" className="btn btn-primary">Về trang chủ</Link>
        </div>
      </main>
    );
  }

  const { student, enrollments, curriculumHistory = [], attendance, notes, homework, invoices, payments, holidays, settings } = data;
  const holidayRanges = groupHolidayRanges(holidays);
  const activeEnr = enrollments.filter((e) => e.status === 'Đang học');
  const renewalAlertEnrs = activeEnr.filter(
    (e) =>
      (Number(e.package_no || 1) === 1 && (Boolean(e.renewal_status) || Number(e.remaining_sessions) <= 5)) ||
      e.renewal_status === 'notified'
  );

  return (
    <main className="portal-shell">
      <section className="portal-hero">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <img
              src="/images/logo-emblem.jpg"
              alt="Happy Days Music Center"
              style={{ width: 54, height: 54, borderRadius: '50%', objectFit: 'cover', background: '#fff', padding: 2, flexShrink: 0 }}
            />
            <div>
              <div style={{ fontSize: 12, opacity: 0.88, fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                Cổng Tra Cứu Phụ Huynh • {settings.center_name || student.branch_name || 'Happy Days'}
              </div>
              <h1 style={{ margin: '6px 0 4px', fontSize: 24 }}>Bé {student.full_name}</h1>
              <div style={{ fontSize: 14, opacity: 0.92 }}>
                Mã học viên: <strong>{student.code}</strong> • Phụ huynh: {student.parent_name || '—'}
              </div>
            </div>
          </div>
          <PrintPageButton label="In / Lưu PDF" docTitle={`Phieu-Hoc-Tap-${student.code}`} className="btn btn-sm no-print" />
        </div>

        {activeEnr.length > 0 && (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 14 }}>
            {activeEnr.map((e) => (
              <div key={e.id} style={{ background: 'rgba(255,255,255,0.16)', padding: '10px 14px', borderRadius: 12, flex: 1, minWidth: 210 }}>
                <div style={{ fontSize: 12, opacity: 0.9 }}>
                  <strong>{Number(e.package_no || 1) === 1 ? 'Gói đầu' : `Gói ${e.package_no}`}</strong> • {e.course_name} {e.level ? `• ${e.level}` : ''}
                </div>
                <div style={{ fontSize: 18, fontWeight: 700 }}>Còn {e.remaining_sessions}/{e.total_sessions} buổi</div>
                <div style={{ fontSize: 12, opacity: 0.92 }}>
                  Giáo trình: <strong>{e.curriculum_name || '—'}</strong> • KT: <strong>{formatDateVN(e.expected_end_date)}</strong>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {renewalAlertEnrs.map((e) => (
        <ParentRenewalCard key={`ren-${e.id}`} token={decodeURIComponent(token)} enrollment={e} />
      ))}

      <section className="card" style={{ marginBottom: 14 }}>
        <h2 className="card-title" style={{ marginBottom: 12 }}>Khóa học đang theo &amp; Lịch học</h2>
        <div className="list-stack">
          {enrollments.map((e) => (
            <div key={e.id} className="list-item">
              <div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  <DeptBadge department={e.department} />
                  <strong>{e.course_name}</strong>
                  <span className="badge badge-primary">
                    {Number(e.package_no || 1) === 1 ? 'Gói đầu' : `Gói ${e.package_no}`}
                  </span>
                  <span className="badge badge-neutral">
                    {e.class_format}{e.level ? ` • ${e.level}` : ''}
                  </span>
                  {Boolean(e.joined_existing_group) && (
                    <span className="badge badge-music">Vào ghép nhóm sau</span>
                  )}
                  <span className={`badge ${e.status === 'Đang học' ? 'badge-success' : 'badge-neutral'}`}>{e.status}</span>
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
                  Giáo viên: <strong>{e.teacher_name || '—'}</strong> • Lịch: {formatStudyDays(e.study_days)} ({e.study_time})
                  {Number(e.final_fee) > 0 && <> • Học phí khóa: <strong>{formatMoney(e.final_fee)}</strong></>}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  Giáo trình: <strong>{e.curriculum_name || '—'}</strong> • Bắt đầu: {formatDateVN(e.start_date)} • Tổng: {e.total_sessions}b (Đã học: {e.used_sessions}b • Còn: {e.remaining_sessions}b • Nghỉ phép: {e.excused_sessions}b) • Dự kiến kết thúc: <strong>{formatDateVN(e.expected_end_date)}</strong>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {curriculumHistory.length > 0 && (
        <section className="card" style={{ marginBottom: 14 }}>
          <h2 className="card-title" style={{ marginBottom: 10 }}>Lộ trình Giáo trình &amp; Nâng cấp độ</h2>
          <div className="list-stack">
            {curriculumHistory.map((h) => (
              <div key={h.id} className="list-item">
                <div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <strong>{h.curriculum_name}</strong>
                    {h.level && <span className="badge badge-primary">Trình độ: {h.level}</span>}
                  </div>
                  {h.note && <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 3 }}>{h.note}</div>}
                </div>
                <span className="badge badge-neutral">{formatDateVN(h.changed_date)}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="card" style={{ marginBottom: 14 }}>
        <h2 className="card-title" style={{ marginBottom: 10 }}>Các cuộc thi &amp; Chứng chỉ</h2>
        {student.competitions_certificates ? (
          <div
            style={{
              fontSize: 14,
              lineHeight: 1.7,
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
          <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 13.5 }}>
            Chưa có thông tin cuộc thi hoặc chứng chỉ nào được trung tâm cập nhật.
          </p>
        )}
      </section>

      {homework.length > 0 && (
        <section className="card" style={{ marginBottom: 14 }}>
          <h2 className="card-title" style={{ marginBottom: 12 }}>Lịch sử biểu diễn &amp; Thực hành sân khấu</h2>
          <div className="list-stack">
            {homework.map((h) => (
              <div key={h.id} className="list-item">
                <div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <strong>{h.title}</strong>
                    <span className={`badge ${h.completed ? 'badge-success' : 'badge-warning'}`}>{h.completed ? 'Đã biểu diễn' : 'Đang chuẩn bị'}</span>
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>{h.instructions}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                    {h.teacher_name || 'GV'} ghi nhận ngày {formatDateVN(h.assigned_date)} {h.due_date ? `• Sân khấu/Sự kiện: ${h.due_date}` : ''}
                    {h.resource_url && <> • <a href={h.resource_url} target="_blank" rel="noopener noreferrer">Xem video / tư liệu</a></>}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="card" style={{ marginBottom: 14 }}>
        <h2 className="card-title" style={{ marginBottom: 12 }}>Nhận xét của Giáo viên</h2>
        <div className="list-stack">
          {notes.length ? (
            notes.map((n) => {
              let scores = {};
              try { scores = JSON.parse(n.skill_scores || '{}'); } catch { scores = {}; }
              return (
                <div key={n.id} className="list-item" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                  <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-muted)' }}>
                    <span><strong>{n.teacher_name || 'Giáo viên'}</strong> • {n.course_name || ''} ({n.note_type})</span>
                    <span>{formatDateVN(n.note_date)}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '4px 0' }}>
                    {Object.entries(scores)
                      .filter(([, v]) => String(v ?? '').trim() !== '')
                      .map(([k, v]) => (
                        <span key={k} className="badge badge-primary">{k}: {typeof v === 'number' ? `${v}/10` : v}</span>
                      ))}
                  </div>
                  <div style={{ fontSize: 14 }}>{n.comment}</div>
                </div>
              );
            })
          ) : (
            <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>Chưa có nhận xét từ giáo viên.</p>
          )}
        </div>
      </section>

      <section className="card" style={{ marginBottom: 14 }}>
        <h2 className="card-title" style={{ marginBottom: 12 }}>Lịch sử các buổi đã học ({attendance.length} buổi)</h2>
        <div className="list-stack">
          {attendance.length ? (
            attendance.map((a) => (
                <div key={a.id} className="list-item">
                <div>
                  <strong>{formatDateVN(a.session_date)}</strong> • {a.subject} ({a.study_time})
                  {a.status === 'excused' && (
                    <div style={{ fontSize: 12, color: 'var(--warning-fg)' }}>
                      {a.makeup_mode === 'center_scheduled' ? 'Trung tâm xếp lịch bù' : 'Bù trong thời gian khóa'}
                      {a.makeup_date ? ` • Ngày bù: ${formatDateVN(a.makeup_date)}` : ''}
                      {a.makeup_deadline ? ` • Hạn bù: ${formatDateVN(a.makeup_deadline)}` : ''}
                    </div>
                  )}
                  {a.note && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{a.note}</div>}
                </div>
                <AttendanceBadge status={a.status} />
              </div>
            ))
          ) : (
            <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>Chưa có lịch sử điểm danh.</p>
          )}
        </div>
      </section>

      <section className="card">
        <h2 className="card-title" style={{ marginBottom: 12 }}>Học phí, VietQR &amp; Biên lai điện tử</h2>
        <div className="list-stack">
          {invoices.map((inv) => (
            <div key={inv.id} className="list-item" style={{ alignItems: 'flex-start' }}>
              <div>
                <strong>{inv.invoice_no}</strong> — {inv.title}
                {(inv.course_start_date || inv.course_end_date) && (
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                    Thời gian khóa: {formatDateVN(inv.course_start_date)} → {formatDateVN(inv.course_end_date)}
                  </div>
                )}
                <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
                  Tổng: {formatMoney(inv.total_amount)} • Đã đóng: <strong style={{ color: 'var(--success-fg)' }}>{formatMoney(inv.paid_amount)}</strong> • Còn lại: <strong>{formatMoney(inv.balance)}</strong>
                </div>
                {inv.balance > 0 && inv.vietqrSvg && (
                  <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginTop: 10, padding: 10, borderRadius: 10, background: '#fff', border: '1px solid var(--border-color)', color: '#161e2e' }}>
                    <div dangerouslySetInnerHTML={{ __html: inv.vietqrSvg }} />
                    <div style={{ fontSize: 12 }}>
                      <div style={{ fontWeight: 700, color: '#2d4fe0' }}>Quét mã chuyển khoản nhanh</div>
                      <div>{settings.bank_code} • {settings.bank_account}</div>
                      <div>{settings.bank_account_name}</div>
                      <div>ND: <code>{student.code} {inv.invoice_no}</code></div>
                    </div>
                  </div>
                )}
              </div>
              <InvoiceBadge status={inv.status} />
            </div>
          ))}
        </div>

        {payments.length > 0 && (
          <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border-color)', fontSize: 13, color: 'var(--text-secondary)' }}>
            <strong>Biên lai đã xuất:</strong>
            {payments.map((p) => (
              <div key={p.id}>• {formatDateVN(p.paid_date)} ({p.receipt_no}): {formatMoney(p.amount)} — {p.method}</div>
            ))}
          </div>
        )}
      </section>

      {holidayRanges.length > 0 && (
        <section className="card" style={{ marginTop: 14 }}>
          <h2 className="card-title" style={{ marginBottom: 10 }}>Lịch nghỉ lễ của trung tâm</h2>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {holidayRanges.map((h) => (
              <span key={h.key} className="badge badge-warning">
                {formatHolidayRangeVN(h.start_date, h.end_date)}
                {h.days > 1 ? ` (${h.days} ngày)` : ''} — {h.name}
              </span>
            ))}
          </div>
        </section>
      )}

      <footer style={{ textAlign: 'center', marginTop: 20, fontSize: 12, color: 'var(--text-muted)' }}>
        {settings.center_name || 'Happy Days'} • Hotline: {student.branch_phone || '0909 759 026'}
      </footer>
    </main>
  );
}
