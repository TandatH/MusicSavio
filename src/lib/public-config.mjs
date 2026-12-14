export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://musicsavio.site';

export const DIVISIONS = {
  am_nhac: {
    id: 'am_nhac',
    name: 'Âm nhạc',
    shortTitle: 'Trung tâm Âm nhạc Happy Days',
    slug: '/am-nhac',
    coursesHref: '/am-nhac/khoa-hoc',
    department: 'Âm nhạc',
    tagline: 'Cảm thụ & Biểu diễn Nhạc cụ chuyên nghiệp',
    heroDescription:
      'Đào tạo Piano, Guitar, Violin, Trống và Thanh nhạc theo lộ trình từng cấp độ — linh hoạt 1 kèm 1, 2 học viên hoặc nhóm nhỏ tại Happy Days.',
    accentToken: 'am_nhac',
    highlightsTitle: 'Lộ trình & Bộ môn Âm nhạc tại Happy Days',
    specialties: [
      { title: 'Bộ môn đa dạng', detail: 'Piano, Guitar đệm hát/solo, Violin, Trống & Thanh nhạc.' },
      { title: 'Hình thức linh hoạt', detail: 'Lớp Cá nhân (1-1), lớp 2 học viên và Nhóm nhỏ thực hành.' },
      { title: 'Phòng đàn tiêu chuẩn', detail: 'Trang bị đàn tập trực tiếp tại trung tâm, hỗ trợ lịch học bù linh hoạt.' },
      { title: 'Biểu diễn & Sân khấu', detail: 'Cơ hội giao lưu báo cáo cuối khóa giúp học viên rèn bản lĩnh sân khấu.' },
    ],
    pathways: [
      { level: 'Sơ cấp (SC 1–3)', audience: 'Trẻ từ 5 tuổi & người mới bắt đầu', focus: 'Làm quen tư thế tay, nhịp phách, đọc nốt nhạc cơ bản.' },
      { level: 'Cơ bản (CB 1–3)', audience: 'Học viên đã nắm nền tảng', focus: 'Ghép 2 tay/hợp âm ổn định, hoàn thiện tiểu phẩm nhiều sắc thái.' },
      { level: 'Trung cấp & Nâng cao', audience: 'Học viên thi chứng chỉ / biểu diễn', focus: 'Kỹ thuật ngón, nhạc lý nâng cao, xử lý tác phẩm chuyên sâu.' },
    ],
    faq: [
      {
        question: 'Bé chưa có đàn ở nhà có đăng ký học thử Âm nhạc được không?',
        answer: 'Được ạ. Khi đến học thử tại Happy Days, trung tâm có sẵn đàn Piano, Guitar, Trống để bé trải nghiệm trước khi phụ huynh quyết định đầu tư nhạc cụ.',
      },
      {
        question: 'Nên chọn lớp Cá nhân (1-1), 2HV hay lớp Nhóm?',
        answer: 'Lớp 1-1 phù hợp mục tiêu tiến bộ nhanh theo tốc độ riêng; lớp 2HV hoặc Nhóm giúp bé có bạn đồng hành và tiết kiệm học phí. Giáo vụ sẽ tư vấn sau buổi học thử.',
      },
      {
        question: 'Nghỉ có phép có được dời buổi học không?',
        answer: 'Có. Hệ thống lịch thông minh của Happy Days hỗ trợ 3 chế độ điểm danh/bù rõ ràng và cập nhật ngày kết thúc trên Cổng Phụ huynh.',
      },
    ],
  },
};

export const PUBLIC_COPY = {
  brandName: 'HAPPY DAYS',
  brandSubtitle: 'Trung tâm Âm nhạc Happy Days',
  heroTitle: 'Nuôi dưỡng đam mê Âm nhạc & Tự tin biểu diễn trên sân khấu',
  heroSubtitle:
    'Đào tạo chuyên sâu Piano, Guitar, Violin, Trống và Thanh nhạc với lớp học sĩ số nhỏ, giáo viên tận tâm và lộ trình cá nhân hóa cho mọi lứa tuổi.',
  primaryCtaLabel: 'Đăng ký học thử',
  navLinks: [
    { href: '/am-nhac', label: 'Chương trình học' },
    { href: '/am-nhac/khoa-hoc', label: 'Khóa học' },
    { href: '/giao-vien', label: 'Giáo viên' },
    { href: '/lich-khai-giang', label: 'Lịch khai giảng' },
    { href: '/tin-tuc-su-kien', label: 'Tin tức' },
    { href: '/lien-he', label: 'Liên hệ' },
  ],
  whyChoose: [
    {
      title: 'Đầy đủ bộ môn nhạc cụ & thanh nhạc',
      detail: 'Từ Piano, Guitar đệm hát/solo, Violin, Trống đến Thanh nhạc — phù hợp trẻ em từ 5 tuổi, học sinh và người đi làm.',
    },
    {
      title: 'Sĩ số nhỏ: 1-1, 2 học viên hoặc nhóm ít người',
      detail: 'Giáo viên trực tiếp sửa tư thế tay, nhịp điệu và nhạc lý cho từng học viên ngay trong suốt buổi học.',
    },
    {
      title: 'Lộ trình & Lịch học bù minh bạch',
      detail: 'Học thử định hướng trước khi xếp lớp, linh hoạt đổi ca/đổi ngày và theo dõi lịch sử biểu diễn định kỳ.',
    },
    {
      title: 'Cổng Phụ huynh & Nhận xét 4 tiêu chí',
      detail: 'Phụ huynh theo dõi chuyên cần, nhận xét Nhịp điệu – Kỹ thuật – Nhạc lý – Biểu cảm và lịch sử biểu diễn của con trên điện thoại.',
    },
  ],
  testimonialsSample: [
    {
      quote: 'Bé nhà mình rất thích đi học Piano thứ 3 và thứ 5 hằng tuần. Thầy cô nhẹ nhàng, mỗi khóa đều có nhận xét kỹ giúp ba mẹ nắm được tiến độ của con.',
      author: 'Phụ huynh học viên Piano',
      divisionId: 'am_nhac',
    },
    {
      quote: 'Lớp Guitar đệm hát nhóm nhỏ rất vui, giáo viên hướng dẫn từng hợp âm nên chỉ sau một khóa mình đã tự đệm được nhiều bài yêu thích.',
      author: 'Học viên Guitar Cơ bản',
      divisionId: 'am_nhac',
    },
  ],
};

export function divisionBadgeInfo() {
  return { id: 'am_nhac', label: 'Âm nhạc', className: 'badge-music' };
}

export function normalizeDivisionParam(raw) {
  if (raw === 'am_nhac' || raw === 'Âm nhạc' || raw === 'am-nhac') return 'am_nhac';
  return null;
}
