CREATE TABLE exercise_modules (
    id BIGSERIAL PRIMARY KEY,
    module_key VARCHAR(160) NOT NULL UNIQUE,
    track_code VARCHAR(20) NOT NULL REFERENCES course_tracks(code),
    exam_family VARCHAR(40) NOT NULL,
    level_code VARCHAR(30) NOT NULL,
    skill VARCHAR(30) NOT NULL,
    section_code VARCHAR(60),
    kind VARCHAR(20) NOT NULL CHECK (kind IN ('PRACTICE', 'SECTION', 'FULL_MOCK')),
    published_revision_id BIGINT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_exercise_modules_catalog ON exercise_modules(track_code, level_code, skill, kind);

CREATE TABLE exercise_revisions (
    id BIGSERIAL PRIMARY KEY,
    module_id BIGINT NOT NULL REFERENCES exercise_modules(id) ON DELETE CASCADE,
    version INT NOT NULL,
    publication_status VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
        CHECK (publication_status IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')),
    review_status VARCHAR(30) NOT NULL DEFAULT 'UNREVIEWED'
        CHECK (review_status IN ('UNREVIEWED', 'IN_REVIEW', 'CHANGES_REQUESTED', 'APPROVED')),
    origin VARCHAR(20) NOT NULL DEFAULT 'ORIGINAL' CHECK (origin IN ('ORIGINAL', 'LEGACY')),
    title_json JSONB NOT NULL,
    instructions_json JSONB,
    time_limit_seconds INT CHECK (time_limit_seconds IS NULL OR time_limit_seconds > 0),
    scoring_policy JSONB NOT NULL DEFAULT '{"type":"RAW_POINTS"}'::jsonb,
    originality_declaration TEXT,
    provenance_json JSONB,
    source_fingerprint VARCHAR(64),
    author_id BIGINT NOT NULL REFERENCES users(id),
    approver_id BIGINT REFERENCES users(id),
    submitted_at TIMESTAMPTZ,
    approved_at TIMESTAMPTZ,
    published_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    lock_version BIGINT NOT NULL DEFAULT 0,
    UNIQUE (module_id, version)
);

ALTER TABLE exercise_modules
    ADD CONSTRAINT fk_exercise_modules_published_revision
    FOREIGN KEY (published_revision_id) REFERENCES exercise_revisions(id);

CREATE TABLE revision_sections (
    id BIGSERIAL PRIMARY KEY,
    parent_revision_id BIGINT NOT NULL REFERENCES exercise_revisions(id) ON DELETE CASCADE,
    child_revision_id BIGINT NOT NULL REFERENCES exercise_revisions(id),
    position INT NOT NULL CHECK (position > 0),
    UNIQUE (parent_revision_id, child_revision_id),
    UNIQUE (parent_revision_id, position)
);

CREATE TABLE media_assets (
    id BIGSERIAL PRIMARY KEY,
    owner_id BIGINT NOT NULL REFERENCES users(id),
    storage_key VARCHAR(500) NOT NULL UNIQUE,
    mime_type VARCHAR(120) NOT NULL,
    byte_size BIGINT NOT NULL CHECK (byte_size >= 0),
    sha256 VARCHAR(64) NOT NULL,
    duration_seconds DOUBLE PRECISION CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
    source VARCHAR(20) NOT NULL CHECK (source IN ('HUMAN', 'STUDIO', 'TTS', 'UPLOAD')),
    locale VARCHAR(20),
    speaker_metadata JSONB,
    transcript TEXT,
    timing_cues JSONB,
    rights_metadata JSONB,
    visibility VARCHAR(30) NOT NULL CHECK (visibility IN ('CONTENT', 'PRIVATE_RECORDING')),
    review_status VARCHAR(30) NOT NULL DEFAULT 'UNREVIEWED'
        CHECK (review_status IN ('UNREVIEWED', 'IN_REVIEW', 'CHANGES_REQUESTED', 'APPROVED')),
    reviewer_id BIGINT REFERENCES users(id),
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_media_assets_owner ON media_assets(owner_id, visibility);

CREATE TABLE stimuli (
    id BIGSERIAL PRIMARY KEY,
    revision_id BIGINT NOT NULL REFERENCES exercise_revisions(id) ON DELETE CASCADE,
    position INT NOT NULL CHECK (position > 0),
    type VARCHAR(30) NOT NULL CHECK (type IN ('TEXT', 'PASSAGE', 'DIALOGUE', 'IMAGE', 'AUDIO')),
    body TEXT,
    supporting_text_json JSONB,
    UNIQUE (revision_id, position)
);

CREATE TABLE questions (
    id BIGSERIAL PRIMARY KEY,
    revision_id BIGINT NOT NULL REFERENCES exercise_revisions(id) ON DELETE CASCADE,
    stimulus_id BIGINT REFERENCES stimuli(id) ON DELETE SET NULL,
    position INT NOT NULL CHECK (position > 0),
    interaction_type VARCHAR(30) NOT NULL CHECK (interaction_type IN
        ('SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'MATCHING', 'ORDERING', 'COMPLETION', 'SHORT_ANSWER', 'WRITING', 'SPEAKING')),
    prompt_json JSONB NOT NULL,
    answer_key_json JSONB,
    rubric_json JSONB,
    explanation_json JSONB,
    points DOUBLE PRECISION NOT NULL DEFAULT 1 CHECK (points > 0),
    source_course_item_id BIGINT REFERENCES course_items(id),
    UNIQUE (revision_id, position)
);

CREATE INDEX idx_questions_revision ON questions(revision_id, position);
CREATE INDEX idx_questions_source_item ON questions(source_course_item_id);

CREATE TABLE question_options (
    id BIGSERIAL PRIMARY KEY,
    question_id BIGINT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    option_key VARCHAR(80) NOT NULL,
    text_json JSONB NOT NULL,
    position INT NOT NULL CHECK (position > 0),
    media_asset_id BIGINT REFERENCES media_assets(id),
    UNIQUE (question_id, option_key),
    UNIQUE (question_id, position)
);

CREATE TABLE stimulus_assets (
    id BIGSERIAL PRIMARY KEY,
    stimulus_id BIGINT NOT NULL REFERENCES stimuli(id) ON DELETE CASCADE,
    asset_id BIGINT NOT NULL REFERENCES media_assets(id),
    role VARCHAR(30) NOT NULL,
    position INT NOT NULL DEFAULT 1 CHECK (position > 0),
    UNIQUE (stimulus_id, asset_id, role),
    UNIQUE (stimulus_id, role, position)
);

CREATE TABLE content_review_events (
    id BIGSERIAL PRIMARY KEY,
    revision_id BIGINT NOT NULL REFERENCES exercise_revisions(id) ON DELETE CASCADE,
    actor_id BIGINT NOT NULL REFERENCES users(id),
    action VARCHAR(40) NOT NULL,
    comments TEXT,
    checklist_json JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_content_review_events_revision ON content_review_events(revision_id, created_at);

CREATE TABLE reviewer_scopes (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    track_code VARCHAR(20) NOT NULL REFERENCES course_tracks(code) ON DELETE CASCADE,
    UNIQUE (user_id, track_code)
);
