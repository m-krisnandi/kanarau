import React, { useState, useRef, useEffect, useMemo } from 'react';
import { askGemini, type ChatMessage } from '@/services/geminiService';
import { useAuthStore } from '@/stores/authStore';
import { useCourseStore } from '@/stores/courseStore';
import { useMistakesStore } from '@/stores/mistakesStore';
import { useTranslation } from '@/stores/languageStore';
import {
  playNaturalJapaneseVoice,
  playUniversalAudio,
  stopAudio,
  hasJapaneseText,
} from '@/utils/audioPlayer';
import { MarkdownView } from './MarkdownView';
import {
  X,
  Send,
  MessageCircleQuestion,
  Bot,
  User,
  Volume2,
  Copy,
  Check,
  HelpCircle,
} from 'lucide-react';
import { formatCourseLevel } from '@/utils/courseLevel';
import { useDialogFocus } from '@/hooks/useDialogFocus';

interface TanyaAiModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialPrompt?: string;
  initialDisplayText?: string;
}

const TanyaAiModalComponent: React.FC<TanyaAiModalProps> = ({
  isOpen,
  onClose,
  initialPrompt,
  initialDisplayText,
}) => {
  const user = useAuthStore((state) => state.user);
  const storeLevel = useAuthStore((state) => state.currentLevel);
  const currentLevel = storeLevel || user?.current_level || 'N2';
  const targetLanguage = useCourseStore((state) => state.targetLanguage) || 'ja';
  const activeLevel = useCourseStore((state) => state.activeLevel) || 'BIPA-1';
  const activeTrackCode = useCourseStore((state) => state.activeTrack) || 'JA';
  const mistakes = useMistakesStore((state) => state.mistakes);
  const { language, t } = useTranslation();
  const levelLabel = formatCourseLevel(activeTrackCode, activeLevel, language);

  const weakWords = useMemo(() => {
    const filtered = currentLevel
      ? mistakes.filter((m) => m.level.toUpperCase() === currentLevel.toUpperCase())
      : mistakes;
    return [...filtered].sort((a, b) => b.count - a.count || b.timestamp - a.timestamp);
  }, [mistakes, currentLevel]);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const initialHandledRef = useRef<string | null>(null);

  // Stop any active audio when modal closes
  useEffect(() => {
    return () => {
      stopAudio();
    };
  }, []);

  const dialogRef = useDialogFocus<HTMLDivElement>(isOpen, () => {
    stopAudio();
    onClose();
  });

  // Initialize welcome message tailored to user level and learning track
  useEffect(() => {
    let welcomeText = t.ai.welcome(currentLevel);
    if (targetLanguage === 'id' || targetLanguage === 'my') {
      const copy = COURSE_TUTOR_COPY[targetLanguage][courseTier(activeLevel)];
      const pick = copy[language as 'id' | 'en' | 'my'] ?? copy.en;
      welcomeText = pick.welcome(levelLabel);
    } else if (targetLanguage === 'en') {
      const copy = EN_TUTOR_COPY[examOf(activeLevel)];
      welcomeText = (copy[language as 'id' | 'en' | 'my'] ?? copy.en).welcome(levelLabel);
    }

    setMessages((prev) => {
      if (prev.length === 0 || prev.every((m) => m.id === 'welcome')) {
        return [
          {
            id: 'welcome',
            role: 'assistant',
            content: welcomeText,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ];
      }
      return prev;
    });
  }, [currentLevel, targetLanguage, activeLevel, language, t]);

  // Dynamic suggestions tailored to active track, level, and user mistakes
  const quickPrompts = useMemo(() => {
    const list: string[] = [];

    // Track-specific questions
    if (targetLanguage === 'id' || targetLanguage === 'my') {
      const copy = COURSE_TUTOR_COPY[targetLanguage][courseTier(activeLevel)];
      return (copy[language as 'id' | 'en' | 'my'] ?? copy.en).prompts;
    }
    if (targetLanguage === 'en') {
      const copy = EN_TUTOR_COPY[examOf(activeLevel)];
      return (copy[language as 'id' | 'en' | 'my'] ?? copy.en).prompts;
    }

    // 1. Prioritize weak kanji from user actual mistakes
    if (weakWords.length > 0) {
      weakWords.slice(0, 2).forEach((w) => {
        if (w.wrongAnswer && w.wrongAnswer !== w.kanji) {
          if (language === 'my') {
            list.push(`မှားတတ်သော ကန်ဂျီနှိုင်းယှဉ်ချက်: ${w.kanji} နှင့် ${w.wrongAnswer}`);
          } else if (language === 'en') {
            list.push(`Compare commonly confused kanji: ${w.kanji} vs ${w.wrongAnswer}`);
          } else {
            list.push(`Bahas kanji yang sering keliru: ${w.kanji} vs ${w.wrongAnswer}`);
          }
        } else {
          if (language === 'my') {
            list.push(`မကြာခဏ မှားတတ်သော ${currentLevel} ကန်ဂျီ မှတ်သားနည်း: ${w.kanji}`);
          } else if (language === 'en') {
            list.push(`Tips for remembering difficult ${currentLevel} kanji: ${w.kanji}`);
          } else {
            list.push(`Tips mengingat kanji ${currentLevel} yang sering salah: ${w.kanji}`);
          }
        }
      });
    }

    // 2. Add level-specific questions (supported across all 5 JLPT levels)
    if (currentLevel === 'N1') {
      if (language === 'my') {
        list.push(
          'N1 အဓိပ္ပာယ် ကွဲပြားမှု - 圧倒 (attou) နှင့် 凌駕 (ryouga)',
          'N1 သဒ္ဒါပုံစံ - 〜であれ〜であれ',
          'N1 သုံးစွဲပုံ ဥပမာ - 著しい (いちじるしい)',
          'ဆင်တူသော N1 ခန်းဂျီး ခွဲခြားနည်း - 紛らわしい'
        );
      } else if (language === 'en') {
        list.push(
          'Nuance diff N1: 圧倒 (attou) vs 凌駕 (ryouga)',
          'Grammar pattern N1: 〜であれ〜であれ',
          'Usage example N1: 著しい (いちじるしい)',
          'Distinguish similar N1 kanji: 紛らわしい'
        );
      } else {
        list.push(
          'Beda nuansa N1: 圧倒 (attou) vs 凌駕 (ryouga)',
          'Pola kalimat N1: 〜であれ〜であれ',
          'Contoh pemakaian N1: 著しい (いちじるしい)',
          'Cara bedakan kanji N1 yang mirip: 紛らわしい'
        );
      }
    } else if (currentLevel === 'N2') {
      if (language === 'my') {
        list.push(
          'N2 အဓိပ္ပာယ် ကွဲပြားမှု - 区別 vs 相違 vs 違い',
          'N2 သဒ္ဒါပုံစံ - 〜にほかならない',
          'N2 သုံးစွဲပုံ ဥပမာ - 焦げる (こげる)',
          'ခွဲခြားနည်း - 誤る နှင့် 謝る'
        );
      } else if (language === 'en') {
        list.push(
          'Nuance diff N2: 区別 vs 相違 vs 違い',
          'Grammar pattern N2: 〜にほかならない',
          'Usage example N2: 焦げる (こげる)',
          'How to distinguish: 誤る vs 謝る'
        );
      } else {
        list.push(
          'Beda nuansa N2: 区別 vs 相違 vs 違い',
          'Pola kalimat N2: 〜にほかならない',
          'Contoh pemakaian N2: 焦げる (こげる)',
          'Cara membedakan: 誤る vs 謝る'
        );
      }
    } else if (currentLevel === 'N3') {
      if (language === 'my') {
        list.push(
          'N3 အဓိပ္ပာယ် ကွဲပြားမှု - 〜わけにはいかない vs 〜わけがない',
          'N3 အချိန်ပြသဒ္ဒါ - 〜うちに vs 〜あいだに',
          'N3 သုံးစွဲပုံ ဥပမာ - 〜に対して vs 〜にとって',
          'N3 စိုးရိမ်မှု ဖော်ပြချက် - 〜おそれがある'
        );
      } else if (language === 'en') {
        list.push(
          'Nuance diff N3: 〜わけにはいかない vs 〜わけがない',
          'Time grammar N3: 〜うちに vs 〜あいだに',
          'Usage example N3: 〜に対して vs 〜にとって',
          'Risk pattern N3: 〜おそれがある'
        );
      } else {
        list.push(
          'Beda nuansa N3: 〜わけにはいかない vs 〜わけがない',
          'Pola waktu N3: 〜うちに vs 〜あいだに',
          'Contoh pemakaian N3: 〜に対して vs 〜にとって',
          'Pola resiko N3: 〜おそれがある'
        );
      }
    } else if (currentLevel === 'N4') {
      if (language === 'my') {
        list.push(
          'N4 အခြေအနေပြသဒ္ဒါ - 〜たら vs 〜ば vs 〜なら',
          'N4 သဒ္ဒါပုံစံ - 〜すぎる vs 〜やすい',
          'N4 ခံရသူပြပုံစံ - 〜られる (Ukemi)',
          'N4 သုံးစွဲပုံ ဥပမာ - 〜ようにする vs 〜ことになる'
        );
      } else if (language === 'en') {
        list.push(
          'Conditionals N4: 〜たら vs 〜ば vs 〜なら',
          'Grammar pattern N4: 〜すぎる vs 〜やすい',
          'Passive form N4: 〜られる (Ukemi)',
          'Usage example N4: 〜ようにする vs 〜ことになる'
        );
      } else {
        list.push(
          'Beda pengandaian N4: 〜たら vs 〜ば vs 〜なら',
          'Pola kalimat N4: 〜すぎる vs 〜やすい',
          'Bentuk pasif N4: 〜られる (Ukemi)',
          'Contoh pemakaian N4: 〜ようにする vs 〜ことになる'
        );
      }
    } else {
      // N5
      if (language === 'my') {
        list.push(
          'N5 ဝိဘတ်ကွဲပြားမှု - に vs で vs へ',
          'N5 သဒ္ဒါပုံစံ - 〜てください vs 〜ないでください',
          'N5 သုံးစွဲပုံ ဥပမာ - 食べる နှင့် 飲む',
          'On နှင့် Kun အသံထွက် - 水 နှင့် 火'
        );
      } else if (language === 'en') {
        list.push(
          'Particles N5: に vs で vs へ',
          'Grammar pattern N5: 〜てください vs 〜ないでください',
          'Usage example N5: 食べる and 飲む',
          'On vs Kun readings: 水 and 火'
        );
      } else {
        list.push(
          'Beda partikel N5: に vs で vs へ',
          'Pola kalimat N5: 〜てください vs 〜ないでください',
          'Contoh pemakaian N5: 食べる dan 飲む',
          'Cara baca On vs Kun: 水 dan 火'
        );
      }
    }

    return list.slice(0, 5);
  }, [currentLevel, weakWords, language, targetLanguage, activeLevel]);

  const handleSend = async (textToSend?: string, displayText?: string) => {
    const text = textToSend || input.trim();
    if (!text || loading) return;

    const userMessage: ChatMessage = {
      id: 'usr_' + Date.now(),
      role: 'user',
      content: displayText || text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMessage]);
    if (!textToSend) setInput('');
    setLoading(true);

    try {
      const reply = await askGemini(text, messages);
      const botMessage: ChatMessage = {
        id: 'bot_' + Date.now(),
        role: 'assistant',
        content: reply,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, botMessage]);
    } catch (err: any) {
      const errorMessage: ChatMessage = {
        id: 'err_' + Date.now(),
        role: 'assistant',
        content: t.ai.errorFallback(err.message),
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialPrompt && isOpen && initialHandledRef.current !== initialPrompt) {
      initialHandledRef.current = initialPrompt;
      handleSend(initialPrompt, initialDisplayText);
    }
    if (!isOpen) {
      initialHandledRef.current = null;
    }
  }, [initialPrompt, isOpen, initialDisplayText]);

  // Direct internal scroll inside chat container without moving window/page
  useEffect(() => {
    if (messagesContainerRef.current) {
      messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
    }
  }, [messages, loading]);

  if (!isOpen) return null;

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handlePlaySpeech = (id: string, text: string) => {
    if (playingId === id) {
      stopAudio();
      setPlayingId(null);
      return;
    }

    setPlayingId(id);
    playUniversalAudio(
      text,
      targetLanguage,
      1.0,
      () => setPlayingId(null)
    );
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          stopAudio();
          onClose();
        }
      }}
      className="fixed inset-0 z-50 overflow-hidden flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-xs transition-opacity"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tanya-ai-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="bg-[#F5F0E7] dark:bg-[#1B1915] rounded-t-3xl sm:rounded-2xl max-w-lg w-full h-[88vh] flex flex-col overflow-hidden border border-[#E4DBCC] dark:border-[#2D2A23] shadow-2xl"
      >
        {/* Header */}
        <div className="p-4 border-b border-[#E4DBCC] dark:border-[#2D2A23] bg-white dark:bg-[#171511] flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
              <MessageCircleQuestion className="w-4 h-4 fill-white" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 id="tanya-ai-title" className="font-bold text-sm text-[#1E1B18] dark:text-slate-100 font-mincho">
                  {t.ai.title}
                </h3>
                <span className="text-xs font-semibold text-muted dark:text-[#A8A091]">
                  {targetLanguage === 'ja' ? `JLPT ${currentLevel}` : levelLabel}
                </span>
              </div>
              <p className="text-xs text-[#78716C] dark:text-zinc-400">
                {t.ai.subtitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              stopAudio();
              onClose();
            }}
            className="w-8 h-8 rounded-full bg-[#E4DBCC]/60 hover:bg-[#E2DDD5] dark:bg-[#26231D] dark:hover:bg-[#34302A] text-[#57534E] dark:text-zinc-300 hover:text-[#1E1B18] flex items-center justify-center text-xs font-bold transition-colors cursor-pointer"
             aria-label={t.common.close}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Dynamic Level & Weakness-based Suggestion Chips - Clean Flex Layout */}
        <div className="bg-[#F5F0E7] dark:bg-[#1B1915] px-3.5 py-2.5 border-b border-[#E4DBCC] dark:border-[#2D2A23] shrink-0 space-y-2">
          <div className="flex items-center space-x-1.5 text-[12px] font-bold text-[#A8A29E] dark:text-zinc-400 uppercase tracking-wider">
            <HelpCircle className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
            <span>
              {targetLanguage === 'id'
                ? language === 'my'
                  ? `အကြံပြုထားသော ခေါင်းစဉ်များ (${levelLabel})-`
                  : language === 'en'
                  ? `Recommended Topics (${levelLabel}):`
                  : `Rekomendasi Topik (${levelLabel}):`
                : targetLanguage === 'my'
                ? language === 'id'
                  ? `Rekomendasi Topik (${levelLabel}):`
                  : `အကြံပြုထားသော ခေါင်းစဉ်များ (${levelLabel})-`
                : targetLanguage === 'en'
                ? language === 'my'
                  ? `အကြံပြုထားသော ခေါင်းစဉ်များ (${levelLabel})-`
                  : language === 'id'
                  ? `Rekomendasi Topik (${levelLabel}):`
                  : `Recommended Topics (${levelLabel}):`
                : weakWords.length > 0
                ? t.ai.weakLabel(currentLevel)
                : t.ai.suggestionLabel(currentLevel)}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto no-scrollbar">
            {quickPrompts.map((prompt, i) => (
              <button
                key={i}
                type="button"
                onClick={() => handleSend(prompt)}
                className="text-xs font-medium text-[#44403C] dark:text-slate-200 hover:text-indigo-700 dark:hover:text-indigo-300 bg-white dark:bg-[#26231D] hover:bg-indigo-50/50 dark:hover:bg-indigo-900/40 border border-[#E4DBCC] dark:border-[#34302A] hover:border-indigo-200 dark:hover:border-indigo-600 px-3 py-1 rounded-full text-left shadow-2xs transition-colors cursor-pointer"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>

        {/* Message Container */}
        <div
          ref={messagesContainerRef}
          className="p-4 overflow-y-auto space-y-3.5 flex-1 bg-gradient-to-b from-[#F5F0E7] to-white dark:from-[#1B1915] dark:to-[#171511]"
        >
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            const hasJapanese = hasJapaneseText(msg.content);

            return (
              <div
                key={msg.id}
                className={`flex items-start space-x-2.5 ${
                  isUser ? 'flex-row-reverse space-x-reverse' : 'flex-row'
                }`}
              >
                {/* Avatar */}
                <div
                  className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 text-xs font-bold shadow-2xs ${
                    isUser
                      ? 'bg-[#1E1B18] dark:bg-indigo-600 text-white'
                      : 'bg-indigo-100 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300 border border-indigo-200/60 dark:border-indigo-800'
                  }`}
                >
                  {isUser ? <User className="w-3.5 h-3.5" /> : <Bot className="w-3.5 h-3.5" />}
                </div>

                {/* Bubble */}
                <div
                  className={`max-w-[85%] rounded-2xl p-4 text-xs sm:text-sm leading-relaxed shadow-2xs relative group ${
                    isUser
                      ? 'bg-indigo-600 text-white rounded-tr-xs'
                      : 'bg-white dark:bg-[#1F1D18] border border-[#E4DBCC] dark:border-[#2D2A23] text-[#292524] dark:text-slate-100 rounded-tl-xs'
                  }`}
                >
                  {isUser ? (
                    <p className="whitespace-pre-line font-medium leading-relaxed font-jp">
                      {msg.content}
                    </p>
                  ) : (
                    <MarkdownView content={msg.content} />
                  )}

                  {/* Actions for Assistant reply */}
                  {!isUser && (
                    <div className="pt-2.5 mt-3 border-t border-[#ECE4D6] dark:border-[#34302A] flex items-center justify-between text-xs text-[#A8A29E] dark:text-zinc-400">
                      <span>{msg.timestamp}</span>
                      <div className="flex items-center space-x-2">
                        {/* Audio speaker shown for Japanese or non-Japanese speech */}
                        {(hasJapanese || targetLanguage !== 'ja') && (
                          <button
                            type="button"
                            onClick={() => handlePlaySpeech(msg.id, msg.content)}
                            title={
                              playingId === msg.id
                                ? t.ai.audioStop
                                : t.ai.audioListen
                            }
                            className={`inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                              playingId === msg.id
                                ? 'bg-indigo-600 text-white shadow-xs'
                                : 'bg-[#F4F1EA] dark:bg-[#2D2A23] hover:bg-indigo-50 dark:hover:bg-indigo-900/40 text-[#57534E] dark:text-slate-300 hover:text-indigo-700 dark:hover:text-indigo-300'
                            }`}
                          >
                            <Volume2
                              className={`w-3.5 h-3.5 ${
                                playingId === msg.id ? 'animate-pulse text-white' : 'text-indigo-600 dark:text-indigo-400'
                              }`}
                            />
                            <span>{playingId === msg.id ? t.ai.audioPlaying : t.ai.audioListen}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleCopy(msg.id, msg.content)}
                           title={t.common.copyText}
                          className="p-1 hover:bg-[#F5F0E7] dark:hover:bg-[#2D2A23] rounded-md text-[#78716C] dark:text-zinc-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer"
                        >
                          {copiedId === msg.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  {isUser && (
                    <span className="text-[12px] text-white/70 block text-right mt-1">
                      {msg.timestamp}
                    </span>
                  )}
                </div>
              </div>
            );
          })}

          {loading && (
            <div className="flex items-start space-x-2.5 animate-pulse">
              <div className="w-7 h-7 rounded-xl bg-indigo-100 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0">
                <Bot className="w-3.5 h-3.5" />
              </div>
              <div className="bg-white dark:bg-[#1F1D18] border border-[#E4DBCC] dark:border-[#2D2A23] rounded-2xl rounded-tl-xs p-3.5 text-xs text-[#78716C] dark:text-zinc-400 shadow-2xs flex items-center space-x-2">
                <MessageCircleQuestion className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 animate-spin" />
                <span>{t.common.loading}</span>
              </div>
            </div>
          )}
        </div>

        {/* Input Bar */}
        <div className="p-3 bg-white dark:bg-[#171511] border-t border-[#E4DBCC] dark:border-[#2D2A23] shrink-0">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="flex items-center space-x-2"
          >
            <input
              type="text"
              data-autofocus
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                targetLanguage === 'id'
                  ? language === 'my'
                    ? 'အင်ဒိုနီးရှား ဝေါဟာရ၊ ဝါကျဖွဲ့စည်းပုံ (S-V-O) သို့မဟုတ် သဒ္ဒါကို မေးမြန်းပါ...'
                    : language === 'en'
                    ? 'Ask about Indonesian vocabulary, SVO sentence structure, or grammar...'
                    : 'Tanyakan kosakata, struktur kalimat S-P-O, atau tata bahasa BIPA...'
                  : targetLanguage === 'my'
                  ? language === 'en'
                    ? 'Ask anything about Burmese…'
                    : 'Tanyakan apa saja tentang bahasa Myanmar…'
                  : targetLanguage === 'en'
                  ? language === 'my'
                    ? 'အင်္ဂလိပ်စာအကြောင်း ဘာမဆို မေးပါ…'
                    : language === 'id'
                    ? 'Tanyakan apa saja tentang bahasa Inggris…'
                    : 'Ask anything about English…'
                  : t.ai.placeholder(currentLevel)
              }
              disabled={loading}
              className="flex-1 px-4 py-2.5 bg-[#F5F0E7] dark:bg-[#1B1915] rounded-xl border border-[#E4DBCC] dark:border-[#2D2A23] text-xs sm:text-sm text-[#1E1B18] dark:text-slate-100 placeholder:text-[#A8A29E] dark:placeholder:text-zinc-500 focus:outline-hidden focus:border-indigo-500 focus:bg-white dark:focus:bg-[#1B1915] transition-all shadow-inner"
            />
            <button
              type="submit"
              disabled={!input.trim() || loading}
              className="w-10 h-10 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white flex items-center justify-center transition-all shadow-md active:scale-95 shrink-0 cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

type CourseTier = 'basic' | 'mid' | 'adv';

/** Map a course level code (FOUNDATION, MLT-3, BIPA-5 …) to a coarse difficulty tier. */
function courseTier(levelCode: string | null | undefined): CourseTier {
  const code = (levelCode || '').toUpperCase();
  if (code === 'FOUNDATION') return 'basic';
  const n = Number(code.match(/(\d+)$/)?.[1] ?? 1);
  if (code.startsWith('BIPA')) return n <= 2 ? 'basic' : n <= 4 ? 'mid' : 'adv';
  return n <= 1 ? 'basic' : n <= 3 ? 'mid' : 'adv';
}

interface TutorCopy {
  welcome: (level: string) => string;
  prompts: string[];
}

/**
 * Greeting and suggested questions per target language, level tier and
 * explanation language, so a level-4 learner is not offered alphabet drills.
 */
const COURSE_TUTOR_COPY: Record<'id' | 'my', Record<CourseTier, Partial<Record<'id' | 'en' | 'my', TutorCopy>> & { en: TutorCopy }>> = {
  my: {
    basic: {
      id: {
        welcome: (l) => `Halo! Saya tutor AI Kanarau. Tanyakan aksara, nada, kosakata, atau percakapan dasar bahasa Myanmar (${l}).`,
        prompts: [
          'Cara membedakan konsonan က (ka) dan ခ (kha)',
          'Penjelasan 3 nada dalam bahasa Myanmar',
          'Contoh salam sehari-hari dalam bahasa Myanmar',
          'Struktur kalimat dasar S-O-V bahasa Myanmar',
        ],
      },
      en: {
        welcome: (l) => `Hi! I'm the Kanarau AI tutor. Ask about Burmese script, tones, vocabulary or first conversations (${l}).`,
        prompts: [
          'How to tell the consonants က (ka) and ခ (kha) apart',
          'The 3 tones of Burmese, explained',
          'Everyday greetings in Burmese',
          'Basic Burmese word order (S-O-V)',
        ],
      },
    },
    mid: {
      id: {
        welcome: (l) => `Halo! Tanyakan pola kalimat, partikel, kala, atau dialog sehari-hari bahasa Myanmar (${l}).`,
        prompts: [
          'Kapan memakai ခဲ့ (lampau) dan မယ် (akan datang)?',
          'Beda partikel ကို dan မှာ, dengan contoh',
          'Menyambung kalimat dengan ပြီး dan ရင်',
          'Dialog singkat memesan kamar hotel dalam bahasa Myanmar',
        ],
      },
      en: {
        welcome: (l) => `Hi! Ask about Burmese sentence patterns, particles, tense or everyday dialogues (${l}).`,
        prompts: [
          'When to use ခဲ့ (past) vs မယ် (future)',
          'The particles ကို and မှာ, with examples',
          'Linking clauses with ပြီး and ရင်',
          'Short dialogue: booking a hotel room in Burmese',
        ],
      },
    },
    adv: {
      id: {
        welcome: (l) => `Halo! Tanyakan ragam tulis, bahasa resmi, berita, atau nuansa makna bahasa Myanmar (${l}).`,
        prompts: [
          'Perbedaan ragam tulis dan ragam lisan bahasa Myanmar',
          'Padanan ragam tulis: သည် vs တယ်, ၏ vs ရဲ့',
          'Cara membaca judul berita berbahasa Myanmar',
          'Ungkapan sopan untuk surat resmi',
        ],
      },
      en: {
        welcome: (l) => `Hi! Ask about literary Burmese, formal language, news or shades of meaning (${l}).`,
        prompts: [
          'Written vs spoken Burmese: the main differences',
          'Literary equivalents: သည် vs တယ်, ၏ vs ရဲ့',
          'How to read Burmese news headlines',
          'Polite expressions for formal letters',
        ],
      },
    },
  },
  id: {
    basic: {
      en: {
        welcome: (l) => `Hi! I'm the Kanarau AI tutor. Ask about Indonesian greetings, word order, numbers or everyday phrases (${l}).`,
        prompts: [
          'Difference between "kami" and "kita"',
          'When to say "Selamat pagi", "siang", "sore" and "malam"',
          'Indonesian word order (S-P-O-K) with examples',
          'Counting and asking prices in Indonesian',
        ],
      },
      my: {
        welcome: (l) => `မင်္ဂလာပါ! Kanarau AI ဆရာပါ။ အင်ဒိုနီးရှား နှုတ်ဆက်စကား၊ ဝါကျအစီအစဉ်၊ ဂဏန်းနှင့် နေ့စဉ်သုံးစကားများ (${l}) ကို မေးနိုင်ပါသည်။`,
        prompts: [
          '"kami" နှင့် "kita" ကွာခြားချက်',
          '"Selamat pagi / siang / sore / malam" ဘယ်အချိန်သုံးရမလဲ',
          'အင်ဒိုနီးရှား ဝါကျအစီအစဉ် (S-P-O-K) ဥပမာများ',
          'အင်ဒိုနီးရှားလို ဂဏန်းနှင့် ဈေးနှုန်း မေးနည်း',
        ],
      },
    },
    mid: {
      en: {
        welcome: (l) => `Hi! Ask about Indonesian affixes, active and passive, time markers or giving opinions (${l}).`,
        prompts: [
          'How the prefixes ber- and me- change a word',
          'Active vs passive: membaca vs dibaca',
          'When to use sudah, sedang, akan and belum',
          'Giving an opinion politely in Indonesian',
        ],
      },
      my: {
        welcome: (l) => `မင်္ဂလာပါ! အင်ဒိုနီးရှား ရှေ့ဆက်/နောက်ဆက်၊ active/passive နှင့် အချိန်ပြစကားများ (${l}) ကို မေးနိုင်ပါသည်။`,
        prompts: [
          'ber- နှင့် me- ရှေ့ဆက်များက စကားလုံးကို ဘယ်လိုပြောင်းသလဲ',
          'Active နှင့် Passive: membaca နှင့် dibaca',
          'sudah, sedang, akan, belum ဘယ်အချိန်သုံးမလဲ',
          'အင်ဒိုနီးရှားလို ယဉ်ကျေးစွာ ထင်မြင်ချက်ပေးနည်း',
        ],
      },
    },
    adv: {
      en: {
        welcome: (l) => `Hi! Ask about formal Indonesian, the suffixes -kan and -i, proverbs or academic writing (${l}).`,
        prompts: [
          'Suffixes -kan vs -i: memberikan vs memberi',
          'Formal vs casual Indonesian (baku vs gaul)',
          'Common peribahasa (proverbs) and their meaning',
          'Writing an effective formal email in Indonesian',
        ],
      },
      my: {
        welcome: (l) => `မင်္ဂလာပါ! တရားဝင် အင်ဒိုနီးရှားဘာသာ၊ စကားပုံနှင့် ပညာရပ်ဆိုင်ရာ အရေးအသား (${l}) ကို မေးနိုင်ပါသည်။`,
        prompts: [
          '-kan နှင့် -i နောက်ဆက်: memberikan နှင့် memberi',
          'တရားဝင် (baku) နှင့် အပြောစကား (gaul) ကွာခြားချက်',
          'အသုံးများသော peribahasa (စကားပုံ) များနှင့် အဓိပ္ပာယ်',
          'အင်ဒိုနီးရှားလို တရားဝင်အီးမေးလ် ရေးနည်း',
        ],
      },
    },
  },
};

export const TanyaAiModal = React.memo(TanyaAiModalComponent);

const examOf = (levelCode: string | null | undefined): 'TOEIC' | 'IELTS' =>
  (levelCode || '').toUpperCase().startsWith('IELTS') ? 'IELTS' : 'TOEIC';

/** English course: the two exams need different practice, so each gets its own greeting and prompts. */
const EN_TUTOR_COPY: Record<'TOEIC' | 'IELTS', Record<'id' | 'en' | 'my', TutorCopy>> = {
  TOEIC: {
    id: {
      welcome: (l) => `Halo! Saya tutor AI untuk ${l}. Kirim soal Part 5–7 untuk dibahas, tanyakan kosakata bisnis, atau minta latihan soal.`,
      prompts: [
        'Beri 3 soal latihan Part 5 (bentuk kata) beserta pembahasannya',
        'Strategi menjawab Part 2: jebakan bunyi mirip dan jawaban tidak langsung',
        'Bedanya affect vs effect dan rise vs raise, dengan contoh',
        'Parafrase yang sering muncul di Part 7 (postpone = put off, dsb.)',
      ],
    },
    en: {
      welcome: (l) => `Hi! I'm your AI tutor for ${l}. Send a Part 5–7 question to break down, ask about business vocabulary, or request practice items.`,
      prompts: [
        'Give me 3 Part 5 word-form questions with explanations',
        'Part 2 strategy: similar-sound traps and indirect answers',
        'affect vs effect and rise vs raise, with examples',
        'Common Part 7 paraphrases (postpone = put off, etc.)',
      ],
    },
    my: {
      welcome: (l) => `မင်္ဂလာပါ! ${l} အတွက် AI ဆရာ ဖြစ်ပါသည်။ Part 5–7 မေးခွန်းများ ပို့၍ ရှင်းပြခိုင်းနိုင်သည်၊ စီးပွားရေးဝေါဟာရ မေးနိုင်သည်၊ လေ့ကျင့်ခန်း တောင်းနိုင်သည်။`,
      prompts: [
        'Part 5 စကားလုံးပုံစံ လေ့ကျင့်ခန်း ၃ ခုနှင့် ရှင်းလင်းချက်',
        'Part 2 ဖြေဆိုနည်း- အသံတူထောင်ချောက်နှင့် သွယ်ဝိုက်အဖြေ',
        'affect နှင့် effect၊ rise နှင့် raise ကွာခြားချက်',
        'Part 7 တွင် အဖြစ်များသော အဓိပ္ပာယ်တူ ပြန်ရေးပုံများ',
      ],
    },
  },
  IELTS: {
    id: {
      welcome: (l) => `Halo! Saya tutor AI untuk ${l}. Tempel jawaban Writing atau Speaking untuk umpan balik kualitatif per kriteria—bukan penilaian band—atau minta latihan soal.`,
      prompts: [
        'Beri topik Speaking Part 2 dan contoh jawaban beserta penjelasannya',
        'Cek esai Task 2 saya dan jelaskan kekuatan serta perbaikan per kriteria',
        'Cara menulis overview Task 1 untuk grafik garis',
        'Bedanya False dan Not Given di Reading, dengan contoh',
      ],
    },
    en: {
      welcome: (l) => `Hi! I'm your AI tutor for ${l}. Paste a Writing or Speaking answer for qualitative criterion-based feedback—not a band assessment—or ask for practice.`,
      prompts: [
        'Give me a Speaking Part 2 topic and a model answer with explanations',
        'Check my Task 2 essay and explain strengths and improvements per criterion',
        'How to write a Task 1 overview for a line graph',
        'False vs Not Given in Reading, with examples',
      ],
    },
    my: {
      welcome: (l) => `မင်္ဂလာပါ! ${l} အတွက် AI ဆရာ ဖြစ်ပါသည်။ Writing သို့မဟုတ် Speaking အဖြေကို ပို့ပါက band အဆင့်သတ်မှတ်ခြင်းမဟုတ်ဘဲ စံနှုန်းအလိုက် အရည်အသွေး တုံ့ပြန်ချက် ပေးပါမည်။`,
      prompts: [
        'Speaking Part 2 ခေါင်းစဉ်နှင့် ရှင်းလင်းချက်ပါဝင်သော နမူနာအဖြေ',
        'ကျွန်ုပ်၏ Task 2 စာစီကို စစ်ပြီး စံနှုန်းအလိုက် အားသာချက်နှင့် ပြင်ဆင်ရမည့်အချက်များ ရှင်းပြပါ',
        'လိုင်းဂရပ်အတွက် Task 1 overview ရေးနည်း',
        'Reading တွင် False နှင့် Not Given ကွာခြားချက်',
      ],
    },
  },
};
