import { apiFetch } from '@/services/api';
import type {
  AdminRevision,
  AdminRevisionSummary,
  AssetMetadata,
  CreateModulePayload,
  ExerciseAttempt,
  ExerciseDetail,
  ExerciseResponse,
  LegacyMigrationPreview,
  LegacyMigrationResult,
  ModuleSummary,
  ProductionSubmission,
  ReviewDecisionPayload,
  ReviewerScope,
  RevisionContentPayload,
} from '@/types/exercise';

interface Envelope<T> { data: T; error?: string }

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const response = await apiFetch(endpoint, options);
  const body = await response.json().catch(() => ({})) as Partial<Envelope<T>>;
  if (!response.ok) throw new Error(body.error || `Request failed: ${response.status}`);
  return body.data as T;
}

export const exerciseApi = {
  list(filters: { track?: string; level?: string; skill?: string; kind?: string } = {}) {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => value && params.set(key, value));
    const query = params.toString();
    return request<ModuleSummary[]>(`/exercises${query ? `?${query}` : ''}`);
  },

  get(moduleId: number | string) {
    return request<ExerciseDetail>(`/exercises/${moduleId}`);
  },

  start(moduleId: number | string, mode: 'PRACTICE' | 'TIMED', clientIdempotencyKey: string) {
    return request<ExerciseAttempt>(`/exercises/${moduleId}/attempts`, {
      method: 'POST',
      body: JSON.stringify({ mode, clientIdempotencyKey }),
    });
  },

  attempt(attemptId: string) {
    return request<ExerciseAttempt>(`/attempts/${attemptId}`);
  },

  save(attemptId: string, questionId: number, response: ExerciseResponse, responseTimeMs: number) {
    return request<ExerciseAttempt>(`/attempts/${attemptId}/responses/${questionId}`, {
      method: 'PUT',
      body: JSON.stringify({ response, responseTimeMs }),
    });
  },

  submit(attemptId: string) {
    return request<ExerciseAttempt>(`/attempts/${attemptId}/submit`, { method: 'POST' });
  },

  submitWriting(attemptId: string, questionId: number, writingText: string) {
    return request<ProductionSubmission>(`/attempts/${attemptId}/production/${questionId}`, {
      method: 'POST',
      body: JSON.stringify({ writingText }),
    });
  },

  submitRecording(attemptId: string, questionId: number, recordingAssetId: number) {
    return request<ProductionSubmission>(`/attempts/${attemptId}/production/${questionId}`, {
      method: 'POST',
      body: JSON.stringify({ recordingAssetId }),
    });
  },

  uploadRecording(blob: Blob, durationSeconds: number, locale?: string) {
    const form = new FormData();
    form.append('file', blob, `recording.${blob.type.includes('ogg') ? 'ogg' : 'webm'}`);
    form.append('visibility', 'PRIVATE_RECORDING');
    form.append('source', 'UPLOAD');
    form.append('durationSeconds', String(durationSeconds));
    if (locale) form.append('locale', locale);
    return request<AssetMetadata>('/assets', { method: 'POST', body: form });
  },

  deleteRecording(assetId: number) {
    return request<string>(`/assets/recordings/${assetId}`, { method: 'DELETE' });
  },
};

export const adminContentApi = {
  list() {
    return request<AdminRevisionSummary[]>('/admin/content/revisions');
  },

  get(revisionId: number) {
    return request<AdminRevision>(`/admin/content/revisions/${revisionId}`);
  },

  importModule(payload: CreateModulePayload) {
    return request<AdminRevision>('/admin/content/modules', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  update(revisionId: number, payload: RevisionContentPayload) {
    return request<AdminRevision>(`/admin/content/revisions/${revisionId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  submitReview(revisionId: number) {
    return request<AdminRevision>(`/admin/content/revisions/${revisionId}/submit-review`, { method: 'POST' });
  },

  review(revisionId: number, payload: ReviewDecisionPayload) {
    return request<AdminRevision>(`/admin/content/revisions/${revisionId}/review`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  publish(revisionId: number) {
    return request<AdminRevision>(`/admin/content/revisions/${revisionId}/publish`, { method: 'POST' });
  },

  unpublish(revisionId: number) {
    return request<string>(`/admin/content/revisions/${revisionId}/unpublish`, { method: 'POST' });
  },

  listScopes() {
    return request<ReviewerScope[]>('/admin/content/reviewers/scopes');
  },

  grantScope(userId: number, trackCode: string) {
    return request<{ role: string; track: string }>(`/admin/content/reviewers/${userId}/scope`, {
      method: 'PUT',
      body: JSON.stringify({ trackCode }),
    });
  },

  revokeScope(userId: number, trackCode: string) {
    return request<string>(`/admin/content/reviewers/${userId}/scope/${encodeURIComponent(trackCode)}`, {
      method: 'DELETE',
    });
  },

  previewLegacyMigration() {
    return request<LegacyMigrationPreview>('/admin/content/migrations/legacy-course/preview');
  },

  migrateLegacyCourse() {
    return request<LegacyMigrationResult>('/admin/content/migrations/legacy-course', { method: 'POST' });
  },

  reviewProduction(submissionId: number, feedback: Record<string, unknown>) {
    return request<ProductionSubmission>(`/admin/content/production-submissions/${submissionId}/feedback`, {
      method: 'POST',
      body: JSON.stringify(feedback),
    });
  },
};

export async function fetchAuthorizedBlob(contentUrl: string): Promise<Blob> {
  const response = await apiFetch(contentUrl, { cache: 'no-store' });
  if (!response.ok) throw new Error(`Media unavailable: ${response.status}`);
  return response.blob();
}
