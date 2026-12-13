# Happy Days — Website Tuyển sinh & Quản lý Trung tâm Âm nhạc

Ứng dụng **Next.js 16 (App Router)** tích hợp 2 trong 1 cho **Trung tâm Âm nhạc Happy Days** (Piano, Guitar, Violin, Trống, Thanh nhạc):

1. **Website Công khai Giới thiệu & Tuyển sinh (`/`)**:
   - Trang chủ `/`, chương trình `/am-nhac`, khóa học, giáo viên, lịch khai giảng, tin tức/sự kiện, liên hệ, chính sách bảo mật và form `/dang-ky-hoc-thu`.
   - SEO (`sitemap.xml`, `robots.txt`, canonical, Open Graph, JSON-LD).
2. **Hệ thống Quản lý Nội bộ (`/quan-ly`, `/leads`, `/students`, `/schedule`, `/reviews`, `/courses`, `/teachers`, `/finance`, `/admin`, `/checkin`, `/parent/[token]`)**:
   - Quản lý học viên (27 mục đầy đủ theo file mẫu + Các cuộc thi & Chứng chỉ đồng bộ cho Phụ huynh & Giáo viên).
   - Lịch học, điểm danh 3 trường hợp vắng (TH1/TH2/TH3), xếp lịch bù & dạy thay, duyệt nhận xét trước khi gửi Cổng Phụ huynh.
   - Chấm công QR + GPS cho giáo viên & tính lương theo ca (1-1 / 2HV / Nhóm).
   - Học phí, VietQR, kho giáo trình, thu-chi-lợi nhuận và phân quyền động khóa/mở từng tính năng bởi Admin.

## Chạy cục bộ (Local)

```bash
# Cài dependencies
npm install

# Chạy chế độ phát triển (cổng 3000)
npm run dev

# Chạy bộ test tự động
npm test

# Build & chạy Production
npm run build
npm start
```

## Tài liệu, Supabase & Biến môi trường
- Biến môi trường mẫu: [`.env.example`](.env.example) *(sao chép thành `.env.local`, không đẩy file `.env.local` lên GitHub)*.
- Migration PostgreSQL cho Supabase (`happydays-center`): [`supabase/migrations/20261213000001_initial_schema.sql`](supabase/migrations/20261213000001_initial_schema.sql).
- Quyết định kỹ thuật: [`docs/decisions.md`](docs/decisions.md).
- Danh sách nội dung & hình ảnh thay thế: [`docs/content-todo.md`](docs/content-todo.md).
