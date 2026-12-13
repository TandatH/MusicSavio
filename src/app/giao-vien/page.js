import { PublicShell } from '../../components/public/PublicShell';
import { TeacherGrid } from '../../components/public/PublicBlocks';
import { SITE_URL, getCenterInfo, getPublicTeachers } from '../../lib/public-content.mjs';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Đội ngũ Giáo viên — Happy Days',
  description: 'Đội ngũ giáo viên Âm nhạc tận tâm, giàu kinh nghiệm tại Trung tâm Âm nhạc Happy Days.',
  alternates: { canonical: `${SITE_URL}/giao-vien` },
};

export default async function TeachersDirectoryPage() {
  const centerInfo = await getCenterInfo();
  const teachers = await getPublicTeachers('am_nhac');

  return (
    <PublicShell division="am_nhac" centerInfo={centerInfo}>
      <section className="pub-hero">
        <div className="pub-container">
          <h1 className="pub-h1">Đội ngũ Giáo viên Happy Days</h1>
          <p className="pub-lead-text">
            Giáo viên chuyên môn Piano, Guitar, Violin, Trống và Thanh nhạc tại Trung tâm Âm nhạc Happy Days.
          </p>
        </div>
      </section>

      <section className="pub-section">
        <div className="pub-container">
          <TeacherGrid teachers={teachers} />
        </div>
      </section>
    </PublicShell>
  );
}
