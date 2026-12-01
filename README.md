# Nhịp Việc

Ứng dụng web tiếng Việt để quản lý công việc, phòng ban và nghiệm thu. Giao diện dùng được trên máy tính và điện thoại.

## Trải nghiệm trên GitHub Pages

[Mở bản trải nghiệm Nhịp Việc](https://huy61h1-coder.github.io/quanlycongviec/). Bản này khởi tạo dữ liệu mẫu và lưu thay đổi cùng tệp đính kèm trong trình duyệt hiện tại. Các thiết bị có dữ liệu riêng.

Chạy `node build-pages.mjs` để tạo trang tĩnh trong `.pages-build/`. Thư mục gốc của nhánh `gh-pages` là nguồn xuất bản. Dùng máy chủ dưới đây để chia sẻ cùng một không gian làm việc cho nhiều người.

## Triển khai bản trải nghiệm trên tên miền riêng

Nếu nền tảng lấy tệp tĩnh từ GitHub, chọn nhánh `gh-pages` và thư mục gốc `/`. Nhánh này đã có `index.html`, `app.js` và đủ CSS, JavaScript tại thư mục gốc.

Nếu nền tảng build từ nhánh `main`, chọn một trong các cấu hình sau.

| Kiểu triển khai | Cấu hình |
| --- | --- |
| Docker | Dùng `Dockerfile` ở thư mục gốc. Cổng nội bộ là `80`. |
| Tĩnh có bước build | Chạy `node build-pages.mjs` với Node.js 24. Xuất bản thư mục `.pages-build`. |

Nginx cần trả JavaScript cho `/app.js` và CSS cho `/styles.css`. Tệp bị thiếu trả mã `404`. Nếu hai đường dẫn này cùng trả HTML, kiểm tra thư mục xuất bản và quy tắc `try_files`. [Tài liệu Nginx](https://nginx.org/en/docs/http/ngx_http_core_module.html#try_files)

Cấu hình trên dùng dữ liệu mẫu lưu trong trình duyệt. Để dùng tài khoản và dữ liệu chung, chạy `server.mjs` với Node.js 24 và cấu hình reverse proxy tới cổng của tiến trình Node cho cả giao diện lẫn các đường dẫn `/api/*`.

## Chạy trên máy

Mở PowerShell trong thư mục dự án với Node.js 24 trở lên.

**Bản trải nghiệm với dữ liệu mẫu**

```powershell
node server.mjs --demo
```

Mở [Nhịp Việc trên máy](http://127.0.0.1:4173). Dùng vùng hồ sơ ở cuối thanh điều hướng để chuyển giữa Quản trị viên, Trưởng phòng và Nhân viên. Chế độ này có cơ sở dữ liệu riêng.

**Không gian làm việc thật**

```powershell
node server.mjs
```

Mở cùng địa chỉ và thiết lập tài khoản quản trị đầu tiên. Vào **Phòng ban & Nhân sự** để tạo cơ cấu, thêm thành viên, rồi mở hồ sơ của thành viên để tạo mã kích hoạt. Mã dùng một lần và hết hạn sau 24 giờ. Mỗi thành viên dùng email của mình, mã kích hoạt và mật khẩu tự đặt để đăng nhập lần đầu.

Máy chủ mặc định chỉ lắng nghe trên máy hiện tại. Nếu triển khai trên mạng nội bộ, cấu hình `NHIPVIEC_HOST`, `NHIPVIEC_PORT` và `NHIPVIEC_ORIGIN` theo địa chỉ thực tế. Dùng HTTPS qua reverse proxy khi cho nhiều thiết bị truy cập. Có thể đặt `NHIPVIEC_SETUP_CODE` để bảo vệ bước khởi tạo quản trị đầu tiên. Dữ liệu SQLite nằm trong `.data/` hoặc đường dẫn `NHIPVIEC_DATA_DIR` nếu được cấu hình.

## Giao việc và nghiệm thu

1. Quản trị viên tạo phòng ban. Quản trị viên hoặc Trưởng phòng giao việc trong phạm vi được quản lý.
2. Nhân viên cập nhật checklist, bình luận, tải tệp và ghi thời gian. Nút **Gửi nghiệm thu** chuyển việc vào cột **Chờ duyệt**.
3. Quản lý chọn **Xác nhận nghiệm thu** hoặc **Trả lại** kèm lý do. Mở thẻ việc để xem lịch sử và phần trăm checklist.
4. Vào **Báo cáo** để xem KPI, tồn đọng, tóm tắt tuần và gợi ý điều phối. **Xuất CSV** tạo tệp UTF-8 để mở bằng Excel. **Lưu PDF** mở hộp thoại in của trình duyệt.

Nhắc hạn mặc định trước 24 giờ và 2 giờ. Thông báo trình duyệt cần được bật trong **Cài đặt** và kiểm tra nhắc hạn khi ứng dụng đang mở. Lịch nghỉ nhập trong hồ sơ nhân sự và được đối chiếu khi chọn người thực hiện. Chu kỳ lặp lấy hạn chót đầu tiên làm mốc và được kiểm tra khi máy chủ cục bộ đang chạy hoặc khi dùng API của bản Sites. Gợi ý checklist sử dụng mẫu sẵn có và các quy tắc theo từ khóa. Tóm tắt tuần được tính từ dữ liệu công việc.

## Webhook tùy chọn trên máy chủ cục bộ

Đặt `NHIPVIEC_WEBHOOK_URL` thành địa chỉ HTTPS của hệ thống nhận. Có thể đặt `NHIPVIEC_WEBHOOK_TOKEN` nếu hệ thống nhận yêu cầu Bearer token. Webhook gửi các sự kiện `task.assigned` và `task.overdue`, kèm mã sự kiện để hệ thống nhận loại lượt gửi trùng. Có thể kết nối hệ thống nhận với Email, Slack, Zalo hoặc Telegram theo cấu hình của đội. Chế độ trải nghiệm bỏ qua webhook.

## Đóng gói cho Sites

```powershell
node build-site.mjs
```

Bản Sites dùng tài khoản ChatGPT, D1 để lưu công việc và R2 để lưu tệp. Khi mở Site lần đầu, chủ Site trở thành quản trị viên ứng dụng. Để một thành viên khác truy cập, email của họ cần được thêm trong hồ sơ nhân sự và được cấp quyền truy cập Site.
