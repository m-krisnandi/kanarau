import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Moon, Sun, Volume2 } from 'lucide-react';
import { useTranslation } from '@/stores/languageStore';
import { useThemeStore } from '@/stores/themeStore';
import { LANGUAGE_OPTIONS } from '@/locales/translations';
import type { Language } from '@/locales/translations';
import type { TrackCode } from '@/stores/courseStore';
import { CourseGlyph } from '@/components/CourseGlyph';
import { playUniversalAudio } from '@/utils/audioPlayer';

interface CourseRow {
  track: TrackCode;
  name: string;
  levels: string;
  detail: string;
  soon?: boolean;
}

interface LandingCopy {
  login: string;
  start: string;
  haveAccount: string;
  eyebrow: string;
  titleBefore: string;
  titleMark: string;
  titleAfter: string;
  lead: string;
  specimenLabel: string;
  coursesTitle: string;
  coursesLead: string;
  soon: string;
  courses: CourseRow[];
  howTitle: string;
  steps: { title: string; body: string }[];
  tutorNote: string;
  closingTitle: string;
  closingBody: string;
  closingCta: string;
  footer: string;
}

const COPY: Record<Language, LandingCopy> = {
  id: {
    login: 'Masuk',
    start: 'Mulai gratis',
    haveAccount: 'Saya sudah punya akun',
    eyebrow: 'Jepang · Indonesia · Myanmar',
    titleBefore: 'Belajar bahasa baru, ',
    titleMark: 'sepuluh menit',
    titleAfter: ' sehari.',
    lead: 'Satu pelajaran kecil setiap hari, lalu Kanarau mengingatkan kata yang hampir kamu lupa tepat pada waktunya. Tanpa jadwal rumit, tanpa hafalan massal.',
    specimenLabel: 'Sapaan pertamamu',
    coursesTitle: 'Pilih kursusmu',
    coursesLead: 'Bahasa pengantar bisa Indonesia, Inggris, atau Myanmar.',
    soon: 'Segera',
    courses: [
      { track: 'JA', name: 'Bahasa Jepang', levels: 'JLPT N5 – N1', detail: 'Kosakata, kanji, tata bahasa, membaca, dan mendengar dengan target ujian JLPT.' },
      { track: 'ID', name: 'Bahasa Indonesia', levels: 'BIPA 1 – 7', detail: 'Dari salam dan angka sampai diskusi formal dan teks akademik.' },
      { track: 'MY', name: 'Bahasa Myanmar', levels: 'Aksara + Level 1 – 4', detail: 'Mulai dari huruf dan bunyi, lalu percakapan sehari-hari.' },
      { track: 'EN', name: 'Bahasa Inggris', levels: 'TOEIC · IELTS', detail: 'Persiapan ujian dengan materi terpisah untuk TOEIC dan IELTS.', soon: false },
    ],
    howTitle: 'Cara kerjanya',
    steps: [
      { title: 'Satu pelajaran per hari', body: 'Delapan sampai tiga puluh kata dan kalimat, lengkap dengan audio dan contoh pemakaian.' },
      { title: 'Kuis singkat', body: 'Pilih arti yang benar. Kalau salah, jawaban yang tepat langsung ditunjukkan.' },
      { title: 'Ulang sebelum lupa', body: 'Kartu muncul lagi sesuai jadwal pengulangan berjarak, jadi hafalan bertahan lama.' },
    ],
    tutorNote: 'Bingung dengan satu kalimat? Tanyakan ke tutor AI, jawabannya dalam bahasamu sendiri.',
    closingTitle: 'Hari pertama hanya butuh sepuluh menit.',
    closingBody: 'Gratis, cukup daftar dengan email.',
    closingCta: 'Buat akun',
    footer: 'Kanarau — belajar bahasa sedikit demi sedikit.',
  },
  en: {
    login: 'Log in',
    start: 'Start free',
    haveAccount: 'I already have an account',
    eyebrow: 'Japanese · Indonesian · Burmese',
    titleBefore: 'Learn a new language, ',
    titleMark: 'ten minutes',
    titleAfter: ' a day.',
    lead: 'One small lesson every day, then Kanarau brings back the words you are about to forget, right on time. No complicated plans, no cramming.',
    specimenLabel: 'Your first hello',
    coursesTitle: 'Pick a course',
    coursesLead: 'Learn through English, Indonesian, or Burmese.',
    soon: 'Soon',
    courses: [
      { track: 'JA', name: 'Japanese', levels: 'JLPT N5 – N1', detail: 'Vocabulary, kanji, grammar, reading and listening, aimed at the JLPT.' },
      { track: 'ID', name: 'Indonesian', levels: 'BIPA 1 – 7', detail: 'From greetings and numbers to formal discussion and academic texts.' },
      { track: 'MY', name: 'Burmese', levels: 'Alphabet + Levels 1 – 4', detail: 'Start with letters and sounds, then everyday conversation.' },
      { track: 'EN', name: 'English', levels: 'TOEIC · IELTS', detail: 'Exam preparation with separate material for TOEIC and IELTS.', soon: false },
    ],
    howTitle: 'How it works',
    steps: [
      { title: 'One lesson a day', body: 'Eight to thirty words and phrases, with audio and example sentences.' },
      { title: 'A short quiz', body: 'Pick the right meaning. If you miss, the right answer is shown straight away.' },
      { title: 'Review before you forget', body: 'Cards come back on a spaced-repetition schedule, so they stick.' },
    ],
    tutorNote: 'Stuck on a sentence? Ask the AI tutor and get the answer in your own language.',
    closingTitle: 'Day one takes ten minutes.',
    closingBody: 'Free — just sign up with your email.',
    closingCta: 'Create an account',
    footer: 'Kanarau — a language, a little at a time.',
  },
  my: {
    login: 'ဝင်ရန်',
    start: 'အခမဲ့ စတင်ရန်',
    haveAccount: 'အကောင့် ရှိပြီးသားပါ',
    eyebrow: 'ဂျပန် · အင်ဒိုနီးရှား · မြန်မာ',
    titleBefore: 'ဘာသာစကားအသစ်ကို တစ်နေ့ ',
    titleMark: 'ဆယ်မိနစ်',
    titleAfter: 'ဖြင့် လေ့လာပါ။',
    lead: 'နေ့စဉ် သင်ခန်းစာ အသေးလေး တစ်ခု လေ့လာပါ။ မေ့ခါနီး စကားလုံးများကို Kanarau က အချိန်မီ ပြန်သတိပေးပါမည်။',
    specimenLabel: 'သင်၏ ပထမဆုံး နှုတ်ခွန်းဆက်စကား',
    coursesTitle: 'သင်တန်း ရွေးပါ',
    coursesLead: 'မြန်မာ၊ အင်္ဂလိပ် သို့မဟုတ် အင်ဒိုနီးရှား ဘာသာဖြင့် လေ့လာနိုင်သည်။',
    soon: 'မကြာမီ',
    courses: [
      { track: 'JA', name: 'ဂျပန်ဘာသာ', levels: 'JLPT N5 – N1', detail: 'JLPT စာမေးပွဲအတွက် ဝေါဟာရ၊ ခန်းဂျီ၊ သဒ္ဒါ၊ ဖတ်ခြင်းနှင့် နားထောင်ခြင်း။' },
      { track: 'ID', name: 'အင်ဒိုနီးရှားဘာသာ', levels: 'BIPA 1 – 7', detail: 'နှုတ်ခွန်းဆက်ခြင်းမှ စ၍ တရားဝင် ဆွေးနွေးခြင်းနှင့် ပညာရပ်ဆိုင်ရာ စာများအထိ။' },
      { track: 'MY', name: 'မြန်မာဘာသာ', levels: 'အက္ခရာ + အဆင့် ၁ – ၄', detail: 'အက္ခရာနှင့် အသံမှ စတင်ပြီး နေ့စဉ် စကားပြောအထိ။' },
      { track: 'EN', name: 'အင်္ဂလိပ်ဘာသာ', levels: 'TOEIC · IELTS', detail: 'TOEIC နှင့် IELTS အတွက် သီးခြား စာမေးပွဲ ပြင်ဆင်မှု။', soon: false },
    ],
    howTitle: 'အလုပ်လုပ်ပုံ',
    steps: [
      { title: 'တစ်နေ့ သင်ခန်းစာ တစ်ခု', body: 'အသံနှင့် ဥပမာ စာကြောင်းများပါဝင်သော စကားလုံးနှင့် စာစု ၈ မှ ၃၀ အထိ။' },
      { title: 'မေးခွန်း အတိုလေး', body: 'အဓိပ္ပာယ် မှန်ကို ရွေးပါ။ မှားပါက အဖြေမှန်ကို ချက်ချင်း ပြပေးသည်။' },
      { title: 'မမေ့ခင် ပြန်နွှေး', body: 'ကတ်များသည် အချိန်ဇယားအတိုင်း ပြန်ပေါ်လာသဖြင့် ကြာကြာ မှတ်မိသည်။' },
    ],
    tutorNote: 'စာကြောင်းတစ်ကြောင်း နားမလည်ဘူးလား။ AI ဆရာကို မေးပြီး သင့်ဘာသာဖြင့် အဖြေရယူပါ။',
    closingTitle: 'ပထမနေ့သည် ဆယ်မိနစ်သာ ကြာသည်။',
    closingBody: 'အခမဲ့ — အီးမေးလ်ဖြင့် စာရင်းသွင်းရုံသာ။',
    closingCta: 'အကောင့် ဖွင့်ရန်',
    footer: 'Kanarau — ဘာသာစကားကို တစ်နေ့ နည်းနည်းချင်း။',
  },
};

// Same greeting in the three scripts the app teaches — the page's typographic centrepiece
const SPECIMENS: { text: string; reading: string; lang: string; track: TrackCode; meaning: Record<Language, string>; font: string }[] = [
  { text: 'こんにちは', reading: 'konnichiwa', lang: 'ja', track: 'JA', meaning: { id: 'Jepang', en: 'Japanese', my: 'ဂျပန်' }, font: 'font-mincho' },
  { text: 'Selamat pagi', reading: 'se·la·mat pa·gi', lang: 'id', track: 'ID', meaning: { id: 'Indonesia', en: 'Indonesian', my: 'အင်ဒိုနီးရှား' }, font: 'font-display' },
  { text: 'မင်္ဂလာပါ', reading: 'min·ga·la·ba', lang: 'my', track: 'MY', meaning: { id: 'Myanmar', en: 'Burmese', my: 'မြန်မာ' }, font: 'font-myanmar' },
];

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const { language, setLanguage } = useTranslation();
  const { theme, toggleTheme } = useThemeStore();
  const c = COPY[language] || COPY.id;
  const goRegister = () => navigate('/login?tab=register');

  return (
    <div className="min-h-screen bg-paper dark:bg-[#12110E] text-ink dark:text-[#F1ECE2] flex flex-col">
      <header className="sticky top-0 z-40 bg-paper/95 dark:bg-[#12110E]/95 border-b border-[#E4DBCC] dark:border-[#2D2A23]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <span className="font-display text-[1.375rem] font-semibold tracking-tight leading-none shrink-0">
            kanarau<span className="text-amber-500">.</span>
          </span>

          <div className="flex items-center gap-1 sm:gap-3 min-w-0">
            <div className="flex items-center text-xs font-semibold" role="group" aria-label="Language">
              {LANGUAGE_OPTIONS.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => setLanguage(opt.code)}
                  aria-pressed={language === opt.code}
                  title={opt.name}
                  className={`px-1.5 sm:px-2 py-1 rounded-md whitespace-nowrap transition-colors ${
                    language === opt.code
                      ? 'text-ink dark:text-[#F1ECE2] underline decoration-amber-400 decoration-2 underline-offset-[6px]'
                      : 'text-muted dark:text-[#A8A091] hover:text-ink dark:hover:text-[#F1ECE2]'
                  }`}
                >
                  <span className="sm:hidden">{opt.code.toUpperCase()}</span>
                  <span className="hidden sm:inline">{opt.nativeName}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-muted dark:text-[#A8A091] hover:bg-[#ECE4D6] dark:hover:bg-[#26231D]"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="px-2 sm:px-3 h-8 rounded-lg text-sm font-semibold whitespace-nowrap hover:bg-[#ECE4D6] dark:hover:bg-[#26231D]"
            >
              {c.login}
            </button>
            <button
              type="button"
              onClick={goRegister}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 h-9 rounded-lg text-sm font-semibold bg-indigo-700 hover:bg-indigo-800 text-white dark:bg-indigo-300 dark:text-[#12110E] dark:hover:bg-indigo-200"
            >
              {c.start}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="max-w-5xl mx-auto px-4 sm:px-6 pt-12 sm:pt-20 pb-14 sm:pb-24 grid lg:grid-cols-[1.15fr_1fr] gap-12 lg:gap-16 items-center">
          <div className="animate-rise">
            <p className="eyebrow">{c.eyebrow}</p>
            <h1 className="font-display font-medium text-[2.5rem] sm:text-[3.5rem] leading-[1.05] tracking-tight mt-4">
              {c.titleBefore}
              <span className="marker">{c.titleMark}</span>
              {c.titleAfter}
            </h1>
            <p className="mt-5 text-base sm:text-lg text-muted dark:text-[#A8A091] leading-relaxed max-w-[34rem]">{c.lead}</p>
            <div className="mt-8 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5">
              <button
                type="button"
                onClick={goRegister}
                className="inline-flex items-center justify-center gap-2 h-12 px-6 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white dark:bg-indigo-300 dark:text-[#12110E] dark:hover:bg-indigo-200 font-semibold text-[15px] transition-colors"
              >
                {c.start}
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="text-sm font-semibold text-ink dark:text-[#F1ECE2] underline decoration-[#CFC3AF] dark:decoration-[#4A443A] underline-offset-4 hover:decoration-amber-400 py-2"
              >
                {c.haveAccount}
              </button>
            </div>
          </div>

          {/* Specimen: one greeting, three scripts */}
          <figure className="animate-rise [animation-delay:120ms]">
            <figcaption className="eyebrow mb-3">{c.specimenLabel}</figcaption>
            <ul className="border-t border-ink/80 dark:border-[#F1ECE2]/60">
              {SPECIMENS.map((s) => (
                <li key={s.text} className="flex items-center gap-4 py-5 border-b border-[#E4DBCC] dark:border-[#2D2A23]">
                  <div className="flex-1 min-w-0">
                    <p className={`${s.font} text-[2rem] sm:text-[2.5rem] leading-tight font-medium truncate`} lang={s.lang}>
                      {s.text}
                    </p>
                    <p className="text-xs text-muted dark:text-[#A8A091] mt-1">
                      <span className="italic">{s.reading}</span> · {s.meaning[language]}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => playUniversalAudio(s.text, s.lang)}
                    aria-label={`Play ${s.text}`}
                    className="w-10 h-10 rounded-full border border-[#E4DBCC] dark:border-[#2D2A23] flex items-center justify-center text-muted hover:text-ink dark:hover:text-[#F1ECE2] hover:border-[#CFC3AF] transition-colors shrink-0"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ul>
          </figure>
        </section>

        {/* Courses */}
        <section className="border-t border-[#E4DBCC] dark:border-[#2D2A23]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-14 sm:py-20 grid lg:grid-cols-[1fr_2fr] gap-8 lg:gap-16">
            <div>
              <h2 className="font-display text-3xl sm:text-4xl font-medium tracking-tight">{c.coursesTitle}</h2>
              <p className="mt-3 text-muted dark:text-[#A8A091]">{c.coursesLead}</p>
            </div>
            <ul className="divide-y divide-[#E4DBCC] dark:divide-[#2D2A23] border-y border-[#E4DBCC] dark:border-[#2D2A23]">
              {c.courses.map((course) => (
                <li key={course.track} className={`flex gap-4 py-5 ${course.soon ? 'opacity-70' : ''}`}>
                  <CourseGlyph track={course.track} size="lg" tone={course.soon ? 'paper' : 'ink'} />
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <h3 className="font-semibold text-lg">{course.name}</h3>
                      <span className="text-sm text-muted dark:text-[#A8A091]">{course.levels}</span>
                      {course.soon && (
                        <span className="text-[11px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-200 text-ink dark:bg-amber-400/80">
                          {c.soon}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-muted dark:text-[#A8A091] mt-1 leading-relaxed">{course.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* How it works */}
        <section className="bg-[#ECE4D6]/60 dark:bg-[#1B1915]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-14 sm:py-20">
            <h2 className="font-display text-3xl sm:text-4xl font-medium tracking-tight">{c.howTitle}</h2>
            <ol className="mt-10 grid sm:grid-cols-3 gap-10 sm:gap-8">
              {c.steps.map((step, i) => (
                <li key={step.title}>
                  <span className="font-display text-5xl font-medium text-amber-500 leading-none">{i + 1}</span>
                  <h3 className="font-semibold text-lg mt-3">{step.title}</h3>
                  <p className="text-sm text-muted dark:text-[#A8A091] mt-2 leading-relaxed">{step.body}</p>
                </li>
              ))}
            </ol>
            <p className="mt-12 pt-6 border-t border-[#DCD2C1] dark:border-[#2D2A23] text-[15px] max-w-2xl">{c.tutorNote}</p>
          </div>
        </section>

        {/* Closing */}
        <section className="max-w-5xl mx-auto px-4 sm:px-6 py-16 sm:py-24">
          <h2 className="font-display text-3xl sm:text-5xl font-medium tracking-tight max-w-2xl leading-[1.1]">{c.closingTitle}</h2>
          <p className="mt-4 text-muted dark:text-[#A8A091]">{c.closingBody}</p>
          <button
            type="button"
            onClick={goRegister}
            className="mt-8 inline-flex items-center gap-2 h-12 px-6 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white dark:bg-indigo-300 dark:text-[#12110E] dark:hover:bg-indigo-200 font-semibold text-[15px] transition-colors"
          >
            {c.closingCta}
            <ArrowRight className="w-4 h-4" />
          </button>
        </section>
      </main>

      <footer className="border-t border-[#E4DBCC] dark:border-[#2D2A23]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 text-xs text-muted dark:text-[#A8A091] flex flex-wrap justify-between gap-2">
          <span>{c.footer}</span>
          <span>© {new Date().getFullYear()}</span>
        </div>
      </footer>
    </div>
  );
};
