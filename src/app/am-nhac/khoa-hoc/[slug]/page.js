import { notFound } from 'next/navigation';
import { CourseDetailView } from '../../../../components/public/CourseViews';
import {
  DIVISIONS,
  SITE_URL,
  buildCourseJsonLd,
  getCenterInfo,
  getPublicCourseBySlug,
  getPublicTeachers,
} from '../../../../lib/public-content.mjs';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const course = await getPublicCourseBySlug('am_nhac', slug);
  if (!course) return { title: 'Không tìm thấy khóa học — Happy Days' };
  return {
    title: `${course.name} — Âm nhạc Happy Days`,
    description: course.summary || course.description || `Khóa học ${course.name} tại Happy Days.`,
    alternates: { canonical: `${SITE_URL}/am-nhac/khoa-hoc/${course.slug}` },
    openGraph: {
      title: `${course.name} — Happy Days`,
      description: course.summary || course.description,
      type: 'article',
      locale: 'vi_VN',
      url: `${SITE_URL}/am-nhac/khoa-hoc/${course.slug}`,
    },
  };
}

export default async function MusicCourseDetailPage({ params }) {
  const { slug } = await params;
  const course = await getPublicCourseBySlug('am_nhac', slug);
  if (!course) notFound();

  const centerInfo = await getCenterInfo();
  const teachers = await getPublicTeachers('am_nhac');
  const jsonLd = buildCourseJsonLd(course, centerInfo);

  return (
    <CourseDetailView
      division={DIVISIONS.am_nhac}
      centerInfo={centerInfo}
      course={course}
      teachers={teachers}
      jsonLd={jsonLd}
    />
  );
}
