import React, { useEffect, useRef, useState } from 'react';
import { Mic, Pause, RotateCcw, Trash2, Upload } from 'lucide-react';
import { exerciseApi } from '@/services/exerciseApi';
import type { ExerciseResponse } from '@/types/exercise';
import { AuthorizedAudioPlayer } from './AuthorizedAudioPlayer';

const MAX_SECONDS = 120;
const MAX_BYTES = 12_000_000;

export const SpeakingRecorder: React.FC<{
  response?: ExerciseResponse;
  locale: string;
  disabled?: boolean;
  onChange: (response: ExerciseResponse) => void;
}> = ({ response, locale, disabled, onChange }) => {
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<'idle' | 'requesting' | 'recording' | 'recorded' | 'uploading' | 'uploaded'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const startedAt = useRef(0);
  const uploadedId = response?.recordingAssetId;

  const supported = typeof window !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia) && 'MediaRecorder' in window;
  const mimeType = supported ? ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm']
    .find((type) => MediaRecorder.isTypeSupported(type)) || '' : '';

  const stopTracks = () => {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
  };

  const start = async () => {
    if (!consent || disabled) return;
    setError(null);
    setState('requesting');
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
      chunks.current = [];
      const mediaRecorder = new MediaRecorder(stream.current, mimeType ? { mimeType } : undefined);
      recorder.current = mediaRecorder;
      mediaRecorder.ondataavailable = (event) => { if (event.data.size) chunks.current.push(event.data); };
      mediaRecorder.onstop = () => {
        const recorded = new Blob(chunks.current, { type: mediaRecorder.mimeType || mimeType || 'audio/webm' });
        stopTracks();
        if (recorded.size > MAX_BYTES) {
          setError('The recording is too large. Please record a shorter response.');
          setState('idle');
          return;
        }
        if (blobUrl) URL.revokeObjectURL(blobUrl);
        setBlob(recorded);
        setBlobUrl(URL.createObjectURL(recorded));
        setState('recorded');
      };
      startedAt.current = Date.now();
      setSeconds(0);
      mediaRecorder.start(1000);
      setState('recording');
    } catch (cause) {
      stopTracks();
      const denied = cause instanceof DOMException && (cause.name === 'NotAllowedError' || cause.name === 'SecurityError');
      setError(denied ? 'Microphone permission was denied. Allow access in browser settings, then try again.' : 'The microphone could not be started on this device.');
      setState('idle');
    }
  };

  const stop = () => {
    if (recorder.current?.state === 'recording') recorder.current.stop();
  };

  const reset = () => {
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    setBlob(null);
    setBlobUrl(null);
    setSeconds(0);
    setError(null);
    setState('idle');
  };

  const upload = async () => {
    if (!blob) return;
    setState('uploading');
    setError(null);
    try {
      const duration = Math.min(MAX_SECONDS, Math.max(1, (Date.now() - startedAt.current) / 1000));
      const asset = await exerciseApi.uploadRecording(blob, duration, locale);
      onChange({ recordingAssetId: asset.id });
      setState('uploaded');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Private upload failed');
      setState('recorded');
    }
  };

  const remove = async () => {
    if (!uploadedId) { reset(); return; }
    setError(null);
    try {
      await exerciseApi.deleteRecording(uploadedId);
      onChange({});
      reset();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Recording could not be deleted');
    }
  };

  useEffect(() => {
    if (state !== 'recording') return;
    const timer = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt.current) / 1000);
      setSeconds(elapsed);
      if (elapsed >= MAX_SECONDS) stop();
    }, 500);
    return () => clearInterval(timer);
  }, [state]);

  useEffect(() => () => {
    stopTracks();
    if (recorder.current?.state === 'recording') recorder.current.stop();
    if (blobUrl) URL.revokeObjectURL(blobUrl);
  }, [blobUrl]);

  if (!supported) return <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">Audio recording is not supported in this browser. You can continue other questions without receiving a fabricated speaking score.</p>;

  return (
    <div className="space-y-3 rounded-xl border border-line bg-warm-50 p-4 dark:bg-[#12110E]">
      <label className="flex cursor-pointer items-start gap-3 text-sm leading-6">
        <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-1 h-4 w-4 accent-amber-600" />
        <span>I consent to record and privately upload this response for feedback. It will not be public and will not receive an official speaking score.</span>
      </label>
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
      {uploadedId && (
        <div className="space-y-2">
          <AuthorizedAudioPlayer asset={{ id: uploadedId, role: 'Your private recording', mimeType: blob?.type || 'audio/webm', source: 'LEARNER_RECORDING', reviewStatus: 'PRIVATE', contentUrl: `/assets/${uploadedId}/content` }} />
          <p className="text-sm text-emerald-700 dark:text-emerald-300">Private recording saved. It will be submitted for feedback when you finish the attempt.</p>
        </div>
      )}
      {blobUrl && !uploadedId && <audio className="h-11 w-full" controls src={blobUrl}>Recording preview</audio>}
      <div className="flex flex-wrap items-center gap-2">
        {state === 'recording' ? (
          <button type="button" onClick={stop} className="flex min-h-11 items-center gap-2 rounded-xl bg-red-700 px-4 text-sm font-semibold text-white"><Pause className="h-4 w-4" />Stop · {seconds}/{MAX_SECONDS}s</button>
        ) : !uploadedId && state !== 'recorded' && state !== 'uploading' ? (
          <button type="button" disabled={!consent || disabled || state === 'requesting'} onClick={() => void start()} className="flex min-h-11 items-center gap-2 rounded-xl bg-ink px-4 text-sm font-semibold text-white disabled:opacity-40 dark:bg-amber-400 dark:text-ink"><Mic className="h-4 w-4" />{state === 'requesting' ? 'Requesting microphone…' : 'Start recording'}</button>
        ) : null}
        {state === 'recorded' && <>
          <button type="button" onClick={reset} className="flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 text-sm"><RotateCcw className="h-4 w-4" />Retake</button>
          <button type="button" onClick={() => void upload()} className="flex min-h-11 items-center gap-2 rounded-xl bg-ink px-4 text-sm font-semibold text-white dark:bg-amber-400 dark:text-ink"><Upload className="h-4 w-4" />Upload privately</button>
        </>}
        {state === 'uploading' && <span className="text-sm text-muted">Uploading private recording…</span>}
        {(uploadedId || state === 'recorded') && <button type="button" onClick={() => void remove()} className="flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/30"><Trash2 className="h-4 w-4" />Delete recording</button>}
      </div>
    </div>
  );
};
