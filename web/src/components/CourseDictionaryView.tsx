import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Volume2, ChevronDown } from 'lucide-react';
import { courseApi, type CourseDictionaryEntry } from '@/services/api';
import { useTranslation } from '@/stores/languageStore';
import { useCourseStore } from '@/stores/courseStore';
import { formatCourseLevel } from '@/utils/courseLevel';
import { playUniversalAudio } from '@/utils/audioPlayer';

const LEVELS: Record<string, string[]> = {
  ID: ['BIPA-1', 'BIPA-2', 'BIPA-3', 'BIPA-4', 'BIPA-5', 'BIPA-6', 'BIPA-7'],
  MY: ['FOUNDATION', 'MLT-1', 'MLT-2', 'MLT-3', 'MLT-4'],
  EN: ['TOEIC-1', 'TOEIC-2', 'TOEIC-3', 'IELTS-1', 'IELTS-2', 'IELTS-3'],
};

const COPY = {
  id: {
    title: 'Kamus',
    subtitle: (course: string) => `Semua kosakata dan frasa kursus ${course}`,
    placeholder: 'Cari kata, cara baca, atau arti…',
    all: 'Semua level',
    count: (n: number, capped: boolean) => (capped ? `${n}+ hasil` : `${n} hasil`),
    empty: 'Tidak ada yang cocok.',
    emptyHint: 'Coba kata lain, atau cari di semua level.',
    searchAll: 'Cari di semua level',
    example: 'Contoh',
    listen: 'Dengarkan',
  },
  en: {
    title: 'Dictionary',
    subtitle: (course: string) => `Every word and phrase in the ${course} course`,
    placeholder: 'Search a word, reading or meaning…',
    all: 'All levels',
    count: (n: number, capped: boolean) => (capped ? `${n}+ results` : `${n} results`),
    empty: 'Nothing matches.',
    emptyHint: 'Try another word, or search all levels.',
    searchAll: 'Search all levels',
    example: 'Example',
    listen: 'Listen',
  },
  my: {
    title: 'အဘိဓာန်',
    subtitle: (course: string) => `${course} သင်ခန်းစာရှိ စကားလုံးနှင့် စကားစုများ`,
    placeholder: 'စကားလုံး၊ အသံထွက် သို့မဟုတ် အဓိပ္ပာယ် ရှာရန်…',
    all: 'အဆင့်အားလုံး',
    count: (n: number, capped: boolean) => (capped ? `ရလဒ် ${n}+ ခု` : `ရလဒ် ${n} ခု`),
    empty: 'ကိုက်ညီသည့် စကားလုံး မရှိပါ။',
    emptyHint: 'အခြားစကားလုံး ရှာကြည့်ပါ သို့မဟုတ် အဆင့်အားလုံးတွင် ရှာပါ။',
    searchAll: 'အဆင့်အားလုံးတွင် ရှာရန်',
    example: 'ဥပမာ',
    listen: 'နားထောင်ရန်',
  },
} as const;

const COURSE_NAME: Record<string, Record<string, string>> = {
  ID: { id: 'Bahasa Indonesia', en: 'Indonesian', my: 'အင်ဒိုနီးရှားဘာသာ' },
  MY: { id: 'Bahasa Myanmar', en: 'Burmese', my: 'မြန်မာဘာသာ' },
  EN: { id: 'Bahasa Inggris', en: 'English', my: 'အင်္ဂလိပ်ဘာသာ' },
};

const LIMIT = 80;

/** Dictionary for non-Japanese courses: searches the active track's own course items. */
export const CourseDictionaryView: React.FC = () => {
  const { language } = useTranslation();
  const { activeTrack, activeLevel, targetLanguage } = useCourseStore();
  const copy = COPY[(language in COPY ? language : 'en') as keyof typeof COPY];
  const levels = LEVELS[activeTrack] ?? [];

  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [level, setLevel] = useState<string>(activeLevel || '');
  const [results, setResults] = useState<CourseDictionaryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<number | null>(null);
  const requestId = useRef(0);

  useEffect(() => setLevel(activeLevel || ''), [activeLevel]);

  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(query.trim()), 220);
    return () => window.clearTimeout(id);
  }, [query]);

  useEffect(() => {
    const current = ++requestId.current;
    setLoading(true);
    courseApi
      .search(activeTrack, debounced, language, level || undefined, LIMIT)
      .then((res) => {
        if (current === requestId.current) setResults(res.data || []);
      })
      .catch(() => {
        if (current === requestId.current) setResults([]);
      })
      .finally(() => {
        if (current === requestId.current) setLoading(false);
      });
  }, [activeTrack, debounced, language, level]);

  const courseName = COURSE_NAME[activeTrack]?.[language] ?? activeTrack;
  const ttsLang = targetLanguage || activeTrack.toLowerCase();
  const capped = results.length >= LIMIT;
  const grouped = useMemo(() => {
    if (level) return [{ level, items: results }];
    const map = new Map<string, CourseDictionaryEntry[]>();
    for (const r of results) map.set(r.level_code, [...(map.get(r.level_code) || []), r]);
    return [...map.entries()].map(([lv, items]) => ({ level: lv, items }));
  }, [results, level]);

  return (
    <div className="pb-24 max-w-md md:max-w-2xl mx-auto">
      <header className="pt-4 pb-4">
        <p className="eyebrow">{courseName}</p>
        <h1 className="font-display text-[2rem] leading-tight font-medium text-ink dark:text-[#F1ECE2] mt-1">{copy.title}</h1>
        <p className="text-sm text-muted dark:text-[#A8A091] mt-1">{copy.subtitle(courseName)}</p>
      </header>

      <div className="sticky top-14 z-10 -mx-3 px-3 sm:-mx-4 sm:px-4 pt-1 pb-3 bg-paper dark:bg-[#12110E]">
        <label className="relative block">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#A8A29E] dark:text-slate-500" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={copy.placeholder}
            className="w-full h-11 pl-10 pr-3 rounded-xl bg-white dark:bg-[#1B1915] border border-[#E7E0D5] dark:border-[#2D2A23] text-[15px] text-[#1E1B18] dark:text-slate-100 placeholder:text-[#A8A29E] dark:placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15"
          />
        </label>
        <div className="flex gap-1.5 overflow-x-auto scrollbar-none mt-2.5 -mx-1 px-1">
          {['', ...levels].map((lv) => {
            const active = level === lv;
            return (
              <button
                key={lv || 'all'}
                type="button"
                onClick={() => setLevel(lv)}
                className={`shrink-0 h-8 px-3 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#1E1B18] text-[#F5F0E7] dark:bg-slate-100 dark:text-[#12110E]'
                    : 'text-[#57534E] dark:text-slate-400 hover:bg-[#E4DBCC] dark:hover:bg-slate-800'
                }`}
              >
                {lv ? formatCourseLevel(activeTrack, lv, language) : copy.all}
              </button>
            );
          })}
        </div>
      </div>

      <p className="text-xs text-[#A8A29E] dark:text-slate-500 px-1 pb-2" aria-live="polite">
        {loading ? '…' : copy.count(results.length, capped)}
      </p>

      {!loading && results.length === 0 ? (
        <div className="px-1 py-10">
          <p className="text-[15px] font-semibold text-[#1E1B18] dark:text-slate-100">{copy.empty}</p>
          <p className="text-[13px] text-[#78716C] dark:text-slate-400 mt-1">{copy.emptyHint}</p>
          {level && (
            <button
              type="button"
              onClick={() => setLevel('')}
              className="mt-3 text-[13px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              {copy.searchAll} →
            </button>
          )}
        </div>
      ) : (
        grouped.map((group) => (
          <section key={group.level} className="mb-4">
            {!level && (
              <h2 className="eyebrow px-1 pt-3 pb-1.5">
                {formatCourseLevel(activeTrack, group.level, language)}
              </h2>
            )}
            <ul className="divide-y divide-[#E4DBCC] dark:divide-[#26231D] border-y border-[#E4DBCC] dark:border-[#26231D]">
              {group.items.map((item) => {
                const open = openId === item.id;
                const hasDetail = Boolean(item.example_sentence || item.notes);
                return (
                  <li key={item.id}>
                    <div className="flex items-start gap-3 py-3 px-1">
                      <button
                        type="button"
                        onClick={() => hasDetail && setOpenId(open ? null : item.id)}
                        aria-expanded={hasDetail ? open : undefined}
                        className={`flex-1 min-w-0 text-left ${hasDetail ? 'cursor-pointer' : 'cursor-default'}`}
                      >
                        <span className="flex items-baseline gap-2 flex-wrap">
                          <span className="text-[17px] font-bold text-[#1E1B18] dark:text-slate-100 leading-snug">{item.target_text}</span>
                          {item.reading && item.reading !== item.target_text && (
                            <span className="text-xs text-indigo-600 dark:text-indigo-400">{item.reading}</span>
                          )}
                        </span>
                        <span className="block text-[14px] text-[#57534E] dark:text-slate-300 mt-0.5 leading-relaxed">{item.meaning}</span>
                      </button>
                      <div className="flex items-center gap-0.5 shrink-0 pt-0.5">
                        <button
                          type="button"
                          onClick={() => playUniversalAudio(item.target_text, ttsLang)}
                          aria-label={copy.listen}
                          className="w-9 h-9 rounded-full flex items-center justify-center text-[#78716C] dark:text-slate-400 hover:bg-[#E4DBCC] dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer"
                        >
                          <Volume2 className="w-4 h-4" />
                        </button>
                        {hasDetail && (
                          <ChevronDown
                            className={`w-4 h-4 text-[#A8A29E] transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
                            aria-hidden
                          />
                        )}
                      </div>
                    </div>
                    {open && (
                      <div className="px-1 pb-3.5 -mt-1 space-y-1.5">
                        {item.example_sentence && (
                          <p className="text-[13px] leading-relaxed">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-[#A8A29E] dark:text-slate-500 mr-1.5">{copy.example}</span>
                            <span className="text-[#1E1B18] dark:text-slate-100">{item.example_sentence}</span>
                            {item.example_meaning && item.example_meaning !== item.example_sentence && (
                              <span className="block text-[#78716C] dark:text-slate-400">{item.example_meaning}</span>
                            )}
                          </p>
                        )}
                        {item.notes && <p className="text-[13px] text-[#78716C] dark:text-slate-400 leading-relaxed">{item.notes}</p>}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </div>
  );
};
