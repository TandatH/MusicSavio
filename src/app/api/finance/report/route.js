import { computeTeacherPayroll, getDb, requireApiUser, todayISO } from '../../../../lib/center-service.mjs';

export async function GET(req) {
  const auth = await requireApiUser(req, 'canViewFinanceProfit');
  if (auth.error) return auth.error;
  const db = getDb();
  const { searchParams } = new URL(req.url);
  const month = searchParams.get('month') || todayISO().slice(0, 7);

  const payments = db
    .prepare(
      `SELECT p.*, i.title, i.invoice_no, COALESCE(e.department, 'Giáo trình / Khác') as department
       FROM payments p
       JOIN invoices i ON i.id = p.invoice_id
       LEFT JOIN enrollments e ON e.id = i.enrollment_id
       WHERE p.paid_date LIKE ?
       ORDER BY p.paid_date DESC`
    )
    .all(`${month}%`);

  const walkinSales = db
    .prepare(
      `SELECT COALESCE(SUM(total_amount), 0) as s
       FROM curriculum_sales
       WHERE invoice_id IS NULL AND sale_date LIKE ?`
    )
    .get(`${month}%`).s;

  const totalRevenue = payments.reduce((s, p) => s + p.amount, 0) + walkinSales;
  const musicRevenue = payments.filter((p) => p.department === 'Âm nhạc').reduce((s, p) => s + p.amount, 0);
  const englishRevenue = payments.filter((p) => p.department === 'Tiếng Anh').reduce((s, p) => s + p.amount, 0);
  const otherRevenue = totalRevenue - musicRevenue - englishRevenue;

  const expenses = db.prepare('SELECT * FROM expenses WHERE expense_date LIKE ? ORDER BY expense_date DESC').all(`${month}%`);
  const operatingExpenses = expenses.filter((e) => e.category !== 'Lương GV');
  const payrollExpenses = expenses.filter((e) => e.category === 'Lương GV');
  const manualExpenseTotal = operatingExpenses.reduce((s, e) => s + e.amount, 0);

  const matchedPayrollExpIds = new Set();
  const payrollRows = computeTeacherPayroll(db, month).map((t) => {
    const matched = payrollExpenses.filter(
      (e) =>
        (e.note && e.note.includes(`teacher_id:${t.id}`)) ||
        (e.title && e.title.toLowerCase().includes(String(t.short_name || '').toLowerCase()))
    );
    for (const m of matched) matchedPayrollExpIds.add(m.id);
    const loggedAmount = matched.reduce((s, e) => s + Number(e.amount || 0), 0);
    return {
      ...t,
      sessions: t.sessions_month,
      payroll_amount: t.estimated_pay,
      payroll_logged: matched.length > 0,
      logged_payroll_amount: loggedAmount,
    };
  });

  const unmatchedPayrollExpensesTotal = payrollExpenses
    .filter((e) => !matchedPayrollExpIds.has(e.id))
    .reduce((s, e) => s + Number(e.amount || 0), 0);

  // Avoid double-counting: if a teacher's payroll was logged via "Chốt chi", count the logged amount instead of adding both
  const teacherPayrollTotal =
    payrollRows.reduce((s, t) => s + (t.payroll_logged ? t.logged_payroll_amount : t.payroll_amount), 0) +
    unmatchedPayrollExpensesTotal;
  const totalExpense = manualExpenseTotal + teacherPayrollTotal;
  const netProfit = totalRevenue - totalExpense;

  return Response.json({
    month,
    totalRevenue,
    musicRevenue,
    englishRevenue,
    otherRevenue,
    walkinSales,
    manualExpenseTotal,
    teacherPayrollTotal,
    totalExpense,
    netProfit,
    expenses,
    payrollRows,
  });
}
