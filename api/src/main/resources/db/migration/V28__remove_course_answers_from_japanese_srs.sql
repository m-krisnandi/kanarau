-- V28: Remove Japanese SRS entries that were written by course (ID/MY/EN) sessions.
--
-- Until the fix in StudyService, every course answer was saved to user_progress keyed by
-- kotoba_id, but course cards carry course_items ids, which overlap with kotoba ids. That
-- scheduled unrelated Japanese words for review. Each answer also wrote a review_log in the
-- same request, right after the session row (whose finished_at is set first).
--
-- A log is treated as a course answer when, for the same user:
--   * it was written 0-30 s after a non-JA study session finished,
--   * its progress row's kotoba_id is an item id of that session's course track, and
--   * no Japanese session finished in that window (so genuine JA answers are kept).
-- Progress rows left with no logs at all were created only by course answers and are removed.
-- Rows that also hold genuine Japanese reviews are kept.

CREATE TEMP TABLE v28_course_logs ON COMMIT DROP AS
SELECT DISTINCT l.id AS log_id, l.progress_id
FROM review_logs l
JOIN user_progress p ON p.id = l.progress_id
JOIN study_sessions s
  ON s.user_id = p.user_id
 AND COALESCE(s.track_code, 'JA') <> 'JA'
 AND s.finished_at IS NOT NULL
 AND l.reviewed_at >= s.finished_at - INTERVAL '1 second'
 AND l.reviewed_at <= s.finished_at + INTERVAL '30 seconds'
WHERE EXISTS (
        SELECT 1 FROM course_items ci
        WHERE ci.id = p.kotoba_id AND ci.track_code = s.track_code)
  AND NOT EXISTS (
        SELECT 1 FROM study_sessions j
        WHERE j.user_id = p.user_id
          AND COALESCE(j.track_code, 'JA') = 'JA'
          AND j.finished_at IS NOT NULL
          AND l.reviewed_at >= j.finished_at - INTERVAL '1 second'
          AND l.reviewed_at <= j.finished_at + INTERVAL '30 seconds');

DELETE FROM review_logs WHERE id IN (SELECT log_id FROM v28_course_logs);

DELETE FROM user_progress p
WHERE p.id IN (SELECT progress_id FROM v28_course_logs)
  AND NOT EXISTS (SELECT 1 FROM review_logs l WHERE l.progress_id = p.id);
