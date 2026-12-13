# Danh sách nội dung & tài sản thật cần Trung tâm Âm nhạc Happy Day cung cấp (`docs/content-todo.md`)

Mọi dữ liệu mẫu đang hiển thị trên website công khai được đánh dấu rõ ràng `[SAMPLE]` hoặc `TODO: thay bằng dữ liệu thật`. Trước khi chạy quảng cáo / truyền thông chính thức, trung tâm cần cung cấp và thay thế các mục sau:

## 1. Nhận diện thương hiệu & Hình ảnh (`TODO: thay ảnh thật`)
- [ ] **Logo chính thức Trung tâm Âm nhạc Happy Day** (file `.svg` hoặc `.png` nền trong suốt, thay cho icon biểu tượng tạm ở Header/Footer).
- [ ] **Ảnh Hero & Phòng học**: ảnh không gian trung tâm và ảnh thực hành Piano, Guitar, Violin, Trống, Thanh nhạc.
- [ ] **Ảnh minh họa từng Khóa học** (`/am-nhac/khoa-hoc/...`).
- [ ] **Ảnh chân dung Giáo viên** cho trang `/giao-vien` (có sự đồng ý công khai của giáo viên).
- [ ] **Ảnh bìa Tin tức / Sự kiện / Buổi biểu diễn** cho trang `/tin-tuc-su-kien` và khối "Biểu diễn & sự kiện".

## 2. Thông tin khóa học, học phí & giáo viên thật
- [ ] Xác nhận danh sách **Khóa học Âm nhạc công khai** (`published = 1`): mô tả chi tiết, đối tượng, mục tiêu đầu ra (`outcomes`), tóm tắt giáo trình (`syllabus`) và câu hỏi thường gặp (`faq`).
- [ ] Quyết định những khóa nào **hiển thị học phí công khai** vs **hiển thị "Liên hệ để biết học phí"** (`show_tuition = 0` trong quản trị).
- [ ] Cập nhật tiểu sử (`bio`) và bằng cấp/chứng chỉ thật cho từng giáo viên được phép công khai.
- [ ] Nhập các **Đợt khai giảng thật** trong trang quản trị `/leads` → tab **Lịch khai giảng Web**.

## 3. Cảm nhận phụ huynh & Thành tích (`[SAMPLE]`)
- [ ] Cung cấp trích dẫn cảm nhận thật của phụ huynh / thành tích thi chứng chỉ (ABRSM, Trinity, Piano/Guitar recital...) có sự đồng ý công khai.

## 4. Liên hệ, Pháp lý & Kênh nhận Lead
- [ ] Xác nhận Hotline chính thức (hiện đang dùng `0909 759 026`), Email công khai, link **Facebook Fanpage**, link **Zalo OA**, và giờ làm việc chính thức.
- [ ] Rà soát pháp lý nội dung trang **[Chính sách bảo mật](/chinh-sach-bao-mat)** (`TODO: cần rà soát bởi trung tâm/pháp lý`).
- [ ] Cấu hình biến môi trường `LEAD_WEBHOOK_URL` (nếu muốn đồng bộ Lead sang Google Sheet / Zalo / Telegram ngoài việc xem trực tiếp tại `/leads`).
