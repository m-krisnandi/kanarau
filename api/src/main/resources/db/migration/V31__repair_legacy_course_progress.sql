CREATE TABLE legacy_course_deck_progress_archive AS
SELECT id, user_id, track_code, deck_id, progress_percent, completed, completed_at, updated_at, NOW() AS archived_at
FROM course_deck_progress
WHERE track_code <> 'JA';

ALTER TABLE legacy_course_deck_progress_archive
    ADD CONSTRAINT pk_legacy_course_deck_progress_archive PRIMARY KEY (id);

UPDATE course_deck_progress
SET progress_percent = 0,
    completed = FALSE,
    completed_at = NULL,
    updated_at = NOW()
WHERE track_code <> 'JA';

ALTER TABLE user_track_stats ADD COLUMN legacy_xp INT NOT NULL DEFAULT 0;
ALTER TABLE user_track_stats ADD COLUMN verified_xp INT NOT NULL DEFAULT 0;
UPDATE user_track_stats SET legacy_xp = total_xp WHERE legacy_xp = 0 AND verified_xp = 0;

ALTER TABLE course_items ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE course_items ADD COLUMN review_status VARCHAR(30) NOT NULL DEFAULT 'UNREVIEWED';
CREATE INDEX idx_course_items_active_deck ON course_items(deck_id, is_active, sort_order);

UPDATE course_items
SET is_active = FALSE,
    review_status = 'QUARANTINED'
WHERE BTRIM(COALESCE(meaning_id, '')) IN ('None', 'Other', 'Unknown', 'Not listed', 'tidak ada', 'lainnya', 'belum tahu', 'tidak tercantum', 'အဓိပ္ပာယ်')
   OR BTRIM(COALESCE(meaning_en, '')) IN ('None', 'Other', 'Unknown', 'Not listed')
   OR BTRIM(COALESCE(meaning_my, '')) IN ('None', 'Other', 'Unknown', 'Not listed', 'အဓိပ္ပာယ်')
   OR BTRIM(COALESCE(meaning_my, '')) ~ '^[,，、[:space:]]+$';

UPDATE course_decks d
SET item_count = counts.actual_count
FROM (
    SELECT deck_id, COUNT(*)::INT AS actual_count
    FROM course_items
    WHERE is_active = TRUE
    GROUP BY deck_id
) counts
WHERE d.id = counts.deck_id;

UPDATE course_decks d
SET item_count = 0
WHERE NOT EXISTS (
    SELECT 1 FROM course_items i WHERE i.deck_id = d.id AND i.is_active = TRUE
);

UPDATE decks d
SET kotoba_count = counts.actual_count
FROM (
    SELECT deck_id, COUNT(*)::INT AS actual_count
    FROM deck_kotoba
    GROUP BY deck_id
) counts
WHERE d.id = counts.deck_id
  AND d.kotoba_count IS DISTINCT FROM counts.actual_count;

ALTER TABLE kotoba ADD COLUMN meaning_my_review_status VARCHAR(30) NOT NULL DEFAULT 'UNREVIEWED';

UPDATE kotoba
SET meaning_my_review_status = 'QUARANTINED'
WHERE meaning_my IS NULL
   OR BTRIM(meaning_my) = ''
   OR BTRIM(meaning_my) = 'အဓိပ္ပာယ်'
   OR BTRIM(meaning_my) ~ '^[,，、[:space:]]+$'
   OR meaning_my !~ '[က-႟]';
