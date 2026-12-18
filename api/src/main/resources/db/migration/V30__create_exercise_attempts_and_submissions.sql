CREATE TABLE exercise_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    module_id BIGINT NOT NULL REFERENCES exercise_modules(id),
    revision_id BIGINT NOT NULL REFERENCES exercise_revisions(id),
    mode VARCHAR(20) NOT NULL CHECK (mode IN ('PRACTICE', 'TIMED')),
    status VARCHAR(20) NOT NULL DEFAULT 'IN_PROGRESS' CHECK (status IN ('IN_PROGRESS', 'SUBMITTED', 'EXPIRED')),
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deadline_at TIMESTAMPTZ,
    submitted_at TIMESTAMPTZ,
    raw_points DOUBLE PRECISION,
    max_points DOUBLE PRECISION,
    awarded_xp INT NOT NULL DEFAULT 0 CHECK (awarded_xp >= 0),
    client_idempotency_key VARCHAR(100) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, client_idempotency_key)
);

CREATE INDEX idx_exercise_attempts_user ON exercise_attempts(user_id, created_at DESC);
CREATE INDEX idx_exercise_attempts_revision ON exercise_attempts(revision_id);
CREATE INDEX idx_exercise_attempts_module_status ON exercise_attempts(user_id, module_id, status);

CREATE TABLE attempt_responses (
    id BIGSERIAL PRIMARY KEY,
    attempt_id UUID NOT NULL REFERENCES exercise_attempts(id) ON DELETE CASCADE,
    question_id BIGINT NOT NULL REFERENCES questions(id),
    response_json JSONB NOT NULL,
    is_correct BOOLEAN,
    points_awarded DOUBLE PRECISION,
    response_time_ms BIGINT NOT NULL DEFAULT 0 CHECK (response_time_ms >= 0),
    answered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (attempt_id, question_id)
);

CREATE INDEX idx_attempt_responses_question ON attempt_responses(question_id);

CREATE TABLE production_submissions (
    id BIGSERIAL PRIMARY KEY,
    response_id BIGINT NOT NULL UNIQUE REFERENCES attempt_responses(id) ON DELETE CASCADE,
    kind VARCHAR(20) NOT NULL CHECK (kind IN ('WRITING', 'SPEAKING')),
    writing_text TEXT,
    recording_asset_id BIGINT REFERENCES media_assets(id),
    status VARCHAR(30) NOT NULL DEFAULT 'SUBMITTED'
        CHECK (status IN ('SUBMITTED', 'FEEDBACK_READY', 'REVIEWED')),
    ai_feedback_json JSONB,
    human_feedback_json JSONB,
    reviewer_id BIGINT REFERENCES users(id),
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    reviewed_at TIMESTAMPTZ,
    CHECK (kind <> 'WRITING' OR writing_text IS NOT NULL),
    CHECK (kind <> 'SPEAKING' OR recording_asset_id IS NOT NULL)
);

CREATE INDEX idx_production_submissions_status ON production_submissions(status, submitted_at);
