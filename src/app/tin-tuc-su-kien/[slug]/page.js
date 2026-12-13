import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { PublicShell } from '../../../components/public/PublicShell';
import { SITE_URL, divisionBadgeInfo, getCenterInfo, getPublicPostBySlug } from '../../../lib/public-content.mjs';
import { formatDateVN } from '../../../lib/format.mjs';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const post = await getPublicPostBySlug(slug);
  if (!post) return { title: 'Không tìm thấy bài viết — Happy Days' };
  return {
    title: `${post.title} — Happy Days`,
    description: post.summary || post.title,
    alternates: { canonical: `${SITE_URL}/tin-tuc-su-kien/${post.slug}` },
  };
}

export default async function NewsDetailPage({ params }) {
  const { slug } = await params;
  const post = await getPublicPostBySlug(slug);
  if (!post) notFound();

  const centerInfo = await getCenterInfo();
  const badge = divisionBadgeInfo(post.divisionId);
  const paragraphs = String(post.body || '').split(/\n\n+/);

  return (
    <PublicShell division={post.divisionId === 'chung' ? 'chung' : post.divisionId} centerInfo={centerInfo}>
      <section className="pub-hero">
        <div className="pub-container">
          <Link href="/tin-tuc-su-kien" className="pub-nav-link" style={{ paddingLeft: 0, marginBottom: 8 }}>
            <ArrowLeft size={16} style={{ marginRight: 6 }} /> Quay lại Tin tức &amp; Sự kiện
          </Link>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 10 }}>
            <span className={`badge ${badge.className}`}>{badge.label}</span>
            <time dateTime={post.publishedAt} style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>
              Đăng ngày {formatDateVN(post.publishedAt)}
            </time>
          </div>
          <h1 className="pub-h1">{post.title}</h1>
          {post.summary && <p className="pub-lead-text">{post.summary}</p>}
        </div>
      </section>

      <section className="pub-section">
        <div className="pub-container">
          <article className="pub-card" style={{ maxWidth: 820, gap: 16 }}>
            <div className="pub-media-placeholder">Trung tâm Âm nhạc Happy Days — Tin tức &amp; Sự kiện</div>
            {paragraphs.map((p, idx) => (
              <p key={idx} style={{ margin: 0, fontSize: 15.5, lineHeight: 1.75, color: 'var(--pub-ink)', whiteSpace: 'pre-line' }}>
                {p}
              </p>
            ))}
            <div style={{ paddingTop: 12, borderTop: '1px solid var(--border-color)', display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <Link
                href={post.divisionId === 'chung' ? '/dang-ky-hoc-thu' : `/dang-ky-hoc-thu?division=${post.divisionId}`}
                className="pub-btn pub-btn-accent"
              >
                Đăng ký học thử miễn phí
              </Link>
              <Link href="/tin-tuc-su-kien" className="pub-btn">Xem bài viết khác</Link>
            </div>
          </article>
        </div>
      </section>
    </PublicShell>
  );
}
