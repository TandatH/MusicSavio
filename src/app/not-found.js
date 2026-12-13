import Link from 'next/link';
import { PublicShell } from '../components/public/PublicShell';

const STATIC_CENTER_INFO = {
  name: 'HAPPY DAYS',
  subtitle: 'Trung tâm Âm nhạc Happy Days',
  address: 'Trung tâm Âm nhạc Happy Days',
  phone: '0909 759 026',
  phoneHref: 'tel:0909759026',
  email: 'tuvan@happydays.edu.vn',
  hours: 'Thứ 2 – Chủ nhật: 08:00 – 20:30',
  socials: [],
  mapLink: 'https://maps.app.goo.gl/bKg1qzET7rmH3PBX6',
};

export default function NotFoundPage() {
  return (
    <PublicShell division="am_nhac" centerInfo={STATIC_CENTER_INFO}>
      <section className="pub-section">
        <div className="pub-container">
          <div className="pub-card" style={{ maxWidth: 620, margin: '24px auto', textAlign: 'center', padding: 32 }}>
            <span className="badge badge-neutral" style={{ alignSelf: 'center' }}>Lỗi 404</span>
            <h1 className="pub-h1" style={{ marginTop: 6 }}>Không tìm thấy trang bạn yêu cầu</h1>
            <p className="pub-lead-text" style={{ margin: '0 auto 12px' }}>
              Đường dẫn có thể đã thay đổi hoặc khóa học tạm ngừng công khai. Bạn có thể quay về trang chủ hoặc xem danh sách khóa học Âm nhạc bên dưới.
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
              <Link href="/" className="pub-btn pub-btn-accent">Về Trang chủ Happy Days</Link>
              <Link href="/am-nhac/khoa-hoc" className="pub-btn">Khóa học Âm nhạc</Link>
              <Link href="/dang-ky-hoc-thu" className="pub-btn">Đăng ký học thử</Link>
            </div>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
