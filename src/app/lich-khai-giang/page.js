import { PublicShell } from '../../components/public/PublicShell';
import { IntakeList } from '../../components/public/PublicBlocks';
import { SITE_URL, getCenterInfo, getUpcomingIntakes } from '../../lib/public-content.mjs';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Lịch khai giảng — Happy Days',
  description: 'Lịch khai giảng các lớp Âm nhạc sắp tới tại Trung tâm Âm nhạc Happy Days.',
  alternates: { canonical: `${SITE_URL}/lich-khai-giang` },
};

export default async function IntakesDirectoryPage() {
  const centerInfo = await getCenterInfo();
  const intakes = await getUpcomingIntakes('am_nhac');

  return (
    <PublicShell division="am_nhac" centerInfo={centerInfo}>
      <section className="pub-hero">
        <div className="pub-container">
          <h1 className="pub-h1">Lịch khai giảng các lớp Âm nhạc</h1>
          <p className="pub-lead-text">
            Danh sách các đợt khai giảng sắp tới (tự động ẩn các đợt đã qua ngày). Với lớp kèm 1-1, trung tâm xếp lịch học ngay theo thời gian rảnh của học viên.
          </p>
        </div>
      </section>

      <section className="pub-section">
        <div className="pub-container">
          <IntakeList intakes={intakes} />
        </div>
      </section>
    </PublicShell>
  );
}
