import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, LoaderCircle } from 'lucide-react';
import type { AssetView } from '@/types/exercise';
import { fetchAuthorizedBlob } from '@/services/exerciseApi';

export const AuthorizedAudioPlayer: React.FC<{ asset: AssetView }> = ({ asset }) => {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    setLoading(true);
    setError(null);
    fetchAuthorizedBlob(asset.contentUrl).then((blob) => {
      if (!active) return;
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
    }).catch((cause) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Audio could not be loaded');
    }).finally(() => { if (active) setLoading(false); });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [asset.contentUrl]);

  const synthetic = asset.source.toUpperCase().includes('TTS') || asset.source.toUpperCase().includes('SYNTHETIC');
  return (
    <div className="rounded-xl border border-line bg-warm-50 p-3 dark:bg-[#12110E]">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>{asset.role === 'TRANSCRIPT' ? 'Supporting audio' : 'Listening audio'}</span>
        <span className={synthetic ? 'font-semibold text-amber-800 dark:text-amber-300' : ''}>
          {synthetic ? 'Synthetic TTS · not exam-grade' : `${asset.source} · ${asset.reviewStatus}`}
        </span>
      </div>
      {loading && <div className="flex min-h-11 items-center gap-2 text-sm text-muted"><LoaderCircle className="h-4 w-4 animate-spin" /> Loading audio…</div>}
      {error && <div role="alert" className="flex items-start gap-2 text-sm text-red-700 dark:text-red-300"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}
      {url && !error && <audio className="h-11 w-full" controls preload="none" src={url}>Your browser does not support audio.</audio>}
    </div>
  );
};

export const AuthorizedAssetImage: React.FC<{ asset: AssetView; alt: string }> = ({ asset, alt }) => {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    fetchAuthorizedBlob(asset.contentUrl).then((blob) => {
      if (!active) return;
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [asset.contentUrl]);
  if (error) return <p role="alert" className="text-sm text-red-700">Image could not be loaded.</p>;
  if (!url) return <div className="h-40 animate-pulse rounded-xl bg-warm-200" aria-label="Loading image" />;
  return <img src={url} alt={alt} className="max-h-[32rem] w-full rounded-xl border border-line object-contain" />;
};
