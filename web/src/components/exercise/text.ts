import type { LocalizedText, QuestionView } from '@/types/exercise';

export function localize(value: LocalizedText | undefined, language: string): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  for (const key of [language, 'en', 'id', 'my', 'target']) {
    const candidate = value[key];
    if (typeof candidate === 'string' && candidate.trim()) return candidate;
  }
  return '';
}

export function readingOf(value: LocalizedText): string {
  return typeof value === 'object' && typeof value.reading === 'string' ? value.reading : '';
}

export function matchingItems(question: QuestionView): Array<{ key: string; label: LocalizedText }> {
  if (typeof question.prompt === 'string' || !Array.isArray(question.prompt.items)) return [];
  return question.prompt.items.filter((item): item is { key: string; label: LocalizedText } =>
    Boolean(item && typeof item.key === 'string' && item.label));
}

export function hasResponse(response: { selected?: string[]; ordered?: string[]; matches?: Record<string, string>;
  text?: string; recordingAssetId?: number } | null | undefined): boolean {
  if (!response) return false;
  return Boolean(response.selected?.length || response.ordered?.length ||
    Object.keys(response.matches || {}).length || response.text?.trim() || response.recordingAssetId);
}
