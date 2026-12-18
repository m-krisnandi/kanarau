import React from 'react';
import type { StimulusView } from '@/types/exercise';
import { AuthorizedAssetImage, AuthorizedAudioPlayer } from './AuthorizedAudioPlayer';
import { localize } from './text';

export const StimulusPanel: React.FC<{ stimulus: StimulusView; language: string }> = ({ stimulus, language }) => {
  const supporting = localize(stimulus.supportingText, language);
  return (
    <article className="space-y-4 rounded-2xl border border-line bg-surface p-4 dark:bg-[#1B1915] sm:p-5">
      {stimulus.body && <p className="whitespace-pre-line break-words text-base leading-8 text-ink [overflow-wrap:anywhere] dark:text-slate-100">{stimulus.body}</p>}
      {supporting && <div className="whitespace-pre-line break-words border-l-2 border-amber-400 pl-4 text-[15px] leading-7 text-warm-800 [overflow-wrap:anywhere] dark:text-slate-200">{supporting}</div>}
      {stimulus.assets.map((asset) => asset.mimeType.startsWith('audio/') ? (
        <AuthorizedAudioPlayer key={asset.id} asset={asset} />
      ) : asset.mimeType.startsWith('image/') ? (
        <AuthorizedAssetImage key={asset.id} asset={asset} alt={asset.role || `Stimulus ${stimulus.position}`} />
      ) : null)}
    </article>
  );
};
