import { describe, expect, it } from 'vitest';
import { revisionToContent } from './AdminContentPage';
import type { AdminRevision } from '@/types/exercise';

const revision: AdminRevision = {
  id: 101, moduleId: 10, moduleKey: 'ja-n5-test', trackCode: 'JA', examFamily: 'JLPT', levelCode: 'N5',
  skill: 'READING', kind: 'PRACTICE', version: 3, publicationStatus: 'DRAFT', reviewStatus: 'UNREVIEWED',
  origin: 'ORIGINAL', title: { id: 'Judul', en: 'Title' }, instructions: { en: 'Read carefully' },
  timeLimitSeconds: 300, originalityDeclaration: 'Original draft',
  provenance: {
    authorship: 'HUMAN', formatReferences: ['Public format description'],
    contentSources: [{ name: 'Original passage', type: 'ORIGINAL', license: 'CONFIRMED' }],
    publicationRights: 'CONFIRMED', notes: 'Internal evidence',
  },
  authorId: 8,
  stimuli: [{
    id: 55, position: 1, type: 'PASSAGE', body: 'Original passage', supportingText: { en: 'Context' },
    assets: [{ id: 99, role: 'IMAGE', mimeType: 'image/png', source: 'HUMAN', reviewStatus: 'APPROVED', contentUrl: '/assets/99/content' }],
  }],
  questions: [{
    id: 56, stimulusId: 55, position: 1, interactionType: 'SINGLE_CHOICE', prompt: { en: 'What is stated?' },
    answerKey: { correct: ['B'] }, rubric: { internal: true }, explanation: { en: 'Paragraph one' }, points: 2,
    sourceCourseItemId: undefined,
    options: [
      { id: 57, key: 'A', text: { en: 'First' }, mediaAssetId: 98 },
      { id: 58, key: 'B', text: { en: 'Second' } },
    ],
  }],
  reviewEvents: [], childRevisionIds: [9, 4, 12],
};

describe('revisionToContent', () => {
  it('preserves provenance, stimulus links, answer keys, rubric, assets, and child order', () => {
    const content = revisionToContent(revision);
    expect(content.provenance).toEqual(revision.provenance);
    expect(content.childRevisionIds).toEqual([9, 4, 12]);
    expect(content.stimuli[0]).toMatchObject({
      clientKey: 'stimulus-55', body: 'Original passage',
      assets: [{ assetId: 99, role: 'IMAGE', position: 1 }],
    });
    expect(content.questions[0]).toMatchObject({
      stimulusKey: 'stimulus-55', answerKey: { correct: ['B'] }, rubric: { internal: true },
      options: [
        { key: 'A', position: 1, mediaAssetId: 98 },
        { key: 'B', position: 2, mediaAssetId: undefined },
      ],
    });
  });

  it('does not serialize server-only review events into editable content', () => {
    expect(JSON.stringify(revisionToContent(revision))).not.toContain('reviewEvents');
    expect(JSON.stringify(revisionToContent(revision))).not.toContain('contentUrl');
  });
});
