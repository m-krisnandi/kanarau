const BURMESE_DIGITS = ['၀', '၁', '၂', '၃', '၄', '၅', '၆', '၇', '၈', '၉'];

const toBurmeseDigits = (n: string) => n.replace(/\d/g, (d) => BURMESE_DIGITS[Number(d)] ?? d);

/**
 * Human-readable short label for a course level code, e.g.
 * ID "BIPA-3" -> "BIPA 3", MY "MLT-2" -> "Myanmar 2" / "Burmese 2" / "အဆင့် ၂", JA "N2" -> "N2".
 * Internal codes (MLT-*, FOUNDATION) must never be shown to learners as-is.
 */
export function formatCourseLevel(track: string | null | undefined, level: string | null | undefined, lang: string = 'id'): string {
  const code = (level || '').trim();
  const trackCode = (track || '').trim().toUpperCase();
  if (!code) return '';

  if (trackCode === 'ID') {
    const m = /^BIPA-?(\d+)$/i.exec(code);
    return m ? `BIPA ${m[1]}` : code;
  }

  if (trackCode === 'MY') {
    if (code.toUpperCase() === 'FOUNDATION') {
      return lang === 'my' ? 'အက္ခရာအခြေခံ' : lang === 'en' ? 'Alphabet Foundation' : 'Fondasi Aksara';
    }
    const m = /^MLT-?(\d+)$/i.exec(code);
    if (m) {
      return lang === 'my' ? `အဆင့် ${toBurmeseDigits(m[1]!)}` : lang === 'en' ? `Burmese ${m[1]}` : `Myanmar ${m[1]}`;
    }
  }

  return code;
}
