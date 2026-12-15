import React, { useState, useEffect } from 'react';
import { useCourseStore, type TargetLanguage, type TrackCode } from '@/stores/courseStore';
import { useLanguageStore } from '@/stores/languageStore';
import type { Language } from '@/locales/translations';
import { X, ArrowRight } from 'lucide-react';
import { CourseGlyph } from './CourseGlyph';

interface LanguageOption {
  code: Language;
  name: string;
  nativeName: string;
  flag: string;
}

interface LevelOption {
  code: string;
  nameId: string;
  nameEn: string;
  nameMy: string;
  descId: string;
  descEn: string;
  descMy: string;
}

interface TargetOption {
  code: TargetLanguage;
  trackCode: TrackCode;
  nameId: string;
  nameEn: string;
  nameMy: string;
  flag: string;
  levels: LevelOption[];
}

const MY_LANG_OPTIONS: LanguageOption[] = [
  { code: 'my', name: 'Burmese', nativeName: 'မြန်မာဘာသာ', flag: '🇲🇲' },
  { code: 'id', name: 'Bahasa Indonesia', nativeName: 'Bahasa Indonesia', flag: '🇮🇩' },
  { code: 'en', name: 'English', nativeName: 'English', flag: '🇬🇧' },
];

const TARGET_COURSES: TargetOption[] = [
  {
    code: 'id',
    trackCode: 'ID',
    nameId: 'Bahasa Indonesia (BIPA)',
    nameEn: 'Indonesian (BIPA)',
    nameMy: 'အင်ဒိုနီးရှားဘာသာစကား (BIPA)',
    flag: '🇮🇩',
    levels: [
      {
        code: 'BIPA-1',
        nameId: 'BIPA 1',
        nameEn: 'BIPA 1',
        nameMy: 'BIPA 1',
        descId: 'Pemula: salam, perkenalan diri & kebutuhan sehari-hari',
        descEn: 'Beginner: greetings, self-introduction & daily needs',
        descMy: 'အခြေခံ- နှုတ်ဆက်ခြင်း၊ မိမိကိုယ်ကို မိတ်ဆက်ခြင်းနှင့် နေ့စဉ်လိုအပ်ချက်များ',
      },
      {
        code: 'BIPA-2',
        nameId: 'BIPA 2',
        nameEn: 'BIPA 2',
        nameMy: 'BIPA 2',
        descId: 'Dasar: rutinitas, belanja, arah & kesehatan',
        descEn: 'Elementary: routines, shopping, directions & health',
        descMy: 'အခြေခံအဆင့်- နေ့စဉ်ဘဝ၊ ဈေးဝယ်ခြင်း၊ လမ်းညွှန်နှင့် ကျန်းမာရေး',
      },
      {
        code: 'BIPA-3',
        nameId: 'BIPA 3',
        nameEn: 'BIPA 3',
        nameMy: 'BIPA 3',
        descId: 'Madya awal: pengalaman, pendapat & imbuhan ber-, me-, di-, ter-',
        descEn: 'Lower-intermediate: experiences, opinions & affixes ber-, me-, di-, ter-',
        descMy: 'အလယ်အလတ်အစ- အတွေ့အကြုံ၊ ထင်မြင်ချက်နှင့် ber-, me-, di-, ter- ရှေ့ဆက်များ',
      },
      {
        code: 'BIPA-4',
        nameId: 'BIPA 4',
        nameEn: 'BIPA 4',
        nameMy: 'BIPA 4',
        descId: 'Madya: dunia kerja, layanan publik, berita & -kan, -i, ke-an, pe-an',
        descEn: 'Intermediate: work, public services, news & -kan, -i, ke-an, pe-an',
        descMy: 'အလယ်အလတ်- အလုပ်ခွင်၊ အများပြည်သူဝန်ဆောင်မှုနှင့် သတင်း',
      },
      {
        code: 'BIPA-5',
        nameId: 'BIPA 5',
        nameEn: 'BIPA 5',
        nameMy: 'BIPA 5',
        descId: 'Madya atas: isu sosial, argumentasi, surat resmi & idiom',
        descEn: 'Upper-intermediate: social issues, argumentation, formal letters & idioms',
        descMy: 'အလယ်အလတ်အထက်- လူမှုရေး၊ ဆင်ခြေပေးခြင်း၊ တရားဝင်စာနှင့် အသုံးအနှုန်းများ',
      },
      {
        code: 'BIPA-6',
        nameId: 'BIPA 6',
        nameEn: 'BIPA 6',
        nameMy: 'BIPA 6',
        descId: 'Lanjut: bahasa akademik, presentasi, data & ejaan baku (EYD)',
        descEn: 'Advanced: academic language, presentations, data & standard spelling (EYD)',
        descMy: 'အဆင့်မြင့်- ပညာရပ်ဆိုင်ရာဘာသာစကား၊ တင်ပြချက်နှင့် စံစာလုံးပေါင်း',
      },
      {
        code: 'BIPA-7',
        nameId: 'BIPA 7',
        nameEn: 'BIPA 7',
        nameMy: 'BIPA 7',
        descId: 'Mahir: peribahasa, sastra, retorika, bahasa hukum & kenegaraan',
        descEn: 'Mastery: proverbs, literature, rhetoric, legal & state language',
        descMy: 'ကျွမ်းကျင်- စကားပုံ၊ စာပေ၊ ဟောပြောနည်းနှင့် ဥပဒေဘာသာစကား',
      },
    ],
  },
  {
    code: 'my',
    trackCode: 'MY',
    nameId: 'Bahasa Myanmar (Burmese)',
    nameEn: 'Burmese (Myanmar)',
    nameMy: 'မြန်မာဘာသာစကား',
    flag: '🇲🇲',
    levels: [
      {
        code: 'FOUNDATION',
        nameId: 'Fondasi Aksara',
        nameEn: 'Alphabet Foundation',
        nameMy: 'အက္ခရာအခြေခံ',
        descId: '33 Konsonan Akshara & Vokal Dasar',
        descEn: '33 Burmese Consonants & Core Vowels',
        descMy: 'အခြေခံဗျည်း ၃၃ လုံးနှင့် သရများ',
      },
      {
        code: 'MLT-1',
        nameId: 'Myanmar 1 (Dasar)',
        nameEn: 'Burmese 1 (Elementary)',
        nameMy: 'အဆင့် ၁ (အခြေခံ)',
        descId: 'Vokal & nada, partikel kalimat, kata kerja inti & kebutuhan harian',
        descEn: 'Vowels & tones, sentence particles, core verbs & daily needs',
        descMy: 'အသံထွက်စည်းမျဉ်းများနှင့် နေ့စဉ်သုံးစကားလုံးများ',
      },
      {
        code: 'MLT-2',
        nameId: 'Myanmar 2 (Pra-Menengah)',
        nameEn: 'Burmese 2 (Pre-Intermediate)',
        nameMy: 'အဆင့် ၂ (အလယ်အလတ်အစ)',
        descId: 'Pola SOV, kala lampau & akan datang, kata hubung & dialog',
        descEn: 'SOV Sentence Patterns, Particles & Dialogues',
        descMy: 'ဝါကျတည်ဆောက်ပုံနှင့် လက်တွေ့စကားပြော',
      },
      {
        code: 'MLT-3',
        nameId: 'Myanmar 3 (Menengah)',
        nameEn: 'Burmese 3 (Intermediate)',
        nameMy: 'အဆင့် ၃ (အလယ်အလတ်)',
        descId: 'Kerja, kesehatan, budaya, berita & ragam sopan',
        descEn: 'Work, health, culture, news & polite register',
        descMy: 'စာဖတ်စွမ်းရည်နှင့် လူမှုဆက်ဆံရေး',
      },
      {
        code: 'MLT-4',
        nameId: 'Myanmar 4 (Mahir)',
        nameEn: 'Burmese 4 (Advanced)',
        nameMy: 'အဆင့် ၄ (ကျွမ်းကျင်)',
        descId: 'Ragam tulis, bahasa resmi, idiom & sastra Myanmar',
        descEn: 'Literary Burmese & Advanced Proficiency',
        descMy: 'အဆင့်မြင့် စာပေဘာသာစကားနှင့် ရေးသားချက်များ',
      },
    ],
  },
  {
    code: 'ja',
    trackCode: 'JA',
    nameId: 'Bahasa Jepang (JLPT)',
    nameEn: 'Japanese (JLPT)',
    nameMy: 'ဂျပန်ဘာသာစကား (JLPT)',
    flag: '🇯🇵',
    levels: [
      {
        code: 'N5',
        nameId: 'JLPT N5',
        nameEn: 'JLPT N5',
        nameMy: 'JLPT N5',
        descId: 'Tingkat Pemula Dasar',
        descEn: 'Beginner Level',
        descMy: 'အခြေခံစတင်သူအဆင့်',
      },
      {
        code: 'N4',
        nameId: 'JLPT N4',
        nameEn: 'JLPT N4',
        nameMy: 'JLPT N4',
        descId: 'Tingkat Dasar Lanjutan',
        descEn: 'Elementary Level',
        descMy: 'အခြေခံအဆင့်မြင့်',
      },
      {
        code: 'N3',
        nameId: 'JLPT N3',
        nameEn: 'JLPT N3',
        nameMy: 'JLPT N3',
        descId: 'Tingkat Menengah',
        descEn: 'Intermediate Level',
        descMy: 'အလယ်အလတ်အဆင့်',
      },
      {
        code: 'N2',
        nameId: 'JLPT N2',
        nameEn: 'JLPT N2',
        nameMy: 'JLPT N2',
        descId: 'Tingkat Menengah Atas',
        descEn: 'Upper-Intermediate Level',
        descMy: 'အထက်တန်းအလယ်အလတ်',
      },
      {
        code: 'N1',
        nameId: 'JLPT N1',
        nameEn: 'JLPT N1',
        nameMy: 'JLPT N1',
        descId: 'Tingkat Mahir Profesional',
        descEn: 'Advanced Professional Level',
        descMy: 'ကျွမ်းကျင်အဆင့်',
      },
    ],
  },
  {
    code: 'en',
    trackCode: 'EN',
    nameId: 'Bahasa Inggris (TOEIC/IELTS)',
    nameEn: 'English (TOEIC/IELTS)',
    nameMy: 'အင်္ဂလိပ်ဘာသာစကား (TOEIC/IELTS)',
    flag: '🇬🇧',
    levels: [
      {
        code: 'CEFR-A2',
        nameId: 'Elementary (A2)',
        nameEn: 'Elementary (A2)',
        nameMy: 'Elementary (A2)',
        descId: 'Percakapan Praktis & Kosakata Sehari-hari',
        descEn: 'Practical English & Daily Vocabulary',
        descMy: 'လက်တွေ့သုံး အင်္ဂလိပ်စကားပြောနှင့် အခြေခံများ',
      },
      {
        code: 'CEFR-B1',
        nameId: 'Intermediate (B1)',
        nameEn: 'Intermediate (B1)',
        nameMy: 'Intermediate (B1)',
        descId: 'Bahasa Inggris Kerja & Percakapan Lancar',
        descEn: 'Workplace & Conversational English',
        descMy: 'အလုပ်ခွင်သုံး အင်္ဂလိပ်စကားပြော',
      },
      {
        code: 'CEFR-B2',
        nameId: 'Upper-Int (B2)',
        nameEn: 'Upper-Int (B2)',
        nameMy: 'Upper-Int (B2)',
        descId: 'Negosiasi, Presentasi & Persiapan IELTS 6.5+',
        descEn: 'Business Fluency & IELTS 6.5+ Prep',
        descMy: 'စီးပွားရေးသုံးနှင့် IELTS 6.5+ ပြင်ဆင်မှု',
      },
      {
        code: 'CEFR-C1',
        nameId: 'Advanced (C1)',
        nameEn: 'Advanced (C1)',
        nameMy: 'Advanced (C1)',
        descId: 'Komunikasi Profesional & Akademik',
        descEn: 'Professional & Academic Communication',
        descMy: 'အဆင့်မြင့် ပရော်ဖက်ရှင်နယ် အင်္ဂလိပ်စာ',
      },
    ],
  },
];

export const CourseSwitcherModal: React.FC = () => {
  const { isModalOpen, setModalOpen, targetLanguage, activeTrack, activeLevel, switchCourse } = useCourseStore();
  const currentLanguage = useLanguageStore((state) => state.language);

  const [selectedMyLang, setSelectedMyLang] = useState<Language>(currentLanguage);
  const [selectedTarget, setSelectedTarget] = useState<TargetLanguage>(targetLanguage);
  const [selectedTrack, setSelectedTrack] = useState<TrackCode>(activeTrack);
  const [selectedLevel, setSelectedLevel] = useState<string>(activeLevel);
  const [isApplying, setIsApplying] = useState(false);

  useEffect(() => {
    if (isModalOpen) {
      setSelectedMyLang(currentLanguage);
      setSelectedTarget(targetLanguage);
      setSelectedTrack(activeTrack);
      setSelectedLevel(activeLevel);
    }
  }, [isModalOpen, currentLanguage, targetLanguage, activeTrack, activeLevel]);

  if (!isModalOpen) return null;

  const currentTargetMeta: TargetOption = TARGET_COURSES.find((c) => c.code === selectedTarget) || TARGET_COURSES[0]!;
  if (!currentTargetMeta) return null;

  const handleSelectTarget = (target: TargetOption) => {
    setSelectedTarget(target.code);
    setSelectedTrack(target.trackCode);
    setSelectedLevel(target.levels[0]?.code || 'N2');
  };

  // Learning a language through itself makes every quiz answer repeat its prompt.
  const isSameLanguage = selectedMyLang === selectedTarget;

  const handleApply = async () => {
    if (isSameLanguage) return;
    setIsApplying(true);
    try {
      await switchCourse(selectedTarget, selectedMyLang, selectedTrack, selectedLevel);
      setModalOpen(false);
    } finally {
      setIsApplying(false);
    }
  };

  // Panel copy stays in the current interface language while choosing; the new
  // explanation language only takes effect after saving (otherwise every label
  // flips language the moment a radio is tapped).
  const isMyanmarLang = currentLanguage === 'my';
  const isEnLang = currentLanguage === 'en';
  const pick = (id: string, en: string, my: string) => (isMyanmarLang ? my : isEnLang ? en : id);
  // English is being rebuilt as TOEIC / IELTS prep; keep it open only for people already enrolled
  const isComingSoon = (target: TargetOption) => target.code === 'en' && activeTrack !== 'EN';

  const optionClass = (selected: boolean, disabled = false) =>
    `w-full flex items-center gap-3 px-3 py-3 rounded-xl border text-left transition-colors ${
      disabled
        ? 'opacity-50 cursor-not-allowed border-[#E4DBCC] dark:border-[#2D2A23]'
        : selected
        ? 'border-indigo-700 bg-indigo-50 dark:border-indigo-300 dark:bg-indigo-950/50'
        : 'border-[#E4DBCC] dark:border-[#2D2A23] hover:border-[#CFC3AF] dark:hover:border-[#4A443A]'
    }`;

  const Radio: React.FC<{ on: boolean }> = ({ on }) => (
    <span
      className={`w-4.5 h-4.5 rounded-full border-2 shrink-0 flex items-center justify-center ${
        on ? 'border-indigo-700 dark:border-indigo-300' : 'border-[#CFC3AF] dark:border-[#4A443A]'
      }`}
    >
      {on && <span className="w-2 h-2 rounded-full bg-indigo-700 dark:bg-indigo-300" />}
    </span>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[#1F1C17]/50 animate-fade-in"
      onClick={(e) => e.target === e.currentTarget && setModalOpen(false)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="course-switcher-title"
        className="relative w-full sm:max-w-lg max-h-[92vh] overflow-y-auto bg-paper dark:bg-[#1B1915] rounded-t-3xl sm:rounded-2xl border border-[#E4DBCC] dark:border-[#2D2A23] flex flex-col animate-slide-up"
      >
        <div className="sticky top-0 z-20 flex items-start justify-between gap-3 px-5 pt-5 pb-3 mb-3 bg-paper dark:bg-[#1B1915] border-b border-[#E4DBCC] dark:border-[#2D2A23]">
          <div>
            <h2 id="course-switcher-title" className="font-display text-2xl font-medium text-ink dark:text-[#F1ECE2] leading-tight">
              {pick('Kursus & bahasa', 'Course & language', 'သင်တန်းနှင့် ဘာသာစကား')}
            </h2>
            <p className="text-sm text-muted dark:text-[#A8A091] mt-1">
              {pick('Pilih bahasa yang dipelajari dan bahasa penjelasannya.', 'Pick what to learn and the language it is explained in.', 'လေ့လာမည့် ဘာသာနှင့် ရှင်းပြမည့် ဘာသာကို ရွေးပါ။')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setModalOpen(false)}
            aria-label={pick('Tutup', 'Close', 'ပိတ်ရန်')}
            className="w-9 h-9 -mr-2 rounded-lg flex items-center justify-center text-muted hover:text-ink hover:bg-[#ECE4D6] dark:hover:bg-[#26231D] dark:hover:text-[#F1ECE2] shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 pb-5 space-y-6 flex-1">
          <section>
            <h3 className="eyebrow mb-2">{pick('Dijelaskan dalam', 'Explained in', 'ရှင်းပြမည့် ဘာသာ')}</h3>
            <div className="grid grid-cols-3 gap-2" role="radiogroup">
              {MY_LANG_OPTIONS.map((opt) => {
                const isSelected = selectedMyLang === opt.code;
                return (
                  <button
                    key={opt.code}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => {
                      setSelectedMyLang(opt.code);
                      if (opt.code === selectedTarget) {
                        const fallback = TARGET_COURSES.find((c) => c.code !== opt.code && !isComingSoon(c));
                        if (fallback) handleSelectTarget(fallback);
                      }
                    }}
                    className={`h-11 px-2 rounded-xl border text-sm font-semibold truncate transition-colors ${
                      isSelected
                        ? 'border-indigo-700 bg-indigo-50 text-indigo-800 dark:border-indigo-300 dark:bg-indigo-950/50 dark:text-indigo-200'
                        : 'border-[#E4DBCC] dark:border-[#2D2A23] text-ink dark:text-[#F1ECE2] hover:border-[#CFC3AF]'
                    }`}
                  >
                    {opt.nativeName}
                  </button>
                );
              })}
            </div>
          </section>

          <section>
            <h3 className="eyebrow mb-2">{pick('Saya ingin belajar', 'I want to learn', 'လေ့လာလိုသော ဘာသာ')}</h3>
            <div className="space-y-2">
              {TARGET_COURSES.map((target) => {
                const isSelected = selectedTarget === target.code;
                const isNativeLanguage = target.code === selectedMyLang;
                const soon = isComingSoon(target);
                const disabled = isNativeLanguage || soon;
                const targetTitle = isMyanmarLang ? target.nameMy : isEnLang ? target.nameEn : target.nameId;
                return (
                  <button
                    key={target.code}
                    type="button"
                    disabled={disabled}
                    onClick={() => handleSelectTarget(target)}
                    className={optionClass(isSelected, disabled)}
                  >
                    <CourseGlyph track={target.trackCode} size="md" tone={isSelected ? 'ink' : 'paper'} />
                    <span className="flex-1 min-w-0">
                      <span className="block text-[15px] font-semibold text-ink dark:text-[#F1ECE2]">{targetTitle}</span>
                      <span className="block text-xs text-muted dark:text-[#A8A091]">
                        {soon
                          ? pick('Segera hadir — TOEIC & IELTS', 'Coming soon — TOEIC & IELTS', 'မကြာမီ — TOEIC နှင့် IELTS')
                          : isNativeLanguage
                          ? pick('Sama dengan bahasa penjelasan', 'Same as your explanation language', 'ရှင်းပြမည့် ဘာသာနှင့် တူနေသည်')
                          : pick(`${target.levels.length} level`, `${target.levels.length} levels`, `အဆင့် ${target.levels.length} ဆင့်`)}
                      </span>
                    </span>
                    {!disabled && <Radio on={isSelected} />}
                  </button>
                );
              })}
            </div>
          </section>

          <section>
            <h3 className="eyebrow mb-2">{pick('Mulai dari level', 'Start at level', 'စတင်မည့် အဆင့်')}</h3>
            <div className="space-y-2">
              {currentTargetMeta.levels.map((lvl) => {
                const isSelected = selectedLevel === lvl.code;
                const levelTitle = isMyanmarLang ? lvl.nameMy || lvl.nameEn : isEnLang ? lvl.nameEn : lvl.nameId;
                const levelDesc = isMyanmarLang ? lvl.descMy || lvl.descEn : isEnLang ? lvl.descEn : lvl.descId;
                return (
                  <button key={lvl.code} type="button" onClick={() => setSelectedLevel(lvl.code)} className={optionClass(isSelected)}>
                    <Radio on={isSelected} />
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-semibold text-ink dark:text-[#F1ECE2]">{levelTitle}</span>
                      <span className="block text-xs text-muted dark:text-[#A8A091] truncate">{levelDesc}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {isSameLanguage && (
            <p className="text-sm text-rose-700 dark:text-rose-400">
              {pick(
                'Bahasa penjelasan harus berbeda dari bahasa yang dipelajari.',
                'The explanation language must differ from the language you learn.',
                'ရှင်းပြမည့် ဘာသာသည် လေ့လာမည့် ဘာသာနှင့် မတူရပါ။'
              )}
            </p>
          )}
        </div>

        <div className="sticky bottom-0 z-20 flex items-center gap-2 px-5 py-4 border-t border-[#E4DBCC] dark:border-[#2D2A23] bg-paper dark:bg-[#1B1915] pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
          <button
            type="button"
            onClick={() => setModalOpen(false)}
            className="h-12 px-4 rounded-xl font-semibold text-sm text-ink dark:text-[#F1ECE2] hover:bg-[#ECE4D6] dark:hover:bg-[#26231D]"
          >
            {pick('Batal', 'Cancel', 'မလုပ်တော့ပါ')}
          </button>
          <button
            type="button"
            onClick={handleApply}
            disabled={isApplying || isSameLanguage || isComingSoon(currentTargetMeta)}
            className="flex-1 h-12 rounded-xl font-semibold text-[15px] text-white bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-300 dark:text-[#12110E] dark:hover:bg-indigo-200 transition-colors flex items-center justify-center gap-2"
          >
            {isApplying ? pick('Menyimpan…', 'Saving…', 'သိမ်းနေသည်…') : pick('Simpan & mulai', 'Save & start', 'သိမ်းပြီး စတင်ရန်')}
            {!isApplying && <ArrowRight className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </div>
  );
};
