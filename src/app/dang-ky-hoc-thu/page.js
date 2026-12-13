import { PublicShell } from '../../components/public/PublicShell';
import { TrialForm } from '../../components/public/TrialForm';
import { SITE_URL, getCenterInfo, getPublicCourses } from '../../lib/public-content.mjs';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Đăng ký Học thử Âm nhạc — Happy Days',
  description: 'Đặt lịch học thử Piano, Guitar, Violin, Trống, Thanh nhạc miễn phí tại Trung tâm Âm nhạc Happy Days.',
  alternates: { canonical: `${SITE_URL}/dang-ky-hoc-thu` },
};

export default async function TrialRegistrationPage({ searchParams }) {
  const sp = (await searchParams) || {};
  const initialCourseId = sp.course || '';
  const centerInfo = await getCenterInfo();
  const courses = await getPublicCourses('am_nhac');

  return (
    <PublicShell division="am_nhac" centerInfo={centerInfo}>
      <section className="pub-hero">
        <div className="pub-container">
          <span className="pub-hero-kicker">Tư vấn cá nhân hóa • Hoàn toàn miễn phí</span>
          <h1 className="pub-h1">Đăng ký Học thử Âm nhạc</h1>
          <p className="pub-lead-text">
            Điền thông tin bên dưới. Giáo vụ Trung tâm Âm nhạc Happy Days sẽ liên hệ xếp buổi trải nghiệm nhạc cụ và tư vấn lộ trình phù hợp nhất.
          </p>
        </div>
      </section>

      <section className="pub-section">
        <div className="pub-container">
          <div className="pub-grid-2" style={{ gap: 24, alignItems: 'start' }}>
            <TrialForm
              courses={courses}
              initialCourseId={initialCourseId}
              source="dang_ky_hoc_thu_page"
            />

            <aside style={{ display: 'grid', gap: 16 }}>
              <div className="pub-card">
                <h2 style={{ margin: 0, fontSize: 18 }}>Quy trình tiếp nhận nhanh 3 bước</h2>
                <ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 10, fontSize: 14, color: 'var(--pub-muted)', lineHeight: 1.6 }}>
                  <li><strong>Chọn bộ môn / khóa học:</strong> Gửi họ tên, số điện thoại và khung giờ mong muốn.</li>
                  <li><strong>Giáo vụ liên hệ:</strong> Xác nhận lịch học thử 1 buổi và chuẩn bị sẵn phòng đàn / nhạc cụ.</li>
                  <li><strong>Trải nghiệm thực tế:</strong> Trực tiếp tại {centerInfo.address}, đánh giá cảm âm/nhịp điệu và chọn lịch học chính thức.</li>
                </ol>
              </div>

              <div className="pub-card" style={{ background: 'var(--bg-subtle)' }}>
                <h2 style={{ margin: 0, fontSize: 18 }}>Cần tư vấn gấp?</h2>
                <p style={{ margin: 0, fontSize: 14, color: 'var(--pub-muted)' }}>
                  Hotline: <a href={centerInfo.phoneHref}><strong>{centerInfo.phone}</strong></a>
                  <br />
                  Giờ mở cửa: {centerInfo.hours}
                </p>
              </div>
            </aside>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
