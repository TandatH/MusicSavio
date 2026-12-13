import { DivisionPage } from '../../components/public/DivisionPage';
import {
  DIVISIONS,
  SITE_URL,
  getCenterInfo,
  getPublicCourses,
  getPublicTeachers,
  getUpcomingIntakes,
} from '../../lib/public-content.mjs';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Chương trình Âm nhạc — Happy Days',
  description:
    'Học Piano, Guitar, Violin, Trống và Thanh nhạc tại Trung tâm Happy Days. Lộ trình từ sơ cấp đến nâng cao, học 1 kèm 1 hoặc nhóm nhỏ.',
  alternates: { canonical: `${SITE_URL}/am-nhac` },
  openGraph: {
    title: 'Chương trình Âm nhạc — Happy Days',
    description: 'Đào tạo Piano, Guitar, Violin, Trống và Thanh nhạc tại Happy Days.',
    type: 'website',
    locale: 'vi_VN',
    url: `${SITE_URL}/am-nhac`,
  },
};

export default async function MusicDivisionPage() {
  const centerInfo = await getCenterInfo();
  const courses = await getPublicCourses('am_nhac');
  const teachers = await getPublicTeachers('am_nhac');
  const intakes = await getUpcomingIntakes('am_nhac');

  return (
    <DivisionPage
      division={DIVISIONS.am_nhac}
      centerInfo={centerInfo}
      courses={courses}
      teachers={teachers}
      intakes={intakes}
    />
  );
}
