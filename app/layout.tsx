import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin', 'vietnamese'],
  weight: ['500', '600', '700'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'qxfied — Quiz trực tiếp tích hợp AI',
  description:
    'Nền tảng quiz trực tiếp kiểu Kahoot dành cho khách, tích hợp AI tạo và kiểm định câu hỏi từ tài liệu, mã QR, bảng xếp hạng live và nhạc nền.',
  openGraph: {
    title: 'qxfied — Quiz trực tiếp tích hợp AI',
    description:
      'Tạo bộ câu hỏi từ tài liệu hoặc chủ đề bằng AI trong vài giây, quét QR tham gia ngay không cần tài khoản.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'qxfied — Quiz trực tiếp tích hợp AI',
    description:
      'Tạo bộ câu hỏi từ tài liệu hoặc chủ đề bằng AI trong vài giây, quét QR tham gia ngay không cần tài khoản.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className={`${plusJakarta.variable} ${jetbrainsMono.variable}`}>
      <body suppressHydrationWarning className="min-h-screen bg-slate-50 text-slate-900 selection:bg-indigo-600 selection:text-white">
        {children}
      </body>
    </html>
  );
}
