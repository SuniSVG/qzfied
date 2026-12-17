import Link from 'next/link';
import { Navbar } from '@/components/Navbar';

export default function GuidePage() {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Navbar />
      <main className="mx-auto max-w-4xl w-full px-6 py-12 space-y-10">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
            Hướng dẫn sử dụng qxfied
          </h1>
          <p className="mt-2 text-base text-slate-600">
            Tổ chức trò chơi trắc nghiệm trực tiếp miễn phí cho lớp học, hội thảo hoặc nhóm bạn mà không cần đăng ký tài khoản.
          </p>
        </div>

        <section className="p-6 rounded-2xl border border-slate-200 bg-white space-y-4">
          <h2 className="text-xl font-bold text-slate-900">01. Dành cho Host (Người chủ trì)</h2>
          <ul className="space-y-2.5 text-sm text-slate-700 leading-relaxed list-disc pl-5">
            <li>
              <strong>Tạo bộ câu hỏi:</strong> Vào mục Tạo Quiz, tải lên tài liệu (PDF, DOCX, TXT, MD hoặc ảnh chụp trang sách), dán văn bản hoặc nhập chủ đề. Chọn số câu (5–50), độ khó, ngôn ngữ và thời gian mỗi câu.
            </li>
            <li>
              <strong>Kiểm định AI &amp; chỉnh sửa:</strong> AI tự động phân tích nội dung, sinh câu hỏi và rà soát độ chính xác. Bạn có thể sửa trực tiếp hoặc bấm sinh lại từng câu trước khi mở phòng.
            </li>
            <li>
              <strong>Điều khiển trận đấu:</strong> Chiếu màn hình Lobby để người chơi quét QR. Bật/tắt nhạc nền theo tâm trạng, chế độ thích ứng độ khó tự động và theo dõi bảng xếp hạng trượt trực tiếp.
            </li>
            <li>
              <strong>Cải tiến sau trận:</strong> Sau khi kết thúc, xuất bảng điểm CSV hoặc nhờ AI phân tích các câu có tỷ lệ sai cao để nâng cấp bộ đề cho lần sau.
            </li>
          </ul>
        </section>

        <section className="p-6 rounded-2xl border border-slate-200 bg-white space-y-4">
          <h2 className="text-xl font-bold text-slate-900">02. Dành cho Player (Người chơi)</h2>
          <ul className="space-y-2.5 text-sm text-slate-700 leading-relaxed list-disc pl-5">
            <li>
              <strong>Tham gia nhanh:</strong> Quét mã QR trên màn hình của Host hoặc nhập mã phòng 6 ký tự tại trang Tham gia.
            </li>
            <li>
              <strong>Tính điểm công bằng:</strong> Trả lời đúng càng nhanh điểm càng cao (từ 500 đến 1.000 điểm) kèm thưởng chuỗi trả lời đúng liên tiếp. Mọi đồng hồ đều tính theo server.
            </li>
            <li>
              <strong>Kết nối lại tức thì:</strong> Mã phiên khách được lưu tự động trên máy; nếu lỡ tải lại trang, bạn sẽ tự động trở lại đúng vị trí và điểm số cũ.
            </li>
          </ul>
        </section>

        <section className="p-6 rounded-2xl border border-slate-200 bg-white space-y-3">
          <h2 className="text-xl font-bold text-slate-900">03. Quyền riêng tư &amp; bản quyền tài liệu</h2>
          <p className="text-sm text-slate-700 leading-relaxed">
            qxfied hoạt động hoàn toàn ở chế độ khách. Bộ đề được lưu cục bộ trên trình duyệt của bạn, dữ liệu phòng live trên server chỉ tồn tại trong thời gian trận đấu diễn ra và tự động giải phóng sau 2 giờ không hoạt động (hoặc 30 phút không còn ai kết nối). Vui lòng chỉ tải lên tài liệu bạn có quyền sử dụng cho mục đích giảng dạy hoặc nội bộ.
          </p>
        </section>

        <div className="flex items-center gap-4">
          <Link
            href="/host/create"
            className="px-5 py-3 text-sm font-semibold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 transition-colors"
          >
            Bắt đầu tạo quiz
          </Link>
          <Link
            href="/join"
            className="px-5 py-3 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 transition-colors"
          >
            Nhập mã phòng
          </Link>
        </div>
      </main>
    </div>
  );
}
