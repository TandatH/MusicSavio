import { SITE_URL, getPublicCourses, getPublicPosts } from '../lib/public-content.mjs';

export const dynamic = 'force-dynamic';

export default async function sitemap() {
  const staticPaths = [
    '/',
    '/gioi-thieu',
    '/am-nhac',
    '/am-nhac/khoa-hoc',
    '/giao-vien',
    '/lich-khai-giang',
    '/tin-tuc-su-kien',
    '/lien-he',
    '/dang-ky-hoc-thu',
    '/chinh-sach-bao-mat',
  ];

  const entries = staticPaths.map((p) => ({
    url: `${SITE_URL}${p}`,
    changeFrequency: p === '/' ? 'daily' : 'weekly',
    priority: p === '/' ? 1.0 : 0.8,
  }));

  try {
    for (const course of await getPublicCourses('am_nhac')) {
      entries.push({
        url: `${SITE_URL}${course.href}`,
        changeFrequency: 'weekly',
        priority: 0.7,
      });
    }

    const { posts } = await getPublicPosts({ limit: 50 });
    for (const post of posts) {
      entries.push({
        url: `${SITE_URL}/tin-tuc-su-kien/${post.slug}`,
        changeFrequency: 'monthly',
        priority: 0.6,
      });
    }
  } catch {
    // Allow build without live DB
  }

  return entries;
}
