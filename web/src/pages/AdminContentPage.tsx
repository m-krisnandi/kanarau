import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Database,
  FileJson,
  History,
  LoaderCircle,
  LockKeyhole,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  Upload,
  UserCog,
  XCircle,
} from 'lucide-react';
import { adminApi } from '@/services/api';
import { adminContentApi } from '@/services/exerciseApi';
import { useAuthStore } from '@/stores/authStore';
import { useTranslation } from '@/stores/languageStore';
import type { AdminUserStats } from '@/types';
import type {
  AdminRevision,
  AdminRevisionSummary,
  CreateModulePayload,
  LegacyMigrationPreview,
  LegacyMigrationResult,
  LocalizedText,
  ReviewerScope,
  RevisionContentPayload,
} from '@/types/exercise';

type WorkspaceView = 'revisions' | 'import' | 'reviewers' | 'migration';

const EMPTY_CONTENT: RevisionContentPayload = {
  title: { id: '', en: '', my: '' },
  instructions: { id: '', en: '', my: '' },
  origin: 'ORIGINAL',
  originalityDeclaration: '',
  provenance: {
    authorship: '',
    formatReferences: [],
    contentSources: [],
    publicationRights: 'PENDING',
  },
  stimuli: [],
  questions: [],
  childRevisionIds: [],
};

const CHECKLIST_LABELS: Record<string, string> = {
  originality: 'Materi original dan sumber/lisensi telah diperiksa',
  languageQuality: 'Bahasa target dan terjemahan telah diperiksa',
  answerKey: 'Kunci jawaban, distraktor, dan pembahasan telah diperiksa',
  prohibitedClaims: 'Tidak ada janji lulus, prediksi skor resmi, atau klaim menyesatkan',
  rubric: 'Rubrik writing/speaking sesuai dan dapat digunakan',
  audio: 'Audio final, transkrip, timing cues, dan hak penggunaan telah diperiksa',
};

export function revisionToContent(revision: AdminRevision): RevisionContentPayload {
  return {
    title: revision.title,
    instructions: revision.instructions,
    timeLimitSeconds: revision.timeLimitSeconds,
    origin: revision.origin,
    originalityDeclaration: revision.originalityDeclaration,
    provenance: revision.provenance,
    stimuli: revision.stimuli.map((stimulus) => ({
      clientKey: `stimulus-${stimulus.id}`,
      type: stimulus.type,
      body: stimulus.body,
      supportingText: stimulus.supportingText,
      assets: stimulus.assets.map((asset, index) => ({
        assetId: asset.id,
        role: asset.role,
        position: index + 1,
      })),
    })),
    questions: revision.questions.map((question) => ({
      stimulusKey: question.stimulusId ? `stimulus-${question.stimulusId}` : undefined,
      position: question.position,
      interactionType: question.interactionType,
      prompt: question.prompt,
      answerKey: question.answerKey,
      rubric: question.rubric,
      explanation: question.explanation,
      points: question.points,
      sourceCourseItemId: question.sourceCourseItemId,
      options: question.options.map((option, index) => ({
        key: option.key,
        text: option.text,
        position: index + 1,
        mediaAssetId: option.mediaAssetId,
      })),
    })),
    childRevisionIds: revision.childRevisionIds,
  };
}

function textOf(value: LocalizedText | undefined, language: string): string {
  if (!value) return 'Tanpa judul';
  if (typeof value === 'string') return value;
  const localized = value[language] ?? value.en ?? value.id ?? value.my ?? value.target;
  return typeof localized === 'string' && localized.trim() ? localized : 'Tanpa judul';
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Terjadi kesalahan yang tidak diketahui.';
}

function formatDate(value?: string): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
}

function Badge({ children, tone = 'neutral' }: { children: React.ReactNode; tone?: 'neutral' | 'green' | 'amber' | 'red' | 'blue' }) {
  const tones = {
    neutral: 'bg-stone-100 text-stone-700 border-stone-200 dark:bg-stone-900 dark:text-stone-300 dark:border-stone-700',
    green: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
    amber: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
    red: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800',
    blue: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800',
  };
  return <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${tones[tone]}`}>{children}</span>;
}

export const AdminContentPage: React.FC = () => {
  const navigate = useNavigate();
  const { language } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const isAdmin = user?.role?.toUpperCase() === 'ADMIN';
  const [view, setView] = useState<WorkspaceView>('revisions');
  const [revisions, setRevisions] = useState<AdminRevisionSummary[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<AdminRevision | null>(null);
  const [contentText, setContentText] = useState('');
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [trackFilter, setTrackFilter] = useState('ALL');
  const [reviewFilter, setReviewFilter] = useState('ALL');
  const [comments, setComments] = useState('');
  const [checklist, setChecklist] = useState<Record<string, boolean>>({});
  const selectionRef = useRef<number | null>(null);
  const selectedRevisionRef = useRef<number | null>(null);

  const [importMeta, setImportMeta] = useState({
    moduleKey: '', trackCode: 'JA', examFamily: 'JLPT', levelCode: 'N5',
    skill: 'VOCABULARY', sectionCode: '', kind: 'PRACTICE' as CreateModulePayload['kind'],
  });
  const [importContent, setImportContent] = useState(JSON.stringify(EMPTY_CONTENT, null, 2));

  const [users, setUsers] = useState<AdminUserStats[]>([]);
  const [scopes, setScopes] = useState<ReviewerScope[]>([]);
  const [scopeUserId, setScopeUserId] = useState('');
  const [scopeTrack, setScopeTrack] = useState('JA');
  const [scopesLoading, setScopesLoading] = useState(false);

  const [migrationPreview, setMigrationPreview] = useState<LegacyMigrationPreview | null>(null);
  const [migrationResult, setMigrationResult] = useState<LegacyMigrationResult | null>(null);
  const [migrationConfirmation, setMigrationConfirmation] = useState('');

  const applyRevision = useCallback((revision: AdminRevision) => {
    selectedRevisionRef.current = revision.id;
    setSelectedId(revision.id);
    setDetail(revision);
    setContentText(JSON.stringify(revisionToContent(revision), null, 2));
    setComments('');
    setChecklist({});
    setRevisions((current) => {
      const exists = current.some((item) => item.id === revision.id);
      const summary: AdminRevisionSummary = { ...revision, updatedAt: new Date().toISOString() };
      return exists
        ? current.map((item) => item.id === revision.id ? summary : item)
        : [summary, ...current];
    });
  }, []);

  const loadRevisions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await adminContentApi.list();
      setRevisions(items);
      if (selectedRevisionRef.current && !items.some((item) => item.id === selectedRevisionRef.current)) {
        selectedRevisionRef.current = null;
        setSelectedId(null);
        setDetail(null);
      }
    } catch (loadError) {
      setError(errorText(loadError));
    } finally {
      setLoading(false);
    }
  }, []);

  const openRevision = useCallback(async (revisionId: number) => {
    selectionRef.current = revisionId;
    selectedRevisionRef.current = revisionId;
    setSelectedId(revisionId);
    setDetailLoading(true);
    setError(null);
    setNotice(null);
    try {
      const revision = await adminContentApi.get(revisionId);
      if (selectionRef.current === revisionId) applyRevision(revision);
    } catch (loadError) {
      if (selectionRef.current === revisionId) setError(errorText(loadError));
    } finally {
      if (selectionRef.current === revisionId) setDetailLoading(false);
    }
  }, [applyRevision]);

  useEffect(() => { void loadRevisions(); }, [loadRevisions]);

  const loadReviewerData = useCallback(async () => {
    if (!isAdmin) return;
    setScopesLoading(true);
    setError(null);
    try {
      const [userResponse, scopeItems] = await Promise.all([adminApi.getUsers(), adminContentApi.listScopes()]);
      setUsers(userResponse.data);
      setScopes(scopeItems);
    } catch (loadError) {
      setError(errorText(loadError));
    } finally {
      setScopesLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (view === 'reviewers') void loadReviewerData();
  }, [view, loadReviewerData]);

  useEffect(() => {
    if (!isAdmin || view !== 'migration') return;
    setError(null);
    adminContentApi.previewLegacyMigration()
      .then(setMigrationPreview)
      .catch((loadError) => setError(errorText(loadError)));
  }, [isAdmin, view]);

  const filteredRevisions = useMemo(() => {
    const query = search.trim().toLowerCase();
    return revisions.filter((revision) => {
      const matchesTrack = trackFilter === 'ALL' || revision.trackCode === trackFilter;
      const matchesReview = reviewFilter === 'ALL' || revision.reviewStatus === reviewFilter;
      const matchesSearch = !query || revision.moduleKey.toLowerCase().includes(query)
        || textOf(revision.title, language).toLowerCase().includes(query)
        || revision.examFamily.toLowerCase().includes(query);
      return matchesTrack && matchesReview && matchesSearch;
    });
  }, [revisions, trackFilter, reviewFilter, search, language]);

  const mutateRevision = async (label: string, operation: () => Promise<AdminRevision>, success: string) => {
    setBusy(label);
    setError(null);
    setNotice(null);
    try {
      const revision = await operation();
      applyRevision(revision);
      setNotice(success);
      return revision;
    } catch (actionError) {
      setError(errorText(actionError));
      return null;
    } finally {
      setBusy(null);
    }
  };

  const parseContent = (value: string): RevisionContentPayload => {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Isi JSON harus berupa object.');
    }
    return parsed as RevisionContentPayload;
  };

  const saveDraft = async () => {
    if (!detail) return;
    let payload: RevisionContentPayload;
    try {
      payload = parseContent(contentText);
    } catch (parseError) {
      setError(`JSON tidak valid: ${errorText(parseError)}`);
      return;
    }
    await mutateRevision('save', () => adminContentApi.update(detail.id, payload), 'Draft tersimpan dan divalidasi server.');
  };

  const requiredChecklist = useMemo(() => {
    if (!detail) return [];
    const required = ['originality', 'languageQuality', 'answerKey', 'prohibitedClaims'];
    if (['WRITING', 'SPEAKING'].includes(detail.skill)) required.push('rubric');
    if (detail.skill === 'LISTENING') required.push('audio');
    return required;
  }, [detail]);

  const submitDecision = async (decision: 'APPROVE' | 'REQUEST_CHANGES') => {
    if (!detail) return;
    if (decision === 'APPROVE' && requiredChecklist.some((key) => !checklist[key])) {
      setError('Lengkapi seluruh checklist sebelum menyetujui revisi.');
      return;
    }
    if (decision === 'REQUEST_CHANGES' && !comments.trim()) {
      setError('Catatan perubahan wajib diisi.');
      return;
    }
    await mutateRevision(
      decision,
      () => adminContentApi.review(detail.id, { decision, comments: comments.trim() || undefined, checklist }),
      decision === 'APPROVE' ? 'Revisi disetujui. Publikasi tetap memerlukan admin.' : 'Permintaan perubahan dikirim ke penulis.',
    );
  };

  const publish = async () => {
    if (!detail) return;
    const approvedCopy = detail.origin === 'ORIGINAL' ? ` Approver tercatat: user #${detail.approverId ?? '—'}.` : ' Materi akan tetap dilabeli LEGACY/UNREVIEWED.';
    if (!window.confirm(`Publikasikan ${detail.moduleKey} versi ${detail.version}?${approvedCopy}`)) return;
    await mutateRevision('publish', () => adminContentApi.publish(detail.id), 'Revisi dipublikasikan.');
  };

  const unpublish = async () => {
    if (!detail || !window.confirm(`Tarik ${detail.moduleKey} versi ${detail.version} dari katalog publik?`)) return;
    setBusy('unpublish');
    setError(null);
    setNotice(null);
    try {
      await adminContentApi.unpublish(detail.id);
      await loadRevisions();
      await openRevision(detail.id);
      setNotice('Revisi ditarik dari katalog publik.');
    } catch (actionError) {
      setError(errorText(actionError));
    } finally {
      setBusy(null);
    }
  };

  const importModule = async (event: React.FormEvent) => {
    event.preventDefault();
    let content: RevisionContentPayload;
    try {
      content = parseContent(importContent);
    } catch (parseError) {
      setError(`JSON tidak valid: ${errorText(parseError)}`);
      return;
    }
    const payload: CreateModulePayload = {
      formatVersion: 'kanarau.exercise.v1',
      ...importMeta,
      sectionCode: importMeta.sectionCode.trim() || undefined,
      content,
    };
    const revision = await mutateRevision(
      'import',
      () => adminContentApi.importModule(payload),
      'Modul diimpor sebagai draft; tidak dipublikasikan otomatis.',
    );
    if (revision) setView('revisions');
  };

  const grantScope = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!scopeUserId) return;
    const selectedUser = users.find((item) => item.id === Number(scopeUserId));
    if (!window.confirm(`Berikan scope ${scopeTrack} kepada ${selectedUser?.displayName ?? `user #${scopeUserId}`}? Akun non-admin akan memperoleh role REVIEWER.`)) return;
    setBusy('grant-scope');
    setError(null);
    try {
      await adminContentApi.grantScope(Number(scopeUserId), scopeTrack);
      await loadReviewerData();
      setNotice(`Scope ${scopeTrack} diberikan.`);
    } catch (actionError) {
      setError(errorText(actionError));
    } finally {
      setBusy(null);
    }
  };

  const revokeScope = async (scope: ReviewerScope) => {
    if (!window.confirm(`Cabut scope ${scope.trackCode} dari user #${scope.userId}? Persetujuan lama tidak dapat dipublikasikan jika scope sudah tidak aktif.`)) return;
    setBusy(`revoke-${scope.id}`);
    setError(null);
    try {
      await adminContentApi.revokeScope(scope.userId, scope.trackCode);
      setScopes((current) => current.filter((item) => item.id !== scope.id));
      setNotice('Scope reviewer dicabut. Role akun tidak diubah otomatis.');
    } catch (actionError) {
      setError(errorText(actionError));
    } finally {
      setBusy(null);
    }
  };

  const runMigration = async () => {
    if (migrationConfirmation !== 'MIGRASI LEGACY') return;
    if (!window.confirm('Migrasi akan membuat revisi legacy dan mempublikasikannya dengan label UNREVIEWED. Lanjutkan?')) return;
    setBusy('migration');
    setError(null);
    setNotice(null);
    try {
      const result = await adminContentApi.migrateLegacyCourse();
      setMigrationResult(result);
      setMigrationConfirmation('');
      await loadRevisions();
      setNotice(`${result.modules} modul legacy selesai diproses. Tidak ada materi yang berubah menjadi expert-reviewed.`);
    } catch (actionError) {
      setError(errorText(actionError));
    } finally {
      setBusy(null);
    }
  };

  const isSelfOriginal = detail?.origin === 'ORIGINAL' && String(detail.authorId) === String(user?.id);
  const canEdit = Boolean(detail && detail.publicationStatus === 'DRAFT'
    && ['UNREVIEWED', 'CHANGES_REQUESTED'].includes(detail.reviewStatus)
    && (isAdmin || String(detail.authorId) === String(user?.id)));
  const canReview = Boolean(detail && detail.reviewStatus === 'IN_REVIEW' && !isSelfOriginal);
  const canApprove = canReview && (!isAdmin || detail?.origin === 'LEGACY');
  const canPublish = Boolean(isAdmin && detail?.publicationStatus === 'DRAFT'
    && (detail.origin === 'LEGACY' || detail.reviewStatus === 'APPROVED'));

  const switchView = (next: WorkspaceView) => {
    setView(next);
    setError(null);
    setNotice(null);
  };

  return (
    <div className="mx-auto max-w-[1500px] px-1 pb-10 pt-2 sm:px-3">
      <header className="mb-4 flex flex-col gap-3 border-b border-line pb-4 dark:border-[#2D2A23] sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => navigate(isAdmin ? '/admin' : '/')}
            className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-muted hover:text-ink dark:border-[#2D2A23] dark:bg-[#1B1915] dark:text-[#A8A091]"
            aria-label={isAdmin ? 'Kembali ke dashboard admin' : 'Kembali ke beranda'}
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
              <h1 className="font-display text-2xl font-semibold text-ink dark:text-[#F1ECE2]">Ruang Kurikulum</h1>
            </div>
            <p className="mt-1 text-sm text-muted dark:text-[#A8A091]">Authoring, empat-mata, dan publikasi materi latihan.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => view === 'revisions' ? void loadRevisions() : switchView('revisions')}
          className="inline-flex h-10 items-center justify-center gap-2 self-start rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink dark:border-[#2D2A23] dark:bg-[#1B1915] dark:text-[#F1ECE2] sm:self-auto"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          {view === 'revisions' ? 'Muat ulang' : 'Daftar revisi'}
        </button>
      </header>

      <div className="mb-4 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-300" />
        <p><strong>ORIGINAL tidak otomatis berarti terverifikasi.</strong> Persetujuan memerlukan reviewer track yang berbeda dari penulis. Skor latihan tetap raw points, bukan prediksi kelulusan atau skor resmi.</p>
      </div>

      <nav className="mb-4 flex gap-2 overflow-x-auto pb-1" aria-label="Workspace kurikulum">
        {([
          ['revisions', 'Revisi', ClipboardCheck],
          ['import', 'Impor JSON', FileJson],
          ...(isAdmin ? [['reviewers', 'Reviewer', UserCog], ['migration', 'Migrasi legacy', Database]] : []),
        ] as Array<[WorkspaceView, string, React.ComponentType<{ className?: string }>]>).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            aria-pressed={view === id}
            onClick={() => switchView(id)}
            className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border px-3 text-sm font-semibold ${view === id ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-line bg-surface text-muted hover:text-ink dark:border-[#2D2A23] dark:bg-[#1B1915] dark:text-[#A8A091] dark:hover:text-[#F1ECE2]'}`}
          >
            <Icon className="h-4 w-4" />{label}
          </button>
        ))}
      </nav>

      {(error || notice) && (
        <div aria-live="polite" className={`mb-4 flex items-start gap-3 rounded-xl border p-3 text-sm ${error ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200' : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'}`}>
          {error ? <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}
          <span>{error ?? notice}</span>
        </div>
      )}

      {view === 'revisions' && (
        <div className="grid min-h-[680px] grid-cols-1 gap-4 lg:grid-cols-[330px_minmax(0,1fr)]">
          <aside className="overflow-hidden rounded-2xl border border-line bg-surface dark:border-[#2D2A23] dark:bg-[#1B1915] lg:max-h-[calc(100vh-4rem)] lg:sticky lg:top-4">
            <div className="space-y-3 border-b border-line p-3 dark:border-[#2D2A23]">
              <label className="block text-xs font-semibold text-muted dark:text-[#A8A091]">
                Cari modul
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Judul, module key, atau ujian" className="mt-1 h-10 w-full rounded-xl border border-line bg-white px-3 text-sm font-normal text-ink outline-none focus:border-indigo-500 dark:border-[#3A352D] dark:bg-[#12110E] dark:text-[#F1ECE2]" />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs font-semibold text-muted dark:text-[#A8A091]">Track
                  <select value={trackFilter} onChange={(event) => setTrackFilter(event.target.value)} className="mt-1 h-10 w-full rounded-xl border border-line bg-white px-2 text-sm font-normal text-ink dark:border-[#3A352D] dark:bg-[#12110E] dark:text-[#F1ECE2]">
                    <option value="ALL">Semua</option><option value="JA">JA</option><option value="EN">EN</option><option value="ID">ID</option><option value="MY">MY</option>
                  </select>
                </label>
                <label className="text-xs font-semibold text-muted dark:text-[#A8A091]">Review
                  <select value={reviewFilter} onChange={(event) => setReviewFilter(event.target.value)} className="mt-1 h-10 w-full rounded-xl border border-line bg-white px-2 text-sm font-normal text-ink dark:border-[#3A352D] dark:bg-[#12110E] dark:text-[#F1ECE2]">
                    <option value="ALL">Semua</option><option value="UNREVIEWED">Unreviewed</option><option value="IN_REVIEW">In review</option><option value="CHANGES_REQUESTED">Perlu perubahan</option><option value="APPROVED">Approved</option>
                  </select>
                </label>
              </div>
            </div>
            <div className="max-h-[520px] overflow-y-auto p-2 lg:max-h-[calc(100vh-230px)]">
              {loading ? <div className="flex justify-center py-12"><LoaderCircle className="h-6 w-6 animate-spin text-indigo-600" /></div>
                : filteredRevisions.length === 0 ? <p className="p-6 text-center text-sm text-muted dark:text-[#A8A091]">Tidak ada revisi yang cocok.</p>
                  : filteredRevisions.map((revision) => (
                    <button key={revision.id} type="button" onClick={() => void openRevision(revision.id)} className={`mb-2 w-full rounded-xl border p-3 text-left transition-colors ${selectedId === revision.id ? 'border-indigo-400 bg-indigo-50 dark:border-indigo-700 dark:bg-indigo-950/30' : 'border-transparent hover:border-line hover:bg-stone-50 dark:hover:border-[#3A352D] dark:hover:bg-[#12110E]'}`}>
                      <span className="flex items-start justify-between gap-2">
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold text-ink dark:text-[#F1ECE2]">{textOf(revision.title, language)}</span>
                          <span className="mt-0.5 block truncate font-mono text-xs text-muted dark:text-[#A8A091]">{revision.moduleKey} · v{revision.version}</span>
                        </span>
                        <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-stone-400" />
                      </span>
                      <span className="mt-2 flex flex-wrap gap-1.5">
                        <Badge tone="blue">{revision.trackCode} · {revision.levelCode}</Badge>
                        <Badge tone={revision.publicationStatus === 'PUBLISHED' ? 'green' : 'neutral'}>{revision.publicationStatus}</Badge>
                        <Badge tone={revision.reviewStatus === 'APPROVED' ? 'green' : revision.reviewStatus === 'CHANGES_REQUESTED' ? 'red' : revision.reviewStatus === 'IN_REVIEW' ? 'amber' : 'neutral'}>{revision.reviewStatus}</Badge>
                      </span>
                    </button>
                  ))}
            </div>
          </aside>

          <section className="min-w-0 rounded-2xl border border-line bg-surface dark:border-[#2D2A23] dark:bg-[#1B1915]">
            {detailLoading ? <div className="flex min-h-[500px] items-center justify-center"><LoaderCircle className="h-7 w-7 animate-spin text-indigo-600" /></div>
              : !detail ? <div className="flex min-h-[500px] flex-col items-center justify-center p-8 text-center"><ClipboardCheck className="mb-3 h-10 w-10 text-stone-300 dark:text-stone-600" /><h2 className="font-display text-xl font-semibold text-ink dark:text-[#F1ECE2]">Pilih revisi untuk diperiksa</h2><p className="mt-2 max-w-md text-sm text-muted dark:text-[#A8A091]">Detail, kunci jawaban, checklist, dan riwayat hanya tersedia bagi staf dengan akses track.</p></div>
                : (
                  <div>
                    <div className="border-b border-line p-4 dark:border-[#2D2A23] sm:p-5">
                      <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
                        <div className="min-w-0">
                          <div className="mb-2 flex flex-wrap gap-1.5"><Badge tone="blue">{detail.trackCode} · {detail.examFamily}</Badge><Badge>{detail.origin}</Badge><Badge tone={detail.publicationStatus === 'PUBLISHED' ? 'green' : 'neutral'}>{detail.publicationStatus}</Badge><Badge tone={detail.reviewStatus === 'APPROVED' ? 'green' : detail.reviewStatus === 'CHANGES_REQUESTED' ? 'red' : 'amber'}>{detail.reviewStatus}</Badge></div>
                          <h2 className="break-words font-display text-2xl font-semibold text-ink dark:text-[#F1ECE2]">{textOf(detail.title, language)}</h2>
                          <p className="mt-1 break-all font-mono text-xs text-muted dark:text-[#A8A091]">{detail.moduleKey} · revision #{detail.id} · v{detail.version}</p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {canPublish && <button type="button" disabled={busy !== null} onClick={() => void publish()} className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-700 px-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"><Upload className="h-4 w-4" />Publikasikan</button>}
                          {isAdmin && detail.publicationStatus === 'PUBLISHED' && <button type="button" disabled={busy !== null} onClick={() => void unpublish()} className="inline-flex h-10 items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 text-sm font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"><Archive className="h-4 w-4" />Tarik publikasi</button>}
                        </div>
                      </div>
                      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                        <div><dt className="text-xs text-muted dark:text-[#A8A091]">Level / skill</dt><dd className="mt-1 font-semibold text-ink dark:text-[#F1ECE2]">{detail.levelCode} · {detail.skill}</dd></div>
                        <div><dt className="text-xs text-muted dark:text-[#A8A091]">Jenis</dt><dd className="mt-1 font-semibold text-ink dark:text-[#F1ECE2]">{detail.kind}</dd></div>
                        <div><dt className="text-xs text-muted dark:text-[#A8A091]">Penulis</dt><dd className="mt-1 font-semibold text-ink dark:text-[#F1ECE2]">User #{detail.authorId}</dd></div>
                        <div><dt className="text-xs text-muted dark:text-[#A8A091]">Approver</dt><dd className="mt-1 font-semibold text-ink dark:text-[#F1ECE2]">{detail.approverId ? `User #${detail.approverId}` : 'Belum ada'}</dd></div>
                      </dl>
                    </div>

                    {canReview && (
                      <div className="border-b border-line bg-amber-50/60 p-4 dark:border-[#2D2A23] dark:bg-amber-950/10 sm:p-5">
                        <h3 className="flex items-center gap-2 text-base font-semibold text-ink dark:text-[#F1ECE2]"><ClipboardCheck className="h-5 w-5 text-amber-700 dark:text-amber-300" />Checklist reviewer</h3>
                        {isAdmin && detail.origin === 'ORIGINAL' && <p className="mt-2 text-sm text-amber-900 dark:text-amber-100">Admin dapat meminta perubahan, tetapi approval ORIGINAL harus diberikan oleh akun REVIEWER dengan scope track aktif.</p>}
                        <div className="mt-3 grid gap-2 md:grid-cols-2">
                          {requiredChecklist.map((key) => (
                            <label key={key} className="flex cursor-pointer items-start gap-2 rounded-xl border border-amber-200/70 bg-surface p-3 text-sm text-ink dark:border-amber-900/50 dark:bg-[#1B1915] dark:text-[#F1ECE2]">
                              <input type="checkbox" checked={Boolean(checklist[key])} disabled={!canApprove} onChange={(event) => setChecklist((current) => ({ ...current, [key]: event.target.checked }))} className="mt-1 h-4 w-4 accent-indigo-600" />
                              <span>{CHECKLIST_LABELS[key] ?? key}</span>
                            </label>
                          ))}
                        </div>
                        <label className="mt-3 block text-sm font-semibold text-ink dark:text-[#F1ECE2]">Catatan review
                          <textarea value={comments} onChange={(event) => setComments(event.target.value)} rows={3} placeholder="Tuliskan bukti pemeriksaan atau perubahan spesifik yang diperlukan" className="mt-1 w-full rounded-xl border border-amber-200 bg-surface p-3 text-sm font-normal text-ink outline-none focus:border-indigo-500 dark:border-amber-900/60 dark:bg-[#12110E] dark:text-[#F1ECE2]" />
                        </label>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {canApprove && <button type="button" disabled={busy !== null} onClick={() => void submitDecision('APPROVE')} className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white disabled:opacity-50"><Check className="h-4 w-4" />Setujui</button>}
                          <button type="button" disabled={busy !== null} onClick={() => void submitDecision('REQUEST_CHANGES')} className="inline-flex h-10 items-center gap-2 rounded-xl border border-rose-200 bg-surface px-4 text-sm font-semibold text-rose-700 dark:border-rose-900 dark:bg-[#1B1915] dark:text-rose-300 disabled:opacity-50"><XCircle className="h-4 w-4" />Minta perubahan</button>
                        </div>
                      </div>
                    )}

                    {isSelfOriginal && detail.reviewStatus === 'IN_REVIEW' && <div className="border-b border-line p-4 text-sm text-muted dark:border-[#2D2A23] dark:text-[#A8A091]"><LockKeyhole className="mr-2 inline h-4 w-4" />Penulis tidak dapat mereview revisi originalnya sendiri. Menunggu reviewer track lain.</div>}

                    <div className="p-4 sm:p-5">
                      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div><h3 className="text-base font-semibold text-ink dark:text-[#F1ECE2]">Payload materi</h3><p className="text-xs text-muted dark:text-[#A8A091]">{canEdit ? 'JSON divalidasi kembali oleh server saat disimpan.' : 'Read-only: status publikasi/review atau kepemilikan draft mengunci editor.'}</p></div>
                        <div className="flex flex-wrap gap-2">
                          {canEdit && <button type="button" disabled={busy !== null} onClick={() => void saveDraft()} className="inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink dark:border-[#3A352D] dark:bg-[#12110E] dark:text-[#F1ECE2] disabled:opacity-50"><Save className="h-4 w-4" />{busy === 'save' ? 'Menyimpan…' : 'Simpan draft'}</button>}
                          {canEdit && <button type="button" disabled={busy !== null} onClick={() => void mutateRevision('submit', () => adminContentApi.submitReview(detail.id), 'Revisi masuk antrean review dan editor dikunci.')} className="inline-flex h-10 items-center gap-2 rounded-xl bg-indigo-600 px-3 text-sm font-semibold text-white disabled:opacity-50"><Send className="h-4 w-4" />Kirim untuk review</button>}
                        </div>
                      </div>
                      <textarea aria-label="JSON payload materi" spellCheck={false} readOnly={!canEdit} value={contentText} onChange={(event) => setContentText(event.target.value)} className="min-h-[520px] w-full resize-y rounded-xl border border-line bg-[#FAF8F3] p-4 font-mono text-xs leading-6 text-ink outline-none focus:border-indigo-500 read-only:bg-stone-100 read-only:text-stone-600 dark:border-[#3A352D] dark:bg-[#12110E] dark:text-[#E8E1D5] dark:read-only:bg-[#191713] dark:read-only:text-[#A8A091]" />
                    </div>

                    <div className="border-t border-line p-4 dark:border-[#2D2A23] sm:p-5">
                      <h3 className="flex items-center gap-2 text-base font-semibold text-ink dark:text-[#F1ECE2]"><History className="h-5 w-5" />Riwayat review</h3>
                      {detail.reviewEvents.length === 0 ? <p className="mt-3 text-sm text-muted dark:text-[#A8A091]">Belum ada aktivitas review.</p> : (
                        <ol className="mt-4 space-y-4 border-l border-line pl-4 dark:border-[#3A352D]">
                          {[...detail.reviewEvents].reverse().map((event) => (
                            <li key={event.id} className="relative"><span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full bg-indigo-500 ring-4 ring-surface dark:ring-[#1B1915]" /><div className="flex flex-wrap items-center gap-2"><Badge tone={event.action === 'APPROVE' || event.action === 'PUBLISHED' ? 'green' : event.action === 'REQUEST_CHANGES' ? 'red' : 'blue'}>{event.action}</Badge><span className="text-xs text-muted dark:text-[#A8A091]">User #{event.actorId} · {formatDate(event.createdAt)}</span></div>{event.comments && <p className="mt-2 whitespace-pre-wrap text-sm text-ink dark:text-[#E8E1D5]">{event.comments}</p>}{event.checklist && <details className="mt-2 text-xs text-muted dark:text-[#A8A091]"><summary className="cursor-pointer font-semibold">Checklist tercatat</summary><pre className="mt-2 overflow-x-auto rounded-lg bg-stone-100 p-2 dark:bg-[#12110E]">{JSON.stringify(event.checklist, null, 2)}</pre></details>}</li>
                          ))}
                        </ol>
                      )}
                    </div>
                  </div>
                )}
          </section>
        </div>
      )}

      {view === 'import' && (
        <form onSubmit={importModule} className="grid gap-4 xl:grid-cols-[340px_minmax(0,1fr)]">
          <section className="space-y-4 rounded-2xl border border-line bg-surface p-5 dark:border-[#2D2A23] dark:bg-[#1B1915]">
            <h2 className="font-display text-xl font-semibold text-ink dark:text-[#F1ECE2]">Metadata modul</h2>
            <p className="text-sm text-muted dark:text-[#A8A091]">Module key yang sama membuat versi baru hanya jika payload berubah. Metadata berbeda wajib memakai key baru.</p>
            {([
              ['Module key', 'moduleKey', 'contoh: ielts-a-reading-001'],
              ['Exam family', 'examFamily', 'JLPT / IELTS_ACADEMIC / TOEIC_LR / BIPA / UKBI / MLT_MB'],
              ['Level', 'levelCode', 'contoh: N5 atau IELTS-2'],
              ['Section code', 'sectionCode', 'Opsional kecuali section full mock'],
            ] as const).map(([label, key, placeholder]) => (
              <label key={key} className="block text-sm font-semibold text-ink dark:text-[#F1ECE2]">{label}<input required={key !== 'sectionCode'} value={importMeta[key]} onChange={(event) => setImportMeta((current) => ({ ...current, [key]: event.target.value }))} placeholder={placeholder} className="mt-1 h-11 w-full rounded-xl border border-line bg-white px-3 text-sm font-normal text-ink outline-none focus:border-indigo-500 dark:border-[#3A352D] dark:bg-[#12110E] dark:text-[#F1ECE2]" /></label>
            ))}
            <div className="grid grid-cols-2 gap-3">
              <label className="text-sm font-semibold text-ink dark:text-[#F1ECE2]">Track<select value={importMeta.trackCode} onChange={(event) => setImportMeta((current) => ({ ...current, trackCode: event.target.value }))} className="mt-1 h-11 w-full rounded-xl border border-line bg-white px-3 text-sm font-normal dark:border-[#3A352D] dark:bg-[#12110E] dark:text-[#F1ECE2]"><option>JA</option><option>EN</option><option>ID</option><option>MY</option></select></label>
              <label className="text-sm font-semibold text-ink dark:text-[#F1ECE2]">Jenis<select value={importMeta.kind} onChange={(event) => setImportMeta((current) => ({ ...current, kind: event.target.value as CreateModulePayload['kind'] }))} className="mt-1 h-11 w-full rounded-xl border border-line bg-white px-3 text-sm font-normal dark:border-[#3A352D] dark:bg-[#12110E] dark:text-[#F1ECE2]"><option>PRACTICE</option><option>SECTION</option><option>FULL_MOCK</option></select></label>
            </div>
            <label className="block text-sm font-semibold text-ink dark:text-[#F1ECE2]">Skill<select value={importMeta.skill} onChange={(event) => setImportMeta((current) => ({ ...current, skill: event.target.value }))} className="mt-1 h-11 w-full rounded-xl border border-line bg-white px-3 text-sm font-normal dark:border-[#3A352D] dark:bg-[#12110E] dark:text-[#F1ECE2]"><option>VOCABULARY</option><option>GRAMMAR</option><option>READING</option><option>LISTENING</option><option>WRITING</option><option>SPEAKING</option></select></label>
          </section>
          <section className="rounded-2xl border border-line bg-surface p-5 dark:border-[#2D2A23] dark:bg-[#1B1915]">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between"><div><h2 className="font-display text-xl font-semibold text-ink dark:text-[#F1ECE2]">Konten JSON</h2><p className="mt-1 text-sm text-muted dark:text-[#A8A091]">Import selalu menghasilkan DRAFT. Isi deklarasi orisinalitas dengan sumber dan proses authoring yang sebenarnya.</p></div><button type="button" onClick={() => setImportContent(JSON.stringify(EMPTY_CONTENT, null, 2))} className="text-sm font-semibold text-indigo-700 dark:text-indigo-300">Reset kerangka</button></div>
            <textarea aria-label="JSON konten modul baru" spellCheck={false} value={importContent} onChange={(event) => setImportContent(event.target.value)} className="mt-4 min-h-[560px] w-full resize-y rounded-xl border border-line bg-[#FAF8F3] p-4 font-mono text-xs leading-6 text-ink outline-none focus:border-indigo-500 dark:border-[#3A352D] dark:bg-[#12110E] dark:text-[#E8E1D5]" />
            <button type="submit" disabled={busy !== null || !importMeta.moduleKey.trim()} className="mt-3 inline-flex h-11 items-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white disabled:opacity-50"><Upload className="h-4 w-4" />{busy === 'import' ? 'Mengimpor…' : 'Impor sebagai draft'}</button>
          </section>
        </form>
      )}

      {view === 'reviewers' && isAdmin && (
        <div className="grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
          <form onSubmit={grantScope} className="h-fit space-y-4 rounded-2xl border border-line bg-surface p-5 dark:border-[#2D2A23] dark:bg-[#1B1915]">
            <h2 className="flex items-center gap-2 font-display text-xl font-semibold text-ink dark:text-[#F1ECE2]"><UserCog className="h-5 w-5" />Tugaskan reviewer</h2>
            <p className="text-sm text-muted dark:text-[#A8A091]">Gunakan identitas reviewer yang nyata. Akun ADMIN tetap tidak memenuhi syarat approval ORIGINAL; gunakan akun REVIEWER terpisah.</p>
            <label className="block text-sm font-semibold text-ink dark:text-[#F1ECE2]">Pengguna<select required value={scopeUserId} onChange={(event) => setScopeUserId(event.target.value)} className="mt-1 h-11 w-full rounded-xl border border-line bg-white px-3 text-sm font-normal dark:border-[#3A352D] dark:bg-[#12110E] dark:text-[#F1ECE2]"><option value="">Pilih pengguna</option>{users.map((item) => <option key={item.id} value={item.id}>{item.displayName} · {item.email} · {item.role}</option>)}</select></label>
            <label className="block text-sm font-semibold text-ink dark:text-[#F1ECE2]">Track<select value={scopeTrack} onChange={(event) => setScopeTrack(event.target.value)} className="mt-1 h-11 w-full rounded-xl border border-line bg-white px-3 text-sm font-normal dark:border-[#3A352D] dark:bg-[#12110E] dark:text-[#F1ECE2]"><option>JA</option><option>EN</option><option>ID</option><option>MY</option></select></label>
            <button type="submit" disabled={busy !== null || !scopeUserId} className="inline-flex h-11 items-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white disabled:opacity-50"><ShieldCheck className="h-4 w-4" />Berikan scope</button>
          </form>
          <section className="rounded-2xl border border-line bg-surface p-5 dark:border-[#2D2A23] dark:bg-[#1B1915]">
            <h2 className="font-display text-xl font-semibold text-ink dark:text-[#F1ECE2]">Scope aktif</h2>
            <p className="mt-1 text-sm text-muted dark:text-[#A8A091]">Mencabut scope tidak menurunkan role akun secara otomatis.</p>
            {scopesLoading ? <LoaderCircle className="mx-auto my-10 h-6 w-6 animate-spin text-indigo-600" /> : scopes.length === 0 ? <p className="py-10 text-center text-sm text-muted dark:text-[#A8A091]">Belum ada scope reviewer.</p> : <div className="mt-4 space-y-2">{[...scopes].sort((a, b) => a.userId - b.userId || a.trackCode.localeCompare(b.trackCode)).map((scope) => { const reviewer = users.find((item) => item.id === scope.userId); return <div key={scope.id} className="flex flex-col gap-3 rounded-xl border border-line p-3 dark:border-[#3A352D] sm:flex-row sm:items-center sm:justify-between"><div><p className="text-sm font-semibold text-ink dark:text-[#F1ECE2]">{reviewer?.displayName ?? `User #${scope.userId}`} <Badge tone="blue">{scope.trackCode}</Badge></p><p className="mt-1 text-xs text-muted dark:text-[#A8A091]">{reviewer?.email ?? 'Identitas tidak ditemukan'} · {reviewer?.role ?? 'role tidak diketahui'}</p></div><button type="button" disabled={busy !== null} onClick={() => void revokeScope(scope)} className="self-start rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 dark:border-rose-900 dark:text-rose-300 sm:self-auto">Cabut scope</button></div>; })}</div>}
          </section>
        </div>
      )}

      {view === 'migration' && isAdmin && (
        <section className="max-w-3xl rounded-2xl border border-line bg-surface p-5 dark:border-[#2D2A23] dark:bg-[#1B1915] sm:p-6">
          <h2 className="flex items-center gap-2 font-display text-xl font-semibold text-ink dark:text-[#F1ECE2]"><Database className="h-5 w-5" />Migrasi course legacy</h2>
          <p className="mt-2 text-sm leading-6 text-muted dark:text-[#A8A091]">Pratinjau tidak mengubah data. Migrasi mengonversi deck ke exercise attempts, lalu mempublikasikan revisi LEGACY dengan label UNREVIEWED agar materi lama tetap dapat digunakan tanpa klaim expert review.</p>
          {migrationPreview ? <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">{[['Deck', migrationPreview.decks], ['Deck berisi', migrationPreview.nonEmptyDecks], ['Deck kosong', migrationPreview.emptyDecks], ['Item sumber', migrationPreview.sourceItems]].map(([label, value]) => <div key={label} className="rounded-xl bg-stone-50 p-3 dark:bg-[#12110E]"><dt className="text-xs text-muted dark:text-[#A8A091]">{label}</dt><dd className="mt-1 text-xl font-semibold tabular-nums text-ink dark:text-[#F1ECE2]">{value}</dd></div>)}</dl> : <div className="my-6 flex items-center gap-2 text-sm text-muted dark:text-[#A8A091]"><LoaderCircle className="h-4 w-4 animate-spin" />Memuat pratinjau…</div>}
          <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100"><strong>Jalankan hanya pada environment yang disetujui.</strong> Migrasi production adalah operasi data terpisah dan tidak dilakukan oleh perubahan UI ini.</div>
          <label className="mt-5 block text-sm font-semibold text-ink dark:text-[#F1ECE2]">Ketik MIGRASI LEGACY untuk mengaktifkan tombol<input value={migrationConfirmation} onChange={(event) => setMigrationConfirmation(event.target.value)} autoComplete="off" className="mt-1 h-11 w-full rounded-xl border border-line bg-white px-3 font-mono text-sm font-normal dark:border-[#3A352D] dark:bg-[#12110E] dark:text-[#F1ECE2]" /></label>
          <button type="button" disabled={busy !== null || migrationConfirmation !== 'MIGRASI LEGACY' || !migrationPreview} onClick={() => void runMigration()} className="mt-4 inline-flex h-11 items-center gap-2 rounded-xl bg-amber-700 px-5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"><Database className="h-4 w-4" />{busy === 'migration' ? 'Migrasi berjalan…' : 'Jalankan migrasi'}</button>
          {migrationResult && <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100"><p className="font-semibold">{migrationResult.modules} modul diproses; {migrationResult.emptyDecks} deck kosong dilewati.</p><details className="mt-2"><summary className="cursor-pointer font-semibold">Revision IDs</summary><pre className="mt-2 max-h-48 overflow-auto text-xs">{JSON.stringify(migrationResult.revisionIds, null, 2)}</pre></details></div>}
        </section>
      )}
    </div>
  );
};
