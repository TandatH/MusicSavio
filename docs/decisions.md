# Quy trình quyết định kỹ thuật (`docs/decisions.md`)

## C0 — Kiến trúc gộp 2-trong-1 trên Next.js hiện có
- **Quyết định:** Giữ nguyên **Next.js 16 App Router (`next build --webpack`) + Node.js `node:sqlite` (`data/center.sqlite`) + CSS Design Tokens (`src/app/globals.css`)**. Đặt Website Công khai tuyển sinh Trung tâm Âm nhạc **Happy Day** làm mặt tiền tại `/` và các đường dẫn tiếng Việt không dấu (`/am-nhac`, `/dang-ky-hoc-thu`, ...), đồng thời chuyển Dashboard quản trị nội bộ sang `/quan-ly` (giữ nguyên các route nội bộ `/students`, `/schedule`, `/reviews`, `/courses`, `/teachers`, `/finance`, `/admin`, `/checkin`, `/parent/[token]` và `/leads`).
- **Lý do:** Tận dụng chung cơ sở dữ liệu thật của trung tâm **Trung tâm Âm nhạc Happy Day**, cho phép Lead từ form đăng ký học thử đổ thẳng về bộ phận Giáo vụ để xử lý và chuyển thành Hồ sơ Học viên mà không phải nhập tay lại.
- **Tách biệt hiệu năng:** Trang công khai sử dụng Server Components và `PublicShell` riêng, không nạp `AppShell` hay thư viện `xlsx` phía client.

## C1 — Hệ thống Design Tokens & Màu thương hiệu
- **Token dùng chung:** Kế thừa từ `:root` trong `src/app/globals.css`:
  - Màu chính trung tâm (`--pub-primary: #2d4fe0`), nền giấy ấm (`--bg-canvas: #f6f5f1`), chữ chính độ tương phản cao (`--text-primary: #161e2e` đạt WCAG AA > 12:1 trên nền trắng).
  - Màu nhấn **Âm nhạc** (`[data-division="am_nhac"]`): `--pub-accent: #9a3412` / nền nhấn nhạt `#ffedd5` / viền `#fed7aa`.
- Đổi màu mảng Âm nhạc chỉ cần sửa CSS custom property trong `src/app/globals.css`.

## C2 — Mô hình nội dung (Content Model) & CMS nhẹ
- **Quyết định:** Ánh xạ `Division`, `CenterInfo` và văn bản tĩnh qua cấu trúc cấu hình trong `src/lib/public-content.mjs` kết hợp bảng `courses`, `teachers`, `intakes`, `posts`, `leads`, `branches`, `settings` trong SQLite. Nhân sự có quyền `canManageStudents` / `admin` có thể quản lý đợt khai giảng, bài viết và trạng thái công khai (`published`, `show_tuition`) trực tiếp tại `/leads` (Quản lý Tuyển sinh & Nội dung Web) mà không cần sửa code.

## C3 — Thu thập Lead & Chống spam
- **Validation:** Kiểm tra SĐT Việt Nam (`^(0|\+84)(3|5|7|8|9)[0-9]{8}$` sau khi chuẩn hóa dấu cách/gạch), độ dài tên 2–100 ký tự, email (nếu có), bắt buộc `divisionId = 'am_nhac'` và `consent = true`.
- **Chống spam:** Trường honeypot ẩn (`website`) + giới hạn tần suất (rate-limit) theo IP trong bộ nhớ server (`lib/rate-limit.mjs`).
- **Lead Adapter (`lib/lead-adapter.mjs`):** Mặc định lưu bảng `leads` trong SQLite và hỗ trợ chuyển tiếp qua Webhook (`process.env.LEAD_WEBHOOK_URL`) khi cấu hình biến môi trường, không lưu secret trong mã nguồn.
