import { DivisionCoursesCatalogView } from '../../../components/public/CourseViews';
import { DIVISIONS, SITE_URL, getCenterInfo, getPublicCourses } from '../../../lib/public-content.mjs';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Danh sách Khóa học Âm nhạc — Happy Days',
  description: 'Các khóa học Piano, Guitar, Violin, Trống và Thanh nhạc tại Trung tâm Happy Days.',
  alternates: { canonical: `${SITE_URL}/am-nhac/khoa-hoc` },
};

export default function MusicCoursesPage() {
  const centerInfo = getCenterInfo();
  const courses = getPublicCourses('am_nhac');
  return <DivisionCoursesCatalogView division={DIVISIONS.am_nhac} centerInfo={centerInfo} courses={courses} />;
}
