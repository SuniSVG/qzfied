# qxfied — quiz trực tiếp

Next.js 15 + React 19. Chạy như **một server Node duy nhất** (phòng được giữ trong bộ nhớ của server, hết hạn sau 2 giờ không hoạt động).

## Chạy trên máy
```bash
npm ci
cp .env.example .env.local   # điền GEMINI_API_KEY
npm run dev                   # http://localhost:3000
```

## Kiểm tra trước khi deploy
```bash
npm run typecheck
npm run build && npm start    # thử chế độ production
```

## Deploy miễn phí trên Render (khuyến nghị)
1. Đẩy thư mục này lên một repo GitHub (public hoặc private).
2. Vào https://render.com → **New → Blueprint** → chọn repo. Render đọc `render.yaml` tự động.
3. Khi được hỏi `GEMINI_API_KEY`, dán khóa API (lấy miễn phí tại Google AI Studio). Có thể để trống nếu chỉ dùng bộ đề có sẵn.
4. Bấm **Apply**. Sau khoảng 3–5 phút có URL dạng `https://qxfied.onrender.com`.

Lưu ý gói free của Render: service tự ngủ sau ~15 phút không có truy cập; lần truy cập đầu sẽ chờ ~30–60 giây. Khi server khởi động lại, các phòng đang mở sẽ mất (đây là hành vi thiết kế, phòng vốn tạm thời).

## Cấu trúc
- `app/` — trang (Next App Router) và API `app/api/rooms/*`, `app/api/quiz/*`
- `lib/room-store.ts` — trạng thái phòng (bộ nhớ process), logic điểm số, bảng xếp hạng
- `components/` — giao diện người chơi và host
