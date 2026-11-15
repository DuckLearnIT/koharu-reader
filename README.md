# Koharu Reader

Web đọc truyện cá nhân tối ưu cho **iPhone 11** (Safari iOS / PWA), hỗ trợ **đọc lướt dọc liên tục** và **tự động đồng bộ từ Google Drive**.

## Tính năng chính
- **Tối ưu iPhone 11 (`414×896`)**: giao diện nền tối OLED (`#09090b`), chuẩn `safe-area-inset` tai thỏ & thanh Home, nút bấm >= 44px vừa ngón cái, thêm được ra Màn hình chính (**Add to Home Screen**) như app native.
- **Đọc lướt dọc siêu mượt**: ảnh full chiều ngang, giữ sẵn `aspect-ratio` từ metadata Google Drive (không bị giật trang khi ảnh đang tải), preload trước 3 trang, ẩn/hiện HUD khi chạm màn hình, tùy chỉnh khoảng cách trang (`0px` / `6px` / `16px`).
- **Tự động cập nhật theo Google Drive**: chỉ cần kéo thả thư mục truyện mới vào Drive, web tự quét và sắp xếp theo số tự nhiên (`1, 2, ..., 10`). Hỗ trợ cả **Series nhiều chương** và **Oneshot** (ảnh để thẳng trong thư mục truyện).
- **Proxy ảnh Private**: stream ảnh trực tiếp qua `/api/image/[fileId]` kèm cache dài hạn — folder Google Drive giữ **Private**, không bị lỗi CORS hay chặn hotlink trên iOS Safari.

## Cấu trúc thư mục Google Drive gợi ý

```text
MyComics/                      <-- GOOGLE_DRIVE_ROOT_FOLDER_ID
├── Ten Truyen Oneshot/
│   ├── 001.webp
│   ├── 002.webp
│   └── 003.webp
└── Ten Truyen Series/
    ├── cover.webp             <-- Tùy chọn (nếu không có sẽ lấy trang đầu Chap 01)
    ├── Chap 01/
    │   ├── 001.webp
    │   └── 002.webp
    └── Chap 02/
        └── 001.webp
```

## Cách kết nối Google Drive (Service Account — 2 phút)
1. Vào [Google Cloud Console](https://console.cloud.google.com/), tạo Project mới -> bật **Google Drive API**.
2. Vào **IAM & Admin -> Service Accounts -> Create Service Account**, tạo key dạng **JSON** tải về máy.
3. Mở Google Drive của bạn -> chuột phải vào thư mục gốc `MyComics` -> **Share** -> chia sẻ quyền **Viewer** cho địa chỉ `client_email` trong file JSON vừa tải (thư mục vẫn giữ Private, chỉ Service Account đọc được).
4. Copy `FOLDER_ID` trên URL thư mục Drive và nội dung file JSON đặt vào biến môi trường (`.env.local` khi chạy máy tính, hoặc **Environment Variables** trên Vercel):
   - `GOOGLE_DRIVE_ROOT_FOLDER_ID`
   - `GOOGLE_SERVICE_ACCOUNT_JSON`

## Chạy thử trên máy tính

```bash
npm install
npm run dev
```

Mở `http://localhost:3000` (nếu chưa gắn Google Drive, web sẽ tự chạy chế độ Demo để bạn xem trước giao diện).

## Deploy lên Vercel & dùng trên iPhone 11
1. Đẩy thư mục `koharu-reader` lên GitHub -> vào [Vercel](https://vercel.com) chọn **Import Project**.
2. Thêm `GOOGLE_DRIVE_ROOT_FOLDER_ID` và `GOOGLE_SERVICE_ACCOUNT_JSON` vào **Environment Variables** rồi bấm **Deploy**.
3. Mở link Vercel bằng **Safari trên iPhone 11** -> bấm nút **Chia sẻ (Share)** -> **Thêm vào MH chính (Add to Home Screen)**.
