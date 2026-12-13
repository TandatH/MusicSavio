import Link from 'next/link';
import { PublicShell } from '../../components/public/PublicShell';
import {
  SITE_URL,
  getCenterInfo,
  getPublicPosts,
} from '../../lib/public-content.mjs';
import { formatDateVN } from '../../lib/format.mjs';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Tin tức & Sự kiện — Happy Days',
  description: 'Cập nhật hoạt động biểu diễn Âm nhạc, mẹo luyện tập và thông báo sự kiện tại Trung tâm Âm nhạc Happy Days.',
  alternates: { canonical: `${SITE_URL}/tin-tuc-su-kien` },
};

export default async function NewsListPage({ searchParams }) {
  const sp = (await searchParams) || {};
  const page = Number(sp.page) || 1;
  const centerInfo = await getCenterInfo();
  const { posts, total, totalPages } = await getPublicPosts({ page, limit: 6 });

  return (
    <PublicShell division="am_nhac" centerInfo={centerInfo}>
      <section className="pub-hero">
        <div className="pub-container">
          <h1 className="pub-h1">Tin tức, Sự kiện &amp; Hoạt động</h1>
          <p className="pub-lead-text">
            Tổng hợp lịch báo cáo học kỳ, mẹo luyện tập nhạc cụ và thông báo mới từ Happy Days ({total} bài viết).
          </p>
        </div>
      </section>

      <section className="pub-section">
        <div className="pub-container">
          {posts.length ? (
            <div className="pub-grid-3">
              {posts.map((post) => (
                <article key={post.id} className="pub-card">
                  <div className="pub-media-placeholder">Hoạt động &amp; Tin tức Happy Days</div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span className="badge badge-music">Âm nhạc</span>
                    <time dateTime={post.publishedAt} style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                      {formatDateVN(post.publishedAt)}
                    </time>
                  </div>
                  <h2 style={{ margin: 0, fontSize: 18, lineHeight: 1.35 }}>{post.title}</h2>
                  <p style={{ margin: 0, fontSize: 14, color: 'var(--pub-muted)', lineHeight: 1.55, flex: 1 }}>
                    {post.summary}
                  </p>
                  <Link href={`/tin-tuc-su-kien/${post.slug}`} className="pub-btn">
                    Đọc bài viết
                  </Link>
                </article>
              ))}
            </div>
          ) : (
            <div className="empty-state">Chưa có bài viết nào được đăng.</div>
          )}

          {totalPages > 1 && (
            <nav aria-label="Phân trang bài viết" style={{ display: 'flex', gap: 8, marginTop: 24, justifyContent: 'center' }}>
              {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pNum) => (
                <Link
                  key={pNum}
                  href={pNum > 1 ? `/tin-tuc-su-kien?page=${pNum}` : '/tin-tuc-su-kien'}
                  className={`pub-btn ${pNum === page ? 'pub-btn-accent' : ''}`}
                >
                  Trang {pNum}
                </Link>
              ))}
            </nav>
          )}
        </div>
      </section>
    </PublicShell>
  );
}
