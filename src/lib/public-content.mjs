import { ensurePianoCatalogSynced, getDb, getSettingsMap, todayISO } from './center-service.mjs';
import {
  deptToDivision,
  filterActiveIntakes,
  filterPublicCourses,
  filterPublicTeachers,
  formatTuitionDisplay,
} from '../../lib/validation.mjs';
import {
  DIVISIONS,
  PUBLIC_COPY,
  SITE_URL,
  divisionBadgeInfo,
  normalizeDivisionParam,
} from './public-config.mjs';

export { DIVISIONS, PUBLIC_COPY, SITE_URL, divisionBadgeInfo, normalizeDivisionParam };

function safeJsonParse(raw, fallback = []) {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export async function getCenterInfo() {
  const db = await getDb();
  const settings = await getSettingsMap(db);
  const branch = await db.get('SELECT * FROM branches ORDER BY id ASC LIMIT 1');
  const phone = branch?.phone || '0909 759 026';
  return {
    name: settings.center_name || 'HAPPY DAYS',
    subtitle: settings.center_subtitle || 'Trung tâm Âm nhạc Happy Days',
    address: branch?.address || 'Trung tâm Âm nhạc Happy Days',
    phone,
    phoneHref: `tel:${phone.replace(/[^0-9+]/g, '')}`,
    email: settings.center_email || 'tuvan@happydays.edu.vn',
    hours: settings.center_hours || 'Thứ 2 – Chủ nhật: 08:00 – 20:30',
    latitude: branch?.latitude || 10.862901808628042,
    longitude: branch?.longitude || 106.74813748423793,
    socials: [
      { id: 'facebook', label: 'Facebook Fanpage', href: settings.facebook_url || 'https://facebook.com' },
      { id: 'zalo', label: 'Zalo Tư vấn', href: settings.zalo_url || `https://zalo.me/${phone.replace(/[^0-9]/g, '')}` },
    ],
    mapLink: settings.map_url || 'https://maps.app.goo.gl/bKg1qzET7rmH3PBX6',
  };
}

function hydrateCourse(row) {
  const divisionId = 'am_nhac';
  const showTuition = Boolean(row.show_tuition);
  return {
    ...row,
    divisionId,
    slug: row.slug || `khoa-hoc-${row.id}`,
    href: `/am-nhac/khoa-hoc/${row.slug || `khoa-hoc-${row.id}`}`,
    format: row.class_format,
    duration: `${row.sessions_count} buổi (${row.duration_minutes} phút/buổi)`,
    tuition: showTuition ? row.price : null,
    tuitionDisplay: formatTuitionDisplay({ tuition: showTuition ? row.price : null, show_tuition: showTuition }),
    outcomes: safeJsonParse(row.outcomes_json),
    syllabus: safeJsonParse(row.syllabus_json),
    faq: safeJsonParse(row.faq_json),
    published: Boolean(row.published) && Boolean(row.active),
  };
}

export async function getPublicCourses(divisionId = null, { featuredOnly = false } = {}) {
  const db = await getDb();
  await ensurePianoCatalogSynced(db);
  const rows = await db.all('SELECT * FROM courses ORDER BY featured DESC, id ASC');
  const hydrated = rows.map(hydrateCourse);
  const filtered = filterPublicCourses(hydrated, divisionId);
  if (featuredOnly) {
    const feat = filtered.filter((c) => Boolean(c.featured));
    return (feat.length ? feat : filtered).slice(0, 3);
  }
  return filtered;
}

export async function getPublicCourseBySlug(divisionId, slug) {
  const courses = await getPublicCourses(divisionId);
  return courses.find((c) => c.slug === slug) || null;
}

export async function getPublicTeachers(divisionId = 'am_nhac') {
  const db = await getDb();
  const rows = await db.all('SELECT * FROM teachers ORDER BY id ASC');
  const hydrated = rows.map((t) => ({
    ...t,
    divisionIds: ['am_nhac'],
    specialty: t.subjects,
    credentials: safeJsonParse(t.credentials_json),
    published: Boolean(t.published) && Boolean(t.active),
  }));
  return filterPublicTeachers(hydrated, divisionId);
}

export async function getUpcomingIntakes(divisionId = 'am_nhac') {
  const db = await getDb();
  const rows = await db.all(
    `SELECT i.*, c.name as course_name, c.slug as course_slug, c.department as course_department
     FROM intakes i
     LEFT JOIN courses c ON c.id = i.course_id
     ORDER BY i.start_date ASC, i.id ASC`
  );

  const hydrated = rows.map((r) => ({
    ...r,
    divisionId: 'am_nhac',
    startDate: r.start_date,
    courseHref: r.course_slug ? `/am-nhac/khoa-hoc/${r.course_slug}` : null,
  }));

  return filterActiveIntakes(hydrated, divisionId, todayISO());
}

export async function getPublicPosts({ divisionId = null, page = 1, limit = 6 } = {}) {
  const db = await getDb();
  const allRows = (await db.all('SELECT * FROM posts WHERE published = 1 ORDER BY published_at DESC, id DESC')).map((p) => ({
    ...p,
    divisionId: deptToDivision(p.department),
    publishedAt: p.published_at,
  }));

  const filtered =
    divisionId && divisionId !== 'all'
      ? allRows.filter((p) => p.divisionId === divisionId)
      : allRows;

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(Math.max(1, Number(page) || 1), totalPages);
  const start = (safePage - 1) * limit;
  return {
    posts: filtered.slice(start, start + limit),
    total,
    page: safePage,
    totalPages,
  };
}

export async function getPublicPostBySlug(slug) {
  const db = await getDb();
  const row = await db.get('SELECT * FROM posts WHERE slug = ? AND published = 1', slug);
  if (!row) return null;
  return {
    ...row,
    divisionId: deptToDivision(row.department),
    publishedAt: row.published_at,
  };
}

export function buildOrganizationJsonLd(centerInfo) {
  return {
    '@context': 'https://schema.org',
    '@type': 'EducationalOrganization',
    name: centerInfo.name,
    description: PUBLIC_COPY.heroSubtitle,
    url: SITE_URL,
    telephone: centerInfo.phone,
    email: centerInfo.email,
    address: {
      '@type': 'PostalAddress',
      streetAddress: centerInfo.address,
      addressCountry: 'VN',
    },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: centerInfo.latitude,
      longitude: centerInfo.longitude,
    },
  };
}

export function buildCourseJsonLd(course, centerInfo) {
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'Course',
    name: course.name,
    description: course.summary || course.description,
    provider: {
      '@type': 'EducationalOrganization',
      name: centerInfo.name,
      sameAs: SITE_URL,
    },
  };
  if (course.tuition && course.show_tuition) {
    ld.offers = {
      '@type': 'Offer',
      price: course.tuition,
      priceCurrency: 'VND',
      category: course.department,
    };
  }
  return ld;
}
