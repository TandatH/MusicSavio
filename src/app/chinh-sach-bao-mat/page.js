import Link from 'next/link';
import { PublicShell } from '../../components/public/PublicShell';
import { SITE_URL, getCenterInfo } from '../../lib/public-content.mjs';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Chính sách bảo mật — Happy Days',
  description: 'Chính sách thu thập, sử dụng và bảo vệ thông tin phụ huynh/học viên tại Trung tâm Happy Days.',
  alternates: { canonical: `${SITE_URL}/chinh-sach-bao-mat` },
};

export default async function PrivacyPolicyPage() {
  const centerInfo = await getCenterInfo();

  return (
    <PublicShell division="chung" centerInfo={centerInfo}>
      <section className="pub-hero">
        <div className="pub-container">
          <span className="badge badge-music">Trung tâm Âm nhạc Happy Days</span>
          <h1 className="pub-h1" style={{ marginTop: 10 }}>Chính sách Bảo mật Thông tin</h1>
          <p className="pub-lead-text">
            Áp dụng cho hoạt động đăng ký học thử và tư vấn tuyển sinh tại {centerInfo.name}.
          </p>
        </div>
      </section>

      <section className="pub-section">
        <div className="pub-container">
          <article className="pub-card" style={{ maxWidth: 820, gap: 14, lineHeight: 1.7 }}>
            <h2 style={{ margin: 0, fontSize: 19 }}>1. Mục đích thu thập thông tin</h2>
            <p style={{ margin: 0, fontSize: 14.5, color: 'var(--pub-muted)' }}>
              Trung tâm chỉ thu thập họ tên người liên hệ, số điện thoại, mảng/khóa học quan tâm và độ tuổi học viên khi cần thiết để liên hệ xếp lịch học thử, kiểm tra đầu vào và tư vấn lộ trình học tập phù hợp.
            </p>

            <h2 style={{ margin: 0, fontSize: 19 }}>2. Phạm vi lưu trữ &amp; bảo vệ thông tin trẻ em</h2>
            <p style={{ margin: 0, fontSize: 14.5, color: 'var(--pub-muted)' }}>
              Thông tin đăng ký cho học viên nhỏ tuổi do phụ huynh/người giám hộ trực tiếp cung cấp kèm sự đồng ý rõ ràng trên biểu mẫu. Dữ liệu chỉ được truy cập bởi nhân sự giáo vụ được phân quyền theo đúng mảng phụ trách và không chia sẻ hoặc bán cho bên thứ ba phục vụ mục đích thương mại khác.
            </p>

            <h2 style={{ margin: 0, fontSize: 19 }}>3. Quyền chỉnh sửa hoặc yêu cầu xóa dữ liệu</h2>
            <p style={{ margin: 0, fontSize: 14.5, color: 'var(--pub-muted)' }}>
              Phụ huynh có quyền yêu cầu xem lại, cập nhật hoặc xóa thông tin liên hệ bất kỳ lúc nào qua hotline{' '}
              <a href={centerInfo.phoneHref}><strong>{centerInfo.phone}</strong></a> hoặc email <strong>{centerInfo.email}</strong>.
            </p>

            <div style={{ paddingTop: 8 }}>
              <Link href="/dang-ky-hoc-thu" className="pub-btn pub-btn-accent">Quay lại Đăng ký học thử</Link>
            </div>
          </article>
        </div>
      </section>
    </PublicShell>
  );
}
