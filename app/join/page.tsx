'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { normalizeRoomCode } from '@/lib/profanity';

export default function JoinPage() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeRoomCode(code);
    if (cleaned.length < 4) {
      setError('Vui lòng nhập đầy đủ mã phòng 6 ký tự.');
      return;
    }
    router.push(`/r/${cleaned}`);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Navbar />
      <main className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-md w-full p-8 rounded-2xl bg-white border border-slate-200 space-y-6">
          <div className="text-center space-y-1.5">
            <h1 className="text-2xl font-extrabold text-slate-900">Tham gia phòng quiz</h1>
            <p className="text-sm text-slate-600">
              Nhập mã phòng 6 ký tự trên màn hình của Host để bắt đầu.
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <input
              type="text"
              value={code}
              onChange={(e) => {
                setError(null);
                setCode(normalizeRoomCode(e.target.value));
              }}
              placeholder="ABC234"
              maxLength={6}
              autoFocus
              aria-label="Mã phòng"
              className="w-full px-4 py-4 text-center text-3xl font-mono font-extrabold uppercase tracking-[0.25em] bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
            <button
              type="submit"
              className="w-full py-3.5 text-sm font-bold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 transition-colors inline-flex items-center justify-center gap-2"
            >
              <span>Tiếp tục</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
