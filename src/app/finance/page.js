'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Download, Plus } from 'lucide-react';
import { AppShell, apiJson, useApp } from '../../components/AppShell';
import { ExcelModuleActions } from '../../components/ExcelModuleActions';
import { AttendanceBadge, DeptBadge, InvoiceBadge, ModalDialog } from '../../components/UiPrimitives';
import { ReceiptModal, copyToClipboard } from '../../components/CenterModals';
import { PrintPageButton } from '../../components/PrintButton';
import { buildFeeNoticeMessage, formatDateVN, formatMoney, todayISO } from '../../lib/format';

function FinanceContent() {
  const searchParams = useSearchParams();
  const { user, toast } = useApp();
  const perms = user.permissions || {};
  const initialTab = searchParams.get('tab') || 'invoices';
  const [tab, setTab] = useState(initialTab);
  const [invStatus, setInvStatus] = useState('');
  const [month, setMonth] = useState(todayISO().slice(0, 7));
  const [invoices, setInvoices] = useState([]);
  const [curriculums, setCurriculums] = useState([]);
  const [students, setStudents] = useState([]);
  const [report, setReport] = useState(null);
  const [customFrom, setCustomFrom] = useState(`${todayISO().slice(0, 7)}-01`);
  const [customTo, setCustomTo] = useState(todayISO());
  const [customDept, setCustomDept] = useState('');
  const [customSections, setCustomSections] = useState(['students', 'attendance', 'invoices', 'payroll']);
  const [customReport, setCustomReport] = useState(null);

  const [payInv, setPayInv] = useState(null);
  const [receiptId, setReceiptId] = useState(null);
  const [newInvOpen, setNewInvOpen] = useState(false);
  const [currModal, setCurrModal] = useState(undefined); // undefined=closed, null=new, obj=edit
  const [sellCurr, setSellCurr] = useState(null);
  const [expOpen, setExpOpen] = useState(false);

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t && ['invoices', 'curriculums', 'report', 'custom_report'].includes(t)) setTab(t);
  }, [searchParams]);

  const loadCustomReport = useCallback(async () => {
    try {
      const params = new URLSearchParams({
        from: customFrom,
        to: customTo,
        sections: customSections.join(','),
      });
      if (customDept) params.set('department', customDept);
      const res = await apiJson(`/api/finance/custom-report?${params.toString()}`);
      setCustomReport(res);
    } catch (err) {
      toast(err.message, 'error');
    }
  }, [customFrom, customTo, customDept, customSections, toast]);

  const load = useCallback(async () => {
    try {
      if (tab === 'invoices') {
        const qs = invStatus ? `?status=${encodeURIComponent(invStatus)}` : '';
        const [invRes, stRes] = await Promise.all([apiJson(`/api/invoices${qs}`), apiJson('/api/students')]);
        setInvoices(invRes.invoices);
        setStudents(stRes.students);
      } else if (tab === 'curriculums') {
        const [cRes, stRes] = await Promise.all([apiJson('/api/curriculums'), apiJson('/api/students')]);
        setCurriculums(cRes.curriculums);
        setStudents(stRes.students);
      } else if (tab === 'report' && perms.canViewFinanceProfit) {
        const rep = await apiJson(`/api/finance/report?month=${month}`);
        setReport(rep);
      } else if (tab === 'custom_report') {
        await loadCustomReport();
      }
    } catch (err) {
      toast(err.message, 'error');
    }
  }, [tab, invStatus, month, perms.canViewFinanceProfit, loadCustomReport, toast]);

  useEffect(() => { load(); }, [load]);

  const restock = async (id) => {
    const qtyStr = prompt('Nhập số lượng sách nhập thêm:', '10');
    const qty = Number(qtyStr);
    if (!qty || qty <= 0) return;
    await apiJson(`/api/curriculums/${id}/restock`, { method: 'POST', body: { qty } });
    toast(`Đã nhập thêm ${qty} cuốn`, 'success');
    load();
  };

  const deleteInvoice = async (inv) => {
    if (!confirm(`Xóa hóa đơn ${inv.invoice_no}?`)) return;
    try {
      await apiJson(`/api/invoices/${inv.id}`, { method: 'DELETE' });
      toast('Đã xóa hóa đơn', 'success');
      load();
    } catch (err) { toast(err.message, 'error'); }
  };

  const deleteCurriculum = async (c) => {
    if (!confirm(`Xóa giáo trình "${c.name}" khỏi kho?`)) return;
    try {
      await apiJson(`/api/curriculums/${c.id}`, { method: 'DELETE' });
      toast('Đã xóa giáo trình', 'success');
      load();
    } catch (err) { toast(err.message, 'error'); }
  };

  const logTeacherPayrollExpense = async (p) => {
    if (p.payroll_logged) {
      toast(`Đã chốt chi lương ${p.short_name} trong tháng ${month.slice(5, 7)}/${month.slice(0, 4)} rồi`, 'info');
      return;
    }
    if (!p.payroll_amount || p.payroll_amount <= 0) {
      toast('Giáo viên chưa phát sinh lương trong tháng này', 'error');
      return;
    }
    try {
      const today = todayISO();
      const expenseDate = month === today.slice(0, 7) ? today : `${month}-28`;
      await apiJson('/api/expenses', {
        method: 'POST',
        body: {
          title: `Chi lương ${p.short_name} tháng ${month.slice(5, 7)}/${month.slice(0, 4)}`,
          category: 'Lương GV',
          department: p.department === 'Cả hai' ? 'Chung' : p.department,
          amount: p.payroll_amount,
          expense_date: expenseDate,
          note: `teacher_id:${p.id}`,
        },
      });
      toast(`Đã ghi nhận chi lương ${p.short_name}`, 'success');
      load();
    } catch (err) { toast(err.message, 'error'); }
  };

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Tài chính, Học phí, VietQR &amp; Kho Giáo trình</h2>
          <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Thu học phí, xuất biên lai có mã VietQR, theo dõi kho sách &amp; lãi lỗ</span>
        </div>
        <div className="row-actions">
          <PrintPageButton label="In báo cáo" docTitle="Bao-cao-Tai-chinh-Happy-Days" />
          {perms.canExport && <a className="btn btn-sm" href="/api/export/xlsx"><Download size={15} /> Xuất Excel (.xlsx)</a>}
          <button type="button" className="btn btn-sm btn-primary" onClick={() => setNewInvOpen(true)}><Plus size={15} /> Tạo hóa đơn</button>
        </div>
      </div>

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'invoices' ? 'active' : ''}`} onClick={() => setTab('invoices')}>Hóa đơn &amp; Thu học phí</button>
        <button type="button" className={`tab-btn ${tab === 'curriculums' ? 'active' : ''}`} onClick={() => setTab('curriculums')}>Kho Giáo trình / Học cụ</button>
        {perms.canViewFinanceProfit && (
          <button type="button" className={`tab-btn ${tab === 'report' ? 'active' : ''}`} onClick={() => setTab('report')}>Báo cáo Thu - Chi - Lợi nhuận</button>
        )}
        <button type="button" className={`tab-btn ${tab === 'custom_report' ? 'active' : ''}`} onClick={() => setTab('custom_report')}>Báo cáo Tùy chọn (Chọn thông tin)</button>
      </div>

      {tab === 'invoices' && (
        <>
          <div className="toolbar">
            <select className="select" value={invStatus} onChange={(e) => setInvStatus(e.target.value)}>
              <option value="">Tất cả trạng thái</option>
              <option value="Chưa thu">Chưa thu</option>
              <option value="Thu một phần">Thu một phần</option>
              <option value="Đã thanh toán">Đã thanh toán</option>
            </select>
          </div>
          <div className="table-wrap">
            <table className="data-table responsive-table">
              <thead><tr><th>STT</th><th>Số HĐ</th><th>Học viên &amp; Phụ huynh</th><th>Nội dung &amp; Ngày khóa</th><th>Tổng tiền</th><th>Đã thu / Nợ</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
              <tbody>
                {invoices.map((inv, idx) => (
                  <tr key={inv.id}>
                    <td data-label="STT" style={{ textAlign: 'center', fontWeight: 700 }}>{idx + 1}</td>
                    <td data-label="Số HĐ"><strong>{inv.invoice_no}</strong><br /><span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Hạn: {formatDateVN(inv.due_date)}</span></td>
                    <td data-label="Học viên"><strong>{inv.student_name}</strong><br /><span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{inv.parent_name} ({inv.parent_phone})</span></td>
                    <td data-label="Nội dung">
                      <div>{inv.title}</div>
                      {(inv.course_start_date || inv.course_end_date) && (
                        <div style={{ fontSize: 12, color: 'var(--primary)', fontWeight: 600 }}>
                          Khóa: {formatDateVN(inv.course_start_date)} → {formatDateVN(inv.course_end_date)}
                        </div>
                      )}
                    </td>
                    <td data-label="Tổng tiền"><strong>{formatMoney(inv.total_amount)}</strong></td>
                    <td data-label="Đã thu / Nợ">
                      <span style={{ color: 'var(--success-fg)' }}>{formatMoney(inv.paid_amount)}</span><br />
                      <strong style={{ color: inv.balance > 0 ? 'var(--danger-fg)' : 'var(--text-muted)' }}>Nợ: {formatMoney(inv.balance)}</strong>
                    </td>
                    <td data-label="Trạng thái"><InvoiceBadge status={inv.status} /></td>
                    <td data-label="Thao tác">
                      <div className="row-actions">
                        {inv.balance > 0 && <button type="button" className="btn btn-sm btn-success" onClick={() => setPayInv(inv)}>Thu tiền</button>}
                        <button type="button" className="btn btn-sm" onClick={() => setReceiptId(inv.id)}>Biên lai / QR</button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => {
                            const msg = buildFeeNoticeMessage({
                              studentName: inv.student_name,
                              parentName: inv.parent_name,
                              courseName: inv.title,
                              totalAmount: inv.total_amount,
                              paidAmount: inv.paid_amount,
                              remainingSessions: inv.remaining_sessions,
                              expectedEndDate: inv.expected_end_date,
                              portalUrl: `${window.location.origin}/parent/${encodeURIComponent(inv.portal_token)}`,
                            });
                            copyToClipboard(msg, toast, 'Đã sao chép tin nhắn báo phí');
                          }}
                        >
                          Copy báo phí
                        </button>
                        {(inv.paid_amount === 0 || user.role === 'admin') && (
                          <button type="button" className="btn btn-sm btn-danger" onClick={() => deleteInvoice(inv)}>Xóa</button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'curriculums' && (
        <>
          <div className="toolbar" style={{ justifyContent: 'space-between' }}>
            <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Cảnh báo sắp hết kho khi tồn ≤ 5 cuốn</span>
            <div className="row-actions">
              <ExcelModuleActions moduleKey="curriculums" onImported={load} />
              <button type="button" className="btn btn-sm btn-primary" onClick={() => setCurrModal(null)}><Plus size={15} /> Nhập sách mới</button>
            </div>
          </div>
          <div className="table-wrap">
            <table className="data-table responsive-table">
              <thead><tr><th>Tên giáo trình</th><th>Phân môn</th><th>Giá bán</th><th>Nhập / Bán</th><th>Tồn kho</th><th>Thao tác</th></tr></thead>
              <tbody>
                {curriculums.map((c) => (
                  <tr key={c.id}>
                    <td data-label="Giáo trình"><strong>{c.name}</strong><br /><span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{c.branch_name}</span></td>
                    <td data-label="Phân môn"><DeptBadge department={c.department} /></td>
                    <td data-label="Giá bán">{formatMoney(c.sell_price)}</td>
                    <td data-label="Nhập / Bán">{c.qty_in} / {c.qty_sold}</td>
                    <td data-label="Tồn kho"><span className={`badge ${c.stock <= c.min_stock ? 'badge-danger' : 'badge-success'}`}>{c.stock} cuốn {c.stock <= c.min_stock ? '(Sắp hết)' : ''}</span></td>
                    <td data-label="Thao tác">
                      <div className="row-actions">
                        <button type="button" className="btn btn-sm btn-primary" onClick={() => setSellCurr(c)}>Bán sách</button>
                        <button type="button" className="btn btn-sm" onClick={() => restock(c.id)}>+ Nhập</button>
                        <button type="button" className="btn btn-sm" onClick={() => setCurrModal(c)}>Sửa</button>
                        <button type="button" className="btn btn-sm btn-danger" onClick={() => deleteCurriculum(c)}>Xóa</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'report' && report && (
        <>
          <div className="toolbar" style={{ justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <label style={{ fontWeight: 600 }}>Tháng báo cáo:</label>
              <input type="month" className="input" style={{ width: 'auto' }} value={month} onChange={(e) => setMonth(e.target.value)} />
            </div>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setExpOpen(true)}><Plus size={15} /> Ghi nhận khoản chi</button>
          </div>

          <div className="grid-kpi">
            <div className="card kpi-card"><span className="kpi-label">Tổng thu thực tế</span><span className="kpi-value" style={{ color: 'var(--success-fg)' }}>{formatMoney(report.totalRevenue)}</span><span className="kpi-sub">Học phí &amp; Giáo trình Âm nhạc</span></div>
            <div className="card kpi-card"><span className="kpi-label">Quỹ lương GV (chấm công)</span><span className="kpi-value">{formatMoney(report.teacherPayrollTotal)}</span><span className="kpi-sub">Tính tự động từ lượt QR</span></div>
            <div className="card kpi-card"><span className="kpi-label">Chi phí vận hành</span><span className="kpi-value">{formatMoney(report.manualExpenseTotal)}</span><span className="kpi-sub">Mặt bằng, điện nước, bảo trì</span></div>
            <div className="card kpi-card"><span className="kpi-label">Lợi nhuận ròng</span><span className="kpi-value" style={{ color: report.netProfit >= 0 ? 'var(--primary)' : 'var(--danger-fg)' }}>{formatMoney(report.netProfit)}</span><span className="kpi-sub">Tổng thu − Tổng chi</span></div>
          </div>

          <div className="grid-2">
            <div className="card">
              <h3 className="card-title" style={{ marginBottom: 10 }}>Chi tiết chi phí vận hành</h3>
              <div className="list-stack">
                {report.expenses.map((e) => (
                  <div key={e.id} className="list-item">
                    <div><strong>{e.title}</strong><div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{formatDateVN(e.expense_date)} • {e.category}</div></div>
                    <div className="row-actions" style={{ alignItems: 'center' }}>
                      <strong style={{ color: 'var(--danger-fg)' }}>-{formatMoney(e.amount)}</strong>
                      <button type="button" className="btn btn-sm btn-danger" onClick={async () => { await apiJson(`/api/expenses/${e.id}`, { method: 'DELETE' }); load(); }}>Xóa</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="card">
              <div className="card-header" style={{ padding: 0, borderBottom: 'none', marginBottom: 10 }}>
                <h3 className="card-title">Bảng lương Giáo viên (+ / -)</h3>
                <a className="btn btn-sm" href={`/api/export/payroll?month=${month}`}><Download size={14} /> Xuất Excel Lương</a>
              </div>
              <div className="list-stack">
                {report.payrollRows.map((p) => (
                  <div key={p.id} className="list-item">
                    <div>
                      <DeptBadge department={p.department} /> <strong>{p.short_name}</strong>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {p.pay_type === 'base_salary'
                          ? 'Lương tháng'
                          : `${p.sessions} ca (1-1: ${p.shifts_1on1 || 0} • 2HV: ${p.shifts_2hv || 0} • Nhóm: ${p.shifts_group || 0})`}
                        {p.bonus_total > 0 ? ` • +${formatMoney(p.bonus_total)}` : ''}
                        {p.deduction_total > 0 ? ` • -${formatMoney(p.deduction_total)}` : ''}
                      </div>
                    </div>
                    <div className="row-actions" style={{ alignItems: 'center' }}>
                      <strong>{formatMoney(p.payroll_logged ? p.logged_payroll_amount : p.payroll_amount)}</strong>
                      <button
                        type="button"
                        className={`btn btn-sm ${p.payroll_logged ? 'btn-success' : ''}`}
                        disabled={Boolean(p.payroll_logged)}
                        onClick={() => logTeacherPayrollExpense(p)}
                      >
                        {p.payroll_logged ? 'Đã chốt chi' : 'Chốt chi'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      {tab === 'custom_report' && (
        <>
          <div className="card" style={{ marginBottom: 14, background: 'var(--bg-subtle)' }}>
            <div style={{ fontWeight: 700, marginBottom: 10 }}>Chọn thông tin cần đưa vào Báo cáo</div>
            <div className="checkbox-row" style={{ marginBottom: 12 }}>
              {[
                ['students', 'Học viên & Lịch sử buổi'],
                ['attendance', 'Điểm danh (3 TH vắng / bù)'],
                ['invoices', 'Học phí & Công nợ theo khóa'],
                ['payroll', 'Lương Giáo viên (+-)'],
                ['curriculums', 'Kho Giáo trình'],
                ['leads', 'Khách đăng ký học thử'],
              ].map(([key, label]) => {
                const checked = customSections.includes(key);
                return (
                  <label key={key} className="day-pill">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setCustomSections((prev) =>
                          checked ? prev.filter((x) => x !== key) : [...prev, key]
                        )
                      }
                    />
                    {label}
                  </label>
                );
              })}
            </div>
            <div className="toolbar" style={{ marginBottom: 0 }}>
              <label style={{ fontSize: 13, fontWeight: 600 }}>Từ:</label>
              <input type="date" className="input" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} />
              <label style={{ fontSize: 13, fontWeight: 600 }}>Đến:</label>
              <input type="date" className="input" value={customTo} onChange={(e) => setCustomTo(e.target.value)} />
              <button type="button" className="btn btn-primary" onClick={loadCustomReport}>Tạo &amp; Xem báo cáo</button>
              <PrintPageButton label="In báo cáo đã chọn" docTitle={`Bao-cao-tuy-chon-${customFrom}_${customTo}`} />
            </div>
          </div>

          {customReport && (
            <div style={{ display: 'grid', gap: 16 }}>
              {customReport.students && (
                <section className="card">
                  <h3 className="card-title" style={{ marginBottom: 10 }}>1. Học viên &amp; Tiến độ ({customReport.students.length} dòng)</h3>
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead><tr><th>STT</th><th>Mã HV</th><th>Học viên</th><th>Mảng / Môn</th><th>Khóa học</th><th>Thời gian khóa</th><th>Đã học / Còn</th><th>Học phí</th></tr></thead>
                      <tbody>
                        {customReport.students.map((s, i) => (
                          <tr key={`${s.code}_${i}`}>
                            <td>{i + 1}</td>
                            <td>{s.code}</td>
                            <td><strong>{s.full_name}</strong></td>
                            <td>{s.department} • {s.subject}</td>
                            <td>{s.course_name || '—'}</td>
                            <td>{formatDateVN(s.start_date)} → {formatDateVN(s.expected_end_date)}</td>
                            <td>{s.used_sessions ?? 0}b / Còn {s.remaining_sessions ?? 0}b</td>
                            <td>{formatMoney(s.final_fee || 0)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {customReport.attendance && (
                <section className="card">
                  <h3 className="card-title" style={{ marginBottom: 10 }}>2. Điểm danh &amp; 3 Trường hợp vắng ({customReport.attendance.length} lượt)</h3>
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead><tr><th>STT</th><th>Ngày</th><th>Học viên</th><th>Khóa học</th><th>Trạng thái</th><th>Chi tiết bù / Ghi chú</th></tr></thead>
                      <tbody>
                        {customReport.attendance.map((a, i) => (
                          <tr key={i}>
                            <td>{i + 1}</td>
                            <td>{formatDateVN(a.session_date)}</td>
                            <td><strong>{a.student_name}</strong></td>
                            <td>{a.course_name}</td>
                            <td><AttendanceBadge status={a.status} /></td>
                            <td>{a.makeup_date ? `Bù: ${formatDateVN(a.makeup_date)} (Hạn: ${formatDateVN(a.makeup_deadline)}) ` : ''}{a.note || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {customReport.invoices && (
                <section className="card">
                  <h3 className="card-title" style={{ marginBottom: 10 }}>3. Học phí &amp; Công nợ ({customReport.invoices.length} hóa đơn)</h3>
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead><tr><th>STT</th><th>Số HĐ</th><th>Học viên</th><th>Nội dung &amp; Ngày khóa</th><th>Tổng tiền</th><th>Đã thu</th><th>Còn nợ</th></tr></thead>
                      <tbody>
                        {customReport.invoices.map((inv, i) => (
                          <tr key={inv.invoice_no}>
                            <td>{i + 1}</td>
                            <td>{inv.invoice_no}</td>
                            <td><strong>{inv.student_name}</strong></td>
                            <td>{inv.title} ({formatDateVN(inv.course_start_date)} → {formatDateVN(inv.course_end_date)})</td>
                            <td>{formatMoney(inv.total_amount)}</td>
                            <td>{formatMoney(inv.paid_amount)}</td>
                            <td style={{ fontWeight: 700 }}>{formatMoney(inv.balance)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {customReport.payroll && (
                <section className="card">
                  <h3 className="card-title" style={{ marginBottom: 10 }}>4. Bảng lương Giáo viên tháng {customTo.slice(0, 7)} ({customReport.payroll.length} GV)</h3>
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead><tr><th>STT</th><th>Giáo viên</th><th>Phân môn</th><th>Buổi / Tiết</th><th>Cơ bản</th><th>Cộng (+)</th><th>Trừ (-)</th><th>Thực lĩnh</th></tr></thead>
                      <tbody>
                        {customReport.payroll.map((p, i) => (
                          <tr key={p.id}>
                            <td>{i + 1}</td>
                            <td><strong>{p.short_name}</strong></td>
                            <td>{p.department}</td>
                            <td>{p.sessions_month}</td>
                            <td>{formatMoney(p.base_pay)}</td>
                            <td style={{ color: 'var(--success-fg)' }}>+{formatMoney(p.bonus_total)}</td>
                            <td style={{ color: 'var(--danger-fg)' }}>-{formatMoney(p.deduction_total)}</td>
                            <td style={{ fontWeight: 700 }}>{formatMoney(p.estimated_pay)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {customReport.curriculums && (
                <section className="card">
                  <h3 className="card-title" style={{ marginBottom: 10 }}>5. Kho Giáo trình ({customReport.curriculums.length} đầu sách)</h3>
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead><tr><th>STT</th><th>Tên giáo trình</th><th>Phân môn</th><th>Đã bán</th><th>Tồn kho</th></tr></thead>
                      <tbody>
                        {customReport.curriculums.map((c, i) => (
                          <tr key={c.id}>
                            <td>{i + 1}</td>
                            <td><strong>{c.name}</strong></td>
                            <td>{c.department}</td>
                            <td>{c.qty_sold}</td>
                            <td>{c.stock}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {customReport.leads && (
                <section className="card">
                  <h3 className="card-title" style={{ marginBottom: 10 }}>6. Khách đăng ký học thử ({customReport.leads.length})</h3>
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead><tr><th>STT</th><th>Họ tên</th><th>SĐT</th><th>Mảng</th><th>Trạng thái</th></tr></thead>
                      <tbody>
                        {customReport.leads.map((l, i) => (
                          <tr key={l.id}>
                            <td>{i + 1}</td>
                            <td><strong>{l.name}</strong></td>
                            <td>{l.phone}</td>
                            <td>{l.department}</td>
                            <td>{l.status}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </div>
          )}
        </>
      )}

      <PaymentModal invoice={payInv} onClose={() => setPayInv(null)} onSaved={load} />
      <ReceiptModal invoiceId={receiptId} onClose={() => setReceiptId(null)} />
      <NewInvoiceModal open={newInvOpen} students={students} onClose={() => setNewInvOpen(false)} onSaved={load} />
      <CurriculumFormModal item={currModal} onClose={() => setCurrModal(undefined)} onSaved={load} />
      <SellCurrModal item={sellCurr} students={students} onClose={() => setSellCurr(null)} onSaved={load} />
      <ExpenseModal open={expOpen} onClose={() => setExpOpen(false)} onSaved={load} />
    </div>
  );
}

function PaymentModal({ invoice, onClose, onSaved }) {
  const { toast } = useApp();
  const balance = invoice ? Math.max(0, invoice.total_amount - invoice.paid_amount) : 0;
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState('Chuyển khoản');
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState('');

  useEffect(() => { if (invoice) setAmount(balance); }, [invoice, balance]);
  if (!invoice) return null;

  const submit = async (e) => {
    e.preventDefault();
    try {
      const res = await apiJson(`/api/invoices/${invoice.id}/payments`, { method: 'POST', body: { amount, method, paid_date: date, note } });
      toast(`Đã thu tiền! Biên lai: ${res.receipt_no}`, 'success');
      onClose();
      onSaved();
    } catch (err) { toast(err.message, 'error'); }
  };

  return (
    <ModalDialog open={Boolean(invoice)} title={`Thu tiền — ${invoice.invoice_no}`} onClose={onClose} maxWidth={500}>
      <form onSubmit={submit} className="form-grid">
        <div className="field field-full"><div>Học viên: <strong>{invoice.student_name}</strong> • Còn nợ: <strong style={{ color: 'var(--danger-fg)' }}>{formatMoney(balance)}</strong></div></div>
        <div className="field"><label>Số tiền thu (đ)</label><input className="input" type="number" min="1000" step="1000" value={amount} onChange={(e) => setAmount(Number(e.target.value))} /></div>
        <div className="field"><label>Hình thức</label><select className="select" value={method} onChange={(e) => setMethod(e.target.value)}><option value="Chuyển khoản">Chuyển khoản</option><option value="Tiền mặt">Tiền mặt</option></select></div>
        <div className="field"><label>Ngày thu</label><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <div className="field"><label>Ghi chú</label><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></div>
        <div className="modal-footer field-full">
          <button type="button" className="btn" onClick={onClose}>Hủy</button>
          <button type="submit" className="btn btn-success">Xác nhận thu &amp; Cấp biên lai</button>
        </div>
      </form>
    </ModalDialog>
  );
}

function NewInvoiceModal({ open, students, onClose, onSaved }) {
  const { toast } = useApp();
  const [studentId, setStudentId] = useState('');
  const [enrollmentId, setEnrollmentId] = useState('');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState(1500000);
  const [dueDate, setDueDate] = useState(todayISO());
  const [courseStart, setCourseStart] = useState('');
  const [courseEnd, setCourseEnd] = useState('');

  useEffect(() => { if (students[0] && !studentId) setStudentId(String(students[0].id)); }, [students, studentId]);

  const selectedStudent = students.find((s) => String(s.id) === String(studentId));
  const studentEnrollments = selectedStudent?.enrollments || [];

  const handleEnrollmentPick = (val) => {
    setEnrollmentId(val);
    const enr = studentEnrollments.find((e) => String(e.id) === String(val));
    if (enr) {
      setCourseStart(enr.start_date || '');
      setCourseEnd(enr.expected_end_date || '');
      if (!title) setTitle(`Học phí ${enr.course_name}`);
      if (enr.final_fee > 0) setAmount(enr.final_fee);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    try {
      await apiJson('/api/invoices', {
        method: 'POST',
        body: {
          student_id: Number(studentId),
          enrollment_id: enrollmentId ? Number(enrollmentId) : null,
          title,
          total_amount: amount,
          due_date: dueDate,
          course_start_date: courseStart,
          course_end_date: courseEnd,
        },
      });
      toast('Đã tạo hóa đơn mới (kèm ngày khóa)', 'success');
      setTitle('');
      setEnrollmentId('');
      onClose();
      onSaved();
    } catch (err) { toast(err.message, 'error'); }
  };

  return (
    <ModalDialog open={open} title="Tạo hóa đơn mới (kèm ngày khóa học)" onClose={onClose} maxWidth={540}>
      <form onSubmit={submit} className="form-grid">
        <div className="field field-full"><label>Học viên</label><select className="select" value={studentId} onChange={(e) => { setStudentId(e.target.value); setEnrollmentId(''); }}>{students.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.code})</option>)}</select></div>
        <div className="field field-full">
          <label>Gắn theo Khóa học (tự điền ngày khóa &amp; học phí)</label>
          <select className="select" value={enrollmentId} onChange={(e) => handleEnrollmentPick(e.target.value)}>
            <option value="">-- Tự nhập / Không gắn khóa --</option>
            {studentEnrollments.map((e) => (
              <option key={e.id} value={e.id}>{e.course_name} ({formatDateVN(e.start_date)} → {formatDateVN(e.expected_end_date)})</option>
            ))}
          </select>
        </div>
        <div className="field field-full"><label>Nội dung thu *</label><input className="input" required value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <div className="field"><label>Số tiền (đ)</label><input className="input" type="number" step="1000" value={amount} onChange={(e) => setAmount(Number(e.target.value))} /></div>
        <div className="field"><label>Hạn thu</label><input className="input" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></div>
        <div className="field"><label>Ngày bắt đầu khóa</label><input className="input" type="date" value={courseStart} onChange={(e) => setCourseStart(e.target.value)} /></div>
        <div className="field"><label>Ngày kết thúc khóa</label><input className="input" type="date" value={courseEnd} onChange={(e) => setCourseEnd(e.target.value)} /></div>
        <div className="modal-footer field-full">
          <button type="button" className="btn" onClick={onClose}>Hủy</button>
          <button type="submit" className="btn btn-primary">Tạo hóa đơn</button>
        </div>
      </form>
    </ModalDialog>
  );
}

function CurriculumFormModal({ item, onClose, onSaved }) {
  const { toast } = useApp();
  const open = item !== undefined;
  const isEdit = Boolean(item);
  const [form, setForm] = useState({ name: '', department: 'Âm nhạc', branch_name: 'Happy Days', cost_price: 0, sell_price: 200000, qty_in: 10, stock: 10, min_stock: 5 });

  useEffect(() => {
    if (item) setForm({ ...item });
    else setForm({ name: '', department: 'Âm nhạc', branch_name: 'Happy Days', cost_price: 0, sell_price: 200000, qty_in: 10, stock: 10, min_stock: 5 });
  }, [item]);

  if (!open) return null;
  const submit = async (e) => {
    e.preventDefault();
    try {
      if (isEdit) {
        await apiJson(`/api/curriculums/${item.id}`, { method: 'PUT', body: form });
        toast('Đã cập nhật giáo trình', 'success');
      } else {
        await apiJson('/api/curriculums', { method: 'POST', body: form });
        toast('Đã nhập giáo trình mới', 'success');
      }
      onClose();
      onSaved();
    } catch (err) { toast(err.message, 'error'); }
  };

  return (
    <ModalDialog open={open} title={isEdit ? `Sửa giáo trình: ${item.name}` : 'Nhập giáo trình mới'} onClose={onClose} maxWidth={500}>
      <form onSubmit={submit} className="form-grid">
        <div className="field field-full"><label>Tên sách *</label><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
        <div className="field"><label>Phân môn</label><input className="input" disabled value="Âm nhạc" /></div>
        <div className="field"><label>Cơ sở</label><input className="input" value={form.branch_name} onChange={(e) => setForm({ ...form, branch_name: e.target.value })} /></div>
        <div className="field"><label>Giá nhập (đ)</label><input className="input" type="number" value={form.cost_price} onChange={(e) => setForm({ ...form, cost_price: Number(e.target.value) })} /></div>
        <div className="field"><label>Giá bán (đ)</label><input className="input" type="number" value={form.sell_price} onChange={(e) => setForm({ ...form, sell_price: Number(e.target.value) })} /></div>
        {isEdit ? (
          <div className="field"><label>Tồn kho hiện tại</label><input className="input" type="number" min="0" value={form.stock} onChange={(e) => setForm({ ...form, stock: Number(e.target.value) })} /></div>
        ) : (
          <div className="field"><label>Số lượng nhập</label><input className="input" type="number" min="1" value={form.qty_in} onChange={(e) => setForm({ ...form, qty_in: Number(e.target.value), stock: Number(e.target.value) })} /></div>
        )}
        <div className="field"><label>Mức cảnh báo sắp hết</label><input className="input" type="number" min="1" value={form.min_stock} onChange={(e) => setForm({ ...form, min_stock: Number(e.target.value) })} /></div>
        <div className="modal-footer field-full">
          <button type="button" className="btn" onClick={onClose}>Hủy</button>
          <button type="submit" className="btn btn-primary">{isEdit ? 'Lưu thay đổi' : 'Lưu vào kho'}</button>
        </div>
      </form>
    </ModalDialog>
  );
}

function SellCurrModal({ item, students, onClose, onSaved }) {
  const { toast } = useApp();
  const [studentId, setStudentId] = useState('');
  const [qty, setQty] = useState(1);
  const [paidNow, setPaidNow] = useState(true);

  if (!item) return null;
  const submit = async (e) => {
    e.preventDefault();
    try {
      await apiJson(`/api/curriculums/${item.id}/sell`, { method: 'POST', body: { student_id: studentId || null, qty, paid_now: paidNow } });
      toast('Đã xuất bán giáo trình', 'success');
      onClose();
      onSaved();
    } catch (err) { toast(err.message, 'error'); }
  };

  return (
    <ModalDialog open={Boolean(item)} title={`Bán: ${item.name}`} onClose={onClose} maxWidth={480}>
      <form onSubmit={submit} className="form-grid">
        <div className="field field-full"><label>Học viên mua (tùy chọn)</label><select className="select" value={studentId} onChange={(e) => setStudentId(e.target.value)}><option value="">-- Bán lẻ --</option>{students.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select></div>
        <div className="field"><label>Số lượng</label><input className="input" type="number" min="1" max={item.stock} value={qty} onChange={(e) => setQty(Number(e.target.value))} /></div>
        <div className="field"><label>Thành tiền</label><div style={{ paddingTop: 8, fontWeight: 700 }}>{formatMoney(qty * item.sell_price)}</div></div>
        <div className="field field-full"><label><input type="checkbox" checked={paidNow} onChange={(e) => setPaidNow(e.target.checked)} /> Đã thanh toán ngay</label></div>
        <div className="modal-footer field-full">
          <button type="button" className="btn" onClick={onClose}>Hủy</button>
          <button type="submit" className="btn btn-primary">Xác nhận xuất bán</button>
        </div>
      </form>
    </ModalDialog>
  );
}

function ExpenseModal({ open, onClose, onSaved }) {
  const { toast } = useApp();
  const [form, setForm] = useState({ title: '', category: 'Mặt bằng', department: 'Chung', amount: 500000, expense_date: todayISO() });

  const submit = async (e) => {
    e.preventDefault();
    try {
      await apiJson('/api/expenses', { method: 'POST', body: form });
      toast('Đã lưu khoản chi', 'success');
      onClose();
      onSaved();
    } catch (err) { toast(err.message, 'error'); }
  };

  return (
    <ModalDialog open={open} title="Ghi nhận chi phí vận hành" onClose={onClose} maxWidth={480}>
      <form onSubmit={submit} className="form-grid">
        <div className="field field-full"><label>Nội dung chi *</label><input className="input" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
        <div className="field"><label>Hạng mục</label><select className="select" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}><option value="Mặt bằng">Mặt bằng</option><option value="Điện nước">Điện nước</option><option value="Nhạc cụ / Học liệu">Nhạc cụ / Học liệu</option><option value="Lương GV">Lương GV</option><option value="Khác">Khác</option></select></div>
        <div className="field"><label>Bộ phận</label><select className="select" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })}><option value="Chung">Chung</option><option value="Âm nhạc">Âm nhạc</option></select></div>
        <div className="field"><label>Số tiền (đ)</label><input className="input" type="number" step="1000" value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} /></div>
        <div className="field"><label>Ngày chi</label><input className="input" type="date" value={form.expense_date} onChange={(e) => setForm({ ...form, expense_date: e.target.value })} /></div>
        <div className="modal-footer field-full">
          <button type="button" className="btn" onClick={onClose}>Hủy</button>
          <button type="submit" className="btn btn-primary">Lưu chi phí</button>
        </div>
      </form>
    </ModalDialog>
  );
}

export default function FinancePage() {
  return (
    <AppShell title="Tài chính & Giáo trình">
      <Suspense fallback={<div className="boot-loader" style={{ minHeight: 200 }}><div className="spinner" /></div>}>
        <FinanceContent />
      </Suspense>
    </AppShell>
  );
}
