-- CodePulse TMA v2 Schema (Python, JavaScript, C++20, Rust 1.75+)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    telegram_id BIGINT UNIQUE,
    email VARCHAR(255) UNIQUE,
    username VARCHAR(64),
    first_name VARCHAR(64),
    xp INT NOT NULL DEFAULT 0 CHECK (xp >= 0),
    gems INT NOT NULL DEFAULT 100 CHECK (gems >= 0),
    hearts INT NOT NULL DEFAULT 5 CHECK (hearts >= 0 AND hearts <= 5),
    hearts_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    current_streak INT NOT NULL DEFAULT 0 CHECK (current_streak >= 0),
    max_streak INT NOT NULL DEFAULT 0 CHECK (max_streak >= 0),
    streak_freezes INT NOT NULL DEFAULT 0 CHECK (streak_freezes >= 0 AND streak_freezes <= 2),
    last_streak_date DATE, -- Local calendar date YYYY-MM-DD in user's IANA timezone
    timezone VARCHAR(64) NOT NULL DEFAULT 'UTC',
    timezone_updated_at TIMESTAMPTZ,
    active_language_id VARCHAR(32) NOT NULL DEFAULT 'python',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS languages (
    id VARCHAR(32) PRIMARY KEY, -- 'python', 'javascript', 'cpp', 'rust'
    title VARCHAR(64) NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    accent_color VARCHAR(16) NOT NULL DEFAULT '#2563EB',
    execution_mode VARCHAR(16) NOT NULL CHECK (execution_mode IN ('client_wasm', 'server_sandbox')),
    sort_order INT NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS lessons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    language_id VARCHAR(32) NOT NULL REFERENCES languages(id) ON DELETE CASCADE,
    module_index INT NOT NULL CHECK (module_index >= 1),
    module_title VARCHAR(128) NOT NULL,
    lesson_index INT NOT NULL CHECK (lesson_index >= 1),
    title VARCHAR(128) NOT NULL,
    xp_reward INT NOT NULL DEFAULT 15 CHECK (xp_reward > 0),
    gems_reward INT NOT NULL DEFAULT 5 CHECK (gems_reward >= 0),
    estimated_minutes INT NOT NULL DEFAULT 3,
    content JSONB NOT NULL, -- Array of steps: theory, quiz, tap_to_fill, bug_fix, code_slot
    UNIQUE(language_id, module_index, lesson_index)
);

CREATE INDEX IF NOT EXISTS idx_lessons_lang_order
    ON lessons (language_id, module_index, lesson_index);

CREATE TABLE IF NOT EXISTS user_progress (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    lesson_id UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    status VARCHAR(16) NOT NULL CHECK (status IN ('unlocked', 'completed')),
    attempts INT NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    best_time_ms INT CHECK (best_time_ms IS NULL OR best_time_ms >= 0),
    completed_at TIMESTAMPTZ,
    PRIMARY KEY (user_id, lesson_id)
);

CREATE TABLE IF NOT EXISTS lesson_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    lesson_id UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    is_replay BOOLEAN NOT NULL DEFAULT FALSE,
    passed_step_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS user_mistakes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    lesson_id UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    step_index INT NOT NULL DEFAULT 0,
    step_id VARCHAR(64) NOT NULL,
    error_status VARCHAR(32) NOT NULL DEFAULT 'WRONG_ANSWER',
    is_resolved BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(user_id, lesson_id, step_id)
);

CREATE INDEX IF NOT EXISTS idx_user_mistakes_unresolved
    ON user_mistakes (user_id, is_resolved, updated_at DESC);
