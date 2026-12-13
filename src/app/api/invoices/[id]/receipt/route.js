import { buildVietQrPayload, generateQrSvg, getDb, getSettingsMap, requireApiUser } from '../../../../../lib/center-service.mjs';

export async function GET(req, { params }) {
  const auth = await requireApiUser(req, 'canManageFinance');
  if (auth.error) return auth.error;
  const { id } = await params;
  const invoiceId = Number(id);
  const db = getDb();
  const invoice = db
    .prepare(
      `SELECT i.*, s.full_name as student_name, s.code as student_code, s.parent_name, s.parent_phone,
              s.portal_token, b.name as branch_name, b.address as branch_address, b.phone as branch_phone,
              e.course_name, e.study_days, e.study_time,
              COALESCE(NULLIF(i.course_start_date, ''), e.start_date, '') as course_start_date,
              COALESCE(NULLIF(i.course_end_date, ''), e.expected_end_date, '') as course_end_date
       FROM invoices i
       JOIN students s ON s.id = i.student_id
       LEFT JOIN branches b ON b.id = s.branch_id
       LEFT JOIN enrollments e ON e.id = i.enrollment_id
       WHERE i.id = ?`
    )
    .get(invoiceId);
  if (!invoice) return Response.json({ error: 'Không tìm thấy hóa đơn' }, { status: 404 });

  const payments = db.prepare('SELECT * FROM payments WHERE invoice_id = ? ORDER BY id DESC').all(invoiceId);
  const settings = getSettingsMap(db);
  const balance = Math.max(0, invoice.total_amount - invoice.paid_amount);

  let vietqrSvg = '';
  if (balance > 0 && settings.bank_account) {
    const payload = buildVietQrPayload({
      bankCode: settings.bank_code || 'MB',
      accountNo: settings.bank_account,
      amount: balance,
      description: `${invoice.student_code} ${invoice.invoice_no}`,
    });
    if (payload) {
      try {
        vietqrSvg = generateQrSvg(payload, { sizePx: 180, margin: 2 });
      } catch {
        vietqrSvg = '';
      }
    }
  }

  return Response.json({ invoice, payments, settings, vietqrSvg });
}
