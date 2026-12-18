import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminContentPage, revisionToContent } from './AdminContentPage';
import { adminContentApi } from '@/services/exerciseApi';
import { useAuthStore } from '@/stores/authStore';
import type { AdminRevision } from '@/types/exercise';

vi.mock('@/services/exerciseApi', () => ({
  adminContentApi: { list: vi.fn(), get: vi.fn(), publish: vi.fn() },
}));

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

describe('AdminContentPage', () => {
  beforeEach(() => {
    vi.mocked(adminContentApi.list).mockResolvedValue([{ ...revision, updatedAt: '2026-12-18T08:00:00Z' }]);
    vi.mocked(adminContentApi.get).mockResolvedValue(revision);
    vi.mocked(adminContentApi.publish).mockResolvedValue({ ...revision, publicationStatus: 'PUBLISHED' });
    useAuthStore.setState({
      token: 'admin-token',
      user: {
        id: 8, email: 'admin@example.test', name: 'Admin', current_level: 'N5', role: 'ADMIN',
        streak: 0, total_xp: 0, created_at: '2026-12-18T08:00:00Z',
      },
    });
  });

  it('publishes an unreviewed draft without reviewer controls or approval', async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(React.createElement(MemoryRouter, null, React.createElement(AdminContentPage)));

    await user.click(await screen.findByRole('button', { name: /Title/ }));
    const publish = await screen.findByRole('button', { name: 'Publikasikan' });
    expect(screen.getByRole('button', { name: 'Simpan draft' })).toBeInTheDocument();
    expect(screen.queryByText('Checklist reviewer')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Kirim untuk review' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reviewer' })).not.toBeInTheDocument();

    await user.click(publish);

    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('UNREVIEWED'));
    await waitFor(() => expect(adminContentApi.publish).toHaveBeenCalledWith(101));
    expect(await screen.findByText('Revisi dipublikasikan tanpa mengubah status review.')).toBeInTheDocument();
  });
});
