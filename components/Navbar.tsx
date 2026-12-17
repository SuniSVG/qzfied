'use client';

import Link from 'next/link';

export function Navbar() {
  return (
    <header className="w-full border-b border-slate-200 bg-white/95 backdrop-blur-sm sticky top-0 z-30">
      <div className="mx-auto max-w-6xl flex items-center justify-between gap-8 px-6 py-4">
        <Link
          href="/"
          className="text-xl font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          qxfied
        </Link>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
          <Link
            href="/host/create"
            className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            Tạo Quiz
          </Link>
          <Link
            href="/join"
            className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            Tham gia
          </Link>
          <Link
            href="/#thu-vien"
            className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            Thư viện
          </Link>
          <Link
            href="/guide"
            className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            Hướng dẫn
          </Link>
        </nav>

        <div className="flex items-center shrink-0">
          <Link
            href="/host/create"
            className="px-4 py-2 text-sm font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0"
          >
            Tạo phòng ngay
          </Link>
        </div>
      </div>
    </header>
  );
}
