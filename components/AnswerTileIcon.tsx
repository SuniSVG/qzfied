'use client';

import { Circle, Diamond, Square, Triangle } from 'lucide-react';

export const CHOICE_META = [
  {
    letter: 'A',
    bg: 'bg-rose-600',
    hover: 'hover:bg-rose-500',
    border: 'border-rose-500',
    bar: 'bg-rose-500',
    text: 'text-rose-600',
  },
  {
    letter: 'B',
    bg: 'bg-blue-600',
    hover: 'hover:bg-blue-500',
    border: 'border-blue-500',
    bar: 'bg-blue-500',
    text: 'text-blue-600',
  },
  {
    letter: 'C',
    bg: 'bg-amber-600',
    hover: 'hover:bg-amber-500',
    border: 'border-amber-500',
    bar: 'bg-amber-500',
    text: 'text-amber-600',
  },
  {
    letter: 'D',
    bg: 'bg-emerald-600',
    hover: 'hover:bg-emerald-500',
    border: 'border-emerald-500',
    bar: 'bg-emerald-500',
    text: 'text-emerald-600',
  },
] as const;

export function ChoiceShapeIcon({
  index,
  className = 'w-5 h-5',
}: {
  index: number;
  className?: string;
}) {
  if (index === 0) return <Triangle className={className} fill="currentColor" />;
  if (index === 1) return <Diamond className={className} fill="currentColor" />;
  if (index === 2) return <Circle className={className} fill="currentColor" />;
  return <Square className={className} fill="currentColor" />;
}
