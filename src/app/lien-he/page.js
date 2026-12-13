import { Clock, ExternalLink, MapPin, Phone } from 'lucide-react';
import { PublicShell } from '../../components/public/PublicShell';
import { AnalyticsExternalLink, AnalyticsLink } from '../../components/public/PublicBlocks';
import { SITE_URL, getCenterInfo } from '../../lib/public-content.mjs';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Liên hệ & Chỉ đường — Happy Days',
  description: 'Địa chỉ, giờ làm việc, số điện thoại, Zalo và bản đồ đường đi tới Trung tâm Âm nhạc Happy Days.',
  alternates: { canonical: `${SITE_URL}/lien-he` },
};

export default async function ContactPage() {
  const centerInfo = await getCenterInfo();
  const zalo = centerInfo.socials.find((s) => s.id === 'zalo');
  const fb = centerInfo.socials.find((s) => s.id === 'facebook');
  const mapEmbedSrc = `https://www.google.com/maps?q=${centerInfo.latitude},${centerInfo.longitude}&z=16&output=embed`;

  return (
    <PublicShell division="chung" centerInfo={centerInfo}>
      <section className="pub-hero">
        <div className="pub-container">
          <h1 className="pub-h1">Liên hệ Trung tâm {centerInfo.name}</h1>
          <p className="pub-lead-text">
            Phụ huynh có thể gọi trực tiếp, nhắn Zalo hoặc ghé trung tâm để tham quan phòng học và đặt lịch học thử.
          </p>
        </div>
      </section>

      <section className="pub-section">
        <div className="pub-container">
          <div className="pub-grid-2" style={{ gap: 24, alignItems: 'start' }}>
            <div className="pub-card" style={{ gap: 16 }}>
              <h2 style={{ margin: 0, fontSize: 20 }}>Thông tin cơ sở chính thức</h2>

              <div style={{ display: 'grid', gap: 12, fontSize: 15 }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                  <MapPin size={20} style={{ color: 'var(--pub-accent)', flexShrink: 0, marginTop: 2 }} />
                  <div>
                    <strong>Địa chỉ:</strong>
                    <div>{centerInfo.address}</div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                  <Phone size={20} style={{ color: 'var(--pub-accent)', flexShrink: 0, marginTop: 2 }} />
                  <div>
                    <strong>Hotline tư vấn:</strong>
                    <div>
                      <AnalyticsExternalLink
                        href={centerInfo.phoneHref}
                        eventName="phone_click"
                        division="chung"
                        location="contact_page"
                        style={{ fontSize: 18, fontWeight: 800, color: 'var(--pub-accent)' }}
                      >
                        {centerInfo.phone}
                      </AnalyticsExternalLink>
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                  <Clock size={20} style={{ color: 'var(--pub-accent)', flexShrink: 0, marginTop: 2 }} />
                  <div>
                    <strong>Giờ làm việc:</strong>
                    <div>{centerInfo.hours}</div>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', paddingTop: 6 }}>
                {zalo && (
                  <AnalyticsExternalLink
                    href={zalo.href}
                    target="_blank"
                    rel="noreferrer"
                    className="pub-btn pub-btn-accent"
                    eventName="zalo_click"
                    division="chung"
                    location="contact_page"
                  >
                    Nhắn Zalo tư vấn
                  </AnalyticsExternalLink>
                )}
                {fb && (
                  <a href={fb.href} target="_blank" rel="noreferrer" className="pub-btn">
                    Facebook Fanpage
                  </a>
                )}
                <AnalyticsLink
                  href="/dang-ky-hoc-thu"
                  className="pub-btn"
                  division="chung"
                  location="contact_page"
                >
                  Đặt lịch học thử online
                </AnalyticsLink>
              </div>
            </div>

            <div className="pub-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <h2 style={{ margin: 0, fontSize: 20 }}>Bản đồ đường đi</h2>
                <a href={centerInfo.mapLink} target="_blank" rel="noreferrer" className="pub-btn" style={{ minHeight: 38, padding: '6px 12px', fontSize: 13 }}>
                  Mở Google Maps <ExternalLink size={14} />
                </a>
              </div>
              <iframe
                title="Bản đồ vị trí Trung tâm Happy Days"
                src={mapEmbedSrc}
                loading="lazy"
                width="600"
                height="340"
                style={{ width: '100%', height: 320, border: 0, borderRadius: 12, background: 'var(--bg-subtle)' }}
                referrerPolicy="no-referrer-when-downgrade"
              />
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                Tọa độ GPS: {centerInfo.latitude}, {centerInfo.longitude}
              </div>
            </div>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
