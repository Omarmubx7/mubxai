-- First-party usage analytics. ADDITIVE ONLY: creates one new table and its
-- indexes; no existing table, column or row is touched.
CREATE TABLE IF NOT EXISTS "analytics_events" (
    "id" BIGSERIAL NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "visitor_id" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "user_id" INTEGER,
    "event" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "path" TEXT,
    "referrer_host" TEXT,
    "utm_source" TEXT,
    "country" TEXT,
    "device" TEXT,
    "os" TEXT,
    "browser" TEXT,
    "engaged_ms" INTEGER,
    CONSTRAINT "analytics_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "analytics_events_created_at_idx" ON "analytics_events"("created_at" DESC);
CREATE INDEX IF NOT EXISTS "analytics_events_event_name_created_at_idx" ON "analytics_events"("event", "name", "created_at");
CREATE INDEX IF NOT EXISTS "analytics_events_visitor_id_idx" ON "analytics_events"("visitor_id");
CREATE INDEX IF NOT EXISTS "analytics_events_session_id_idx" ON "analytics_events"("session_id");
