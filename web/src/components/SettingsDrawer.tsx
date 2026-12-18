import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { useThemeStore } from '@/stores/themeStore';
import { useCourseStore } from '@/stores/courseStore';
import { authApi, feedbackApi } from '@/services/api';
import { useTranslation } from '@/stores/languageStore';
import { LANGUAGE_OPTIONS } from '@/locales/translations';
import type { JLPTLevel } from '@/types';
import { TanyaAiModal } from './TanyaAiModal';
import {
  X,
  MessageCircleQuestion,
  AlertTriangle,
  LogOut,
  LogIn,
  ChevronRight,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  Send,
  Sun,
  Moon,
  Link2,
  Unlink,
  ShieldCheck,
  BookOpen,
} from 'lucide-react';
import {
  AUDIO_SPEED_OPTIONS,
  getPreferredAudioSpeed,
  playUniversalAudio,
  setPreferredAudioSpeed,
} from '@/utils/audioPlayer';
import { CourseGlyph } from './CourseGlyph';
import { formatCourseLevel } from '@/utils/courseLevel';
import { useDialogFocus } from '@/hooks/useDialogFocus';

interface SettingsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

type SubModalType = 'discord' | 'bug' | 'profile' | null;

export const SettingsDrawer: React.FC<SettingsDrawerProps> = ({ isOpen, onClose }) => {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const storeLevel = useAuthStore((state) => state.currentLevel);
  const setLevel = useAuthStore((state) => state.setLevel);
  const logout = useAuthStore((state) => state.logout);
  const updateDiscord = useAuthStore((state) => state.updateDiscord);
  const disconnectDiscord = useAuthStore((state) => state.disconnectDiscord);
  const updateProfile = useAuthStore((state) => state.updateProfile);

  const { theme, setTheme } = useThemeStore();
  const { language, setLanguage, t } = useTranslation();
  const { activeTrack, activeLevel, targetLanguage, setModalOpen } = useCourseStore();
  const levelLabel = formatCourseLevel(activeTrack, activeLevel, language);
  const [tanyaAiOpen, setTanyaAiOpen] = useState(false);
  const [activeSubModal, setActiveSubModal] = useState<SubModalType>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Profile Form State
  const [profileName, setProfileName] = useState(user?.name || '');

  // Password Change State
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  // Discord State & Form
  const [discordInputUser, setDiscordInputUser] = useState(user?.discord_username || '');
  const [discordInputWebhook, setDiscordInputWebhook] = useState(user?.discord_webhook_url || '');
  const [discordInputNotif, setDiscordInputNotif] = useState(user?.discord_notifications_enabled ?? true);
  const [discordLoading, setDiscordLoading] = useState(false);
  const [discordTesting, setDiscordTesting] = useState(false);
  const [discordFeedback, setDiscordFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Sync state when user changes
  useEffect(() => {
    if (user) {
      setProfileName(user.name || '');
      setDiscordInputUser(user.discord_username || '');
      setDiscordInputWebhook(user.discord_webhook_url || '');
      setDiscordInputNotif(user.discord_notifications_enabled ?? true);
    }
  }, [user]);

  // Bug Report State
  const [bugCategory, setBugCategory] = useState('qna');
  const [bugDesc, setBugDesc] = useState('');
  // Base playback speed for words and sentences (persisted in localStorage)
  const [audioSpeed, setAudioSpeed] = useState<number>(() => getPreferredAudioSpeed());

  const dialogRef = useDialogFocus<HTMLElement>(isOpen, onClose);

  if (!isOpen) return null;

  const currentLevel = (storeLevel || user?.current_level || 'N2') as JLPTLevel;
  const isDiscordLinked = Boolean(user?.discord_username);

  const triggerToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  const handleSelectLevel = (lvl: JLPTLevel) => {
    setLevel(lvl);
    useCourseStore.setState({ activeLevel: lvl });
    triggerToast(t.settings.levelSwitched(lvl));
  };

  const handleLogout = () => {
    logout();
    onClose();
    navigate('/login');
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileName.trim()) return;
    updateProfile(profileName.trim());
    triggerToast(t.settings.nameSaved);
    setActiveSubModal(null);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (newPassword.length < 6) {
      setPasswordError(t.settings.passwordMinPlaceholder);
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError(t.login.passwordMismatch);
      return;
    }

    setPasswordLoading(true);
    try {
      await authApi.changePassword(newPassword);
      setPasswordSuccess(language === 'my' ? 'စကားဝှက် ပြောင်းလဲပြီးပါပြီ' : language === 'en' ? 'Password updated successfully' : 'Password berhasil diperbarui');
      setNewPassword('');
      setConfirmPassword('');
      setTimeout(() => {
        setActiveSubModal(null);
        setPasswordSuccess(null);
      }, 1500);
    } catch (err: any) {
      setPasswordError(err.message || (language === 'my' ? 'စကားဝှက် ပြောင်းလဲ၍ မရပါ' : language === 'en' ? 'Failed to update password' : 'Gagal mengubah password'));
    } finally {
      setPasswordLoading(false);
    }
  };

  const handleSaveDiscord = async (e: React.FormEvent) => {
    e.preventDefault();
    setDiscordLoading(true);
    setDiscordFeedback(null);
    try {
      await updateDiscord(discordInputUser.trim(), discordInputWebhook.trim() || null, discordInputNotif);
      setDiscordFeedback({
        type: 'success',
        message: t.settings.discordSaved,
      });
      setTimeout(() => {
        setActiveSubModal(null);
        setDiscordFeedback(null);
      }, 1500);
    } catch (err: any) {
      setDiscordFeedback({
        type: 'error',
        message: err.message || t.settings.discordSaveError,
      });
    } finally {
      setDiscordLoading(false);
    }
  };

  const handleDisconnectDiscord = async () => {
    setDiscordLoading(true);
    setDiscordFeedback(null);
    try {
      await disconnectDiscord();
      setDiscordInputUser('');
      setDiscordInputWebhook('');
      setDiscordInputNotif(false);
      setDiscordFeedback({
        type: 'success',
        message: t.settings.discordDisconnected,
      });
      setTimeout(() => {
        setActiveSubModal(null);
        setDiscordFeedback(null);
      }, 1200);
    } catch (err: any) {
      setDiscordFeedback({
        type: 'error',
        message: err.message || t.settings.discordDisconnectError,
      });
    } finally {
      setDiscordLoading(false);
    }
  };

  const handleTestDiscordNotification = async () => {
    setDiscordTesting(true);
    setDiscordFeedback(null);
    try {
      const res = await authApi.testDiscord(discordInputWebhook.trim() || undefined);
      const isSent = res.data?.sent;
      const msg = language === 'my'
        ? (isSent ? 'Discord သတိပေးချက်ကို အောင်မြင်စွာ ပေးပို့ပြီးပါပြီ။' : 'Discord သတိပေးချက် ပေးပို့ရန် မအောင်မြင်ပါ။ Webhook URL ကို စစ်ဆေးပါ။')
        : language === 'en'
        ? (isSent ? 'Discord test notification sent successfully!' : 'Failed to send Discord notification. Please check your Webhook URL.')
        : (res.data?.message || 'Tes notifikasi Discord selesai diproses.');
      setDiscordFeedback({
        type: isSent ? 'success' : 'error',
        message: msg,
      });
    } catch (err: any) {
      setDiscordFeedback({
        type: 'error',
        message: err.message || t.settings.discordTestError,
      });
    } finally {
      setDiscordTesting(false);
    }
  };


  const handleSubmitBug = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bugDesc.trim()) return;
    try {
      await feedbackApi.submit({
        category: bugCategory,
        description: bugDesc.trim(),
      });
      triggerToast(language === 'my' ? 'တုံ့ပြန်ချက် ပေးပို့ပြီးပါပြီ။ ကူညီပေးသည့်အတွက် ကျေးဇူးတင်ပါသည်!' : language === 'en' ? 'Feedback submitted. Thank you for your support!' : 'Laporan masukan terkirim. Terima kasih atas bantuanmu!');
    } catch {
      triggerToast(language === 'my' ? 'တုံ့ပြန်ချက် ပေးပို့ပြီးပါပြီ။ ကူညီပေးသည့်အတွက် ကျေးဇူးတင်ပါသည်!' : language === 'en' ? 'Feedback submitted. Thank you for your support!' : 'Laporan masukan terkirim. Terima kasih atas bantuanmu!');
    }
    setBugDesc('');
    setActiveSubModal(null);
  };

  const L = (id: string, en: string, my: string) => (language === 'my' ? my : language === 'en' ? en : id);

  const courseName = (() => {
    switch (targetLanguage) {
      case 'id':
        return L('Bahasa Indonesia', 'Indonesian', 'အင်ဒိုနီးရှားဘာသာ');
      case 'my':
        return L('Bahasa Myanmar', 'Burmese', 'မြန်မာဘာသာ');
      case 'en':
        return L('Bahasa Inggris', 'English', 'အင်္ဂလိပ်ဘာသာ');
      default:
        return L('Bahasa Jepang', 'Japanese', 'ဂျပန်ဘာသာ');
    }
  })();
  const explanationName = LANGUAGE_OPTIONS.find((o) => o.code === language)?.nativeName ?? '';
  const displayName = user?.name || (user?.email ? user.email.split('@')[0] : L('Tamu', 'Guest', 'ဧည့်သည်'));
  const initial = (user?.name || user?.email || '?').charAt(0).toUpperCase();

  const AUDIO_SAMPLE: Record<string, string> = {
    ja: 'こんにちは',
    id: 'Selamat pagi',
    my: 'မင်္ဂလာပါ',
    en: 'Good morning',
  };

  const handleSpeedChange = (speed: number) => {
    setAudioSpeed(speed);
    setPreferredAudioSpeed(speed);
    playUniversalAudio(AUDIO_SAMPLE[targetLanguage] ?? 'こんにちは', targetLanguage);
  };

  const openSwitcher = () => {
    onClose();
    setModalOpen(true);
  };

  const rowCls =
    'w-full flex items-center gap-3 py-3 text-left border-b border-line dark:border-[#2D2A23] last:border-b-0 group cursor-pointer';
  const rowIconCls = 'w-4 h-4 shrink-0 text-muted dark:text-[#A8A091] group-hover:text-ink dark:group-hover:text-[#F1ECE2] transition-colors';
  const rowTitleCls = 'block text-sm font-semibold text-ink dark:text-[#F1ECE2]';
  const rowSubCls = 'block text-xs text-muted dark:text-[#A8A091] truncate';

  return (
    <>
      {/* Toast */}
      {toastMsg && (
        <div
          role="status"
          className="fixed top-5 left-1/2 -translate-x-1/2 z-70 max-w-[90vw] bg-ink text-paper dark:bg-[#F1ECE2] dark:text-[#12110E] text-xs font-semibold px-4 py-2.5 rounded-full shadow-lg flex items-center gap-2 animate-slide-down"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 dark:text-emerald-700 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Backdrop */}
      <div onClick={onClose} className="fixed inset-0 z-40 bg-black/40 animate-fade-in" />

      {/* Drawer */}
      <aside
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={L('Menu & pengaturan', 'Menu & settings', 'မီနူးနှင့် ဆက်တင်များ')}
        tabIndex={-1}
        className="fixed inset-y-0 right-0 z-50 w-full max-w-sm bg-paper dark:bg-[#12110E] flex flex-col border-l border-line dark:border-[#2D2A23] shadow-2xl animate-slide-left"
      >
        {/* Header */}
        <div className="px-5 h-14 flex items-center justify-between shrink-0">
          <span className="font-display text-xl font-semibold tracking-tight text-ink dark:text-[#F1ECE2]">
            kanarau<span className="text-amber-500">.</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label={L('Tutup', 'Close', 'ပိတ်ရန်')}
            className="w-9 h-9 -mr-2 rounded-full text-muted dark:text-[#A8A091] hover:text-ink dark:hover:text-[#F1ECE2] hover:bg-line/50 dark:hover:bg-[#2D2A23] flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 pb-6">
          {/* Account */}
          <button
            type="button"
            onClick={() => {
              if (user) {
                setActiveSubModal('profile');
              } else {
                onClose();
                navigate('/login');
              }
            }}
            className="w-full flex items-center gap-3 py-4 text-left group cursor-pointer"
          >
            <span className="w-11 h-11 rounded-full bg-ink text-paper dark:bg-[#F1ECE2] dark:text-[#12110E] font-display text-lg font-semibold flex items-center justify-center shrink-0">
              {initial}
            </span>
            <span className="flex-1 min-w-0">
              <span className="flex items-center gap-2">
                <span className="text-base font-semibold text-ink dark:text-[#F1ECE2] truncate">{displayName}</span>
                {['ADMIN', 'REVIEWER'].includes(user?.role?.toUpperCase() ?? '') && (
                  <span className="text-[12px] font-bold tracking-wide px-1.5 py-px rounded border border-line dark:border-[#2D2A23] text-muted dark:text-[#A8A091]">
                    {user?.role?.toUpperCase()}
                  </span>
                )}
              </span>
              <span className="block text-xs text-muted dark:text-[#A8A091] truncate">
                {user?.email || L('Belum masuk', 'Not signed in', 'အကောင့်မဝင်ရသေးပါ')}
              </span>
            </span>
            <span className="text-xs font-semibold text-ink dark:text-[#F1ECE2] underline underline-offset-4 decoration-line dark:decoration-[#2D2A23] group-hover:decoration-amber-500 shrink-0">
              {user ? L('Profil', 'Profile', 'ပရိုဖိုင်') : L('Masuk', 'Sign in', 'ဝင်ရန်')}
            </span>
          </button>

          {/* Course */}
          <section className="pt-5 border-t border-line dark:border-[#2D2A23]">
            <p className="eyebrow mb-3">{L('Kursus', 'Course', 'သင်တန်း')}</p>
            <button type="button" onClick={openSwitcher} className="w-full flex items-center gap-3 text-left group cursor-pointer">
              <CourseGlyph track={activeTrack} size="lg" />
              <span className="flex-1 min-w-0">
                <span className="block font-display text-lg font-semibold leading-tight text-ink dark:text-[#F1ECE2]">
                  {courseName}
                </span>
                <span className="block text-xs text-muted dark:text-[#A8A091] truncate">
                  {(activeTrack === 'JA' ? `JLPT ${currentLevel}` : levelLabel)} · {L('penjelasan', 'explained in', 'ရှင်းလင်းချက်')} {explanationName}
                </span>
              </span>
              <span className="text-xs font-semibold text-ink dark:text-[#F1ECE2] underline underline-offset-4 decoration-line dark:decoration-[#2D2A23] group-hover:decoration-amber-500 shrink-0">
                {L('Ganti', 'Change', 'ပြောင်းရန်')}
              </span>
            </button>

            {activeTrack === 'JA' && (
              <div className="mt-4">
                <span className="block text-xs text-muted dark:text-[#A8A091] mb-1">{t.settings.changeLevelTitle}</span>
                <Segmented
                  label={t.settings.changeLevelTitle}
                  options={(['N5', 'N4', 'N3', 'N2', 'N1'] as const).map((lvl) => ({ value: lvl, label: lvl }))}
                  value={currentLevel}
                  onChange={(lvl) => handleSelectLevel(lvl as JLPTLevel)}
                />
              </div>
            )}
          </section>

          {/* Preferences */}
          <section className="mt-7 pt-5 border-t border-line dark:border-[#2D2A23] space-y-5">
            <p className="eyebrow">{L('Preferensi', 'Preferences', 'စိတ်ကြိုက်ရွေးချယ်မှု')}</p>

            <div>
              <span className="block text-xs text-muted dark:text-[#A8A091] mb-1">
                {L('Bahasa aplikasi & penjelasan', 'App & explanation language', 'အက်ပ်နှင့် ရှင်းလင်းချက် ဘာသာ')}
              </span>
              <Segmented
                label={t.settings.languageSection}
                options={LANGUAGE_OPTIONS.map((opt) => ({
                  value: opt.code,
                  label: opt.nativeName,
                  disabled: opt.code === targetLanguage,
                  title:
                    opt.code === targetLanguage
                      ? L('Ini bahasa yang sedang Anda pelajari', 'This is the language you are learning', 'သင်ယူနေသော ဘာသာစကားဖြစ်၍ ရွေးမရပါ')
                      : undefined,
                }))}
                value={language}
                onChange={(code) => {
                  const opt = LANGUAGE_OPTIONS.find((o) => o.code === code);
                  if (!opt) return;
                  setLanguage(opt.code);
                }}
              />
            </div>

            <div>
              <span className="block text-xs text-muted dark:text-[#A8A091] mb-1">{t.settings.themeTitle}</span>
              <Segmented
                label={t.settings.themeTitle}
                options={[
                  { value: 'light', label: t.settings.themeLight, icon: <Sun className="w-3.5 h-3.5" /> },
                  { value: 'dark', label: t.settings.themeDark, icon: <Moon className="w-3.5 h-3.5" /> },
                ]}
                value={theme}
                onChange={(v) => setTheme(v as 'light' | 'dark')}
              />
            </div>

            <div>
              <span className="block text-xs text-muted dark:text-[#A8A091] mb-1">
                {L('Kecepatan suara', 'Audio speed', 'အသံ အမြန်နှုန်း')}
              </span>
              <Segmented
                label={L('Kecepatan suara', 'Audio speed', 'အသံ အမြန်နှုန်း')}
                options={AUDIO_SPEED_OPTIONS.map((s) => ({
                  value: String(s),
                  label: s === 0.8 ? L('Pelan', 'Slow', 'နှေး') : s === 1 ? L('Normal', 'Normal', 'ပုံမှန်') : L('Cepat', 'Fast', 'မြန်'),
                }))}
                value={String(audioSpeed)}
                onChange={(v) => handleSpeedChange(Number(v))}
              />
            </div>
          </section>

          {/* More */}
          <section className="mt-7 pt-5 border-t border-line dark:border-[#2D2A23]">
            <p className="eyebrow mb-1">{L('Lainnya', 'More', 'အခြား')}</p>

            <button
              type="button"
              onClick={() => {
                onClose();
                setTanyaAiOpen(true);
              }}
              className={rowCls}
            >
              <MessageCircleQuestion className={rowIconCls} />
              <span className="flex-1 min-w-0">
                <span className={rowTitleCls}>{t.settings.tanyaAiMenu}</span>
                <span className={rowSubCls}>
                  {L('Tanya tata bahasa, arti, atau contoh kalimat', 'Ask about grammar, meanings or examples', 'သဒ္ဒါ၊ အဓိပ္ပာယ် သို့မဟုတ် ဥပမာ မေးရန်')}
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-muted dark:text-[#A8A091] shrink-0" />
            </button>

            <button type="button" onClick={() => setActiveSubModal('discord')} className={rowCls}>
              <DiscordMark className={rowIconCls} />
              <span className="flex-1 min-w-0">
                <span className={rowTitleCls}>{L('Pengingat via Discord', 'Discord reminders', 'Discord သတိပေးချက်')}</span>
                <span className={rowSubCls}>
                  {isDiscordLinked ? t.settings.discordLinked(user?.discord_username || '') : t.settings.discordUnlinked}
                </span>
              </span>
              {isDiscordLinked && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />}
              <ChevronRight className="w-4 h-4 text-muted dark:text-[#A8A091] shrink-0" />
            </button>

            <button type="button" onClick={() => setActiveSubModal('bug')} className={rowCls}>
              <AlertTriangle className={rowIconCls} />
              <span className="flex-1 min-w-0">
                <span className={rowTitleCls}>{t.settings.reportBug}</span>
                <span className={rowSubCls}>{t.settings.reportBugDesc}</span>
              </span>
              <ChevronRight className="w-4 h-4 text-muted dark:text-[#A8A091] shrink-0" />
            </button>

            {user?.role === 'ADMIN' && (
              <button
                type="button"
                onClick={() => {
                  navigate('/admin');
                  onClose();
                }}
                className={rowCls}
              >
                <ShieldCheck className={rowIconCls} />
                <span className="flex-1 min-w-0">
                  <span className={rowTitleCls}>{t.settings.adminDashboard}</span>
                  <span className={rowSubCls}>{t.settings.adminDashboardDesc}</span>
                </span>
                <ChevronRight className="w-4 h-4 text-muted dark:text-[#A8A091] shrink-0" />
              </button>
            )}

            {['ADMIN', 'REVIEWER'].includes(user?.role?.toUpperCase() ?? '') && (
              <button
                type="button"
                onClick={() => {
                  navigate('/admin/content');
                  onClose();
                }}
                className={rowCls}
              >
                <BookOpen className={rowIconCls} />
                <span className="flex-1 min-w-0">
                  <span className={rowTitleCls}>Ruang Kurikulum</span>
                  <span className={rowSubCls}>Review materi, checklist, dan status publikasi</span>
                </span>
                <ChevronRight className="w-4 h-4 text-muted dark:text-[#A8A091] shrink-0" />
              </button>
            )}
          </section>
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-line dark:border-[#2D2A23] flex items-center justify-between gap-3 shrink-0">
          {user ? (
            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center gap-2 text-sm font-semibold text-rose-700 dark:text-rose-400 hover:underline underline-offset-4 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>{t.settings.logout}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onClose();
                navigate('/login');
              }}
              className={`${primaryBtn} w-auto px-4`}
            >
              <LogIn className="w-4 h-4" />
              <span>{L('Masuk / Daftar', 'Sign in / Register', 'ဝင်ရန် / စာရင်းသွင်းရန်')}</span>
            </button>
          )}
          <span className="text-xs text-muted dark:text-[#847C6E]">Kanarau · v1.1</span>
        </div>
      </aside>

      {/* Discord */}
      {activeSubModal === 'discord' && (
        <SubSheet
          title={t.settings.discordIntegration}
          subtitle={t.settings.discordSubtitle}
          lang={language}
          closeLabel={L('Tutup', 'Close', 'ပိတ်ရန်')}
          onClose={() => setActiveSubModal(null)}
        >
          {discordFeedback && (
            <p
              role="status"
              className={`text-xs font-medium flex items-start gap-2 ${
                discordFeedback.type === 'success' ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{discordFeedback.message}</span>
            </p>
          )}

          <dl className="text-xs divide-y divide-line dark:divide-[#2D2A23] border-y border-line dark:border-[#2D2A23]">
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-muted dark:text-[#A8A091]">{t.settings.connectionStatus}</dt>
              <dd className="flex items-center gap-1.5 font-semibold text-ink dark:text-[#F1ECE2]">
                <span className={`w-1.5 h-1.5 rounded-full ${isDiscordLinked ? 'bg-emerald-500' : 'bg-line dark:bg-[#2D2A23]'}`} />
                {isDiscordLinked ? `${t.settings.onlineLinked} · ${user?.discord_username}` : t.settings.notLinked}
              </dd>
            </div>
            {isDiscordLinked && (
              <>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-muted dark:text-[#A8A091]">{t.settings.communityRoleLabel}</dt>
                  <dd className="font-semibold text-ink dark:text-[#F1ECE2] text-right">
                    {activeTrack === 'JA'
                      ? `JLPT ${currentLevel} ${currentLevel === 'N1' ? 'Master' : 'Challenger'}`
                      : `${levelLabel} Learner`}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-muted dark:text-[#A8A091]">{t.settings.sessionNotifLabel}</dt>
                  <dd className="font-semibold text-ink dark:text-[#F1ECE2] text-right">
                    {user?.discord_notifications_enabled
                      ? L('07:00 & 20:00', '07:00 & 20:00', '၀၇:၀၀ နှင့် ၂၀:၀၀')
                      : L('Nonaktif', 'Off', 'ပိတ်ထားသည်')}
                  </dd>
                </div>
              </>
            )}
          </dl>
          {!isDiscordLinked && <p className={hintCls}>{t.settings.discordModalIntro}</p>}

          <form onSubmit={handleSaveDiscord} className="space-y-4">
            <div>
              <label htmlFor="discord-user" className={labelCls}>
                {t.settings.discordTagLabel}
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted text-sm">@</span>
                <input
                  id="discord-user"
                  type="text"
                  required
                  value={discordInputUser}
                  onChange={(e) => setDiscordInputUser(e.target.value)}
                  placeholder={t.settings.discordTagPlaceholder}
                  className={`${inputCls} pl-7`}
                />
              </div>
            </div>

            <div>
              <div className="flex items-baseline justify-between mb-1.5">
                <label htmlFor="discord-webhook" className={`${labelCls} mb-0`}>
                  {t.settings.discordWebhookLabel}
                </label>
                <a
                  href="https://support.discord.com/hc/en-us/articles/228383668-Intro-to-Webhooks"
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-muted dark:text-[#A8A091] hover:text-ink dark:hover:text-[#F1ECE2] underline underline-offset-2 inline-flex items-center gap-0.5"
                >
                  {t.settings.discordGuide}
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <input
                id="discord-webhook"
                type="url"
                value={discordInputWebhook}
                onChange={(e) => setDiscordInputWebhook(e.target.value)}
                placeholder="https://discord.com/api/webhooks/…"
                className={inputCls}
              />
              <p className={`${hintCls} mt-1.5`}>{t.settings.discordWebhookNote}</p>
            </div>

            <Toggle
              checked={discordInputNotif}
              onChange={setDiscordInputNotif}
              label={t.settings.sendReminders}
              description={t.settings.morningNightSchedule}
            />

            <div className="space-y-2 pt-1">
              <button type="submit" disabled={discordLoading} className={primaryBtn}>
                <Link2 className="w-4 h-4" />
                <span>{discordLoading ? t.common.loading : t.settings.saveDiscord}</span>
              </button>
              <button type="button" disabled={discordTesting} onClick={handleTestDiscordNotification} className={secondaryBtn}>
                <RefreshCw className={`w-4 h-4 ${discordTesting ? 'animate-spin' : ''}`} />
                <span>{discordTesting ? t.common.loading : t.settings.testDiscord}</span>
              </button>
              {isDiscordLinked && (
                <button
                  type="button"
                  disabled={discordLoading}
                  onClick={handleDisconnectDiscord}
                  className="w-full py-2 text-sm font-semibold text-rose-700 dark:text-rose-400 hover:underline underline-offset-4 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Unlink className="w-4 h-4" />
                  <span>{t.settings.disconnectDiscord}</span>
                </button>
              )}
            </div>
          </form>
        </SubSheet>
      )}

      {/* Report a problem */}
      {activeSubModal === 'bug' && (
        <SubSheet
          title={t.settings.reportBug}
          subtitle={t.settings.reportBugDesc}
          lang={language}
          closeLabel={L('Tutup', 'Close', 'ပိတ်ရန်')}
          onClose={() => setActiveSubModal(null)}
        >
          <form onSubmit={handleSubmitBug} className="space-y-4">
            <div>
              <label htmlFor="bug-category" className={labelCls}>
                {t.settings.issueCategory}
              </label>
              <select
                id="bug-category"
                value={bugCategory}
                onChange={(e) => setBugCategory(e.target.value)}
                className={`${inputCls} cursor-pointer`}
              >
                <option value="qna">{t.settings.bugCategories.qna}</option>
                <option value="audio">{t.settings.bugCategories.audio}</option>
                <option value="layout">{t.settings.bugCategories.layout}</option>
                <option value="feature">{t.settings.bugCategories.feature}</option>
                <option value="other">{t.settings.bugCategories.other}</option>
              </select>
            </div>
            <div>
              <label htmlFor="bug-desc" className={labelCls}>
                {t.settings.detailedDesc}
              </label>
              <textarea
                id="bug-desc"
                required
                rows={5}
                value={bugDesc}
                onChange={(e) => setBugDesc(e.target.value)}
                placeholder={t.settings.bugDescPlaceholder}
                className={`${inputCls} leading-relaxed resize-y`}
              />
            </div>
            <button type="submit" className={primaryBtn}>
              <Send className="w-4 h-4" />
              <span>{t.settings.sendReport}</span>
            </button>
          </form>
        </SubSheet>
      )}

      {/* Profile & password */}
      {activeSubModal === 'profile' && (
        <SubSheet
          title={L('Profil', 'Profile', 'ပရိုဖိုင်')}
          subtitle={user?.email}
          lang={language}
          closeLabel={L('Tutup', 'Close', 'ပိတ်ရန်')}
          onClose={() => setActiveSubModal(null)}
        >
          <form onSubmit={handleSaveProfile} className="space-y-3">
            <div>
              <label htmlFor="profile-name" className={labelCls}>
                {t.settings.displayName}
              </label>
              <input
                id="profile-name"
                type="text"
                required
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className={inputCls}
              />
              <p className={`${hintCls} mt-1.5`}>{t.settings.namePublicNote}</p>
            </div>
            <button type="submit" className={primaryBtn}>
              {(t.settings as { saveName?: string }).saveName || L('Simpan nama', 'Save name', 'အမည် သိမ်းရန်')}
            </button>
          </form>

          <form onSubmit={handleChangePassword} className="space-y-3 pt-5 border-t border-line dark:border-[#2D2A23]">
            <p className="eyebrow">{t.settings.changePassword}</p>

            {passwordError && (
              <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
                {passwordError}
              </p>
            )}
            {passwordSuccess && (
              <p role="status" className="text-xs font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>{passwordSuccess}</span>
              </p>
            )}

            <div>
              <label htmlFor="new-password" className={labelCls}>
                {t.settings.newPassword}
              </label>
              <input
                id="new-password"
                type="password"
                autoComplete="new-password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder={t.settings.passwordMinPlaceholder}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="confirm-password" className={labelCls}>
                {t.settings.confirmPassword}
              </label>
              <input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder={t.settings.passwordConfirmPlaceholder}
                className={inputCls}
              />
            </div>
            <button type="submit" disabled={passwordLoading} className={secondaryBtn}>
              {passwordLoading ? t.settings.savingPassword : t.settings.changePasswordBtn}
            </button>
          </form>
        </SubSheet>
      )}

      <TanyaAiModal isOpen={tanyaAiOpen} onClose={() => setTanyaAiOpen(false)} />
    </>
  );
};

/* ---------- small building blocks (module scope so inputs keep focus) ---------- */

const inputCls =
  'w-full px-3 py-2.5 rounded-lg border border-line dark:border-[#2D2A23] bg-paper dark:bg-[#12110E] text-sm text-ink dark:text-[#F1ECE2] placeholder:text-muted/70 focus:outline-hidden focus:border-ink dark:focus:border-[#A8A091] transition-colors';
const labelCls = 'block text-xs font-semibold text-ink dark:text-[#F1ECE2] mb-1.5';
const hintCls = 'text-xs leading-relaxed text-muted dark:text-[#A8A091]';
const primaryBtn =
  'w-full py-2.5 rounded-lg bg-ink text-paper dark:bg-[#F1ECE2] dark:text-[#12110E] text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer flex items-center justify-center gap-1.5';
const secondaryBtn =
  'w-full py-2.5 rounded-lg border border-line dark:border-[#2D2A23] text-sm font-semibold text-ink dark:text-[#F1ECE2] hover:bg-paper dark:hover:bg-[#12110E] disabled:opacity-50 transition-colors cursor-pointer flex items-center justify-center gap-1.5';

interface SegmentedOption {
  value: string;
  label: string;
  icon?: React.ReactNode;
  disabled?: boolean;
  title?: string;
}

/** Underline tabs used for every single-choice preference in the drawer. */
const Segmented: React.FC<{
  label: string;
  options: SegmentedOption[];
  value: string;
  onChange: (value: string) => void;
}> = ({ label, options, value, onChange }) => (
  <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-x-5 border-b border-line dark:border-[#2D2A23]">
    {options.map((opt) => {
      const active = opt.value === value;
      return (
        <button
          key={opt.value}
          type="button"
          role="radio"
          aria-checked={active}
          disabled={opt.disabled}
          title={opt.title}
          onClick={() => onChange(opt.value)}
          className={`relative -mb-px py-2 flex items-center gap-1.5 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
            active
              ? 'text-ink dark:text-[#F1ECE2]'
              : 'text-muted dark:text-[#A8A091] hover:text-ink dark:hover:text-[#F1ECE2]'
          }`}
        >
          {opt.icon}
          <span>{opt.label}</span>
          <span
            aria-hidden="true"
            className={`absolute left-0 right-0 bottom-0 h-0.5 rounded-full transition-colors ${active ? 'bg-amber-500' : 'bg-transparent'}`}
          />
        </button>
      );
    })}
  </div>
);

const Toggle: React.FC<{
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
}> = ({ checked, onChange, label, description }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
  >
    <span>
      <span className="block text-sm font-semibold text-ink dark:text-[#F1ECE2]">{label}</span>
      {description && <span className="block text-xs text-muted dark:text-[#A8A091]">{description}</span>}
    </span>
    <span
      aria-hidden="true"
      className={`relative w-9 h-5 rounded-full shrink-0 transition-colors ${
        checked ? 'bg-ink dark:bg-[#F1ECE2]' : 'bg-line dark:bg-[#2D2A23]'
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-surface shadow-xs transition-transform ${
          checked ? 'translate-x-4 dark:bg-[#12110E]' : 'dark:bg-[#A8A091]'
        }`}
      />
    </span>
  </button>
);

/** Bottom sheet on phones, centred dialog from sm up. */
const SubSheet: React.FC<{
  title: string;
  subtitle?: string;
  lang: string;
  closeLabel: string;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ title, subtitle, lang, closeLabel, onClose, children }) => {
  const dialogRef = useDialogFocus<HTMLDivElement>(true, onClose);

  return (
  <div
    onClick={(e) => {
      if (e.target === e.currentTarget) onClose();
    }}
    className="fixed inset-0 z-60 flex items-end sm:items-center justify-center sm:p-4 bg-black/45 animate-fade-in notranslate"
    lang={lang}
    translate="no"
  >
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      tabIndex={-1}
      className="w-full sm:max-w-sm max-h-[90vh] overflow-y-auto bg-surface dark:bg-[#1B1915] rounded-t-2xl sm:rounded-2xl border border-line dark:border-[#2D2A23] shadow-2xl animate-slide-up"
    >
      <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-4">
        <div className="min-w-0">
          <h3 className="font-display text-xl font-semibold leading-tight text-ink dark:text-[#F1ECE2]">{title}</h3>
          {subtitle && <p className="text-xs text-muted dark:text-[#A8A091] mt-1 truncate">{subtitle}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={closeLabel}
          className="w-8 h-8 -mr-1.5 rounded-full text-muted dark:text-[#A8A091] hover:text-ink dark:hover:text-[#F1ECE2] flex items-center justify-center cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="px-5 pb-6 space-y-5">{children}</div>
    </div>
  </div>
  );
};

const DiscordMark: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={`${className ?? ''} fill-current`} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.929 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.894.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
  </svg>
);
