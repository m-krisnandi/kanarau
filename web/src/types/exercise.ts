export type LocalizedText = string | {
  id?: string;
  en?: string;
  my?: string;
  target?: string;
  reading?: string;
  items?: Array<{ key: string; label: LocalizedText }>;
  [key: string]: unknown;
};

export type ExerciseSkill = 'VOCABULARY' | 'GRAMMAR' | 'READING' | 'LISTENING' | 'WRITING' | 'SPEAKING' | string;
export type ExerciseKind = 'PRACTICE' | 'SECTION' | 'FULL_MOCK';
export type InteractionType = 'SINGLE_CHOICE' | 'MULTIPLE_CHOICE' | 'ORDERING' | 'MATCHING' |
  'COMPLETION' | 'SHORT_ANSWER' | 'WRITING' | 'SPEAKING';

export interface ModuleSummary {
  id: number;
  moduleKey: string;
  trackCode: string;
  examFamily: string;
  levelCode: string;
  skill: ExerciseSkill;
  sectionCode?: string;
  kind: ExerciseKind;
  title: LocalizedText;
  instructions?: LocalizedText;
  timeLimitSeconds?: number;
  origin: 'ORIGINAL' | 'LEGACY';
  reviewStatus: 'UNREVIEWED' | 'IN_REVIEW' | 'CHANGES_REQUESTED' | 'APPROVED';
  revisionId: number;
  version: number;
}

export interface AssetView {
  id: number;
  role: string;
  mimeType: string;
  source: string;
  reviewStatus: string;
  contentUrl: string;
}

export interface StimulusView {
  id: number;
  position: number;
  type: string;
  body?: string;
  supportingText?: LocalizedText;
  assets: AssetView[];
}

export interface OptionView {
  id: number;
  key: string;
  text: LocalizedText;
  mediaAssetId?: number;
}

export interface QuestionView {
  id: number;
  stimulusId?: number;
  position: number;
  interactionType: InteractionType;
  prompt: LocalizedText;
  interactionConfig?: {
    starPosition?: number;
  };
  points: number;
  options: OptionView[];
}

export interface ExerciseContent {
  revisionId: number;
  version: number;
  stimuli: StimulusView[];
  questions: QuestionView[];
}

export interface ExerciseDetail {
  module: ModuleSummary;
  content: ExerciseContent;
}

export type ExerciseResponse = {
  selected?: string[];
  ordered?: string[];
  matches?: Record<string, string>;
  text?: string;
  recordingAssetId?: number;
};

export interface ResponseView {
  questionId: number;
  response: ExerciseResponse | null;
  correct?: boolean;
  pointsAwarded?: number;
  correctAnswer?: {
    correct?: string[] | Record<string, string>;
    accepted?: string[];
    [key: string]: unknown;
  };
  explanation?: LocalizedText;
}

export interface AttemptResult {
  rawPoints: number;
  maxPoints: number;
  accuracyPercent: number;
  awardedXp: number;
  scoreType: 'RAW_POINTS';
  disclaimer: string;
  responses: ResponseView[];
}

export interface ExerciseAttempt {
  id: string;
  moduleId: number;
  revisionId: number;
  mode: 'PRACTICE' | 'TIMED';
  status: 'IN_PROGRESS' | 'SUBMITTED' | 'EXPIRED';
  startedAt: string;
  deadlineAt?: string;
  submittedAt?: string;
  exercise: ExerciseDetail;
  savedResponses: Record<string, ExerciseResponse>;
  result?: AttemptResult;
}

export interface ProductionSubmission {
  id: number;
  responseId: number;
  kind: 'WRITING' | 'SPEAKING';
  writingText?: string;
  recordingAssetId?: number;
  status: string;
  humanFeedback?: Record<string, unknown>;
  aiFeedback?: Record<string, unknown>;
}

export interface AssetMetadata {
  id: number;
  mimeType: string;
  byteSize: number;
  durationSeconds?: number;
  source: string;
  locale?: string;
  visibility: string;
  reviewStatus: string;
  contentUrl: string;
}

export interface AdminQuestion {
  id: number;
  stimulusId?: number;
  position: number;
  interactionType: InteractionType;
  prompt: LocalizedText;
  answerKey?: unknown;
  rubric?: unknown;
  explanation?: LocalizedText;
  points: number;
  sourceCourseItemId?: number;
  options: OptionView[];
}

export interface ContentReviewEvent {
  id: number;
  revisionId: number;
  actorId: number;
  action: string;
  comments?: string;
  checklist?: Record<string, boolean>;
  createdAt: string;
}

export interface ContentProvenance {
  authorship: string;
  formatReferences: string[];
  contentSources: Array<{ name: string; type: string; license: string; notes?: string }>;
  publicationRights: 'PENDING' | 'CONFIRMED';
  notes?: string;
  [key: string]: unknown;
}

export interface AdminRevision {
  id: number;
  moduleId: number;
  moduleKey: string;
  trackCode: string;
  examFamily: string;
  levelCode: string;
  skill: ExerciseSkill;
  kind: ExerciseKind;
  version: number;
  publicationStatus: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  reviewStatus: 'UNREVIEWED' | 'IN_REVIEW' | 'CHANGES_REQUESTED' | 'APPROVED';
  origin: 'ORIGINAL' | 'LEGACY';
  title: LocalizedText;
  instructions?: LocalizedText;
  timeLimitSeconds?: number;
  originalityDeclaration?: string;
  provenance?: ContentProvenance;
  authorId: number;
  approverId?: number;
  stimuli: StimulusView[];
  questions: AdminQuestion[];
  reviewEvents: ContentReviewEvent[];
  childRevisionIds: number[];
}

export interface AdminRevisionSummary extends Pick<AdminRevision,
  'id' | 'moduleId' | 'moduleKey' | 'trackCode' | 'examFamily' | 'levelCode' | 'skill' | 'kind' |
  'version' | 'publicationStatus' | 'reviewStatus' | 'origin' | 'title' | 'authorId' | 'approverId'
> {
  updatedAt: string;
}

export interface RevisionContentPayload {
  title: LocalizedText;
  instructions?: LocalizedText;
  timeLimitSeconds?: number;
  origin?: 'ORIGINAL' | 'LEGACY';
  originalityDeclaration?: string;
  provenance?: ContentProvenance;
  stimuli: Array<{
    clientKey?: string;
    type: string;
    body?: string;
    supportingText?: LocalizedText;
    assets?: Array<{ assetId: number; role: string; position?: number }>;
  }>;
  questions: Array<{
    stimulusKey?: string;
    position?: number;
    interactionType: InteractionType;
    prompt: LocalizedText;
    answerKey?: unknown;
    rubric?: unknown;
    explanation?: LocalizedText;
    points?: number;
    sourceCourseItemId?: number;
    options?: Array<{ key: string; text: LocalizedText; position?: number; mediaAssetId?: number }>;
  }>;
  childRevisionIds?: number[];
}

export interface CreateModulePayload {
  formatVersion: 'kanarau.exercise.v1';
  moduleKey: string;
  trackCode: string;
  examFamily: string;
  levelCode: string;
  skill: ExerciseSkill;
  sectionCode?: string;
  kind: ExerciseKind;
  content: RevisionContentPayload;
}

export interface ReviewDecisionPayload {
  decision: 'APPROVE' | 'REQUEST_CHANGES';
  comments?: string;
  checklist?: Record<string, boolean>;
}

export interface ReviewerScope {
  id: number;
  userId: number;
  trackCode: string;
}

export interface LegacyMigrationPreview {
  decks: number;
  nonEmptyDecks: number;
  emptyDecks: number;
  sourceItems: number;
}

export interface LegacyMigrationResult {
  modules: number;
  emptyDecks: number;
  revisionIds: number[];
}
