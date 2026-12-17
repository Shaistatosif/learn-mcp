-- Step 05: Neon serverless Postgres schema
-- Business data tables for notes, organizations, members
-- Auth data (users, sessions, oauth) is managed by Better Auth via D1

CREATE TABLE IF NOT EXISTS note (
    id TEXT PRIMARY KEY,
    org_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    text TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS organization (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    slug TEXT UNIQUE,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS member (
    id TEXT PRIMARY KEY,
    organization_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

-- Indexes for common queries
CREATE INDEX IF NOT EXISTS note_org_user_idx ON note (org_id, user_id);
CREATE INDEX IF NOT EXISTS note_org_idx ON note (org_id);
CREATE INDEX IF NOT EXISTS member_org_idx ON member (organization_id);
CREATE INDEX IF NOT EXISTS member_user_idx ON member (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS member_org_user_uidx ON member (organization_id, user_id);
CREATE INDEX IF NOT EXISTS organization_slug_idx ON organization (slug);