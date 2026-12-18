import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowRight, BookOpen, Clock3, Headphones, LoaderCircle, Mic2, PenLine, Play, RotateCcw } from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { exerciseApi } from '@/services/exerciseApi';
import { useCourseStore } from '@/stores/courseStore';
import { useTranslation } from '@/stores/languageStore';
import type { ExerciseAttempt, ExerciseDetail, ModuleSummary } from '@/types/exercise';
import { ExerciseRunner } from '@/components/exercise/ExerciseRunner';
import { ExerciseResultView } from '@/components/exercise/ExerciseResultView';
import { localize } from '@/components/exercise/text';

const skillIcons: Record<string, React.ComponentType<{ className?: string }>> = {
  READING: BookOpen,
  LISTENING: Headphones,
  WRITING: PenLine,
  SPEAKING: Mic2,
};

function reviewLabel(module: ModuleSummary) {
  if (module.origin === 'LEGACY') return 'Legacy · unreviewed';
  return module.reviewStatus === 'APPROVED' ? 'Original · approved in content review' : `Original · ${module.reviewStatus.toLowerCase()}`;
}

const ieltsResources = [
  { name: 'Cambridge IELTS — authentic practice material', label: 'Official publisher', url: 'https://www.cambridge.org/us/cambridgeenglish/catalog/cambridge-english-exams-ielts' },
  { name: 'British Council — Academic Writing practice', label: 'Official IELTS partner', url: 'https://takeielts.britishcouncil.org/prepare/ielts-free-practice-mock-tests/academic/writing' },
  { name: 'British Council — Speaking preparation', label: 'Official IELTS partner', url: 'https://takeielts.britishcouncil.org/prepare/speaking' },
  { name: 'IDP — Speaking band descriptors', label: 'Official IELTS partner', url: 'https://ielts.idp.com/prepare/article-understanding-the-ielts-speaking-band-descriptors' },
  { name: 'BBC Learning English', label: 'General English foundation · third party', url: 'https://www.bbc.co.uk/learningenglish/' },
  { name: 'IELTS Liz — Reading question types', label: 'Strategy supplement · not official IELTS', url: 'https://ieltsliz.com/ielts-reading-question-types/' },
];

const IeltsResourceHub = () => <section className="rounded-2xl border border-line bg-surface p-4 dark:bg-[#1B1915]">
  <p className="eyebrow">IELTS source guide</p>
  <h2 className="mt-1 font-display text-2xl">Build skills here. Use authentic mocks too.</h2>
  <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">Kanarau practice does not replace Cambridge authentic papers. Use official sources for format and assessment criteria, BBC for general English input, and third-party strategy sites as supplements. Licensed books and audio are linked, not copied.</p>
  <ul className="mt-4 grid gap-2 md:grid-cols-2">{ieltsResources.map((resource) => <li key={resource.url}><a href={resource.url} target="_blank" rel="noreferrer" className="flex min-h-14 items-center justify-between gap-3 rounded-xl border border-line p-3 hover:border-amber-500"><span><span className="block text-sm font-semibold">{resource.name}</span><span className="mt-0.5 block text-xs text-muted">{resource.label}</span></span><ArrowRight className="h-4 w-4 shrink-0" /></a></li>)}</ul>
</section>;

export const ExerciseCatalogPage: React.FC<{ fixedSkill?: string; embedded?: boolean }> = ({ fixedSkill, embedded = false }) => {
  const { activeTrack, activeLevel } = useCourseStore();
  const { language } = useTranslation();
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'mock' ? 'mock' : 'practice';
  const family = params.get('family') || 'ALL';
  const deck = params.get('deck');
  const [modules, setModules] = useState<ModuleSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    setLoading(true);
    exerciseApi.list({ track: activeTrack, level: activeLevel }).then((items) => {
      if (active) { setModules(items); setError(null); }
    }).catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'Could not load exercises'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [activeTrack, activeLevel]);
  const families = [...new Set(modules.map((module) => module.examFamily))].sort();
  const filtered = modules.filter((module) => (family === 'ALL' || module.examFamily === family) &&
    (!fixedSkill || module.skill === fixedSkill) && (!deck || module.moduleKey === `legacy-course-${deck}`) &&
    (view === 'mock' ? module.kind === 'FULL_MOCK' : module.kind !== 'FULL_MOCK'));
  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value === 'ALL' || (key === 'view' && value === 'practice')) next.delete(key); else next.set(key, value);
    setParams(next);
  };
  return <div className={`mx-auto max-w-5xl space-y-5 px-1 ${embedded ? 'py-0' : 'py-5'}`}>
    {!embedded && <header><p className="eyebrow">{activeTrack} · {activeLevel}</p><h1 className="mt-1 font-display text-4xl">Learn with purpose</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-muted">Short skill practice and complete timed simulations are separate. Scores are raw practice results, never official score or pass predictions.</p></header>}
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line">
      <nav className="flex gap-1" aria-label="Exercise views">{(['practice', 'mock'] as const).map((item) => <button key={item} type="button" onClick={() => update('view', item)} aria-current={view === item ? 'page' : undefined} className={`min-h-11 border-b-2 px-4 text-sm font-semibold ${view === item ? 'border-amber-500 text-ink dark:text-white' : 'border-transparent text-muted'}`}>{item === 'practice' ? 'Skill Practice' : 'Timed Mock'}</button>)}</nav>
      {families.length > 1 && <select aria-label="Exam family" value={family} onChange={(event) => update('family', event.target.value)} className="min-h-11 rounded-lg border border-line bg-surface px-3 text-sm dark:bg-[#1B1915]"><option value="ALL">All families</option>{families.map((item) => <option key={item}>{item}</option>)}</select>}
    </div>
    {!embedded && activeTrack === 'EN' && (family === 'ALL' || family === 'IELTS_ACADEMIC') && <IeltsResourceHub />}
    {loading && <div className="flex min-h-40 items-center justify-center gap-2 text-sm text-muted"><LoaderCircle className="h-5 w-5 animate-spin" />Loading published practice…</div>}
    {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>}
    {!loading && !error && filtered.length === 0 && <div className="rounded-2xl border border-dashed border-line p-8 text-center"><BookOpen className="mx-auto h-7 w-7 text-muted" /><h2 className="mt-3 font-display text-2xl">No published {view === 'mock' ? 'complete mocks' : 'modules'} in this view</h2><p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted">{deck ? 'This legacy deck has not been migrated to a server-scored module yet. The word list remains available, but the old browser-scored quiz is retired.' : 'Drafts and unapproved original content stay invisible. Missing content is not replaced with an empty or misleading simulation.'}</p></div>}
    <div className="grid gap-3 md:grid-cols-2">{filtered.map((module) => {
      const Icon = skillIcons[module.skill] || BookOpen;
      return <Link key={module.id} to={`/exercises/${module.id}`} className="group rounded-2xl border border-line bg-surface p-4 transition-colors hover:border-amber-500 dark:bg-[#1B1915]">
        <div className="flex items-start gap-3"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-warm-50 dark:bg-[#12110E]"><Icon className="h-5 w-5" /></span><div className="min-w-0 flex-1"><div className="flex flex-wrap gap-1.5 text-xs text-muted"><span>{module.examFamily.replace(/_/g, ' ')}</span><span>·</span><span>{module.skill}</span><span>·</span><span>{module.kind.replace(/_/g, ' ')}</span></div><h2 className="mt-1 break-words font-display text-2xl leading-7 [overflow-wrap:anywhere]">{localize(module.title, language)}</h2></div><ArrowRight className="mt-2 h-4 w-4 text-muted transition-transform group-hover:translate-x-1" /></div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs"><span className={module.reviewStatus === 'UNREVIEWED' ? 'text-amber-800 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'}>{reviewLabel(module)}</span>{module.timeLimitSeconds && <span className="inline-flex items-center gap-1 text-muted"><Clock3 className="h-3.5 w-3.5" />{Math.round(module.timeLimitSeconds / 60)} min</span>}</div>
      </Link>;
    })}</div>
  </div>;
};

export const ExerciseDetailPage: React.FC = () => {
  const { moduleId = '' } = useParams();
  const navigate = useNavigate();
  const { language } = useTranslation();
  const [detail, setDetail] = useState<ExerciseDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const idempotencyKey = useRef<string | null>(null);
  useEffect(() => { exerciseApi.get(moduleId).then(setDetail).catch((cause) => setError(cause instanceof Error ? cause.message : 'Exercise unavailable')); }, [moduleId]);
  const start = async (mode: 'PRACTICE' | 'TIMED') => {
    setStarting(true); setError(null);
    idempotencyKey.current ||= crypto.randomUUID();
    try {
      const attempt = await exerciseApi.start(moduleId, mode, idempotencyKey.current);
      navigate(`/attempts/${attempt.id}`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not start attempt'); }
    finally { setStarting(false); }
  };
  if (!detail) return <div className="flex min-h-[50vh] items-center justify-center text-sm text-muted">{error || <><LoaderCircle className="mr-2 h-5 w-5 animate-spin" />Loading…</>}</div>;
  const { module } = detail;
  return <div className="mx-auto max-w-3xl py-6"><Link to="/exercises" className="text-sm font-semibold text-muted hover:text-ink dark:hover:text-white">← Skill practice</Link><article className="mt-4 rounded-2xl border border-line bg-surface p-5 dark:bg-[#1B1915] sm:p-8"><p className="eyebrow">{module.examFamily.replace(/_/g, ' ')} · {module.skill} · {module.levelCode}</p><h1 className="mt-2 break-words font-display text-4xl leading-tight [overflow-wrap:anywhere]">{localize(module.title, language)}</h1><p className="mt-2 text-xs text-muted">{reviewLabel(module)} · revision {module.version}</p>{module.instructions && <p className="mt-5 whitespace-pre-line break-words text-base leading-7 text-warm-800 dark:text-slate-200">{localize(module.instructions, language)}</p>}<dl className="mt-6 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3"><div className="rounded-xl bg-warm-50 p-3 dark:bg-[#12110E]"><dt className="text-xs text-muted">Questions</dt><dd className="mt-1 font-display text-2xl">{detail.content.questions.length}</dd></div><div className="rounded-xl bg-warm-50 p-3 dark:bg-[#12110E]"><dt className="text-xs text-muted">Time limit</dt><dd className="mt-1 font-display text-2xl">{module.timeLimitSeconds ? `${Math.round(module.timeLimitSeconds / 60)} min` : 'Untimed'}</dd></div><div className="rounded-xl bg-warm-50 p-3 dark:bg-[#12110E]"><dt className="text-xs text-muted">Scoring</dt><dd className="mt-1 font-display text-2xl">Raw points</dd></div></dl><div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-950 dark:border-amber-900 dark:bg-amber-950/25 dark:text-amber-100">This is practice, not an official examination. It does not produce an official score, band, readiness estimate, or passing prediction. Writing and speaking are reviewed separately.</div>{error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}<div className="mt-6 flex flex-wrap gap-3"><button type="button" disabled={starting} onClick={() => void start('PRACTICE')} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-ink px-5 text-sm font-semibold text-white disabled:opacity-40 dark:bg-amber-400 dark:text-ink"><Play className="h-4 w-4" />Start untimed practice</button>{module.timeLimitSeconds && <button type="button" disabled={starting} onClick={() => void start('TIMED')} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-ink px-5 text-sm font-semibold disabled:opacity-40 dark:border-amber-400 dark:text-amber-300"><Clock3 className="h-4 w-4" />Start timed {module.kind === 'FULL_MOCK' ? 'mock' : 'section'}</button>}</div>{starting && <p className="mt-3 text-center text-xs text-muted">Starting or resuming the idempotent attempt…</p>}</article></div>;
};

export const AttemptPage: React.FC = () => {
  const { attemptId = '' } = useParams();
  return <ExerciseRunner attemptId={attemptId} />;
};

export const AttemptResultPage: React.FC = () => {
  const { attemptId = '' } = useParams();
  const [attempt, setAttempt] = useState<ExerciseAttempt | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { exerciseApi.attempt(attemptId).then(setAttempt).catch((cause) => setError(cause instanceof Error ? cause.message : 'Result unavailable')); }, [attemptId]);
  if (error) return <div role="alert" className="mx-auto mt-8 max-w-xl rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"><AlertCircle className="mr-2 inline h-4 w-4" />{error}</div>;
  if (!attempt) return <div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-muted"><RotateCcw className="h-5 w-5 animate-spin" />Loading result…</div>;
  return <ExerciseResultView attempt={attempt} />;
};
