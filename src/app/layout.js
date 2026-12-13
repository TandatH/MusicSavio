import './globals.css';

export const metadata = {
  title: 'Happy Days — Trung tâm Âm nhạc',
  description: 'Trung tâm Âm nhạc Happy Days: đào tạo Piano, Guitar, Violin, Trống, Thanh nhạc và hệ thống quản lý học viên, lịch học, điểm danh, tài chính.',
  manifest: '/manifest.json',
  icons: {
    icon: '/images/logo-emblem.jpg',
    apple: '/images/logo-emblem.jpg',
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#1d4ed8',
};

export default function RootLayout({ children }) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
