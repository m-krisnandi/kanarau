import React from 'react';
import type { TrackCode } from '@/stores/courseStore';

/**
 * A small typographic stamp that stands for a course: the first letter of the
 * script being learned. Replaces emoji flags, which render as plain letters on
 * Windows and say "country" rather than "language".
 */
const GLYPHS: Record<TrackCode, string> = {
  JA: 'あ',
  ID: 'Id',
  MY: 'က',
  EN: 'En',
};

interface CourseGlyphProps {
  track: TrackCode;
  size?: 'sm' | 'md' | 'lg';
  tone?: 'ink' | 'paper';
  className?: string;
}

const SIZES = {
  sm: 'w-5 h-5 text-[11px] rounded-[6px]',
  md: 'w-8 h-8 text-[15px] rounded-lg',
  lg: 'w-11 h-11 text-xl rounded-xl',
};

export const CourseGlyph: React.FC<CourseGlyphProps> = ({ track, size = 'sm', tone = 'ink', className = '' }) => (
  <span
    aria-hidden="true"
    className={`inline-flex items-center justify-center shrink-0 font-display font-semibold leading-none ${SIZES[size]} ${
      tone === 'ink'
        ? 'bg-indigo-700 text-white dark:bg-indigo-300 dark:text-[#12110E]'
        : 'bg-[#ECE4D6] text-ink dark:bg-[#26231D] dark:text-[#F1ECE2]'
    } ${className}`}
  >
    {GLYPHS[track] ?? track}
  </span>
);
