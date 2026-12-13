# Happy Days — Website Tuyển sinh & Quản lý Trung tâm Âm nhạc

Ứng dụng **Next.js 16 (App Router)** tích hợp 2 trong 1 cho **Trung tâm Âm nhạc Happy Days** (Piano, Guitar, Violin, Trống, Thanh nhạc), hỗ trợ song song **Supabase PostgreSQL** (Cloudflare Workers) và **SQLite cục bộ** (phát triển / kiểm thử offline).

## Tính năng chính
1. **Website Công khai Giới thiệu & Tuyển sinh (`/`)**:
   - Trang chủ `/`, chương trình `/am-nhac`, khóa học, giáo viên, lịch khai giảng, tin tức/sự kiện, liên hệ, chính sách bảo mật và form `/dang-ky-hoc-thu`.
   - SEO (`sitemap.xml`, `robots.txt`, canonical, Open Graph, JSON-LD).
2. **Hệ thống Quản lý Nội bộ (`/quan-ly`, `/leads`, `/students`, `/schedule`, `/reviews`, `/courses`, `/teachers`, `/finance`, `/admin`, `/checkin`, `/parent/[token]`)**:
   - Quản lý học viên (27 mục đầy đủ theo file mẫu + Các cuộc thi & Chứng chỉ đồng bộ cho Phụ huynh & Giáo viên).
   - Lịch học, điểm danh 3 trường hợp vắng (TH1/TH2/TH3), xếp lịch bù & dạy thay, duyệt nhận xét trước khi gửi Cổng Phụ huynh.
   - Chấm công QR + GPS cho giáo viên & tính lương theo ca (1-1 / 2HV / Nhóm).
   - Học phí, VietQR, kho giáo trình, thu-chi-lợi nhuận và phân quyền động khóa/mở từng tính năng bởi Admin.

## Deploy tự động trên Cloudflare Workers qua GitHub + Supabase
1. Trên **Cloudflare Dashboard → Workers & Pages → Create → Workers → Import a repository**, chọn repo GitHub này (`main`).
2. Cấu hình Build & Deploy:
   - **Build command:** `npm run build:vinext`
   - **Deploy command:** `npx wrangler deploy`
3. Thêm 2 biến bí mật (**Variables and Secrets → Secret**):
   - `DATABASE_URL`: chuỗi kết nối PostgreSQL **Transaction Pooler (port 6543)** từ Supabase Dashboard (`happydays-center` → nút **Connect**).
   - `SESSION_SECRET`: chuỗi ngẫu nhiên dài ≥ 32 ký tự để ký phiên đăng nhập.

## Chạy cục bộ (Local)

```bash
# Cài dependencies
npm install

# Chạy chế độ phát triển Next.js (cổng 3000)
npm run dev

# Chạy toàn bộ bộ test tự động
npm test

# Build Cloudflare Workers (vinext)
npm run build:vinext

# Build & chạy Next.js Production
npm run build
npm start
```

## Tài liệu & Migration
- Biến môi trường mẫu: [`.env.example`](.env.example) *(không commit `.env.local`)*.
- Migration PostgreSQL cho Supabase (`happydays-center`): [`supabase/migrations/20261213000001_initial_schema.sql`](supabase/migrations/20261213000001_initial_schema.sql).
- Cấu hình Cloudflare Workers: [`wrangler.jsonc`](wrangler.jsonc) & [`vite.config.ts`](vite.config.ts).
