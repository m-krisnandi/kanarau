import type { Language } from '@/locales/translations';

export interface UserLevelInfo {
  level: number;
  title: string;
  totalXp: number;
  currentLevelXp: number;
  nextLevelXp: number;
  xpInCurrentLevel: number;
  xpNeededForNext: number;
  progressPercent: number;
}

// Titles are course-neutral: the same XP ladder is used for Japanese, Indonesian,
// Burmese and English learners, so nothing here may name a single script or exam.
const LEVEL_TITLES: Record<number, Record<Language, string>> = {
  1: { id: 'Pemula', en: 'Beginner', my: 'အစပြုသူ' },
  2: { id: 'Pendatang Baru', en: 'Newcomer', my: 'လူသစ်' },
  3: { id: 'Penjelajah', en: 'Explorer', my: 'စူးစမ်းသူ' },
  4: { id: 'Pelajar Aktif', en: 'Active Learner', my: 'တက်ကြွသော သင်ယူသူ' },
  5: { id: 'Pelajar Tekun', en: 'Steady Learner', my: 'ကြိုးစားသော သင်ယူသူ' },
  6: { id: 'Pelajar Konsisten', en: 'Consistent Learner', my: 'ဆက်လက် လေ့လာသူ' },
  7: { id: 'Pelajar Gigih', en: 'Persistent Learner', my: 'စိတ်ဓာတ်ခိုင်မာသော သင်ယူသူ' },
  8: { id: 'Pelajar Berpengalaman', en: 'Experienced Learner', my: 'အတွေ့အကြုံရှိ သင်ယူသူ' },
  9: { id: 'Pelajar Berdedikasi', en: 'Dedicated Learner', my: 'ရည်မှန်းချက်ရှိသော သင်ယူသူ' },
  10: { id: 'Pembelajar Sepanjang Hayat', en: 'Lifelong Learner', my: 'တစ်သက်တာ သင်ယူသူ' },
};

/**
 * Calculates user gamification level, level title, and progress toward the next level based on total XP.
 */
export function calculateUserLevel(totalXp: number = 0, lang: Language = 'en'): UserLevelInfo {
  const xp = Math.max(0, totalXp);

  const thresholds = [
    0,     // Lv 1
    100,   // Lv 2
    250,   // Lv 3
    450,   // Lv 4
    700,   // Lv 5
    1000,  // Lv 6
    1350,  // Lv 7
    1750,  // Lv 8
    2200,  // Lv 9
    2700,  // Lv 10
  ];

  let level = 1;
  while (level < thresholds.length && xp >= thresholds[level]!) {
    level++;
  }

  // Beyond Level 10, each level requires +600 XP
  if (level >= 10 && xp >= thresholds[9]!) {
    const extraXp = xp - thresholds[9]!;
    const extraLevels = Math.floor(extraXp / 600);
    level = 10 + extraLevels;
  }

  let currentLevelXp = 0;
  let nextLevelXp = 100;

  if (level < 10) {
    currentLevelXp = thresholds[level - 1] ?? 0;
    nextLevelXp = thresholds[level] ?? 100;
  } else {
    currentLevelXp = thresholds[9]! + (level - 10) * 600;
    nextLevelXp = currentLevelXp + 600;
  }

  const xpInCurrentLevel = Math.max(0, xp - currentLevelXp);
  const xpNeededForNext = Math.max(1, nextLevelXp - currentLevelXp);
  const progressPercent = Math.min(100, Math.round((xpInCurrentLevel / xpNeededForNext) * 100));

  const cappedKey = Math.min(level, 10);
  const title = LEVEL_TITLES[cappedKey]?.[lang] || LEVEL_TITLES[10]?.[lang] || 'Master';

  return {
    level,
    title,
    totalXp: xp,
    currentLevelXp,
    nextLevelXp,
    xpInCurrentLevel,
    xpNeededForNext,
    progressPercent,
  };
}
