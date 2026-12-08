-- Admin-editable content store. ADDITIVE ONLY: creates three new tables, their
-- indexes and a guard trigger; no existing table, column or row is touched.

CREATE TABLE IF NOT EXISTS "content_docs" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "version" INTEGER NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" TEXT,
    CONSTRAINT "content_docs_pkey" PRIMARY KEY ("key")
);

CREATE TABLE IF NOT EXISTS "content_revisions" (
    "id" BIGSERIAL NOT NULL,
    "key" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "value" JSONB NOT NULL,
    "action" TEXT NOT NULL,
    "note" TEXT,
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "content_revisions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "content_drafts" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "base_version" INTEGER NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" TEXT,
    CONSTRAINT "content_drafts_pkey" PRIMARY KEY ("key")
);

CREATE INDEX IF NOT EXISTS "content_revisions_key_created_at_idx" ON "content_revisions"("key", "created_at" DESC);
CREATE UNIQUE INDEX IF NOT EXISTS "content_revisions_key_version_key" ON "content_revisions"("key", "version");

-- Version history is append-only: refuse UPDATE and DELETE on it, from the
-- app or from any database tool.
CREATE OR REPLACE FUNCTION "content_revisions_append_only"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'content_revisions is append-only: saved versions cannot be changed or deleted';
END;
$$ LANGUAGE plpgsql;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'content_revisions_no_change') THEN
        CREATE TRIGGER "content_revisions_no_change"
            BEFORE UPDATE OR DELETE ON "content_revisions"
            FOR EACH ROW EXECUTE FUNCTION "content_revisions_append_only"();
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'content_revisions_no_truncate') THEN
        CREATE TRIGGER "content_revisions_no_truncate"
            BEFORE TRUNCATE ON "content_revisions"
            FOR EACH STATEMENT EXECUTE FUNCTION "content_revisions_append_only"();
    END IF;
END
$$;
