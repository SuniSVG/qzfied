import Link from 'next/link';
import { Navbar } from '@/components/Navbar';

export default function NotFoundPage() {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Navbar />
      <main className="flex-1 flex items-center justify-center p-6 text-center">
        <div className="max-w-md w-full p-8 rounded-2xl bg-white border border-slate-200 space-y-4">
          <h1 className="text-2xl font-extrabold text-slate-900">Không tìm thấy trang</h1>
          <p className="text-sm text-slate-600">
            Đường dẫn hoặc phòng quiz bạn truy cập không tồn tại hoặc đã hết hạn.
          </p>
          <div className="flex justify-center gap-3 pt-2">
            <Link
              href="/"
              className="px-5 py-2.5 text-sm font-semibold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 transition-colors"
            >
              Về trang chủ
            </Link>
            <Link
              href="/join"
              className="px-5 py-2.5 text-sm font-semibold text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200 transition-colors"
            >
              Nhập mã phòng
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
