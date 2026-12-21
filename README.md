# WECHOICE · Hoàng Tôn (UI prototype)

Giao diện Next.js responsive lấy cảm hứng từ ảnh tham khảo.

## Chạy thử trên máy
1. Cài Node.js phiên bản 18 trở lên.
2. Giải nén thư mục.
3. Mở terminal tại thư mục dự án và chạy:
   ```bash
   npm install
   npm run dev
   ```
4. Mở http://localhost:3000

## Đưa lên Vercel
1. Tạo repository GitHub và đẩy toàn bộ source code lên.
2. Vào https://vercel.com/new và import repository.
3. Framework chọn Next.js; nhấn Deploy.

## Lưu ý
Đây là prototype giao diện, chưa có backend, tài khoản đăng nhập, phân quyền Admin hay đồng bộ dữ liệu giữa nhiều người dùng. Số liệu demo được lưu trong localStorage của trình duyệt hiện tại. Trước khi dùng thật, cần bổ sung backend, xác thực, phân quyền và chính sách bảo mật. Không lưu trữ hoặc phân phối mật khẩu email dùng chung. Thành viên mở trang bình chọn chính thức và tự thao tác theo thể lệ.
