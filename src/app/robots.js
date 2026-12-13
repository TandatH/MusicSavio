import { SITE_URL } from '../lib/public-config.mjs';

export default function robots() {
  return {
    rules: [
      {
        userAgent: '*',
        allow: [
          '/',
          '/gioi-thieu',
          '/am-nhac',
          '/giao-vien',
          '/lich-khai-giang',
          '/tin-tuc-su-kien',
          '/lien-he',
          '/dang-ky-hoc-thu',
          '/chinh-sach-bao-mat',
        ],
        disallow: [
          '/quan-ly',
          '/students',
          '/schedule',
          '/reviews',
          '/courses',
          '/teachers',
          '/finance',
          '/admin',
          '/leads',
          '/checkin',
          '/parent',
          '/api',
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
