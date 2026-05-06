-- News media + attribution / confirmation delta (Levi, 2026-05-06)
-- Idempotent migration for previously prepared News MVP tables.

ALTER TABLE "NewsItem"
  ADD COLUMN IF NOT EXISTS "telegramPublishedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "telegramMessageId" TEXT,
  ADD COLUMN IF NOT EXISTS "telegramStatus" TEXT DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS "mediaPolicy" TEXT DEFAULT 'text_only',
  ADD COLUMN IF NOT EXISTS "publicAttribution" TEXT,
  ADD COLUMN IF NOT EXISTS "internalSources" JSONB,
  ADD COLUMN IF NOT EXISTS "mediaCredit" TEXT;

CREATE TABLE IF NOT EXISTS "NewsMedia" (
  "id" TEXT NOT NULL,
  "newsItemId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "sourceUrl" TEXT,
  "localPath" TEXT,
  "telegramFileId" TEXT,
  "caption" TEXT,
  "credit" TEXT,
  "originSourceId" TEXT,
  "originSourceLabel" TEXT,
  "isAd" BOOLEAN NOT NULL DEFAULT false,
  "approved" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "NewsMedia_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "NewsMedia_newsItemId_idx" ON "NewsMedia"("newsItemId");
CREATE INDEX IF NOT EXISTS "NewsMedia_type_idx" ON "NewsMedia"("type");
CREATE INDEX IF NOT EXISTS "NewsMedia_approved_idx" ON "NewsMedia"("approved");

DO $$ BEGIN
  ALTER TABLE "NewsMedia" ADD CONSTRAINT "NewsMedia_newsItemId_fkey" FOREIGN KEY ("newsItemId") REFERENCES "NewsItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
